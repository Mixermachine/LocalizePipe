const BASE = 'http://127.0.0.1:11434';
const T = (s) => console.log(s);
const post = async (p, b) => { const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); if (!r.ok) throw new Error(p + ' ' + r.status + ' ' + (await r.text()).slice(0, 200)); return r.json(); };
const TXT = 'Settings > Privacy > Clear cache';
const P = (tgt) => `Translate from eng_Latn to ${tgt}.\nReturn only translated text.\nPreserve placeholders exactly (e.g. %1$s, %d, {name}).\nPreserve XML tags exactly.\n\n${TXT}`;
const LEAK = /Okay, the user wants|Here'?s a (thinking|translation)|Thinking Process|Let me (start|break)|First, "/i;
const CJK = /\p{Script=Han}/u;
const MON = /Pode[sš]avanja|privatnost|Obri[sš]i|ke[sš]|Подешавања|приватност/i;
function show(label, r) {
  const text = String(r.text || '');
  T(`\n${LEAK.test(text) ? '[LEAK]' : '[ok]  '} ${label}`);
  T(`   thinking: ${r.thinking ? JSON.stringify(String(r.thinking).slice(0, 120)) : '(none)'}`);
  T(`   flags:    leak=${LEAK.test(text)} cjk=${CJK.test(text)} montenegrin=${MON.test(text)}`);
  T(`   text:     ${JSON.stringify(text.slice(0, 300))}`);
}
async function gen(model, prompt, extra = {}) { const j = await post('/api/generate', { model, prompt, stream: false, options: { temperature: 0.1, num_predict: 256 }, ...extra }); return { text: j.response ?? '', thinking: j.thinking ?? null }; }
async function chat(model, text, think) { const b = { model, messages: [{ role: 'user', content: text }], stream: false, options: { temperature: 0.1, num_predict: 256 } }; if (think !== undefined) b.think = think; const j = await post('/api/chat', b); const m = j.message || {}; return { text: m.content ?? '', thinking: m.thinking ?? null }; }
async function streamLines(path, body) { const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, stream: true }) }); const t = await r.text(); return t.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); }
async function unload(model) { try { await post('/api/generate', { model, prompt: 'x', stream: false, keep_alive: 0, options: { num_predict: 1 } }); } catch (e) { T('unload ' + model + ' failed: ' + e.message); } }
(async () => {
  try { const ps = await (await fetch(BASE + '/api/ps')).json(); T('resident at start: ' + ((ps.models || []).map(m => m.name + ' ' + (m.size / 1e9).toFixed(2) + 'GB').join(', ') || '(none)')); } catch (e) { T('ps failed: ' + e.message); }
  const M = 'index-translate:9b';
  T('\n=== A. target-language code matrix (/api/chat think:false) ===');
  for (const code of ['cnr', 'cnr_Latn', 'Montenegrin', 'sr_Latn', 'cnr-Latn']) {
    try { show(`target="${code}"`, await chat(M, P(code), false)); } catch (e) { T(`[ERROR] ${code}: ${e.message}`); }
  }
  T('\n=== B. streaming /api/generate, raw prompt (what the plugin runs) ===');
  try {
    const ch = await streamLines('/api/generate', { model: M, prompt: P('cnr'), options: { temperature: 0.1, num_predict: 256 } });
    const content = ch.map(c => c.response || '').join('');
    const first = ch.filter(c => (c.response || '').trim()).slice(0, 2).map(c => JSON.stringify(c.response.slice(0, 120)));
    show('stream generate cnr', { text: content, thinking: null });
    T(`   first streamed chunks: ${first.join(' | ')}`);
  } catch (e) { T('[ERROR] stream generate: ' + e.message); }
  T('\n=== C. /api/generate + think:false ===');
  try { show('generate think:false', await gen(M, P('cnr'), { think: false })); } catch (e) { T('[ERROR] generate think:false: ' + e.message); }
  T('\n=== D. /api/generate + chat_template_kwargs.enable_thinking=false ===');
  try { show('generate kwargs', await gen(M, P('cnr'), { chat_template_kwargs: { enable_thinking: false } })); } catch (e) { T('[ERROR] kwargs: ' + e.message); }
  T('\n=== E. streaming /api/chat think:false (chunk separation) ===');
  try {
    const ch = await streamLines('/api/chat', { model: M, messages: [{ role: 'user', content: P('cnr') }], think: false, options: { temperature: 0.1, num_predict: 256 } });
    const content = ch.map(c => (c.message || {}).content || '').join('');
    const thinking = ch.map(c => (c.message || {}).thinking || '').join('');
    T(`   content chunks=${ch.filter(c => ((c.message || {}).content || '').length > 0).length} thinking chunks=${ch.filter(c => ((c.message || {}).thinking || '').length > 0).length}`);
    show('stream chat think:false', { text: content, thinking });
  } catch (e) { T('[ERROR] stream chat: ' + e.message); }
  T('\n=== F. translategemma:12b (non-thinking family) ===');
  await unload(M);
  try {
    const sh = await post('/api/show', { model: 'translategemma:12b' });
    const tpl = String(sh.template || '');
    T(`   12b template: has <think>=${/think/.test(tpl)}  has <start_of_turn>=${/start_of_turn/.test(tpl)}`);
    show('12b generate plain', await gen('translategemma:12b', P('cnr')));
    try { show('12b generate think:false', await gen('translategemma:12b', P('cnr'), { think: false })); } catch (e) { T('[ERROR] 12b think:false -> ' + e.message); }
  } catch (e) { T('[ERROR] 12b: ' + e.message); }
  await unload('translategemma:12b');
  try { const ps = await (await fetch(BASE + '/api/ps')).json(); T('\nresident at end: ' + ((ps.models || []).map(m => m.name + ' @' + (m.size / 1e9).toFixed(2) + 'GB').join(', ') || '(none)')); } catch (e) {}
})();
