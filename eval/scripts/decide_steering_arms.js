#!/usr/bin/env node
/**
 * Phase 4: the acceptance rule, as code.
 *
 * Design constraints this file is written against, each one from a review that caught the earlier version
 * failing open:
 *   - the multiplicity family is the PLANNED matrix, not the subset that happened to produce a number; an
 *     invalid or missing test enters Holm with p = 1 so it cannot shrink the correction
 *   - every verdict must carry a 64-hex translation sha and a non-null instrument/policy/schema, and the sha
 *     must equal the staged bytes it claims to describe
 *   - a replicate pair must have identical, complete row sets before its disagreement is called a noise floor
 *   - an unknown or absent axis is a refusal, not a `targeted = null` that passes its own gate
 *   - gate 7 (linter, word budget, axis delta, provenance) is evaluated, not described
 *   - the self-check recomputes every clause from the stored comparison data, and nothing is written or
 *     printed before that check passes
 *
 * ---------------------------------------------------------------------------------------------------------
 * THIS RULE NEVER SCOPES MEASUREMENT. IT ONLY DECIDES WHAT SHIPS.
 *
 * A rule decides which *already measured* candidate the product may use. It must never decide how much gets
 * measured. Measuring fewer models because the rule gates fewer comparisons is backwards: the rule is a filter
 * on evidence, and a filter cannot be allowed to shrink the evidence supply.
 *
 * This is not a style note. On the is/cnr night (2026-12-07) the shipping-family gate inside this file was read
 * as permission to measure Icelandic on 2 of 4 models; is/27b had a translation on disk and needed exactly one
 * judgement, and is/35b was dropped because the harness could not source its strings. The night had unused
 * budget and unused hours. The rule was correct; the inference from the rule to the measurement plan was the
 * error, and it is the error this banner exists to prevent.
 *
 * Operationally:
 *   - --shipping marks a comparison gated or diagnostic. Diagnostic is a DECISION status, never a measurement
 *     instruction.
 *   - Coverage is checked by check_measurement_coverage.js, a separate gate that cannot be satisfied by a rule
 *     argument. A family that is deliberately not measured must be declared there, with a reason.
 *   - If a family cannot be measured for a mechanical reason (missing baseline cell), fixing the harness is the
 *     work. Deleting the cell from the plan is not.
 * ---------------------------------------------------------------------------------------------------------
 *
 * Usage:
 *   node eval/scripts/decide_steering_arms.js --round=phase2a --arms-file=eval/steering/arms_phase2a.json \
 *        --baseline=A0 --baseline-replicate=A0r2 --candidates=A1
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
function fail(code, message) { console.error(`refusing: ${message}`); process.exit(code); }
function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }
const sha256File = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const HEX64 = /^[0-9a-f]{64}$/;

const ROOT = path.resolve(__dirname, '..', '..');
const ROUND = arg('round');
const ARMS_FILE = arg('arms-file');
const BASELINE = arg('baseline', 'A0');
const BASELINE_REPLICATE = arg('baseline-replicate', `${BASELINE}r2`);
const CANDIDATES = String(arg('candidates', '')).split(',').map(s => s.trim()).filter(Boolean);
const SELECTION = String(arg('selection-families', 'translategemma-12b,translategemma-27b')).split(',').map(s => s.trim()).filter(Boolean);
const ARMS_STEM = path.basename(String(arg('arms-file', ''))).replace(/\.json$/, '');
const LINT_RECORD = arg('lint-record', path.join(ROOT, 'eval', 'reports', `steering_arms_lint_${ARMS_STEM}.json`));
const WORD_MAX = 70;
// §6.6 pre-registers 48 selection comparisons (8 targets x 3 arms x 2 families). A round that measures fewer
// arms must still correct against the full family, or omitting an arm silently buys significance.
// The correction pays for the number of tests the round actually gates. The old default of 48 was a *cell* count
// from an earlier budget table (8 targets x 2 families x 3 arms) reused as a test count, which deflated every real
// effect by 12x. A round may still declare a wider family explicitly with --holm-n.
const DECLARED_HOLM_N = arg('holm-n', null) === null ? null : Number(arg('holm-n', null));

// Only the family that would actually ship a language needs a decision-grade comparison. Other families are
// diagnostics: reported, not gated, and not charged against the correction. --shipping=kg:translategemma-12b,...
// --shipping may name several families for the same tag: the unit of a decision is the (arm, tag, family) cell,
// not the language. One family per tag forced the artefact to mean "works on both models", which is the cross-model
// veto the plan removed.
const SHIPPING = new Map();
for (const entry of String(arg('shipping', '') || '').split(',').map(x => x.trim()).filter(Boolean)) {
  const i = entry.indexOf(':');
  if (i < 0) fail(2, `--shipping entry "${entry}" is not tag:family`);
  const tag = entry.slice(0, i), family = entry.slice(i + 1);
  if (!SHIPPING.has(tag)) SHIPPING.set(tag, new Set());
  SHIPPING.get(tag).add(family);
}
// A language marked non-working is not decided on. Silently deciding it would let a future round promote a
// directive for a language the product excludes; --allow-excluded is the explicit escape hatch.
const LANGUAGE_STATUS = require('./lib/language_status').load();
const ALLOW_EXCLUDED = Boolean(arg('allow-excluded', null));

// ---- pre-registration, enforced -------------------------------------------------------------
// `eval/runs/steering-<round>/_round_plan.json` is written before translation and binds the rule, families,
// shipping cells, arms file hash and multiplicity width. Without reading it, "declared before measuring" is a
// sentence in a document and the rule can be chosen after the verdicts exist.
const ROUND_PLAN_PATH = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json');
function loadRoundPlan() {
  if (!fs.existsSync(ROUND_PLAN_PATH)) {
    fail(9, `no pre-registration at ${path.relative(ROOT, ROUND_PLAN_PATH)}: write the round plan before measuring`);
  }
  const plan = readJson(ROUND_PLAN_PATH);
  if (!plan || !plan.rule) fail(9, `${path.relative(ROOT, ROUND_PLAN_PATH)} carries no rule`);
  for (const field of ['families', 'cohort', 'arms']) {
    if (!Array.isArray(plan[field]) || !plan[field].length) fail(9, `round plan is missing ${field}`);
  }
  if (!Number.isFinite(Number(plan.holmN))) fail(9, 'round plan is missing holmN');
  if (!String(plan.armsSha256 || '').match(/^[0-9a-f]{64}$/)) fail(9, 'round plan is missing armsSha256 (bind it to the arms file)');
  return plan;
}
const ROUND_PLAN = loadRoundPlan();

const RULE = arg('rule', 'ladder');
// Rules are whitelisted. An unknown value used to fall through to the legacy significance branch, which meant a
// caller could ask for a rule the script does not implement and be silently decided by a different one.
if (!['ladder', 'legacy', 'clear'].includes(RULE)) fail(2, `unknown --rule=${RULE} (expected ladder, legacy or clear)`);
if (RULE !== ROUND_PLAN.rule) {
  fail(9, `round plan declared --rule=${ROUND_PLAN.rule}, this run is --rule=${RULE}: a rule cannot be chosen after the verdicts exist`);
}
// Baselines are round-independent: the same A0 cell is the same bytes and the same instrument whether it was judged
// alongside this round's candidates or the previous one. --arm-round lets a round read an arm from another round
// instead of re-buying identical judgements.
const ARM_ROUND = new Map(String(arg('arm-round', '') || '').split(',').map(x => x.trim()).filter(Boolean)
  .map(x => { const i = x.indexOf(':'); if (i < 0) fail(2, `--arm-round entry "${x}" is not arm:round`); return [x.slice(0, i), x.slice(i + 1)]; }));
const roundOf = (arm) => ARM_ROUND.get(arm) || ROUND;

// The clear rule needs a second independent judgement of the candidate and a set of guard tags.
const CONFIRM_ARMS = String(arg('confirm', '') || '').split(',').map(x => x.trim()).filter(Boolean);
// --guard takes `tag` or `tag:family`. A bare tag guards every family of that tag, which is the cross-model veto
// the plan removed; `tag:family` guards exactly one cell.
const GUARD_SPECS = String(arg('guard', '') || '').split(',').map(x => x.trim()).filter(Boolean);
const guardHit = (tag, family) => GUARD_SPECS.some(g => (g.includes(':') ? g === `${tag}:${family}` : g === tag));
const OUT_SUFFIX = arg('out-suffix', null);
const LADDER_FILE = path.join(ROOT, 'eval', 'steering', 'severity_ladder.json');

// The ladder is analysis policy, separate from the frozen judge instrument: eval/judge_policy_v3.json is bound by sha
// into every stored verdict, so ranking the codes there would fork the instrument that produced the evidence.
function loadLadder() {
  if (!fs.existsSync(LADDER_FILE)) fail(3, `no severity ladder at ${path.relative(ROOT, LADDER_FILE)}`);
  const raw = fs.readFileSync(LADDER_FILE, 'utf8');
  const j = JSON.parse(raw);
  const byCode = new Map();
  for (const r of j.rank) for (const c of r.codes || []) byCode.set(c, r.rank);
  const cost = j.cost || {};
  const costOf = rank => Number(cost[String(rank)] ?? 0);
  return { json: j, sha256: crypto.createHash('sha256').update(raw).digest('hex'), byCode, costOf, version: j.ladderVersion };
}
const LADDER = RULE === 'ladder' ? loadLadder() : null;
const MIN_AXIS_DELTA = 3;

if (!ROUND) fail(2, 'no --round');
if (!CANDIDATES.length) fail(2, 'no --candidates');
if (!ARMS_FILE) fail(2, 'no --arms-file: the axis is what the targeted code is read from');

const AXIS_TO_CODE = {
  'script-language': 'wrong_language',
  'script': 'wrong_language',
  // Per-model steering targets the same defect as the generic script axis: output in the wrong language/script.
  'script+completeness-per-model': 'wrong_language',
  // A directive that targets a morphological/tense defect names grammar, and the code it is held to is the same.
  'grammar': 'grammar',
  // A per-model arm targets different codes on different families; the arm claims both, so both must fall.
  'structural+meaning-per-model': 'omission',
  'register': 'register',
  'terminology': 'meaning',
  // An arm that binds actors, conditions and polarity is claiming the meaning code, and must be held to it.
  'meaning': 'meaning',
  'structural': 'omission',
  'omission': 'omission',
  'baseline': null,
  'baseline-none': null,
};

const armsPack = readJson(path.isAbsolute(ARMS_FILE) ? ARMS_FILE : path.join(ROOT, ARMS_FILE));
if (!armsPack || !armsPack.arms) fail(2, `arms file unreadable: ${ARMS_FILE}`);
const plannedTags = [...new Set(Object.values(armsPack.arms).flatMap(per => Object.keys(per || {})))].sort();
if (!ALLOW_EXCLUDED) {
  const excluded = plannedTags.filter(t => require('./lib/language_status').isExcluded(LANGUAGE_STATUS, t));
  if (excluded.length) {
    fail(2, `${excluded.join(', ')} marked non-working in eval/language_status.json: not routed, not decided`
      + ` (${excluded.map(t => require('./lib/language_status').reasonFor(LANGUAGE_STATUS, t)).join('; ')})`
      + ' — pass --allow-excluded to decide anyway');
  }
}

const armsPath = path.isAbsolute(ARMS_FILE) ? ARMS_FILE : path.join(ROOT, ARMS_FILE);
{
  const armsSha = crypto.createHash('sha256').update(fs.readFileSync(armsPath)).digest('hex');
  if (ROUND_PLAN.armsSha256 !== armsSha) {
    fail(9, `arms file hash ${armsSha.slice(0, 8)} does not match the pre-registered ${String(ROUND_PLAN.armsSha256).slice(0, 8)}`);
  }
}
const lintPack = readJson(LINT_RECORD);
// A rejection may name one family (a per-family text) or none (the whole arm/tag). Keying only on arm|tag made the
// family-specific lookup dead, so one rejected text rejected both models.
const lintRejected = new Set(((lintPack && lintPack.rejected) || []).flatMap(r => (r.family
  ? [`${r.armId}|${r.tag}|${r.family}`, `${r.armId}|${r.tag}`]
  : [`${r.armId}|${r.tag}`])));
const armsSha256 = sha256File(armsPath);
if (!fs.existsSync(LINT_RECORD)) {
  fail(2, `no lint record at ${path.relative(ROOT, LINT_RECORD)}: run lint_steering_arms.js --write-record first`
    + ' (a missing record used to read as linterClean=false, which refuses every cell silently)');
}
const lintCovers = Boolean(lintPack && lintPack.file && path.resolve(ROOT, lintPack.file) === path.resolve(armsPath)
  && lintPack.arms_sha256 === armsSha256);

function verdictRoot(arm) { return path.join(ROOT, 'eval', 'runs', `steering-${roundOf(arm)}-${arm}`, 'verdicts_v3'); }
function translationPath(arm, family, tag) { return path.join(ROOT, 'eval', 'runs', `steering-${roundOf(arm)}-${arm}`, 'translations', family, `${tag}.json`); }
function metaPath(arm, family, tag) { return path.join(ROOT, 'eval', 'runs', `steering-${roundOf(arm)}-${arm}`, 'meta', family, `${tag}.json`); }

function readVerdicts(arm) {
  const root = verdictRoot(arm);
  const out = new Map();
  if (!fs.existsSync(root)) return out;
  for (const family of fs.readdirSync(root)) {
    const d = path.join(root, family);
    if (!fs.statSync(d).isDirectory() || family.startsWith('_')) continue;
    for (const file of fs.readdirSync(d)) {
      if (!file.endsWith('.json') || file.includes('.different-')) continue;
      if (/\.r\d+\.json$/.test(file)) fail(6, `unexpected replicate verdict ${path.relative(ROOT, path.join(d, file))}`);
      const tag = file.replace(/\.json$/, '');
      out.set(`${family}|${tag}`, { family, tag, v: readJson(path.join(d, file)) });
    }
  }
  return out;
}

function cellStats(v) {
  const idx = v.index || {};
  const judgeCritical = (v.rows || []).filter(r => r.v === 'critical' && (r.veto_source === 'judge' || r.veto_source === 'both')).length;
  const detOnly = (v.rows || []).filter(r => r.v === 'critical' && r.veto_source === 'deterministic' && (r.codes || []).every(c => c.source === 'deterministic')).length;
  const isLF = v.status === 'language_failure';
  const lr = v.language_rows || {};
  const wrong = Number(lr.wrong || 0), untranslated = Number(lr.untranslated || 0);
  const lfEvaluable = isLF ? Math.min(Number(idx.C || 0), wrong + untranslated) : 0;
  const unRanged = isLF ? Math.max(0, Number(idx.C || 0) - (wrong + untranslated)) : 0;

  const codes = {};
  for (const row of v.rows || []) {
    if (row.v !== 'critical') continue;
    for (const c of row.codes || []) if (c.source === 'judge') codes[c.code] = (codes[c.code] || 0) + 1;
  }
  if (isLF) { codes.wrong_language = wrong; codes.untranslated = untranslated; }

  const ok = Number(idx.ok || 0), M = Number(idx.M || 0), m = Number(idx.m || 0), U = Number(idx.U || 0);
  // The published score credits minor findings at 0.5; when a verdict carries no score the same formula is used, so
  // the clear rule compares like with like instead of NaN.
  const score = Number.isFinite(Number(idx.score)) ? Number(idx.score) : ok + 0.5 * m;
  return {
    status: v.status || null, N: Number(idx.N || 0), J: judgeCritical + lfEvaluable,
    ok, M, m, U, score, detOnly, codes, languageFailure: isLF, unRanged,
    bounds: { unknown_ok: { ok: ok + detOnly, M, m, U }, unknown_uncertain: { ok, M, m, U: U + detOnly } },
    instrument: v.instrument_sha256 || null, policy: v.policy_sha256 || null,
    translation: v.translation_sha256 || null, schema: Number(v.verdict_schema_version || 0),
  };
}

/** Raw per-row verdict strings, which the clear rule needs (major and minor differ; a bit does not say that). */
function rowVerdicts(v) {
  const m = new Map();
  for (const row of v.rows || []) m.set(Number(row.r), String(row.v || 'uncertain'));
  return m;
}

