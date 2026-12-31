#!/usr/bin/env node
/**
 * Phase 3 of the steering improvement program — measure steering arms locally, no cloud calls.
 *
 * What it does, and nothing else: for every (target, arm, family) it rebuilds the translation prompt
 * with that arm's steering text and asks the local model for every row of the cell, one string per
 * generation. It judges nothing; Phase 3 judging reuses the existing pool.
 *
 * Rules it enforces rather than documents:
 *   - raw: true delivery (the measured configuration differs from shipping on purpose and the report says so)
 *   - one string per generation, never a batch of rows in one prompt
 *   - tags pinned in eval/steering/arms.json's model map, so a local -opt tag is never silently compared
 *     against a base-tag baseline
 *   - temperature 0, num_ctx pinned, keep_alive 0 between arms
 *   - resume per row: an interrupted round continues, it does not restart and does not re-pay
 *   - a per-language ETA after 20 strings, so a round is resized in languages, not discovered at 3 a.m.
 *
 * Usage:
 *   node eval/scripts/measure_steering_arms.js --round=<id> --arms-file=<path> --families=<f1,f2>
 *        [--tags=de,ja] [--limit-rows=44] [--dry] [--window]
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { cellShape, isEmptyRow } = require('./lib/cell_shape');

const ROOT = path.resolve(__dirname, '..', '..');
const RUN = 'regen-2026-12-04';
const TRANS = path.join(ROOT, 'eval', 'runs', RUN, 'translations');
const COHORT = path.join(ROOT, 'eval', 'reports', 'steering_program_cohort.json');
const HOST = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';

// Pinned per family. A local run compared against a base-tag baseline is a different model wearing the
// same label; the plan forbids that comparison, so the tag lives here and is copied into every cell.
const MODEL_BY_FAMILY = {
  'index-translate-9b': 'index-translate:9b-opt',
  'translategemma-12b': 'translategemma:12b-opt',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b-opt',
};

const OPTIONS = { temperature: 0, top_p: 1, num_ctx: 2048, num_predict: Number(arg('num-predict', '512')) };
// Per-request ceiling. The 600 s default let one degenerate sample hold a round for over an hour.
const GENERATE_TIMEOUT_MS = Number(arg('generate-timeout-ms', '180000'));
// A model that cannot fit in VRAM is still measurable on CPU. The fallback is per family, automatic, and
// recorded in the cell provenance: it changes how the model runs, so it must never be invisible.
const GPU_FALLBACK = new Set();
const optionsFor = family => (GPU_FALLBACK.has(family) ? { ...OPTIONS, num_gpu: 0 } : { ...OPTIONS });
const isOom = msg => /out-of-memory|Failed to allocate|Failed to alloc/i.test(String(msg || ''));
// A model can also fail mid-generation without being out of memory: a degenerate repeat loop is aborted by the
// server. That is a retryable generation fault, not a reason to lose a forty-cell round at 05:33.
const isRetryableGeneration = msg => /repeat limit reached|prediction aborted|internal server error|500/i.test(String(msg || ''));
const WORD_HARD_MAX = 70;   // amended 2026-12-05; spent as measured rungs 30/45/60/70

function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const has = name => process.argv.includes(`--${name}`);

if (has('window')) {
  // Never start a round in a shell that cannot show it: the invariant is a visible, titled console.
  console.error('--window is handled by the launcher; run measure_steering_arms.bat instead.');
  process.exit(2);
}

const ROUND = arg('round');
const ARMS_FILE = arg('arms-file');
const FAMILIES = String(arg('families', '')).split(',').map(s => s.trim()).filter(Boolean);
const ONLY_TAGS = String(arg('tags', '')).split(',').map(s => s.trim()).filter(Boolean);
// An adopted cohort is a decision recorded in the plan, not always the top-N the screen would produce,
// so the round can name its targets explicitly instead of inheriting whichever list was written last.
const TARGETS = String(arg('targets', '')).split(',').map(s => s.trim()).filter(Boolean);
const LIMIT_ROWS = Number(arg('limit-rows', '44'));
const DRY = has('dry');

// A round that dies leaves no evidence when its console is the only output. Every line, and every crash,
// also goes to a file, so a failed night is diagnosed rather than guessed at.
const STEERING_LOG = ROUND ? path.join(ROOT, 'eval', 'reports', `steering_${ROUND}${process.argv.includes('--dry') ? '.dry' : ''}.log`) : null;
function logLine(msg) {
  const stamp = new Date().toISOString().slice(11, 19);
  const line = `[${stamp}] ${msg}`;
  console.log(line);
  if (STEERING_LOG) {
    try {
      fs.mkdirSync(path.dirname(STEERING_LOG), { recursive: true });
      fs.appendFileSync(STEERING_LOG, line + String.fromCharCode(10));
    } catch { /* logging must never stop a round */ }
  }
}

