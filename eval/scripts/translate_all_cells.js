#!/usr/bin/env node
/**
 * translate_all_cells.js — corpus sweep worker. No judging code is imported, so a worker cannot
 * spend judge allowance by accident.
 *
 * Two ways to run it:
 *   1. Worker mode  — `--worker=local|remote` reads eval/workers.json: host, model tags, concurrency,
 *      family order and this worker's slice. One source of truth, so the slices are disjoint by
 *      construction (a family is either owned whole or split with an explicit tail count).
 *   2. Legacy mode  — no `--worker`; behaves like a single sweep with the flags given on the command
 *      line. Kept so old commands keep working and so a one-off run needs no config edit.
 *
 * Always dry-run first. `--dry-run` prints the plan (families, cells, calls, projected hours from
 * measured timings) and exits without touching the host.
 *
 * Invariants:
 *  - temperature is mandatory and printed; it is the axis that made the first arm unusable
 *  - one string per call; a cell is written whole via tmp+rename before any retry pass
 *  - resumable to the cell: skipped only when the array matches the corpus row for row AND its meta
 *    names the same prompt version and model
 *  - model eviction with a bounded wait at every batch boundary, because Ollama unloads asynchronously
 *  - circuit breaker after three consecutive cell failures
 *
 * Usage:
 *   node eval/scripts/translate_all_cells.js --worker=local  --dry-run --temperature=0
 *   node eval/scripts/translate_all_cells.js --worker=remote --dry-run --temperature=0
 *   node eval/scripts/translate_all_cells.js --worker=remote --execute --confirm=dsv-… --temperature=0
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const { buildTranslationPrompt, PROMPT_VERSION } = require('./lib/translate_prompt');
const { verifySlots } = require('./lib/token_slots');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const CORPUS = path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json');
const WORKERS_FILE = process.argv.find(a => a.startsWith('--workers='))
  ? path.resolve(ROOT, process.argv.find(a => a.startsWith('--workers=')).split('=').slice(1).join('='))
  : path.join(ROOT, 'eval', 'workers.json');
const PROMPT_LIB = path.join(__dirname, 'lib', 'translate_prompt.js');

const HOST_DEFAULT = process.env.OLLAMA_HOST || '192.168.178.41';
const PORT_DEFAULT = parseInt(process.env.OLLAMA_PORT || '11434', 10);

// Legacy-mode family map. Worker mode overrides model tag and concurrency per family.
const FAMILIES = {
  'index-translate-9b': { model: 'index-translate:9b', concurrency: 3 },
  'translategemma-12b': { model: 'translategemma:12b', concurrency: 3 },
  'translategemma-27b': { model: 'translategemma:27b', concurrency: 3 },
  'index-translate-35b': { model: 'index-translate:35b', concurrency: 3 },
};

const CALL_TIMEOUT_MS = 240000;
const STRING_ATTEMPTS = 3;
// A sweep stops after this many consecutive cell failures so a broken model host cannot grind through
// the whole corpus. A targeted retry of already-known-bad cells needs to attempt all of them, so the
// threshold is overridable with --max-consecutive=<n>.
const MAX_CONSECUTIVE_CELL_FAILURES = (() => {
  const hit = process.argv.slice(2).find(a => a.startsWith('--max-consecutive='));
  const n = hit ? parseInt(hit.split('=')[1], 10) : 3;
  return Number.isFinite(n) && n > 0 ? n : 3;
})();
const PILOT_TAGS = ['de', 'hi', 'am'];

const C = { r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', b: '\x1b[1m', red: '\x1b[31m', dim: '\x1b[2m' };

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const hit = argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : dflt;
};

const WORKER_NAME = arg('worker', null);
const workersConfig = (() => {
  if (!WORKER_NAME) return null;
  if (!fs.existsSync(WORKERS_FILE)) {
    console.error(`--worker=${WORKER_NAME} needs ${path.relative(ROOT, WORKERS_FILE)}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(WORKERS_FILE, 'utf8'));
})();
const workerSpec = workersConfig ? workersConfig.workers?.[WORKER_NAME] : null;

// One family label must mean one configuration. `regen-2026-12-01` recorded 226 cells under
// `index-translate-35b`, split between `35b-opt` at concurrency 1 and `35b` at concurrency 3, and the
// label could not say so. Checking this in a standalone script was not a gate: nothing called it.
const blocklistLib = require('./lib/translation_blocklist');
const languageStatusLib = require('./lib/language_status');

function familyConfigConflicts(plan) {
  const seen = new Map();
  for (const worker of Object.values(plan.workers || {})) {
    if (worker.enabled === false) continue;
    for (const f of worker.families || []) {
      if (!seen.has(f.id)) seen.set(f.id, new Map());
      seen.get(f.id).set(`${f.model}@conc=${f.concurrency}`, true);
    }
  }
  return [...seen.entries()].filter(([, configs]) => configs.size > 1)
    .map(([family, configs]) => `${family}: ${[...configs.keys()].join(' vs ')}`);
}
if (workersConfig && !argv.includes('--allow-mixed-family')) {
  const conflicts = familyConfigConflicts(workersConfig);
  if (conflicts.length) {
    console.error(`${C.red}Refusing to run:${C.r} family labels covering more than one configuration.`);
    for (const c of conflicts) console.error(`  ${c}`);
    console.error('Give each configuration its own family id, or give every enabled worker the same model');
    console.error('and concurrency for that family. Override knowingly with --allow-mixed-family.');
    process.exit(1);
  }
}
if (WORKER_NAME && !workerSpec) {
  console.error(`unknown worker "${WORKER_NAME}"; ${WORKERS_FILE} defines: ${Object.keys(workersConfig.workers || {}).join(', ')}`);
  process.exit(1);
}

const RUN_ID = arg('run', workersConfig?.run || 'regen-2026-12-01');
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN_ID);
const OUT_ROOT = path.join(RUN_ROOT, 'translations');
const META_ROOT = path.join(RUN_ROOT, 'meta');
const WORKER_DIR = path.join(RUN_ROOT, 'workers');
const REPORTS = path.join(ROOT, 'eval', 'reports');
const LOG = path.join(REPORTS, `translate_all_${RUN_ID}${WORKER_NAME ? `_${WORKER_NAME}` : ''}.log`);
const PROGRESS = path.join(REPORTS, `translate_all_${RUN_ID}${WORKER_NAME ? `_${WORKER_NAME}` : ''}_progress.log`);
// Per worker: two workers writing one summary file would clobber each other's record.
const SUMMARY = path.join(WORKER_DIR, `${WORKER_NAME || 'single'}.json`);
const CLAIMS = path.join(RUN_ROOT, 'claims');
const CLAIM_TTL_MS = (workersConfig?.claimTtlMinutes || 30) * 60 * 1000;
if (CLAIM_TTL_MS < 5 * 60 * 1000) {
  console.error('claimTtlMinutes below 5 makes a live heavy cell look abandoned; raise it.');
  process.exit(1);
}

const HOST = workerSpec?.host || HOST_DEFAULT;
const PORT = workerSpec?.port || PORT_DEFAULT;

// Directories are created when the run actually starts. A dry run must not mutate the tree: an
// earlier version left an empty run directory behind, which reads like a started run.
function ensureDirs() {
  for (const d of [OUT_ROOT, META_ROOT, WORKER_DIR, CLAIMS, REPORTS]) fs.mkdirSync(d, { recursive: true });
}

// A claim is an atomically created file: O_EXCL makes "create if absent" a single syscall, which is
// the only synchronisation two independent processes need to never translate the same cell.
// Same weights, different tag: index-translate:9b and index-translate:9b-opt are one model with two
// placement profiles, so a cell produced by either is comparable for coverage purposes.
function canonicalTag(model) {
  return String(model || '').replace(/-opt$/, '');
}

function pidAlive(pid) {
  if (!pid || process.platform === 'win32') return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function claimPath(family, tag) {
  return path.join(CLAIMS, family, `${tag}.claim`);
}

function claimCell(job) {
  const file = claimPath(job.family, job.tag);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = JSON.stringify({ worker: WORKER_NAME || 'single', host: `${HOST}:${PORT}`, pid: process.pid, at: new Date().toISOString() });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, body, { flag: 'wx' });
      return true;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      let held = null;
      try { held = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* unreadable: treat as stale */ }
      // The file's mtime is the authority, not the body's `at`: both workers read the same filesystem,
      // so mtime cannot be skewed by either machine's clock, and renewClaim touches it every string.
      // A body timestamp is only a fallback when the file disappeared mid-read.
      let effectiveAge;
      try {
        effectiveAge = Date.now() - fs.statSync(file).mtimeMs;
      } catch {
        effectiveAge = held?.at ? Date.now() - Date.parse(held.at) : Infinity;
      }
      const mine = held?.worker === (WORKER_NAME || 'single');
      const mineDead = mine && held?.host === `${HOST}:${PORT}` && held?.pid && !pidAlive(held.pid);
      // A live claim is never stolen merely because it is old: the holder renews it every string, so age
      // beyond the TTL means the holder stopped writing. Same-worker re-claim needs the TTL too, so a
      // double launch cannot steal its twin's in-flight cell.
      if (effectiveAge > CLAIM_TTL_MS || (mineDead && effectiveAge > 60000)) {
        try { fs.unlinkSync(file); } catch { /* raced */ }
        continue;
      }
      return false;
    }
  }
  return false;
}

