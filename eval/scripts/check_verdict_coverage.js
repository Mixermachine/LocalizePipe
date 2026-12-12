#!/usr/bin/env node
/**
 * check_verdict_coverage.js — is the verdict tree complete, consistent and about the translations it
 * claims to be about?
 *
 * A judge run reports on the cells it judged. That is not the same as covering the corpus: with paced
 * batches, a window can die and the next batch simply never reaches the rest. This compares the verdict
 * tree against the **expected-cell manifest** written before judging, and against each translation's
 * sha256, so "complete" means "every valid cell, judged, unchanged since".
 *
 * It also refuses the things that make a verdict tree quietly incomparable: two judges, two prompt
 * shapes, two policies, a verdict whose subscores do not add up to its own totals, a tier its own
 * conditions contradict, a confidence that is null, a defect on a row that does not exist.
 *
 * Usage: node eval/scripts/check_verdict_coverage.js --run=regen-2026-12-01 [--temperature=0] [--quiet]
 *        [--allow-blocked]
 *
 * Exit codes: 0 complete and consistent; 1 incomplete or inconsistent; 5 blocked cells present and not
 * allowed. Blocked is deliberately not "complete": a cell the pool gave up on is a hole in the evidence,
 * and only the operator may decide that a hole is acceptable.
 */

const fs = require('fs');
const path = require('path');
const runState = require('./lib/run_state');
const judgeLib = require('./lib/judge');
const { PROMPT_VERSION } = require('./lib/translate_prompt');

const ROOT = runState.ROOT;
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };

const workersFile = path.join(ROOT, 'eval', 'workers.json');
const workers = runState.readJson(workersFile) || {};
const RUN_ID = arg('run', workers.run || 'regen-2026-12-01');
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN_ID);
const TRANS = arg('trans') ? path.resolve(ROOT, arg('trans')) : path.join(RUN_ROOT, 'translations');
const META = path.join(RUN_ROOT, 'meta');
const VERDICTS = arg('out') ? path.resolve(ROOT, arg('out')) : path.join(RUN_ROOT, 'verdicts');
const ATTEMPTS = arg('attempts') ? path.resolve(ROOT, arg('attempts')) : path.join(ROOT, 'eval', 'reports', 'judge_attempts.json');
const ALLOW_BLOCKED = argv.includes('--allow-blocked');
const attemptStore = (() => {
  const read = runState.readJson(ATTEMPTS);
  return read && read.cells && typeof read.cells === 'object' ? read : { cells: {} };
})();
/** The lifetime counters are keyed by input, so the sha is part of the identity of a blocked cell. */
const attemptKeyFor = (family, tag, sha) => `${family}/${tag}@${String(sha || 'nosha').slice(0, 12)}`;
/**
 * Dispatches are counted from `started` rows, keyed by the input's sha.
 *
 * A `started` row is written immediately before the provider call, so it is the only row that exists for
 * every message ever sent — including the ones that crashed the worker. Counting terminal rows instead
 * under-counted exactly those, and keying by `family/tag` alone let an older translation's rows pay for a
 * block on a translation nobody ever judged.
 */
const ledgerStarts = (() => {
  const file = path.join(ROOT, 'eval', 'reports', 'judge_usage.jsonl');
  const out = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      let row; try { row = JSON.parse(line); } catch { continue; }
      if (row.status !== 'started') continue;
      if (!row.family || !row.tag || !row.sha) continue;
      const k = `${row.family}/${row.tag}@${String(row.sha).slice(0, 12)}`;
      out[k] = (out[k] || 0) + 1;
    }
  } catch { /* no ledger means every blocked entry fails its cross-check, which is correct */ }
  return out;
})();
const expectedTemp = arg('temperature', workers.temperature != null ? String(workers.temperature) : null);
const tempWanted = expectedTemp === null ? null : Number(expectedTemp);

const corpus = runState.loadCorpus();
const ds = runState.loadDataset();
const POLICY = judgeLib.loadPolicy(path.join(ROOT, 'eval', 'judge_policy.json'));
const policySha = runState.sha256File(POLICY.policy_file);
const manifest = runState.readManifest(VERDICTS);

const families = new Set();
for (const lang of Object.values(ds.languages)) for (const f of Object.keys(lang.cells || {})) families.add(f);
const familyOrder = [...families].sort();