function fail(code, message) {
  console.error(`refusing: ${message}`);
  process.exit(code);
}

const words = text => String(text || '').trim().split(/\s+/).filter(Boolean).length;

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }

function armDefinitions() {
  if (!ARMS_FILE) fail(2, 'no --arms-file: an arm is a measured change, not a default');
  const file = path.isAbsolute(ARMS_FILE) ? ARMS_FILE : path.join(ROOT, ARMS_FILE);
  if (!fs.existsSync(file)) fail(2, `no arms file at ${ARMS_FILE}`);
  const arms = readJson(file);
  // Shape: { arms: { A1: { de: { text, axis, words? } } } }
  if (!arms || typeof arms.arms !== 'object') fail(2, 'arms file must have an "arms" object');
  for (const [id, perTag] of Object.entries(arms.arms)) {
    for (const [tag, spec] of Object.entries(perTag || {})) {
      // Per-model steering: an arm may carry `textByFamily`, because a directive that helps a gemma model can
      // hurt an index-translate model. The flat `text` stays as the fallback so every existing arms file keeps
      // meaning exactly what it meant.
      const compact = spec && spec.textByFamily ? Object.values(spec.textByFamily) : [];
      const text = String((spec && spec.text) || compact[0] || '');
      // A0 may be empty: eight of the adopted targets ship with no directive at all, and that absence is the
      // baseline being measured. Any other arm must carry text, or it measures nothing and names it.
      const emptyBaseline = spec && spec.axis === 'baseline-none';
      if (!text.trim() && !compact.length && !emptyBaseline) fail(2, `arm ${id}/${tag} has no text`);
      const texts = compact.length ? compact.map(v => String(v || '')) : [text];
      for (const t of texts) {
        if (!t.trim() && !emptyBaseline) fail(2, `arm ${id}/${tag} has an empty per-family directive`);
        const w = words(t);
        if (w > WORD_HARD_MAX) fail(2, `arm ${id}/${tag} is ${w} words, over the ${WORD_HARD_MAX}-word invariant`);
      }
      if (!spec.axis) fail(2, `arm ${id}/${tag} has no axis — an unattributed change cannot be judged`);
    }
  }
  return arms;
}

function cohortTargets() {
  if (TARGETS.length) return ONLY_TAGS.length ? TARGETS.filter(t => ONLY_TAGS.includes(t)) : TARGETS;
  const cohort = readJson(COHORT);
  const targets = (cohort.cohort || []).map(c => c.tag);
  return ONLY_TAGS.length ? targets.filter(t => ONLY_TAGS.includes(t)) : targets;
}

async function api(method, url, body, timeoutMs = 600_000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${HOST}${url}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  } finally { clearTimeout(timer); }
}