// Called after every translated string: the claim's age becomes a heartbeat, so a live cell can never
// be mistaken for an abandoned one no matter how long the model takes.
function renewClaim(job) {
  try {
    fs.writeFileSync(claimPath(job.family, job.tag), JSON.stringify({
      worker: WORKER_NAME || 'single', host: `${HOST}:${PORT}`, pid: process.pid,
      at: new Date().toISOString(), renewedAt: new Date().toISOString(),
    }));
  } catch { /* the TTL will cover it */ }
}

function releaseClaim(job) {
  try { fs.unlinkSync(claimPath(job.family, job.tag)); } catch { /* already gone */ }
}

function staleClaims() {
  const out = [];
  if (!fs.existsSync(CLAIMS)) return out;
  for (const family of fs.readdirSync(CLAIMS)) {
    const dir = path.join(CLAIMS, family);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.claim')) continue;
      const full = path.join(dir, file);
      let held = null;
      try { held = JSON.parse(fs.readFileSync(full, 'utf8')); } catch { /* ignore */ }
      const age = held?.at ? Date.now() - Date.parse(held.at) : Infinity;
      if (age > CLAIM_TTL_MS) out.push(`${family}/${file.replace(/\.claim$/, '')} (${held?.worker || '?'})`);
    }
  }
  return out;
}

// Temperature is not defaulted: it must be stated on every run and is printed in the header.
// num_ctx is pinned: Modelfile parameters survive `raw: true`, so an unpinned context would silently differ
// between tags. 2048 is the value the operator chose for this sweep and is recorded per cell.
const NUM_CTX = 2048;
const OPTIONS = { temperature: null, top_p: 0.9, num_predict: 256, num_ctx: NUM_CTX };
let FORMAT_RETRY = argv.includes('--format-retry');

let LOGGING_ENABLED = true;

function log(line) {
  if (!LOGGING_ENABLED) return;   // a dry run writes nothing, not even a log line
  try {
    fs.mkdirSync(path.dirname(LOG), { recursive: true });
    fs.appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
  } catch { /* logging must never break the sweep */ }
}

function sha256File(p) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } catch { return null; }
}

function fmtDuration(ms) {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}m` : m ? `${m}m${String(sec).padStart(2, '0')}s` : `${sec}s`;
}

function writeAtomic(file, data) {
  // Per-writer temp name: two processes must never share a temp path for the same target.
  const tmp = `${file}.${WORKER_NAME || 'single'}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

// ---------------------------------------------------------------- window
function maybeWindow() {
  if (!argv.includes('--window') || argv.includes('--child-window') || process.platform !== 'win32') return false;
  const title = `LocalizePipe: sweep ${RUN_ID}${WORKER_NAME ? ` [${WORKER_NAME}]` : ''}`;
  const pass = argv.filter(a => a !== '--window' && a !== '--wait').concat('--child-window');
  const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
  const startArgs = ['/c', 'start', `"${title}"`];
  if (argv.includes('--wait')) startArgs.push('/wait');
  startArgs.push('cmd.exe', '/c', `node "${path.resolve(__filename)}" ${quoted}`);
  const child = spawn('cmd.exe', startArgs, {
    stdio: argv.includes('--wait') ? 'inherit' : 'ignore',
    windowsVerbatimArguments: true,
  });
  if (argv.includes('--wait')) { child.on('exit', c => process.exit(c || 0)); return true; }
  child.unref();
  process.exit(0);
}

