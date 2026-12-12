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

    const req = require('http').request({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/generate',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000
    }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function testPromptOrders() {
  const text = "Active now";
  const context = "Chat avatar online status indicator";

  const p1 = `<|im_start|>system\nYou are a professional mobile application localization engine.\nTranslate from English to Traditional Chinese for Taiwan (zh-TW).\nReturn only translated text.\nAll characters must be written in standard Traditional Chinese characters (正體字). Never use Simplified Chinese characters.\nAdditional context: ${context}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;

  const p2 = `<|im_start|>system\nYou are a professional mobile application localization engine.\nTranslate from English to Traditional Chinese for Taiwan (zh-TW).\nPreserve format specifiers (%s, %d) and tags (<b>, </b>) exactly.\nUse additional context only to disambiguate: ${context}\nLanguage-specific instructions: Write strictly in standard Traditional Chinese (繁體中文/正體字). Do not output any Simplified Chinese characters.<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;

  const p3 = `<|im_start|>system\nYou are a professional mobile application localization engine translating into Taiwan Traditional Chinese (zh-TW).\nPreserve placeholders and tags.\nLanguage-specific instructions: Write exclusively in standard Traditional Chinese characters (繁體正體). Do not use Simplified Chinese glyphs.<|im_end|>\n<|im_start|>user\nContext: ${context}\nTranslate: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;

  const p4 = `<|im_start|>system\nYou are a professional mobile application localization engine.\nTarget Language: Traditional Chinese (Taiwan, zh-TW, 繁體中文)\nScript constraint: Output must strictly contain only Traditional Chinese characters (正體字). Any Simplified Chinese character is forbidden.<|im_end|>\n<|im_start|>user\nContext: ${context}\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;

  const res1 = await queryOllama(p1, 'index-translate:9b');
  console.log('P1:', stripThink(res1.response).trim());

  const res2 = await queryOllama(p2, 'index-translate:9b');
  console.log('P2:', stripThink(res2.response).trim());

  const res3 = await queryOllama(p3, 'index-translate:9b');
  console.log('P3:', stripThink(res3.response).trim());

  const res4 = await queryOllama(p4, 'index-translate:9b');
  console.log('P4:', stripThink(res4.response).trim());
}

testPromptOrders().catch(console.error);