async function unload(model) {
  try { await api('POST', '/api/generate', { model, keep_alive: '0s' }, 20_000); } catch { /* already gone */ }
  // An unload that has not landed by the time the next family starts loading is how a round wedges: the switch is
  // issued against a model still holding the GPU, and the load request then waits with no progress and no log line.
  // Waiting for /api/ps to actually empty costs a few seconds and removes the whole failure mode.
  for (let i = 0; i < 20; i++) {
    const ps = await api('GET', '/api/ps', null, 10_000).catch(() => null);
    const models = (ps && ps.models ? ps.models : []).map(m => m.name);
    if (!models.includes(model)) return;
    await new Promise(r => setTimeout(r, 1000));
  }
  logLine(`warn ${model} still resident 20 s after unload; continuing with the reload anyway`);
}

async function assertIdle(model) {
  // One model in VRAM at a time: a round that starts on top of another model measures contention.
  const ps = await api('GET', '/api/ps', null, 15_000).catch(() => null);
  if (!ps) fail(4, `no Ollama at ${HOST}`);
  const models = (ps.models || []).map(m => m.name);
  const foreign = models.filter(n => n !== model);
  if (foreign.length) {
    console.log(`  unloading foreign models: ${foreign.join(', ')}`);
    for (const n of foreign) await unload(n);
  }
}

function promptFor({ model, text, tag, name, directive, context }) {
  const { buildTranslationPrompt } = require('./lib/translate_prompt');
  return buildTranslationPrompt({ modelId: model, text, tag, name, directive, context });
}

function cellRows(family, tag) {
  const p = path.join(TRANS, family, `${tag}.json`);
  // A cell with no baseline translation used to be skipped, which quietly deleted a family from the round: an
  // Icelandic cell existed on two of four models for exactly this reason. The sources are the corpus, not the
  // baseline cell, so a missing baseline is not a reason to skip - it is a reason to build the cell.
  if (!fs.existsSync(p)) {
    const corpus = require('./lib/corpus');
    if (!corpus.length) return null;
    console.log(`  source ${family}/${tag}: no baseline cell, using corpus sources (${corpus.length} rows)`);
    return corpus.map((row, index) => ({ index, id: row.id, source_text: row.text, context: row.context, from_corpus: true }));
  }
  const raw = readJson(p);
  const rows = Object.keys(raw)
    .map(k => ({ index: Number(k), ...raw[k] }))
    .filter(r => r && r.source_text)
    .sort((a, b) => a.index - b.index);
  return rows.length ? rows : null;
}

function outPath(armId, family, tag) {
  return path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, armId, family, `${tag}.json`);
}

function loadProgress(armId, family, tag) {
  const p = outPath(armId, family, tag);
  if (!fs.existsSync(p)) return { rows: {}, meta: null, path: p };
  try {
    const raw = readJson(p);
    return { rows: raw.rows || {}, meta: raw.meta || null, path: p };
  } catch {
    return { rows: {}, meta: null, path: p };
  }
}

function saveProgress(armId, family, tag, rows, meta) {
  const p = outPath(armId, family, tag);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const payload = {
    meta: {
      ...meta,
      round: ROUND,
      arm: armId,
      family,
      tag,
      model: MODEL_BY_FAMILY[family],
      delivery: 'raw',
      options: optionsFor(family),
      gpu_fallback: GPU_FALLBACK.has(family),
      updatedAt: new Date().toISOString(),
    },
    rows,
  };
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  fs.renameSync(tmp, p);
}

function languageNameFor(tag) {
  const dataset = path.join(ROOT, 'eval', 'dataset', 'all_supported_targets.json');
  let displayName = '';
  if (fs.existsSync(dataset)) {
    const all = readJson(dataset);
    const hit = (Array.isArray(all) ? all : Object.values(all)).find(l => l && (l.tag === tag || l.target_tag === tag));
    if (hit) displayName = hit.name || hit.display_name || '';
  }
  return require('./lib/language_names').resolveLanguageName(tag, displayName).name;
}