// ---------------------------------------------------------------- ollama
// Model identity as Ollama reports it: the tag is a name, the digest is the weights.
const MODEL_DIGESTS = new Map();
function modelDigestFor(model) {
  return MODEL_DIGESTS.get(model) || null;
}
async function recordModelDigests(models) {
  for (const model of models) {
    if (MODEL_DIGESTS.has(model)) continue;
    try {
      const info = await api('POST', '/api/show', { model }, 15000);
      MODEL_DIGESTS.set(model, (info && (info.digest || info.modelfile_digest)) || null);
    } catch {
      MODEL_DIGESTS.set(model, null);
    }
  }
}

function api(method, p, body, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: HOST, port: PORT, path: p, method, timeout,
      headers: payload ? { 'Content-Type': 'application/json' } : {},
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error(`timeout after ${timeout}ms`)); });
    if (payload) req.write(payload);
    req.end();
  });
}

async function ps() {
  try { return (await api('GET', '/api/ps', null, 8000)).models || []; } catch { return null; }
}

async function evictAll() {
  const loaded = await ps();
  if (!loaded) return false;
  for (const m of loaded) {
    try { await api('POST', '/api/generate', { model: m.name, keep_alive: '0s' }, 15000); } catch { /* already gone */ }
  }
  return true;
}