/** Deterministic findings as `row:type` keys, because the judge cannot be asked about plumbing. */
function detSet(v) {
  const out = new Set();
  for (const f of v.deterministic_findings || []) {
    for (const issue of f.issues || []) out.add(`${f.row}:${issue.type}`);
    if (!(f.issues || []).length) out.add(`${f.row}:unspecified`);
  }
  return out;
}

function rowOutcomes(v) {
  const m = new Map();
  if (v.status === 'language_failure') return m;
  for (const row of v.rows || []) {
    if (row.v === 'language_failure') continue;
    const j = row.v === 'critical' && (row.veto_source === 'judge' || row.veto_source === 'both') ? 1 : 0;
    m.set(Number(row.r), j);
  }
  return m;
}

/** Worst ladder rank per row. A row with no critical code is rank 4 (ok). */
// The ladder's rank, harm and sign-test arithmetic lives in lib/severity_rank.js so that the decision and the
// offline re-score cannot drift apart (state rule 26). Only the loader's file path is decided here.
const { rowRanks, harmOf: harmOfRanks, binomialTwoSided, holm } = require('./lib/severity_rank');
// Only the ladder paths compute harm, and they run only when the ladder is loaded, so LADDER is always defined here.
const harmOf = counts => harmOfRanks(counts, LADDER.costOf);

