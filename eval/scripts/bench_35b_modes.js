// Placement sweep for index-translate:35b (qwen35moe, 35.5B Q4_K_M, ~22.3 GB) on this laptop.
//
// The machine is one 32 GB pool: Ryzen 7 PRO 7840U + Radeon 780M iGPU (Vulkan0 = 16.3 GiB heap,
// ~15.5 GiB free) over DDR5-6400. The weights do not fit the Vulkan heap, so every runnable
// configuration is a *placement choice*:
//
//   cpu      num_gpu 0            nothing on the iGPU, all 22.3 GB streamed by the CPU
//   split    num_gpu N            first N blocks (attention + their experts) in Vulkan buffers
//   auto     no num_gpu           llama.cpp --fit decides the split
//   moe      num_gpu 99 + MoE offload (LLAMA_ARG_N_CPU_MOE / LLAMA_ARG_CPU_MOE on the server)
//
// Usage:
//   node eval/scripts/bench_35b_modes.js                          # all modes on 127.0.0.1:11434
//   node eval/scripts/bench_35b_modes.js --only=cpu-t8,split-28
//   node eval/scripts/bench_35b_modes.js --host=http://127.0.0.1:11435 --tag=moe-41 --preset=moe
//
// Writes eval/reports/bench_35b_modes.json (per-run raw timings) and prints a rolling table.
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const HOST = opt('host', 'http://127.0.0.1:11434').replace(/\/$/, '');
const MODEL = opt('model', 'index-translate:35b');
const OUT = opt('out', 'eval/reports/bench_35b_modes.json');
const LOG = opt('log', 'eval/reports/bench_35b_modes.log');
const ONLY = opt('only', '');
const NOTE = opt('tag', '');
const CONTEXT = Number(opt('ctx', '2048'));
const THREADS = Number(opt('threads', '8'));

// Realistic unit of work: one UI string through the shipped prompt shape.
const SHORT_PROMPT = [
  'Translate from eng_Latn to Montenegrin (Latin).',
  'Return only translated text.',
  'Preserve placeholders exactly (e.g. %1$s, %d, {name}).',
  'Preserve XML tags exactly.',
  'Text: Settings > Privacy > Clear cache',
].join('\n');

// Prefill probe: ~1.5k tokens of prose, 8 tokens out. Isolates prompt-processing throughput.
const PREFILL_PROMPT = (() => {
  const sentence = 'The installer writes a settings file into the per-user application data folder and then restarts the helper service. ';
  const body = sentence.repeat(170); // ~1550 tokens
  return [
    'Translate from eng_Latn to German.',
    'Return only translated text.',
    'Preserve placeholders exactly (e.g. %1$s, %d, {name}).',
    'Preserve XML tags exactly.',
    `Text: ${body.trim()}`,
  ].join('\n');
})();

const MODES = [
  { id: 'auto', label: 'auto-fit (unset num_gpu)', options: { num_thread: THREADS } },
  { id: 'cpu-t16', label: 'CPU-only, 16 threads', options: { num_gpu: 0, num_thread: 16 } },
  { id: 'cpu-t8', label: 'CPU-only, 8 threads', options: { num_gpu: 0, num_thread: 8 } },
  { id: 'split-20', label: 'split 20/41 blocks on iGPU', options: { num_gpu: 20, num_thread: THREADS } },
  { id: 'split-24', label: 'split 24/41 blocks on iGPU', options: { num_gpu: 24, num_thread: THREADS } },
  { id: 'split-28', label: 'split 28/41 blocks on iGPU', options: { num_gpu: 28, num_thread: THREADS } },
  { id: 'split-32', label: 'split 32/41 blocks on iGPU', options: { num_gpu: 32, num_thread: THREADS } },
  { id: 'split-36', label: 'split 36/41 blocks on iGPU', options: { num_gpu: 36, num_thread: THREADS } },
  { id: 'split-41', label: 'all 41 blocks pinned to iGPU', options: { num_gpu: 41, num_thread: THREADS } },
  // MoE variants only work when the server was started with the matching LLAMA_ARG_* env.
  { id: 'moe-attn-gpu', label: 'attn+embed GPU, all experts CPU', options: { num_gpu: 99, num_thread: THREADS }, preset: 'moe' },
  { id: 'moe-split-8', label: 'expert offload, 8 blocks GPU', options: { num_gpu: 8, num_thread: THREADS }, preset: 'moe' },

  // Thread count, measured separately because only the decode loop is CPU-bound here.
  { id: 'thread-4', label: 'CPU-only, 4 threads', options: { num_gpu: 0, num_thread: 4 }, preset: 'threads' },
  { id: 'thread-6', label: 'CPU-only, 6 threads', options: { num_gpu: 0, num_thread: 6 }, preset: 'threads' },
  { id: 'thread-10', label: 'CPU-only, 10 threads', options: { num_gpu: 0, num_thread: 10 }, preset: 'threads' },
  { id: 'thread-12', label: 'CPU-only, 12 threads', options: { num_gpu: 0, num_thread: 12 }, preset: 'threads' },

  // A sliver of offload: does the prefill win survive without wrecking decode?
  { id: 'split-8', label: 'split 8/41 blocks on iGPU', options: { num_gpu: 8, num_thread: THREADS }, preset: 'light' },
  { id: 'split-12', label: 'split 12/41 blocks on iGPU', options: { num_gpu: 12, num_thread: THREADS }, preset: 'light' },
  { id: 'split-16', label: 'split 16/41 blocks on iGPU', options: { num_gpu: 16, num_thread: THREADS }, preset: 'light' },
];