async function assertEmptyVram(label) {
  if (!(await evictAll())) { console.log(`${C.red}cannot reach ${HOST}:${PORT}${C.r}`); return false; }
  // A model that just returned "token repeat limit reached" is still finishing that runaway
  // generation on the host, so eviction can take well over 30 s. Giving up at 30 s aborted a whole
  // sweep at a family change, so the window is explicit and overridable (--vram-wait=<seconds>).
  const waitSeconds = (() => {
    const hit = process.argv.slice(2).find(a => a.startsWith('--vram-wait='));
    const n = hit ? parseInt(hit.split('=')[1], 10) : 120;
    return Number.isFinite(n) && n > 0 ? n : 120;
  })();
  const attempts = Math.ceil(waitSeconds / 2);
  for (let i = 0; i < attempts; i++) {
    const left = await ps();
    if (left && left.length === 0) return true;
    if (i === 0) console.log(`${C.y}${label}: waiting for ${left ? left.map(m => m.name).join(', ') : 'host'} to unload${C.r}`);
    await new Promise(r => setTimeout(r, 2000));
  }
  const left = await ps();
  if (left && left.length) {
    console.log(`${C.red}${label}: still resident after ${waitSeconds} s: ${left.map(m => m.name).join(', ')}${C.r}`);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------- text
function normalize(raw, source) {
  if (!raw) return '';
  let c = String(raw);
  if (c.includes('</think>')) c = c.split('</think>').pop();
  c = c.replace(/^<think>[\s\S]*?<\/think>/i, '').trim();
  c = c.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (!source.trimEnd().endsWith('.') && c.endsWith('.') && !c.endsWith('...')) c = c.slice(0, -1).trim();
  return c;
}

async function translateOne(model, prompt) {
  let lastErr = null;
  for (let attempt = 1; attempt <= STRING_ATTEMPTS; attempt++) {
    try {
      const res = await api('POST', '/api/generate', {
        // `raw: true` sends these bytes as the whole conversation. Without it Ollama templates the
        // hand-built ChatML as a *user* message, so the system turn never existed and the placement
        // sentence ended up back in the user turn — the exact failure v4 was written to remove.
        model, prompt, raw: true, stream: false, keep_alive: '5m', options: OPTIONS,
      }, CALL_TIMEOUT_MS);
      if (res && typeof res.response === 'string') return res.response;
      lastErr = new Error(res && res.error ? String(res.error).slice(0, 120) : 'empty response');
    } catch (e) {
      lastErr = e;
    }
    if (attempt < STRING_ATTEMPTS) await new Promise(r => setTimeout(r, 1000 * attempt));
  }
  throw lastErr || new Error('translation failed');
}

// ---------------------------------------------------------------- cell state
const state = { startedAt: new Date().toISOString(), families: {}, failedCells: [], conflicts: [] };

function isComplete(transPath, metaPath, model, corpus) {
  try {
    const arr = JSON.parse(fs.readFileSync(transPath, 'utf8'));
    if (!Array.isArray(arr) || arr.length !== corpus.length) return false;
    for (let i = 0; i < corpus.length; i++) {
      const t = arr[i];
      if (!t || t.id !== corpus[i].id || t.source_text !== corpus[i].text) return false;
      if (!String(t.normalized_translation || '').trim()) return false;
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return meta.promptVersion === PROMPT_VERSION && meta.model === model;
  } catch {
    return false;
  }
}

async function translateCell(job, corpus, progress, onString) {
  const { family, model, tag, name, directive, concurrency } = job;
  // Recorded before the first cell is written, so the meta can name the weights and not only the tag.
  if (!MODEL_DIGESTS.has(model)) await recordModelDigests([model]);
  const t0 = Date.now();
  const results = new Array(corpus.length);
  let cursor = 0;

  async function worker() {
    for (;;) {
      const i = cursor++;
      if (i >= corpus.length) return;
      const item = corpus[i];
      const prompt = buildTranslationPrompt({
        modelId: model, text: item.text, name, tag, directive, context: item.context,
      });
      let raw = await translateOne(model, prompt);
      let norm = normalize(raw, item.text);
      // An empty translation is a failed string, not a finished one. The completeness gate
      // (`isComplete`, `check_run_coverage.js`) requires every row's normalized_translation to be
      // non-empty, so writing a cell that has an empty row makes it permanently invalid while the
      // cell still reports "ok": every later run re-translates all 44 strings and lands in exactly
      // the same invalid file. Re-ask for the string a bounded number of times, then fail the cell
      // with the offending id instead of pretending it is done.
      for (let extra = 1; !norm.trim() && extra <= STRING_ATTEMPTS; extra++) {
        raw = await translateOne(model, prompt);
        norm = normalize(raw, item.text);
      }
      if (!norm.trim()) {
        throw new Error(`empty translation for string "${item.id}" (source ${JSON.stringify(String(item.text).slice(0, 40))}) from ${model}`);
      }
      results[i] = {
        id: item.id, source_text: item.text, context: item.context,
        raw_translation: raw, normalized_translation: norm,
        // Recorded, not reconstructed: the prompt for this row, by hash and by delivery mode.
        prompt_sha256: crypto.createHash('sha256').update(prompt, 'utf8').digest('hex'),
        delivery: 'raw',
        // The name the prompt actually used, and where it came from: dataset, ICU, or the override table.
        language_name_resolved: name,
        language_name_source: job.languageSource || null,
      };
      progress.done++;
      if (onString) onString();
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, () => worker()));

  const transPath = path.join(OUT_ROOT, family, `${tag}.json`);
  const metaPath = path.join(META_ROOT, family, `${tag}.json`);
  fs.mkdirSync(path.dirname(transPath), { recursive: true });
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  writeAtomic(transPath, JSON.stringify(results, null, 2));

  const retries = [];
  if (FORMAT_RETRY) {
    for (let i = 0; i < results.length; i++) {
      const t = results[i];
      if (verifySlots(t.source_text, t.normalized_translation).ok) continue;
      const item = corpus[i];
      const prompt = buildTranslationPrompt({
        modelId: model, text: item.text, name, tag, directive, context: item.context,
      });
      let kept = false;
      try {
        const raw = await translateOne(model, prompt);
        const candidate = normalize(raw, item.text);
        if (verifySlots(item.text, candidate).ok) {
          results[i] = {
            id: item.id, source_text: item.text, context: item.context,
            raw_translation: raw, normalized_translation: candidate,
          };
          kept = true;
        }
      } catch { /* keep the original */ }
      retries.push({ id: item.id, kept });
    }
  }

  const slotLeft = [];
  for (const t of results) {
    const v = verifySlots(t.source_text, t.normalized_translation);
    if (!v.ok) slotLeft.push({ id: t.id, issues: v.issues.map(i => i.type) });
  }

  const seconds = (Date.now() - t0) / 1000;
  if (retries.some(r => r.kept)) writeAtomic(transPath, JSON.stringify(results, null, 2));

  writeAtomic(metaPath, JSON.stringify({
    runId: RUN_ID,
    worker: WORKER_NAME || 'single',
    family, model, tag,
    host: `${HOST}:${PORT}`,
    language: name,
    languageNameSource: job.languageSource || null,
    // The resolver is ICU's data, not ours: two Node versions can name the same tag differently, which
    // would make a later re-render disagree for a reason that has nothing to do with the run.
    nodeVersion: process.version,
    icuVersion: process.versions.icu || null,
    modelDigest: modelDigestFor(model),
    promptVersion: PROMPT_VERSION,
    promptBuilderSha256: sha256File(PROMPT_LIB),
    delivery: 'raw',
    context: 'sent',
    directiveSha256: directive ? crypto.createHash('sha256').update(directive, 'utf8').digest('hex') : null,
    directiveWords: directive ? directive.trim().split(/\s+/).filter(Boolean).length : 0,
    options: OPTIONS,
    keepAlive: '5m',
    concurrency,
    callTimeoutMs: CALL_TIMEOUT_MS,
    strings: results.length,
    seconds: +seconds.toFixed(1),
    secondsPerString: +(seconds / Math.max(1, results.length)).toFixed(2),
    formatRetryEnabled: FORMAT_RETRY,
    formatRetriesAttempted: retries.length,
    formatRetriesKept: retries.filter(r => r.kept).length,
    slotIssuesAfter: slotLeft,
    finishedAt: new Date().toISOString(),
  }, null, 2));

  return { seconds, slotLeft, retries: retries.filter(r => r.kept).length };
}

// ---------------------------------------------------------------- planning
/**
 * Builds this worker's queue. With a workers.json, the family list and the split map decide the
 * slice: for a split family, the named worker takes `count` cells from the named end and everyone
 * else takes the remainder from the other end. Without the map, a worker takes the whole family.
 */
function buildQueue(cells, familyOrder) {
  // One deterministic order for both workers. The only difference between them is which end they
  // start from, so they cannot disagree about what "the next cell" is.
  const famIdx = f => familyOrder.indexOf(f);
  return cells.slice().sort((a, b) => {
    const fa = famIdx(a.family), fb = famIdx(b.family);
    if (fa !== fb) return fa - fb;
    return a.tag.localeCompare(b.tag);
  });
}

// ---------------------------------------------------------------- main
async function main() {
  if (maybeWindow()) return;

  // Every complete line also lands in the log; carriage-return repaints are dropped.
  {
    const realWrite = process.stdout.write.bind(process.stdout);
    let buf = '';
    process.stdout.write = (chunk, enc, cb) => {
      try {
        buf += String(chunk);
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.trim() && LOGGING_ENABLED) {
            try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, line + '\n'); } catch { /* ignore */ }
          }
        }
        if (buf.includes('\r')) buf = buf.slice(buf.lastIndexOf('\r') + 1);
      } catch { /* logging must never break the sweep */ }
      return realWrite(chunk, enc, cb);
    };
  }

  const dryRun = argv.includes('--dry-run');
  if (dryRun) LOGGING_ENABLED = false;
  const confirm = arg('confirm', null);

  const tempArg = arg('temperature', null);
  if (tempArg === null) {
    console.error(`${C.red}Refusing to run without --temperature.${C.r} It is the axis that made the first arm unusable; state it explicitly (e.g. --temperature=0).`);
    process.exit(1);
  }
  const temperature = Number(tempArg);
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    console.error(`${C.red}Refusing to run:${C.r} --temperature=${tempArg} is not a number between 0 and 2.`);
    process.exit(1);
  }
  OPTIONS.temperature = temperature;

  const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const corpus = JSON.parse(fs.readFileSync(CORPUS, 'utf8'));

  // Worker config: model tags and concurrency per family, family order.
  let familyOrder;
  if (workerSpec) {
    familyOrder = workerSpec.families.map(f => f.id);
    // A worker spec describes the whole machine; `--families` lets an operator run one family at a time
    // without editing that file. Without this, a VRAM abort at a family change took the remaining
    // families with it and a night run could not be finished.
    const only = arg('families', null);
    if (only) {
      const wanted = only.split(',').map(x => x.trim()).filter(Boolean);
      const unknown = wanted.filter(f => !familyOrder.includes(f));
      if (unknown.length) { console.error(`unknown family for this worker: ${unknown.join(', ')}; it has ${familyOrder.join(', ')}`); process.exit(1); }
      familyOrder = familyOrder.filter(f => wanted.includes(f));
    }
    for (const f of workerSpec.families) {
      if (!FAMILIES[f.id]) { console.error(`worker ${WORKER_NAME}: unknown family ${f.id}`); process.exit(1); }
      if (f.model) FAMILIES[f.id].model = f.model;
      if (f.concurrency) FAMILIES[f.id].concurrency = f.concurrency;
    }
  } else {
    const familiesArg = arg('families', null);
    familyOrder = familiesArg ? familiesArg.split(',').map(s => s.trim()).filter(Boolean) : Object.keys(FAMILIES);
    for (const f of familyOrder) {
      if (!FAMILIES[f]) { console.error(`unknown family ${f}; known: ${Object.keys(FAMILIES).join(', ')}`); process.exit(1); }
    }
  }
  if (!workerSpec && arg('concurrency', null)) {
    for (const f of familyOrder) FAMILIES[f].concurrency = parseInt(arg('concurrency', '0'), 10);
  }

  const tagsArg = arg('tags', null);
  const tagFilter = tagsArg ? new Set(tagsArg.split(',').map(s => s.trim()).filter(Boolean)) : null;
  const limit = parseInt(arg('limit', '0'), 10) || Infinity;

  if (corpus.length !== 44) { console.error(`corpus has ${corpus.length} strings, expected 44`); process.exit(1); }
  const noContext = corpus.filter(i => !String(i.context || '').trim());
  if (noContext.length) { console.error(`corpus strings without context: ${noContext.map(i => i.id).join(', ')}`); process.exit(1); }
  const corpusSha = sha256File(CORPUS);

  // Cells this worker may consider: its families, the non-source languages, its own slice.
  const cells = [];
  let sourceSkipped = 0;
  for (const [tag, lang] of Object.entries(ds.languages)) {
    if (lang.isSource) { sourceSkipped++; continue; }
    if (tagFilter && !tagFilter.has(tag)) continue;
    for (const family of familyOrder) {
      if (!lang.cells || !lang.cells[family]) continue;
      // Not `lang.displayName`: for 112 languages that is the tag itself, so the meta would claim the
      // prompt said "ja" while the prompt said "Japanese" — and the audit's name check became vacuous.
      const resolved = require('./lib/language_names').resolveLanguageName(tag, lang.displayName);
      cells.push({
        tag, name: resolved.name, languageSource: resolved.source, family,
        model: FAMILIES[family].model,
        concurrency: FAMILIES[family].concurrency,
        directive: String(lang.suppliedDirective || '').trim(),
      });
    }
  }

  if (workersConfig?.temperature != null && Number(workersConfig.temperature) !== temperature) {
    console.error(`${C.red}Refusing to run:${C.r} --temperature=${temperature} contradicts workers.json (${workersConfig.temperature}).`);
    process.exit(1);
  }
  if (workerSpec) {
    if (!workerSpec.direction) {
      console.error(`${C.red}worker "${WORKER_NAME}" has no direction in ${path.relative(ROOT, WORKERS_FILE)}; say "start" or "end".${C.r}`);
      process.exit(1);
    }
    // The two fronts only work if both workers agree on the queue and sit at opposite ends of it.
    for (const [name, spec] of Object.entries(workersConfig.workers || {})) {
      if (name === WORKER_NAME || spec.enabled === false) continue;
      const peer = (spec.families || []).map(f => f.id).join(',');
      if (peer !== familyOrder.join(',')) {
        console.error(`${C.red}Refusing to run:${C.r} worker "${name}" lists families [${peer}] but "${WORKER_NAME}" lists [${familyOrder.join(',')}]. The two fronts would not share one queue.`);
        process.exit(1);
      }
      if (spec.direction === workerSpec.direction) {
        console.error(`${C.red}Refusing to run:${C.r} workers "${name}" and "${WORKER_NAME}" both walk from the ${spec.direction}. They would race from the same end.`);
        process.exit(1);
      }
    }
  }

  // A blocklisted (model, language) pair is skipped before claims, retries, --limit and failure accounting: the point
  // of the list is that no GPU time is spent, and that a skip is never mistaken for a failure or a pass. A completed
  // cell is kept regardless, because existing evidence is never deleted by a scheduling policy.
  // A language marked non-working is excluded from runs by policy, not by a rule inference: the acceptance rule
  // decides what ships, and this file records that the language does not ship at all.
  const languageStatus = arg('ignore-language-status', null) ? null : languageStatusLib.load();
  let blocklist = null;
  let blockedSkipped = [];
  let allowBlocked = new Set();
  if (!arg('ignore-blocklist', null)) {
    blocklist = blocklistLib.load(arg('blocklist', blocklistLib.DEFAULT_FILE));
    allowBlocked = blocklistLib.parseOverrides(arg('allow-blocked', null));
    const blockedCells = [];
    for (const cell of cells) {
      if (languageStatus && languageStatusLib.isExcluded(languageStatus, cell.tag)) continue;
      if (blocklist.classify(cell.family, cell.tag, allowBlocked) !== 'blocked') continue;
      const complete = isComplete(
        path.join(OUT_ROOT, cell.family, `${cell.tag}.json`),
        path.join(META_ROOT, cell.family, `${cell.tag}.json`),
        cell.model, corpus,
      );
      if (complete) continue;          // reuse what exists: a block stops new work, not old evidence
      blockedCells.push(cell);
    }
    const partition = blocklist.partition(blockedCells, allowBlocked);
    blockedSkipped = partition.skipped;
    const blockedKeys = new Set(blockedSkipped.map(c => `${c.family}\u0000${c.tag}`));
    for (let i = cells.length - 1; i >= 0; i--) {
      if (blockedKeys.has(`${cells[i].family}\u0000${cells[i].tag}`)) cells.splice(i, 1);
    }
  }

  const ordered = buildQueue(cells, familyOrder);
  const direction = workerSpec.direction;
  const queue = (direction === 'end' ? ordered.slice().reverse() : ordered)
    .slice(0, limit === Infinity ? undefined : limit);

  const totalCalls = queue.length * corpus.length;
  const pending = queue.filter(j => !isComplete(
    path.join(OUT_ROOT, j.family, `${j.tag}.json`),
    path.join(META_ROOT, j.family, `${j.tag}.json`),
    j.model, corpus,
  ));

  console.log(`${C.b}LocalizePipe sweep${C.r}  worker=${WORKER_NAME || 'single'}  run=${RUN_ID}  prompt=${PROMPT_VERSION}  temperature=${OPTIONS.temperature}`);
  console.log(`Host: ${HOST}:${PORT}   out: ${path.relative(ROOT, OUT_ROOT)}   meta: ${path.relative(ROOT, META_ROOT)}`);
  console.log(`Source languages skipped: ${sourceSkipped} (en)   aliases included: in, iw, ji`);
  console.log(`Direction: ${direction === 'end' ? 'from the back (heaviest family first)' : 'from the front (lightest family first)'}`);
  for (const f of familyOrder) {
    const all = queue.filter(q => q.family === f).length;
    const done = queue.filter(q => q.family === f && isComplete(
      path.join(OUT_ROOT, f, `${q.tag}.json`), path.join(META_ROOT, f, `${q.tag}.json`), q.model, corpus)).length;
    console.log(`  ${f.padEnd(20)} ${String(all).padStart(3)} cells  model=${FAMILIES[f].model.padEnd(24)} conc=${FAMILIES[f].concurrency}  done=${done}`);
  }
  const open = staleClaims();
  if (open.length) console.log(`${C.y}stale claims (older than ${CLAIM_TTL_MS / 60000} min, will be taken over): ${open.length}${C.r}`);
  console.log(`This worker: ${queue.length} cells, ${totalCalls} calls, ${pending.length} still to translate`);
  if (blockedSkipped.length) {
    const avoided = blockedSkipped.length * corpus.length;
    console.log(`${C.y}Blocklisted pairs skipped: ${blockedSkipped.length} cells, ${avoided} calls avoided${C.r}`);
    for (const c of blockedSkipped) console.log(`  ${c.family} x ${c.tag}  — ${c.reason || 'no usable output in every recorded generation'}`);
    if (allowBlocked.size) console.log(`  overrides in force: ${[...allowBlocked].join(', ')}`);
  }
  log(`worker=${WORKER_NAME || 'single'} start host=${HOST}:${PORT} temperature=${OPTIONS.temperature} cells=${queue.length} pending=${pending.length} corpus=${corpusSha}`);

  if (dryRun) {
    // Projection from this host's own measured timings, if it has any.
    const byFamily = {};
    for (const f of familyOrder) {
      const dir = path.join(META_ROOT, f);
      if (!fs.existsSync(dir)) continue;
      let seconds = 0, strings = 0, cellsSeen = 0;
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.json')) continue;
        try {
          const m = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
          if (!m.seconds || m.host !== `${HOST}:${PORT}`) continue;
          seconds += m.seconds; strings += m.strings || 0; cellsSeen++;
        } catch { /* ignore */ }
      }
      if (cellsSeen) byFamily[f] = { cellsSeen, perString: seconds / Math.max(1, strings) };
    }
    let projected = 0, unknown = 0;
    for (const f of familyOrder) {
      const todo = pending.filter(q => q.family === f).length;
      const t = byFamily[f];
      if (!t) { unknown += todo; continue; }
      projected += t.perString * corpus.length * todo;
    }
    console.log(`${C.dim}dry run — nothing translated, no host call.${C.r}`);
    for (const [f, t] of Object.entries(byFamily)) console.log(`  measured on this host: ${f} ${t.perString.toFixed(2)} s/string over ${t.cellsSeen} cell(s)`);
    console.log(`  projected: ${(projected / 3600).toFixed(1)} h for ${pending.length - unknown} cells${unknown ? `, ${unknown} cells have no timing on this host yet` : ''}`);
    return;
  }

  if (!argv.includes('--execute') || !confirm) {
    console.error(`${C.red}Refusing to run.${C.r} This spends GPU time.`);
    console.error(`Re-invoke with:  --execute --confirm=${ds.datasetVersion} --temperature=${OPTIONS.temperature}`);
    process.exit(1);
  }
  if (confirm !== ds.datasetVersion) {
    console.error(`${C.red}Refusing to run.${C.r} --confirm=${confirm} does not match dataset ${ds.datasetVersion}.`);
    process.exit(1);
  }
  if (workerSpec && workerSpec.enabled === false) {
    console.error(`${C.red}Worker "${WORKER_NAME}" is disabled in ${path.relative(ROOT, WORKERS_FILE)}.${C.r}`);
    process.exit(1);
  }

  // Every gate has passed: only now does the run touch the tree.
  ensureDirs();

  // Pre-flight: only the models this worker will actually load.
  const tagsResponse = await api('GET', '/api/tags', null, 15000).catch(e => ({ error: e.message }));
  if (tagsResponse.error) { console.error(`cannot reach ${HOST}:${PORT} — ${tagsResponse.error}`); process.exit(1); }
  const installed = new Set((tagsResponse.models || []).map(m => m.name));
  const wanted = [...new Set(familyOrder.map(f => FAMILIES[f].model))];
  const missing = wanted.filter(m => !installed.has(m));
  if (missing.length) { console.error(`models not installed on ${HOST}: ${missing.join(', ')}`); process.exit(1); }

  if (!(await assertEmptyVram('pre-flight'))) {
    console.error(`${C.red}Refusing to start with a model resident.${C.r}`);
    process.exit(1);
  }

  const ollamaVersion = (await api('GET', '/api/version', null, 10000).catch(() => ({}))).version || null;
  let gitCommit = null;
  try { gitCommit = execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { /* not a repo */ }

  const progress = { done: 0, total: totalCalls };
  let cellsDone = 0, cellsSkipped = 0, cellsFailed = 0, consecutiveFailures = 0;
  // Peer accounting: 'held' is a cell another worker currently owns, 'peerDone' is one it already
  // produced under its own tag. Both used to be invisible, which made a healthy run look broken.
  let cellsPeerDone = 0, cellsHeld = 0;
  const sweepStart = Date.now();

  // One queue, one pointer. The worker takes the next cell it can claim and stops when the queue is
  // exhausted — which is the point where the two fronts meet. No family ownership, no waiting.
  let currentFamily = null;
  let position = 0;

  for (const job of queue) {
    position++;
    const family = job.family;
    const fam = state.families[family] ||= { cells: 0, done: 0, skipped: 0, failed: 0, seconds: 0, strings: 0, slotIssues: 0, formatRetries: 0, perCell: [] };
    fam.cells++;
    const transPath = path.join(OUT_ROOT, family, `${job.tag}.json`);
    const metaPath = path.join(META_ROOT, family, `${job.tag}.json`);

    // Peer output under a different tag of the SAME base model (-opt vs base) is finished work, not a
    // conflict: the weights and the template are identical, only placement parameters differ. A cell
    // written by a genuinely different model is a conflict and is left alone.
    if (fs.existsSync(metaPath)) {
      let prev = null;
      try { prev = JSON.parse(fs.readFileSync(metaPath, 'utf8')); } catch { /* unreadable: not translated */ }
      if (prev && prev.model) {
        const sameBase = canonicalTag(prev.model) === canonicalTag(job.model);
        if (!sameBase) {
          state.conflicts.push({ family, tag: job.tag, have: prev.model, want: job.model });
          process.stdout.write(`\r\x1b[K${C.y}[${family}] ${job.tag} conflict: ${prev.model} wrote this cell, not overwriting with ${job.model}${C.r}\n`);
          continue;
        }
        if (prev.model !== job.model && isComplete(transPath, metaPath, prev.model, corpus)) {
          cellsPeerDone++; fam.skipped++;
          continue;
        }
      }
    }

    if (isComplete(transPath, metaPath, job.model, corpus)) { cellsSkipped++; fam.skipped++; continue; }

    // Claiming can fail for reasons other than a peer (a Windows file lock, a full disk). That must not
    // end the run with no summary.
    let claimed = false;
    try {
      claimed = claimCell(job);
    } catch (err) {
      log(`claim failed ${family}/${job.tag}: ${String(err.message).slice(0, 120)}`);
      continue;
    }
    if (!claimed) { cellsHeld++; continue; }

    try {
      if (currentFamily !== family) {
        if (currentFamily) {
          const prevFam = state.families[currentFamily];
          if (prevFam) {
            const meanPerString = (prevFam.seconds / Math.max(1, prevFam.strings)).toFixed(2);
            console.log(`\n${C.b}${currentFamily}${C.r} done ${prevFam.done}, skipped ${prevFam.skipped}, failed ${prevFam.failed} | ${meanPerString}s/string`);
            log(`family end ${currentFamily} done=${prevFam.done} skipped=${prevFam.skipped} failed=${prevFam.failed} secPerString=${meanPerString}`);
          }
          // One eviction per family change: the previous model is still resident.
          if (!(await assertEmptyVram(`after ${currentFamily}`))) {
            console.error(`${C.red}could not free VRAM after ${currentFamily}; aborting to protect the measurements.${C.r}`);
            break;
          }
        }
        console.log(`\n${C.c}=== ${FAMILIES[family].model} — ${queue.filter(q => q.family === family).length} cells in this family ===${C.r}`);
        log(`family start ${family} direction=${direction}`);
        currentFamily = family;
      }

      const pct = ((position / queue.length) * 100).toFixed(1);
      const sinceStart = Date.now() - sweepStart;
      const settled = cellsDone + cellsSkipped + cellsPeerDone + cellsHeld + cellsFailed;
      const eta = settled > 0 ? (sinceStart / settled) * (queue.length - settled) : 0;
      process.stdout.write(`\r\x1b[K${C.c}[${family} ${job.tag}] translating ${progress.done}/${progress.total} strings  |  ${cellsDone} done, ${cellsPeerDone + cellsSkipped} already, ${cellsHeld} peer-held, ${cellsFailed} failed  |  ${fmtDuration(sinceStart)}, eta ${fmtDuration(eta)}${C.r}`);

      const res = await translateCell(job, corpus, progress, () => renewClaim(job));
      cellsDone++; fam.done++; consecutiveFailures = 0;
      fam.seconds += res.seconds; fam.strings += corpus.length;
      fam.slotIssues += res.slotLeft.length; fam.formatRetries += res.retries;
      fam.perCell.push({ tag: job.tag, seconds: +res.seconds.toFixed(1), slotIssues: res.slotLeft.length });
      process.stdout.write(`\r\x1b[K${C.g}[${family} ${job.tag}] ok${C.r} ${corpus.length} strings ${C.dim}${res.seconds.toFixed(0)}s (${(res.seconds / corpus.length).toFixed(2)}s/str) slots=${res.slotLeft.length}  |  ${cellsDone} done, ${cellsPeerDone + cellsSkipped} already, ${cellsHeld} peer-held, ${cellsFailed} failed  |  ${fmtDuration(sinceStart)}, eta ${fmtDuration(eta)}${C.r}\n`);
      fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${family}/${job.tag} ok ${corpus.length} ${res.seconds.toFixed(1)}s slots=${res.slotLeft.length}\n`);
    } catch (err) {
      cellsFailed++; fam.failed++; consecutiveFailures++;
      state.failedCells.push({ family, tag: job.tag, error: String(err.message).slice(0, 160) });
      process.stdout.write(`\r\x1b[K${C.red}[${family} ${job.tag}] FAILED ${String(err.message).slice(0, 70)}${C.r}\n`);
      fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${family}/${job.tag} FAILED ${String(err.message).slice(0, 160)}\n`);
      if (consecutiveFailures >= MAX_CONSECUTIVE_CELL_FAILURES) {
        console.log(`\n${C.y}${consecutiveFailures} consecutive cell failures — stopping cleanly.${C.r}`);
        log(`circuit breaker after ${consecutiveFailures} failures at ${family}/${job.tag}`);
        // process.exit does not run finally blocks, so the claim is released explicitly first.
        releaseClaim(job);
        await assertEmptyVram('circuit breaker');
        writeSummary({ ds, corpusSha, ollamaVersion, gitCommit, queue, cellsDone, cellsSkipped, cellsPeerDone, cellsHeld, cellsFailed, progress, sweepStart, aborted: true });
        process.exit(3);
      }
    } finally {
      releaseClaim(job);
    }
  }

  if (currentFamily) {
    const lastFam = state.families[currentFamily];
    if (lastFam) {
      const meanPerString = (lastFam.seconds / Math.max(1, lastFam.strings)).toFixed(2);
      console.log(`\n${C.b}${currentFamily}${C.r} done ${lastFam.done}, skipped ${lastFam.skipped}, failed ${lastFam.failed} | ${meanPerString}s/string`);
      log(`family end ${currentFamily} done=${lastFam.done} skipped=${lastFam.skipped} failed=${lastFam.failed} secPerString=${meanPerString}`);
    }
    await assertEmptyVram(`after ${currentFamily}`);
  }

  // Retry pass: the same protocol applies — claim, re-check that nobody else wrote the cell meanwhile,
  // and group by family so a model is not swapped without an eviction.
  if (state.failedCells.length) {
    console.log(`\n${C.y}Retrying ${state.failedCells.length} failed cell(s) once.${C.r}`);
    const byFamily = new Map();
    for (const f of state.failedCells) {
      if (!byFamily.has(f.family)) byFamily.set(f.family, []);
      byFamily.get(f.family).push(f);
    }
    for (const [family, entries] of byFamily) {
      await assertEmptyVram(`before retry ${family}`);
      for (const f of entries) {
        const job = queue.find(c => c.family === family && c.tag === f.tag);
        if (!job) continue;
        const metaPath = path.join(META_ROOT, family, `${job.tag}.json`);
        const transPath = path.join(OUT_ROOT, family, `${job.tag}.json`);
        let prev = null;
        try { prev = JSON.parse(fs.readFileSync(metaPath, 'utf8')); } catch { /* none */ }
        if (prev && prev.model && canonicalTag(prev.model) !== canonicalTag(job.model)) continue;
        if (prev && prev.model && isComplete(transPath, metaPath, prev.model, corpus)) {
          state.failedCells = state.failedCells.filter(x => x !== f);
          cellsFailed--;
          continue;
        }
        let claimed = false;
        try { claimed = claimCell(job); } catch { /* leave it for the next run */ }
        if (!claimed) continue;
        try {
          const res = await translateCell(job, corpus, progress, () => renewClaim(job));
          cellsFailed--; cellsDone++;
          const fam = state.families[family];
          if (fam) { fam.failed--; fam.done++; fam.seconds += res.seconds; fam.strings += corpus.length; }
          state.failedCells = state.failedCells.filter(x => x !== f);
          console.log(`  ${C.g}${family}/${f.tag} recovered${C.r}`);
        } catch (err) {
          console.log(`  ${C.red}${family}/${f.tag} still failing: ${String(err.message).slice(0, 80)}${C.r}`);
        } finally {
          releaseClaim(job);
        }
      }
    }
    await assertEmptyVram('after retries');
  }

  // Coverage is reported against the whole corpus: a worker that finishes its own work while the other
  // is stopped must not look like success.
  let expected = 0;
  for (const lang of Object.values(ds.languages)) {
    if (lang.isSource) continue;
    for (const f of Object.keys(FAMILIES)) if (lang.cells && lang.cells[f]) expected++;
  }
  let complete = 0;
  for (const f of Object.keys(FAMILIES)) {
    const dir = path.join(OUT_ROOT, f);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      const tag = file.replace(/\.json$/, '');
      const meta = path.join(META_ROOT, f, file);
      let model = FAMILIES[f].model;
      try { model = JSON.parse(fs.readFileSync(meta, 'utf8')).model || model; } catch { /* keep base tag */ }
      if (isComplete(path.join(dir, file), meta, model, corpus)) complete++;
    }
  }
  console.log(`\n${C.b}Corpus coverage${C.r} ${complete}/${expected} cells complete (${(complete / expected * 100).toFixed(1)}%)`);
  if (state.conflicts.length) console.log(`${C.y}${state.conflicts.length} cell(s) left untouched: another model wrote them.${C.r}`);

  await assertEmptyVram('final');
  writeSummary({ ds, corpusSha, ollamaVersion, gitCommit, queue, cellsDone, cellsSkipped, cellsPeerDone, cellsHeld, cellsFailed, progress, sweepStart, aborted: false });

  console.log(`\n${C.b}Sweep finished${C.r} done ${cellsDone}, already complete ${cellsPeerDone + cellsSkipped}, peer-held ${cellsHeld}, failed ${cellsFailed} | ${fmtDuration(Date.now() - sweepStart)}`);
  console.log(`Summary: ${path.relative(ROOT, SUMMARY)}`);
  log(`sweep end done=${cellsDone} skipped=${cellsSkipped} peerDone=${cellsPeerDone} held=${cellsHeld} failed=${cellsFailed}`);
  if (cellsFailed) process.exitCode = 2;
}