// ------------------------------------------------------------------ identity and binding
// Confirmation arms are staged trees too: they must pass the same identity checks as any other, and they must be
// visible to the tree loader or the clear rule reports "arm not staged" for a tree that exists on disk.
const CONFIRM_TREES = CONFIRM_ARMS.map(a => `${a}r2`);
const allArms = [BASELINE, BASELINE_REPLICATE, ...CANDIDATES, ...CONFIRM_TREES];
const trees = Object.fromEntries(allArms.map(arm => [arm, readVerdicts(arm)]));
if (!trees[BASELINE].size) fail(2, `no baseline verdicts at ${path.relative(ROOT, verdictRoot(BASELINE))}`);
if (!trees[BASELINE_REPLICATE].size) fail(4, `no replicate verdicts at ${path.relative(ROOT, verdictRoot(BASELINE_REPLICATE))}: the noise floor cannot be assumed`);

const identity = { instruments: new Set(), policies: new Set(), reviewers: new Set() };
for (const arm of allArms) {
  for (const [key, cell] of trees[arm]) {
    const s = cellStats(cell.v);
    if (!s.translation || !HEX64.test(String(s.translation))) fail(5, `${arm}/${key}: verdict carries no 64-hex translation sha`);
    if (!s.instrument || !/^[0-9a-f]{16}$/.test(String(s.instrument))) fail(5, `${arm}/${key}: verdict carries no 16-hex instrument sha`);
    if (!s.policy || !HEX64.test(String(s.policy))) fail(5, `${arm}/${key}: verdict carries no 64-hex policy sha`);
    if (s.schema !== 3) fail(5, `${arm}/${key}: verdict schema ${s.schema}, expected 3`);
    identity.instruments.add(s.instrument);
    identity.policies.add(s.policy);
    const reviewer = `${cell.v.reviewer_model || ''}/${cell.v.reviewer_thinking || ''}`;
    if (!cell.v.reviewer_model) fail(5, `${arm}/${key}: verdict carries no reviewer model`);
    identity.reviewers.add(reviewer);

    const file = translationPath(arm, cell.family, cell.tag);
    if (!fs.existsSync(file)) fail(5, `${arm}/${key}: staged translations missing`);
    const sha = sha256File(file);
    if (sha !== s.translation) fail(5, `${arm}/${key}: verdict judged bytes ${String(s.translation).slice(0, 8)}, tree now hashes ${sha.slice(0, 8)}`);
  }
}
if (!trees[BASELINE_REPLICATE].size) fail(4, 'no replicate verdicts at all: the noise floor cannot be assumed');
if (identity.instruments.size > 1) fail(3, `mixed instruments: ${[...identity.instruments].join(', ')}`);
if (identity.reviewers.size > 1) fail(3, `mixed reviewer identities: ${[...identity.reviewers].join(', ')} — a changing judge invalidates the noise floor`);
if (identity.policies.size > 1) fail(3, `mixed policies: ${[...identity.policies].join(', ')}`);

// ------------------------------------------------------------------ noise floor
const selfFlip = {};
// The sample manifest is the floor's basis. Without it the floor could be computed from whatever replicate
// verdicts happen to exist, which is how a convenient floor appears.
const samplePath = path.join(ROOT, 'eval', 'runs', `steering-${roundOf(BASELINE_REPLICATE)}-${BASELINE_REPLICATE}`, '_replicate_sample.json');
const sample = readJson(samplePath);
if (!sample || !Array.isArray(sample.cells) || !sample.cells.length) {
  fail(4, `no replicate sample manifest at ${path.relative(ROOT, samplePath)}: the floor has no recorded basis`);
}
const sampleKeys = new Set(sample.cells);
const unreplicated = [];
for (const [key, base] of trees[BASELINE]) {
  if (!sampleKeys.has(key)) continue;
  const rep = trees[BASELINE_REPLICATE].get(key);
  if (!rep) { unreplicated.push(key); continue; }
  const sb = cellStats(base.v), sr = cellStats(rep.v);
  if (sb.translation !== sr.translation) fail(4, `${key}: replicate judged different bytes`);
  const family = base.family;
  selfFlip[family] = selfFlip[family] || { rows: 0, flips: 0, pairs: 0, skippedLanguageFailure: 0 };
  const fb = rowOutcomes(base.v), fr = rowOutcomes(rep.v);
  if (fb.size === 0) {
    // A cell whose whole answer failed has no ordinary rows. It is counted, not silently dropped: it cannot
    // contribute to a row-paired floor, and its own comparison will be marked unpaired.
    selfFlip[family].skippedLanguageFailure++;
    continue;
  }
  // A floor measured on the intersection of two different row sets is a floor on the rows that happen to
  // match, which is not the same question. But the row sets differ for a measured reason as often as a broken
  // one: a cell whose second judgement crosses the language-failure boundary has one row in the replicate and
  // 44 in the baseline. Bytes are already checked above, so a row-set difference is a disagreement about the
  // data, not about the file. Exclude the cell from the floor and SAY SO, instead of failing the whole round
  // for one unstable cell - and never quietly: the exclusion is in the decision file.
  if (fb.size !== fr.size || [...fb.keys()].some(k => !fr.has(k))) {
    selfFlip[family].rowSetMismatch = selfFlip[family].rowSetMismatch || [];
    selfFlip[family].rowSetMismatch.push({
      cell: key,
      baselineRows: fb.size,
      replicateRows: fr.size,
      baselineStatus: base.v.status,
      replicateStatus: rep.v.status,
    });
    continue;
  }
  let flips = 0;
  for (const [row, val] of fb) if (fr.get(row) !== val) flips++;
  selfFlip[family].rows += fb.size;
  selfFlip[family].flips += flips;
  selfFlip[family].pairs++;
}
for (const family of Object.keys(selfFlip)) {
  const s = selfFlip[family];
  s.rate = s.rows ? s.flips / s.rows : 0;
  s.floorRows = Math.max(5, 2 * s.rate * 44);
  s.floorMeasured = s.pairs >= 2;
  if (!s.pairs) fail(4, `no row-paired replicate cells for ${family}`);
}
// The harm floor is measured on the same pairs, in harm units, because a row-level floor cannot speak for a weighted
// statistic. Without this the ladder would inherit a threshold that was calibrated for something else.
if (LADDER) {
  for (const [key, base] of trees[BASELINE]) {
    if (!sampleKeys.has(key)) continue;
    const rep = trees[BASELINE_REPLICATE].get(key);
    if (!rep) continue;
    const family = base.family;
    const rb = rowRanks(base.v, null, LADDER), rr = rowRanks(rep.v, null, LADDER);
    if (!rb.size || rb.size !== rr.size) continue;
    const counts = (ranks) => { const h = [0, 0, 0, 0, 0]; for (const [, rk] of ranks) h[rk]++; return h; };
    const diff = Math.abs(harmOf(counts(rb)) - harmOf(counts(rr)));
    const s = selfFlip[family];
    s.harmPairs = (s.harmPairs || 0) + 1;
    s.harmDiffSum = (s.harmDiffSum || 0) + diff;
    s.harmDiffMax = Math.max(s.harmDiffMax || 0, diff);
  }
  for (const family of Object.keys(selfFlip)) {
    const s = selfFlip[family];
    const mean = s.harmPairs ? s.harmDiffSum / s.harmPairs : null;
    s.floorHarm = mean === null ? null : Math.max(1, 2 * mean);
    s.harmFloorMeasured = Boolean(s.harmPairs && s.harmPairs >= 2);
  }
}

// ------------------------------------------------------------------ provenance and gate 7
// The pinned tag per family: a sidecar claiming the wrong model must not pass as provenance.
const MODEL_BY_FAMILY = {
  'index-translate-9b': 'index-translate:9b-opt',
  'translategemma-12b': 'translategemma:12b-opt',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b-opt',
};

function provenance(arm, family, tag) {
  const p = metaPath(arm, family, tag);
  const meta = fs.existsSync(p) ? readJson(p) : null;
  const spec = (armsPack.arms[arm] && armsPack.arms[arm][tag]) || null;
  // A per-family directive is the direction of travel (§11): the judged bytes for this cell come from
  // textByFamily[family] when it exists, and only then from the flat text. Reading `text` alone hashed the empty
  // string for every per-model arm, which failed provenance and axis delta and silently refused the best cells.
  const text = spec ? String((spec.textByFamily && spec.textByFamily[family]) || spec.text || '') : '';
  const truthWords = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
  const truthSha = crypto.createHash('sha256').update(text).digest('hex');
  return {
    present: Boolean(meta),
    model: (meta && meta.model) || null,
    // `-opt` is a running profile of the same weights (the plan forbids separating GPU and local runs). Comparing
    // raw tags failed every cell whose translation came from the base tag, which is most of the corpus.
    modelMatches: Boolean(meta) && String(meta.model || '').replace(/-opt$/, '') === String(MODEL_BY_FAMILY[family] || '').replace(/-opt$/, ''),
    axis: (meta && meta.axis) || (spec ? spec.axis : null) || null,
    // Recomputed, never trusted: a sidecar can be rewritten while the judged bytes stay the same.
    words: truthWords,
    wordsAgree: Boolean(meta) && Number(meta.words) === truthWords,
    directive_sha256: truthSha,
    shaAgrees: Boolean(meta) && String(meta.directive_sha256 || '') === truthSha,
    gpu_fallback: Boolean(meta && meta.gpu_fallback),
    carried_from: (meta && meta.carried_from) || null,
  };
}

