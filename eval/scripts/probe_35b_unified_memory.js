// 35B on unified memory: does it run when the GPU layer count leaves headroom?
// The default attempt died allocating a 285 MB Vulkan buffer, i.e. auto-fit put too many
// layers on the shared device. num_gpu caps that; num_gpu=0 is pure CPU over unified RAM.
const BASE = 'http://127.0.0.1:11434';
const MODEL = 'index-translate:35b';
const prompt =
  'Translate from eng_Latn to Montenegrin (Latin).\nReturn only translated text.\n' +
  'Preserve placeholders exactly (e.g. %1$s, %d, {name}).\nPreserve XML tags exactly.\nText: Settings > Privacy > Clear cache';
const REASONING = /okay, the user wants|let me (start|break)|thinking process|<think/i;

const post = async (path, body, timeoutMs) => {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const started = Date.now();
  try {
    const r = await fetch(BASE + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    const text = await r.text();
    return { status: r.status, text, secs: (Date.now() - started) / 1000 };
  } catch (e) {
    return { status: 0, text: JSON.stringify({ error: e.message }), secs: (Date.now() - started) / 1000 };
  } finally {
    clearTimeout(timer);
  }
};

async function unloadAll() {
  const ps = await (await fetch(BASE + '/api/ps')).json();
  for (const m of ps.models || []) {
    await post('/api/generate', { model: m.name, prompt: 'x', stream: false, keep_alive: 0, options: { num_predict: 1 } }, 120000);
  }
}

async function attempt(label, options, timeoutMs) {
  await unloadAll();
  process.stdout.write(`\n[${label}] loading`);
  const ticker = setInterval(() => process.stdout.write('.'), 10000);
  const res = await post('/api/generate', {
    model: MODEL,
    prompt,
    stream: false,
    think: false,
    options: { temperature: 0.1, num_predict: 64, ...options },
  }, timeoutMs);
  clearInterval(ticker);

  let j = {};
  try { j = JSON.parse(res.text); } catch { /* keep empty */ }

  if (res.status !== 200 || j.error) {
    console.log(`  FAILED ${res.status} in ${res.secs.toFixed(1)}s`);
    console.log('  ' + String(j.error || res.text).slice(0, 300).replace(/\n/g, ' '));
    return null;
  }

  const text = j.response || '';
  const tokPerSec = j.eval_count && j.eval_duration ? (j.eval_count / (j.eval_duration / 1e9)) : null;
  console.log(`  OK in ${res.secs.toFixed(1)}s  load=${((j.load_duration || 0) / 1e9).toFixed(1)}s  tok/s=${tokPerSec ? tokPerSec.toFixed(2) : '?'}`);
  console.log(`  reasoning=${REASONING.test(text)}  text=${JSON.stringify(text.slice(0, 200))}`);
  return { text, tokPerSec, secs: res.secs };
}

(async () => {
  const results = [];
  // Pure CPU over unified RAM: no device buffer can run out.
  results.push(['num_gpu=0 (CPU)', await attempt('num_gpu=0, num_ctx=2048', { num_gpu: 0, num_ctx: 2048 }, 1500000)]);
  // Partial offload: some layers on the shared device, the rest on CPU.
  results.push(['num_gpu=20', await attempt('num_gpu=20, num_ctx=2048', { num_gpu: 20, num_ctx: 2048 }, 1500000)]);
  results.push(['num_gpu=40', await attempt('num_gpu=40, num_ctx=2048', { num_gpu: 40, num_ctx: 2048 }, 1500000)]);

  await unloadAll();
  const after = await (await fetch(BASE + '/api/ps')).json();
  console.log('\nresident after:', (after.models || []).map((m) => m.name).join(', ') || '(none)');

  console.log('\n=== summary ===');
  for (const [label, r] of results) {
    console.log(`  ${label.padEnd(18)} ${r ? 'runs (' + r.secs.toFixed(0) + 's, ' + (r.tokPerSec ? r.tokPerSec.toFixed(2) + ' tok/s' : '?') + ')' : 'does not run'}`);
  }
})();
