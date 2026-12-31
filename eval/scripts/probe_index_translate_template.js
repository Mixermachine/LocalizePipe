// Probe: does index-translate really receive a think-suppressed template?
// Reuses the exact prompt shape LocalAiTranslationService.buildPrompt produces.
const BASE = 'http://127.0.0.1:11434';
let pass = 0, fail = 0;
const log = (s) => { console.log(s); };

function buildPluginPrompt(baseText, src, tgt, instruction) {
  const lines = [
    `Translate from ${src} to ${tgt}.`,
    'Return only translated text.',
    'Preserve placeholders exactly (e.g. %1$s, %d, {name}).',
    'Preserve XML tags exactly.',
  ];
  if (instruction) lines.push(`Language-specific instructions: ${instruction}`);
  lines.push('', baseText);
  return lines.join('\n');
}

async function post(path, body) {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`);
  return r.json();
}

async function generate(model, prompt) {
  const j = await post('/api/generate', {
    model, prompt, stream: false,
    options: { temperature: 0.1, num_predict: 512 },
  });
  return { text: j.response ?? '', thinking: j.thinking ?? null, done: j.done_reason };
}

async function chat(model, userText, think) {
  const body = {
    model,
    messages: [{ role: 'user', content: userText }],
    stream: false,
    options: { temperature: 0.1, num_predict: 512 },
  };
  if (think !== undefined) body.think = think;
  const j = await post('/api/chat', body);
  const m = j.message ?? {};
  return { text: m.content ?? '', thinking: m.thinking ?? null, done: j.done_reason };
}

const REASONING = /<think>|<\/think>|Here'?s a thinking process|Thinking Process|^Let me |^\d+\.\s+\*\*/i;

function report(name, res, expectReasoningFree) {
  const leaked = REASONING.test(res.text);
  const ok = expectReasoningFree ? !leaked : true;
  const tag = ok ? 'PASS' : 'LEAK';
  if (ok) pass++; else fail++;
  log('');
  log(`[${tag}] ${name}`);
  log(`   thinking-field: ${res.thinking ? JSON.stringify(res.thinking.slice(0, 160)) : '(absent/empty)'}`);
  log(`   done_reason:    ${res.done ?? '?'}`);
  log(`   response:       ${JSON.stringify(res.text.slice(0, 400))}`);
  return { leaked, ok };
}

(async () => {
  const TGT = 'cnr';                       // Montenegrin, the reported case
  const SRC = 'eng_Latn';
  const TXT = 'Settings > Privacy > Clear cache';
  const pluginPrompt = buildPluginPrompt(TXT, SRC, TGT, null);

  log('==== 1. exactly what the plugin sends via /api/generate ====');
  const a = await generate('index-translate:9b', pluginPrompt);
  report('generate /api/generate raw prompt (index-translate:9b)', a, true);

  log('');
  log('==== 2. same model through /api/chat, default thinking ====');
  const b = await chat('index-translate:9b', pluginPrompt);
  report('chat /api/chat default (thinking on)', b, true);

  log('');
  log('==== 3. same model through /api/chat with think:false ====');
  const c = await chat('index-translate:9b', pluginPrompt, false);
  report('chat /api/chat think:false', c, true);

  log('');
  log('==== 4. the -opt variant the plugin resolves to first ====');
  const d = await generate('index-translate:9b-opt', pluginPrompt);
  report('generate index-translate:9b-opt', d, true);

  log('');
  log('==== 5. hand-built chatml with <think> pre-closed ====');
  const chatml =
    '<|im_start|>system\nYou are a professional translator. Return only the translation.<|im_end|>\n' +
    `<|im_start|>user\n${pluginPrompt}<|im_end|>\n` +
    '<|im_start|>assistant\n<think>\n\n</think>\n\n';
  const e = await generate('index-translate:9b', chatml);
  report('generate hand-built chatml, think pre-closed', e, true);

  log('');
  log('='.repeat(60));
  log(`summary: ${pass} clean, ${fail} leaking`);
  log('='.repeat(60));
})();
