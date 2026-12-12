#!/usr/bin/env node
/**
 * judge_cached_cells.js — one-off: judge cells whose translations are already
 * cached in eval_steeredshipped_translations but have no verdict yet. No GPU work.
 *
 * Usage:
 *   node judge_cached_cells.js --cells=sm,su,tk --family=index-translate-9b
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
let TRANS_DIR = path.join(ROOT, 'eval', 'steeredshipped_translations');
const VERDICT_DIR = path.join(ROOT, 'eval', 'steeredshipped_verdicts');
const PROGRESS = path.join(ROOT, 'eval', 'reports', 'pending_steered_progress.log');

const judgeLib = require('./lib/judge');
const JUDGE_DEFAULTS = judgeLib.config();
const PI_LAUNCHER = path.join(os.homedir(), '.pi', 'agent', 'bin', 'pi-launcher.js');
const JUDGE_TIMEOUT_MS = 300000;
const C = { r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', red: '\x1b[31m', b: '\x1b[1m' };

C.dim = String.fromCharCode(27) + '[2m';
const FAMILIES = {
  'translategemma-12b': 'translategemma:12b',
  'index-translate-9b': 'index-translate:9b',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b',
};

const args = process.argv.slice(2);
function maybeWindow() {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: judge cached translations';
    const pass = args.filter(a => a !== '--window' && a !== '--wait').concat('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const startArgs = ['/c', 'start', `"${title}"`];
    if (args.includes('--wait')) startArgs.push('/wait');
    startArgs.push('cmd.exe', '/c', `node "${path.resolve(__filename)}" ${quoted}`);
    const child = spawn('cmd.exe', startArgs, { stdio: args.includes('--wait') ? 'inherit' : 'ignore', windowsVerbatimArguments: true });
    if (args.includes('--wait')) { child.on('exit', c => process.exit(c || 0)); return true; }
    child.unref(); process.exit(0);
  }
  return false;
}

const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
const runState = require('./lib/run_state');

const { buildJudge } = require('./lib/judge_prompt');
const { buildV3Judge } = require('./lib/judge_prompt_v3');
const judgeV3 = require('./lib/judge_v3');
const crypto = require('crypto');

function judge(prompt, judgeId, thinking) {
  // The lib owns the call, the token accounting and the JSON extraction; this script owns the queue.
  return require('./lib/judge').ask(prompt, { model: judgeId, thinking });
}

/**
 * Test-only: a canned answer lets the validator, the merge and the write path be exercised without a
 * provider call. Named for what it is, and never a path to production data.
 */
function judgeDry(prompt, file) {
  const runStateLib = require('./lib/run_state');
  const pathLib = require('path');
  const canned = runStateLib.readJson(pathLib.resolve(runStateLib.ROOT, file));
  if (!canned) throw new Error(`dry answer not readable: ${file}`);
  return Promise.resolve({ verdict: canned.verdict || canned, usage: { totalTokens: 0, dry: true }, model: 'dry', thinking: 'dry', durationMs: 0 });
}

