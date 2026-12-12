// Does pinning the weights matter? Two variants of the same placement (CPU-only, 8 threads):
// Ollama's default load mode (weights read into the process, still trimmable by Windows) and
// use_mlock (llama.cpp VirtualLock, "keep the model in RAM"). Same prompt, 8 repeats each, so the
// question is whether the tail latency of a 29-hour string sweep gets tighter, not just the median.
//
// Usage: node eval/scripts/bench_35b_mlock.js [--host=...] [--repeats=8]
const { execSync } = require('child_process');
const fs = require('fs');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const HOST = opt('host', 'http://127.0.0.1:11434').replace(/\/$/, '');
const MODEL = opt('model', 'index-translate:35b');
const REPEATS = Number(opt('repeats', '8'));
const OUT = opt('out', 'eval/reports/bench_35b_mlock.json');
const LOG = opt('log', 'eval/reports/bench_35b_mlock.log');

try { fs.writeFileSync(LOG, ''); } catch { /* console only */ }
const emit = process.stdout.write.bind(process.stdout);
process.stdout.write = (chunk, ...rest) => {
  try { fs.appendFileSync(LOG, typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString()); } catch { /* ignore */ }
  return emit(chunk, ...rest);
};
const progress = (msg) => process.stdout.write(`\r\x1b[K${msg}`);

const STRINGS = [
  'Settings > Privacy > Clear cache',
  'Could not connect to the server, please retry later.',
  'Delete all downloaded files from this device?',
  'Your session expired. Sign in again to continue.',
  'Showing 1-20 of 4,382 results',
  'The update will be installed the next time you restart.',
  'Do you want to save changes before closing?',
  'Filter by date, then press Enter to apply.',
];

const promptFor = (i) => [
  'Translate from eng_Latn to German.',
  'Return only translated text.',
  'Preserve placeholders exactly (e.g. %1$s, %d, {name}).',
  'Preserve XML tags exactly.',
  `Text: ${STRINGS[i % STRINGS.length]}`,
].join('\n');

const post = async (body, timeoutMs) => {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const started = Date.now();
  try {
    const r = await fetch(HOST + '/api/generate', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal,
    });
    return { j: await r.json().catch(() => ({})), wallMs: Date.now() - started, status: r.status };
  } catch (e) {
    return { j: { error: e.message }, wallMs: Date.now() - started, status: 0 };
  } finally {
    clearTimeout(timer);
  }
};

async function ps() {
  try {
    const d = await (await fetch(`${HOST}/api/ps`)).json();
    return (d.models || []).map((m) => `${m.name} ${(m.size / 1e9).toFixed(1)}GB vram=${((m.size_vram || 0) / 1e9).toFixed(1)}GB`);
  } catch { return []; }
}

async function unloadAll() {
  for (const m of (await (await fetch(`${HOST}/api/ps`)).json()).models || []) {
    await post({ model: m.name, prompt: 'x', stream: false, keep_alive: 0, options: { num_predict: 1 } }, 180000);
  }
  await new Promise((r) => setTimeout(r, 3000));
}

// Proof that the knob reached the runner: Ollama never logs the child's argv, but Windows knows it.
function runnerFlags() {
  try {
    const out = execSync(
      'powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter \\"Name=\'llama-server.exe\'\\").CommandLine"',
      { encoding: 'utf8', timeout: 30000 },
    );
    const m = out.match(/--load-mode\s+(\S+)/);
    return m ? m[1] : '(no --load-mode)';
  } catch {
    return '(unavailable)';
  }
}

const request = (i, options) => post({
  model: MODEL,
  prompt: promptFor(i),
  stream: false,
  think: false,
  keep_alive: '30m',
  options: { temperature: 0, num_predict: 96, num_ctx: 2048, num_thread: 8, num_gpu: 0, ...options },
}, 1800000);

async function variant(id, label, options) {
  await unloadAll();
  progress(`${id}: loading ...`);
  const first = await request(0, options);
  if (first.j.error) return { id, label, failed: true, error: String(first.j.error).slice(0, 200) };
  const loadMode = runnerFlags();

  const rows = [];
  for (let i = 1; i <= REPEATS; i++) {
    progress(`${id}: request ${i}/${REPEATS} ...`);
    const r = await request(i, options);
    if (r.j.error) { rows.push({ failed: true, error: String(r.j.error).slice(0, 160) }); continue; }
    rows.push({
      wallSec: +(r.wallMs / 1000).toFixed(2),
      decodeTokPerSec: +((r.j.eval_count || 0) / ((r.j.eval_duration || 1) / 1e9)).toFixed(2),
      tokens: r.j.eval_count || 0,
      secPerString: +(r.wallMs / 1000).toFixed(2),
    });
  }
  const ok = rows.filter((r) => !r.failed);
  const walls = ok.map((r) => r.wallSec).sort((a, b) => a - b);
  const median = walls[Math.floor(walls.length / 2)];
  return {
    id,
    label,
    options,
    failed: false,
    loadMode,
    loadSec: +((first.j.load_duration || 0) / 1e9).toFixed(1),
    requests: ok.length,
    medianSecPerString: median,
    minSecPerString: walls[0],
    maxSecPerString: walls[walls.length - 1],
    p90SecPerString: walls[Math.min(walls.length - 1, Math.floor(walls.length * 0.9))],
    spreadSec: +(walls[walls.length - 1] - walls[0]).toFixed(2),
    totalWallSec: +ok.reduce((a, r) => a + r.wallSec, 0).toFixed(1),
    decodeSamples: ok.map((r) => r.decodeTokPerSec),
  };
}

(async () => {
  const report = { host: HOST, model: MODEL, repeats: REPEATS, startedAt: new Date().toISOString(), variants: [] };
  console.log(`35B residency sweep  host=${HOST}  repeats=${REPEATS}`);
  console.log(`resident before: ${(await ps()).join(', ') || '(none)'}`);

  for (const [id, label, options] of [
    ['default', 'Ollama default load mode', { use_mlock: false }],
    ['mlock', 'use_mlock true (pin in RAM)', { use_mlock: true }],
  ]) {
    const ticker = setInterval(() => progress(`${id}: working ...`), 15000);
    const t0 = Date.now();
    const result = await variant(id, label, options);
    clearInterval(ticker);
    report.variants.push(result);
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    if (result.failed) {
      process.stdout.write(`\r\x1b[K${id}: FAILED ${result.error}\n`);
    } else {
      process.stdout.write(
        `\r\x1b[K${id}: load-mode=${result.loadMode} load=${result.loadSec}s ` +
        `median=${result.medianSecPerString}s/string p90=${result.p90SecPerString}s max=${result.maxSecPerString}s ` +
        `spread=${result.spreadSec}s (${Math.round((Date.now() - t0) / 1000)}s total)\n`,
      );
    }
  }

  await unloadAll();
  console.log('\n=== summary ===');
  for (const v of report.variants) {
    if (v.failed) { console.log(`${v.id.padEnd(9)} FAILED ${v.error}`); continue; }
    console.log(
      v.id.padEnd(9) + `load-mode=${String(v.loadMode).padEnd(10)}` +
      `median ${String(v.medianSecPerString).padStart(5)}s  p90 ${String(v.p90SecPerString).padStart(5)}s  ` +
      `max ${String(v.maxSecPerString).padStart(5)}s  of ${v.requests} requests`,
    );
  }
  console.log(`\nwrote ${OUT}`);
})().catch((e) => { console.error('\nmlock sweep aborted:', e.message); process.exitCode = 1; });