const REQUIRED = [
  'scores', 'pure_linguistic_score', 'overall_score', 'tier', 'defects', 'defect_counts',
  'knockout_policy', 'prompt_version', 'reviewer_model', 'reviewer_thinking', 'single_form_rows',
  'language_confidence', 'evaluation_confidence', 'translation_provenance', 'judge_usage',
  'policy_sha256', 'verdict_schema_version', 'translation_sha256',
];

const near = (a, b, tol = 0.06) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

// The rubric's own bands, applied to the verdict's own subscores. A claimed tier must satisfy the
// conditions printed in the prompt, whatever the model thought of the cell as a whole.
function tierHolds(tier, overall, ph, script) {
  switch (String(tier)) {
    case 'EXCELLENT': return overall >= 9.0 && ph >= 9.5 && script >= 9.5;
    case 'GOOD': return overall >= 7.5 && ph >= 8.5 && script >= 9.0;
    case 'ACCEPTABLE': return overall >= 6.0 && script >= 9.0;
    case 'NOT_RECOMMENDED': return true;
    default: return false;
  }
}

const perFamily = {};
const problems = [];
let expected = 0, complete = 0, judged = 0, problemCells = 0, blocked = 0;
const blockedNames = [];
const judgedBy = new Set();
const policySeen = new Set();
const promptSeen = new Set();
const schemaSeen = new Set();