const preset = opt('preset', '');
const selected = MODES.filter((m) => {
  if (preset === 'moe') return m.preset === 'moe';
  if (preset === 'threads') return m.preset === 'threads' || m.id === 'cpu-t8';
  if (preset === 'light') return m.preset === 'light' || m.id === 'cpu-t8';
  if (preset === 'plain') return !m.preset;
  return true;
}).filter((m) => !ONLY || ONLY.split(',').map((s) => s.trim()).includes(m.id));

// Mirror everything the visible console shows into a log file, so a finished window can still
// be audited afterwards without re-running the sweep.
try { fs.writeFileSync(LOG, ''); } catch { /* keep console-only */ }
const emit = process.stdout.write.bind(process.stdout);
process.stdout.write = (chunk, ...rest) => {
  try { fs.appendFileSync(LOG, typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString()); } catch { /* ignore */ }
  return emit(chunk, ...rest);
};

const progress = (msg) => process.stdout.write(`\r\x1b[K${msg}`);

const post = async (apiPath, body, timeoutMs) => {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const started = Date.now();
  try {
    const r = await fetch(HOST + apiPath, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    return { status: r.status, text: await r.text(), wallMs: Date.now() - started };
  } catch (e) {
    return { status: 0, text: JSON.stringify({ error: e.message }), wallMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
};

async function ps() {
  try {
    const r = await fetch(`${HOST}/api/ps`);
    const d = await r.json();
    return (d.models || []).map((m) => ({
      name: m.name,
      sizeGb: +((m.size || 0) / 1e9).toFixed(2),
      vramGb: +((m.size_vram || 0) / 1e9).toFixed(2),
    }));
  } catch {
    return [];
  }
}

async function unloadAll() {
  const resident = await ps();
  for (const m of resident) {
    await post('/api/generate', { model: m.name, prompt: 'x', stream: false, keep_alive: 0, options: { num_predict: 1 } }, 180000);
  }
  if (resident.length) await new Promise((r) => setTimeout(r, 3000));
}

const tokPerSec = (count, ns) => (count && ns ? +(count / (ns / 1e9)).toFixed(2) : null);

async function run(label, body, timeoutMs) {
  progress(`${label} ...`);
  const res = await post('/api/generate', body, timeoutMs);
  let j = {};
  try { j = JSON.parse(res.text); } catch { /* non-JSON */ }
  if (res.status !== 200 || j.error) {
    return { failed: true, status: res.status, error: String(j.error || res.text).slice(0, 300), wallSec: +(res.wallMs / 1000).toFixed(1) };
  }
  return {
    failed: false,
    loadSec: +((j.load_duration || 0) / 1e9).toFixed(2),
    promptTokens: j.prompt_eval_count || 0,
    prefillTokPerSec: tokPerSec(j.prompt_eval_count, j.prompt_eval_duration),
    evalTokens: j.eval_count || 0,
    decodeTokPerSec: tokPerSec(j.eval_count, j.eval_duration),
    wallSec: +(res.wallMs / 1000).toFixed(1),
    text: (j.response || '').slice(0, 120),
  };
}

async function measure(mode) {
  await unloadAll();
  const options = { temperature: 0, num_ctx: CONTEXT, ...mode.options };

  // Load + warm decode: three identical short calls, the first one pays the load.
  const warm = [];
  for (let i = 0; i < 3; i++) {
    const r = await run(`${mode.id} decode ${i + 1}/3`, {
      model: MODEL, prompt: SHORT_PROMPT, stream: false, think: false, keep_alive: '30m',
      options: { ...options, num_predict: 96 },
    }, 1800000);
    warm.push(r);
    if (r.failed) return { mode: mode.id, label: mode.label, options, failed: true, error: r.error, resident: await ps() };
  }

  const prefill = await run(`${mode.id} prefill`, {
    model: MODEL, prompt: PREFILL_PROMPT, stream: false, think: false, keep_alive: '30m',
    options: { ...options, num_predict: 8 },
  }, 1800000);

  const decodes = warm.filter((r) => !r.failed).map((r) => r.decodeTokPerSec).filter((v) => v);
  decodes.sort((a, b) => a - b);
  const resident = await ps();
  const self = resident.find((m) => m.name === MODEL) || {};

  return {
    mode: mode.id,
    label: mode.label,
    options,
    failed: false,
    loadSec: warm[0].loadSec,
    decodeTokPerSec: decodes.length ? decodes[Math.floor(decodes.length / 2)] : null,
    decodeSamples: decodes,
    prefillTokens: prefill.failed ? 0 : prefill.promptTokens,
    prefillTokPerSec: prefill.failed ? null : prefill.prefillTokPerSec,
    prefillError: prefill.failed ? prefill.error : null,
    residentSizeGb: self.sizeGb,
    residentVramGb: self.vramGb,
    sample: warm[warm.length - 1].text,
  };
}

(async () => {
  const report = { host: HOST, model: MODEL, tag: NOTE, context: CONTEXT, startedAt: new Date().toISOString(), runs: [] };
  console.log(`35B placement sweep  host=${HOST}  model=${MODEL}  ctx=${CONTEXT}`);
  console.log(`modes: ${selected.map((m) => m.id).join(', ')}`);

  for (const mode of selected) {
    console.log(`\n=== ${mode.id} — ${mode.label} ===`);
    const ticker = setInterval(() => progress(`${mode.id}: still working (${Math.round((Date.now() - t0) / 1000)}s)`), 15000);
    const t0 = Date.now();
    let result;
    try {
      result = await measure(mode);
    } catch (e) {
      result = { mode: mode.id, label: mode.label, failed: true, error: e.message };
    }
    clearInterval(ticker);
    report.runs.push(result);
    if (result.failed) {
      process.stdout.write(`\r\x1b[K${mode.id}: FAILED — ${String(result.error).slice(0, 200)}\n`);
    } else {
      process.stdout.write(
        `\r\x1b[K${mode.id}: decode ${result.decodeTokPerSec ?? '?'} tok/s | prefill ${result.prefillTokPerSec ?? '?'} tok/s ` +
        `| load ${result.loadSec}s | resident ${result.residentSizeGb ?? '?'} GB (vram ${result.residentVramGb ?? '?'} GB) ` +
        `| ${Math.round((Date.now() - t0) / 1000)}s\n`,
      );
    }
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  }

  await unloadAll();

  console.log('\n=== summary ===');
  console.log('mode'.padEnd(16) + 'decode tok/s'.padStart(13) + 'prefill tok/s'.padStart(14) + 'load s'.padStart(8) + 'resident GB'.padStart(13) + 'vram GB'.padStart(9));
  for (const r of report.runs) {
    if (r.failed) {
      console.log(r.mode.padEnd(16) + 'FAILED'.padStart(13) + ''.padStart(14) + ''.padStart(8) + ''.padStart(13) + ''.padStart(9) + '  ' + String(r.error).slice(0, 90));
      continue;
    }
    console.log(
      r.mode.padEnd(16) +
      String(r.decodeTokPerSec ?? '?').padStart(13) +
      String(r.prefillTokPerSec ?? '?').padStart(14) +
      String(r.loadSec ?? '?').padStart(8) +
      String(r.residentSizeGb ?? '?').padStart(13) +
      String(r.residentVramGb ?? '?').padStart(9),
    );
  }
  console.log(`\nwrote ${path.resolve(OUT)}`);
})().catch((e) => {
  console.error('\nsweep aborted:', e.message);
  process.exitCode = 1;
});
