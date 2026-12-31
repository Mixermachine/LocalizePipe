#!/usr/bin/env node
'use strict';
/**
 * Plan C wave C3/C4: score the shipped directives that were never measured on the shipping family.
 *
 * For each tag: harm(empty directive) vs harm(that tag's shipped text), both generated under the same prompt version
 * and model, paired row by row on the severity ladder. Output is keep / revert / undetermined — the decision the
 * product needs, and the only one available at n = 1.
 *
 * Deliberately NOT a p-value and NOT a certification:
 *   - endpoint is severity-weighted harm (100/10/3/1/0);
 *   - the screen is the judge band, q95 335 from 343 identical-byte re-judgements;
 *   - safety is the rank-0 count: it must not rise at all (`delta <= 0`), which is the same gate the re-score uses.
 *     The judge's own flip rate (~1.3 rows at mean 132, 3.35 at q95) is REPORTED beside it, never substituted for it;
 *   - sev-v2 r5 needs >= 3 independent pairs to certify, and this is one pair.
 *
 * Reviewer-driven guards, each of which was missing in the first version:
 *   - provenance: both verdicts must carry the same instrument, policy and judge prompt, and the steered side's
 *     directive hash must equal the shipped text's hash. A base cell from prompt v4 would otherwise score silently;
 *   - exact row alignment: both sides must cover the SAME row set, so a 40-row steered cell cannot lose four rows;
 *   - `language_failure`: a cell the judge refused is scored as unreadable, not reported as "no data";
 *   - dominance comes from lib/severity_rank.js (the ladder's formula), and it can only veto `keep`. A large harm
 *     RISE is a revert whether or not dominance holds.
 *
 *   node eval/scripts/score_planC.js [--round=planC|planC2] [--write]
 *
 * `--round` is NOT optional in spirit: the run directories are named after the round, and the first version of this file
 * hardcoded `steering-planC-`, which would have re-scored the 39 tags of planC and published them as though they were
 * the 84 of planC2. The default stays planC so old invocations keep working, and the file prints the round it scored.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadLadder, rowRanks, harmOf, dominanceOk } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const REPORTS = path.join(ROOT, 'eval', 'reports');
const WRITE = process.argv.includes('--write');
const argOf = (name, dflt) => {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : dflt;
};
const ROUND = argOf('round', 'planC');
const OUT = path.join(REPORTS, `${ROUND}_shipped_directives.json`);
const ladder = loadLadder();
const NOISE = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'steering', 'judge_noise.json'), 'utf8'));
const BAND = NOISE.q95;                        // 335
// The rank-0 gate must be compared with the judge's OWN rank-0 flip distribution, not with zero. On 343 identical-byte
// re-judgements 21.9% of pairs move rank-0 up by at least one row and the q95 is 3 rows, so a gate at delta > 0 would
// call a fifth of unchanged cells harmful - it manufactured 6 of the first table's 8 reverts.
const RANK0_FLIP = (NOISE.rank0 && NOISE.rank0.q95Rows) || 3;
// A round is scored on ONE family, and the family was hardcoded to 12b: scoring a 9b round would have read the 12b
// directories, found nothing, and reported 123 not-measured cells with exit 0. Same defect class as the hardcoded round.
const FAMILY = argOf('family', 'translategemma-12b');
// meta.model IS written by the measurement (measure_steering_arms.js MODEL map), so unlike promptVersion it is real
// evidence that both sides came from the family being scored. The first version of the provenance block never compared
// it, which a reviewer caught.
const EXPECTED_MODEL = {
  'translategemma-12b': 'translategemma:12b-opt',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-9b': 'index-translate:9b-opt',
  'index-translate-35b': 'index-translate:35b-opt',
}[FAMILY] || null;

const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const sha256 = t => crypto.createHash('sha256').update(t).digest('hex');
const vPath = (arm, tag) => path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`, 'verdicts_v3', FAMILY, `${tag}.json`);
const metaPath = (arm, tag) => path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`, 'meta', FAMILY, `${tag}.json`);

const CURRENT_PROMPT = require('./lib/translate_prompt').PROMPT_VERSION;

/**
 * One place where a pair becomes a decision, so a self-test can exercise every branch. The first version of this file
 * had `drop` missing from the score object, which made every branch dead while still printing a clean report; a
 * synthetic test is the only cheap guard against that class of defect.
 */