// ------------------------------------------------------------------ planned matrix, then decisions
const armsInFile = Object.keys(armsPack.arms || {}).filter(a => a !== BASELINE && a !== BASELINE_REPLICATE);
if (new Set(CANDIDATES).size !== CANDIDATES.length) fail(7, `duplicate --candidates: ${CANDIDATES.join(', ')}`);
const notDecided = armsInFile.filter(a => !CANDIDATES.includes(a));
const extra = CANDIDATES.filter(a => !armsInFile.includes(a));
if (notDecided.length || extra.length) {
  fail(7, `--candidates must equal the non-baseline arms in ${ARMS_FILE}: missing [${notDecided.join(', ')}] extra [${extra.join(', ')}]`);
}
const planned = [];
for (const arm of CANDIDATES) {
  for (const tag of plannedTags) {
    for (const family of SELECTION) planned.push({ arm, tag, family });
  }
}
const isGated = (c) => SHIPPING.size === 0 || Boolean(SHIPPING.get(c.tag) && SHIPPING.get(c.tag).has(c.family));
{
  if (!Array.isArray(ROUND_PLAN.shipping) || !ROUND_PLAN.shipping.length) {
    fail(9, 'round plan carries no shipping cells: the decision would have no defined coverage');
  }
  const planned = new Set(ROUND_PLAN.shipping);
  const invoked = new Set([...SHIPPING].flatMap(([tag, fams]) => [...fams].map(f => `${tag}:${f}`)));
  if (!invoked.size) {
    fail(9, 'no --shipping given: every measured cell would be gated, including cells the plan did not pre-register');
  }
  const extra = [...invoked].filter(x => !planned.has(x));
  const dropped = [...planned].filter(x => !invoked.has(x));
  if (extra.length) fail(9, `--shipping names cells the round plan did not pre-register: ${extra.join(', ')}`);
  if (dropped.length) fail(9, `pre-registered cells were not gated by this invocation: ${dropped.join(', ')}`);
  for (const family of SELECTION) {
    if (!ROUND_PLAN.families.includes(family)) {
      fail(9, `--selection-families includes ${family}, which the round plan does not pre-register`);
    }
  }
}
const gatedPlanned = planned.filter(isGated);
const holmN = Math.max(Number(ROUND_PLAN.holmN), gatedPlanned.length);
if (DECLARED_HOLM_N !== null && Number.isFinite(DECLARED_HOLM_N) && DECLARED_HOLM_N !== holmN) {
  fail(9, `--holm-n=${DECLARED_HOLM_N} disagrees with the pre-registered ${holmN}`);
}

