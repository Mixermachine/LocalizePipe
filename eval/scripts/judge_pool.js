#!/usr/bin/env node
/**
 * judge_pool.js — a supervisor, a pool of workers on one stack, and a control surface.
 *
 * The judging run must be steerable while it runs: widened when the allowance has headroom, narrowed
 * without throwing away the call in flight, and stopped without losing what was spent.
 *
 *   +               one more judge, now
 *   -               retire one judge; it finishes the cell it holds, then exits
 *   0               retire all; workers leave as their current call returns
 *   q / Ctrl-C      same as 0, then quit as soon as nothing is in flight
 *
 * Fresh context per task is structural: a worker builds one prompt, spends one call, writes one
 * verdict, drops the state. Each call is its own `pi -p` child.
 *
 * Two counters decide everything about a cell, because one counter cannot serve both purposes:
 *   dispatches — every provider message sent for this cell, including calls that failed. Bounds spend.
 *   judged     — attempts that produced an answer worth reading (a verdict, or unusable output to
 *                retry). Bounds retrying.
 * A cell is blocked when both are exhausted; a re-translation (new sha256) unblocks it because it is
 * then a different input.
 *
 * Errors are classified, not blanket-retried. A refusal, a rate limit or a dead window is not the
 * cell's fault, so it must not consume the cell's judgement attempts, and a wall of them must stop the
 * pool instead of halving it forever.
 *
 * Dry run (`--simulate`) spends nothing, contacts no provider, writes no ledger line, and puts its
 * verdicts in a separate tree.
 *
 * Usage
 *   node judge_pool.js --run=regen-2026-12-01 --simulate --tasks=16 --workers=2 --seconds=60
 *   node judge_pool.js --run=regen-2026-12-01 --console --workers=2
 *   node judge_pool.js --run=regen-2026-12-01 --set-workers=6
 *   node judge_pool.js --run=regen-2026-12-01 --stop
 *
 * Files
 *   eval/runs/<run>/judge_pool.state.json      what the pool believes (throttled writes)
 *   eval/runs/<run>/judge_pool.control.json    {requested} — operator intent only
 *   eval/runs/<run>/judge_pool_exit.json       exit code, reason, counters
 *   eval/runs/<run>/blocked.json               cells blocked in this run, with evidence
 *   eval/reports/judge_attempts.json           lifetime dispatches/judged per family/tag@sha12
 *   eval/reports/judge.lock                    the one allowance holder
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { fork } = require('child_process');

const runState = require('./lib/run_state');
const judgeLib = require('./lib/judge');
const { buildJudge } = require('./lib/judge_prompt');
const { buildV3Judge } = require('./lib/judge_prompt_v3');
const judgeV3 = require('./lib/judge_v3');
const poolV3 = require('./lib/pool_v3');
const crypto = require('crypto');

const ROOT = runState.ROOT;
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const has = (n) => argv.includes(`--${n}`);

const RUN_ID = arg('run', 'regen-2026-12-01');
const SIM = has('simulate');
// v2 remains the default so an existing run is never silently re-interpreted by a newer instrument.
const INSTRUMENT = arg('instrument', 'v2');
if (!['v2', 'v3'].includes(INSTRUMENT)) {
  console.error(`unknown --instrument=${INSTRUMENT}; expected v2 or v3`);
  process.exit(2);
}
// The run's translations and verdicts are shared; its *control* artifacts are not. A rehearsal that
// wrote `judge_pool_exit.json` over a live run made the exit code of a real run unreadable.
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN_ID);
const IO_ROOT = SIM ? path.join(ROOT, 'eval', 'runs', `${RUN_ID}-sim`) : RUN_ROOT;
const STATE_FILE = path.join(IO_ROOT, 'judge_pool.state.json');
const CONTROL_FILE = path.join(IO_ROOT, 'judge_pool.control.json');
const EXIT_FILE = path.join(IO_ROOT, 'judge_pool_exit.json');
const BLOCKED_FILE = path.join(IO_ROOT, 'blocked.json');
const OUT_DIR = arg('out')
  ? path.resolve(ROOT, arg('out'))
  : (SIM
      ? path.join(RUN_ROOT, INSTRUMENT === 'v3' ? 'sim_verdicts_v3' : 'sim_verdicts')
      : path.join(RUN_ROOT, INSTRUMENT === 'v3' ? 'verdicts_v3' : 'verdicts'));
const TRANS_DIR = arg('trans') ? path.resolve(ROOT, arg('trans')) : path.join(RUN_ROOT, 'translations');
const META_DIR = path.join(RUN_ROOT, 'meta');
const POOL_LOG = path.join(ROOT, 'eval', 'reports', `judge_pool_${RUN_ID}${SIM ? '_sim' : ''}.log`);
const ATTEMPTS_FILE = arg('attempts')
  ? path.resolve(ROOT, arg('attempts'))
  : path.join(ROOT, 'eval', 'reports', SIM ? 'judge_attempts_sim.json' : 'judge_attempts.json');
const LOCK_FILE = path.join(ROOT, 'eval', 'reports', 'judge.lock');
const NO_ANSI = has('no-ansi') || Boolean(process.env.NO_COLOR);

let lockHandle = null;
// Declared with the lock, not beside the supervisor: the exit hook registered next to the lock clears
// these, and a `const` declared later would be in its temporal dead zone, throw, and leak the lock.
const timers = { control: null, tick: null, console: null };
let CONSOLE_MODE = has('console') || has('interactive');
const RING = [];
const RING_MAX = 12;
const C = NO_ANSI
  ? new Proxy({}, { get: () => '' })
  : { r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', red: '\x1b[31m', b: '\x1b[1m', d: '\x1b[2m' };

const MAX_JUDGED = Math.max(1, Number(arg('max-attempts', '3')));
const MAX_DISPATCHES = Math.max(MAX_JUDGED, Number(arg('max-dispatches', '8')));
if (MAX_DISPATCHES !== Number(arg('max-dispatches', '8'))) {
  log(`${C.y}--max-dispatches raised to ${MAX_DISPATCHES}: a cell cannot be blocked before it has been judged${C.r}`);
}
const MAX_CALLS = Number(arg('max-calls', '0')) || Infinity;
const MAX_TOKENS = Number(arg('max-tokens', '0')) || Infinity;
const FAIL_RATE = Number(arg('fail-rate', '0.12'));
const FAIL_CLASS = arg('fail-class', '');
const TASK_MS_MIN = Number(arg('task-ms-min', '300'));
const TASK_MS_MAX = Number(arg('task-ms-max', '1500'));
const RESTART_BUDGET = Number(arg('restart-budget', '20'));
const READY_TIMEOUT = Number(arg('ready-timeout', '5000'));
const FORK_CAP = Number(arg('fork-cap', '20'));
const JUDGE_MODEL = arg('judge', judgeLib.DEFAULTS.model);
const JUDGE_THINKING = arg('thinking', judgeLib.DEFAULTS.thinking);

// ---- v3 instrument constants (unused in v2, so a v2 run is byte-for-byte unaffected)
const V3_POLICY_PATH = path.join(ROOT, 'eval', 'judge_policy_v3.json');
const V3_THRESHOLDS_PATH = path.join(ROOT, 'eval', 'judge_v3_thresholds.json');
const V3_POLICY = INSTRUMENT === 'v3' ? (runState.readJson(V3_POLICY_PATH) || {}) : null;
const V3_THRESHOLDS_RAW = INSTRUMENT === 'v3' ? (runState.readJson(V3_THRESHOLDS_PATH) || {}) : {};
const V3_THRESHOLDS = {
  minorCredit: Number.isFinite(V3_THRESHOLDS_RAW.minor_credit) ? V3_THRESHOLDS_RAW.minor_credit : 0.5,
  criticalVetoShare: Number.isFinite(V3_THRESHOLDS_RAW.critical_veto_share) ? V3_THRESHOLDS_RAW.critical_veto_share : 0,
};
const V3_POLICY_SHA = INSTRUMENT === 'v3' ? runState.sha256File(V3_POLICY_PATH) : null;
// The same identity the CLI computes: prompt + parser + verifier + thresholds + credit. A pool that
// hashed less would resume a tree the CLI would refuse, which is how two instruments end up in one tree.
const UPGRADED_INSTRUMENTS = new Set();
const V3_INSTRUMENT_SHA = INSTRUMENT === 'v3'
  ? crypto.createHash('sha256').update([
      'v3', poolV3.PROMPT_VERSION, JUDGE_MODEL, JUDGE_THINKING, V3_POLICY_SHA,
      runState.sha256File(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_prompt_v3.js')),
      runState.sha256File(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_v3.js')),
      runState.sha256File(path.join(ROOT, 'eval', 'scripts', 'lib', 'token_slots.js')),
      runState.sha256File(V3_THRESHOLDS_PATH),
      `minor_credit=${V3_THRESHOLDS.minorCredit}`,
    ].join('|')).digest('hex').slice(0, 16)
  : null;
const KEY_DEBOUNCE = 250;

function stamp() { return new Date().toISOString().slice(11, 19); }
function plain(text) { return String(text).replace(/\x1b\[[0-9;]*m/g, ''); }
function log(line) {
  const text = `[${stamp()}] ${line}`;
  RING.push(plain(text));
  while (RING.length > RING_MAX) RING.shift();
  if (!CONSOLE_MODE) console.log(text);
  try { fs.mkdirSync(path.dirname(POOL_LOG), { recursive: true }); fs.appendFileSync(POOL_LOG, `${plain(text)}\n`); } catch { /* logging never fatal */ }
}

// ---------------------------------------------------------------- simulation
function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** A plausible verdict for a simulated task; a fresh object per task, like the real path. */
function simulateVerdict(job, corpus) {
  const r = rng(hashSeed(`${job.family}/${job.tag}`));
  const score = (lo, hi) => Math.round((lo + r() * (hi - lo)) * 10) / 10;
  const scores = {
    lexical_ui_naturalness: score(6, 10),
    grammar_morphology: score(6, 10),
    script_fidelity: score(8, 10),
    placeholder_markup_integrity: score(7, 10),
  };
  const pure = Math.round((0.55 * scores.lexical_ui_naturalness + 0.45 * scores.grammar_morphology) * 100) / 100;
  const overall = Math.round((0.35 * scores.placeholder_markup_integrity + 0.25 * scores.lexical_ui_naturalness
    + 0.25 * scores.grammar_morphology + 0.15 * scores.script_fidelity) * 100) / 100;
  const row = 1 + Math.floor(r() * corpus.length);
  const defects = r() < 0.25
    ? [{ row, severity: r() < 0.15 ? 'critical' : 'major', kind: 'simulated defect', note: 'simulated' }]
    : [];
  return {
    target_tag: job.tag,
    scores,
    pure_linguistic_score: pure,
    overall_score: overall,
    tier: overall >= 9 ? 'EXCELLENT' : overall >= 7.5 ? 'GOOD' : overall >= 6 ? 'ACCEPTABLE' : 'NOT_RECOMMENDED',
    language_confidence: 1 + Math.floor(r() * 10),
    evaluation_confidence: 1 + Math.floor(r() * 10),
    defects,
    summary_notes: 'simulated verdict (no model was asked)',
  };
}