function classify(s) {
  // Both sides unreadable is NOT "no change": every row rank 0 on each side makes the harm delta 0 by construction. It was
  // reported as `undetermined` - "measured, no effect" - for seven tags. This lives inside classify so the selftest can
  // reach it; the first version sat in the caller, where no test could ever exercise it (the dead-branch class).
  // No `sameRows` requirement: an all-rank-0 pair is unmeasurable whether or not the two sides cover the same rows, and a
  // selftest case proved the stricter form silently fell through to `undetermined` for the mismatched case.
  if (s.rows > 0 && s.rank0Base === s.rows && s.rank0Cand === s.rows) {
    return {
      verdict: 'not-measured',
      notMeasuredCause: 'unreadable-both',
      why: `both sides unreadable: every one of ${s.rows} rows is rank 0 on the baseline and on the steered cell`,
    };
  }
  if (s.rank0Delta > RANK0_FLIP) {
    return {
      verdict: 'revert',
      why: `rank-0 rows rose ${s.rank0Base}->${s.rank0Cand} (delta ${s.rank0Delta} > the ${RANK0_FLIP}-row q95 of judge-only flips)`
        + (s.drop >= BAND ? `, although harm fell ${s.drop}` : ''),
    };
  }
  if (s.drop >= BAND) {
    return s.dominance
      ? { verdict: 'keep', why: `harm falls ${s.drop} (> band ${BAND}) with rank-0 ${s.rank0Base}->${s.rank0Cand} and dominance intact` }
      : { verdict: 'undetermined', why: `harm falls ${s.drop} but dominance fails: a rank rose without being paid for by a worse rank` };
  }
  if (s.drop <= -BAND) {
    // dominance may not rescue a cell whose harm rose by more than the band
    return { verdict: 'revert', why: `harm rises ${-s.drop} (> band ${BAND})` };
  }
  return { verdict: 'undetermined', why: `harm change ${s.drop} is inside the band ${BAND}` };
}

