const http = require('http');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
}

function queryOllama(prompt, model = 'index-translate:9b') {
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
      keep_alive: '10m'
    });

    const req = http.request({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/generate',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000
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

function buildPromptExact(model, text, targetName, targetTag, instruction, context) {
  const isIndex = model.toLowerCase().includes('index-translate');

  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f, %.2f, %d%%) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML/XLIFF markup tags (<b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) exactly around corresponding words.\n`;
  sys += `In ICU message patterns, preserve structural syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output.\nAdditional context: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  if (isIndex) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  return `${sys.trim()}\n\nText: ${text}`;
}

async function debugHebrew() {
  const text = "By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.";
  const context = "Legal disclaimer footer with HTML bold tags preserved strictly";
  const instruction = "Translate into natural contemporary Hebrew suited for mobile application microcopy. Use standard concise terminology for action buttons and alerts. Keep all HTML tags (<b>, </b>) wrapped around the exact corresponding Hebrew words without dropping or altering the tags. Keep all technical format tokens (%s, %d) in Latin ASCII.";

  console.log("=== Debugging Hebrew Across Models with Exact Runner Prompt ===");

  const p9 = buildPromptExact('index-translate:9b', text, 'Hebrew', 'he', instruction, context);
  const r9 = await queryOllama(p9, 'index-translate:9b');
  console.log('[index-translate:9b]:', stripThink(r9.response).trim());

  const p35 = buildPromptExact('index-translate:35b', text, 'Hebrew', 'he', instruction, context);
  const r35 = await queryOllama(p35, 'index-translate:35b');
  console.log('[index-translate:35b]:', stripThink(r35.response).trim());

  const p12 = buildPromptExact('translategemma:12b', text, 'Hebrew', 'he', instruction, context);
  const r12 = await queryOllama(p12, 'translategemma:12b');
  console.log('[translategemma:12b]:', stripThink(r12.response).trim());
}

debugHebrew().catch(console.error);
