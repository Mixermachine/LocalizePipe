// Diagnostic: what does Ollama actually return for 35B on this box?
const BASE = 'http://127.0.0.1:11434';
const MODEL = 'index-translate:35b';
const prompt =
  'Translate from eng_Latn to Montenegrin (Latin).\nReturn only translated text.\n' +
  'Preserve placeholders exactly (e.g. %1$s, %d, {name}).\nPreserve XML tags exactly.\nText: Settings > Privacy > Clear cache';

(async () => {
  const ps = await (await fetch(BASE + '/api/ps')).json();
  console.log('resident before:', (ps.models || []).map((m) => m.name).join(', ') || '(none)');

  const started = Date.now();
  const ticker = setInterval(() => process.stdout.write('.'), 5000);
  let raw = '';
  try {
    const r = await fetch(BASE + '/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, prompt, stream: true, think: false, options: { temperature: 0.1, num_predict: 200 } }),
    });
    raw = await r.text();
    console.log(`\nhttp status: ${r.status}`);
  } catch (e) {
    console.log('\nfetch failed: ' + e.message);
  }
  clearInterval(ticker);

  const lines = raw.split('\n').filter(Boolean);
  const objs = [];
  for (const l of lines) { try { objs.push(JSON.parse(l)); } catch { /* ignore */ } }
  const keys = new Set();
  for (const o of objs) for (const k of Object.keys(o)) keys.add(k);

  console.log(`elapsed: ${((Date.now() - started) / 1000).toFixed(1)}s  chunks: ${objs.length}`);
  console.log('keys seen:', [...keys].join(', '));
  const errs = objs.filter((o) => o.error);
  if (errs.length) console.log('errors:', JSON.stringify(errs.slice(0, 2)));
  const last = objs[objs.length - 1] || {};
  console.log('last object:', JSON.stringify(last).slice(0, 400));
  const text = objs.map((o) => o.response || '').join('');
  const thinking = objs.map((o) => o.thinking || '').join('');
  console.log('response text:', JSON.stringify(text.slice(0, 300)));
  console.log('thinking text:', JSON.stringify(thinking.slice(0, 300)));

  try {
    await fetch(BASE + '/api/generate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, prompt: 'x', stream: false, keep_alive: 0, options: { num_predict: 1 } }),
    });
  } catch (e) { console.log('unload failed: ' + e.message); }
})();