const comparisons = [];
const assignedCells = new Set();
for (const cell of planned) {
  const { arm, tag, family } = cell;
  const key = `${family}|${tag}`;
  // The planned matrix is the cross product of every arm with every cohort tag, which is what makes a wide round
  // costly. A wave that assigns different arms to different cells (a role arm for long strings, a label arm for
  // short ones) is legitimate, and its non-assigned combinations are not cells at all: there is nothing to compare
  // and no definition to demand. Only a SHIPPED cell must have both its arm and its baseline defined.
  if (SHIPPING.size > 0 && !(SHIPPING.get(tag) && SHIPPING.get(tag).has(family))) continue;
  const b = trees[BASELINE].get(key);
  const c = trees[arm] ? trees[arm].get(key) : null;

  const specCand = armsPack.arms[arm] && armsPack.arms[arm][tag];
  // Absence of a definition means "this arm was not assigned to this cell", which is a design choice, not a defect:
  // a wave may bind a role arm to long strings and a label arm to short ones. What would be a defect is a shipped
  // cell that no candidate arm was ever defined for, and that is checked once, after the loop.
  if (!specCand) continue;
  assignedCells.add(`${tag}:${family}`);
  const prov = provenance(arm, family, tag);
  // The axis is a property of the arm as recorded, never of a sidecar that stage may have rewritten.
  const axis = specCand.axis || null;
  if (prov.axis && prov.axis !== axis) fail(7, `${arm}/${tag}: meta axis "${prov.axis}" contradicts the arms file "${axis}"`);
  const targeted = axis && Object.prototype.hasOwnProperty.call(AXIS_TO_CODE, axis) ? AXIS_TO_CODE[axis] : undefined;
  if (targeted === undefined) fail(7, `${arm}/${tag}: axis "${axis}" is unknown, so no code can be held to fall`);
  // A baseline axis names no code, which is correct for the baseline and a false-accept path for a candidate.
  if (arm !== BASELINE && targeted === null) fail(7, `${arm}/${tag}: candidate arm names no targeted code (axis "${axis}")`);

  const baseProv = provenance(BASELINE, family, tag);
  const baseSpec = armsPack.arms[BASELINE] && armsPack.arms[BASELINE][tag];
  if (!baseSpec) fail(7, `${BASELINE}/${tag}: no baseline definition in ${ARMS_FILE}`);
  const axisDelta = prov.words - baseProv.words;
  // Key on family as well: a per-family text can be rejected while the flat one passes.
  const lintOk = lintCovers && !lintRejected.has(`${arm}|${tag}`) && !lintRejected.has(`${arm}|${tag}|${family}`);
  const gate7 = {
    provenancePresent: prov.present && prov.wordsAgree && prov.shaAgrees && prov.modelMatches
      && baseProv.present && baseProv.wordsAgree && baseProv.shaAgrees && baseProv.modelMatches,
    wordsWithinBudget: prov.words <= WORD_MAX,
    axisKnown: targeted !== null,
    axisDeltaRecorded: axisDelta !== null && axisDelta >= MIN_AXIS_DELTA,
    wordsDeclared: (() => {
      const spec = armsPack.arms[arm] && armsPack.arms[arm][tag];
      return !(spec && spec.words !== undefined && spec.words !== null) || Number(spec.words) === prov.words;
    })(),
    linterClean: lintOk,
  };

  if (!b || !c) {
    comparisons.push({ arm, tag, family, invalid: !b ? 'baseline cell missing' : 'candidate cell missing', accepted: false, gates: null, targeted, p: null, pAdj: 1, gate7 });
    continue;
  }

  const B = cellStats(b.v), C = cellStats(c.v);
  const fb = rowOutcomes(b.v), fc = rowOutcomes(c.v);
  const sameRows = fb.size === fc.size && [...fb.keys()].every(k => fc.has(k));
  const pairingInvalid = B.languageFailure || C.languageFailure ? 'language_failure cell cannot be row-paired'
    : (!sameRows ? 'row sets differ' : null);

  let improved = 0, worsened = 0;
  if (!pairingInvalid) for (const [row, val] of fb) { const other = fc.get(row); if (val === 1 && other === 0) improved++; if (val === 0 && other === 1) worsened++; }

  const p = pairingInvalid ? null : binomialTwoSided(improved, worsened);
  // When rows cannot be paired (a cell failed outright), the honest test is at the cell: the failure has to
  // become a scored cell. It is weaker evidence, so it is labelled rather than presented as McNemar.
  const testBasis = pairingInvalid
    ? (B.languageFailure ? 'unpaired: baseline cell failed outright, no row pairing and no test'
      : 'unpaired: candidate cell failed outright')
    : 'row-paired McNemar';
  const drop = B.J - C.J;
  const relDrop = B.J > 0 ? drop / B.J : 0;
  if (!selfFlip[family] || !selfFlip[family].pairs) fail(4, `no row-paired replicate cells for ${family}: the noise floor cannot be assumed`);
  const floor = selfFlip[family].floorRows;

  const codeOf = (stats, code) => {
    if (code === null) return null;
    if (code in stats.codes) return stats.codes[code];
    // A scored cell with no such code has zero of it. A language_failure cell only reports the two codes its
    // ranges carry; everything else there is genuinely unavailable and must not be read as clean.
    return stats.status === 'language_failure' ? null : 0;
  };
  const bc = codeOf(B, targeted), cc = codeOf(C, targeted);
  // Nullable truth table: numeric baseline >= 1 requires a numeric decrease; baseline 0 requires candidate 0;
  // an unavailable candidate count fails rather than passing on absent data.
  const targetedFalls = targeted === null ? true
    : (bc === null || cc === null ? false : (bc >= 1 ? cc < bc : cc === 0));
  // Every judge-sourced code that either side reports, minus the one the arm targets. A hand-picked four let
  // grammar and register degrade while the gate read as clean.
  const secondaryCodes = [...new Set([...Object.keys(B.codes), ...Object.keys(C.codes)])].filter(code => code !== targeted);
  const secondaryOk = secondaryCodes.every(code => {
    const bcv = codeOf(B, code), ccv = codeOf(C, code);
    if (ccv === null) return false;
    if (bcv === null) return ccv === 0;
    return ccv <= bcv;
  });

  const boundsOk = ['unknown_ok', 'unknown_uncertain'].every(bound => {
    const bb = B.bounds[bound], cb = C.bounds[bound];
    // Operator decision 2026-12-06 (§7c-A): a critical that became major counts as improvement, so major is credited
    // at full weight. The abstention bound (U must not rise) still applies, and the pricing already showed this
    // change flips nothing: 0 of 88 comparisons pass at 0 %, 50 % or 100 % major credit.
    const creditBase = bb.ok + bb.m + bb.M;
    const creditCand = cb.ok + cb.m + cb.M;
    return cb.U <= bb.U && (creditCand - creditBase) >= drop;
  });

  // Ladder analysis: ranks per row, dominance, harm drop, and the brevity guard.
  let ladder = null;
  if (LADDER) {
    const unrankedB = new Set(), unrankedC = new Set();
    const rb = rowRanks(b.v, unrankedB, LADDER), rc = rowRanks(c.v, unrankedC, LADDER);
    const rowsByCodes = (v) => {
      const m = new Map();
      for (const row of v.rows || []) m.set(Number(row.r), new Set(((row.codes || []).map(c => String(c.code)))));
      return m;
    };
    const codesB = rowsByCodes(b.v), codesC = rowsByCodes(c.v);
    const rowsAligned = rb.size && rb.size === rc.size && [...rb.keys()].every(k => rc.has(k));
    if (rowsAligned) {
      const Hb = [0, 0, 0, 0, 0], Hc = [0, 0, 0, 0, 0];
      let better = 0, worse = 0, suppressed = 0;
      for (const [row, rankB] of rb) {
        const rankC = rc.get(row);
        Hb[rankB]++; Hc[rankC]++;
        // Rank 0 is the worst outcome, so a *higher* rank is an improvement. Getting this backwards inverts the
        // entire statistic, so it is stated here rather than left to the reader.
        if (rankC > rankB) better++;
        if (rankC < rankB) worse++;
        // Brevity guard: newly inheriting omission or truncation is not an improvement. It used to decrement a global
        // `better` counter for every form-ranked row, which could cancel an unrelated improvement on another row and
        // counted an ok->form regression as nothing. Now the guard acts on the row that inherited the omission and
        // records it as a regression for that row.
        const inherited = ['omission', 'truncation', 'untranslated']
          .some(code => (codesC.get(row) || new Set()).has(code) && !(codesB.get(row) || new Set()).has(code));
        if (inherited && rankC > rankB) {
          better--;
          worse++;
          suppressed++;
        }
      }
      const dominanceOk = [0, 1, 2, 3, 4].every(k => {
        const paidByWorse = Hc.slice(0, k).reduce((sum, v, j) => sum + (Hb[j] - Hc[j]), 0);
        return Hc[k] <= Hb[k] + paidByWorse;
      });
      const harmBase = harmOf(Hb), harmCand = harmOf(Hc);
      const harmDrop = harmBase - harmCand;
      const floorHarm = selfFlip[family].floorHarm;
      ladder = {
        ladderVersion: LADDER.version, ladderSha256: LADDER.sha256,
        H: { baseline: Hb, candidate: Hc }, harmBase, harmCand, harmDrop,
        floorHarm, harmFloorMeasured: selfFlip[family].harmFloorMeasured === true,
        dominanceOk, better, worse, brevitySuppressed: suppressed,
        unrankedBaseline: [...unrankedB], unrankedCandidate: [...unrankedC],
        targetedFallsReported: targetedFalls,           // claim integrity, reported never gated
        relDropReported: Number(relDrop.toFixed(3)),    // magnitude, reported never gated
        pRaw: p, invalid: pairingInvalid,
        gates: {
          evaluable: !(B.unRanged > 0 || C.unRanged > 0),
          floorMeasured: selfFlip[family].floorMeasured === true && selfFlip[family].harmFloorMeasured === true,
          // §6.2: the 129 ambiguous currency rows must not move from ok to uncertain under a candidate. The ladder
          // rule stored boundsOk and then never gated on it, so a candidate could be accepted by shifting them.
          dualBound: boundsOk === true,
          dominance: dominanceOk,
          harmDrop: floorHarm !== null && harmDrop > floorHarm,
          abstention: C.U <= B.U,
          significant: false,                          // filled from Holm
          provenance: Object.values(gate7).every(Boolean),
        },
      };
    }
  }

  comparisons.push({
    arm, tag, family, targeted, axis, ladder,
    wordsForComparison: prov.words,
    baseline: { J: B.J, ok: B.ok, m: B.m, U: B.U, codes: B.codes, status: B.status, bounds: B.bounds, unRanged: B.unRanged },
    candidate: { J: C.J, ok: C.ok, m: C.m, U: C.U, codes: C.codes, status: C.status, bounds: C.bounds, unRanged: C.unRanged },
    drop, relDrop: Number(relDrop.toFixed(3)), floor: Number(floor.toFixed(3)), improved, worsened,
    p: p === null ? null : Number(p.toExponential(3)),
    pRaw: p, invalid: pairingInvalid,
    gate7, testBasis, carriedFrom: prov.carried_from || baseProv.carried_from || null,
    // ONE name per meaning. `gates` is always the gate set of the rule that decided; the binary-row gates are kept
    // beside it under a name that says so. Before this, a ladder round emitted BOTH under the same kind of name and a
    // reader (me, twice) quoted the wrong one - see state rule 26.
    gates: ladder ? ladder.gates : {
      dropHalf: relDrop >= 0.5 && drop > 0,
      aboveFloor: drop > floor,
      significant: false,   // filled from Holm below, or from the cell-level rule when unpaired
      targetedFalls,
      secondaryCodesDoNotRise: secondaryOk,
      noJudgeIncrease: C.J <= B.J,
      floorMeasured: selfFlip[family].floorMeasured === true,
      abstentionAndCompensationBothBounds: boundsOk,
      codeTotalsNotUp: false,
      evaluable: !(B.unRanged > 0 || C.unRanged > 0),
      gate7: Object.values(gate7).every(Boolean),
    },
    gatesLegacyBinary: {
      dropHalf: relDrop >= 0.5 && drop > 0,
      aboveFloor: drop > floor,
      significant: false,
      targetedFalls,
      secondaryCodesDoNotRise: secondaryOk,
      noJudgeIncrease: C.J <= B.J,
      floorMeasured: selfFlip[family].floorMeasured === true,
      abstentionAndCompensationBothBounds: boundsOk,
      codeTotalsNotUp: false,
      evaluable: !(B.unRanged > 0 || C.unRanged > 0),
      gate7: Object.values(gate7).every(Boolean),
    },
  });
}

// A shipped cell that no candidate arm was ever assigned to was never measured. That is a defect in the wave, not
// a design choice, and it must fail loudly rather than disappear from the denominator.
if (SHIPPING.size > 0) {
  const declared = [...SHIPPING].flatMap(([tag, fams]) => [...fams].map(f => `${tag}:${f}`));
  const unassigned = declared.filter(k => !assignedCells.has(k));
  if (unassigned.length) fail(7, `no candidate arm assigned to shipped cell(s): ${unassigned.join(', ')}`);
}

// Gate 4 totals per (arm, tag) across the selection families.
const totals = new Map();
for (const r of comparisons) {
  if (!r.gates) continue;
  const k = `${r.arm}|${r.tag}`;
  const t = totals.get(k) || { base: 0, cand: 0, unavailable: false };
  for (const code of ['omission', 'untranslated']) {
    const bv = r.baseline.codes[code], cv = r.candidate.codes[code];
    const bNull = bv === undefined && r.baseline.status === 'language_failure';
    const cNull = cv === undefined && r.candidate.status === 'language_failure';
    if (bNull || cNull) { t.unavailable = true; continue; }
    t.base += bv || 0;
    t.cand += cv || 0;
  }
  totals.set(k, t);
}
for (const r of comparisons) {
  if (!r.gates) continue;
  const t = totals.get(`${r.arm}|${r.tag}`);
  // An unknown count cannot support a non-regression claim. This is a binary-row gate: it is reported on the legacy
  // set, and only joins the deciding set when the deciding rule is the binary one. Adding it to the ladder's gates
  // here would have tightened the ladder through a side effect, which is how a rule acquires gates nobody declared.
  const value = !t.unavailable && t.cand <= t.base;
  if (r.ladder) r.gatesLegacyBinary.codeTotalsNotUp = value;
  else r.gates.codeTotalsNotUp = value;
}

