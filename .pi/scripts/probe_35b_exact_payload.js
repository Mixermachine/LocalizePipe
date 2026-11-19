// Exact payload the plugin builds for 35B on CPU_ONLY (num_gpu:0): think:false + display name.
const BASE = 'http://127.0.0.1:11434';
const MODEL = 'index-translate:35b';
const prompt =
  'Translate from eng_Latn to Montenegrin (Latin).\nReturn only translated text.\n' +
  'Preserve placeholders exactly (e.g. %1$s, %d, {name}).\nPreserve XML tags exactly.\nText: Settings > Privacy > Clear cache';
const REASONING = /okay, the user wants|let me (start|break)|thinking process|<think/i;

async function call(suppressThinking) {
  const body = { model: MODEL, prompt, stream: false, options: { temperature: 0.1, num_gpu: 0 } };
  if (suppressThinking) body.think = false;
  const started = Date.now();
  const r = await fetch(BASE + '/api/generate', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json();
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const text = j.response || '';
  if (j.error) return console.log(`[${suppressThinking ? 'flag' : 'control'}] ERROR ${secs}s: ${String(j.error).slice(0, 160)}`);
  const tps = j.eval_count && j.eval_duration ? (j.eval_count / (j.eval_duration / 1e9)).toFixed(2) : '?';
  console.log(`[${suppressThinking ? 'flag  ' : 'control'}] ${secs}s  ${tps} tok/s  reasoning=${REASONING.test(text)}  text=${JSON.stringify(text.slice(0, 200))}`);
}

(async () => {
  await call(true);
  await call(false);
  await fetch(BASE + '/api/generate', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, prompt: 'x', stream: false, keep_alive: 0, options: { num_predict: 1 } }),
  });
  const ps = await (await fetch(BASE + '/api/ps')).json();
  console.log('resident after:', (ps.models || []).map((m) => m.name).join(', ') || '(none)');
})();