function atomicWrite(target, data) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.part`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  for (let i = 0; i < 5; i++) {
    try { fs.renameSync(tmp, target); return; } catch { if (i === 4) throw new Error(`rename failed: ${target}`); }
  }
}

// ---------------------------------------------------------------- attempt store
/**
 * Lifetime accounting per input, not per cell: the key carries the translation's sha, so a re-translated
 * cell starts from zero instead of inheriting a poison count from a translation that no longer exists.
 */
const attemptStore = (() => {
  const empty = { version: 1, cells: {} };
  const read = runState.readJson(ATTEMPTS_FILE);
  return read && typeof read.cells === 'object' ? read : empty;
})();
const attemptKey = (job) => `${job.family}/${job.tag}@${String(job.sha256 || 'nosha').slice(0, 12)}`;
function attemptEntry(job) {
  const key = attemptKey(job);
  if (!attemptStore.cells[key]) {
    attemptStore.cells[key] = {
      family: job.family, tag: job.tag, sha256: job.sha256 || null, model: job.model || null,
      dispatches: 0, judged: 0, classes: {}, firstAt: new Date().toISOString(), lastAt: null,
    };
  }
  return attemptStore.cells[key];
}
function saveAttempts() {
  try { atomicWrite(ATTEMPTS_FILE, attemptStore); } catch (e) { log(`${C.y}attempts not saved: ${e.message}${C.r}`); }
}
function blockedEntry(job) {
  const e = attemptStore.cells[attemptKey(job)];
  return e && e.blocked ? e : null;
}
function blockCell(job, reason, kind, error) {
  const e = attemptEntry(job);
  e.blocked = {
    at: new Date().toISOString(), reason, class: kind || null, error: String(error || '').slice(0, 300),
    judge: `${JUDGE_MODEL}/${JUDGE_THINKING}`,
  };
  saveAttempts();
  writeBlockedFile();
}

/** The human-readable blocked list for this run: the checker reads the canonical store, people read this. */
function writeBlockedFile() {
  const families = {};
  for (const [key, e] of Object.entries(attemptStore.cells)) {
    if (!e.blocked) continue;
    if (!families[e.family]) families[e.family] = [];
    families[e.family].push({
      key, tag: e.tag, sha256: e.sha256, model: e.model,
      dispatches: e.dispatches, judged: e.judged, classes: e.classes,
      blockedAt: e.blocked.at, class: e.blocked.class, reason: e.blocked.reason, error: e.blocked.error,
    });
  }
  try {
    atomicWrite(BLOCKED_FILE, {
      run: RUN_ID, generatedAt: new Date().toISOString(),
      count: Object.values(families).reduce((n, a) => n + a.length, 0),
      families,
    });
  } catch { /* advisory */ }
}

// ---------------------------------------------------------------- worker
if (has('worker')) {
  const policy = judgeLib.loadPolicy(null, { strict: !SIM });
  const corpus = runState.loadCorpus();
  const judgeId = JUDGE_MODEL;
  const thinking = JUDGE_THINKING;
  const workerId = arg('worker-id', '0');
  let handled = 0;
  const limit = Number(arg('max-calls-per-worker', '0')) || Infinity;

  let busy = false;
  let calls = 0;
  let ledgerFailures = 0;
  let drainWanted = false;
  const leave = () => { process.send({ type: 'exit', reason: 'drained', handled }); process.exit(0); };

  // The supervisor can die; a worker without an IPC channel has nobody to report to and must not
  // keep spending allowance on its behalf.
  process.on('disconnect', () => process.exit(0));

  // Spend that cannot be written down is spend nobody can defend, so a failed write is reported and the
  // supervisor stops the pool rather than continuing with a silent hole in the record.
  const ledger = (entry) => {
    if (SIM) return;
    try { judgeLib.record({ run: RUN_ID, worker: workerId, ...entry }); }
    catch (e) {
      ledgerFailures += 1;
      try { process.send({ type: 'ledger-error', error: String(e.message).slice(0, 200), failures: ledgerFailures }); } catch { /* dying */ }
    }
  };

  process.on('message', async (msg) => {
    if (msg.type === 'drain') {
      // Never abandon work in flight: a drain request during a task is honoured after it finishes. The
      // count, not the boolean, is the authority: a second call must not be able to hide behind the
      // first one's `finally`.
      if (busy || calls > 0) { drainWanted = true; return; }
      leave();
    }
    if (msg.type !== 'task') return;
    busy = true;
    const { job, attempt } = msg;
    const started = Date.now();
    let lastUsage = null;
    try {
      if (handled >= limit) {
        // Not the cell's fault and not an attempt: the supervisor puts the job back untouched.
        process.send({ type: 'exhausted', key: job.key });
        process.send({ type: 'exit', reason: 'limit', handled });
        setTimeout(() => process.exit(0), 20);
        return;
      }
      if (SIM) {
        await new Promise(r => setTimeout(r, TASK_MS_MIN + Math.random() * Math.max(1, TASK_MS_MAX - TASK_MS_MIN)));
        const simFail = has('fail-all') || (attempt === 1 && rng(hashSeed(job.key))() < FAIL_RATE) || Boolean(FAIL_CLASS);
        if (simFail) {
          const kind = FAIL_CLASS || (has('fail-all') ? 'content' : 'content');
          const e = new Error(kind === 'content' ? (has('fail-all') ? 'simulated hard failure (every attempt)' : 'simulated judge failure') : `simulated ${kind} (no provider contacted)`);
          e.kind = kind;
          throw e;
        }
        const verdict = simulateVerdict(job, corpus);
        judgeLib.applyDefectPolicy(verdict, verdict.defects, policy, corpus.length);
        verdict.language_confidence = judgeLib.confidence(verdict.language_confidence);
        verdict.evaluation_confidence = judgeLib.confidence(verdict.evaluation_confidence);
        verdict.reviewer_model = `simulated/${judgeId}`;
        verdict.reviewer_thinking = thinking;
        verdict.eval_model_slug = job.family;
        verdict.prompt_version = arg('prompt-shape', 'v2-rows-and-context');
        verdict.verdict_schema_version = 2;
        verdict.policy_sha256 = runState.sha256File(policy.policy_file);
        verdict.translation_sha256 = job.sha256 || null;
        if (INSTRUMENT === 'v3') {
          // The rehearsal must produce the shape the real run produces, or the page and the reconciler
          // are rehearsing a different instrument. It is marked simulated so the reports can refuse it.
          const rows = Array.from({ length: corpus.length }, (_, i) => ({ row: i + 1, singleForm: false }));
          atomicWrite(path.join(OUT_DIR, job.family, `${job.tag}.json`), poolV3.simulateV3Verdict({
            tag: job.tag, family: job.family, job: { rows, sha256: job.sha256 },
            thresholds: V3_THRESHOLDS, instrumentSha: V3_INSTRUMENT_SHA, policySha: V3_POLICY_SHA,
          }));
        } else {
          verdict.judge_usage = { input: 100, output: 50, totalTokens: 150, simulated: true };
          verdict.single_form_rows = [];
          verdict.translation_provenance = { model: job.model || null, simulated: true };
          verdict.timestamp = new Date().toISOString();
          atomicWrite(path.join(OUT_DIR, job.family, `${job.tag}.json`), verdict);
          // The cell was answered after an invalid attempt. The record stays as evidence of what the first
          // message contained, but it must not sit in the live path looking like an unresolved failure.
          archiveInvalidRecord(job.family, job.tag);
        }
      } else {
        const translations = runState.readJson(job.transFile);
        if (!Array.isArray(translations) || translations.length === 0) {
          // Broken input, not a broken answer: retrying the same file at temperature 0 cannot fix it and
          // must not consume the cell's judgement attempts.
          const e = new Error(`translation file is unreadable or empty: ${path.relative(ROOT, job.transFile)}`);
          e.kind = 'input';
          throw e;
        }
        const slotIssues = [];
        translations.forEach((t, i) => {
          const v = require('./lib/token_slots').verifySlots(t.source_text, t.normalized_translation);
          if (!v.ok) slotIssues.push({ row: i + 1, id: t.id, issues: v.issues });
        });
        const lang = runState.loadDataset().languages[job.tag] || {};
        if (INSTRUMENT === 'v3') {
          // v2 helpers below (applyDefectPolicy, singleFormRows) are not called: they would graft a v2
          // defect shape onto a v3 verdict, which is silent corruption rather than a failure.
          // buildV3Judge takes one options object; the earlier call passed positional arguments, which
          // would have thrown on the first real cell rather than during the simulated rehearsal.
          const v3built = buildV3Judge({
            tag: job.tag,
            displayName: lang.displayName,
            rows: translations,
            findings: slotIssues,
            rowCount: translations.length,
          });
          const promptSha = poolV3.promptSha256(v3built.prompt);
          if (!promptSha) throw new Error('v3 prompt is empty; refusing to send an empty payload');
          ledger({ status: 'started', attempt, tag: job.tag, family: job.family, sha: job.sha256 || null, judge: `${judgeId}/${thinking}`, prompt_sha256: promptSha });
          const V3_ATTEMPTS = Math.max(1, parseInt(arg('max-attempts', '3'), 10));
          let answer = null, parsed = null, v3Err = null, messagesSent = 0;
          for (let a = 1; a <= V3_ATTEMPTS && !parsed; a++) {
            calls += 1;
            // A retry is a provider message. Counting only dispatches let `--max-calls` under-report the
            // real spend by up to three times on every cell whose answer had to be re-asked.
            messagesSent += 1;
            answer = await judgeLib.ask(v3built.prompt, { model: judgeId, thinking });
            calls -= 1;
            lastUsage = answer.usage || null;
            const validated = judgeV3.parseAnswer(answer.verdict, {
              rowCount: translations.length,
              targets: translations.map(t => t.normalized_translation),
              sources: translations.map(t => t.source_text),
              policy: V3_POLICY,
              tag: job.tag,
            });
            if (validated.ok) { parsed = validated; break; }
            v3Err = validated.errors.slice(0, 6);
            ledger({ status: 'invalid', attempt: a, tag: job.tag, family: job.family, sha: job.sha256 || null, thinking, errors: v3Err, prompt_sha256: promptSha });
            // Durable, not in-memory: a pool that dies leaves the reason behind, and a resumed run can see
            // which cells exhausted their attempts instead of silently retrying them forever.
            atomicWrite(path.join(OUT_DIR, '_invalid', job.family, `${job.tag}.json`), {
              family: job.family, tag: job.tag, attempts: a, maxAttempts: V3_ATTEMPTS,
              errors: v3Err, raw: answer ? answer.verdict : null, usage: (answer && answer.usage) || null,
              prompt_sha256: promptSha, instrument_sha256: V3_INSTRUMENT_SHA,
              translation_sha256: job.sha256 || null, at: new Date().toISOString(),
            });
          }
          if (!parsed) {
            const e = new Error(`invalid v3 response: ${(v3Err || []).join('; ').slice(0, 160)}`);
            e.kind = 'invalid';
            throw e;
          }
          const detByRow = new Map();
          for (const issue of slotIssues) detByRow.set(issue.row, (detByRow.get(issue.row) || []).concat(issue.issues));
          const merged = judgeV3.mergeRows(parsed.rows, detByRow, V3_POLICY);
          const index = judgeV3.indexOf(merged, translations.length, V3_THRESHOLDS);
          const verdict = poolV3.buildV3Verdict({
            tag: job.tag, family: job.family,
            // The rows must carry their text: `scriptGateCell` reads the target to decide whether a script
            // is present, and it was being handed row numbers only, so every script-tagged cell abstained
            // after being paid for.
            job: {
              rows: translations.map((t, i) => ({
                row: i + 1,
                source_text: t.source_text,
                normalized_translation: t.normalized_translation,
                context: t.context,
              })),
              sha256: job.sha256,
              provenance: readTranslationProvenance(job.family, job.tag),
            },
            parsed, merged, index, slotIssues, thresholds: V3_THRESHOLDS,
            judgeId, judgeThinking: thinking, usage: answer.usage || null,
            languageConfidence: judgeLib.confidence(answer.verdict && answer.verdict.language_confidence),
            promptSha, instrumentSha: V3_INSTRUMENT_SHA, policySha: V3_POLICY_SHA,
          });
          atomicWrite(path.join(OUT_DIR, job.family, `${job.tag}.json`), verdict);
          ledger({ status: 'ok', attempt, tag: job.tag, family: job.family, model: answer.model, sha: job.sha256 || null, thinking, durationMs: answer.durationMs, usage: answer.usage, prompt_sha256: promptSha, index });
          handled++;
          process.send({ type: 'done', key: job.key, ms: Date.now() - started, usage: answer.usage || null, family: job.family, tag: job.tag, index, veto: index.veto_source || null, C: index.C, M: index.M, m: index.m, U: index.U, instrument: V3_INSTRUMENT_SHA, messages: messagesSent });
          if (drainWanted) leave();
          process.send({ type: 'ready' });
          return;
        }
        const built = buildJudge(job.tag, lang.displayName, job.model, lang.suppliedDirective || '', translations, slotIssues);
        // Written here, not before the local file read: a `started` row claims a call was made, and an
        // unreadable translation never reaches the provider.
        ledger({ status: 'started', attempt, tag: job.tag, family: job.family, sha: job.sha256 || null, judge: `${judgeId}/${thinking}` });
        calls += 1;
        const answer = await judgeLib.ask(built.prompt, { model: judgeId, thinking });
        lastUsage = answer.usage || null;
        calls -= 1;
        const verdict = answer.verdict;
        judgeLib.applyDefectPolicy(verdict, [
          ...(verdict.defects || []),
          ...slotIssues.map(s => ({ row: s.row, severity: judgeLib.severityForSlotIssue(s.issues[0]?.type, policy), kind: 'placeholder_or_markup', note: s.issues.map(i => i.type).join('; ') })),
        ], policy, corpus.length);
        verdict.timestamp = new Date().toISOString();
        verdict.language_confidence = judgeLib.confidence(verdict.language_confidence);
        verdict.evaluation_confidence = judgeLib.confidence(verdict.evaluation_confidence);
        verdict.judge_usage = answer.usage || null;
        verdict.reviewer_model = judgeId;
        verdict.reviewer_thinking = thinking;
        verdict.prompt_version = 'v2-rows-and-context';
        verdict.verdict_schema_version = 2;
        verdict.policy_sha256 = runState.sha256File(policy.policy_file);
        verdict.translation_sha256 = job.sha256 || null;
        verdict.single_form_rows = built.singleFormRows;
        verdict.translation_provenance = { model: job.model || null };
        atomicWrite(path.join(OUT_DIR, job.family, `${job.tag}.json`), verdict);
        ledger({ status: 'ok', attempt, tag: job.tag, family: job.family, model: answer.model, sha: job.sha256 || null, thinking, durationMs: answer.durationMs, usage: answer.usage });
      }
      handled++;
      process.send({ type: 'done', key: job.key, ms: Date.now() - started, usage: lastUsage || (SIM ? { totalTokens: 150, input: 100, output: 50, simulated: true } : null), family: job.family, tag: job.tag });
    } catch (e) {
      // `calls` counted the paid messages this dispatch already sent (a v3 re-ask is another paid call). Resetting it
      // without reporting it made the ledger undercount: on 2026-12-10 a pass could send 74 messages and record 16.
      const sentMessages = calls;
      calls = 0;
      const kind = e.kind || judgeLib.classifyError(e.message);
      const ms = Date.now() - started;
      // A failed call is recorded before it is reported: a cost that left no line is a cost the ledger
      // cannot defend, and the pool used to record only successes.
      ledger({ status: 'error', kind, attempt, tag: job.tag, family: job.family, sha: job.sha256 || null, thinking, durationMs: ms, error: String(e.message).slice(0, 200) });
      process.send({ type: 'failed', key: job.key, error: String(e.message).slice(0, 200), kind, ms, messages: sentMessages });
    } finally {
      busy = false;
    }
    if (drainWanted) leave();
    process.send({ type: 'ready' });
  });
  process.send({ type: 'ready' });
  return;
}

// What produced this translation, carried into the verdict. Without it a 35b cell judged on the GPU host
// is indistinguishable from one produced on the local CPU profile, and the two cannot be reported apart.
/**
 * Move a now-superseded `_invalid` record to `_invalid/_archived`, keeping the file and its timestamp.
 * Deleting it would erase the only account of what the first message contained.
 */
function archiveInvalidRecord(family, tag) {
  const live = path.join(OUT_DIR, '_invalid', family, `${tag}.json`);
  if (!fs.existsSync(live)) return;
  const dir = path.join(OUT_DIR, '_invalid', '_archived', family);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  try { fs.renameSync(live, path.join(dir, `${tag}.${stamp}.json`)); } catch { /* leave it; not worth failing a paid cell */ }
}

/**
 * Which instruments count as already judged in this tree: the current one, plus any declared upgrade.
 * Read from the side file every time so two concurrent pools agree without sharing memory.
 */
/** Policies that belong to any instrument this tree accepts, base and upgrades alike. */
function acceptedPolicySet() {
  const set = new Set([V3_POLICY_SHA].filter(Boolean));
  const upgrades = runState.readJson(path.join(OUT_DIR, '_manifest_upgrades.json'));
  if (upgrades) {
    if (upgrades.base && upgrades.base.policySha) set.add(upgrades.base.policySha);
    for (const u of upgrades.upgrades || []) if (u.policySha) set.add(u.policySha);
  }
  return set;
}

function acceptedInstrumentSet() {
  const set = new Set([V3_INSTRUMENT_SHA, ...UPGRADED_INSTRUMENTS]);
  const upgrades = runState.readJson(path.join(OUT_DIR, '_manifest_upgrades.json'));
  if (upgrades) {
    if (upgrades.base && upgrades.base.instrumentSha) set.add(upgrades.base.instrumentSha);
    for (const u of upgrades.upgrades || []) if (u.instrumentSha) set.add(u.instrumentSha);
  }
  return set;
}

function readTranslationProvenance(family, tag) {
  const m = runState.readJson(path.join(META_DIR, family, `${tag}.json`));
  if (!m) return null;
  return {
    model: m.model || null,
    promptVersion: m.promptVersion || null,
    promptBuilderSha256: m.promptBuilderSha256 || null,
    delivery: m.delivery || null,
    host: m.host || null,
    concurrency: m.concurrency || null,
    language: m.language || null,
    modelDigest: m.modelDigest || null,
  };
}

// ---------------------------------------------------------------- stack
function buildStack() {
  const corpus = runState.loadCorpus();
  const ds = runState.loadDataset();
  const families = Object.keys(ds.languages[Object.keys(ds.languages)[0]]?.cells || {});
  const stack = [];
  const skipped = { blocked: 0, staleArchived: 0, invalid: 0, judged: 0 };
  // The queue used to come from the routing dataset alone, so a tag that had translations but no dataset entry could
  // never be judged: the pool drained to zero while complete cells sat unjudged (sd-Khoj, sd-Sind, and every one of
  // the 40 script tags added for multi-script coverage). The dataset is a convenience; the staged translations are the
  // source of truth for what needs judging. So the queue is the union of both.
  const queued = new Set();
  let pairs = [];

  // A run that has STAGED translations is judged only on those. The union below used to be taken unconditionally, so
  // every targeted arm run also queued the entire routing dataset (934 cells): `--max-calls` was spent on unrelated
  // tags before the run's own cells were reached, which is why top-up passes reported "N more judgements needed" after
  // spending their whole budget, and why verdicts for cells this arm never staged could appear in its directory.
  const stagedPairs = [];
  for (const family of families) {
    const famDir = path.join(TRANS_DIR, family);
    if (!fs.existsSync(famDir)) continue;
    for (const f of fs.readdirSync(famDir)) {
      if (!f.endsWith('.json')) continue;
      stagedPairs.push([family, f.replace(/\.json$/, '')]);
    }
  }

  if (stagedPairs.length) {
    for (const [family, tag] of stagedPairs) {
      if (queued.has(`${family}/${tag}`)) continue;
      queued.add(`${family}/${tag}`);
      pairs.push([family, tag]);
    }
  } else {
    // No staged tree: this is a dataset-wide run (plain regen or a report pass), so the dataset is the queue and the
    // staged translations are still added in case one exists without a dataset entry.
    for (const family of families) {
      for (const [tag, lang] of Object.entries(ds.languages)) {
        if (lang.isSource || !lang.cells || !lang.cells[family]) continue;
        pairs.push([family, tag]);
        queued.add(`${family}/${tag}`);
      }
      const famDir = path.join(TRANS_DIR, family);
      if (fs.existsSync(famDir)) {
        for (const f of fs.readdirSync(famDir)) {
          if (!f.endsWith('.json')) continue;
          const tag = f.replace(/\.json$/, '');
          if (queued.has(`${family}/${tag}`)) continue;
          queued.add(`${family}/${tag}`);
          pairs.push([family, tag]);
        }
      }
    }
  }

  for (const family of families) {
    for (const [familyName, tag] of pairs) {
      if (familyName !== family) continue;
      const lang = ds.languages[tag] || { tag, cells: null };
      if (SIM) {
        const job = { key: `${family}/${tag}`, family, tag, model: `sim:${family}`, sha256: `sim-${tag}` };
        if (blockedEntry(job)) { skipped.blocked++; continue; }
        stack.push(job);
        continue;
      }
      const transFile = path.join(TRANS_DIR, family, `${tag}.json`);
      const st = runState.cellState({ transFile, metaFile: path.join(META_DIR, family, `${tag}.json`), corpus, promptVersion: require('./lib/translate_prompt').PROMPT_VERSION, temperature: 0 });
      if (st.state !== 'complete') { skipped.invalid++; continue; }
      const job = { key: `${family}/${tag}`, family, tag, model: (st.meta && st.meta.model) || `sim:${family}`, sha256: st.sha256, transFile };
      const vPath = path.join(OUT_DIR, family, `${tag}.json`);
      const v = runState.readJson(vPath);
      if (v && v.reviewer_model) {
        if (INSTRUMENT === 'v3') {
          // The v2 gate compared the translation sha and nothing else, so a v2 verdict (or one from a
          // different v3 revision) counted as judged and the cell was silently left unanswered.
          const decision = poolV3.resumeDecision({
            verdict: v, translationSha: st.sha256, instrumentSha: V3_INSTRUMENT_SHA,
            policySha: V3_POLICY_SHA, acceptedInstruments: acceptedInstrumentSet(),
            acceptedPoliciesIn: acceptedPolicySet(),
          });
          if (decision === 'judged') { skipped.judged++; continue; }
          if (['wrong-schema', 'different-instrument', 'different-policy', 'incomplete'].includes(decision)) {
            skipped.foreign = (skipped.foreign || 0) + 1;
            const archive = path.join(OUT_DIR, family, `${tag}.${decision}.json`);
            try { if (!fs.existsSync(archive)) fs.renameSync(vPath, archive); } catch { /* keep going; the coverage check will see it */ }
            stack.push(job);
            continue;
          }
        }
        if (v.translation_sha256 === st.sha256) { skipped.judged++; continue; }
        // A verdict about a translation that no longer exists must not be overwritten in place: it is
        // evidence about a different input. Archive it under its own sha and judge the current one.
        const archive = path.join(OUT_DIR, family, `${tag}.${String(v.translation_sha256 || 'unknown').slice(0, 12)}.stale.json`);
        try { if (!fs.existsSync(archive)) fs.renameSync(vPath, archive); } catch { /* leave it; the sha check in the checker will flag it */ }
        skipped.staleArchived++;
      }
      if (blockedEntry(job)) { skipped.blocked++; continue; }
      stack.push(job);
    }
  }
  // `invalid` was not in this line, so a cell whose meta was missing vanished from the queue with no message at all and
  // the pool reported "drained to zero" as if there had been nothing to do. Silence is the failure mode here.
  if (skipped.blocked || skipped.staleArchived || skipped.invalid) log(`${C.d}stack: ${skipped.blocked} blocked, ${skipped.staleArchived} stale verdict(s) archived, ${skipped.judged} already judged, ${skipped.invalid} not stage-complete${C.r}`);
  buildStack.skipped = skipped;
  return stack;
}

// ---------------------------------------------------------------- instrument manifest
// A tree belongs to one instrument. Without this, resuming with a changed threshold set or a repaired
// prompt silently mixes answers to different questions in one directory — and every later report would
// treat the mixture as a single measurement.
if (INSTRUMENT === 'v3' && !SIM) {
  const manifestPath = path.join(OUT_DIR, '_manifest.json');
  const current = poolV3.buildManifest({
    instrumentSha: V3_INSTRUMENT_SHA,
    policySha: V3_POLICY_SHA,
    promptVersion: poolV3.PROMPT_VERSION,
    thresholdsSha: runState.sha256File(V3_THRESHOLDS_PATH),
    minorCredit: V3_THRESHOLDS.minorCredit,
  });
  if (fs.existsSync(manifestPath)) {
    const mismatch = poolV3.manifestMismatch(runState.readJson(manifestPath), current);
    if (mismatch && has('allow-instrument-upgrade')) {
      // Explicit, recorded, one-way: the tree keeps its original manifest, and the new id is written to a
      // side file. Verdicts from every listed id are then treated as already judged.
      const upgradesPath = path.join(OUT_DIR, '_manifest_upgrades.json');
      const prior = runState.readJson(upgradesPath) || { base: runState.readJson(manifestPath), upgrades: [] };
      // The reason used to be a hardcoded sentence that was true once and then silently false for every later change:
      // it claimed "same questions" while a validator change had altered which verdicts are accepted. An upgrade that
      // cannot state its own reason is not an upgrade, it is a lost track of what the numbers mean.
      const upgradeReason = String(arg('upgrade-reason', '') || '').trim();
      if (!upgradeReason) {
        console.error(`${C.red}Refusing: --allow-instrument-upgrade needs --upgrade-reason="<what changed and why it is comparable>".${C.r}`);
        process.exit(2);
      }
      if (!prior.upgrades.some(u => u.instrumentSha === current.instrumentSha)) {
        prior.upgrades.push({ ...current, reason: upgradeReason, at: new Date().toISOString() });
      }
      atomicWrite(upgradesPath, prior);
      UPGRADED_INSTRUMENTS.add(current.instrumentSha);
      log(`instrument upgrade: ${V3_INSTRUMENT_SHA} appended to a tree of ${prior.base && prior.base.instrumentSha}`);
    } else if (mismatch) {
      console.error(`${C.red}Refusing: ${path.relative(ROOT, OUT_DIR)} belongs to a different instrument (${mismatch}).${C.r}
  stored ${JSON.stringify(runState.readJson(manifestPath))}
  current ${JSON.stringify(current)}`);
      process.exit(5);
    }
  } else {
    if (fs.existsSync(OUT_DIR) && fs.readdirSync(OUT_DIR).some(f => f !== '_manifest.json')) {
      // A directory with verdicts but no manifest predates the manifest and cannot be vouched for.
      console.error(`${C.red}Refusing: ${path.relative(ROOT, OUT_DIR)} has verdicts but no manifest; it cannot be shown to belong to this instrument.${C.r}`);
      process.exit(5);
    }
    atomicWrite(manifestPath, current);
  }
  log(`${C.d}instrument ${V3_INSTRUMENT_SHA} → ${path.relative(ROOT, OUT_DIR)}${C.r}`);
}

const taskLimit = Number(arg('tasks', '0')) || Infinity;
const ALLOW_PARTIAL = has('allow-partial');

// ---------------------------------------------------------------- operator control commands
// These must work *while* a pool is running: they are how an operator steers a live run from a second
// shell. They therefore come before the lock, which is for judge processes only.
if (arg('set-workers') !== null || has('stop')) {
  const wanted = has('stop') ? 0 : Number(arg('set-workers', '0'));
  fs.mkdirSync(IO_ROOT, { recursive: true });
  atomicWrite(CONTROL_FILE, { requested: wanted, updatedAt: new Date().toISOString(), by: 'cli' });
  log(`control: requested=${wanted} written to ${path.relative(ROOT, CONTROL_FILE)}`);
  process.exit(0);
}

// ---------------------------------------------------------------- allowance lock
// Taken before anything that touches shared state: buildStack archives stale verdict files, and a pool
// that is then refused must not have renamed a living run's evidence.
if (!SIM) {
  lockHandle = judgeLib.acquireLock(LOCK_FILE, {
    judge: `${JUDGE_MODEL}/${JUDGE_THINKING}`,
    onLost: () => { log(`${C.red}lost${C.r} the allowance lock to another process — stopping`); stopRun('lost the allowance lock', 4); },
  });
  if (!lockHandle) {
    const body = runState.readJson(LOCK_FILE);
    console.error(`${C.red}Refusing: another judge process holds ${path.relative(ROOT, LOCK_FILE)} (${body && body.host ? `${body.host} pid ${body.pid}` : 'unknown holder'}).${C.r}`);
    if (body && body.pid && !judgeLib.pidAlive(Number(body.pid))) console.error(`${C.y}That pid is gone: delete ${path.relative(ROOT, LOCK_FILE)} if no judge is running.${C.r}`);
    process.exit(1);
  }
  // Registered here, not at the end of the module: the early exits below (`--unblock`, a bad argument)
  // run before the bottom of the file, and a lock taken a few lines earlier must still be released.
  process.on('exit', () => {
    clearInterval(timers.control); clearInterval(timers.tick); clearInterval(timers.console);
    if (process.stdin.isTTY && process.stdin.isRaw) { try { process.stdin.setRawMode(false); } catch { /* ignore */ } }
    if (lockHandle) { try { lockHandle.release(); } catch { /* gone */ } lockHandle = null; }
  });
}

// ---------------------------------------------------------------- operator commands that need the lock
if (arg('unblock') !== null) {
  // `--unblock=<key>` is the documented form; testing `has('unblock')` matched only the bare flag and
  // let a keyed invocation fall through into a real pool start.
  const key = arg('unblock', '');
  // Exact key or family/tag: a bare tag would silently pick one of several families' entries.
  const hit = Object.entries(attemptStore.cells).find(([k, e]) => e.blocked && (k === key || `${e.family}/${e.tag}` === key));
  if (!hit) { console.error(`no blocked cell matches ${key}`); process.exit(1); }
  delete hit[1].blocked;
  saveAttempts();
  writeBlockedFile();
  try { fs.appendFileSync(path.join(ROOT, 'eval', 'reports', 'judge_attempts.audit.log'), `${new Date().toISOString()} unblock ${hit[0]} by cli\n`); } catch { /* advisory */ }
  console.log(`unblocked ${hit[0]}`);
  process.exit(0);
}
// ---------------------------------------------------------------- stack
// Built after the lock: this step renames stale verdict files, which is exactly the shared state a
// refused pool must not have touched.
let stack = buildStack();
const preBlocked = (buildStack.skipped && buildStack.skipped.blocked) || 0;
// A truncated run is not a finished run: it says so in the exit file and returns 3, unless the operator
// explicitly asked for a smoke run and therefore knows the stack was cut.
const excludedByTasks = Number.isFinite(taskLimit) ? Math.max(0, stack.length - taskLimit) : 0;
if (excludedByTasks > 0) {
  log(`${C.y}--tasks=${taskLimit}: ${excludedByTasks} cell(s) are not in this run${ALLOW_PARTIAL ? ' (allowed by --allow-partial)' : ''}${C.r}`);
}
if (Number.isFinite(taskLimit)) stack = stack.slice(0, taskLimit);

// ---------------------------------------------------------------- supervisor
const startRequested = Math.max(0, Number(arg('workers', '2')));
const schedule = (arg('schedule', '') || '')
  .split(',')
  .map(part => part.trim())
  .filter(Boolean)
  .map(part => { const [at, n] = part.split(':').map(Number); return { at, n }; })
  .filter(x => Number.isFinite(x.at) && Number.isFinite(x.n))
  .sort((a, b) => a.at - b.at);
const runSeconds = Number(arg('seconds', '0')) || Infinity;
const keyScript = (arg('key-script', '') || '').split(',').map(s => s.trim()).filter(Boolean);
const frameDump = arg('console-frame-dump', null) ? path.resolve(ROOT, arg('console-frame-dump')) : null;
const dumpFrames = Number(arg('dump-frames', '0')) || Infinity;

let requested = startRequested;
/**
 * `ceiling` is the pool's own limit, `requested` is the operator's wish, and the smaller of the two is
 * what runs. Keeping them apart is what stops a 300 ms control-file poll from silently undoing a
 * throttle — the bug the first draft of this had. It starts unbounded: a fresh pool is not throttled,
 * and only the pool itself may impose a limit.
 */
let ceiling = Infinity;
let stopping = false;
let stopCode = 0;
let stopReason = null;
const workers = new Map(); // pid → {child, id, state, task, drainRequested, cooldownUntil, lastOutputAt, forkedAt}
let nextWorkerId = 1;
let lastKeyAt = 0;
let framesWritten = 0;
let dirty = false;
let lastFlush = 0;

const state = {
  startedAt: new Date().toISOString(),
  simulate: SIM,
  run: RUN_ID,
  requested,
  ceiling: Number.isFinite(ceiling) ? ceiling : null,
  workers: {},
  inflight: {},            // key → {pid, attempt, startedAt}
  attempts: {},            // key → attempts dispatched in this process
  done: [], failed: [], blocked: [], invalid: [],
  retries: 0, spawned: 0, restarts: 0, stalls: 0, throttles: 0, stops: 0, idleAtZero: false,
  protocolErrors: 0, ledgerFailures: 0, restartExhausted: false,
  preBlocked: 0, excludedByTasks: 0,
  stackDepth: stack.length,
  spend: { calls: 0, tokensIn: 0, tokensOut: 0, tokens: 0, cost: 0 },
  durations: [],           // ms, ring of recent calls (all classes)
  lastOkAt: null,
  stopped: null,
};

// The counters above decide the exit code, so they are copied into the state the moment both exist.
state.preBlocked = preBlocked;
state.excludedByTasks = excludedByTasks;
const effective = () => Math.max(0, Math.min(requested, Number.isFinite(ceiling) ? ceiling : Number.POSITIVE_INFINITY));

function inflightCount() { return Object.keys(state.inflight).length; }
function liveWorkers() { return [...workers.values()].filter(w => w.state !== 'draining' && !w.drainRequested); }

function persist(force = false) {
  const now = Date.now();
  if (!force && now - lastFlush < 250) { dirty = true; return; }
  lastFlush = now;
  dirty = false;
  state.requested = requested;
  state.ceiling = Number.isFinite(ceiling) ? ceiling : null;
  state.effective = effective();
  state.stackDepth = stack.length;
  state.doneCount = state.done.length;
  state.failedCount = state.failed.length;
  state.blockedCount = state.blocked.length;
  state.workers = Object.fromEntries([...workers].map(([pid, w]) => [pid, { id: w.id, state: w.state, task: w.task || null, drainRequested: Boolean(w.drainRequested) }]));
  try { fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); } catch { /* advisory */ }
}

function writeExitFile(code, reason) {
  try {
    atomicWrite(EXIT_FILE, {
      run: RUN_ID, simulate: SIM, poolPid: process.pid, code, reason,
      excludedByTasks, preBlocked,
      finishedAt: new Date().toISOString(),
      done: state.done.length, failed: state.failed.length, blocked: state.blocked.length,
      pending: stack.length, retries: state.retries, stalls: state.stalls, throttles: state.throttles,
      spend: state.spend, workers: 0,
    });
  } catch { /* advisory */ }
}

function readControl() {
  const ctl = runState.readJson(CONTROL_FILE);
  if (!ctl || typeof ctl.requested !== 'number' || ctl.by === 'pool') return;
  if (ctl.requested !== requested) {
    log(`control: requested ${requested} → ${ctl.requested}`);
    requested = ctl.requested;
    applyScale();
  }
}

function spawnWorker(reason = 'scale-up') {
  // A failed fork must not kill the supervisor: listen for `error` before anything else.
  const id = nextWorkerId++;
  let child;
  try {
    child = fork(__filename, [
      '--worker', `--worker-id=${id}`, `--run=${RUN_ID}`, ...(SIM ? ['--simulate'] : []),
      `--out=${path.relative(ROOT, OUT_DIR)}`, `--trans=${path.relative(ROOT, TRANS_DIR)}`,
      `--judge=${JUDGE_MODEL}`, `--thinking=${JUDGE_THINKING}`,
      // The instrument is not inherited: a fork re-parses argv, so a worker without this flag silently
      // runs v2 and writes v2 verdicts into a v3 tree. It did exactly that during the port.
      `--instrument=${INSTRUMENT}`, `--max-attempts=${arg('max-attempts', '3')}`,
      `--fail-rate=${FAIL_RATE}`, `--task-ms-min=${TASK_MS_MIN}`, `--task-ms-max=${TASK_MS_MAX}`,
      ...(FAIL_CLASS ? [`--fail-class=${FAIL_CLASS}`] : []),
      ...(has('fail-all') ? ['--fail-all'] : []),
      ...(arg('max-calls-per-worker') ? [`--max-calls-per-worker=${arg('max-calls-per-worker')}`] : []),
    ], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  } catch (e) {
    log(`${C.red}worker w${id} could not be forked: ${e.message}${C.r}`);
    return null;
  }
  state.spawned++;
  const w = { child, id, state: 'starting', task: null, drainRequested: false, cooldownUntil: 0, lastOutputAt: 0, forkedAt: Date.now() };
  workers.set(child.pid, w);
  child.on('error', (e) => {
    // Do not forget a child that may still be running: forgetting it makes the orphan sweep requeue a
    // cell a live process is still paying for. Mark it, kill it, and let the exit path close it.
    log(`${C.red}worker w${id} error: ${e.message} — killing it and requeueing its cell${C.r}`);
    w.error = e.message;
    try { child.kill(); } catch { /* already gone */ }
    persist(true);
  });
  // 'spawn' means the OS started the process, not that it has loaded its policy. Work goes out only on
  // 'ready'; dispatching on 'spawn' let one worker hold two paid calls at once.
  child.on('spawn', () => { log(`worker w${id} (pid ${child.pid}) started — ${reason}`); if (CONSOLE_MODE) draw(); });
  const trace = (stream, text) => {
    const line = `[w${id}${stream}] ${plain(text).trimEnd()}`;
    // Worker output reaches the log file as well as the ring: an error that exists only on a screen that
    // has already been redrawn is an error nobody can investigate.
    // log() already puts it in the ring in console mode; pushing again duplicated every line.
    log(line);
  };
  child.stdout.on('data', d => { w.lastOutputAt = Date.now(); trace('out', String(d)); });
  child.stderr.on('data', d => { w.lastOutputAt = Date.now(); trace('err', String(d)); });
  child.on('message', msg => onWorkerMessage(child.pid, msg));
  child.on('exit', (code, signal) => onWorkerExit(child.pid, code, signal));
  persist();
  return child.pid;
}

function assign(pid) {
  const w = workers.get(pid);
  if (!w || w.state === 'starting') return;
  if (stopping || effective() === 0 || w.drainRequested || w.state === 'draining') {
    w.state = 'draining';
    w.task = null;
    log('worker w' + w.id + (effective() === 0 ? ' drained (requested 0)' : ' drained (requested)') + ', exiting');
    try { w.child.send({ type: 'drain' }); } catch { /* gone */ }
    return;
  }
  // Backing off after a refusal or a transport error applies to *work*, never to a drain: a cooling
  // worker used to hold a stopped pool open for the length of its cooldown.
  if (Date.now() < (w.cooldownUntil || 0)) { w.state = 'idle'; w.task = null; return; }
  if (stack.length === 0 && inflightCount() > 0) { w.state = 'idle'; w.task = null; return; }
  if (stack.length === 0) {
    w.state = 'draining';
    w.task = null;
    log(`worker w${w.id} drained${w.drainRequested ? ' (scale-down)' : ' (stack empty)'}, exiting`);
    try { w.child.send({ type: 'drain' }); } catch { /* already gone */ }
    return;
  }
  if (state.spend.calls >= MAX_CALLS) return stopRun('call budget exhausted', 3);
  if (state.spend.tokens >= MAX_TOKENS) return stopRun('token budget exhausted', 3);

  const job = stack.shift();
  const attempt = (state.attempts[job.key] || 0) + 1;
  state.attempts[job.key] = attempt;
  state.inflight[job.key] = { pid, attempt, startedAt: Date.now() };
  state.spend.calls += 1;
  const entry = attemptEntry(job);
  entry.dispatches += 1;
  entry.lastAt = new Date().toISOString();
  if (entry.dispatches === 1) entry.firstAt = entry.lastAt;
  w.state = 'busy';
  w.task = job.key;
  persist();
  try { w.child.send({ type: 'task', job, attempt }); }
  catch (e) {
    // Nothing was sent, so nothing may be charged, and the cell must come back: dropping it here made a
    // single IPC failure remove a cell from the stack, the inflight map and the record at once.
    delete state.inflight[job.key];
    state.spend.calls = Math.max(0, state.spend.calls - 1);
    const charged = attemptEntry(job);
    charged.dispatches = Math.max(0, charged.dispatches - 1);
    stack.unshift(job);
    w.state = 'idle';
    w.task = null;
    log(`${C.y}dispatch failed${C.r} ${job.key}: ${e.message} — requeued, nothing charged`);
  }
}

// ---------------------------------------------------------------- error policy
const streaks = { transport: 0, pressure: 0 };
// 0, not now(): the first decrease after a burst must be allowed immediately. Recovery is protected
// differently — it only happens when a ceiling exists, which only a decrease creates.
const aimd = { decreasedAt: 0, successes: 0, need: 3, recoveries: 0 };
const DURATIONS = state.durations;

function median(arr) { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }
function percentile(arr, p) { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }

function lowerCeiling(kind, reason) {
  const now = Date.now();
  const dwell = Math.max(300_000, 2 * median(DURATIONS));
  if (now - aimd.decreasedAt < dwell) {
    log(`${C.d}${kind}: ceiling held at ${Number.isFinite(ceiling) ? ceiling : '—'} (dwell until +${Math.round((dwell - (now - aimd.decreasedAt)) / 1000)}s)${C.r}`);
    return;
  }
  // Multiplicative decrease on the *ceiling*, not on however many workers happen to be live: using the
  // live count turned one throttle at four workers into a 6x cut.
  const current = Number.isFinite(ceiling) ? ceiling : Math.max(1, liveWorkers().length);
  const next = Math.max(1, Math.floor(current / 2));
  if (next < current) {
    ceiling = next;
    aimd.decreasedAt = now;
    aimd.successes = 0;
    aimd.need = Math.max(3, 3 * Math.max(streaks.pressure, streaks.transport));
    state.throttles += 1;
    log(`${C.y}${kind}: ceiling lowered to ${ceiling} (${reason}) — no increase for ${Math.round(dwell / 60000)} min${C.r}`);
  }
  applyScale();
}

/** Growth is allowed only after the cooldown has elapsed and enough calls have succeeded. */
function considerRecovery() {
  if (!Number.isFinite(ceiling)) return;
  const dwell = Math.max(300_000, 2 * median(DURATIONS));
  if (Date.now() - aimd.decreasedAt < dwell) return;
  if (ceiling >= requested) return;
  aimd.successes += 1;
  if (aimd.successes < aimd.need) return;
  aimd.successes = 0;
  ceiling = ceiling + 1 >= requested ? Infinity : ceiling + 1;
  aimd.recoveries += 1;
  log(`${C.g}recovered${C.r}: ceiling ${Number.isFinite(ceiling) ? ceiling : 'none'} / requested ${requested} after ${aimd.need} clean calls`);
  applyScale();
}

function stopRun(reason, code) {
  if (stopping) return;
  stopping = true;
  stopCode = code || 4;
  stopReason = reason;
  requested = 0;
  // Without this write the poll sees the operator's old number, restores it, and forks workers into a
  // stopped pool — churn that contradicts the stop in the state file.
  writeControl();
  log(`${C.red}stopping${C.r}: ${reason} (exit ${stopCode})`);
  applyScale();
  for (const w of workers.values()) {
    if (w.state === 'idle' || w.state === 'starting') {
      w.state = 'draining';
      try { w.child.send({ type: 'drain' }); } catch { /* gone */ }
    }
  }
  persist(true);
}

function cooldownFor(kind) {
  const base = kind === 'throttle' ? 15_000 : 5_000;
  const n = Math.min(4, streaks.transport + streaks.pressure);
  return base * Math.max(1, n);
}

function onWorkerMessage(pid, msg) {
  const w = workers.get(pid);
  if (!w) return;
  if (msg.type === 'ready') {
    if (w.state === 'busy') {
      // A ready while busy means two calls for one worker: the exact failure that made `-` and `0` able
      // to kill a paid call. Refuse the work, say so, and let the task in flight finish.
      state.protocolErrors += 1;
      log(`${C.red}protocol${C.r}: w${w.id} said ready while busy (${w.task}) — no new work sent`);
      persist(true);
      return;
    }
    if (w.state === 'draining' || w.drainRequested) { w.state = 'draining'; assign(pid); return; }
    w.state = 'idle';
    assign(pid);
    if (CONSOLE_MODE) draw();
    return;
  }
  if (msg.type === 'done') {
    if (!state.inflight[msg.key]) {
      log(`${C.y}duplicate done${C.r} ${msg.key} — ignored (no dispatch is outstanding)`);
      return;
    }
    delete state.inflight[msg.key];
    state.done.push(msg.key);
    // The dispatch already counted one message; the child reports how many it actually sent (a re-ask is
    // another paid message), so the cap tracks spend rather than dispatches.
    if (msg.messages > 1) state.spend.calls += (msg.messages - 1);
    // The worker already sends the v3 judgement; keeping it is what lets the panel show what was decided
    // instead of only that something finished.
    if (msg.index) {
      state.judged = state.judged || [];
      state.judged.push({ key: msg.key, index: msg.index, veto: msg.veto || null, instrument: msg.instrument || null });
      if (state.judged.length > 200) state.judged.shift();
    }
    const usage = msg.usage || {};
    state.spend.tokensIn += Number(usage.input || 0);
    state.spend.tokensOut += Number(usage.output || 0);
    state.spend.tokens += Number(usage.totalTokens || 0);
    state.spend.cost += Number(usage.cost?.total || 0);
    state.lastOkAt = Date.now();
    DURATIONS.push(Number(msg.ms) || 0);
    while (DURATIONS.length > 60) DURATIONS.shift();
    const job = taskIndex.get(msg.key);
    if (job) { const e = attemptEntry(job); e.judged += 1; e.classes.ok = (e.classes.ok || 0) + 1; }
    streaks.transport = 0;
    streaks.pressure = 0;
    considerRecovery();
    w.state = 'finishing';
    w.task = null;
    log(`${C.g}done${C.r} ${msg.key} (${msg.ms}ms) — ${state.done.length}/${state.done.length + stack.length + inflightCount()}`);
    persist();
    if (CONSOLE_MODE) draw();
    return;
  }
  if (msg.type === 'exhausted') {
    // The worker refused the task before contacting anyone. That is not a provider message, so the
    // dispatch and the call must be given back — otherwise `--max-calls` and the block rule both count
    // messages that were never sent.
    const job = taskIndex.get(msg.key);
    delete state.inflight[msg.key];
    state.spend.calls = Math.max(0, state.spend.calls - 1);
    if (job) {
      const entry = attemptEntry(job);
      entry.dispatches = Math.max(0, entry.dispatches - 1);
      stack.unshift(job);
    }
    w.state = 'draining';
    w.task = null;
    persist();
    return;
  }
  if (msg.type === 'failed') {
    delete state.inflight[msg.key];
    const job = taskIndex.get(msg.key);
    const kind = judgeLib.ERROR_KINDS.includes(msg.kind) ? msg.kind : judgeLib.classifyError(msg.error);
    const entry = job ? attemptEntry(job) : null;
    if (entry) {
      entry.classes[kind] = (entry.classes[kind] || 0) + 1;
      entry.lastAt = new Date().toISOString();
    }
    w.state = 'idle';
    w.task = null;

    if (kind === 'input') {
      // Local data problem: no cooldown, no requeue, no judgement charge. The dispatch is refunded too —
      // nothing was sent — so a broken file cannot inflate the block rule.
      state.spend.calls = Math.max(0, state.spend.calls - 1);
      if (entry) entry.dispatches = Math.max(0, entry.dispatches - 1);
      state.failed.push({ key: msg.key, error: msg.error, kind });
      log(`${C.red}failed${C.r} ${msg.key} unreadable input — ${msg.error}`);
      saveAttempts();
      persist();
      return;
    }
    if (msg.messages > 1) state.spend.calls += (msg.messages - 1);
    if (kind === 'invalid') {
      // A model that answers in prose has not failed and is not blocked: the cell gave an unusable answer,
      // which is evidence about the run. Counting it as `failed` blocks a cell nobody judged; counting it
      // as `judged` would be worse. It is counted so a cell that can never be validated stops being retried
      // in every later pass (it used to be retried forever, three paid attempts at a time).
      state.invalid.push({ key: msg.key, error: msg.error, at: new Date().toISOString() });
      if (entry) {
        entry.invalid = (entry.invalid || 0) + 1;
        if (entry.invalid >= MAX_JUDGED) {
          blockCell(job || { key: msg.key, family: msg.key.split('/')[0], tag: msg.key.split('/')[1] },
            `unusable v3 answer ${entry.invalid}/${MAX_JUDGED}`, kind, msg.error);
        }
      }
      log(`${C.yellow}invalid${C.r} ${msg.key} — ${msg.error}`);
      saveAttempts();
      persist();
      return;
    }
    if (judgeLib.TERMINAL_KINDS.includes(kind)) {
      // Nothing about this is the cell's fault, and no number of workers helps. The cell goes back on
      // the stack so the pending count is honest: a stopped run must not look like it judged them.
      if (job) stack.unshift(job);
      return stopRun(`${kind}: ${msg.error}`, 4);
    }
    if (kind === 'throttle') {
      streaks.pressure += 1;
      w.cooldownUntil = Date.now() + cooldownFor(kind);
      lowerCeiling('throttle', msg.error);
      // A cell whose dispatch budget is spent stops being retried even when the errors are not its
      // fault: `dispatches` is the counter that bounds spend, and nothing else bounds it here.
      if (entry && entry.dispatches >= MAX_DISPATCHES && entry.judged >= MAX_JUDGED) {
        blockCell(job, 'exhausted both budgets (throttle)', kind, msg.error);
        state.blocked.push(msg.key);
        log(`${C.red}blocked${C.r} ${msg.key} (${entry.dispatches} dispatches, ${entry.judged} judged)`);
      } else if (entry && entry.dispatches >= MAX_DISPATCHES) {
        // Out of dispatch budget but never actually judged: that is a failure, not a block. Blocking
        // here would exclude a cell the judge never once read.
        state.failed.push({ key: msg.key, error: `dispatch budget exhausted (throttle): ${msg.error}`, kind });
        log(`${C.red}failed${C.r} ${msg.key} dispatch limit reached without a judgement — ${msg.error}`);
      } else if (job) requeue(msg.key);
      if (streaks.pressure >= 3) return stopRun(`rate limited ${streaks.pressure} times in a row: ${msg.error}`, 4);
    } else if (kind === 'timeout' || kind === 'transport') {
      streaks.transport += 1;
      w.cooldownUntil = Date.now() + cooldownFor(kind);
      lowerCeiling(kind, msg.error);
      if (entry && entry.dispatches >= MAX_DISPATCHES && entry.judged >= MAX_JUDGED) {
        blockCell(job, 'exhausted both budgets (transport)', kind, msg.error);
        state.blocked.push(msg.key);
        log(`${C.red}blocked${C.r} ${msg.key} (${entry.dispatches} dispatches, ${entry.judged} judged)`);
      } else if (entry && entry.dispatches >= MAX_DISPATCHES) {
        // Out of dispatch budget but never actually judged: that is a failure, not a block. Blocking
        // here would exclude a cell the judge never once read.
        state.failed.push({ key: msg.key, error: `dispatch budget exhausted (transport): ${msg.error}`, kind });
        log(`${C.red}failed${C.r} ${msg.key} dispatch limit reached without a judgement — ${msg.error}`);
      } else if (job) requeue(msg.key);
      if (streaks.transport >= 3) return stopRun(`${streaks.transport} consecutive ${kind} errors: ${msg.error}`, 4);
    } else {
      // A usable call with an unusable answer. This is the only class that retries the cell itself.
      if (entry) entry.judged += 1;
      const judged = entry ? entry.judged : MAX_JUDGED;
      const dispatched = entry ? entry.dispatches : MAX_DISPATCHES;
      if (judged < MAX_JUDGED) {
        state.retries += 1;
        if (!requeue(msg.key)) log(`${C.y}retry skipped${C.r} ${msg.key} (task index lost)`);
        else log(`${C.y}retry${C.r} ${msg.key} judged ${judged}/${MAX_JUDGED} — ${msg.error}`);
      } else if (dispatched < MAX_DISPATCHES) {
        state.failed.push({ key: msg.key, error: msg.error, kind });
        log(`${C.red}failed${C.r} ${msg.key} after ${judged} judged attempt(s) — ${msg.error}`);
      } else {
        blockCell(job || { key: msg.key, family: msg.key.split('/')[0], tag: msg.key.split('/')[1] }, 'exhausted judgement attempts', kind, msg.error);
        state.blocked.push(msg.key);
        log(`${C.red}blocked${C.r} ${msg.key} (${judged} judged, ${dispatched} dispatches) — ${msg.error}`);
      }
    }
    saveAttempts();
    persist();
    if (CONSOLE_MODE) draw();
    return;
  }
  if (msg.type === 'ledger-error') {
    state.ledgerFailures = Math.max(state.ledgerFailures + 1, Number(msg.failures) || 0);
    log(`${C.red}ledger write failed${C.r} (${state.ledgerFailures}): ${msg.error}`);
    if (state.ledgerFailures >= 3) return stopRun(`usage ledger is not writable: ${msg.error}`, 4);
    return;
  }
  if (msg.type === 'exit') log(`worker w${w.id} exited (${msg.reason}, handled ${msg.handled})`);
}

const taskIndex = new Map();
for (const job of stack) taskIndex.set(job.key, job);
function requeue(key) {
  const job = taskIndex.get(key);
  if (!job) return null;
  stack.unshift(job);
  persist();
  return job;
}

function onWorkerExit(pid, code, signal) {
  const w = workers.get(pid);
  if (!w) return;
  workers.delete(pid);
  const intentional = Boolean(w.drainRequested) || w.state === 'draining';
  const held = w.task ? Object.entries(state.inflight).find(([, v]) => v.pid === pid) : null;
  if (held && held[0]) {
    delete state.inflight[held[0]];
    const job = taskIndex.get(held[0]);
    const entry = job ? attemptEntry(job) : null;
    // Death is not the cell's fault: it is requeued and charged as a dispatch only.
    if (job) {
      entry.classes.crash = (entry.classes.crash || 0) + 1;
      stack.unshift(job);
      // The worker died with a paid call in it. The supervisor writes the terminal row the worker
      // cannot: a crash that leaves only a `started` line is spend the ledger cannot account for.
      if (!SIM) {
        try {
          judgeLib.record({
            script: 'judge_pool', status: 'error', kind: 'crash', run: RUN_ID, worker: w.id,
            attempt: held[1] && held[1].attempt, tag: job.tag, family: job.family, sha: job.sha256 || null,
            durationMs: held[1] && held[1].startedAt ? Date.now() - held[1].startedAt : null,
            error: `worker died holding the cell (code ${code}${signal ? ` ${signal}` : ''})`,
          });
        } catch {
          state.ledgerFailures += 1;
          if (state.ledgerFailures >= 3) { log(`${C.red}ledger unwritable${C.r} — stopping`); stopRun('usage ledger is not writable', 4); }
        }
      }
      log(`${C.y}worker w${w.id} died holding ${held[0]} (code ${code}${signal ? ` ${signal}` : ''}) — requeued${C.r}`);
    }
    else { state.failed.push({ key: held[0], error: `worker died (code ${code})` }); }
  }
  if (!intentional && code !== 0 && code !== null) log(`${C.y}worker w${w.id} exited with code ${code}${C.r}`);
  const wanted = effective();
  const active = liveWorkers().length;
  if (!stopping && !intentional && stack.length > 0 && wanted > active) {
    if (state.restarts < RESTART_BUDGET) { state.restarts++; spawnWorker('worker died'); }
    else if (!state.restartExhausted) {
      state.restartExhausted = true;
      log(`${C.red}restart budget exhausted (${RESTART_BUDGET}); not replacing worker${C.r}`);
      stopRun(`restart budget exhausted (${RESTART_BUDGET})`, 4);
    }
  }
  persist();
  finishIfDone();
  if (CONSOLE_MODE) draw();
}

function applyScale() {
  const active = liveWorkers();
  const wanted = Math.min(effective(), FORK_CAP);
  if (wanted > active.length) {
    for (let i = active.length; i < wanted; i++) spawnWorker();
  } else if (wanted < active.length) {
    let surplus = active.length - wanted;
    const holdsWork = (w) => Object.values(state.inflight).some(v => v.pid === w.child.pid);
    const isBusy = (w) => w.state === 'busy' || w.state === 'finishing' || w.state === 'starting' || holdsWork(w);
    for (const w of active.filter(w => !isBusy(w))) {
      if (surplus-- <= 0) break;
      w.drainRequested = true;
      w.state = 'draining';
      log(`worker w${w.id} drained (was idle), exiting`);
      try { w.child.send({ type: 'drain' }); } catch { /* gone */ }
    }
    const flagged = [];
    for (const w of active.filter(isBusy)) {
      if (surplus-- <= 0) break;
      w.drainRequested = true;
      flagged.push(`w${w.id}${w.task ? ` (finishing ${w.task})` : ''}`);
    }
    if (flagged.length) log(`${C.d}${flagged.join(', ')} will exit after the call in flight${C.r}`);
  }
  persist(true);
}

function exitCodeFor() {
  // A stop is the operator's or the provider's decision and outranks cell-level outcomes; after that,
  // "work left" outranks "some cells failed", because a stopped run is not a finished run.
  if (stopCode) return stopCode;
  // Cells that never produced a usable verdict are not a complete run, whatever else succeeded.
  if (state.invalid.length > 0 && stack.length === 0) return 3;
  if (stack.length > 0) return 3;
  if (excludedByTasks > 0 && !ALLOW_PARTIAL) return 3;
  // Blocked cells skipped when the stack was built count too: otherwise a second run over a fully
  // blocked tree reports "exit 0, blocked 0" for a tree with no verdicts in it.
  if (state.failed.length || state.blocked.length || state.preBlocked > 0) return 2;
  return 0;
}

function finishIfDone() {
  // Only a pool with no processes left can be finished: draining workers are still alive and still
  // holding calls, so "no live workers" would exit underneath them.
  if (workers.size > 0 || inflightCount() > 0) return;
  if (stack.length === 0) {
    writeBlockedFile();
    saveAttempts();
    const code = exitCodeFor();
    log(`${C.b}pool drained to zero${C.r} ${JSON.stringify({ done: state.done.length, failed: state.failed.length, blocked: state.blocked.length, retries: state.retries, spawns: state.spawned, restarts: state.restarts, stalls: state.stalls })}`);
    shutdown(code);
    return;
  }
  // Retiring every worker is not quitting. `0` means "stop spending now", not "close the window": the
  // panel stays live, the stack stays intact, and `+` resumes. Only `q` (or an empty stack) ends the run.
  if (!stopping) {
    if (!state.idleAtZero) {
      state.idleAtZero = true;
      log(`${C.y}all workers retired${C.r} — ${stack.length} cell(s) still on the stack; + resumes, q quits`);
    }
    persist();
    return;
  }
  writeBlockedFile();
  saveAttempts();
  if (!stopReason) stopReason = `requested 0 with ${stack.length} task(s) left`;
  const code = exitCodeFor();
  log(`${C.y}pool stopped with ${stack.length} task(s) still on the stack${C.r} ${JSON.stringify({ done: state.done.length, failed: state.failed.length, blocked: state.blocked.length, retries: state.retries, reason: stopReason })}`);
  shutdown(code);
}

function restoreTerminal() {
  try { if (process.stdin.isTTY && process.stdin.isRaw) process.stdin.setRawMode(false); } catch { /* not a tty */ }
  try { process.stdin.pause(); } catch { /* ignore */ }
  process.stdout.write(C.r);
}

function shutdown(code) {
  if (shutdown.done) return;
  shutdown.done = true;
  clearInterval(timers.control); clearInterval(timers.tick); clearInterval(timers.console);
  restoreTerminal();
  if (lockHandle) { try { lockHandle.release(); } catch { /* gone */ } lockHandle = null; }
  state.stopped = { code, reason: stopReason, at: new Date().toISOString() };
  persist(true);
  writeExitFile(code, stopReason);
  if (CONSOLE_MODE) {
    // The final frame is the last thing on screen; an operator who missed it must not be left guessing.
    const banner = `finished — exit ${code}, pending ${stack.length}, failed ${state.failed.length}, blocked ${state.blocked.length}`;
    const final = renderFrame(banner);
    process.stdout.write(NO_ANSI ? `${final}\n` : `\x1b[H\x1b[2J${final}\n`);
    if (frameDump) { try { fs.appendFileSync(frameDump, `${final}\n----\n`); } catch { /* dump is a test aid */ } }
  }
  process.exit(code);
}

// ---------------------------------------------------------------- panel
function fmtTokens(n) {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}m`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(Math.round(n));
}
function ago(ms) {
  if (!ms) return '—';
  const s = Math.round((Date.now() - ms) / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`;
}

function renderFrame(banner = null) {
  const cols = Math.max(60, Math.min(160, process.stdout.columns || 100));
  const line = (text) => {
    const t = plain(text);
    return t.length <= cols ? t : `${t.slice(0, Math.max(0, cols - 1))}…`.replace('…', '~');
  };
  const rows = [];
  const title = `LocalizePipe judge pool — ${RUN_ID}${SIM ? ' [SIMULATED, no provider calls]' : ''}`;
  rows.push(line(title));
  rows.push('-'.repeat(Math.min(cols, 100)));
  const elapsed = Math.round((Date.now() - new Date(state.startedAt).getTime()) / 1000);
  const calls = state.spend.calls;
  const mins = Math.max(elapsed / 60, 1 / 60);
  const perCall = state.done.length ? Math.round(state.spend.tokens / state.done.length) : 0;
  rows.push(line(`stack ${String(stack.length).padEnd(4)} done ${String(state.done.length).padEnd(4)} failed ${String(state.failed.length).padEnd(3)} blocked ${String(state.blocked.length).padEnd(3)} retries ${state.retries}  inflight ${inflightCount()}  ${elapsed}s`));
  rows.push(line(`workers  requested ${requested}  ceiling ${Number.isFinite(ceiling) ? ceiling : '-'}  effective ${effective()}  live ${liveWorkers().length}`));
  rows.push(line(`spend    calls ${calls}  tokens ${fmtTokens(state.spend.tokens)} (in ${fmtTokens(state.spend.tokensIn)} / out ${fmtTokens(state.spend.tokensOut)})  ${fmtTokens(perCall)}/call  last OK ${ago(state.lastOkAt)}`));
  rows.push(line(`rate     ${(calls / mins).toFixed(1)} calls/min  ${fmtTokens(state.spend.tokens / mins)} tok/min  +1 worker ~${fmtTokens(perCall * (calls / mins))} tok/min`));
  rows.push('-'.repeat(Math.min(cols, 100)));
  for (const w of [...workers.values()].sort((a, b) => a.id - b.id)) {
    const age = w.task && state.inflight[w.task] ? `${Math.round((Date.now() - state.inflight[w.task].startedAt) / 1000)}s` : '';
    const flags = [w.drainRequested ? 'leaving' : '', Date.now() < (w.cooldownUntil || 0) ? `cooling ${Math.ceil(((w.cooldownUntil || 0) - Date.now()) / 1000)}s` : ''].filter(Boolean).join(', ');
    rows.push(line(` w${String(w.id).padEnd(3)} pid ${String(w.child.pid || '?').padEnd(7)} ${w.state.padEnd(9)} ${(w.task || '').padEnd(22)} ${age.padStart(5)} ${flags}`));
  }
  if (!workers.size) rows.push(line(' (no workers)'));
  // What the judge actually decided, most recent last. index/veto/C/M/m/U are the v3 vocabulary; a cell
  // with a veto or critical rows is visible here without opening a verdict file.
  if (state.judged && state.judged.length) {
    rows.push('-'.repeat(Math.min(cols, 100)));
    for (const j of state.judged.slice(-4)) {
      const i = j.index || {};
      rows.push(line(` ${String(j.key).padEnd(26)} score ${String(i.score == null ? '?' : i.score).padEnd(5)} C${i.C == null ? '?' : i.C} M${i.M == null ? '?' : i.M} m${i.m == null ? '?' : i.m} U${i.U == null ? '?' : i.U} ${j.veto ? `veto:${j.veto}` : 'no veto'}`));
    }
  }
  rows.push('-'.repeat(Math.min(cols, 100)));
  for (const r of RING.slice(-6)) rows.push(line(` ${r}`));
  rows.push('-'.repeat(Math.min(cols, 100)));
  const notes = [];
  if (!stopping && effective() === 0 && stack.length > 0) notes.push(`idle at 0 — ${stack.length} left, + resumes, q quits`);
  if (stopping) notes.push(`stopping: ${stopReason || 'requested'}`);
  if (Number.isFinite(ceiling) && ceiling < requested) notes.push(`throttled: ceiling ${ceiling} < requested ${requested}`);
  if (banner) notes.push(banner);
  rows.push(line(` + add   - retire   0 none   q quit${notes.length ? `      ${notes.join(' | ')}` : ''}`));
  return rows.join('\n');
}

function draw() {
  if (!CONSOLE_MODE) return;
  const frame = renderFrame();
  // One write per frame: the panel owns the screen or it does not.
  process.stdout.write(NO_ANSI ? `${frame}\n` : `\x1b[H\x1b[2J${frame}\n`);
  if (frameDump) {
    try { fs.appendFileSync(frameDump, `${frame}\n----\n`); } catch { /* dump is a test aid */ }
    framesWritten += 1;
    if (framesWritten >= dumpFrames) { log(`frame dump: ${framesWritten} frame(s) written to ${path.relative(ROOT, frameDump)}`); }
  }
}

const keyQueue = [];
let keyTimer = null;
/** Queue a keystroke. A dropped key is a key the operator believes was obeyed, so nothing is dropped. */
function pressKey(kind) {
  if (kind === 'quit') { keyQueue.length = 0; applyKey('quit'); return; }
  keyQueue.push(kind);
  if (!keyTimer) scheduleKey();
}
function scheduleKey() {
  const wait = Math.max(0, KEY_DEBOUNCE - (Date.now() - lastKeyAt));
  if (wait > 0) log(`${C.d}key ${keyQueue[0]} deferred ${Math.round(wait)}ms (debounce)${C.r}`);
  keyTimer = setTimeout(() => {
    keyTimer = null;
    const kind = keyQueue.shift();
    if (kind) { lastKeyAt = Date.now(); applyKey(kind); }
    if (keyQueue.length) scheduleKey();
  }, wait);
}

/** The single effect path: keyboard, key script and timer all end up here. */
function applyKey(kind) {
  if (kind === 'add') {
    if (stopping) return log('stopping — + ignored');
    if (stack.length === 0 && inflightCount() === 0) return log('stack empty — + ignored');
    if (requested >= FORK_CAP) return log(`fork cap reached (${FORK_CAP}) — + ignored`);
    state.idleAtZero = false;
    requested += 1;
    log(`${C.c}+${C.r} requested ${requested}${Number.isFinite(ceiling) && ceiling < requested ? ` (ceiling ${ceiling}, throttled)` : ''}`);
    writeControl();
    applyScale();
    return;
  }
  if (kind === 'remove') {
    if (requested === 0) return;
    requested -= 1;
    log(`${C.c}-${C.r} requested ${requested}; the worker holding a call finishes it`);
    writeControl();
    applyScale();
    return;
  }
  if (kind === 'none') {
    requested = 0;
    log(`${C.c}0${C.r} retire all; workers leave as their current call returns. The panel stays — + resumes, q quits`);
    writeControl();
    applyScale();
    return;
  }
  if (kind === 'quit') {
    stopping = true;
    stopCode = stack.length > 0 ? 3 : stopCode;
    stopReason = 'quit';
    requested = 0;
    log(`${C.c}q${C.r} quitting; in-flight calls finish first`);
    writeControl();
    applyScale();
    finishIfDone();
    return;
  }
}

function writeControl() {
  try { atomicWrite(CONTROL_FILE, { requested, updatedAt: new Date().toISOString(), by: 'pool' }); } catch { /* advisory */ }
}

function startConsole() {
  if (!process.stdin.isTTY) {
    if (frameDump) {
      // Dumping frames needs the frame builder, not a terminal. This is how the panel is tested.
      log(`${C.d}no TTY: rendering frames to ${path.relative(ROOT, frameDump)} only${C.r}`);
      draw();
      return;
    }
    // Silently swallowing every line is worse than not having a panel: say what happened and keep the
    // run in log mode instead of looking hung.
    CONSOLE_MODE = false;
    log(`${C.y}--console needs a TTY; continuing in log mode${C.r}`);
    return;
  }
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('keypress', (str, key) => {
    if (key && key.ctrl && key.name === 'c') return pressKey('quit');
    if (str === '+') return pressKey('add');
    if (str === '-') return pressKey('remove');
    if (str === '0') return pressKey('none');
    if (str === 'q') return pressKey('quit');
  });
  process.stdout.on('resize', () => draw());
  draw();
}

// ---------------------------------------------------------------- run
fs.mkdirSync(RUN_ROOT, { recursive: true });
// The control file carries the operator's live intent for a *running* pool. A fresh start takes its
// worker count from `--workers`, never from what the last run happened to end on: inheriting a `0`
// would start a pool that exits immediately and looks like a broken launcher.
requested = Math.max(0, startRequested);
writeControl();
// The lock was taken before buildStack; a simulation spends nothing and skips it entirely.
try { fs.unlinkSync(POOL_LOG); } catch { /* fresh log per run */ }
// A hard kill runs no exit handler, so the previous run's green exit code must not survive the start of
// this one: an exit file that describes somebody else's run is worse than no exit file.
try { fs.unlinkSync(EXIT_FILE); } catch { /* fresh exit file */ }
persist(true);

log(`${C.b}pool start${C.r} run=${RUN_ID} ${SIM ? `${C.y}SIMULATED${C.r} ` : ''}stack=${stack.length} requested=${requested} out=${path.relative(ROOT, OUT_DIR)}`);
if (SIM) log(`${C.d}no provider is contacted; simulated verdicts go to ${path.relative(ROOT, OUT_DIR)}${C.r}`);

const controlTimer = setInterval(readControl, 300);
timers.control = controlTimer;
const tickTimer = setInterval(() => {
  recoverOrphans();
  checkReadyTimeouts();
  checkStall();
  if (dirty) persist();
  if (!stopping && effective() > 0 && stack.length > 0) {
    const active = liveWorkers().length;
    if (active === 0) {
      if (state.restarts < RESTART_BUDGET) { state.restarts += 1; spawnWorker('stack has work, no live workers'); }
      else if (!state.restartExhausted) {
        state.restartExhausted = true;
        stopRun(`restart budget exhausted (${RESTART_BUDGET}) and workers keep dying`, 4);
      }
    }
  }
  for (const [pid, w] of workers) {
    if (w.state !== 'idle') continue;
    if (Date.now() < (w.cooldownUntil || 0)) continue;
    assign(pid);
  }
  finishIfDone();
  if (CONSOLE_MODE) draw();
}, 500);
timers.tick = tickTimer;
const consoleTimer = setInterval(() => { if (CONSOLE_MODE) draw(); }, 1000);
timers.console = consoleTimer;

function checkReadyTimeouts() {
  const now = Date.now();
  for (const [pid, w] of workers) {
    if (w.state !== 'starting') continue;
    if (now - (w.forkedAt || now) < READY_TIMEOUT) continue;
    log(`${C.y}worker w${w.id} did not report ready within ${Math.round(READY_TIMEOUT / 1000)}s — killing${C.r}`);
    workers.delete(pid);
    state.restarts += 1;
    try { w.child.kill(); } catch { /* gone */ }
    persist(true);
    if (state.restarts >= RESTART_BUDGET) stopRun(`restart budget exhausted (${RESTART_BUDGET}) before any worker was ready`, 4);
    else applyScale();
  }
}

/**
 * A window that has stopped answering produces no error at all: the call simply never returns. Only
 * absence of progress detects it, and it must be corroborated, because a slow 27B-style call is normal.
 */
function checkStall() {
  if (SIM) return;
  const keys = Object.entries(state.inflight);
  if (!keys.length) return;
  const p95 = percentile(DURATIONS, 0.95) || 0;
  const threshold = Math.max(3 * p95, judgeLib.config().timeoutMs + 60_000);
  const now = Date.now();
  for (const [key, info] of keys) {
    if (now - info.startedAt < threshold) continue;
    const w = workers.get(info.pid);
    if (!w || !judgeLib.pidAlive(info.pid)) continue;       // the death path already owns this
    const silent = !w.lastOutputAt || w.lastOutputAt < info.startedAt;
    if (!silent) continue;
    state.stalls += 1;
    log(`${C.red}stall${C.r}: ${key} in flight ${Math.round((now - info.startedAt) / 1000)}s with no output (threshold ${Math.round(threshold / 1000)}s) — killing w${w.id}, requeueing`);
    ceiling = Math.max(1, Math.min(Number.isFinite(ceiling) ? ceiling : requested, Math.max(1, liveWorkers().length - 1)));
    aimd.decreasedAt = now;
    try { w.child.kill('SIGKILL'); } catch { /* gone */ }
    persist(true);
    return;
  }
}

function recoverOrphans() {
  for (const [key, info] of Object.entries(state.inflight)) {
    if (workers.has(info.pid)) continue;
    delete state.inflight[key];
    const job = taskIndex.get(key);
    if (job) { stack.unshift(job); log(C.y + 'orphan requeued ' + key + ' (worker pid ' + info.pid + ' gone)' + C.r); continue; }
    state.failed.push({ key, error: 'worker vanished while holding the task' });
    log(C.red + 'orphan failed ' + key + ' (worker pid ' + info.pid + ' gone)' + C.r);
  }
}

const initial = stack.length === 0 ? 0 : Math.min(Math.min(effective(), FORK_CAP), stack.length);
for (let i = 0; i < initial; i++) spawnWorker('initial');

if (CONSOLE_MODE) startConsole();

for (const step of schedule) {
  setTimeout(() => {
    log(`${C.c}schedule${C.r} t+${step.at}s: requested ${requested} → ${step.n}`);
    requested = step.n;
    writeControl();
    applyScale();
  }, step.at * 1000);
}

const keyGap = Math.max(0, Number(arg('key-gap', '700')));
if (keyScript.length) {
  keyScript.forEach((raw, i) => {
    const kind = ({ '+': 'add', add: 'add', '-': 'remove', remove: 'remove', '0': 'none', none: 'none', q: 'quit', quit: 'quit' })[raw];
    if (!kind) { log(`${C.y}key script: unknown key "${raw}" ignored${C.r}`); return; }
    setTimeout(() => { log(`${C.d}key script: ${kind}${C.r}`); pressKey(kind); }, 400 + i * keyGap);
  });
}

if (Number.isFinite(runSeconds)) {
  setTimeout(() => {
    log(`${C.y}time limit reached (${runSeconds}s) — draining${C.r}`);
    stopping = true;
    stopReason = 'time limit';
    stopCode = exitCodeFor();
    requested = 0;
    writeControl();
    applyScale();
    finishIfDone();
  }, runSeconds * 1000);
}

process.on('SIGINT', () => { log(`${C.y}SIGINT — draining (current calls finish)${C.r}`); if (!stopping) { stopping = true; stopReason = 'SIGINT'; stopCode = exitCodeFor(); requested = 0; applyScale(); } });
process.on('SIGTERM', () => { log(`${C.y}SIGTERM — draining${C.r}`); if (!stopping) { stopping = true; stopReason = 'SIGTERM'; stopCode = exitCodeFor(); requested = 0; applyScale(); } });
process.on('SIGBREAK', () => { log(`${C.y}SIGBREAK — draining${C.r}`); if (!stopping) { stopping = true; stopReason = 'SIGBREAK'; stopCode = exitCodeFor(); requested = 0; applyScale(); } });
process.on('uncaughtException', (e) => { log(`${C.red}uncaught: ${e && e.message}${C.r}`); shutdown(1); });
process.on('unhandledRejection', (e) => { log(`${C.red}unhandled rejection: ${e && (e.message || e)}${C.r}`); shutdown(1); });
// The exit hook is registered next to the lock, above, so no early exit can leak it.
