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
        num_predict: 512,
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
      timeout: 45000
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

function buildPrompt(model, text, targetName, targetTag, instruction, context) {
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

async function testLongString() {
  const longText = "A full synchronization is required because your local database and the server at %1$s have diverged significantly. Choosing 'Upload' will overwrite your remote data with the %2$d items on this device. Choosing 'Download' will replace all local changes.";
  const context = "Modal warning dialog explaining irreversible database conflict resolution options";

  console.log("=== Testing Long Paragraph Translation (253 chars, 3 sentences) ===");
  console.log(`Input: "${longText}"\n`);

  // 1. Index-Translate 9B on zh-TW
  const p9 = buildPrompt('index-translate:9b', longText, 'Traditional Chinese (Taiwan)', 'zh-TW', "Write strictly in standard Traditional Chinese for Taiwan (繁體中文/正體字). Do not output any Simplified Chinese characters.", context);
  const r9 = await queryOllama(p9, 'index-translate:9b');
  console.log('[index-translate:9b] (zh-TW):');
  console.log(' ', stripThink(r9.response).trim());

  // 2. TranslateGemma 12B on de
  const p12 = buildPrompt('translategemma:12b', longText, 'German', 'de', "Write natural, professional mobile UI microcopy.", context);
  const r12 = await queryOllama(p12, 'translategemma:12b');
  console.log('\n[translategemma:12b] (de):');
  console.log(' ', stripThink(r12.response).trim());

  // 3. Index-Translate 35B on zh-TW
  const p35 = buildPrompt('index-translate:35b', longText, 'Traditional Chinese (Taiwan)', 'zh-TW', "Write strictly in standard Traditional Chinese for Taiwan (繁體中文/正體字). Do not output any Simplified Chinese characters.", context);
  const r35 = await queryOllama(p35, 'index-translate:35b');
  console.log('\n[index-translate:35b] (zh-TW):');
  console.log(' ', stripThink(r35.response).trim());
}

testLongString().catch(console.error);