(async () => {
  if (maybeWindow()) return;
  const { verifySlots } = require('./lib/token_slots');
  const { PROMPT_VERSION } = require('./lib/translate_prompt');

  const arg = (n, d = null) => { const h = args.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
  const has = (n) => args.includes(`--${n}`);
  // One id per repetition of the same question. null means "the" judgement; 1 and 2 are the two A0
  // judgements whose disagreement is the noise floor of the steering program.
  const REPLICATE = (() => {
    const raw = arg('repeat', null);
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1) {
      console.error(`Refusing: --repeat must be a positive integer, got ${raw}`);
      process.exit(2);
    }
    return n;
  })();

  const judgeId = arg('judge', JUDGE_DEFAULTS.model);
  const judgeThinking = arg('thinking', JUDGE_DEFAULTS.thinking);
  const dryAnswer = arg('dry-answer');


  // Everything the judge needs to know about a run is derived from the translation tree it is asked to
  // judge: provenance sits beside it, claims and logs must not collide with the translation sweep, and
  // the progress file must be per-run. The old hardcoded path was a tracked file shared with the
  // steered arms, so a dozen paced invocations wrote over each other.
  // `--trans` must be applied *before* the run root is derived from it. Resolving the tree later made
  // META_DIR point at eval/meta, switched the completeness gate off, stamped the manifest `runId: eval`,
  // put claims and logs in the wrong place, and queued three cells whose translations are incomplete.
  // `--run` must move the translation tree. It used to leave the old pilot tree in place, so naming a run
  // judged `eval/steeredshipped_translations` instead — a plausible tree, a different measurement, and the
  // completeness gate switched itself off because the meta dir was not found either.
  const RUN_ARG = arg('run');
  if (RUN_ARG && !arg('trans')) {
    TRANS_DIR = path.join(ROOT, 'eval', 'runs', RUN_ARG, 'translations');
  }
  if (arg('trans')) TRANS_DIR = path.resolve(ROOT, arg('trans'));
  // A tree that does not belong to the named run is a refusal, not a fallback.
  const ALLOW_FOREIGN_TRANS = args.includes('--allow-foreign-trans') || Boolean(arg('allow-foreign-trans'));
  if (RUN_ARG && !ALLOW_FOREIGN_TRANS) {
    const expected = path.resolve(path.join(ROOT, 'eval', 'runs', RUN_ARG, 'translations'));
    // Refuse only when the named run *has* its own tree and a different one was supplied: that is the
    // silent-substitution mistake. A fixture that names a run with no tree still works through --trans.
    const expectedExists = fs.existsSync(expected);
    if (expectedExists && path.resolve(TRANS_DIR) !== expected) {
      console.error(`Refusing: translations ${path.relative(ROOT, TRANS_DIR)} do not belong to --run=${RUN_ARG}.`);
      console.error(`  expected ${path.relative(ROOT, expected)}; pass --trans explicitly with --allow-foreign-trans to override.`);
      process.exit(2);
    }
  }
  if (!fs.existsSync(TRANS_DIR)) {
    console.error(`Refusing: no translation tree at ${path.relative(ROOT, TRANS_DIR)}`);
    process.exit(2);
  }
  const RUN_ROOT = path.dirname(TRANS_DIR);
  const RUN_SLUG = path.basename(RUN_ROOT);
  const callJudge = async (prompt) => (dryAnswer ? judgeDry(prompt, dryAnswer) : judge(prompt, judgeId, judgeThinking));
  const MAX_JUDGES = Math.max(1, parseInt(arg('max-judges', '3'), 10));
  const INSTRUMENT = String(arg('instrument', 'v2')).toLowerCase();
  if (!['v2', 'v3'].includes(INSTRUMENT)) {
    console.error(`${C.red}--instrument must be v2 or v3${C.r}`);
    process.exit(1);
  }
  let OUT_DIR = arg('out') ? path.resolve(ROOT, arg('out')) : VERDICT_DIR;
  // v3 writes to its own tree: the two instruments produce different shapes and must never be pooled.
  if (INSTRUMENT === 'v3' && !arg('out')) OUT_DIR = path.join(RUN_ROOT, 'verdicts_v3');

  if (dryAnswer) {
    const rel = path.relative(ROOT, OUT_DIR).split(path.sep).join('/');
    // Naming the real tree explicitly is the escape that matters, so the test is on the destination, not
    // on whether --out was passed.
    if (!rel.startsWith('build/') || /(^|\/)verdicts(_v3)?(\/|$)/.test(rel)) {
      console.error(`${C.red}--dry-answer must write under build/ (got ${rel}); it must never write a real verdict tree.${C.r}`);
      process.exit(1);
    }
    if (!arg('out')) {
      console.error(`${C.red}--dry-answer needs an explicit --out.${C.r}`);
      process.exit(1);
    }
  }

  const META_DIR = path.join(RUN_ROOT, 'meta');
  const CLAIM_DIR = path.join(RUN_ROOT, 'judge_claims');
  const LOG_DIR = path.join(RUN_ROOT, 'judge_logs');
  const PROGRESS = path.join(ROOT, 'eval', 'reports', `judge_${RUN_SLUG}_progress.log`);
  const LOCK = path.join(ROOT, 'eval', 'reports', 'judge.lock');

  // Identity of this judging instrument. Stamped per verdict and compared on resume, so a tree can
  // never mix two judges, two prompt shapes or two policies without saying so.
  // Two instruments live here. v2 labels a whole cell with four weighted subscores; v3 labels every row
  // and lets the harness compute the index. They are not comparable, so each keeps its own tree, schema
  // and prompt shape, and the manifest refuses to mix them.
  const SCHEMA_VERSION = INSTRUMENT === 'v3' ? 3 : 2;
  const PROMPT_SHAPE = INSTRUMENT === 'v3' ? 'v3-rows-status' : 'v2-rows-and-context';
  const TOKENS_PER_CALL = 6148;   // measured mean over the ledger's non-zero lines (max 10,207)
  const COST_PER_CALL = 0.0292;   // measured nominal mean; a local price table, not reported by the plan

  const policyArg = arg('policy');
  const defaultPolicy = INSTRUMENT === 'v3' ? path.join(ROOT, 'eval', 'judge_policy_v3.json') : null;
  let POLICY;
  try {
    POLICY = judgeLib.loadPolicy(policyArg ? path.resolve(ROOT, policyArg) : defaultPolicy, { strict: true });
  } catch (e) {
    console.error(`${C.red}${e.message}${C.r}`);
    process.exit(1);
  }
  const policySha = runState.sha256File(POLICY.policy_file);
  const thresholdsFile = path.join(ROOT, 'eval', 'judge_v3_thresholds.json');
  const THRESHOLDS = runState.readJson(thresholdsFile) || {};
  const MINOR_CREDIT = Number.isFinite(THRESHOLDS.minor_credit) ? THRESHOLDS.minor_credit : 0.5;
  // Identity of the instrument, not just its version label: a repaired prompt or a new policy is a
  // different instrument, and a cell judged by one must not be silently reused by the other.
  const instrumentParts = [INSTRUMENT, PROMPT_SHAPE, judgeId, judgeThinking, policySha];
  // Only the files that belong to *this* instrument: hashing v3 sources into a v2 run would make every
  // v2 tree invalidate itself the next time a v3 file is edited.
  if (INSTRUMENT === 'v3') {
    instrumentParts.push(runState.sha256File(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_prompt_v3.js')));
    instrumentParts.push(runState.sha256File(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_v3.js')));
    // The verifier and the decision thresholds change scores without changing the prompt, so they are
    // part of what this instrument *is*. Without them a repaired verifier silently re-labels a tree.
    instrumentParts.push(runState.sha256File(path.join(ROOT, 'eval', 'scripts', 'lib', 'token_slots.js')));
    instrumentParts.push(runState.sha256File(thresholdsFile));
    instrumentParts.push(`minor_credit=${MINOR_CREDIT}`);
  } else {
    instrumentParts.push(runState.sha256File(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_prompt.js')));
  }
  const instrumentSha = crypto.createHash('sha256').update(instrumentParts.join('|')).digest('hex').slice(0, 16);
  const corpus = runState.loadCorpus();

  const workersFile = path.join(ROOT, 'eval', 'workers.json');
  const workersConfig = runState.readJson(workersFile) || {};
  const temperature = arg('temperature') !== null
    ? Number(arg('temperature'))
    : (workersConfig.temperature != null ? Number(workersConfig.temperature) : null);

  const CLAIM_TTL_MS = Math.max(5, Number(arg('claim-ttl-minutes', '30'))) * 60000;

  const budget = new judgeLib.Budget({
    maxCalls: arg('max-calls') ? parseInt(arg('max-calls'), 10) : Infinity,
    maxTokens: arg('max-tokens') ? parseInt(arg('max-tokens'), 10) : Infinity,
  });

  // ---------------------------------------------------------------- queue
  const familyOrder = Object.keys(FAMILIES);
  const candidates = [];
  const excluded = [];

  // One gate for every path into the queue. A cell is judgeable only if its translation is complete
  // under the same rule the coverage checker uses. Enumerating by file existence — what this script did
  // — queued three cells whose file has an empty row, one of which carries a slot mismatch that the
  // policy marks critical: a fabricated knockout of a cell that was never translated.
  const gateAvailable = fs.existsSync(META_DIR);
  function consider(family, tag, model) {
    const transFile = path.join(TRANS_DIR, family, `${tag}.json`);
    const metaFile = path.join(META_DIR, family, `${tag}.json`);
    if (!gateAvailable) {
      // An arm without a meta tree (the steered arms) can only be judged by existence; say so.
      if (!fs.existsSync(transFile)) { excluded.push({ family, tag, state: 'missing' }); return; }
      candidates.push({ family, tag, model, meta: null, sha256: runState.sha256File(transFile), transFile, replicate: REPLICATE });
      return;
    }
    const st = runState.cellState({ transFile, metaFile, corpus, promptVersion: PROMPT_VERSION, temperature });
    if (st.state === 'complete') {
      candidates.push({ family, tag, model: (st.meta && st.meta.model) || model, meta: st.meta, sha256: st.sha256, transFile, replicate: REPLICATE });
    } else {
      excluded.push({ family, tag, state: st.state });
    }
  }

  const cellsArg = arg('cells');
  const familyArg = arg('family') || (cellsArg ? Object.keys(FAMILIES).join(',') : null);
  // A tag filter without a family filter used to fall through to "enumerate everything", so a request
  // for 32 cells silently queued 911 and burned its call budget on the wrong ones.
  if (cellsArg && familyArg) {
    for (const family of familyArg.split(',').map(s => s.trim()).filter(Boolean)) {
      const model = FAMILIES[family];
      if (!model) { console.error(`unknown family ${family}`); process.exit(1); }
      for (const tag of cellsArg.split(',').map(s => s.trim()).filter(Boolean)) {
        if (!ds.languages[tag]) { console.error(`unknown tag ${tag}`); process.exit(1); }
        consider(family, tag, model);
      }
    }
  } else {
    for (const [family, model] of Object.entries(FAMILIES)) {
      const fDir = path.join(TRANS_DIR, family);
      if (!fs.existsSync(fDir)) continue;
      for (const file of fs.readdirSync(fDir)) {
        if (!file.endsWith('.json')) continue;
        consider(family, file.replace(/\.json$/, ''), model);
      }
    }
  }

  const REQUIRED_KEYS = [
    'scores', 'pure_linguistic_score', 'overall_score', 'tier', 'defects', 'defect_counts',
    'knockout_policy', 'prompt_version', 'reviewer_model', 'reviewer_thinking', 'single_form_rows',
    'language_confidence', 'evaluation_confidence', 'translation_provenance', 'judge_usage',
    'policy_sha256', 'verdict_schema_version', 'translation_sha256',
  ];

  // A verdict counts as finished only if it is parseable, has every required key, judged this exact
  // translation (sha), and was produced by this instrument. "File exists" was the old test, which is
  // why a truncated write would have been skipped forever.
  const REQUIRED_KEYS_V3 = [
    'status', 'rows', 'index', 'defect_counts', 'prompt_version', 'reviewer_model', 'reviewer_thinking',
    'language_confidence', 'translation_provenance', 'judge_usage', 'policy_sha256',
    'verdict_schema_version', 'translation_sha256', 'instrument_sha256',
  ];

  function verdictState(job) {
    const p = path.join(OUT_DIR, job.family, `${job.tag}${job.replicate ? `.r${job.replicate}` : ''}.json`);
    if (!fs.existsSync(p)) return 'none';
    const v = runState.readJson(p);
    if (!v) return 'unparseable';
    const missing = (INSTRUMENT === 'v3' ? REQUIRED_KEYS_V3 : REQUIRED_KEYS).filter(k => !(k in v));
    if (missing.length) return `missing-keys(${missing.slice(0, 3).join(',')}${missing.length > 3 ? ',…' : ''})`;
    if (job.sha256 && v.translation_sha256 !== job.sha256) return 'translation-changed';
    if (v.reviewer_model !== judgeId) return `different-judge(${v.reviewer_model})`;
    if (v.reviewer_thinking !== judgeThinking) return `different-thinking(${v.reviewer_thinking})`;
    if (v.prompt_version !== PROMPT_SHAPE) return `different-prompt(${v.prompt_version})`;
    if (v.policy_sha256 !== policySha) return 'different-policy';
    if (INSTRUMENT === 'v3' && v.instrument_sha256 !== instrumentSha) return `different-instrument(${v.instrument_sha256 || 'none'})`;
    // A canned answer is a test artifact: it must never count as a judged cell.
    if (v.dry) return 'dry';
    if (Number(v.verdict_schema_version) !== SCHEMA_VERSION) return `schema(${v.verdict_schema_version})`;
    return 'valid';
  }

  // ---------------------------------------------------------------- invalid state
  // `_invalid` used to be write-only: a cell could be recorded as unanswerable and then retried forever,
  // or retried once and forgotten. It is now a state with a budget, an owner and an archive.
  const MAX_ATTEMPTS_TOTAL = Math.max(1, parseInt(arg('max-attempts-total', '3'), 10));
  let invalidSkipped = 0;
  const invalidFile = (family, tag, replicate) => path.join(OUT_DIR, '_invalid', family, `${tag}${replicate ? `.r${replicate}` : ''}.json`);
  function readInvalid(job) {
    const p = invalidFile(job.family, job.tag, job.replicate);
    if (!fs.existsSync(p)) return null;
    const rec = runState.readJson(p);
    if (!rec) return null;
    // An attempt budget belongs to one translation judged by one instrument. If either changed, the
    // record is history about a different question, not a claim about this cell.
    const sameTranslation = (rec.translation_sha256 || '') === (job.sha256 || '');
    const sameInstrument = !rec.instrument_sha256 || rec.instrument_sha256 === instrumentSha;
    return sameTranslation && sameInstrument ? { ...rec, path: p, attempts: Number(rec.attempts) || 1 } : null;
  }
  function writeInvalid(job, { errors, raw, usage }) {
    const prev = readInvalid(job) || {};
    const now = new Date().toISOString();
    const rec = {
      target_tag: job.tag,
      eval_model_slug: job.family,
      reason: 'invalid_response',
      attempts: (Number(prev.attempts) || 0) + 1,
      firstAt: prev.firstAt || now,
      lastAt: now,
      errors: [...(Array.isArray(prev.errors) ? prev.errors : []), ...(errors || [])].slice(-20),
      raw: raw === undefined ? (prev.raw ?? null) : raw,
      usage: usage || prev.usage || null,
      translation_sha256: job.sha256 || null,
      instrument_sha256: instrumentSha,
      repeat: REPLICATE,
    };
    fs.mkdirSync(path.dirname(invalidFile(job.family, job.tag, job.replicate)), { recursive: true });
    atomicWriteVerdict(invalidFile(job.family, job.tag, job.replicate), rec);
    return rec;
  }
  // A valid verdict settles the question the invalid record was asking. Keeping both would leave the
  // archive permanently accusing a cell that has since been answered.
  function archiveInvalid(job) {
    const p = invalidFile(job.family, job.tag, job.replicate);
    if (!fs.existsSync(p)) return;
    const dir = path.join(OUT_DIR, '_invalid', '_archived', job.family);
    try {
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      fs.renameSync(p, path.join(dir, `${job.tag}.${stamp}.json`));
    } catch (e) { if (process.env.DEBUG_ARCHIVE) console.error('archive failed:', e.message); }
  }

  // Interleave by tag: enumeration is family-major, so a window that dies mid-run would leave whole
  // families unjudged and the surviving families uncomparable.
  const orderOf = (f) => familyOrder.indexOf(f);
  const byTag = new Map();
  for (const job of candidates) {
    if (!byTag.has(job.tag)) byTag.set(job.tag, []);
    byTag.get(job.tag).push(job);
  }
  const ordered = [];
  for (const tag of [...byTag.keys()].sort()) {
    for (const job of byTag.get(tag).sort((a, b) => orderOf(a.family) - orderOf(b.family))) ordered.push(job);
  }

  const queue = [];
  const stateCounts = {};
  for (const job of ordered) {
    const st = verdictState(job);
    stateCounts[st] = (stateCounts[st] || 0) + 1;
    if (st !== 'valid' || has('rejudge')) {
      const inv = has('rejudge') ? null : readInvalid(job);
      if (inv && inv.attempts >= MAX_ATTEMPTS_TOTAL) {
        stateCounts.invalid_skipped = (stateCounts.invalid_skipped || 0) + 1;
        invalidSkipped++;
        continue;
      }
      queue.push(job);
    }
  }

  const exByFamily = {};
  for (const e of excluded) {
    exByFamily[e.family] = exByFamily[e.family] || {};
    exByFamily[e.family][e.state] = (exByFamily[e.family][e.state] || 0) + 1;
  }

  console.log(`${C.b}Judging ${queue.length} of ${candidates.length} valid cell(s) (concurrency=${MAX_JUDGES})${C.r}`);
  console.log(`Translations: ${path.relative(ROOT, TRANS_DIR)}`);
  console.log(`Verdicts:     ${path.relative(ROOT, OUT_DIR)}`);
  console.log(`Judge: ${judgeId} (thinking: ${judgeThinking})  policy sha ${policySha ? policySha.slice(0, 12) : 'MISSING'}`);
  console.log(`Completeness gate: ${gateAvailable ? 'on (meta tree found)' : 'OFF (no meta tree for this tree; existence only)'}`);
  if (excluded.length) {
    const names = excluded.slice(0, 12).map(e => `${e.tag}/${e.family} ${e.state}`).join(', ');
    console.log(`${C.y}excluded ${excluded.length} incomplete cell(s):${C.r} ${names}${excluded.length > 12 ? ', …' : ''}`);
  }
  const interesting = Object.entries(stateCounts).filter(([k]) => k !== 'valid');
  if (interesting.length) console.log(`resume states: ${interesting.map(([k, v]) => `${k}=${v}`).join(', ')}`);

  // ---------------------------------------------------------------- preview
  const showArg = arg('show-prompt');
  if (showArg) {
    const [family, tag] = String(showArg).split('/');
    const model = FAMILIES[family];
    const lang = ds.languages[tag];
    if (!model || !lang) { console.error(`unknown cell ${family}/${tag}`); process.exit(1); }
    const transFile = path.join(TRANS_DIR, family, `${tag}.json`);
    if (!fs.existsSync(transFile)) { console.error(`no translations at ${path.relative(ROOT, transFile)}`); process.exit(1); }
    const translations = runState.readJson(transFile);
    let producedBy = model;
    try { producedBy = runState.readJson(path.join(META_DIR, family, `${tag}.json`)).model || model; } catch { /* fall back */ }
    const slotIssues = [];
    translations.forEach((t, i) => {
      const v = verifySlots(t.source_text, t.normalized_translation);
      if (!v.ok) slotIssues.push({ row: i + 1, id: t.id, issues: v.issues });
    });
    const built = INSTRUMENT === 'v3'
      ? buildV3Judge({ tag, displayName: lang.displayName, rows: translations, findings: slotIssues, rowCount: translations.length })
      : buildJudge(tag, lang.displayName, producedBy, lang.suppliedDirective || '', translations, slotIssues);
    if (!has('full')) {
      console.log(`\n--- prompt for ${family}/${tag}: ${built.prompt.split('\n').length} lines (--full to print all) ---`);
      console.log(built.prompt.split('\n').slice(0, 22).join('\n'));
    } else {
      console.log(built.prompt);
    }
    process.exit(0);
  }

  // ---------------------------------------------------------------- dry run
  if (has('dry-run')) {
    const perFamily = {};
    for (const job of queue) {
      perFamily[job.family] = perFamily[job.family] || 0;
      perFamily[job.family] += 1;
    }
    const budgetCalls = Number.isFinite(budget.maxCalls) ? budget.maxCalls : Infinity;
    const planned = Math.min(queue.length, budgetCalls);
    console.log('');
    console.log(`${C.b}DRY RUN — no judge call, no allowance spent.${C.r}`);
    for (const family of familyOrder) {
      const c = perFamily[family] || 0;
      const ex = exByFamily[family] ? Object.entries(exByFamily[family]).map(([k, v]) => `${k}=${v}`).join(' ') : '';
      console.log(`  ${family.padEnd(20)} ready=${String(c).padStart(3)}${ex ? `   excluded: ${ex}` : ''}`);
    }
    console.log(`  valid translations:     ${candidates.length}`);
    console.log(`  excluded incomplete:    ${excluded.length}${excluded.length ? ` (${[...new Set(excluded.map(e => e.tag))].join(', ')})` : ''}`);
    console.log(`  verdicts already valid: ${stateCounts.valid || 0}`);
    console.log(`  ready to judge now:     ${queue.length}`);
    console.log(`  call budget this run:   ${Number.isFinite(budgetCalls) ? budgetCalls : 'unlimited'}`);
    console.log(`  planned calls:          ${planned}`);
    console.log(`  estimated tokens:       ~${(planned * TOKENS_PER_CALL).toLocaleString('en-US')} (measured mean ${TOKENS_PER_CALL}/call)`);
    console.log(`  estimated nominal cost: ~$${(planned * COST_PER_CALL).toFixed(2)} (allowance, not billed)`);
    console.log(`  order: first ${Math.min(3, queue.length)} would be ${queue.slice(0, 3).map(j => `${j.tag}/${j.family}`).join(', ')}`);
    process.exit(0);
  }

  // ---------------------------------------------------------------- locks
  // Per-cell claims: a judge cell is one long blocking call with no heartbeat, and pidAlive() is false
  // on win32, so liveness cannot be inferred — the TTL is the only authority.
  const claimFile = (job) => path.join(CLAIM_DIR, job.family, `${job.tag}.claim`);
  function claimCell(job) {
    const f = claimFile(job);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    for (let i = 0; i < 2; i++) {
      try {
        const fd = fs.openSync(f, 'wx');
        fs.writeSync(fd, JSON.stringify({
          host: os.hostname(), pid: process.pid, at: new Date().toISOString(),
          ttlMinutes: CLAIM_TTL_MS / 60000, judge: judgeId,
        }));
        fs.closeSync(fd);
        return true;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        let age = 0;
        try { age = Date.now() - fs.statSync(f).mtimeMs; } catch { continue; }
        if (age < CLAIM_TTL_MS) return false;
        try { fs.unlinkSync(f); } catch { /* raced */ }
      }
    }
    return false;
  }
  const releaseClaim = (job) => { try { fs.unlinkSync(claimFile(job)); } catch { /* already gone */ } };

  // Allowance lock: per-cell claims do not stop a *different* script from spending the same window.
  // The implementation lives in lib/judge.js so the pool and this script cannot disagree about it, and
  // so the holder proves liveness with a heartbeat instead of a six-hour guess.
  const lockHandle = judgeLib.acquireLock(LOCK, { judge: `${judgeId}/${judgeThinking}` });
  if (!lockHandle) {
    const body = runState.readJson(LOCK) || {};
    console.error(`${C.red}Refusing: another judge process holds ${path.relative(ROOT, LOCK)} (${body.host || '?'} pid ${body.pid || '?'}).${C.r}`);
    process.exit(1);
  }
  process.on('exit', () => lockHandle.release());

  // ---------------------------------------------------------------- manifest
  const manifest = {
    runId: RUN_SLUG,
    judge: { model: judgeId, thinking: judgeThinking },
    promptShape: PROMPT_SHAPE,
    instrument: INSTRUMENT,
    instrumentSha256: instrumentSha,
    policySha256: policySha,
    schemaVersion: SCHEMA_VERSION,
    translationPromptVersion: PROMPT_VERSION,
    temperature,
    createdAt: new Date().toISOString(),
    cells: Object.fromEntries(candidates.map(c => [`${c.family}/${c.tag}`, c.sha256])),
  };
  const previous = runState.readManifest(OUT_DIR);
  if (previous && !has('ignore-manifest')) {
    const diffs = [];
    if (previous.judge && previous.judge.model !== judgeId) diffs.push(`judge ${previous.judge.model} → ${judgeId}`);
    if (previous.judge && previous.judge.thinking !== judgeThinking) diffs.push(`thinking ${previous.judge.thinking} → ${judgeThinking}`);
    if (previous.promptShape && previous.promptShape !== PROMPT_SHAPE) diffs.push(`prompt ${previous.promptShape} → ${PROMPT_SHAPE}`);
    if (previous.instrumentSha256 && previous.instrumentSha256 !== instrumentSha) diffs.push(`instrument ${previous.instrumentSha256} → ${instrumentSha}`);
    if (previous.policySha256 && previous.policySha256 !== policySha) diffs.push(`policy ${String(previous.policySha256).slice(0, 12)} → ${String(policySha).slice(0, 12)}`);
    if (diffs.length) {
      console.error(`${C.red}Refusing to extend a verdict tree made by a different instrument:${C.r} ${diffs.join(', ')}.`);
      console.error(`${C.dim}Use a different --out, or --ignore-manifest if you intend to mix.${C.r}`);
      process.exit(1);
    }
  } else if (!previous && !has('no-manifest')) {
    // Written for `--cells` too: a hand-picked run must still leave the instrument record, or the next
    // run has nothing to refuse and a v3 verdict can land in a v2 tree.
    runState.writeManifest(OUT_DIR, manifest);
    console.log(`${C.dim}manifest: ${path.relative(ROOT, runState.manifestPath(OUT_DIR))} (${candidates.length} cells)${C.r}`);
  }

  fs.mkdirSync(path.dirname(PROGRESS), { recursive: true });
  fs.appendFileSync(PROGRESS, `# batch ${new Date().toISOString()} judge=${judgeId}/${judgeThinking} queue=${queue.length} policy=${policySha.slice(0, 12)}\n`);

  // ---------------------------------------------------------------- judge loop
  let done = 0, failed = 0, invalid = 0, active = 0, held = 0, idx = 0;
  let stopped = null;
  const consecutiveRefusals = { count: 0 };
  const MAX_CONSECUTIVE_FAILURES = Math.max(1, Number(arg('max-consecutive', '3')));

  const isRefusal = (msg) => /refus|auth|unauthor|rate.?limit|quota|allowance|402|403|429|not.?logged/i.test(msg);

  async function attemptLog(job, attempt, text) {
    try {
      const f = path.join(LOG_DIR, job.family, `${job.tag}.${attempt}.log`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.appendFileSync(f, `${new Date().toISOString()}\n${text}\n`);
    } catch { /* logging must never fail a cell */ }
  }

  function atomicWriteVerdict(vPath, verdict) {
    fs.mkdirSync(path.dirname(vPath), { recursive: true });
    // The temp name must not end in .json: an interrupted write must never be enumerable as a verdict.
    const tmp = `${vPath}.${process.pid}.part`;
    fs.writeFileSync(tmp, JSON.stringify(verdict, null, 2));
    for (let i = 0; i < 5; i++) {
      try { fs.renameSync(tmp, vPath); return; } catch (e) {
        if (i === 4) { try { fs.unlinkSync(tmp); } catch { /* ignore */ } throw e; }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * (i + 1));
      }
    }
  }

  async function worker() {
    while (true) {
      if (stopped) return;
      // Spending the last allowance on the last cell is a finished run, not a stop. The old check ran
      // once more after that cell and printed STOPPED / exited 2, which read like a failure on every
      // single-call invocation.
      if (budget.exhausted) {
        const attempted = done + failed + invalid + held;
        if (attempted < queue.length) stopped = `budget exhausted (${JSON.stringify(budget.summary())})`;
        return;
      }
      const jobIdx = idx++;
      if (jobIdx >= queue.length) return;
      const job = queue[jobIdx];
      const { family, tag } = job;
      const lang = ds.languages[tag];
      if (!lang) { console.log(`  ${tag}/${family} unknown tag, skipped`); failed++; continue; }

      const current = verdictState(job);
      if (current === 'valid' && !has('rejudge')) continue;

      if (!claimCell(job)) { held++; continue; }

      const translations = runState.readJson(job.transFile);
      const slotIssues = [];
      translations.forEach((t, i) => {
        const v = verifySlots(t.source_text, t.normalized_translation);
        if (!v.ok) slotIssues.push({ row: i + 1, id: t.id, issues: v.issues });
      });
      // v2 sees the family and the directive; v3 sees neither, and gets row-level script facts instead.
      const built = INSTRUMENT === 'v3'
        ? buildV3Judge({
          tag,
          displayName: lang.displayName,
          rows: translations,
          findings: slotIssues,
          rowCount: translations.length,
        })
        : buildJudge(tag, lang.displayName, job.model, lang.suppliedDirective || '', translations, slotIssues);
      const repeatId = arg('repeat', null);
      const vPath = path.join(OUT_DIR, family, `${tag}${repeatId ? `.r${repeatId}` : ''}.json`);

      const t0 = Date.now();
      active++;
      process.stdout.write(`\r\x1b[K${C.c}[in-flight: ${active} | done: ${done}/${queue.length}] starting ${tag}/${family}...${C.r}`);
      try {
        let answer = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 2 && !answer; attempt++) {
          // Every attempt is a provider message. Counting one spend per job is what let
          // --max-calls=60 consume 120 messages while the budget still reported 60.
          budget.spend(null);
          try {
            answer = await callJudge(built.prompt);
            budget.spendTokens(answer.usage);
            judgeLib.record({
              script: 'judge_cached_cells', status: 'ok', attempt, tag, family,
              model: answer.model, thinking: answer.thinking, durationMs: answer.durationMs, usage: answer.usage,
            });
          } catch (e) {
            lastErr = e;
            judgeLib.record({ script: 'judge_cached_cells', status: 'error', attempt, tag, family, error: String(e.message).slice(0, 200) });
            await attemptLog(job, attempt, String(e.stack || e.message));
            if (isRefusal(e.message)) { stopped = `refusal: ${e.message.slice(0, 120)}`; break; }
          }
        }
        if (!answer) throw lastErr || new Error('judge failed');
        // A response that has already been paid for is written even when another worker declared the
        // batch stopped: discarding it spends the message and keeps nothing. The loop checks `stopped`
        // after the write and exits there.

        if (INSTRUMENT === 'v3') {
          // A malformed answer is not repaired: it is retried, and if it stays malformed the cell is
          // recorded as invalid_response with the raw text, never stored as a verdict.
          let parsed = null;
          let v3Err = null;
          const V3_ATTEMPTS = Math.max(1, parseInt(arg('max-attempts', '3'), 10));
          for (let attempt = 1; attempt <= V3_ATTEMPTS && !parsed; attempt++) {
            const validated = judgeV3.parseAnswer(answer.verdict, {
              rowCount: translations.length,
              targets: translations.map(t => t.normalized_translation),
              // Absence is evidenced by the source text that did not make it; without the sources the
              // span rule can only accept evidence that survived, which is the opposite of an omission.
              sources: translations.map(t => t.source_text),
              policy: POLICY,
              tag,
            });
            if (validated.ok) { parsed = validated; break; }
            v3Err = validated.errors.slice(0, 6);
            judgeLib.record({ script: 'judge_cached_cells', status: 'invalid', attempt, tag, family, errors: v3Err });
            await attemptLog(job, attempt, `v3 invalid: ${JSON.stringify(v3Err)}\n${JSON.stringify(answer.verdict).slice(0, 4000)}`);
            if (attempt < V3_ATTEMPTS) {
              // A retry is a paid message: refuse it when the allowance is gone instead of exceeding the cap.
              if (budget.exhausted) break;
              budget.spend(null);
              const retry = await callJudge(built.prompt);
              budget.spendTokens(retry.usage);
              answer = retry;
            }
          }
          if (!parsed) {
            writeInvalid(job, { errors: v3Err, raw: answer.verdict, usage: answer.usage || null });
            throw new Error(`invalid v3 response: ${(v3Err || []).join('; ').slice(0, 160)}`);
          }

          const detByRow = new Map();
          for (const s of slotIssues) detByRow.set(s.row, (detByRow.get(s.row) || []).concat(s.issues));
          const merged = judgeV3.mergeRows(parsed.rows, detByRow, POLICY);
          const index = judgeV3.indexOf(merged, translations.length, {
            minorCredit: MINOR_CREDIT,
            criticalVetoShare: Number.isFinite(THRESHOLDS.critical_veto_share) ? THRESHOLDS.critical_veto_share : 0,
          });
          const unknownFindings = judgeV3.takeUnknownIssueTypes();
          if (unknownFindings.length) {
            throw new Error(`unknown deterministic finding type(s) ${unknownFindings.join(', ')} — refusing to grade them as major`);
          }
          const judgeCritical = merged.filter(r => r.veto_source === 'judge' || r.veto_source === 'both').length;
          const detCritical = merged.filter(r => r.veto_source === 'deterministic' || r.veto_source === 'both').length;
          // In a language_failure answer every critical row *is* a wrong-language or untranslated row
          // (the validator guarantees it), and there are no per-row codes to count. Reporting zero here
          // made the RED test blind to exactly the cells it exists for.
          // For a language_failure the ranges are the evidence: extra critical rows (truncation, format)
          // are allowed and are not wrong-language rows, so counting all criticals overstated this.
          const wrongLanguageRows = parsed.status === 'language_failure'
            ? ((parsed.languageRows && (parsed.languageRows.wrong + parsed.languageRows.untranslated)) || 0)
            : merged.filter(r => (r.codes || []).some(c => ['wrong_language', 'untranslated'].includes(c.code))).length;
          // Per affected row (see pool_v3): two findings of one code on one row are one row.
          const codeTotals = {};
          for (const row of merged) {
            const seenCodes = new Set();
            for (const c of row.codes || []) {
              const k = `${c.code}:${c.source}`;
              if (seenCodes.has(k)) continue;
              seenCodes.add(k);
              codeTotals[k] = (codeTotals[k] || 0) + 1;
            }
          }

          const verdict = {
            target_tag: tag,
            status: parsed.status,
            rows: merged,
            index,
            defect_counts: { critical: index.C, major: index.M, minor: index.m, uncertain: index.U },
            code_totals: codeTotals,
            wrong_language_rows: wrongLanguageRows,
            language_rows: parsed.status === 'language_failure' ? (parsed.languageRows || null) : null,
            judge_warnings: parsed.warnings || [],
            veto_sources: parsed.status === 'language_failure'
              ? { judge_rows: index.C, deterministic_rows: detCritical }
              : { judge_rows: judgeCritical, deterministic_rows: detCritical },
            veto_source: parsed.status === 'language_failure'
              ? (detCritical > 0 ? 'both' : 'judge')
              : index.veto_source,
            language_confidence: judgeLib.confidence(answer.verdict.language_confidence),
            deterministic_findings: slotIssues,
            script_gate: judgeV3.scriptGateCell(tag, translations),
            abstain: judgeV3.scriptGateCell(tag, translations).failed === true,
            minor_credit: MINOR_CREDIT,
            single_form_rows: runState.singleFormRows(translations),
            sampling: { temperature: null, uncontrolled: true, note: 'pi exposes no temperature flag; the provider default was used' },
            dry: Boolean(dryAnswer),
            timestamp: new Date().toISOString(),
            judge_usage: answer.usage || null,
            reviewer_model: dryAnswer ? 'dry' : judgeId,
            reviewer_thinking: dryAnswer ? 'dry' : judgeThinking,
            eval_model_slug: family,
            prompt_version: PROMPT_SHAPE,
            verdict_schema_version: SCHEMA_VERSION,
            policy_sha256: policySha,
            instrument_sha256: instrumentSha,
            translation_sha256: job.sha256 || null,
            // Which repetition of the same question this is. The steering program needs two A0 judgements
            // of one translation to measure judge noise, and without this field they are one identity.
            replicate: job.replicate || null,
            translation_provenance: job.meta ? {
              model: job.meta.model || null,
              promptVersion: job.meta.promptVersion || null,
              temperature: job.meta.options ? job.meta.options.temperature : null,
              runId: job.meta.runId || null,
            } : null,
          };

          atomicWriteVerdict(vPath, verdict);
          archiveInvalid(job);
          consecutiveRefusals.count = 0;
          consecutiveRefusals.count = 0;
          done++;
          active--;
          const secsV3 = ((Date.now() - t0) / 1000).toFixed(0);
          fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${tag}/${family} index=${index.score} veto=${index.veto ? 1 : 0} C${index.C}/M${index.M}/m${index.m}/U${index.U} L${index.language_confidence ?? verdict.language_confidence ?? '-'} ${secsV3}s\n`);
          console.log(`\r\x1b[K  [${done + failed}/${queue.length}] ${tag.padEnd(8)} ${family.padEnd(20)} ${C.g}${String(index.score).padEnd(5)}${C.r} veto=${index.veto ? 'YES' : 'no '} C${index.C} M${index.M} m${index.m} U${index.U} ${secsV3}s`);
          continue;
        }

        const verdict = answer.verdict;
        const deterministic = slotIssues.map(s => ({
          row: s.row,
          severity: judgeLib.severityForSlotIssue(s.issues[0]?.type, POLICY),
          kind: 'placeholder_or_markup',
          note: s.issues.map(i => i.type).join('; '),
        }));
        judgeLib.applyDefectPolicy(verdict, [...(verdict.defects || []), ...deterministic], POLICY, corpus.length);

        verdict.timestamp = new Date().toISOString();
        verdict.language_confidence = judgeLib.confidence(verdict.language_confidence);
        verdict.evaluation_confidence = judgeLib.confidence(verdict.evaluation_confidence);
        verdict.judge_usage = answer.usage || null;
        verdict.reviewer_model = judgeId;
        verdict.reviewer_thinking = judgeThinking;
        verdict.eval_model_slug = family;
        verdict.target_tag = tag;
        verdict.prompt_version = PROMPT_SHAPE;
        verdict.verdict_schema_version = SCHEMA_VERSION;
        verdict.policy_sha256 = policySha;
        verdict.single_form_rows = built.singleFormRows;
        verdict.translation_sha256 = job.sha256 || null;
        verdict.translation_provenance = job.meta ? {
          model: job.meta.model || null,
          promptVersion: job.meta.promptVersion || null,
          temperature: job.meta.options ? job.meta.options.temperature : null,
          runId: job.meta.runId || null,
          promptBuilderSha256: job.meta.promptBuilderSha256 || null,
        } : null;

        atomicWriteVerdict(vPath, verdict);
        archiveInvalid(job);
        done++;
        active--;
        const secs = ((Date.now() - t0) / 1000).toFixed(0);
        fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${tag}/${family} ${verdict.overall_score} ${verdict.tier} slots=${slotIssues.length} L${verdict.language_confidence ?? '-'}/E${verdict.evaluation_confidence ?? '-'} ${secs}s\n`);
        console.log(`\r\x1b[K  [${done + failed}/${queue.length}] ${tag.padEnd(8)} ${family.padEnd(20)} ${C.g}${String(verdict.overall_score).padEnd(5)} ${verdict.tier}${C.r} slots=${slotIssues.length} crit=${verdict.defect_counts.critical} L${verdict.language_confidence ?? '-'}/E${verdict.evaluation_confidence ?? '-'} ${secs}s`);
      } catch (err) {
        // A malformed answer is its own outcome: not a failure of the cell, not a verdict, and the plan
        // requires it listed separately from failed and blocked. A non-JSON answer is rejected inside
        // `ask()` before the v3 loop can see it, so it is preserved here with its raw output instead of
        // disappearing as a generic failure.
        let v3Invalid = /^invalid v3 response/.test(String(err.message));
        if (!v3Invalid && INSTRUMENT === 'v3' && err.kind === 'content') {
          try {
            writeInvalid(job, { errors: [String(err.message).slice(0, 300)], raw: String(err.stdout || '').slice(0, 8000) });
          } catch { /* the record is best effort; the outcome is not */ }
          err.message = `invalid v3 response: ${String(err.message).slice(0, 160)}`;
          v3Invalid = true;
        }
        if (v3Invalid) invalid++; else failed++;
        active--;
        // The old line reset the counter whenever the run was not already stopped, so it never reached
        // the threshold. Count failures here; reset it on a success below.
        consecutiveRefusals.count += 1;
        fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${tag}/${family} FAILED ${String(err.message).slice(0, 160)}\n`);
        console.log(`\r\x1b[K  [${done + failed}/${queue.length}] ${tag.padEnd(8)} ${family.padEnd(20)} ${C.red}FAILED ${String(err.message).slice(0, 80)}${C.r}`);
        if (!stopped && consecutiveRefusals.count >= MAX_CONSECUTIVE_FAILURES) {
          stopped = `${consecutiveRefusals.count} consecutive failures, last: ${String(err.message).slice(0, 100)}`;
        }
      } finally {
        releaseClaim(job);
      }
      if (stopped) return;
    }
  }

  await Promise.all(Array.from({ length: Math.min(MAX_JUDGES, queue.length || 1) }, () => worker()));

  const summary = { done, failed, invalid, invalid_skipped: invalidSkipped, held, stopped, spent: budget.summary(), queue: queue.length, excluded: excluded.length };
  console.log(`\n${C.b}done ${done}, failed ${failed}, invalid ${invalid}, invalid_skipped ${invalidSkipped}, held ${held}, excluded ${excluded.length}, spent ${JSON.stringify(budget.summary())}${C.r}`);
  if (stopped) {
    console.log(`${C.y}STOPPED reason=${stopped} at cell ${done + failed}/${queue.length}${C.r}`);
    process.exitCode = 2;
  } else if (failed > 0 || invalid > 0) {
    // A cell that produced no verdict is not a clean run, whatever the count is called.
    process.exitCode = 1;
  } else if (held > 0) {
    // A cell another process held was never judged: exit 0 would claim a complete run that did not happen.
    process.exitCode = 1;
  } else if (invalidSkipped > 0 && done === 0) {
    // Every queued cell was skipped because it had already exhausted its invalid budget: nothing was
    // attempted and nothing was learned. That is not success.
    process.exitCode = 3;
  }
  fs.appendFileSync(PROGRESS, `# end ${new Date().toISOString()} ${JSON.stringify(summary)}\n`);
})().catch(e => { console.error('fatal:', e.message); process.exit(1); });