for (const family of familyOrder) {
  perFamily[family] = { expected: 0, complete: 0, judged: 0, blocked: 0, missing: [], invalidVerdicts: [], problems: 0 };
  for (const [tag, lang] of Object.entries(ds.languages)) {
    if (lang.isSource) continue;
    if (!lang.cells || !lang.cells[family]) continue;
    perFamily[family].expected++;
    expected++;

    const transFile = path.join(TRANS, family, `${tag}.json`);
    const st = runState.cellState({ transFile, metaFile: path.join(META, family, `${tag}.json`), corpus, promptVersion: PROMPT_VERSION, temperature: tempWanted });
    const vPath = path.join(VERDICTS, family, `${tag}.json`);
    const hasVerdict = fs.existsSync(vPath);

    if (st.state !== 'complete') {
      // An invalid translation must not be judged: a verdict here scored an empty row.
      if (hasVerdict) {
        problems.push(`${family}/${tag}: verdict exists for an incomplete translation (${st.state})`);
        perFamily[family].invalidVerdicts.push(tag);
        perFamily[family].problems++;
        problemCells++;
      }
      continue;
    }
    perFamily[family].complete++;
    complete++;

    if (!hasVerdict) {
      // A blocked cell is a known-unjudgeable end state, not a missing one — but it is only legitimate
      // when it agrees with the current translation and with the ledger that says the attempts happened.
      const entry = attemptStore.cells[attemptKeyFor(family, tag, st.sha256)];
      if (entry && entry.blocked) {
        blocked++;
        perFamily[family].blocked++;
        blockedNames.push(`${family}/${tag} (${entry.blocked.class || 'unknown'}, ${entry.dispatches} dispatches, ${entry.judged} judged)`);
        const flagBlocked = (msg) => { problems.push(`${family}/${tag}: blocked entry ${msg}`); perFamily[family].problems++; problemCells++; };
        if (!Number.isInteger(entry.dispatches) || entry.dispatches < 1) flagBlocked('has no dispatch count');
        if (!Number.isInteger(entry.judged) || entry.judged < 0) flagBlocked('has no judged count');
        if (entry.family !== family || entry.tag !== tag) flagBlocked(`names ${entry.family}/${entry.tag}`);
        if (entry.blocked.at && Date.now() - Date.parse(entry.blocked.at) < 0) flagBlocked('was blocked in the future');
        const recorded = ledgerStarts[`${family}/${tag}@${String(st.sha256).slice(0, 12)}`] || 0;
        if (recorded < (entry.dispatches || 0)) {
          flagBlocked(`claims ${entry.dispatches} dispatch(es) but the ledger records ${recorded} for this input: a block must be paid for`);
        }
        continue;
      }
      perFamily[family].missing.push(tag);
      continue;
    }

    const v = runState.readJson(vPath);
    const flag = (msg) => { problems.push(`${family}/${tag}: ${msg}`); perFamily[family].problems++; problemCells++; };
    if (!v) { flag('verdict is not parseable JSON'); continue; }

    const missingKeys = REQUIRED.filter(k => !(k in v));
    if (missingKeys.length) { flag(`missing key(s): ${missingKeys.join(', ')}`); continue; }

    if (v.translation_sha256 !== st.sha256) flag('translation changed after judging (sha mismatch)');
    if (policySha && v.policy_sha256 !== policySha) flag('judged under a different policy');
    if (v.prompt_version !== 'v2-rows-and-context') flag(`prompt shape ${v.prompt_version}`);
    judgedBy.add(`${v.reviewer_model}/${v.reviewer_thinking}`);
    policySeen.add(String(v.policy_sha256).slice(0, 12));
    promptSeen.add(v.prompt_version);
    schemaSeen.add(Number(v.verdict_schema_version));

    const s = v.scores || {};
    const lex = Number(s.lexical_ui_naturalness), gram = Number(s.grammar_morphology);
    const script = Number(s.script_fidelity), ph = Number(s.placeholder_markup_integrity);
    if (![lex, gram, script, ph].every(n => Number.isFinite(n) && n >= 0 && n <= 10)) flag('subscore missing or out of 0..10');
    if (!near(v.pure_linguistic_score, 0.55 * lex + 0.45 * gram)) flag(`pure_linguistic_score ${v.pure_linguistic_score} ≠ 0.55·lex+0.45·gram (${(0.55 * lex + 0.45 * gram).toFixed(2)})`);
    if (!near(v.overall_score, 0.35 * ph + 0.25 * lex + 0.25 * gram + 0.15 * script)) {
      flag(`overall_score ${v.overall_score} ≠ rubric weighted sum (${(0.35 * ph + 0.25 * lex + 0.25 * gram + 0.15 * script).toFixed(2)})`);
    }
    if (v.knockout_triggered && v.tier !== 'NOT_RECOMMENDED') flag('knockout did not force NOT_RECOMMENDED');
    if (!tierHolds(v.tier, Number(v.overall_score), ph, script)) flag(`tier ${v.tier} contradicts its own band (overall ${v.overall_score}, placeholder ${ph}, script ${script})`);

    for (const key of ['language_confidence', 'evaluation_confidence']) {
      const c = v[key];
      if (!Number.isInteger(c) || c < 0 || c > 10) flag(`${key} not an integer 0..10 (${JSON.stringify(c)})`);
    }

    const defects = Array.isArray(v.defects) ? v.defects : [];
    if (!Array.isArray(v.defects)) flag('defects is not an array');
    for (const d of defects) {
      if (!d || typeof d !== 'object') { flag('defect is not an object'); continue; }
      if (d.row !== null && (!Number.isInteger(d.row) || d.row < 1 || d.row > corpus.length)) flag(`defect row out of range (${d.row})`);
      if (!['critical', 'major', 'minor'].includes(d.severity)) flag(`defect severity ${d.severity}`);
    }
    const counts = { critical: 0, major: 0, minor: 0 };
    for (const d of defects) if (counts[d.severity] !== undefined) counts[d.severity] += 1;
    for (const sev of ['critical', 'major', 'minor']) {
      if (Number(v.defect_counts?.[sev] ?? -1) !== counts[sev]) flag(`defect_counts.${sev} ${v.defect_counts?.[sev]} ≠ ${counts[sev]} recomputed from defects`);
    }
    const computedSingle = runState.singleFormRows(runState.readJson(transFile) || []);
    const claimedSingle = Array.isArray(v.single_form_rows) ? v.single_form_rows : null;
    if (!claimedSingle || claimedSingle.join(',') !== computedSingle.join(',')) {
      flag(`single_form_rows ${JSON.stringify(claimedSingle)} ≠ computed ${JSON.stringify(computedSingle)}`);
    }
    if (!v.translation_provenance || !v.translation_provenance.model) flag('no translation provenance');
    if (!v.judge_usage || Number(v.judge_usage.totalTokens || 0) === 0) flag('judge_usage missing or zero tokens');
    judged++;
    perFamily[family].judged++;
  }
}

