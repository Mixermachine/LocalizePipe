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

async function testHebrewMarkup() {
  const text = "By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.";
  const context = "Legal disclaimer footer with HTML bold tags preserved strictly";

  // 1. Index-Translate 9B
  const pIndex = `<|im_start|>system\nYou are a professional mobile application localization engine.\nTranslate from English to Hebrew (he).\nReturn only translated text.\nPreserve all XML/HTML markup tags (<b>, </b>) exactly around corresponding words.\nLanguage-specific instructions: Translate into natural contemporary Hebrew. Keep all HTML tags (<b>, </b>) wrapped around the exact corresponding Hebrew words without dropping them.<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;

  // 2. TranslateGemma 12B Standard
  const pGemma1 = `You are a professional mobile application localization engine.
Translate from English to Hebrew (he).
Return only translated text with zero commentary.
Preserve all XML/HTML markup tags (<b>, </b>) exactly around corresponding words.
Language-specific instructions: Translate into natural contemporary Hebrew. Keep all HTML tags (<b>, </b>) wrapped around the exact corresponding Hebrew words without dropping them.

Text: ${text}`;

  // 3. TranslateGemma 12B with Gemma's Native Instruction format
  const pGemma2 = `Translate from en to he.
Return only translated text.
Preserve all XML/HTML tags <b> and </b> exactly. Do not remove HTML tags.
Text: ${text}`;

  console.log("=== Testing Hebrew HTML Markup Across Models ===\n");

  const res9b = await queryOllama(pIndex, 'index-translate:9b');
  console.log('Index-Translate 9B:');
  console.log(' ', stripThink(res9b.response).trim());

  const resG1 = await queryOllama(pGemma1, 'translategemma:12b');
  console.log('\nTranslateGemma 12B (Standard template):');
  console.log(' ', stripThink(resG1.response).trim());

  const resG2 = await queryOllama(pGemma2, 'translategemma:12b');
  console.log('\nTranslateGemma 12B (Gemma native tag prompt):');
  console.log(' ', stripThink(resG2.response).trim());
}

testHebrewMarkup().catch(console.error);
