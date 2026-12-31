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

function buildPrompt(instruction, text, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to Traditional Chinese for Taiwan (zh-TW).\n`;
  sys += `Return only the translated text with zero commentary or preamble.\n`;
  sys += `Language-specific instructions: ${instruction}\n`;
  if (context) sys += `Additional context: ${context}\n`;

  return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

async function testVariations() {
  const variations = [
    {
      label: "Variation 1: Character Standard Emphasis",
      instruction: "Translate strictly into Traditional Chinese for Taiwan (繁體中文/臺灣正體). Every single character must strictly be a standard Traditional Chinese character. Use authentic Taiwanese mobile UI phrasing."
    },
    {
      label: "Variation 2: Negative Script Boundary (Without naming specific words)",
      instruction: "Translate strictly into standard Traditional Chinese for Taiwan (繁體中文). All output must be written exclusively in Traditional Chinese characters. Do not use any Simplified Chinese characters under any circumstances."
    },
    {
      label: "Variation 3: Positive Register & Orthographic Standard",
      instruction: "Translate into Taiwan Traditional Chinese (正體中文). Adhere strictly to the standard character forms established by the Ministry of Education in Taiwan. Use concise Taiwan app microcopy."
    },
    {
      label: "Variation 4: High-frequency glyph constraint",
      instruction: "Translate strictly into Traditional Chinese for Taiwan (繁體中文). Maintain complete Traditional orthography throughout all status indicators, buttons, and dialogs. Every character must use its standard Traditional Chinese form."
    }
  ];

  for (const v of variations) {
    console.log(`\n--- ${v.label} ---`);
    const prompt = buildPrompt(v.instruction, "Active now", "Chat avatar online status indicator");
    const res = await queryOllama(prompt, 'index-translate:9b');
    const out = stripThink(res.response).trim();
    const hasSimplified = out.includes('线');
    console.log(`Output: "${out}" | Contains Simplified '线': ${hasSimplified ? 'YES (FAILED)' : 'NO (PASSED)'}`);
  }
}

testVariations().catch(console.error);