function writeSummary(ctx) {
  const { ds, corpusSha, ollamaVersion, gitCommit, queue, cellsDone, cellsSkipped, cellsPeerDone, cellsHeld, cellsFailed, progress, sweepStart, aborted } = ctx;
  // blockedSkipped / blocklist / allowBlocked are read from the enclosing scope by design: the summary must carry the
  // policy snapshot that was actually used, not a value recomputed at exit time.
  writeAtomic(SUMMARY, JSON.stringify({
    runId: RUN_ID,
    worker: WORKER_NAME || 'single',
    host: `${HOST}:${PORT}`,
    promptVersion: PROMPT_VERSION,
    promptBuilderSha256: sha256File(PROMPT_LIB),
    temperature: OPTIONS.temperature,
    datasetVersion: ds.datasetVersion,
    corpusSha256: corpusSha,
    ollamaVersion,
    gitCommit,
    blocklistSha256: blocklist ? blocklist.sha256 : null,
    blocklistRuleVersion: blocklist ? blocklist.ruleVersion : null,
    blocklistAllowedPairs: blocklist ? [...allowBlocked] : [],
    blocklistedCells: blockedSkipped.map(c => ({ family: c.family, tag: c.tag, reason: c.reason })),
    blocklistedCallsAvoided: blockedSkipped.length * corpus.length,
    startedAt: state.startedAt,
    finishedAt: new Date().toISOString(),
    aborted,
    cellsPlanned: queue.length,
    cellsDone, cellsSkipped, cellsFailed,
    cellsPeerDone, cellsHeld,
    failedCells: state.failedCells,
    conflicts: state.conflicts,
    families: state.families,
  }, null, 2));
}

// Claim handling is the one piece of coordination two processes depend on, so it is exported for a
// direct test rather than only exercised through a 44-call translation.
if (require.main === module) {
  main().catch(e => {
    console.error(`${C.red}fatal:${C.r} ${e.message}`);
    try { log(`fatal ${e.message}`); } catch { /* ignore */ }
    process.exit(1);
  });
}

module.exports = { claimCell, releaseClaim, renewClaim, staleClaims, canonicalTag };
