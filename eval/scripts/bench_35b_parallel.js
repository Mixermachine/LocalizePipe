// Slot-batching sweep for index-translate:35b: how many strings per hour does this box actually
// produce, and does Ollama's parallel-slot batching help a bandwidth-bound MoE decode?
//
// Placement is settled (CPU-only, 8 threads: 18.6 tok/s decode vs 14.6 for the best iGPU split).
// Decode reads ~1.8 GB of expert weights per token no matter how many threads run, so a second
// sequence in the same batch amortises those reads instead of queueing behind them. This measures
// how much of that win survives on a 32 GB unified box.
//
// Usage:
//   node eval/scripts/bench_35b_parallel.js --host=http://127.0.0.1:11435 --conc=1,2,3 --waves=3
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const HOST = opt('host', 'http://127.0.0.1:11434').replace(/\/$/, '');
const MODEL = opt('model', 'index-translate:35b');
const THREADS = Number(opt('threads', '8'));
const CTX = Number(opt('ctx', '2048'));
const PREDICT = Number(opt('predict', '96'));
const WAVES = Number(opt('waves', '3'));
const CONC = opt('conc', '1,2,3').split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => n > 0);
const OUT = opt('out', 'eval/reports/bench_35b_parallel.json');
const LOG = opt('log', 'eval/reports/bench_35b_parallel.log');
// 'ollama' talks /api/generate; 'completion' talks llama-server's own /completion, which is the
// only way to get real slot batching here (Ollama clamps runner.parallel to 1 for this model).
const API = opt('api', 'ollama');

try { fs.writeFileSync(LOG, ''); } catch { /* console only */ }
const emit = process.stdout.write.bind(process.stdout);
process.stdout.write = (chunk, ...rest) => {
  try { fs.appendFileSync(LOG, typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString()); } catch { /* ignore */ }
  return emit(chunk, ...rest);
};
const progress = (msg) => process.stdout.write(`\r\x1b[K${msg}`);

// Distinct strings of comparable length, so no wave is won by the prompt cache.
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
const LANG = 'German';

// Prefill probe, same shape as bench_35b_modes.js so the two are comparable.
const PREFILL_PROMPT = (() => {
  const sentence = 'The installer writes a settings file into the per-user application data folder and then restarts the helper service. ';
  return [
    'Translate from eng_Latn to German.',
    'Return only translated text.',
    'Preserve placeholders exactly (e.g. %1$s, %d, {name}).',
    'Preserve XML tags exactly.',
    `Text: ${sentence.repeat(170).trim()}`,
  ].join('\n');
})();

const promptFor = (i) => [
  'Translate from eng_Latn to ' + LANG + '.',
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
    const r = await fetch(HOST + (API === 'completion' ? '/completion' : '/api/generate'), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal,
    });
    const j = await r.json().catch(() => ({}));
    return { j, wallMs: Date.now() - started, status: r.status };
  } catch (e) {
    return { j: { error: e.message }, wallMs: Date.now() - started, status: 0 };
  } finally {
    clearTimeout(timer);
  }
};

async function ps() {
  try {
    const d = await (await fetch(`${HOST}/api/ps`)).json();
    return (d.models || []).map((m) => ({ name: m.name, sizeGb: +((m.size || 0) / 1e9).toFixed(2), vramGb: +((m.size_vram || 0) / 1e9).toFixed(2) }));
  } catch { return []; }
}

async function unloadAll() {
  for (const m of await ps()) {
    await post({ model: m.name, prompt: 'x', stream: false, keep_alive: 0, options: { num_predict: 1 } }, 180000);
  }
  await new Promise((r) => setTimeout(r, 3000));
}

const parseResult = (j) => {
  if (API === 'completion') {
    const t = j.timings || {};
    return {
      error: j.error,
      evalCount: t.predicted_n || 0,
      evalNs: (t.predicted_ms || 0) * 1e6,
      promptCount: t.prompt_n || 0,
      promptNs: (t.prompt_ms || 0) * 1e6,
      loadNs: 0,
      response: j.content || '',
    };
  }
  return {
    error: j.error,
    evalCount: j.eval_count || 0,
    evalNs: j.eval_duration || 0,
    promptCount: j.prompt_eval_count || 0,
    loadNs: j.load_duration || 0,
    response: j.response || '',
  };
};

const request = (i) => post(API === 'completion'
  ? {
    prompt: promptFor(i),
    n_predict: PREDICT,
    temperature: 0,
    cache_prompt: false,
    n_threads: THREADS,
  }
  : {
    model: MODEL,
    prompt: promptFor(i),
    stream: false,
    think: false,
    keep_alive: '30m',
    options: { temperature: 0, num_predict: PREDICT, num_ctx: CTX, num_thread: THREADS, num_gpu: 0 },
  }, 1800000);

