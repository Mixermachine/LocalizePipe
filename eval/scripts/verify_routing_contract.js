#!/usr/bin/env node
/**
 * verify_routing_contract.js — failable checks over the alpha data contract (Step A).
 *
 * Every check below re-derives a claim the alpha plans make about
 * `eval/dataset/routing_dataset.json`. Nothing here trusts the exporter's own
 * printed summary: the export is re-hashed, the tier rule is re-implemented, and the
 * verdict directories on disk are re-read.
 *
 * Usage:
 *   node eval/scripts/verify_routing_contract.js            # report + exit 1 on FAIL
 *   node eval/scripts/verify_routing_contract.js --regenerate
 *        also runs the exporter twice and requires byte-identical output
 *   node eval/scripts/verify_routing_contract.js --strict
 *        turns WARN into FAIL (use once the known gaps listed at the end are closed)
 *
 * Exit codes: 0 = no FAIL, 1 = at least one FAIL, 2 = export missing/unparseable.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const EXPORT = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const ALLOWLIST = path.join(ROOT, 'eval', 'dataset', 'directive_lint_allowlist.json');
const STEERING = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const QUARANTINE = path.join(ROOT, 'eval', 'reports', 'quarantined_judge_cells.md');
const EXPORTER = path.join(ROOT, 'eval', 'scripts', 'export_routing_dataset.js');
const RECORDED_RED_SET = path.join(ROOT, 'eval', 'steering', 'routing_small_hybrid_red_set.json');

const ARGS = new Set(process.argv.slice(2));
const STRICT = ARGS.has('--strict');
const REGENERATE = ARGS.has('--regenerate');

// ---- contract constants (must mirror the exporter; divergence is the point of re-deriving)
const TIER_BOUNDS = { EXCELLENT: 9.0, GOOD: 7.5, ACCEPTABLE: 6.0 };
const KNOCKOUT = { script: 9.0, placeholder: 7.0 };
const TIER_RANK = { EXCELLENT: 4, GOOD: 3, ACCEPTABLE: 2, NOT_RECOMMENDED: 1, NOT_EVALUATED: 0 };
const OK_TIERS = new Set(['ACCEPTABLE', 'GOOD', 'EXCELLENT']);
const SMALL = ['translategemma-12b', 'index-translate-9b'];
const HEAVY = ['translategemma-27b', 'index-translate-35b'];
const ALL_FAMILIES = [...SMALL, ...HEAVY];
const VARIANT_RUNS = new Set(['remediated', 'salvage', 'elevation', 'elevated', 'absteer']);
const BASELINE_REVIEWERS = new Set(['router-group/gemini-3.8-flash-high']);
const REWRITTEN = new Set(['ar-EG', 'ar-MA', 'hi', 'jv', 'lv', 'ml', 'sk', 'ta', 'zh-CN']);
const SOURCE_DIRS = [
  ['steeredshipped', 'eval/steeredshipped_verdicts', 'steered', 6],
  ['steered', 'eval/steered_verdicts', 'steered', 5],
  ['base', 'eval/verdicts', 'base', 4],
  ['remediated', 'eval/remediated_verdicts', 'variant', 3],
  ['salvage', 'eval/salvage_verdicts', 'variant', 3],
  ['elevation', 'eval/elevation_verdicts', 'variant', 2],
  ['elevated', 'eval/elevated_verdicts', 'variant', 2],
  ['absteer', 'eval/absteer_verdicts', 'variant', 1],
];

const results = [];
function check(id, fn) {
  try {
    const r = fn();
    results.push({ id, status: r.status || 'PASS', detail: r.detail || '' });
  } catch (e) {
    results.push({ id, status: 'FAIL', detail: `threw: ${e.message}` });
  }
}
const pass = (detail = '') => ({ status: 'PASS', detail });

// The RED-set expectation is RECORDED, not a literal in this file. A literal cannot tell drift in the dataset
// apart from drift in the checker -- which is how `unmeasurable 15 -> 57` sat unnoticed until someone read it.
// The sidecar sha is what makes the recording tamper-evident: editing the counts to match a drifted dataset
// fails here instead of quietly blessing the drift.
function readRecordedRedSet() {
  try {
    const raw = fs.readFileSync(RECORDED_RED_SET);
    // Hash the LF-normalised bytes. core.autocrlf rewrites this file to CRLF on checkout, so hashing the raw bytes
    // would make the sidecar fail on a fresh clone for a reason that has nothing to do with the counts.
    const sha = crypto.createHash('sha256').update(raw.toString('utf8').replace(/\r\n/g, '\n'), 'utf8').digest('hex');
    const sidecar = fs.readFileSync(RECORDED_RED_SET + '.sha256', 'utf8').replace(/\r\n/g, '\n').trim().split(/\s+/)[0];
    if (sidecar !== sha) {
      return { error: `${path.basename(RECORDED_RED_SET)} sha ${sha.slice(0, 12)} does not match its sidecar ${String(sidecar).slice(0, 12)} - the recording was edited` };
    }
    const j = JSON.parse(raw.toString('utf8'));
    if (!j.counts || typeof j.counts !== 'object') return { error: 'recorded red set has no counts' };
    return { counts: j.counts, sha, datasetId: j.datasetId || null };
  } catch (e) {
    return { error: `cannot read ${path.basename(RECORDED_RED_SET)}: ${e.message}` };
  }
}
const warn = (detail = '') => ({ status: 'WARN', detail });
const fail = (detail = '') => ({ status: 'FAIL', detail });

function deriveTier(score, sub, knockout) {
  if (typeof score !== 'number') return 'NOT_EVALUATED';
  const script = sub && typeof sub.script_fidelity === 'number' ? sub.script_fidelity : 10;
  const ph = sub && typeof sub.placeholder_markup_integrity === 'number' ? sub.placeholder_markup_integrity : 10;
  if (knockout || script < KNOCKOUT.script || ph < KNOCKOUT.placeholder) return 'NOT_RECOMMENDED';
  if (score >= TIER_BOUNDS.EXCELLENT) return 'EXCELLENT';
  if (score >= TIER_BOUNDS.GOOD) return 'GOOD';
  if (score >= TIER_BOUNDS.ACCEPTABLE) return 'ACCEPTABLE';
  return 'NOT_RECOMMENDED';
}
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

// ---------------------------------------------------------------- disk-anchored evidence
// The export writes `evidence` and `selected` in the same breath, so comparing them against
// each other proves nothing. Everything below is derived from the verdict files on disk, which
// is the only way these checks can actually fail when the exporter is wrong.
const DISK = new Map(); // "tag|family" -> [candidate]
for (const [run, dir, kind, priority] of SOURCE_DIRS) {
  for (const family of ALL_FAMILIES) {
    const d = path.join(ROOT, dir, family);
    if (!fs.existsSync(d)) continue;
    for (const file of fs.readdirSync(d)) {
      if (!file.endsWith('.json')) continue;
      const v = readJson(path.join(d, file));
      if (!v || typeof v.overall_score !== 'number') continue;
      const tag = file.replace(/\.json$/, '').split('_')[0];
      const reviewer = v.reviewer_model || null;
      // The exporter quarantines foreign judges, so they are not eligible evidence here either.
      if (reviewer && !BASELINE_REVIEWERS.has(reviewer)) continue;
      const key = `${tag}|${family}`;
      if (!DISK.has(key)) DISK.set(key, []);
      DISK.get(key).push({ run, kind, priority, score: v.overall_score, stamp: v.timestamp || null, reviewer });
    }
  }
}
const diskCandidates = (tag, familyId) => DISK.get(`${tag}|${familyId}`) || [];
const eligibleFor = (lang, tag, familyId) => {
  const wantKind = lang.suppliedDirective ? 'steered' : 'base';
  return diskCandidates(tag, familyId).filter(c => c.kind === wantKind);
};

const data = readJson(EXPORT);
if (!data || !data.languages) {
  console.error(`FATAL: cannot read ${path.relative(ROOT, EXPORT)}`);
  process.exit(2);
}
const LANGS = Object.entries(data.languages);
const CELLS = [];
for (const [tag, l] of LANGS) {
  for (const [familyId, c] of Object.entries(l.cells || {})) CELLS.push({ tag, lang: l, familyId, cell: c });
}

// ------------------------------------------------------------------ identity
check('identity.datasetVersion present', () =>
  typeof data.datasetVersion === 'string' && /^dsv-[0-9a-f]{16}$/.test(data.datasetVersion)
    ? pass(data.datasetVersion) : fail(`got ${JSON.stringify(data.datasetVersion)}`));

check('identity.contentHash matches payload', () => {
  const payload = { tierRule: data.tierRule, modelCatalog: data.modelCatalog, languages: data.languages };
  const recomputed = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const derived = 'dsv-' + recomputed.slice(0, 16);
  if (recomputed !== data.contentHash) return fail(`contentHash ${data.contentHash.slice(0, 16)}… != recomputed ${recomputed.slice(0, 16)}…`);
  if (derived !== data.datasetVersion) return fail(`datasetVersion ${data.datasetVersion} != derived ${derived}`);
  // The hash deliberately covers tierRule + modelCatalog + languages and nothing else; the
  // summary block is derived data, so it is recomputed by the stats checks below instead.
  return pass(`${data.datasetVersion} (${recomputed.slice(0, 12)}…), hash covers tierRule+modelCatalog+languages`);
});

check('identity.stats block matches recomputation from cells', () => {
  const want = {
    languages: LANGS.length,
    cells: CELLS.length,
    measuredCells: CELLS.filter(c => c.cell.selected).length,
    notMeasuredCells: CELLS.filter(c => !c.cell.selected).length,
  };
  const problems = [];
  for (const [k, v] of Object.entries(want)) if (data.stats[k] !== v) problems.push(`${k}=${data.stats[k]} (recomputed ${v})`);
  const cov = {};
  for (const f of ALL_FAMILIES) cov[f] = { measured: 0, notMeasured: 0 };
  for (const { familyId, cell } of CELLS) {
    if (!cov[familyId]) continue;
    cell.selected ? cov[familyId].measured++ : cov[familyId].notMeasured++;
  }
  for (const f of ALL_FAMILIES) {
    const got = data.stats.coveragePerFamily[f] || {};
    if (got.measured !== cov[f].measured || got.notMeasured !== cov[f].notMeasured)
      problems.push(`${f} coverage ${got.measured}/${got.notMeasured} (recomputed ${cov[f].measured}/${cov[f].notMeasured})`);
  }
  // storedVsDerivedMismatch and cellsWithUnselectedVariants are headline numbers too: they are
  // quoted in the plan and in the sign-off report, so they are recomputed rather than trusted.
  let mismatch = 0, withVariants = 0;
  for (const { cell } of CELLS) {
    if (cell.selected && cell.selected.storedTier && cell.selected.storedTier !== cell.selected.derivedTier) mismatch++;
    if ((cell.variants || []).length) withVariants++;
  }
  if (data.stats.storedVsDerivedMismatch !== mismatch) problems.push(`storedVsDerivedMismatch=${data.stats.storedVsDerivedMismatch} (recomputed ${mismatch})`);
  if (data.stats.cellsWithUnselectedVariants !== withVariants) problems.push(`cellsWithUnselectedVariants=${data.stats.cellsWithUnselectedVariants} (recomputed ${withVariants})`);
  const pending = CELLS.filter(c => !c.cell.selected).map(c => `${c.tag}/${c.familyId}`).sort();
  const declared = [...(data.stats.pendingCells || [])].sort();
  if (pending.join(',') !== declared.join(',')) problems.push(`pendingCells differ (${declared.length} declared, ${pending.length} recomputed)`);
  const support = {};
  for (const [, l] of LANGS) {
    if (l.support === 'SOURCE') continue; // the exporter counts only non-source states
    support[l.support] = (support[l.support] || 0) + 1;
  }
  for (const [k, v] of Object.entries(support)) {
    if ((data.stats.support || {})[k] !== v) problems.push(`support.${k}=${(data.stats.support || {})[k]} (recomputed ${v})`);
  }
  const sourceCount = LANGS.filter(([, l]) => l.support === 'SOURCE').length;
  if (sourceCount !== 1) problems.push(`expected exactly one SOURCE language, found ${sourceCount}`);
  return problems.length ? fail(problems.slice(0, 4).join(' | ')) : pass(`${want.measuredCells}/${want.cells} measured, coverage + pending + support all reproduce`);
});

// ------------------------------------------------------------------ selection invariants
check('cells.evidence matches the verdict files on disk', () => {
  // An eligible verdict file that the export did not select is a dropped measurement. An
  // export claiming `measured` with nothing on disk is a fabricated one. Both fail.
  const dropped = [];
  const fabricated = [];
  for (const { tag, lang, familyId, cell } of CELLS) {
    const eligible = eligibleFor(lang, tag, familyId);
    if (cell.selected && !eligible.length) fabricated.push(`${tag}/${familyId}`);
    if (!cell.selected && eligible.length) dropped.push(`${tag}/${familyId} (${eligible.length} eligible on disk)`);
  }
  if (fabricated.length) return fail(`${fabricated.length} measured cells have no eligible verdict file: ${fabricated.slice(0, 5).join(', ')}`);
  if (dropped.length) return fail(`${dropped.length} cells ignored an eligible verdict file: ${dropped.slice(0, 5).join(', ')}`);
  return pass('924 cells agree with disk');
});

check('cells.measured score matches the verdict file', () => {
  const bad = [];
  for (const { tag, lang, familyId, cell } of CELLS) {
    const s = cell.selected;
    if (!s) continue;
    const match = eligibleFor(lang, tag, familyId).find(c => c.run === s.sourceRun && Number(c.score.toFixed(2)) === s.score);
    if (!match) bad.push(`${tag}/${familyId} ${s.score} not found in ${s.sourceRun}`);
  }
  return bad.length ? fail(`${bad.length}: ${bad.slice(0, 5).join(', ')}`) : pass('0');
});

check('cells.selected never a variant run', () => {
  const bad = CELLS.filter(({ cell }) => cell.selected && VARIANT_RUNS.has(cell.selected.sourceRun));
  return bad.length ? fail(`${bad.length} variant runs selected: ${bad.slice(0, 5).map(c => `${c.tag}/${c.familyId}=${c.cell.selected.sourceRun}`).join(', ')}`) : pass('0');
});

check('cells.selection honours the declared run priority', () => {
  // The exporter sorts by `priority`, which must therefore travel with the candidate. If it
  // does not, precedence silently degrades to "newest stamp wins" -- the bug this check exists
  // to catch.
  const bad = [];
  for (const { tag, lang, familyId, cell } of CELLS) {
    const s = cell.selected;
    if (!s) continue;
    if (typeof s.priority !== 'number') { bad.push(`${tag}/${familyId}: selected cell carries no priority`); continue; }
    const eligible = eligibleFor(lang, tag, familyId);
    const best = Math.max(...eligible.map(c => c.priority));
    if (s.priority !== best) bad.push(`${tag}/${familyId}: picked priority ${s.priority}, ${best} available`);
  }
  return bad.length ? fail(`${bad.length}: ${bad.slice(0, 5).join('; ')}`) : pass('every selection uses the highest eligible run priority');
});

check('cells.directive tags select only steered runs', () => {
  const bad = [];
  for (const { tag, lang, cell } of CELLS) {
    if (!cell.selected) continue;
    const hasDirective = Boolean(lang.suppliedDirective);
    if (hasDirective && cell.selected.kind !== 'steered') bad.push(`${tag} has directive but chose ${cell.selected.sourceRun}`);
    if (!hasDirective && cell.selected.kind !== 'base') bad.push(`${tag} has no directive but chose ${cell.selected.sourceRun}`);
  }
  return bad.length ? fail(`${bad.length}: ${bad.slice(0, 5).join('; ')}`) : pass('0');
});

check('cells.derivedTier follows the single tier rule', () => {
  const bad = [];
  for (const { tag, familyId, cell } of CELLS) {
    if (!cell.selected) continue;
    const s = cell.selected;
    if (deriveTier(s.score, s.subScores, s.knockout) !== s.derivedTier) bad.push(`${tag}/${familyId} stored ${s.derivedTier}`);
  }
  return bad.length ? fail(`${bad.length}: ${bad.slice(0, 5).join(', ')}`) : pass('0');
});

check('cells.selected reviewer is the baseline reviewer or a recorded gap', () => {
  const foreign = [];
  let gaps = 0;
  for (const { tag, familyId, cell } of CELLS) {
    if (!cell.selected) continue;
    const r = cell.selected.reviewerModel;
    if (!r) gaps++;
    else if (!BASELINE_REVIEWERS.has(r)) foreign.push(`${tag}/${familyId}=${r}`);
  }
  if (foreign.length) return fail(`${foreign.length} cells from a non-baseline judge: ${foreign.slice(0, 5).join(', ')}`);
  return gaps ? warn(`${gaps} cells with no reviewerModel (known gap, A acceptance)`) : pass('0');
});

// ------------------------------------------------------------------ judge cohort
check('cohort.non-baseline verdict files are quarantined, never selected', () => {
  let onDisk = 0;
  const judges = new Set();
  for (const [, dir] of SOURCE_DIRS) {
    for (const family of ALL_FAMILIES) {
      const d = path.join(ROOT, dir, family);
      if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d)) {
        if (!f.endsWith('.json')) continue;
        const v = readJson(path.join(d, f));
        if (!v || typeof v.overall_score !== 'number') continue;
        const r = v.reviewer_model;
        if (r && !BASELINE_REVIEWERS.has(r)) { onDisk++; judges.add(r); }
      }
    }
  }
  if (!onDisk) return pass('no foreign-judge verdicts on disk');
  if (!fs.existsSync(QUARANTINE)) return fail(`${onDisk} foreign-judge cells on disk but no quarantine report`);
  const report = fs.readFileSync(QUARANTINE, 'utf8');
  const reported = Number((report.match(/Cells excluded: (\d+)/) || [])[1] || 0);
  const selected = CELLS.filter(({ cell }) => cell.selected && cell.selected.reviewerModel && !BASELINE_REVIEWERS.has(cell.selected.reviewerModel)).length;
  if (selected) return fail(`${selected} quarantined-judge cells were selected`);
  return reported === onDisk
    ? pass(`${reported} cells quarantined from ${[...judges].join(', ')}`)
    : fail(`report says ${reported}, disk has ${onDisk}`);
});

// ------------------------------------------------------------------ language derivation
check('lang.support follows the declared states', () => {
  const bad = [];
  for (const [tag, l] of LANGS) {
    const measured = ALL_FAMILIES.filter(f => l.cells[f] && l.cells[f].selected);
    const best = measured.map(f => l.cells[f].selected).sort((a, b) => (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) || b.score - a.score)[0];
    let want;
    if (l.isSource) want = 'SOURCE';
    else if (best && OK_TIERS.has(best.derivedTier)) want = 'SUPPORTED';
    else if (measured.length < ALL_FAMILIES.length) want = 'INDETERMINATE';
    else want = 'UNSUPPORTED_LOCAL';
    if (l.support !== want) bad.push(`${tag}: ${l.support} != ${want}`);
  }
  return bad.length ? fail(`${bad.length}: ${bad.slice(0, 5).join('; ')}`) : pass('0');
});

check('lang.small-hybrid RED set (definition + cardinality)', () => {
  // The index quotes this set to scope the samples in steps F and G, so it is computed here
  // rather than asserted from memory. Definition: the language's BEST MEASURED small family,
  // ranked by derived tier then score, is below ACCEPTABLE.
  const RANK = { EXCELLENT: 4, GOOD: 3, ACCEPTABLE: 2, NOT_RECOMMENDED: 1, NOT_EVALUATED: 0 };
  const red = [];
  const unmeasurable = [];
  for (const [tag, l] of LANGS) {
    if (l.isSource) continue;
    const measured = SMALL.map(f => l.cells[f]).filter(c => c && c.selected);
    if (!measured.length) { unmeasurable.push(tag); continue; }
    const best = measured.sort((a, b) => (RANK[b.selected.derivedTier] - RANK[a.selected.derivedTier]) || (b.selected.score - a.selected.score))[0];
    if (!OK_TIERS.has(best.selected.derivedTier)) red.push(tag);
  }
  const withDirective = red.filter(t => data.languages[t].suppliedDirective).length;
  // Three distinct groups inside the RED set -- conflating them is what produced the earlier
  // wrong "red-floor is 128" claim:
  //   allFour     : every family measured, so the RED is a real verdict
  //   redFloor    : ...and no family in any mode reaches ACCEPTABLE (D4: red-floor needs all four)
  //   capped      : ...but a heavy family does reach ACCEPTABLE (red-mode-capped territory)
  //   partial     : at least one family unmeasured, so absence must stay `not measured`
  const reachesSomething = t => ALL_FAMILIES.some(f => data.languages[t].cells[f] && data.languages[t].cells[f].selected && OK_TIERS.has(data.languages[t].cells[f].selected.derivedTier));
  const unmeasuredSomewhere = t => ALL_FAMILIES.some(f => !(data.languages[t].cells[f] && data.languages[t].cells[f].selected));
  const reachNothing = red.filter(t => !reachesSomething(t)).length;
  const partial = red.filter(unmeasuredSomewhere).length;
  const redFloor = reachNothing - partial; // reach-nothing AND fully measured
  const capped = red.length - reachNothing; // heavy reaches ACCEPTABLE
  const expected = { red: 121, withDirective: 47, redFloor: 75, partial: 38, capped: 8, unmeasurable: 15 };
  const got = { red: red.length, withDirective, redFloor, partial, capped, unmeasurable: unmeasurable.length };
  const detail = `RED ${got.red} (${got.withDirective} with directive) = ${got.redFloor} red-floor + ${got.partial} unmeasured-family + ${got.capped} capped by heavy; ${got.unmeasurable} unmeasurable`;
  // The partition is an invariant of the definition above, so it is checked before the recording: if it breaks,
  // the groups are no longer a partition and comparing counts against anything is meaningless.
  if (got.red !== got.redFloor + got.partial + got.capped) {
    return fail(`${detail} | cardinality broken: red != redFloor + partial + capped`);
  }
  const recorded = readRecordedRedSet();
  if (recorded.error) return fail(`${detail} | ${recorded.error}`);
  if (recorded.datasetId && data.contentHash && recorded.datasetId !== data.contentHash) {
    return fail(`${detail} | recorded against dataset ${String(recorded.datasetId).slice(0, 12)}, this is ${String(data.contentHash).slice(0, 12)} - re-record it`);
  }
  const drift = Object.keys(got).filter(k => recorded.counts[k] !== got[k]);
  return drift.length
    ? fail(`${detail} | differs from the recorded set (sha ${recorded.sha.slice(0, 12)}): ${drift.map(k => `${k} ${recorded.counts[k]}->${got[k]}`).join(', ')} | re-record it and review the change`)
    : pass(`${detail} (recorded sha ${recorded.sha.slice(0, 12)})`);
});

check('lang.reaches-nothing partitions into UNSUPPORTED_LOCAL and INDETERMINATE', () => {
  // D4/F-6: red-floor requires all four families measured. A language that reaches
  // ACCEPTABLE nowhere because heavy data is missing is `not measured`, never red-floor.
  // So the set that reaches nothing must be exactly UNSUPPORTED_LOCAL + INDETERMINATE,
  // and the all-four-measured subset of it must be exactly UNSUPPORTED_LOCAL.
  const reachesNothing = LANGS.filter(([, l]) => !l.isSource && !ALL_FAMILIES.some(f => l.cells[f] && l.cells[f].selected && OK_TIERS.has(l.cells[f].selected.derivedTier)));
  const floorAllFour = reachesNothing.filter(([, l]) => ALL_FAMILIES.every(f => l.cells[f] && l.cells[f].selected));
  const unsupported = LANGS.filter(([, l]) => l.support === 'UNSUPPORTED_LOCAL');
  const indeterminate = LANGS.filter(([, l]) => l.support === 'INDETERMINATE');
  const expected = new Set([...unsupported, ...indeterminate].map(([t]) => t));
  const wrongSupport = reachesNothing.filter(([t, l]) => l.support !== 'UNSUPPORTED_LOCAL' && l.support !== 'INDETERMINATE')
    .map(([t, l]) => `${t}=${l.support}`);
  const missing = [...expected].filter(t => !reachesNothing.some(([x]) => x === t));
  const floorTags = new Set(floorAllFour.map(([t]) => t));
  const unsupportedTags = new Set(unsupported.map(([t]) => t));
  const floorNotUnsupported = [...floorTags].filter(t => !unsupportedTags.has(t));
  const unsupportedNotFloor = [...unsupportedTags].filter(t => !floorTags.has(t));
  const problems = [
    wrongSupport.length && `${wrongSupport.length} reach nothing but are neither UNSUPPORTED_LOCAL nor INDETERMINATE: ${wrongSupport.slice(0, 5).join(', ')}`,
    missing.length && `${missing.length} declared UNSUPPORTED_LOCAL/INDETERMINATE but reach ACCEPTABLE: ${missing.slice(0, 5).join(', ')}`,
    floorNotUnsupported.length && `${floorNotUnsupported.length} all-four-measured and bad but not UNSUPPORTED_LOCAL: ${floorNotUnsupported.slice(0, 5).join(', ')}`,
    unsupportedNotFloor.length && `${unsupportedNotFloor.length} UNSUPPORTED_LOCAL without all four measured (must be not measured): ${unsupportedNotFloor.slice(0, 5).join(', ')}`,
  ].filter(Boolean);
  if (problems.length) return fail(problems.join(' | '));
  return pass(`${floorAllFour.length} red-floor (all four measured), ${reachesNothing.length - floorAllFour.length} INDETERMINATE reach nothing but stay not measured`);
});

check('lang.source and zero-measurement handling', () => {
  const en = data.languages.en;
  if (!en || en.support !== 'SOURCE') return fail('en is not SOURCE');
  const zero = LANGS.filter(([, l]) => !l.isSource && !ALL_FAMILIES.some(f => l.cells[f] && l.cells[f].selected));
  const wrong = zero.filter(([, l]) => l.support !== 'INDETERMINATE');
  return wrong.length ? fail(`${wrong.length} zero-measurement languages not INDETERMINATE: ${wrong.slice(0, 5).map(([t]) => t).join(', ')}`) : pass(`en SOURCE, ${zero.length} zero-measurement languages INDETERMINATE`);
});

check('lang.alias rows never conflict', () => {
  const pairs = [['he', 'iw'], ['id', 'in'], ['yi', 'ji']];
  const bad = [];
  for (const [canon, alias] of pairs) {
    const a = data.languages[alias];
    if (!a) { bad.push(`${alias} missing`); continue; }
    if (a.aliasOf !== canon) bad.push(`${alias}.aliasOf=${a.aliasOf} (want ${canon})`);
  }
  return bad.length ? fail(bad.join('; ')) : pass('he/iw, id/in, yi/ji');
});

// ------------------------------------------------------------------ named plan claims
const claim = (id, fn, expected) => check(id, () => {
  const got = fn();
  return got === expected ? pass(String(got)) : fail(`got ${got}, expected ${expected}`);
});

claim('claim.ar/12b is the steered 9.06 EXCELLENT run', () =>
  (() => { const c = data.languages.ar && data.languages.ar.cells['translategemma-12b']; return c && c.selected ? `${c.selected.score} ${c.selected.derivedTier} ${c.selected.kind}` : 'missing'; })(),
  '9.06 EXCELLENT steered');

claim('claim.hi bestFamily is 9B, never 27B', () => data.languages.hi && data.languages.hi.bestFamily, 'index-translate-9b');
claim('claim.be is measured NOT_RECOMMENDED with a knockout cause', () =>
  (() => { const c = data.languages.be.cells['index-translate-9b'].selected; return c ? `${c.derivedTier} ${c.knockout ? 'ko' : 'clean'}` : 'missing'; })(),
  'NOT_RECOMMENDED ko');
claim('claim.kr heavy families are unmeasured', () =>
  HEAVY.every(f => data.languages.kr.cells[f].evidence === 'not_measured') ? 'unmeasured' : 'measured', 'unmeasured');
claim('claim.ar directive is byte-identical to the control snapshot', () => {
  const steering = readJson(STEERING) || {};
  const snapshot = readJson(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.control_snapshot.json'));
  const current = steering.ar && steering.ar.instruction;
  const control = snapshot && (snapshot.ar && snapshot.ar.instruction);
  if (!control) return 'no control snapshot';
  return current === control ? 'identical' : `differs (${(current || '').split(/\s+/).length} vs ${control.split(/\s+/).length} words)`;
}, 'identical');

// ------------------------------------------------------------------ allowlist + provenance
check('allowlist.datasetVersion is current', () => {
  const a = readJson(ALLOWLIST);
  if (!a) return fail('allowlist missing');
  if (a.datasetVersion !== data.datasetVersion) return fail(`${a.datasetVersion} != ${data.datasetVersion}`);
  return pass(`${a.datasetVersion}, ${(a.tags || []).length} frozen tags`);
});

check('allowlist.no unlisted negative priming', () => {
  const a = readJson(ALLOWLIST) || { tags: [] };
  const allowed = new Set(a.tags || []);
  const re = /\b(never|do not|don't|avoid|must not|refrain from)\b/i;
  const offenders = LANGS.filter(([, l]) => l.suppliedDirective && re.test(l.suppliedDirective)).map(([t]) => t);
  const added = offenders.filter(t => !allowed.has(t));
  return added.length ? fail(`${added.length} new offenders: ${added.join(', ')}`) : pass(`${offenders.length} grandfathered, none new`);
});

check('provenance.selected cells carry stamp and reviewerModel (A acceptance gap)', () => {
  const missing = CELLS.filter(({ cell }) => cell.selected && (!cell.selected.stamp || !cell.selected.reviewerModel));
  const mislabelled = CELLS.filter(({ cell }) => cell.selected && cell.selected.provenance !== ((cell.selected.stamp && cell.selected.reviewerModel) ? 'stamped' : 'unstamped'));
  if (mislabelled.length) return fail(`${mislabelled.length} cells carry a provenance label that contradicts their stamps`);
  if (!missing.length) return pass('0 unstamped');
  return warn(`${missing.length} cells recorded as unstamped: ${missing.slice(0, 12).map(c => `${c.tag}/${c.familyId}`).join(', ')}${missing.length > 12 ? ', …' : ''}`);
});

check('provenance.every selected cell records the directive it was measured under (A-12)', () => {
  const steering = readJson(STEERING) || {};
  const bad = [];
  for (const { tag, lang, cell } of CELLS) {
    const s = cell.selected;
    if (!s) continue;
    const want = lang.suppliedDirective ? crypto.createHash('sha256').update(lang.suppliedDirective, 'utf8').digest('hex') : null;
    if (s.directiveHash !== want) bad.push(`${tag}: directiveHash mismatch`);
    const wantProv = !lang.suppliedDirective ? 'no-directive'
      : (REWRITTEN.has(tag) && s.stamp && s.stamp < '2026-11-18T12:00:00.000Z') ? 'measured_before_rewrite'
      : 'measured_under_current_text';
    if (s.directiveProvenance !== wantProv) bad.push(`${tag}: directiveProvenance ${s.directiveProvenance} != ${wantProv}`);
  }
  if (bad.length) return fail(`${bad.length}: ${bad.slice(0, 5).join('; ')}`);
  const before = CELLS.filter(({ cell }) => cell.selected && cell.selected.directiveProvenance === 'measured_before_rewrite').length;
  return pass(`${before} cells flagged measured_before_rewrite across ${[...REWRITTEN].length} rewritten tags`);
});

check('provenance.rewritten-directive tags are the known set', () => {
  // The rewrite kept `previous_instruction` for 9 tags. For 8 of them that value was recorded
  // AFTER the overwrite, so it equals the current text and the old wording survives only in
  // git -- which is exactly why a hash at measurement time is required.
  const steering = readJson(STEERING) || {};
  const flagged = Object.keys(steering).filter(t => steering[t] && steering[t].previous_instruction).sort();
  const lost = flagged.filter(t => steering[t].previous_instruction === steering[t].instruction);
  if (flagged.join(',') !== [...REWRITTEN].sort().join(',')) return fail(`steering file flags [${flagged.join(', ')}], plan says [${[...REWRITTEN].sort().join(', ')}]`);
  return warn(`${flagged.length} rewritten tags; ${lost.length} lost their previous text (${lost.join(', ')}); only ${flagged.length - lost.length} retain it`);
});

// ------------------------------------------------------------------ determinism
check('regen.exporter is deterministic and matches the committed artifact', () => {
  if (!REGENERATE) return warn('skipped (pass --regenerate)');
  const before = fs.readFileSync(EXPORT);
  const allowBefore = fs.readFileSync(ALLOWLIST);
  execFileSync(process.execPath, [EXPORTER], { stdio: 'ignore' });
  const run1 = fs.readFileSync(EXPORT);
  const allow1 = fs.readFileSync(ALLOWLIST);
  execFileSync(process.execPath, [EXPORTER], { stdio: 'ignore' });
  const run2 = fs.readFileSync(EXPORT);
  const allow2 = fs.readFileSync(ALLOWLIST);
  if (!run1.equals(run2)) return fail('two consecutive export runs differ');
  if (!allow1.equals(allow2)) return fail('two consecutive allowlist runs differ');
  if (!before.equals(run1)) return fail('regen changed the export: the committed artifact was stale or hand-edited');
  if (!allowBefore.equals(allow1)) return fail('regen changed the allowlist: the committed artifact was stale or hand-edited');
  return pass(`export and allowlist byte-identical across two runs (${run1.length} bytes)`);
});

// ------------------------------------------------------------------ report
const width = Math.max(...results.map(r => r.id.length));
let failures = 0, warnings = 0;
console.log(`verify_routing_contract — ${data.datasetVersion}\n`);
for (const r of results) {
  if (r.status === 'FAIL') failures++;
  if (r.status === 'WARN') warnings++;
  const label = r.status === 'PASS' ? 'PASS' : r.status === 'WARN' ? 'WARN' : 'FAIL';
  console.log(`${label}  ${r.id.padEnd(width)}  ${r.detail}`);
}
console.log(`\n${results.length - failures - warnings} pass, ${warnings} warn, ${failures} fail`);
if (warnings && STRICT) {
  console.log('--strict: warnings count as failures');
  process.exit(1);
}
process.exit(failures ? 1 : 0);