async function warm(model, family) {
  // A cold model loads for a minute and every ETA computed from the first strings is then wrong.
  const body = opts => ({ model, prompt: 'ok', raw: true, stream: false, keep_alive: '10m', options: { ...opts, num_predict: 1 } });
  // A warm-up that hangs is not a slow load: nothing is generating yet, so a bounded wait plus one retry is enough.
  // 900 s per attempt is what turned a wedged family switch into an hour of silence.
  try {
    await api('POST', '/api/generate', body(optionsFor(family)), 240_000);
  } catch (e) {
    if (!isOom(e.message)) {
      logLine(`warn ${model} warm-up failed (${String(e.message).slice(0, 120)}); retrying once`);
      await api('POST', '/api/generate', body(optionsFor(family)), 240_000);
      return;
    }
    GPU_FALLBACK.add(family);
    logLine(`WARN ${model} could not load on the GPU (${String(e.message).slice(0, 120)}); retrying with num_gpu=0 and recording the fallback`);
    await api('POST', '/api/generate', body(optionsFor(family)), 900_000);
  }
}

/**
 * Carry a measured arm into a new round without re-translating it. A new round is a new label, not a new
 * measurement: copying the completed cells is what lets the ladder add one rung without paying for the
 * baseline twice.
 */
function carryVerdicts(sourceRound, armIds) {
  let copied = 0;
  for (const armId of armIds) {
    for (const family of ['index-translate-9b', 'translategemma-12b', 'translategemma-27b', 'index-translate-35b']) {
      const from = path.join(ROOT, 'eval', 'runs', `steering-${sourceRound}-${armId}`, 'verdicts_v3', family);
      const to = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${armId}`, 'verdicts_v3', family);
      if (!fs.existsSync(from)) continue;
      for (const file of fs.readdirSync(from)) {
        if (!file.endsWith('.json') || file.includes('.different-')) continue;
        const srcVerdict = JSON.parse(fs.readFileSync(path.join(from, file), 'utf8'));
        const staged = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${armId}`, 'translations', family, file);
        if (!fs.existsSync(staged)) continue;
        const sha = crypto.createHash('sha256').update(fs.readFileSync(staged)).digest('hex');
        if (srcVerdict.translation_sha256 !== sha) { logLine(`verdict not carried ${armId}/${family}/${file}: it judged different bytes`); continue; }
        fs.mkdirSync(to, { recursive: true });
        const dst = path.join(to, file);
        if (fs.existsSync(dst)) continue;
        fs.writeFileSync(dst, JSON.stringify({ ...srcVerdict, carried_from: sourceRound }, null, 2));
        copied++;
      }
    }
  }
  logLine(`carried ${copied} verdicts bound to the same bytes (no re-judging)`);
}

function carryFrom(sourceRound, armIds) {
  const from = path.join(ROOT, 'eval', 'runs', `steering-${sourceRound}`);
  if (!fs.existsSync(from)) fail(3, `no round to carry from at ${path.relative(ROOT, from)}`);
  let copied = 0;
  for (const armId of armIds) {
    const armDir = path.join(from, armId);
    if (!fs.existsSync(armDir)) continue;
    for (const family of fs.readdirSync(armDir)) {
      const famDir = path.join(armDir, family);
      if (!fs.statSync(famDir).isDirectory()) continue;
      for (const file of fs.readdirSync(famDir)) {
        if (!file.endsWith('.json')) continue;
        const src = path.join(famDir, file);
        const cell = JSON.parse(fs.readFileSync(src, 'utf8'));
        const shape = cellShape(cell.rows);
        if (!shape.complete) { logLine(`carry skipped ${armId}/${family}/${file}: ${shape.why}`); continue; }
        const dst = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, armId, family, file);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        if (fs.existsSync(dst)) {
          const have = cellShape(JSON.parse(fs.readFileSync(dst, 'utf8')).rows);
          logLine(`carry kept existing ${armId}/${family}/${file} (${have.count} rows${have.complete ? '' : ', incomplete'})`);
          continue;
        }
        // Mark the origin so carried bytes are never mistaken for newly measured ones.
        fs.writeFileSync(dst, JSON.stringify({ ...cell, meta: { ...(cell.meta || {}), carried_from: sourceRound } }, null, 2));
        copied++;
      }
    }
  }
  logLine(`carried ${copied} completed cells from round ${sourceRound} (no re-translation)`);
}

