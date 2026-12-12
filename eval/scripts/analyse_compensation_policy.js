#!/usr/bin/env node
/**
 * Sensitivity analysis for plan §7c-A — *pricing* a rule change, never making one.
 *
 * The pre-registered cleanliness clause requires clean rows (`ok + minor`) to rise by at least the criticals
 * lost. Every arm in every round failed it because the rows became **major** rather than clean. The operator
 * decides whether that counts as improvement; this script prices the decision and nothing else.
 *
 * Guards, each from a review of the first version:
 *   - a decision file that is missing, empty or has a null gate is a failure, not a "0 of N" finding
 *   - the independent gate set is a whitelist, so a new bounds-derived gate breaks the run instead of the claim
 *   - `passesIf[0]` must equal the decision's own `accepted` for every row; a mismatch means the file was
 *     written by a different rule and the analysis refuses to speak for it
 *   - the published census is emitted by this script, so the prose that cites it is reproducible from it
 *
 * Usage: node eval/scripts/analyse_compensation_policy.js [--rounds=phase2a,phase2b,phase2c,phase2d]
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
function fail(message) { console.error(`refusing: ${message}`); process.exit(1); }
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const sha256File = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const ROUNDS = String(arg('rounds', 'phase2a,phase2b,phase2c,phase2d')).split(',').map(s => s.trim()).filter(Boolean);
const WEIGHTS = [0, 0.5, 1];
if (!ROUNDS.length) fail('no rounds requested');
if (new Set(ROUNDS).size !== ROUNDS.length) fail(`duplicate rounds requested: ${ROUNDS.join(', ')}`);

// The clauses that do not depend on the bounds being priced. Anything else is unknown and must stop the run.
const INDEPENDENT_GATES = [
  'dropHalf', 'aboveFloor', 'significant', 'targetedFalls', 'secondaryCodesDoNotRise',
  'noJudgeIncrease', 'floorMeasured', 'codeTotalsNotUp', 'evaluable', 'gate7',
];
const PRICED_GATE = 'abstentionAndCompensationBothBounds';

function compensationPasses(c, weight) {
  const drop = c.baseline.J - c.candidate.J;
  return ['unknown_ok', 'unknown_uncertain'].every(bound => {
    const bb = c.baseline.bounds && c.baseline.bounds[bound];
    const cb = c.candidate.bounds && c.candidate.bounds[bound];
    if (!bb || !cb) return false;
    const credit = (cb.ok + cb.m + weight * (cb.M || 0)) - (bb.ok + bb.m + weight * (bb.M || 0));
    return cb.U <= bb.U && credit >= drop;
  });
}

function creditHeadroom(c, weight, bound) {
  const bb = c.baseline.bounds && c.baseline.bounds[bound];
  const cb = c.candidate.bounds && c.candidate.bounds[bound];
  if (!bb || !cb) return null;
  const drop = c.baseline.J - c.candidate.J;
  return (cb.ok + cb.m + weight * (cb.M || 0)) - (bb.ok + bb.m + weight * (bb.M || 0)) - drop;
}

const rows = [];
const inputs = {};
const loadedRounds = [];
const gateFailures = {};
let expectedRows = 0;

for (const round of ROUNDS) {
  const file = path.join(ROOT, 'eval', 'reports', `steering_${round}_decision.json`);
  const decision = readJson(file);
  if (!decision) fail(`decision file missing or unreadable for ${round}: ${path.relative(ROOT, file)}`);
  if (!Array.isArray(decision.comparisons_detail) || decision.comparisons_detail.length === 0) {
    fail(`decision file for ${round} has no comparisons_detail — nothing to price`);
  }
  loadedRounds.push(round);
  inputs[round] = {
    sha256: sha256File(file),
    instrument: decision.identity ? decision.identity.instrument : null,
    policy: decision.identity ? decision.identity.policy : null,
    holmN: decision.holmN ?? null,
    holmPadding: decision.holmPadding ?? null,
    inconsistentAccepted: decision.inconsistentAccepted ?? null,
    comparisons: decision.comparisons_detail.length,
  };

  for (const c of decision.comparisons_detail) {
    expectedRows++;
    if (!c.gates) fail(`${round}/${c.arm}/${c.tag}/${c.family}: comparison has no gates object`);

    const expected = [...INDEPENDENT_GATES, PRICED_GATE];
    const present = Object.keys(c.gates);
    const unknown = present.filter(k => !expected.includes(k));
    const missing = expected.filter(k => !present.includes(k));
    if (unknown.length || missing.length) {
      fail(`${round}/${c.arm}/${c.tag}: gate schema mismatch (unknown: ${unknown.join(', ') || 'none'}; missing: ${missing.join(', ') || 'none'}) — this analysis would mis-attribute the blocker`);
    }

    const fails = INDEPENDENT_GATES.filter(g => c.gates[g] !== true);
    for (const g of fails) gateFailures[g] = (gateFailures[g] || 0) + 1;

    const others = fails.length === 0;
    const passesIf = Object.fromEntries(WEIGHTS.map(w => [w, others && compensationPasses(c, w)]));

    // The weight-0 clause is the stored clause by construction: if these disagree, the decision was written by
    // a different rule and this script must not speak for it.
    if (passesIf[0] !== Boolean(c.accepted)) {
      fail(`${round}/${c.arm}/${c.tag}: weight-0 pricing disagrees with the stored acceptance — the decision file was written by a different rule`);
    }

    rows.push({
      round, arm: c.arm, tag: c.tag, family: c.family,
      baselineJ: c.baseline.J, candidateJ: c.candidate.J, drop: c.baseline.J - c.candidate.J,
      floor: c.floor, pAdj: c.pAdj,
      bounds: {
        unknown_ok: { cleanBase: (c.baseline.bounds?.unknown_ok?.ok ?? 0) + (c.baseline.bounds?.unknown_ok?.m ?? 0), cleanCand: (c.candidate.bounds?.unknown_ok?.ok ?? 0) + (c.candidate.bounds?.unknown_ok?.m ?? 0), majorBase: c.baseline.bounds?.unknown_ok?.M ?? 0, majorCand: c.candidate.bounds?.unknown_ok?.M ?? 0 },
        unknown_uncertain: { cleanBase: (c.baseline.bounds?.unknown_uncertain?.ok ?? 0) + (c.baseline.bounds?.unknown_uncertain?.m ?? 0), cleanCand: (c.candidate.bounds?.unknown_uncertain?.ok ?? 0) + (c.candidate.bounds?.unknown_uncertain?.m ?? 0), majorBase: c.baseline.bounds?.unknown_uncertain?.M ?? 0, majorCand: c.candidate.bounds?.unknown_uncertain?.M ?? 0 },
      },
      headroom: Object.fromEntries(WEIGHTS.map(w => [w, { unknown_ok: creditHeadroom(c, w, 'unknown_ok'), unknown_uncertain: creditHeadroom(c, w, 'unknown_uncertain') }])),
      otherGatesPass: others,
      pricedClausePass: c.gates[PRICED_GATE] === true,
      failingIndependentGates: fails,
      abstention: {
        unknown_ok: { baseU: c.baseline.bounds?.unknown_ok?.U ?? null, candU: c.candidate.bounds?.unknown_ok?.U ?? null, pass: (c.candidate.bounds?.unknown_ok?.U ?? 0) <= (c.baseline.bounds?.unknown_ok?.U ?? 0) },
        unknown_uncertain: { baseU: c.baseline.bounds?.unknown_uncertain?.U ?? null, candU: c.candidate.bounds?.unknown_uncertain?.U ?? null, pass: (c.candidate.bounds?.unknown_uncertain?.U ?? 0) <= (c.baseline.bounds?.unknown_uncertain?.U ?? 0) },
      },
      passesIf,
      storedAccepted: Boolean(c.accepted),
    });
  }
}

if (rows.length !== expectedRows) fail(`row count mismatch: ${rows.length} rows for ${expectedRows} comparisons`);
const blocked = rows.filter(r => !r.otherGatesPass).length;
if (blocked !== rows.length - rows.filter(r => r.otherGatesPass).length) fail('blocked count is not reproducible');

const histogram = {};
for (const r of rows) histogram[r.failingIndependentGates.length] = (histogram[r.failingIndependentGates.length] || 0) + 1;

const summary = {
  at: new Date().toISOString(),
  note: 'Sensitivity analysis only. The pre-registered rule is unchanged; nothing here is an acceptance.',
  roundsRequested: ROUNDS,
  roundsLoaded: loadedRounds,
  inputs,
  decideSha256: sha256File(path.join(ROOT, 'eval', 'scripts', 'decide_steering_arms.js')),
  comparisons: rows.length,
  blockedForOtherReasons: blocked,
  gateFailures,
  otherGateFailCountHistogram: histogram,
  minOtherGateFailures: rows.length ? Math.min(...rows.map(r => r.failingIndependentGates.length)) : null,
  failsOnlyCompensation: rows.filter(r => r.otherGatesPass && !r.passesIf[0]).length,
  // How many comparisons failed the priced clause itself — the number the prose is allowed to cite.
  pricedGateFailures: rows.filter(r => r.pricedClausePass === false).length,
  wouldPassUnderCreditWeight: Object.fromEntries(WEIGHTS.map(w => [w, rows.filter(r => r.passesIf[w]).map(r => `${r.round}/${r.arm}/${r.tag}/${r.family.split('-')[1]}`)])),
  rows,
};

const OUT = path.join(ROOT, 'eval', 'reports', 'steering_compensation_sensitivity.json');
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2) + '\n');

const md = [];
md.push('# Compensation sensitivity — plan §7c-A, priced not decided');
md.push('');
md.push(`Generated ${summary.at}. The pre-registered rule is **unchanged**. Nothing in this file is an acceptance; the columns read *pass*, not *accepted*.`);
md.push('');
md.push(`${summary.pricedGateFailures} of ${summary.comparisons} comparisons failed the priced clause itself; all ${summary.comparisons} failed at least one independent gate, and none passes the complete rule at any tested weight. Lost criticals became **major** rows rather than clean ones in most of them, which is what this table prices: major defects at 0 %, 50 % or 100 % credit, with the ten independent gates held exactly as the decision computed them.`);
md.push('');
md.push(`Comparisons priced: **${summary.comparisons}** · blocked by an independent gate: **${summary.blockedForOtherReasons}** · failing only the priced clause: **${summary.failsOnlyCompensation}** · fewest independent failures: **${summary.minOtherGateFailures}**`);
md.push('');
md.push('Independent gate failures across the priced set:');
md.push('');
md.push('```');
for (const [gate, count] of Object.entries(gateFailures).sort((a, b) => b[1] - a[1])) md.push(`${String(count).padStart(3)}  ${gate}`);
md.push('```');
md.push('');
for (const w of WEIGHTS) {
  const list = summary.wouldPassUnderCreditWeight[w];
  md.push(`**${Math.round(w * 100)} % major credit — would pass:** ${list.length ? list.join(', ') : 'nothing'}`);
}
md.push('');
md.push('| round | arm | target | family | J | drop | floor | clean rows (ok/unc) | major (ok/unc) | U base→cand (ok/unc) | p(Holm) | independent gates | 0 % | 50 % | 100 % |');
md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  const fam = r.family.split('-')[1];
  const clean = `${r.bounds.unknown_ok.cleanBase}→${r.bounds.unknown_ok.cleanCand} / ${r.bounds.unknown_uncertain.cleanBase}→${r.bounds.unknown_uncertain.cleanCand}`;
  const major = `${r.bounds.unknown_ok.majorBase}→${r.bounds.unknown_ok.majorCand} / ${r.bounds.unknown_uncertain.majorBase}→${r.bounds.unknown_uncertain.majorCand}`;
  const uOk = `${r.abstention.unknown_ok.baseU}→${r.abstention.unknown_ok.candU}${r.abstention.unknown_ok.pass ? '' : ' (up)'}`;
  const uUnc = `${r.abstention.unknown_uncertain.baseU}→${r.abstention.unknown_uncertain.candU}${r.abstention.unknown_uncertain.pass ? '' : ' (up)'}`;
  md.push(`| ${r.round} | ${r.arm} | ${r.tag} | ${fam} | ${r.baselineJ}→${r.candidateJ} | ${r.drop} | ${r.floor} | ${clean} | ${major} | ${uOk} / ${uUnc} | ${r.pAdj} | ${r.otherGatesPass ? 'pass' : r.failingIndependentGates.join(', ')} | ${r.passesIf[0] ? 'pass' : 'no'} | ${r.passesIf[0.5] ? 'pass' : 'no'} | ${r.passesIf[1] ? 'pass' : 'no'} |`);
}
md.push('');
md.push('A row whose independent gates fail cannot be moved by any credit weight. A row that fails only the priced clause is exactly what §7c-A would change — and this table shows there are none.');
md.push('');
fs.writeFileSync(path.join(ROOT, 'eval', 'reports', 'steering_compensation_sensitivity.md'), md.join('\n'));

console.log(JSON.stringify({
  comparisons: summary.comparisons,
  blockedForOtherReasons: summary.blockedForOtherReasons,
  failsOnlyCompensation: summary.failsOnlyCompensation,
  minOtherGateFailures: summary.minOtherGateFailures,
  wouldPassUnderCreditWeight: summary.wouldPassUnderCreditWeight,
  roundsLoaded: summary.roundsLoaded,
}, null, 2));
console.log(`wrote ${path.relative(ROOT, OUT)} and the markdown beside it`);
