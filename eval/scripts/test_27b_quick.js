const http = require('http');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
}

function queryOllama(prompt, model) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: model,
      stream: false,
      prompt: prompt,
      options: {
        temperature: 0.0,
        num_predict: 256,
        num_ctx: 2048,
        stop: ["<|im_end|>", "<|im_start|>"]
      },
      keep_alive: 0
    });

    const req = http.request({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/generate',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 60000
    }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function test27b() {
  const text = 'The account "<xliff:g id="account">%1$s</xliff:g>" will be removed from <xliff:g id="app_name">%2$s</xliff:g>.';
  const context = "Account deletion confirmation modal";
  const prompt = `You are a professional mobile application localization engine.
Translate from English to German (de).
Return only translated text with zero commentary, preamble, or explanation.
Preserve all format specifiers (%s, %d, %1$s, %.1f) in their original ASCII form.
Preserve all XML/HTML/XLIFF markup tags (<xliff:g id="...">, </xliff:g>) exactly around corresponding words.
Additional context: ${context}
Language-specific instructions: Write natural modern German mobile UI microcopy.

Text: ${text}`;

  console.log("=== Testing TranslateGemma 27B on Remote Host ===");
  const t0 = Date.now();
  const res = await queryOllama(prompt, 'translategemma:27b');
  console.log(`Latency: ${Date.now() - t0}ms`);
  console.log('Output:', stripThink(res.response).trim());
}

test27b().catch(console.error);