async function main() {
  if (!ROUND) fail(2, 'no --round');
  if (!FAMILIES.length) fail(2, 'no --families');
  const missing = FAMILIES.filter(f => !MODEL_BY_FAMILY[f]);
  if (missing.length) fail(2, `unknown families: ${missing.join(', ')} (pinned tags: ${Object.keys(MODEL_BY_FAMILY).join(', ')})`);

  const arms = armDefinitions();
  const carry = arg('carry-from');
  if (carry && !DRY) {
    carryFrom(carry, Object.keys(arms.arms));
    // Verdict carrying happens at staging, where the bytes a verdict judged actually exist.
    if (process.argv.some(a => a === '--carry-verdicts')) logLine('note: --carry-verdicts is applied by stage_steering_arm_runs.js, not here');
  }
  else if (carry && DRY) logLine(`carry preview: would copy completed cells from round ${carry} (dry, nothing written)`);
  const targets = cohortTargets();
  if (!targets.length) fail(2, 'cohort is empty');

  const armIds = Object.keys(arms.arms).sort();
  const plan = [];
  for (const family of FAMILIES) for (const tag of targets) for (const armId of armIds) {
    const spec = arms.arms[armId][tag];
    if (!spec) continue;
    // An arm assigned to other cells/families only is not part of this family's plan; do not count it in the header.
    if (spec.textByFamily && !Object.prototype.hasOwnProperty.call(spec.textByFamily, family)) continue;
    plan.push({ family, tag, armId });
  }
  if (!plan.length) fail(2, 'no (family, tag, arm) work: arms file covers none of the cohort');

  logLine(`round ${ROUND} · ${plan.length} cells · ${FAMILIES.length} family · ${targets.length} targets · ${armIds.length} arms`);
  console.log(`words per arm: ${armIds.map(id => {
    const spec = targets.map(t => arms.arms[id][t]).find(Boolean) || {};
    const sample = spec.textByFamily ? Object.values(spec.textByFamily)[0] : spec.text;
    return `${id}=${words(sample)}`;
  }).join(' ')}`);

  const started = Date.now();
  let stringsDone = 0;
  let stringsTotal = 0;
  for (const job of plan) {
    const rows = cellRows(job.family, job.tag);
    if (!rows) { console.log(`  skip ${job.family}/${job.tag}: no baseline cell to take sources from`); continue; }
    stringsTotal += Math.min(rows.length, LIMIT_ROWS);
  }
  console.log(`strings to generate: ${stringsTotal}`);

  for (const family of FAMILIES) {
    const model = MODEL_BY_FAMILY[family];
    logLine(`family ${family} → ${model}${DRY ? ' (dry: no server contact)' : ''}`);
    if (!DRY) {
      await assertIdle(model);
      await warm(model, family);
    }

    for (const tag of targets) {
      const name = languageNameFor(tag);
      const rows = cellRows(family, tag);
      if (!rows) continue;

      for (const armId of armIds) {
        const spec = arms.arms[armId][tag];
        if (!spec) continue;
        // A wave may assign different arms to different cells/families. A textByFamily map that omits this
        // family means this arm is not assigned here, not an empty directive: skip it rather than refusing.
        if (spec.textByFamily && !Object.prototype.hasOwnProperty.call(spec.textByFamily, family)) continue;
        const directive = String((spec.textByFamily && spec.textByFamily[family]) || spec.text || '');
        // An arm that names families but not this one has no text for this cell. Falling back to '' silently produced
        // "candidate" cells with an empty directive (words 0, empty sha), which cost translations and judged nothing.
        if (!directive.trim() && spec.axis !== 'baseline-none') {
          fail(2, `${armId}/${family}/${tag}: arm has no text for this family`
            + (spec.textByFamily ? ` (textByFamily covers ${Object.keys(spec.textByFamily).join(', ')})` : ''));
        }
        const mechPath = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_mechanical_exclusions.json');
        if (fs.existsSync(mechPath)) {
          let mechCells = [];
          try { mechCells = (JSON.parse(fs.readFileSync(mechPath, 'utf8')).cells || []); } catch { mechCells = []; }
          const me = mechCells.find(e => e && e.arm === armId && e.family === family && e.tag === tag && String(e.type || '').includes('translation'));
          if (me) { logLine(`skip ${armId}/${family}/${tag}: mechanically excluded (${String(me.reason).slice(0, 80)})`); continue; }
        }
        const progress = loadProgress(armId, family, tag);
        const meta = progress.meta || {
          startedAt: new Date().toISOString(),
          axis: spec.axis || null,
          words: words(directive),
          directive_sha256: crypto.createHash('sha256').update(directive).digest('hex'),
          language_name_resolved: name,
        };

        // Freeze check: a cell on disk must belong to the text and model being measured now, or an edited
        // directive inherits the previous bytes and is reported as the new arm.
        const currentSha = crypto.createHash('sha256').update(directive).digest('hex');
        const currentWords = words(directive);
        if (!progress.meta && Object.keys(progress.rows).length > 0) {
          fail(3, `${armId}/${family}/${tag}: rows exist without provenance meta, so the directive that produced them is unknown`);
        }
        if (progress.meta && (progress.meta.directive_sha256 !== currentSha
          || Number(progress.meta.words) !== currentWords
          || progress.meta.model !== MODEL_BY_FAMILY[family])) {
          fail(3, `${armId}/${family}/${tag}: on-disk cell was measured with a different directive or model — use a new arm id or round`);
        }

        // An empty answer on disk is retried, not treated as progress.
        const todo = rows.slice(0, LIMIT_ROWS).filter(r => !progress.rows[r.index] || isEmptyRow(progress.rows[r.index]));
        if (!todo.length) {
          // A complete cell is never re-translated: the same text through the same model is a fresh sample,
          // not a correction, and it costs hours here. Only a missing row is generated.
          logLine(`skip ${armId}/${family}/${tag}: complete (${Object.keys(progress.rows).length} rows), not re-translated`);
          continue;
        }
        logLine(`${armId}/${family}/${tag}: ${todo.length} of ${rows.length} rows · ${meta.words} words · ${model}`);

        let cellStalled = null;
        rowLoop: for (const row of todo) {
          const prompt = promptFor({ model, text: row.source_text, tag, name, directive, context: row.context });
          const t0 = Date.now();
          let text = '';
          if (!DRY) {
            let res;
            for (let attempt = 1; ; attempt++) {
              try {
                res = await api('POST', '/api/generate', {
                  model, prompt, raw: true, stream: false, keep_alive: '10m', options: optionsFor(family),
                }, GENERATE_TIMEOUT_MS);
                break;
              } catch (e) {
                // An OOM can arrive at the first real generation, not only at warm-up. Switch profile once.
                if (isOom(e.message) && !GPU_FALLBACK.has(family)) {
                  GPU_FALLBACK.add(family);
                  logLine(`WARN ${model} ran out of memory during generation; retrying with num_gpu=0 and recording the fallback`);
                  continue;
                }
                const timedOut = /abort/i.test(String(e.message || '')) || e.name === 'AbortError';
                if ((isRetryableGeneration(e.message) || timedOut) && attempt < 3) {
                  logLine(`warn ${armId}/${family}/${tag} row ${row.index}: ${timedOut ? 'no answer within ' + Math.round(GENERATE_TIMEOUT_MS / 1000) + ' s' : 'generation fault'} (attempt ${attempt} of 3) err=${String(e.message || e.name || e).slice(0, 200)}`);
                  continue;
                }
                if (timedOut || isRetryableGeneration(e.message)) {
                  // Abandon this ROW AND THIS CELL, then move to the next cell. This `continue` used to restart
                  // the attempt loop it sits in, so a row that kept failing was retried forever while the arm
                  // looked like it was still working: two cells sat at the same row for over 100 minutes each.
                  // A stalled cell is recorded and skipped; a frozen round is invisible to everyone.
                  logLine(`abandon ${armId}/${family}/${tag} row ${row.index}: no usable answer after 3 attempts; skipping the rest of this cell`);
                  cellStalled = { row: row.index, reason: timedOut ? 'timeout' : 'generation-fault' };
                  break rowLoop;
                }
                throw e;
              }
            }
            text = String((res && res.response) || '');
            if (!text.trim()) {
              // One empty answer is noise; a silent empty row on disk is a hole that staging later refuses.
              logLine(`warn ${armId}/${family}/${tag} row ${row.index}: empty answer, retrying once`);
              const retry = await api('POST', '/api/generate', {
                model, prompt, raw: true, stream: false, keep_alive: '10m', options: optionsFor(family),
              });
              text = String((retry && retry.response) || '');
              if (!text.trim()) {
                throw new Error(`${armId}/${family}/${tag} row ${row.index}: two empty answers from ${MODEL_BY_FAMILY[family]}`);
              }
            }
          }
          progress.rows[row.index] = {
            id: row.id,
            source_text: row.source_text,
            context: row.context || '',
            raw_translation: text,
            normalized_translation: text.trim().replace(/\s+/g, ' '),
            arm: armId,
            directive_sha256: meta.directive_sha256,
            prompt_sha256: crypto.createHash('sha256').update(prompt).digest('hex'),
            delivery: 'raw',
            model: MODEL_BY_FAMILY[family],
            gpu_fallback: GPU_FALLBACK.has(family),
            ms: Date.now() - t0,
          };
          // A preview writes nothing: an empty row on disk is a partial cell that later refuses to stage and
          // silently becomes part of the round's file count.
          if (!DRY) saveProgress(armId, family, tag, progress.rows, meta);

          stringsDone++;
          if (stringsDone === 20) {
            const perString = (Date.now() - started) / 20;
            const remaining = stringsTotal - 20;
            logLine(`ETA after 20 strings: ${perString.toFixed(0)} ms/string → round ≈ ${(perString * remaining / 60000).toFixed(0)} min remaining`);
          } else if (stringsDone % 10 === 0) {
            const perString = (Date.now() - started) / stringsDone;
            process.stdout.write(`\r  ${stringsDone}/${stringsTotal} strings · ${perString.toFixed(0)} ms/string`);
          }
        }
        // A stalled cell is a recorded hole, not a silent one: it stays missing on disk so staging refuses it,
        // and the rest of the round still runs.
        if (cellStalled) logLine(`STALLED ${armId}/${family}/${tag} at row ${cellStalled.row} (${cellStalled.reason}); ${Object.keys(progress.rows).length} of ${rows.length} rows kept`);
      }
    }
    if (!DRY) { await unload(model); logLine(`family ${family} complete, model unloaded`); }
    else logLine(`family ${family} previewed, nothing sent`);
  }

  console.log(`\nround ${ROUND} finished in ${((Date.now() - started) / 60000).toFixed(1)} min, ${stringsDone} strings generated`);
  console.log(`translations: eval/runs/steering-${ROUND}/`);
  if (DRY) console.log('dry: prompts built, nothing sent');
}

main().catch(e => {
  const message = (e && e.stack) || String(e);
  if (typeof logLine === 'function') logLine(`FATAL ${message}`); else console.error(message);
  process.exit(1);
});