// The manifest is the contract: it says which cells were valid when judging began, and with what sha.
let manifestNote = 'no manifest';
if (manifest && manifest.cells) {
  manifestNote = `${Object.keys(manifest.cells).length} cells`;
  const seen = new Set();
  for (const [family] of familyOrder.map(f => [f])) {
    for (const [tag, lang] of Object.entries(ds.languages)) {
      if (lang.isSource || !lang.cells || !lang.cells[family]) continue;
      seen.add(`${family}/${tag}`);
    }
  }
  for (const key of Object.keys(manifest.cells)) {
    if (!seen.has(key)) problems.push(`manifest lists ${key}, which this dataset does not contain`);
  }
  if (Object.keys(manifest.cells).length < complete) {
    problems.push(`manifest has ${Object.keys(manifest.cells).length} cells but ${complete} translations are valid`);
  }
}

const totalProblems = problems.length;
console.log('');
for (const family of familyOrder) {
  const f = perFamily[family];
  const covered = f.judged + f.blocked;
  const tag = covered === f.complete && f.problems === 0 && f.invalidVerdicts.length === 0 ? 'OK  ' : 'FAIL';
  console.log(`${family.padEnd(20)} ${String(f.judged).padStart(3)}/${String(f.complete).padStart(3)} judged  blocked=${f.blocked}  expected=${f.expected}  problems=${f.problems}  ${tag}`);
  if (f.missing.length) console.log(`    not judged (${f.missing.length}): ${f.missing.slice(0, 12).join(', ')}${f.missing.length > 12 ? ', …' : ''}`);
  if (f.invalidVerdicts.length) console.log(`    verdict for invalid translation: ${f.invalidVerdicts.join(', ')}`);
}
console.log('');
console.log(`corpus cells:      ${expected}`);
console.log(`valid translations: ${complete}`);
console.log(`judged:            ${judged}`);
console.log(`blocked:           ${blocked}${blocked ? `  (${blockedNames.slice(0, 6).join('; ')}${blocked > 6 ? '; …' : ''})` : ''}`);
console.log(`manifest:          ${manifestNote}`);
console.log(`judge(s):          ${[...judgedBy].join(', ') || '—'}`);
console.log(`prompt shape(s):   ${[...promptSeen].join(', ') || '—'}`);
console.log(`policy sha(s):     ${[...policySeen].join(', ') || '—'}${policySha ? ` (current ${policySha.slice(0, 12)})` : ''}`);
console.log(`schema(s):         ${[...schemaSeen].join(', ') || '—'}`);
if (judgedBy.size > 1) problems.push(`mixed judges in one tree: ${[...judgedBy].join(', ')}`);
if (schemaSeen.size > 1) problems.push(`mixed verdict schema versions: ${[...schemaSeen].join(', ')}`);

if (problems.length) {
  console.log('');
  console.log(`PROBLEMS (${problems.length}):`);
  for (const p of problems.slice(0, 40)) console.log(`  - ${p}`);
  if (problems.length > 40) console.log(`  … ${problems.length - 40} more`);
}

const ok = totalProblems === 0 && judged + blocked === expected && complete === expected;
console.log('');
if (ok) {
  console.log(blocked === 0
    ? `COMPLETE — ${judged}/${expected} cells judged, consistent tree.`
    : `COMPLETE WITH BLOCKED — ${judged} judged + ${blocked} blocked = ${expected}.`);
} else {
  console.log(`INCOMPLETE — ${judged}/${expected} judged, ${blocked} blocked, ${expected - complete} translation(s) invalid, ${totalProblems} problem(s).`);
}
if (blocked > 0 && !ALLOW_BLOCKED) {
  console.log(`${blocked} blocked cell(s): this is not a clean tree. Pass --allow-blocked to accept them deliberately.`);
  process.exit(5);
}
if (blocked > 0 && ALLOW_BLOCKED) {
  // Accepting a block is a decision, so it leaves a trace: who accepted how many, for which run, when.
  const audit = path.join(ROOT, 'eval', 'reports', 'judge_blocked_accept.log');
  try {
    fs.appendFileSync(audit, `${new Date().toISOString()} run=${RUN_ID} blocked=${blocked} judged=${judged} expected=${expected}\n`);
  } catch { /* the audit is advisory; the message below is not */ }
  console.log(`${blocked} blocked cell(s) accepted explicitly; recorded in ${path.relative(ROOT, audit)}.`);
}
process.exit(ok ? 0 : 1);