// ------------------------------------------------------------------ clear rule (near-ceiling cells)
// A near-ceiling cell has no power for a significance test: 1-6 criticals in 44 rows. The clear rule asserts
// something weaker and checkable instead - every defect that is stable under re-judging is gone, and nothing
// else got worse. It is evaluated row by row against the A0/A0r2 pair, never against a p-value.
if (RULE === 'clear') {
  const keyOf = (tag, family) => `${family}|${tag}`;
  // `diagnostic` is normally set with the Holm block below; the clear rule decides before that, so it must ask the
  // shipping list itself rather than read a flag that has not been written yet.
  for (const r of comparisons) r.diagnostic = !isGated(r);
  for (const r of comparisons) {
    const key = keyOf(r.tag, r.family);
    const base = trees[BASELINE].get(key), rep = trees[BASELINE_REPLICATE].get(key);
    const cand = trees[r.arm].get(key);
    const confirmTree = CONFIRM_ARMS.length ? trees[`${r.arm}r2`] : null;
    const confirmCell = confirmTree ? confirmTree.get(key) : null;
    const detail = { rule: 'clear', clauses: {}, cleared: [], newCritical: [], newMajor: [], newDeterministic: [], note: null };

    if (!base || !rep || !cand) {
      detail.note = `missing cell (${!base ? 'A0' : !rep ? 'A0r2' : 'candidate'})`;
      r.clear = detail; r.accepted = false; r.clearOk = false; r.pAdj = null;
      continue;
    }
    const vb = rowVerdicts(base.v), vr = rowVerdicts(rep.v), vc = rowVerdicts(cand.v);
    const sb = cellStats(base.v), sc = cellStats(cand.v);

    // 1. A defect that flips under identical bytes is judge noise; only the stable criticals are claimed.
    const stable = [...vb.entries()].filter(([row, val]) => val === 'critical' && vr.get(row) === 'critical').map(([row]) => row);
    const cleared = stable.filter(row => vc.get(row) === 'ok');
    const notCleared = stable.filter(row => vc.get(row) !== 'ok');
    detail.stableCriticals = stable;
    detail.cleared = cleared;
    detail.notCleared = notCleared;
    detail.clauses.clearedToOk = stable.length > 0 && notCleared.length === 0;

    // 2. No critical outside the stable set.
    const candCrit = [...vc.entries()].filter(([, val]) => val === 'critical').map(([row]) => row);
    detail.newCritical = candCrit.filter(row => !stable.includes(row));
    detail.clauses.noNewCritical = detail.newCritical.length === 0;

    // 3. A row that was ok or minor in BOTH baselines may not become major.
    detail.newMajor = [...vc.entries()].filter(([row, val]) => val === 'major'
      && ['ok', 'minor'].includes(String(vb.get(row)))
      && ['ok', 'minor'].includes(String(vr.get(row)))).map(([row]) => row);
    detail.clauses.noNewMajor = detail.newMajor.length === 0;

    // 4. No loss anywhere the user can see it.
    detail.okBase = sb.ok; detail.okCand = sc.ok;
    detail.uBase = sb.U; detail.uCand = sc.U;
    detail.scoreBase = sb.score; detail.scoreCand = sc.score;
    detail.clauses.okNotDown = sc.ok >= sb.ok;
    detail.clauses.abstentionNotUp = sc.U <= sb.U;
    detail.clauses.scoreNotDown = Number(sc.score) >= Number(sb.score);

    // 5. Deterministic plumbing must not get worse, and is not the judge's opinion.
    const detB = detSet(base.v), detC = detSet(cand.v);
    detail.newDeterministic = [...detC].filter(x => !detB.has(x));
    detail.clauses.noNewDeterministic = detail.newDeterministic.length === 0;

    // 6. Confirmation: cleared rows must be ok in a second, independent judgement of the same bytes.
    if (confirmCell) {
      const vk = rowVerdicts(confirmCell.v);
      detail.confirmed = cleared.filter(row => vk.get(row) === 'ok');
      detail.clauses.confirmed = cleared.length > 0 && detail.confirmed.length === cleared.length;
      detail.confirmation = 'judged';
    } else {
      detail.clauses.confirmed = false;
      detail.confirmation = CONFIRM_ARMS.length ? 'arm not staged' : 'pending: pass --confirm=<arm>';
    }

    detail.evaluable = !(sb.unRanged > 0 || sc.unRanged > 0);
    detail.floorMeasured = !!(selfFlip[r.family] && selfFlip[r.family].floorMeasured === true);
    detail.clauses.admissible = detail.evaluable && detail.floorMeasured;
    detail.gate7 = r.gates ? Object.values(r.gate7 || {}).every(Boolean) : true;
    detail.clauses.gate7 = detail.gate7;

    r.clear = detail;
    r.pAdj = null;
    r.accepted = Object.values(detail.clauses).every(Boolean) && !r.diagnostic;
    r.clearOk = r.accepted;
    detail.guard = guardHit(r.tag, r.family);
  }

  const shipped = comparisons.filter(r => r.clear && !r.diagnostic);
  console.log(`clear rule: ${shipped.filter(r => r.accepted).length}/${shipped.length} shipping comparisons pass`);
  for (const r of comparisons) {
    if (!r.clear) continue;
    const ok = r.accepted ? 'PASS' : 'fail';
    console.log(`  ${ok} ${r.diagnostic ? '(diag) ' : ''}${r.arm}/${r.tag}/${r.family}:`
      + ` cleared ${r.clear.cleared.length}/${(r.clear.stableCriticals || []).length}`
      + ` ok ${r.clear.okBase}->${r.clear.okCand} U ${r.clear.uBase}->${r.clear.uCand}`
      + (r.clear.notCleared && r.clear.notCleared.length ? ` notCleared=${r.clear.notCleared.join(',')}` : '')
      + (r.clear.newCritical && r.clear.newCritical.length ? ` newCritical=${r.clear.newCritical.join(',')}` : '')
      + (r.clear.newMajor && r.clear.newMajor.length ? ` newMajor=${r.clear.newMajor.join(',')}` : '')
      + (r.clear.newDeterministic && r.clear.newDeterministic.length ? ` newDet=${r.clear.newDeterministic.join(',')}` : '')
      + ` confirmation=${r.clear.confirmation}`);
  }
  const guardFailures = comparisons.filter(r => r.clear && r.clear.guard && !r.clearOk);
  if (guardFailures.length) {
    for (const r of guardFailures) console.error(`refusing: guard ${r.tag}/${r.family} regressed under ${r.arm}`);
    console.error(`${guardFailures.length} guard failures: the round is refused regardless of the target tag`);
    process.exit(6);
  }
}

// Holm over the PLANNED family: invalid tests enter with p = 1 so they cannot reduce the correction.
// Full precision: rounding before correction can move a published adjusted p across the boundary.
// Under the ladder the test counts rows that moved down versus up the ladder, with the brevity guard already applied.
for (const r of comparisons) r.diagnostic = !isGated(r);
const ps = comparisons.filter(r => !r.diagnostic).map(r => {
  if (RULE === 'ladder') {
    const l = r.ladder;
    if (!l || l.invalid) return 1;
    const pv = binomialTwoSided(l.better, l.worse);
    l.pRaw = pv;
    l.p = Number(pv.toExponential(3));
    return Math.min(1, pv);
  }
  return (r.pRaw === null || r.pRaw === undefined || !r.gates ? 1 : Math.min(1, r.pRaw));
});
// The declared family may be larger than this round's measured comparisons. Padding with p = 1 is what makes
// the correction conservative; running Holm over the smaller observed set is what made the published pAdj
// three times too small.
const padding = Math.max(0, holmN - ps.length);
if (RULE === 'clear') {
  // The clear rule has no p-value to correct, and inventing one from 1-6 discordant rows is the error it exists to
  // avoid. Holm is skipped and pAdj stays null, so no reader can mistake it for a test result.
  for (const r of comparisons) { r.holmN = null; r.pAdj = null; }
  ps.length = 0;
}
const adjustedAll = holm(ps.concat(new Array(padding).fill(1)));
const adjusted = adjustedAll.slice(0, ps.length);
// Diagnostics carry no p-value of their own: they are excluded from the correction, so indexing them into the
// adjusted vector would silently shift every gate onto another comparison's p-value.
const pIndex = new Map(comparisons.filter(r => !r.diagnostic).map((r, i) => [r, i]));
comparisons.forEach((r) => {
  // The clear rule decided this comparison row by row; carrying a Holm-adjusted p it never computed would
  // overwrite that decision with undefined.
  if (RULE === 'clear') { r.holmN = null; r.pAdj = null; return; }
  r.holmN = holmN;
  const i = pIndex.get(r);
  r.pAdj = i === undefined ? null : Number(adjusted[i].toExponential(3));
  if (r.diagnostic) {
    // A diagnostic family is not a shipping candidate for this language: its numbers are published, its verdict is
    // withheld. Marking it accepted/rejected would invite using a model the language never routes to.
    if (r.ladder) r.ladder.gates.significant = false;
    r.accepted = false;
    return;
  }
  if (RULE === 'ladder') {
    if (r.ladder) r.ladder.gates.significant = r.ladder.invalid ? false : Number(r.pAdj) < 0.05;
    r.accepted = Boolean(r.ladder) && Object.values(r.ladder.gates).every(Boolean);
  } else {
    if (r.gates) {
      // No significance without a test. An unpaired comparison carries p = 1 into Holm and cannot pass.
      r.gates.significant = r.invalid ? false : Number(r.pAdj) < 0.05;
    }
    r.accepted = Boolean(r.gates) && Object.values(r.gates).every(Boolean);
  }
});

