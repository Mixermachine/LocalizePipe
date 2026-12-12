#!/usr/bin/env node
/**
 * run_pending_steered_measurements.js
 *
 * Measures the cells the alpha cannot route without: (tag, model) pairs where the
 * tag ships a steering directive but no measurement exists under that directive.
 * Empty-config tags are NOT included — their shipped configuration is the baseline.
 *
 * - resumable: skips cells whose verdict already exists
 * - visible auto-closing console window (AGENTS.md #1)
 * - one string per Ollama call, keep_alive 5m within a model batch, eviction between models
 * - judge: router-group/gemini-3.8-flash-high:medium, sequential for quota safety
 *
 * Usage:
 *   node run_pending_steered_measurements.js --window --wait
 *   node run_pending_steered_measurements.js --limit=40 --only-red
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const { buildTranslationPrompt } = require('./lib/translate_prompt');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const CORPUS = path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json');
let TRANS_DIR = path.join(ROOT, 'eval', 'steeredshipped_translations');
let VERDICT_DIR = path.join(ROOT, 'eval', 'steeredshipped_verdicts');
const PROGRESS = path.join(ROOT, 'eval', 'reports', 'pending_steered_progress.log');

const HOST = process.env.OLLAMA_HOST || '192.168.178.41';
const PORT = parseInt(process.env.OLLAMA_PORT || '11434', 10);
// Historical verdicts used router-group/gemini-3.8-flash-high; that provider is no
// longer configured. The judge is therefore a required argument so provenance is explicit.
const JUDGE = 'opencode-go/glm-5.3';
const JUDGE_THINKING = 'off';
// `pi` on PATH is a .cmd shim, which shell:false cannot exec. Target the JS
// launcher with node directly: no shell, so a 5.5 KB prompt needs no escaping.
const PI_LAUNCHER = path.join(os.homedir(), '.pi', 'agent', 'bin', 'pi-launcher.js');
const JUDGE_TIMEOUT_MS = 300000; // GLM observed 60-150s per 44-item judgment

const C = { r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', b: '\x1b[1m', red: '\x1b[31m' };

const TAGS = {
  'translategemma-12b': 'translategemma:12b',
  'index-translate-9b': 'index-translate:9b',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b',
};

for (const d of [TRANS_DIR, VERDICT_DIR, path.dirname(PROGRESS)]) fs.mkdirSync(d, { recursive: true });

// ---------------------------------------------------------------- window
function maybeWindow() {
  const args = process.argv.slice(2);
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: pending steered measurements';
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

// ---------------------------------------------------------------- ollama
function api(method, p, body, timeout = 60000) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({ host: HOST, port: PORT, path: p, method, timeout,
      headers: payload ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => {
        try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    if (payload) req.write(payload);
    req.end();
  });
}

async function ps() {
  try { const j = await api('GET', '/api/ps', null, 5000); return j.models || []; } catch { return []; }
}

async function evictAll() {
  const loaded = await ps();
  for (const m of loaded) { try { await api('POST', '/api/generate', { model: m.name, keep_alive: 0 }, 10000); } catch {} }
}

function normalize(raw, source) {
  if (!raw) return '';
  let c = raw;
  if (c.includes('</think>')) c = c.split('</think>').pop();
  c = c.replace(/^<think>[\s\S]*?<\/think>/i, '').trim();
  c = c.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (!source.trimEnd().endsWith('.') && c.endsWith('.') && !c.endsWith('...')) c = c.slice(0, -1).trim();
  return c;
}

// The prompt lives in lib/translate_prompt.js so it can be inspected and tested without a GPU.
// Context is not optional: the artefacts in eval/steeredshipped_translations were translated without
// it, and they are the blind baseline this pipeline is measured against.
function buildPrompt(modelId, text, name, tag, directive, context) {
  return buildTranslationPrompt({ modelId, text, name, tag, directive, context });
}


// ---------------------------------------------------------------- judge
function buildJudge(tag, name, model, directive, translations, slotIssues) {
  // Compact TSV payload: same information, ~40% fewer input tokens.
  const rows = translations.map(t => `${t.id}\t${t.source_text}\t${t.normalized_translation}`).join('\n');
  const slot = slotIssues.length === 0
    ? 'All 44 strings passed deterministic placeholder/token verification.'
    : `WARNING: ${slotIssues.length} strings had deterministic slot corruption:\n` + slotIssues.map(s => `  - ${s.id}: ${s.issues.map(i => i.message).join('; ')}`).join('\n');
  return `You are an expert localization quality judge for ${name} (${tag}).
Evaluation Model: ${model}
Shipped Steering Directive: "${directive}"

DETERMINISTIC SLOT REPORT:
${slot}

RUBRIC (0-10 each): lexical_ui_naturalness, grammar_morphology, script_fidelity, placeholder_markup_integrity.
Score the four dimensions only. Overall score, tier and knockout are computed downstream from your dimension scores — do not compute or report them.
For every defect you count, cite the offending string id.

TRANSLATIONS (TSV: id<TAB>source<TAB>target):
${rows}

DO NOT REASON. Answer instantly.

Respond with ONLY valid JSON:
{"target_tag":"${tag}","scores":{"lexical_ui_naturalness":n,"grammar_morphology":n,"script_fidelity":n,"placeholder_markup_integrity":n},"defects":[{"id":"...","dimension":"...","issue":"..."}],"summary_notes":"..."}`;
}

// Tier and knockout are functions of the dimension scores, not judgments in their
// own right. The model's self-classification flapped (ACCEPTABLE -> NOT_RECOMMENDED
// on identical input), so classification is done here and its claims are discarded.
const DIMENSIONS = ['lexical_ui_naturalness', 'grammar_morphology', 'script_fidelity', 'placeholder_markup_integrity'];

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function deriveOutcome(scores) {
  const p = scores.placeholder_markup_integrity;
  const l = scores.lexical_ui_naturalness;
  const g = scores.grammar_morphology;
  const sc = scores.script_fidelity;
  const overall = 0.35 * p + 0.25 * l + 0.25 * g + 0.15 * sc;
  const knockout = p < 7.0 || sc < 9.0;
  let tier = (overall >= 9.0 && p >= 9.5 && sc >= 9.5) ? 'EXCELLENT'
    : (overall >= 7.5 && p >= 8.5 && sc >= 9.0) ? 'GOOD'
    : (overall >= 6.0 && sc >= 9.0) ? 'ACCEPTABLE' : 'NOT_RECOMMENDED';
  if (knockout) tier = 'NOT_RECOMMENDED';
  const reason = !knockout ? null
    : p < 7.0 && sc < 9.0 ? `placeholder_markup_integrity ${p} < 7.0 and script_fidelity ${sc} < 9.0`
    : p < 7.0 ? `placeholder_markup_integrity ${p} < 7.0`
    : `script_fidelity ${sc} < 9.0`;
  return { overall_score: +overall.toFixed(2), tier, knockout_triggered: knockout, knockout_reason: reason };
}

// Provider caps concurrent requests; 429 is transient and must not consume the
// failure budget. Back off, then resume. Non-rate-limit errors get one retry.
async function judgeWithRetry(prompt, judgeId, thinking, maxAttempts = 5) {
  const backoff = [5000, 15000, 45000, 60000];
  for (let attempt = 1; ; attempt++) {
    try {
      return await judge(prompt, judgeId, thinking);
    } catch (e) {
      const msg = String(e && e.message || '');
      const rateLimited = /429|rate_limit|rate limit/i.test(msg);
      if (attempt >= maxAttempts || (!rateLimited && attempt >= 2)) throw e;
      const wait = rateLimited ? backoff[Math.min(attempt - 1, backoff.length - 1)] : 2000;
      console.log(`
  [backoff] ${rateLimited ? 'rate limited' : 'error'} — retrying in ${Math.round(wait / 1000)}s (attempt ${attempt}/${maxAttempts})`);
      await new Promise(r => setTimeout(r, wait));
    }
  }
}

function judge(prompt, judgeId, thinking) {
  return new Promise((resolve, reject) => {
    // Inline prompt + --no-tools: the judge must be a pure completion. Passing a
    // file path made it an agent that explored the repo and answered in prose.
    const argv = [PI_LAUNCHER, '-p', '--no-tools', '--model', judgeId];
    if (thinking) argv.push('--thinking', thinking);
    argv.push(prompt);
    const child = spawn(process.execPath, argv,
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', c => out += c);
    child.stderr.on('data', c => err += c);
    const timer = setTimeout(() => { child.kill(); reject(new Error('judge timeout')); }, JUDGE_TIMEOUT_MS);
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`judge exit ${code}: ${err.trim().slice(0, 160)}`));
      let text = out.replace(/<think[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '');
      const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced) text = fenced[1];
      const a = text.indexOf('{'), b = text.lastIndexOf('}');
      if (a < 0 || b < 0) return reject(new Error(`no JSON in judge output: ${out.trim().slice(0, 120)}`));
      try { resolve(JSON.parse(text.slice(a, b + 1))); } catch (e) { reject(new Error('judge JSON parse: ' + e.message)); }
    });
  });
}

// ---------------------------------------------------------------- main
async function main() {
  if (maybeWindow()) return;
  const args = process.argv.slice(2);
  const limitArg = args.find(a => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : Infinity;
  const onlyRed = args.includes('--only-red');
  const tagsArg = args.find(a => a.startsWith('--tags='));
  const tagFilter = tagsArg ? new Set(tagsArg.split('=')[1].split(',').map(s => s.trim()).filter(Boolean)) : null;
  const judgeArg = args.find(a => a.startsWith('--judge='));
  const judgeId = judgeArg ? judgeArg.split('=')[1] : JUDGE;
  const thinkArg = args.find(a => a.startsWith('--thinking='));
  const judgeThinking = thinkArg ? thinkArg.split('=')[1] : JUDGE_THINKING;

  const translateOnly = args.includes('--translate-only');
  const outArg = args.find(a => a.startsWith('--out='));
  if (outArg) {
    // An arm must not overwrite the shipped artefacts it is being compared against.
    const outRoot = path.resolve(ROOT, outArg.split('=')[1]);
    TRANS_DIR = path.join(outRoot, 'translations');
    VERDICT_DIR = path.join(outRoot, 'verdicts');
    for (const d of [TRANS_DIR, VERDICT_DIR]) fs.mkdirSync(d, { recursive: true });
  }
  console.log(`Output: ${path.relative(ROOT, TRANS_DIR)}`, translateOnly ? '(translate only)' : '');

  const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const corpus = JSON.parse(fs.readFileSync(CORPUS, 'utf8'));

  // ---- hard execution gate. This script spends judge quota; it must never start by accident.
  const confirmArg = args.find(a => a.startsWith('--confirm='));
  const confirm = confirmArg ? confirmArg.split('=')[1] : null;
  if (!args.includes('--execute') || !confirm) {
    console.error(`${C.red}Refusing to run.${C.r} This spends GPU time and judge quota.`);
    console.error(`Re-invoke with:  --execute --confirm=${ds.datasetVersion}`);
    console.error(`Dataset on disk:  ${ds.datasetVersion}  (${ds.stats ? ds.stats.notMeasuredCells : '?'} cells unmeasured)`);
    process.exit(1);
  }
  if (confirm !== ds.datasetVersion) {
    console.error(`${C.red}Refusing to run.${C.r} --confirm=${confirm} does not match dataset ${ds.datasetVersion}.`);
    process.exit(1);
  }

  const RED_SMALL = new Set(['be','cnr-Cyrl','fo','ga','ia','ka','kr','ku-Latn','la','ml','mt','sn','sw-KE','sw-TZ','tg','tk-Latn','uz','uz-Latn','yo','zu']);

  const pending = [];
  for (const [tag, l] of Object.entries(ds.languages)) {
    if (!l.suppliedDirective) continue;
    if (onlyRed && !RED_SMALL.has(tag)) continue;
    if (tagFilter && !tagFilter.has(tag)) continue;
    for (const [family, cell] of Object.entries(l.cells)) {
      if (cell.selected) continue;
      if (!TAGS[family]) continue;
      pending.push({ tag, name: l.displayName, family, model: TAGS[family], directive: l.suppliedDirective });
    }
  }

  console.log(`${C.b}Pending steered measurements:${C.r} ${pending.length}${limit !== Infinity ? ` (limit ${limit})` : ''}`);
  console.log(`Judge: ${judgeId} (thinking: ${judgeThinking})`);
  if (tagFilter) console.log(`Tag filter: ${[...tagFilter].join(', ')}`);
  const byModel = {};
  for (const p of pending) byModel[p.model] = (byModel[p.model] || 0) + 1;
  console.log('by model:', JSON.stringify(byModel));

  const maxJudgesArg = args.find(a => a.startsWith('--max-judges='));
  const MAX_JUDGES = Math.max(1, parseInt(maxJudgesArg ? maxJudgesArg.split('=')[1] : '3', 10));
  const repeatArg = args.find(a => a.startsWith('--repeat='));
  const REPEAT = Math.max(1, parseInt(repeatArg ? repeatArg.split('=')[1] : '1', 10));
  const FORCE = args.includes('--force');
  const CACHED_ONLY = args.includes('--cached-only');
  const STALE = args.includes('--stale');
  console.log(`Judge concurrency: ${MAX_JUDGES}${REPEAT > 1 ? ` | repeat: ${REPEAT}` : ''}${FORCE ? ' | force' : ''}`);

  let done = 0, failed = 0, skipped = 0, consecutiveFailures = 0;
  const inflight = new Set();

  // Judge one completed translation set. Runs concurrently with further translation;
  // GPU work never blocks on it.
  async function enqueueJudge(job, translations, slotIssues) {
    const vPath = path.join(VERDICT_DIR, job.family, `${job.tag}.json`);
    const t0 = Date.now();
    const p = (async () => {
      try {
        const promptText = buildJudge(job.tag, job.name, job.model, job.directive, translations, slotIssues);
        // One retry: GLM intermittently returns prose ("no JSON in judge output").
        // REPEAT>1 re-judges the same payload to measure the judge's own variance;
        // the first sample is the one persisted.
        const samples = [];
        for (let r = 0; r < REPEAT; r++) {
          samples.push(await judgeWithRetry(promptText, judgeId, judgeThinking));
        }
        // Median per dimension across samples, then classify in code.
        const medians = {};
        for (const d of DIMENSIONS) medians[d] = median(samples.map(v => Number(v?.scores?.[d])).filter(Number.isFinite));
        const derived = deriveOutcome(medians);
        const spreads = DIMENSIONS.map(d => {
          const vals = samples.map(v => Number(v?.scores?.[d])).filter(Number.isFinite);
          return Math.max(...vals) - Math.min(...vals);
        });
        const maxSpread = Math.max(...spreads);
        const verdict = {
          target_tag: job.tag,
          scores: medians,
          defects: samples.flatMap(v => Array.isArray(v?.defects) ? v.defects : []).slice(0, 20),
          summary_notes: samples.map(v => v?.summary_notes).filter(Boolean).join(' | '),
          ...derived,
          sampling: { samples: REPEAT, max_dimension_spread: +maxSpread.toFixed(2),
            per_dimension_spread: Object.fromEntries(DIMENSIONS.map((d, i) => [d, +spreads[i].toFixed(2)])),
            sample_scores: samples.map(v => v?.scores || {}) },
        };
        if (REPEAT > 1) {
          console.log(`
  [spread] ${job.tag.padEnd(10)} ${job.family.padEnd(20)} max=${maxSpread.toFixed(2)} medians=${JSON.stringify(medians)}`);
        }
        verdict.timestamp = new Date().toISOString();
        verdict.reviewer_model = judgeId;
        verdict.reviewer_thinking = judgeThinking;
        verdict.eval_model_slug = job.family;
        verdict.target_tag = job.tag;
        fs.mkdirSync(path.dirname(vPath), { recursive: true });
        fs.writeFileSync(vPath, JSON.stringify(verdict, null, 2));
        done++;
        consecutiveFailures = 0;
        const secs = ((Date.now() - t0) / 1000).toFixed(0);
        fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${job.tag}/${job.family} ${verdict.overall_score} ${verdict.tier} slots=${slotIssues.length} ${secs}s\n`);
        console.log(`\n  [judge] ${job.tag.padEnd(10)} ${job.family.padEnd(20)} ${C.g}${verdict.overall_score} ${verdict.tier}${C.r} slots=${slotIssues.length} ${secs}s`);
      } catch (err) {
        failed++;
        consecutiveFailures++;
        fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${job.tag}/${job.family} FAILED ${err.message}\n`);
        console.log(`\n  [judge] ${job.tag.padEnd(10)} ${job.family.padEnd(20)} ${C.red}FAILED ${err.message.slice(0, 60)}${C.r}`);
        if (consecutiveFailures >= 3) {
          console.log(`\n${C.y}Three consecutive judge failures — stopping to protect quota.${C.r}`);
          await evictAll();
          process.exit(2);
        }
      }
    })();
    inflight.add(p);
    p.finally(() => inflight.delete(p));
    // Backpressure only: holds translation back when the judge pool is saturated.
    if (inflight.size >= MAX_JUDGES) await Promise.race([...inflight]);
  }

  const queue = pending.slice(0, limit === Infinity ? undefined : limit);

  for (const model of Object.keys(TAGS).map(k => TAGS[k])) {
    const batch = queue.filter(p => p.model === model);
    if (!batch.length) continue;

    console.log(`\n${C.c}=== ${model} (${batch.length} cells, ${inflight.size} judges in flight) ===${C.r}`);
    await evictAll();

    for (const job of batch) {
      const vPath = path.join(VERDICT_DIR, job.family, `${job.tag}.json`);
      if (fs.existsSync(vPath) && !FORCE) {
        if (!STALE) { skipped++; continue; }
        try {
          const prev = JSON.parse(fs.readFileSync(vPath, 'utf8'));
          if ((prev.sampling?.samples || 1) >= REPEAT) { skipped++; continue; }
        } catch { /* unreadable verdict: re-judge it */ }
      }

      const transPath = path.join(TRANS_DIR, job.family, `${job.tag}.json`);
      let translations = [];
      if (fs.existsSync(transPath)) {
        try {
          const cached = JSON.parse(fs.readFileSync(transPath, 'utf8'));
          if (Array.isArray(cached) && cached.length === corpus.length) translations = cached;
        } catch { /* fall through to regeneration */ }
      }
      const reused = translations.length === corpus.length;
      if (!reused && CACHED_ONLY) { skipped++; console.log(`  ${job.tag.padEnd(10)} skipped (no cached translations)`); continue; }

      try {
        if (reused) {
          console.log(`  ${job.tag.padEnd(10)} cached translations → queued for judge`);
        } else {
          process.stdout.write(`  ${job.tag.padEnd(10)} translating `);
          for (let i = 0; i < corpus.length; i++) {
            const item = corpus[i];
            const prompt = buildPrompt(job.model, item.text, job.name, job.tag, job.directive, item.context);
            const res = await api('POST', '/api/generate', {
              model: job.model, prompt, stream: false, keep_alive: '5m',
              options: { temperature: 0.1, top_p: 0.9, num_predict: 256 },
            }, 90000);
            translations.push({
              id: item.id, source_text: item.text, context: item.context,
              raw_translation: res.response || '', normalized_translation: normalize(res.response || '', item.text),
            });
            process.stdout.write(`\r  ${job.tag.padEnd(10)} translating ${i + 1}/${corpus.length}`);
          }
          fs.mkdirSync(path.dirname(transPath), { recursive: true });
          fs.writeFileSync(transPath, JSON.stringify(translations, null, 2));
          process.stdout.write(`\r  ${job.tag.padEnd(10)} ${C.g}translated${C.r} ${corpus.length} strings → queued for judge\n`);
        }

        const { verifySlots } = require('./lib/token_slots');
        const slotIssues = [];
        for (const t of translations) {
          const v = verifySlots(t.source_text, t.normalized_translation);
          if (!v.ok) slotIssues.push({ id: t.id, issues: v.issues });
        }
        if (translateOnly) {
          // Translating is GPU time, judging is allowance. Keeping them separable means an arm is
          // generated once and judged by whichever prompt policy is current.
          done++;
          console.log(`\r  ${job.tag.padEnd(10)} ${C.g}translated${C.r} ${corpus.length} strings → judged separately`);
        } else {
          await enqueueJudge(job, translations, slotIssues);
        }
      } catch (err) {
        failed++;
        consecutiveFailures++;
        fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${job.tag}/${job.family} TRANSLATE_FAILED ${err.message}\n`);
        console.log(`\r  ${job.tag.padEnd(10)} ${C.red}translate failed: ${err.message.slice(0, 60)}${C.r}`);
      }
    }
    await evictAll();
  }

  if (inflight.size) {
    console.log(`\n${C.c}Translation complete — waiting for ${inflight.size} judge(s) to finish…${C.r}`);
    await Promise.all([...inflight]);
  }

  console.log(`\n${C.b}done ${done}, failed ${failed}, skipped ${skipped}${C.r}`);
  console.log('Re-run the exporter to fold these into the dataset.');
}

main().catch(e => { console.error('fatal:', e.message); process.exit(1); });
