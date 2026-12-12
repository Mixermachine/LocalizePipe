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

function buildP2(text, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to Traditional Chinese for Taiwan (zh-TW).\n`;
  sys += `Return only translated text with zero commentary or preamble.\n`;
  sys += `Preserve format specifiers (%s, %d, %.1f) and tags (<b>, </b>) exactly.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation: ${context}\n`;
  sys += `Language-specific instructions: Write strictly in standard Traditional Chinese (繁體中文/正體字). Do not output any Simplified Chinese characters.`;

  return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

async function runTest() {
  const strings = [
    { id: "status_active", text: "Active now", context: "Chat avatar online status indicator" },
    { id: "btn_save", text: "Save changes", context: "Primary action button on user profile editing screen" },
    { id: "btn_discard", text: "Discard draft", context: "Button inside a message compose discard alert" },
    { id: "lbl_optional", text: "Optional", context: "Input label badge indicating a field does not require completion" },
    { id: "fmt_filesize_float", text: "Download complete (%.1f MB)", context: "Download notification completion summary" },
    { id: "legal_terms_html", text: "By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.", context: "Legal disclaimer footer with HTML bold tags preserved strictly" }
  ];

  console.log("=== Testing P2 Pure Steering Across zh-TW ===");
  for (const s of strings) {
    const prompt = buildP2(s.text, s.context);
    const res = await queryOllama(prompt, 'index-translate:9b');
    console.log(`[${s.id}] "${s.text}" -> "${stripThink(res.response).trim()}"`);
  }
}

runTest().catch(console.error);