const targetMap = new Map();
for (const r of comparisons) {
  const k = `${r.arm}|${r.tag}`;
  if (!targetMap.has(k)) targetMap.set(k, []);
  targetMap.get(k).push(r);
}
const targets = [];
for (const [k, list] of targetMap) {
  const [arm, tag] = k.split('|');
  const families = SELECTION.map(f => list.find(x => x.family === f)
    || { family: f, accepted: false, invalid: 'missing comparison', gates: null });
  const gatedFamilies = families.filter(f => Boolean(SHIPPING.get(tag) && SHIPPING.get(tag).has(f.family)));
  const gateSetOf = f => (RULE === 'ladder' ? (f.ladder && f.ladder.gates) : f.gates);
  targets.push({
    arm, tag,
    gatedFamilies: gatedFamilies.length,
    accepted: gatedFamilies.length > 0 && gatedFamilies.every(f => f.accepted === true),
    totalDrop: families.reduce((sum, f) => sum + (Number(f.drop) || 0), 0),
    // A per-family text has no single word count; the maximum over gated families is what a reader wants, and the
    // per-cell number travels on the comparison itself.
    words: Math.max(0, ...gatedFamilies.map(f => Number((f.wordsForComparison !== undefined ? f.wordsForComparison : f.words) || 0))),
    families: families.map(f => ({
      family: f.family, accepted: Boolean(f.accepted), invalid: f.invalid || null,
      gated: Boolean(SHIPPING.get(tag) && SHIPPING.get(tag).has(f.family)),
      gates: gateSetOf(f) || null,
      harmDrop: f.ladder ? f.ladder.harmDrop : undefined,
      p: RULE === 'ladder' && f.ladder ? f.ladder.p : f.p,
      pAdj: f.pAdj,
    })),
    why: families.map(f => {
      if (f.invalid) return `${f.family}: ${f.invalid}`;
      const g = gateSetOf(f) || {};
      const failed = Object.entries(g).filter(([, v]) => !v).map(([k]) => k);
      return `${f.family}: ${failed.join(',') || 'passed'}`;
    }).join('; '),
  });
}

// ------------------------------------------------------------------ independent self-check, before any output
/** Independent re-derivation of one comparison's acceptance, per rule. The rule recomputes, it never re-reads. */
function recompute(r) {
  if (RULE === 'ladder') {
    const l = r.ladder;
    if (!l || !l.gates) return false;
    const Hc = l.H.candidate, Hb = l.H.baseline;
    const dominance = [0, 1, 2, 3, 4].every(k => Hc[k] <= Hb[k] + Hc.slice(0, k).reduce((sum, v, j) => sum + (Hb[j] - Hc[j]), 0));
    const harm = harmOf(Hb) - harmOf(Hc);
    const floor = selfFlip[r.family] ? selfFlip[r.family].floorHarm : null;
    const pv = l.invalid ? 1 : binomialTwoSided(l.better, l.worse);
    return l.gates.dominance === dominance
      && l.gates.harmDrop === (floor !== null && harm > floor)
      && l.gates.abstention === (r.candidate.U <= r.baseline.U)
      && l.gates.significant === (l.invalid ? false : Number(r.pAdj) < 0.05)
      && Math.abs(pv - Number(l.pRaw)) < 1e-12
      && l.gates.floorMeasured === (selfFlip[r.family].floorMeasured === true && selfFlip[r.family].harmFloorMeasured === true)
      && l.gates.provenance === Object.values(r.gate7).every(Boolean)
      && l.gates.evaluable === !(r.baseline.unRanged > 0 || r.candidate.unRanged > 0)
      && Object.values(l.gates).every(Boolean);
  }
  if (!r.gates) return false;
  const drop = r.baseline.J - r.candidate.J;
  const relDrop = r.baseline.J > 0 ? drop / r.baseline.J : 0;
  const bounds = ['unknown_ok', 'unknown_uncertain'].every(b => {
    const bb = r.baseline.bounds[b], cb = r.candidate.bounds[b];
    // Must match the decision rule, or the self-check rejects every comparison the rule accepts (§7c-A: major is
    // credited at full weight).
    return cb.U <= bb.U && (cb.ok + cb.m + cb.M) - (bb.ok + bb.m + bb.M) >= drop;
  });
  const val = (stats, code) => {
    if (code === null) return null;
    if (code in stats.codes) return stats.codes[code];
    return stats.status === 'language_failure' ? null : 0;
  };
  const bc = val(r.baseline, r.targeted), cc = val(r.candidate, r.targeted);
  const targetedOk = r.targeted === null ? true : (bc === null || cc === null ? false : (bc >= 1 ? cc < bc : cc === 0));
  const secondaryOk = [...new Set([...Object.keys(r.baseline.codes), ...Object.keys(r.candidate.codes)])].filter(c => c !== r.targeted).every(c => {
    const bcv = val(r.baseline, c), ccv = val(r.candidate, c);
    if (ccv === null) return false;
    if (bcv === null) return ccv === 0;
    return ccv <= bcv;
  });
  // pairing and McNemar are recomputed from the stored discordant counts, not re-read from the gate object
  const recomputedP = r.invalid ? 1 : binomialTwoSided(r.improved, r.worsened);
  const pClose = r.invalid ? true : Math.abs(recomputedP - Number(r.pRaw)) < 1e-12;
  const significanceOk = r.invalid ? false : Number(r.pAdj) < 0.05;
  const total = totals.get(`${r.arm}|${r.tag}`);
  return drop > 0 && relDrop >= 0.5 && drop > r.floor && significanceOk
    && targetedOk && secondaryOk && r.candidate.J <= r.baseline.J && bounds
    && pClose && total.cand <= total.base
    && r.gates.floorMeasured === true
    && !(r.baseline.unRanged > 0 || r.candidate.unRanged > 0)
    && (r.ladder ? r.ladder.gates.dualBound === true : true)
    && Object.values(r.gate7).every(Boolean);
}


/** Independent re-derivation of the clear rule from the stored verdicts, not from the recorded detail. */
function recomputeClear(r) {
  const c = r.clear;
  if (!c || !c.clauses) return false;
  const key = `${r.family}|${r.tag}`;
  const base = trees[BASELINE].get(key), rep = trees[BASELINE_REPLICATE].get(key), cand = trees[r.arm].get(key);
  if (!base || !rep || !cand) return false;
  const vb = rowVerdicts(base.v), vr = rowVerdicts(rep.v), vc = rowVerdicts(cand.v);
  const stable = [...vb.entries()].filter(([row, val]) => val === 'critical' && vr.get(row) === 'critical').map(([row]) => row);
  const cleared = stable.filter(row => vc.get(row) === 'ok');
  const sb = cellStats(base.v), sc = cellStats(cand.v);
  const clauses = {
    clearedToOk: stable.length > 0 && cleared.length === stable.length,
    noNewCritical: [...vc.entries()].every(([row, val]) => val !== 'critical' || stable.includes(row)),
    noNewMajor: [...vc.entries()].every(([row, val]) => val !== 'major'
      || !(['ok', 'minor'].includes(String(vb.get(row))) && ['ok', 'minor'].includes(String(vr.get(row))))),
    okNotDown: sc.ok >= sb.ok,
    abstentionNotUp: sc.U <= sb.U,
    scoreNotDown: Number(sc.score) >= Number(sb.score),
    noNewDeterministic: [...detSet(cand.v)].every(x => detSet(base.v).has(x)),
    confirmed: false,
    admissible: !(sb.unRanged > 0 || sc.unRanged > 0) && !!(selfFlip[r.family] && selfFlip[r.family].floorMeasured === true),
    gate7: r.gates ? Object.values(r.gate7 || {}).every(Boolean) : true,
  };
  if (CONFIRM_ARMS.length) {
    const conf = trees[`${r.arm}r2`] && trees[`${r.arm}r2`].get(key);
    if (conf) {
      const vk = rowVerdicts(conf.v);
      clauses.confirmed = cleared.length > 0 && cleared.every(row => vk.get(row) === 'ok');
    }
  }
  const same = Object.keys(clauses).every(k => Boolean(clauses[k]) === Boolean(c.clauses[k]));
  if (!same && process.env.CLEAR_DEBUG) {
    for (const k of Object.keys(clauses)) {
      if (Boolean(clauses[k]) !== Boolean(c.clauses[k])) console.error(`  clause ${k}: recomputed ${Boolean(clauses[k])} recorded ${Boolean(c.clauses[k])}`);
    }
  }
  const acceptedSame = (Object.values(clauses).every(Boolean) && !r.diagnostic) === r.accepted;
  return same && acceptedSame && cleared.length === (c.cleared || []).length;
}