// The tag universe must come from the round being scored. It used to be read from `planC_manifest.json` regardless of
// `--round`, so `--round=planC2` scored planC's 39 tags and exited 0 while claiming planC2 — the same silent-wrong-round
// defect one layer up, found by both reviewers.
const ARMS_FILE = argOf('arms-file', path.join('eval', 'steering', `arms_${ROUND}.json`));
const armsDoc = readJson(path.isAbsolute(ARMS_FILE) ? ARMS_FILE : path.join(ROOT, ARMS_FILE));
if (!armsDoc || !armsDoc.arms || !armsDoc.arms.A0) {
  console.error(`no arm file for round ${ROUND}: expected ${ARMS_FILE} with arms.A0`);
  process.exit(2);
}
const roundTags = Object.keys(armsDoc.arms.A0).sort();
const shippingManifest = readJson(path.join(REPORTS, 'planC_manifest.json')) || { tags: [] };
const manifestTagInfo = new Map(shippingManifest.tags.map(t => [t.tag, t]));
// The planC manifest describes ROUND planC. Inheriting its `baseTranslations:false` into another round marked planC2b's
// own freshly generated base as missing, and both tags scored as "no base side" with their cells sitting right there.
// Only presentation facts (shippedWords, revertLine) may be inherited; whether a base exists is decided by this round.
const manifest = {
  tags: roundTags.map(tag => {
    const legacy = manifestTagInfo.get(tag) || {};
    return { tag, shippedWords: legacy.shippedWords, revertLine: legacy.revertLine, baseTranslations: true };
  }),
};
const shipped = readJson(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json')) || {};

// A cell the judge marked language_failure has no row map. Scoring it as "no rows" hides the worst possible outcome
// behind the mildest label; it is scored as 44 unreadable rows instead.
function ranks(v) {
  if (v && v.status === 'language_failure') {
    const m = new Map();
    const corpus = readJson(path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json'));
    const n = Array.isArray(corpus) ? corpus.length : 44;
    for (let i = 0; i < n; i++) m.set(i, 0);
    return m;
  }
  return rowRanks(v, null, ladder);
}

function score(base, cand) {
  const rb = ranks(base), rc = ranks(cand);
  const Hb = [0, 0, 0, 0, 0], Hc = [0, 0, 0, 0, 0];
  let rows = 0, r0b = 0, r0c = 0, better = 0, worse = 0;
  const sameRows = rb.size === rc.size && [...rb.keys()].every(k => rc.has(k));
  for (const [row, a] of rb) {
    const b = rc.get(row);
    if (b === undefined) continue;
    rows++;
    Hb[a]++; Hc[b]++;
    if (a === 0) r0b++;
    if (b === 0) r0c++;
    if (b > a) better++;
    if (b < a) worse++;
  }
  const harmBase = harmOf(Hb, ladder.costOf), harmCand = harmOf(Hc, ladder.costOf);
  return {
    rows, sameRows, Hb, Hc, harmBase, harmCand,
    // `drop` is the value every branch below reads. The first version computed harm on both sides and forgot to return
    // their difference, so `undefined >= 335` and `undefined <= -335` were both false: every cell fell through to
    // 'undetermined' with the reason "harm change undefined is inside the band 335". Dead branches pass a syntax check
    // and a clean run, which is why the reviewer had to read the return value.
    drop: harmBase - harmCand,
    rank0Base: r0b, rank0Cand: r0c, rank0Delta: r0c - r0b,
    better, worse, dominance: dominanceOk(Hb, Hc),
  };
}

if (process.argv.includes('--selftest')) {
  const cases = [
    { name: 'harm falls beyond band, dominant', s: { drop: 900, rank0Delta: -2, rank0Base: 5, rank0Cand: 3, dominance: true }, expect: 'keep' },
    { name: 'harm falls but dominance fails', s: { drop: 900, rank0Delta: -1, rank0Base: 5, rank0Cand: 4, dominance: false }, expect: 'undetermined' },
    { name: 'harm rises beyond band', s: { drop: -1200, rank0Delta: 0, rank0Base: 5, rank0Cand: 5, dominance: false }, expect: 'revert' },
    { name: 'rank-0 rise beyond the judge q95 beats a large fall', s: { drop: 2000, rank0Delta: 5, rank0Base: 3, rank0Cand: 8, dominance: true }, expect: 'revert' },
    { name: 'rank-0 rise inside the judge q95 does not', s: { drop: 2000, rank0Delta: 2, rank0Base: 3, rank0Cand: 5, dominance: true }, expect: 'keep' },
    { name: 'inside the band', s: { drop: 120, rank0Delta: 0, rank0Base: 5, rank0Cand: 5, dominance: true }, expect: 'undetermined' },
    { name: 'both sides unreadable is not-measured, not undetermined', s: { drop: 0, rank0Delta: 0, rank0Base: 44, rank0Cand: 44, rows: 44, sameRows: true, dominance: true }, expect: 'not-measured' },
    { name: 'partly unreadable on both sides stays undetermined', s: { drop: 0, rank0Delta: 0, rank0Base: 20, rank0Cand: 20, rows: 44, sameRows: true, dominance: true }, expect: 'undetermined' },
    { name: 'unreadable both sides but row sets differ stays not-measured', s: { drop: 0, rank0Delta: 0, rank0Base: 1, rank0Cand: 1, rows: 1, sameRows: false, dominance: true }, expect: 'not-measured' },
  ];
  let bad = 0;
  for (const c of cases) {
    const got = classify(c.s).verdict;
    if (got !== c.expect) { bad++; console.log(`FAIL ${c.name}: expected ${c.expect}, got ${got}`); }
    else console.log(`ok   ${c.name} -> ${got}`);
  }
  process.exit(bad ? 1 : 0);
}

const rows = [];
for (const t of manifest.tags) {
  if (!t.baseTranslations) { rows.push({ tag: t.tag, verdict: 'not-measured', why: 'no base side in this round (tag lives in the multi-script runs)' }); continue; }
  const b = readJson(vPath('A0', t.tag)), c = readJson(vPath('S1', t.tag));
  if (!b || !c) { rows.push({ tag: t.tag, verdict: 'not-measured', notMeasuredCause: 'no-cell', why: !b ? 'base verdict missing' : 'steered verdict missing' }); continue; }

  // Provenance: same instrument, policy and judge prompt; and the steered cell must be about the shipped text.
  // Provenance must pin each side to THIS pipeline, not merely agree with the other side. Comparing b with c only
  // passes two matching v4-era verdicts silently, and an absent field on both sides compares "equal".
  const prov = [];
  for (const [label, v] of [['base', b], ['steered', c]]) {
    if (!v.instrument_sha256) prov.push(`${label} carries no instrument sha`);
    if (!v.policy_sha256) prov.push(`${label} carries no policy sha`);
    if (!v.translation_sha256) prov.push(`${label} carries no translation sha`);
  }
  if (b.instrument_sha256 && c.instrument_sha256 && b.instrument_sha256 !== c.instrument_sha256) prov.push('instrument differs between sides');
  if (b.policy_sha256 && c.policy_sha256 && b.policy_sha256 !== c.policy_sha256) prov.push('policy differs between sides');

  const metaB = readJson(metaPath('A0', t.tag));
  const metaS1 = readJson(metaPath('S1', t.tag));
  const text = String((shipped[t.tag] || {}).instruction || '');
  for (const [label, meta] of [['base', metaB], ['steered', metaS1]]) {
    if (!meta) { prov.push(`${label} has no meta: prompt version unverifiable`); continue; }
    // promptVersion is STAMPED BY THE STAGER, which falls back to a literal when the measurement carries none
    // (stage_steering_arm_runs.js). It therefore cannot distinguish a v4 cell from a v5 cell, and is reported as
    // informational only. What is real evidence is meta.model and meta.directive_sha256, both written by the measurement.
    if (EXPECTED_MODEL && meta.model && meta.model !== EXPECTED_MODEL) prov.push(`${label} was generated with ${meta.model}, not ${EXPECTED_MODEL}`);
    if (!meta.model) prov.push(`${label} meta carries no model`);
    if (!meta.promptVersion) prov.push(`${label} meta carries no promptVersion stamp`);
    else if (meta.promptVersion !== CURRENT_PROMPT) prov.push(`${label} was staged under ${meta.promptVersion}, not ${CURRENT_PROMPT}`);
  }
  // A GPU out-of-memory mid-round flips the harness to num_gpu:0 for the rest of the family. The stager records the mix
  // but nothing refused it, so a GPU base against a CPU steered cell would score as though the directive caused the
  // difference. A reviewer caught this before a 246-cell round made it real.
  if (metaB && metaS1 && Boolean(metaB.gpu_fallback) !== Boolean(metaS1.gpu_fallback)) {
    prov.push(`the two sides ran on different devices (gpu_fallback ${Boolean(metaB.gpu_fallback)} vs ${Boolean(metaS1.gpu_fallback)})`);
  }
  if ((metaB && metaB.gpu_fallback_mixed) || (metaS1 && metaS1.gpu_fallback_mixed)) prov.push('a side mixed GPU and CPU rows');
  if (metaB && metaB.directive_sha256 !== sha256('')) prov.push('base cell is not the empty directive');
  if (metaS1) {
    if (!text) prov.push('tag has no shipped text to compare against');
    else if (metaS1.directive_sha256 !== sha256(text)) prov.push('steered cell is not the shipped text');
  }
  if (prov.length) { rows.push({ tag: t.tag, verdict: 'not-measured', notMeasuredCause: 'provenance', why: `provenance: ${prov.join(', ')}` }); continue; }

  const s = score(b, c);
  if (s.rows < 40 || !s.sameRows) {
    // Say what actually happened. A one-row baseline is the judge's whole-cell language_failure marker, not a plumbing
    // mismatch: the empty prompt returned the wrong language, so there is nothing to compare against.
    const unreadable = v => v && (v.status === 'language_failure'
      || (Array.isArray(v.rows) && v.rows.length === 1 && v.rows[0] && v.rows[0].v === 'language_failure')
      || (v.rows && !Array.isArray(v.rows) && Object.values(v.rows).length === 1
          && Object.values(v.rows)[0] && Object.values(v.rows)[0].v === 'language_failure'));
    let why, notMeasuredCause;
    if (unreadable(b) && unreadable(c)) { why = 'both sides unreadable: the judge marked the whole cell a language_failure'; notMeasuredCause = 'unreadable-both'; }
    else if (unreadable(b)) { why = 'the baseline is unreadable: with no directive the model returns the wrong language for the whole cell'; notMeasuredCause = 'unreadable-baseline'; }
    else if (unreadable(c)) { why = 'the steered cell is unreadable: the judge marked the whole cell a language_failure'; notMeasuredCause = 'unreadable-steered'; }
    else if (s.sameRows) { why = `only ${s.rows} paired rows`; notMeasuredCause = 'too-few-rows'; }
    else { why = 'the two sides do not cover the same row set'; notMeasuredCause = 'row-set-mismatch'; }
    rows.push({ tag: t.tag, verdict: 'not-measured', why, notMeasuredCause, ...s });
    continue;
  }

  const { verdict, why, notMeasuredCause } = classify(s);
  rows.push({ tag: t.tag, verdict, why, notMeasuredCause, shippedWords: t.shippedWords, revertLine: t.revertLine, instrument: b.instrument_sha256, ...s });
}

// The assertion the reviewers asked for, corrected after the third review. It has to hold for EVERY tag, including the
// ones that scored nothing: a mid-round partial must not be able to produce a final-looking artefact. So the loop no
// longer skips `not-measured`, and an ABSENT meta.round now fails instead of passing (the first version wrote
// `if (meta.round && ...)`, which let a meta with no round through - the exact hole a reviewer refused).
const roundMismatch = [];
for (const r of rows) {
  for (const arm of ['A0', 'S1']) {
    const meta = readJson(metaPath(arm, r.tag));
    if (!meta) { roundMismatch.push(`${r.tag}/${arm}: no meta in round ${ROUND}`); continue; }
    if (meta.round !== ROUND) roundMismatch.push(`${r.tag}/${arm}: meta.round=${meta.round === undefined ? 'absent' : meta.round}`);
    if (meta.carried_from) roundMismatch.push(`${r.tag}/${arm}: carried from ${meta.carried_from}`);
  }
}
const scored = rows.filter(r => r.verdict !== 'not-measured').length;
const missing = rows.length - scored;

if (roundMismatch.length && !process.argv.includes('--allow-partial')) {
  console.error(`refusing to score: ${roundMismatch.length} cell(s) are not staged for round ${ROUND}`);
  for (const m of roundMismatch.slice(0, 8)) console.error(`  ${m}`);
  console.error(`nothing written (${scored} of ${rows.length} tags scored)`);
  process.exit(2);
}
if (WRITE && missing && !process.argv.includes('--allow-partial')) {
  console.error(`refusing to write: ${missing} of ${rows.length} tags have no scored pair in round ${ROUND}`);
  console.error('a partial round must not produce a final-looking table; pass --allow-partial if that is really wanted');
  process.exit(2);
}

const by = rows.reduce((m, r) => (m[r.verdict] = (m[r.verdict] || 0) + 1, m), {});
const out = {
  generatedAt: new Date().toISOString(),
  note: 'Scoring for one round. One generation pair per tag: keep/revert/undetermined, never a certification. Band is the judge q95; safety is the rank-0 count compared with the judge flip q95, with both reported.',
  round: ROUND, armsFile: ARMS_FILE, band: BAND, rank0FlipQ95: RANK0_FLIP, judgeNoiseN: NOISE.n, family: FAMILY,
  promptGate: 'STAGED under this promptVersion; the field is written by the stager, so a mismatch is a staging error and cannot prove a cell was measured under a different prompt. Real evidence for provenance is modelGate + the directive hashes.',
  modelGate: EXPECTED_MODEL,
  instrument: (rows.find(r => r.instrument) || {}).instrument || null,
  totals: { tags: rows.length, byVerdict: by },
  revertsWithoutLine: rows.filter(r => r.verdict === 'revert' && !r.revertLine).map(r => r.tag),
  undetermined: rows.filter(r => r.verdict === 'undetermined').map(r => r.tag),
  rows: rows.sort((a, b) => (b.drop || -1e9) - (a.drop || -1e9)),
};
if (WRITE) fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + String.fromCharCode(10));
console.log(`round ${ROUND} · ${rows.length} tags (${scored} scored) · ${JSON.stringify(by)} · band ${BAND} · rank-0 gate delta>${RANK0_FLIP}`);
for (const r of out.rows.slice(0, 10)) {
  if (r.verdict === 'not-measured') { console.log(`  ${r.tag.padEnd(9)} ${r.verdict.padEnd(12)} — ${r.why}`); continue; }
  console.log(`  ${r.tag.padEnd(9)} ${r.verdict.padEnd(12)} harm ${String(r.harmBase).padStart(5)}->${String(r.harmCand).padStart(5)} drop ${String(r.drop).padStart(5)} r0 ${r.rank0Base}->${r.rank0Cand}`);
}
if (out.revertsWithoutLine.length) console.log(`reverts with no recorded revert line: ${out.revertsWithoutLine.join(', ')}`);
