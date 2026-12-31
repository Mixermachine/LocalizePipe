#!/usr/bin/env node
'use strict';
/**
 * Offline re-score of every stored configuration under sev-v2. READ-ONLY on evidence: it writes one report and
 * nothing else, and it makes no judge call.
 *
 * Why this exists: the ladder decided 160 configurations with a rank-move sign test that counts rank steps, so it is
 * blind to a large harm change built from symmetric moves (`wo` 960 harm drop, p 1.000). The rule that replaced it is
 * eval/steering/decision_rule_sev2.json. Before any money is spent on confirmations, the corpus is asked what the new
 * rule says about it - including a blind split, because a rule that only promotes the seven cells examined by hand is
 * hindsight-fitted and must be rejected.
 *
 *   node eval/scripts/rescore_multiscript.js [--write]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadLadder, rowRanks, harmOf, dominanceOk } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const REPORTS = path.join(ROOT, 'eval', 'reports');
const WRITE = process.argv.includes('--write');
// A baseline is a regime, not a constant. Plan A compares a tuned ("minimal directive") baseline against shipped
// directives, and that stimulus may never be pooled with the empty-directive one, so the arm is a parameter and the
// regime is stamped into every result.
const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};
const BASELINE_ARM = arg('baseline', 'A0');
const BASELINE_REGIME_DECLARED = arg('baseline-regime', null);
const BASELINE_MAP_FILE = arg('baseline-map', null);


// The seven configurations examined by hand before the rule existed. Everything else is the blind set.
const SEEN = new Set([
  'tt-Latn|translategemma-12b', 'bjn-Latn|translategemma-12b', 'uz-Cyrl|translategemma-12b',
  'wo|translategemma-12b', 'mg|index-translate-9b', 'sd-Deva|translategemma-12b', 'ha|translategemma-12b',
]);

const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

// Script compliance is measurable WITHOUT the judge: it compares the delivered text to the script the tag names. The
// judge cannot do this for every script - its SCRIPT_RANGES has no U+19xx block at all, so Limbu is invisible to it -
// which is how a Limbu cell was promoted while delivering Devanagari for 86% of its rows.
const SCRIPT_RES = {
  Latin: /[A-Za-zÀ-ɏḀ-ỿ]/,
  Cyrillic: /[Ѐ-ӿԀ-ԯ]/,
  Devanagari: /[ऀ-ॿ]/,
  Bengali: /[ঀ-৿]/,
  Gurmukhi: /[਀-੿]/,
  Arabic: /[؀-ۿݐ-ݿ]/,
  Limbu: /[ᤀ-᥏]/,
  Tifinagh: /[ⴰ-⵿]/,
  Nko: /[߀-߿]/,
  Ethiopic: /[ሀ-፿]/,
  Han: /[一-鿿]/,
};
const scriptDominant = text => {
  let best = null;
  for (const [name, re] of Object.entries(SCRIPT_RES)) {
    const n = (String(text).match(new RegExp(re.source, 'g')) || []).length;
    if (n && (!best || n > best.n)) best = { name, n };
  }
  return best ? best.name : 'none';
};
const PROFILES = readJson(path.join(ROOT, 'eval', 'steering', 'script_profiles.json'));
// Per-configuration override: "tag|family" -> arm. Lets one report mix regimes without guessing.
// Regimes are DECLARED per arm, never inferred. The first version stamped every override 'minimal-directive', so an
// A0 override inside a B1 run would have been labelled as the tuned regime - a stamp that can positively certify the
// pooling it exists to prevent.
const REGIME_OF_ARM = { A0: 'empty-directive', B1: 'minimal-directive' };
const baselineMapFile = BASELINE_MAP_FILE ? (readJson(path.resolve(ROOT, BASELINE_MAP_FILE)) || {}) : {};
const BASELINE_MAP = baselineMapFile.arms || {};
// A per-cell regime may be declared beside the arm, so a mixed report states each cell's regime explicitly rather than
// inheriting one. Absent that, the arm's own regime applies, and an undeclared arm says so.
const BASELINE_MAP_REGIME = baselineMapFile.regimes || {};
// STRICT: an undeclared arm gets 'unknown-regime'. The first fix fell back to the run's own regime, so mapping one cell
// to an undeclared arm stamped it with whatever the run happened to be - and the report header inferred its stamp from
// `BASELINE_ARM === 'A0'` instead of from the table. Both are the same defect in miniature: a label derived from context
// rather than from the thing being labelled.
const regimeOf = (arm) => REGIME_OF_ARM[arm] || 'unknown-regime';
const baselineArmFor = (cfg) => BASELINE_MAP[`${cfg.tag}|${cfg.family}`] || BASELINE_ARM;
function scriptCompliance(tag, tx) {
  const prof = PROFILES && PROFILES.profiles && (PROFILES.profiles[tag] || PROFILES.profiles[String(tag).split('-')[0]]);
  if (!prof || prof.kind !== 'explicit-script-tag' || !prof.expectedScripts || !prof.expectedScripts.length) return null;
  const rows = Object.values(tx || {});
  if (!rows.length) return null;
  const ok = rows.filter(r => prof.expectedScripts.includes(scriptDominant(r.normalized_translation || r.raw_translation || ''))).length;
  return { expected: prof.expectedScripts, ok, n: rows.length, rate: ok / rows.length, detectorGap: prof.detectorGap === true };
}
const ladder = loadLadder();
const ruleRaw = fs.readFileSync(path.join(ROOT, 'eval', 'steering', 'decision_rule_sev2.json'), 'utf8');
const ruleSha = crypto.createHash('sha256').update(ruleRaw).digest('hex');

// A single generation pair cannot certify: sev-v2 r5 needs >=3 independent pairs and a t interval at df = n-1.
// What a single pair CAN do is screen against the one replication the corpus owns - the judge re-reading identical
// bytes. Using 2.80*z on a row-level sigma here (the old code) was the retired known-sigma interval applied to rows
// treated as independent observations: it rewarded a 200-harm cosmetic sweep and penalised three fixed unreadable rows.
const NOISE_FILE = path.join(ROOT, 'eval', 'steering', 'judge_noise.json');
const NOISE = readJson(NOISE_FILE) || { q95: 335, sigmaHat: 165, n: 0 };
const SCREEN_BAND = NOISE.q95;

const verdicts = (round, arm, family, tag) =>
  readJson(path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`, 'verdicts_v3', family, `${tag}.json`));

// Paired per-row harm deltas between two verdict files.
function pair(test, base) {
  const rb = rowRanks(base, null, ladder), rc = rowRanks(test, null, ladder);
  const rows = [];
  let rank0Base = 0, rank0Cand = 0, rank1Base = 0, rank1Cand = 0;
  const Hb = [0, 0, 0, 0, 0], Hc = [0, 0, 0, 0, 0];
  for (const [row, a] of rb) {
    const b = rc.get(row);
    if (b === undefined) continue;
    Hb[a]++; Hc[b]++;
    if (a === 0) rank0Base++;
    if (b === 0) rank0Cand++;
    if (a <= 1) rank1Base++;
    if (b <= 1) rank1Cand++;
    rows.push({ row, delta: ladder.costOf(a) - ladder.costOf(b), a0b: a === 0 ? 1 : 0, a0c: b === 0 ? 1 : 0 });
  }
  const harmBase = harmOf(Hb, ladder.costOf), harmCand = harmOf(Hc, ladder.costOf);
  const drop = harmBase - harmCand;
  const n = rows.length || 1;
  const mean = rows.reduce((s, r) => s + r.delta, 0) / n;
  const sd = Math.sqrt(rows.reduce((s, r) => s + (r.delta - mean) ** 2, 0) / Math.max(1, n - 1));
  // sigma_total: the larger of the family's measured judge-flip floor and the row-level dispersion scaled to the total.
  // The floor is a LOWER bound on generation sigma (re-judging identical bytes removes generation variance), so taking
  // the max is the conservative choice available without fresh generations.
  const sigmaRowTotal = sd * Math.sqrt(n);
  // One definition, in lib/severity_rank.js. The local version wrapped each term in Math.max(0, ...), which forgives
  // the case where a worse rank got worse and made a cell look structurally sound that the ladder rule refuses.
  const dominance = dominanceOk(Hb, Hc);
  const r0 = rows.map(r => (r.a0c - r.a0b));   // per-row change in the rank-0 indicator
  const r0mean = r0.reduce((s, x) => s + x, 0) / n;
  const rank0Sd = Math.sqrt(r0.reduce((s, x) => s + (x - r0mean) ** 2, 0) / Math.max(1, n - 1));
  const nEff = rows.filter(r => Math.abs(r.delta) >= 10).length;
  // `dominanceOk: dominance` EXPLICITLY. Writing the key alone rebound to the imported function of the same name, so
  // the field held a function, JSON dropped it, and every cell read `dominanceOk: undefined` -> structureOk truthy.
  return { rows: n, Hb, Hc, harmBase, harmCand, drop, sd, sigmaRowTotal, rank0Base, rank0Cand, rank0Sd, rank1Base, rank1Cand, dominanceOk: dominance, nEff };
}

function classify(cell, floorHarm, floorMeasured) {
  const sigmaTotal = Math.max(floorHarm || 0, cell.sigmaRowTotal);
  const mdes = SCREEN_BAND;
  const dropLcb = cell.drop - SCREEN_BAND;
  const dropUcb = cell.drop + SCREEN_BAND;
  const dRank0 = cell.rank0Cand - cell.rank0Base;
  // Safety is decided on the observed count, with the interval REPORted. A margin-0 interval on a 44-row count is
  // unpowered: with the real indicator sd it demands a 4-row drop before a cell is even allowed to be non-inferior,
  // which rejects 143 of 160 cells for arithmetic reasons rather than for harm. The operator's rule is "unreadable
  // must not rise", so a rise of one row is refused and a drop is never punished for being small.
  const rank0Se = Math.sqrt(cell.rows) * (cell.rank0Sd || 0);
  const rank0Ucb = dRank0 + 1.96 * rank0Se;   // reported only; the safety gate is the count itself
  const rank1Rise = cell.rank1Cand > cell.rank1Base;
  const safetyOk = dRank0 <= 0;
  const structureOk = cell.dominanceOk && !rank1Rise;
  let verdict, why;
  // "Harmful" means confidently harmful: an interval entirely below zero. A drop of -1 harm on a cell whose noise is
  // +-200 is not a reason to reject a candidate, it is a reason to say no worthwhile benefit was shown.
  const confidentlyHarmful = dropUcb < 0;
  if (!safetyOk || !structureOk || confidentlyHarmful) {
    verdict = 'rejected-for-harm';
    why = !safetyOk ? `rank-0 rows rose ${cell.rank0Base}->${cell.rank0Cand} (upper bound ${rank0Ucb.toFixed(1)})`
      : !cell.dominanceOk ? 'dominance fails'
      : rank1Rise ? `rank<=1 rows rose ${cell.rank1Base}->${cell.rank1Cand}`
      : `harm rose, interval below zero (${cell.drop.toFixed(0)})`;
  } else if (dropLcb > mdes) {
    // Under sev-v2 r5 a single generation pair can never certify (df=0), so this is a SCREENING label, not a claim.
    verdict = 'screened-in';
    why = `drop ${cell.drop.toFixed(0)} clears the judge band ${mdes.toFixed(0)} (q95 of ${NOISE.n} identical-byte re-judgements); screening only, n=1 cannot certify`;
  } else if (dropUcb < mdes) {
    verdict = 'no-worthwhile-benefit';
    why = `drop ${cell.drop.toFixed(0)} is inside the judge band ${mdes.toFixed(0)}`;
  } else {
    verdict = 'inconclusive';
    why = `interval [${dropLcb.toFixed(0)}, ${dropUcb.toFixed(0)}] spans MDES ${mdes.toFixed(0)}${floorMeasured ? '' : ' (floor unmeasured)'}`;
  }
  return { ...cell, sigmaTotal, mdes, dropLcb, dropUcb, dRank0, rank0Ucb, rank1Rise, safetyOk, structureOk, verdict, why };
}

// --------------------------------------------------------------------------- configurations
const reportFiles = fs.readdirSync(REPORTS).filter(f => /^multiscript_selection_.*\.json$/.test(f));
const configs = [];
for (const f of reportFiles) {
  const rep = readJson(path.join(REPORTS, f));
  if (!rep || !Array.isArray(rep.selected)) continue;
  for (const s of rep.selected) {
    configs.push({ round: rep.round, family: s.family, tag: s.tag, arms: (s.attempts || []).map(a => a.arm), report: f });
  }
}
if (!configs.length) { console.error('no configurations found'); process.exit(2); }

// A configuration measured twice is one configuration, not two. 8 keys appear in both an early wave and `msfix`
// (the shape retest); counting both inflated the corpus to 160 and would have double-weighted those cells in every
// proportion. The later round supersedes the earlier one, by execution order rather than by filename.
const ROUND_ORDER = ['ms1', 'ms2', 'ms3', 'ms4', 'ms5', 'ms6', 'ms7', 'ms8', 'ms9', 'ms10', 'ms11', 'ms12', 'ms13',
  'ms14', 'ms15', 'msfix', 'msbase2', 'msconf', 'ms13c', 'ms14c'];
// An unknown round used to rank 99, i.e. it silently won over every known round and its predecessor was filed as
// superseded - so a Plan A round would have replaced the A0 evidence it is meant to sit beside. Unknown rounds are now
// kept, not ranked, and the caller is told.
const rank = r => ROUND_ORDER.indexOf(r);
const superseded = [];
const unrankedRounds = new Set();
const unranked = [];
const keep = new Map();
for (const c of configs) {
  const k = `${c.tag}|${c.family}`;
  const prev = keep.get(k);
  const rc = rank(c.round), rp = prev ? rank(prev.round) : -2;
  if (rc === -1 || (prev && rp === -1)) {
    // One side of this key is a round nobody declared an order for. It is KEPT, but it is collected in its own array:
    // pushing into `configs` while iterating it is a self-feeding loop (reproduced: 3 items grew without bound), and
    // leaving it out of `keep` meant the cell was silently dropped while `unrankedRounds` claimed it had been kept.
    unrankedRounds.add(rc === -1 ? c.round : prev.round);
    unranked.push(c);
    continue;
  }
  if (!prev || rc > rp) {
    if (prev) superseded.push({ key: k, kept: c.round, dropped: prev.round });
    keep.set(k, c);
  } else superseded.push({ key: k, kept: prev.round, dropped: c.round });
}
configs.length = 0;
configs.push(...keep.values(), ...unranked);

// Floors come from the decision files, per family, as stored.
function floorFor(round, family) {
  const files = fs.readdirSync(REPORTS).filter(f => new RegExp(`^steering_${round}_decision_.*\\.json$`).test(f));
  for (const f of files) {
    const d = readJson(path.join(REPORTS, f));
    for (const c of Object.values((d && d.comparisons_detail) || {})) {
      if (c.family === family && c.ladder) return { floor: c.ladder.floorHarm || 0, measured: c.ladder.harmFloorMeasured === true };
    }
  }
  return { floor: 0, measured: false };
}

const out = [];
const inadmissible = [];
for (const cfg of configs) {
  const baseArm = baselineArmFor(cfg);
  const base = verdicts(cfg.round, baseArm, cfg.family, cfg.tag);
  const { floor, measured } = floorFor(cfg.round, cfg.family);
  let best = null;
  for (const arm of cfg.arms.length ? cfg.arms : ['T1a', 'T1b', 'T1c']) {
    const cand = verdicts(cfg.round, arm, cfg.family, cfg.tag);
    if (!base || !cand) continue;
    const cell = pair(cand, base);
    // A handful of paired rows is not a measurement. 64 of 152 configurations pair only ONE row, because their
    // baseline verdict is a whole-cell `language_failure`; scoring those produced 47 "no-worthwhile-benefit" verdicts
    // whose own definition says more rows would not help. They are inadmissible, not decided.
    if (!cell.rows) continue;
    if (cell.rows < 40) { inadmissible.push({ round: cfg.round, family: cfg.family, tag: cfg.tag, arm, rows: cell.rows }); continue; }
    const scored = classify({ ...cell, arm }, floor, measured);
    // Rank attempts by harm drop, never by smallest p (state rule 14).
    if (!best || scored.drop > best.drop) best = scored;
  }
  if (best && best.verdict === 'screened-in' && best.arm) {
    const tx = readJson(path.join(ROOT, 'eval', 'runs', `steering-${cfg.round}-${best.arm}`, 'translations', cfg.family, `${cfg.tag}.json`));
    const sc = scriptCompliance(cfg.tag, tx);
    if (sc) {
      best.scriptCompliance = sc;
      if (sc.rate <= 0.5) {
        best.verdict = 'rejected-for-noncompliance';
        best.why = `delivered ${(sc.rate * 100).toFixed(0)}% of rows in ${sc.expected.join('+')}, the script its tag names`
          + (sc.detectorGap ? ' (the judge has no range for this script, so it cannot report the mismatch)' : '');
      }
    }
  }
  out.push({
    round: cfg.round, family: cfg.family, tag: cfg.tag,
    baselineArm: baseArm, baselineRegime: BASELINE_MAP_REGIME[`${cfg.tag}|${cfg.family}`] || regimeOf(baseArm),
    split: SEEN.has(`${cfg.tag}|${cfg.family}`) ? 'seen' : 'blind',
    ...(best || { verdict: 'inadmissible-baseline', why: 'fewer than 40 paired rows; not a measurement' }),
  });
}

// --------------------------------------------------------------------------- summary
const admissible = out.filter(r => r.verdict !== 'inadmissible-baseline');
const by = (k) => out.reduce((m, r) => (m[r[k]] = (m[r[k]] || 0) + 1, m), {});
const promoted = out.filter(r => r.verdict === 'screened-in');
const promotedBlind = promoted.filter(r => r.split === 'blind');

// Negative controls the rule must satisfy on stored data.
const controls = [];
const find = (tag, family) => out.find(r => r.tag === tag && r.family === family);
const pa = find('pa-Arab', 'translategemma-12b');
if (pa) controls.push({ control: 'pa-Arab/12b lands in rejected-for-harm', ok: pa.verdict === 'rejected-for-harm', got: pa.verdict });

const report = {
  ruleVersion: 'sev-v2', ruleSha256: ruleSha,
  baselineArm: BASELINE_ARM, baselineRegime: BASELINE_REGIME_DECLARED || regimeOf(BASELINE_ARM), ladderVersion: ladder.version, ladderSha256: ladder.sha256,
  generatedAt: new Date().toISOString(),
  note: 'Read-only screening re-score, no judge call. Under sev-v2 r5 (paired t interval, n>=3 independent pairs) a discovery cell can never certify, so confirmation-candidate means only "worth a confirmation round".',
  configurations: out.length,
  admissibleConfigurations: admissible.length,
  inadmissibleBaselines: { count: inadmissible.length, reason: 'fewer than 40 paired rows; the baseline verdict is a whole-cell language_failure or truncated', cells: inadmissible },
  supersededRounds: superseded,
  unrankedRounds: [...unrankedRounds],
  regimes: Object.fromEntries(Object.entries(REGIME_OF_ARM)),
  byVerdict: by('verdict'), bySplit: by('split'),
  promotedBlindCount: promotedBlind.length,
  blindCheck: {
    seen: out.filter(r => r.split === 'seen').length,
    blind: out.filter(r => r.split === 'blind').length,
    promotedSeen: promoted.filter(r => r.split === 'seen').map(r => `${r.tag}/${r.family}`),
    promotedBlind: promotedBlind.map(r => `${r.tag}/${r.family}`),
    conclusion: promotedBlind.length
      ? `rule generalises on this corpus: ${promotedBlind.length} promoted configuration(s) were never examined by hand`
      : 'blind generalisation NOT demonstrated on this corpus: no blind configuration clears both endpoints AND the '
        + 'script-compliance gate. That is not proof of hindsight fitting - it is an absence of evidence either way, '
        + 'and the rule may not be called validated.',
  },
  controls,
  results: out.sort((a, b) => (b.drop || -1e9) - (a.drop || -1e9)),
};

if (WRITE) {
  const target = path.join(REPORTS, 'multiscript_rescore_sev2.json');
  fs.writeFileSync(target, JSON.stringify(report, null, 2) + '\n');
  console.log(`wrote ${path.relative(ROOT, target)}`);
}
console.log(`rule ${report.ruleVersion} sha ${ruleSha.slice(0, 12)} · ${report.configurations} configurations`);
console.log('verdicts:', JSON.stringify(report.byVerdict));
console.log('split:', JSON.stringify(report.bySplit), '| promoted from blind:', report.promotedBlindCount);
console.log('controls:', controls.map(c => `${c.ok ? 'OK' : 'FAIL'} ${c.control} (${c.got})`).join(' · ') || 'none available');
console.log('\nTop promotions:');
for (const r of promoted.slice(0, 12)) console.log(`  ${r.tag}/${r.family} ${r.split.padEnd(5)} drop ${String(Math.round(r.drop)).padStart(5)} LCB ${String(Math.round(r.dropLcb)).padStart(5)} MDES ${String(Math.round(r.mdes)).padStart(5)} neff ${r.nEff}`);
console.log('\nRejected for harm:');
for (const r of out.filter(x => x.verdict === 'rejected-for-harm').slice(0, 8)) console.log(`  ${r.tag}/${r.family} ${r.why}`);