async function wave(conc, waveIndex) {
  const started = Date.now();
  const raw = await Promise.all(Array.from({ length: conc }, (_, i) => request(waveIndex * conc + i)));
  const wallSec = (Date.now() - started) / 1000;
  const results = raw.map((r) => ({ ...parseResult(r.j), status: r.status, wallMs: r.wallMs }));
  const ok = results.filter((r) => !r.error && r.status === 200);
  if (!ok.length) {
    return { conc, failed: true, error: String(results[0].error || 'unknown').slice(0, 300), wallSec };
  }
  const tokens = ok.reduce((a, r) => a + r.evalCount, 0);
  const evalNs = ok.reduce((a, r) => a + r.evalNs, 0);
  const promptTokens = ok.reduce((a, r) => a + r.promptCount, 0);
  return {
    conc,
    failed: ok.length !== results.length,
    okCount: ok.length,
    wallSec: +wallSec.toFixed(2),
    tokens,
    promptTokens,
    aggregateTokPerSec: +(tokens / wallSec).toFixed(2),
    perRequestTokPerSec: +(evalNs ? ok.reduce((a, r) => a + (r.evalNs ? r.evalCount / (r.evalNs / 1e9) : 0), 0) / ok.length : 0).toFixed(2),
    latencySec: +Math.max(...ok.map((r) => r.wallMs / 1000)).toFixed(2),
    avgTokens: +(tokens / ok.length).toFixed(1),
    sample: String(ok[0].response || '').slice(0, 80),
  };
}

(async () => {
  const report = { host: HOST, model: MODEL, threads: THREADS, context: CTX, startedAt: new Date().toISOString(), waves: [] };
  console.log(`35B parallel sweep  host=${HOST}  model=${MODEL}  threads=${THREADS}  conc=${CONC.join(',')}  waves=${WAVES}`);

  await unloadAll();
  progress('loading model ...');
  const warm = await request(0);
  const warmParsed = parseResult(warm.j);
  if (warmParsed.error) {
    console.log(`\nload failed: ${warmParsed.error}`);
    fs.writeFileSync(OUT, JSON.stringify({ ...report, error: warmParsed.error }, null, 2));
    process.exitCode = 1;
    return;
  }
  console.log(`\nloaded in ${(warmParsed.loadNs / 1e9).toFixed(1)}s, resident ${JSON.stringify(await ps())}`);

  for (const conc of CONC) {
    for (let w = 0; w < WAVES; w++) {
      const ticker = setInterval(() => progress(`${conc} concurrent: wave ${w + 1}/${WAVES} running ...`), 10000);
      const r = await wave(conc, w + conc);
      clearInterval(ticker);
      report.waves.push(r);
      if (r.failed) {
        process.stdout.write(`\r\x1b[Kconc=${conc} wave=${w + 1}: FAILED ${String(r.error || '').slice(0, 120)}\n`);
      } else {
        process.stdout.write(
          `\r\x1b[Kconc=${conc} wave=${w + 1}: aggregate ${r.aggregateTokPerSec} tok/s ` +
          `| per-request ${r.perRequestTokPerSec} tok/s | latency ${r.latencySec}s | ${r.tokens} tok in ${r.wallSec}s\n`,
        );
      }
      fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    }
  }

  // One long-prompt request, so prompt processing is measured on the same placement as decode.
  progress('prefill probe ...');
  const pre = await post(API === 'completion'
    ? { prompt: PREFILL_PROMPT, n_predict: 8, temperature: 0, cache_prompt: false }
    : {
      model: MODEL, prompt: PREFILL_PROMPT, stream: false, think: false, keep_alive: '30m',
      options: { temperature: 0, num_predict: 8, num_ctx: CTX, num_thread: THREADS, num_gpu: 0 },
    }, 1800000);
  const preParsed = parseResult(pre.j);
  report.prefill = preParsed.error
    ? { failed: true, error: String(preParsed.error).slice(0, 200) }
    : {
      failed: false,
      promptTokens: preParsed.promptCount,
      prefillTokPerSec: +(preParsed.promptCount / (preParsed.promptNs / 1e9)).toFixed(2),
    };
  console.log(`\nprefill: ${report.prefill.failed ? 'FAILED ' + report.prefill.error : report.prefill.prefillTokPerSec + ' tok/s on ' + report.prefill.promptTokens + ' prompt tokens'}`);

  await unloadAll();

  console.log('\n=== summary (median wave per concurrency) ===');
  console.log('conc'.padEnd(6) + 'aggregate tok/s'.padStart(17) + 'per-request tok/s'.padStart(19) + 'latency s'.padStart(11) + 'tok/wave'.padStart(10) + 'strings/h*'.padStart(13));
  const med = (vals) => { const s = [...vals].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  for (const conc of CONC) {
    const ws = report.waves.filter((w) => w.conc === conc && !w.failed);
    if (!ws.length) { console.log(String(conc).padEnd(6) + 'FAILED'.padStart(17)); continue; }
    const agg = med(ws.map((w) => w.aggregateTokPerSec));
    const avgTok = med(ws.map((w) => w.avgTokens));
    console.log(
      String(conc).padEnd(6) +
      String(agg).padStart(17) +
      String(med(ws.map((w) => w.perRequestTokPerSec))).padStart(19) +
      String(med(ws.map((w) => w.latencySec))).padStart(11) +
      String(med(ws.map((w) => w.tokens))).padStart(10) +
      String(+(agg / avgTok * 3600).toFixed(0)).padStart(13),
    );
  }
  console.log('* strings/h at the measured average output length per string; not an eval throughput promise.');
  console.log(`\nwrote ${path.resolve(OUT)}`);
})().catch((e) => {
  console.error('\nparallel sweep aborted:', e.message);
  process.exitCode = 1;
});