let inconsistent = 0;
for (const r of comparisons) {
  if (r.diagnostic) { if (r.accepted) inconsistent++; continue; }
  // Under the clear rule recomputeClear already returns "the recorded detail and decision both re-derive"; the
  // ladder/legacy recompute returns the decision itself. Comparing the two conventions directly was the bug.
  const rec = RULE === 'clear' ? recomputeClear(r) : recompute(r);
  const agrees = RULE === 'clear' ? rec === true : rec === r.accepted;
  if (!agrees) { inconsistent++; if (process.env.CLEAR_DEBUG) console.error(`  inconsistent ${r.arm}/${r.tag}/${r.family}: recomputed ${rec} recorded ${r.accepted}`); }
}
for (const t of targets) {
  // Acceptance is over the gated families only. Comparing against every selected family made a diagnostic family's
  // absence look like a contradiction, which is the same cross-model conjunction the plan removed.
  const gated = t.families.filter(f => f.gated);
  const recomputed = gated.length > 0 && gated.every(f => f.accepted === true);
  if (recomputed !== t.accepted) inconsistent++;
}
if (inconsistent) fail(3, `${inconsistent} decisions do not survive recomputation`);

// ------------------------------------------------------------------ output
// Pre-registered rule: one arm per target per round. Numeric winners that lose the selection are published as
// unselected rather than omitted.
// One arm per (tag, family) cell: a per-model text wins or loses on its own cell, and a second arm for the same
// cell is the only thing that can displace it.
const selectedByCell = new Map();
for (const r of comparisons) {
  if (!r.accepted || r.diagnostic) continue;
  const key = `${r.tag}|${r.family}`;
  // The effect size lives on the comparison, not on the target's family summary: comparing a field the summary does
  // not carry made the first accepted arm win regardless of effect.
  const effect = RULE === 'ladder' ? Number((r.ladder && r.ladder.harmDrop) || 0) : Number(r.drop || 0);
  const words = Number((r.wordsForComparison !== undefined ? r.wordsForComparison : r.words) || 0);
  const best = selectedByCell.get(key);
  if (!best || effect > best.effect || (effect === best.effect && words < best.words)) {
    selectedByCell.set(key, { arm: r.arm, tag: r.tag, family: r.family, effect, words });
  }
}
const acceptedCells = [...selectedByCell.values()];
for (const t of targets) {
  // Language-level acceptance is reported, never gated: it is true only when every gated family passed, which is a
  // fact about coverage, not a condition a per-model text has to meet.
  t.selected = t.families.some(f => f.accepted === true);
  if (!t.selected) t.unselectedBecause = 'no gated cell passed';
}

// A round decided under one rule may not be silently re-decided under another: that is how a candidate gets
// "declared before measuring" in a plan and chosen after measuring in practice.
{
  const suffix = arg('out-suffix', '');
  const prior = path.join(ROOT, 'eval', 'reports', `steering_${ROUND}_decision${suffix ? `_${suffix}` : ''}.json`);
  if (fs.existsSync(prior)) {
    const old = readJson(prior);
    if (old && old.rule && old.rule !== RULE) {
      fail(8, `${path.relative(ROOT, prior)} was decided with --rule=${old.rule}, this run is --rule=${RULE}`
        + ' — use a distinct --out-suffix and keep both files, or re-run with the rule the round declared');
    }
  }
}

const summary = {
  // The rule is part of the record. Without it a second invocation with the other rule overwrote the first and no
  // reader could tell which rule produced an acceptance.
  rule: RULE,
  round: ROUND, baseline: BASELINE, baselineReplicate: BASELINE_REPLICATE, candidates: CANDIDATES,
  selectionFamilies: SELECTION,
  identity: { instrument: [...identity.instruments][0], policy: [...identity.policies][0] },
  armsFile: path.relative(ROOT, armsPath), armsSha256,
  lintRecord: fs.existsSync(LINT_RECORD) ? path.relative(ROOT, LINT_RECORD) : null,
  lintTextsChecked: lintPack ? lintPack.textsChecked : null,
  holmN, holmPadding: padding, declaredHolmN: DECLARED_HOLM_N,
  plannedComparisons: planned.length, gatedComparisons: gatedPlanned.length,
  diagnosticComparisons: comparisons.filter(r => r.diagnostic).length,
  shipping: Object.fromEntries([...SHIPPING].map(([tag, fams]) => [tag, [...fams].sort()])),
  acceptedCells,
  acceptedCellCount: acceptedCells.length,
  // Holm controls the family-wise error rate: at most 0.05 probability of any false acceptance, whatever holmN is.
  // The old 0.05 x holmN figure is the expectation WITHOUT multiplicity control and described a different procedure.
  familywiseFalseAcceptProbabilityUnderGlobalNull: 0.05,
  expectedFalsePassesWithoutMultiplicityControl: Number((0.05 * holmN).toFixed(2)),
  noiseFloor: selfFlip,
  weakFloors: Object.entries(selfFlip).filter(([, f]) => !f.floorMeasured).map(([f]) => f),
  unreplicatedCells: unreplicated,
  comparisons: comparisons.length,
  acceptedComparisons: comparisons.filter(r => r.accepted).length,
  // Language-level list kept for readers of older reports; the decision itself is `acceptedCells`.
  // A language-level pass means every gated family passed. It is reported for readers of older artefacts; the
  // decision is acceptedCells. Deriving it from `selected` made it mean "any family passed".
  acceptedTargets: targets.filter(t => t.accepted === true).map(t => `${t.arm}/${t.tag}`),
  acceptedCellList: acceptedCells.map(c => `${c.arm}/${c.tag}/${c.family}`),
  numericWinnersNotSelected: targets.filter(t => t.accepted && !t.selected).map(t => `${t.arm}/${t.tag}`),
  inconsistentAccepted: inconsistent,
  provisional: comparisons.some(r => !r.gates),
  comparisons_detail: comparisons, targets, at: new Date().toISOString(),
};

const OUT = path.join(ROOT, 'eval', 'reports', `steering_${ROUND}_decision${OUT_SUFFIX ? `_${OUT_SUFFIX}` : ''}.json`);
const OUT_MD = path.join(ROOT, 'eval', 'reports', `steering_${ROUND}_decision.md`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2) + '\n');

const md = [];
md.push(`# Steering round ${ROUND} — decision`);
md.push('');
md.push(`Baseline **${BASELINE}**, replicate **${BASELINE_REPLICATE}**, identity \`${summary.identity.instrument}\`.`);
md.push(`Multiplicity: Holm over the **planned** family of ${holmN} comparisons; invalid or missing tests carry p = 1.`);
md.push('');
for (const [family, s] of Object.entries(selfFlip)) {
  md.push(`- noise floor ${family}: ${s.flips}/${s.rows} rows flip (${(s.rate * 100).toFixed(1)} %), floor ${s.floorRows.toFixed(2)} rows, pairs ${s.pairs}`);
}
md.push('');
md.push('| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |');
md.push('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of comparisons) {
  if (!r.gates) { md.push(`| ${r.arm} | ${r.tag} | ${r.family} | — | — | — | — | — | — | no | ${r.invalid} |`); continue; }
  const failing = Object.entries(r.gates).filter(([, v]) => !v).map(([g]) => g).join(', ');
  md.push(`| ${r.arm} | ${r.tag} | ${r.family} | ${r.baseline.J} | ${r.candidate.J} | ${r.drop} | ${r.floor} | ${r.p} | ${r.pAdj} | ${r.accepted ? '**yes**' : 'no'} | ${failing} |`);
}
md.push('');
md.push(`Accepted cells: ${summary.acceptedCellList.join(', ') || 'none'}`);
md.push('');
fs.writeFileSync(OUT_MD, md.join('\n'));

console.log(JSON.stringify({
  round: ROUND, holmN, comparisons: summary.comparisons, accepted: summary.acceptedTargets,
  noiseFloor: selfFlip, inconsistent,
}, null, 2));
console.log(`wrote ${path.relative(ROOT, OUT)} (self-check passed)`);
