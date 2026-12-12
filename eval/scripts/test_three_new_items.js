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

function buildPrompt(text, targetName, targetTag, instruction, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML/XLIFF markup tags (<xliff:g id="...">, </xliff:g>, <b>, </b>) exactly.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output.\nAdditional context: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

async function testNewStrings() {
  const items = [
    {
      id: "a11y_voice_message_scrub",
      text: "Voice message, duration: %1$s, current position: %2$s",
      context: "Screen reader accessibility announcement for a paused voice message with dynamic duration and playback scrub position"
    },
    {
      id: "crypto_e2ee_identity_reset",
      text: "%1$s's digital identity was reset. %2$s",
      context: "End-to-end encryption security alert when a contact's cryptographic identity keys change, where %2$s is an advisory warning"
    },
    {
      id: "account_delete_xliff_fmt",
      text: 'The account "<xliff:g id="account">%1$s</xliff:g>" will be removed from <xliff:g id="app_name">%2$s</xliff:g>.',
      context: "Account deletion confirmation dialog containing Android XLIFF parameter tags and quotation marks"
    }
  ];

  console.log("=== Testing 3 New Additions (Element X + Thunderbird) on Index-Translate 9B ===\n");

  for (const item of items) {
    console.log(`[${item.id}] "${item.text}"`);
    
    // zh-TW
    const zh = await queryOllama(buildPrompt(item.text, "Traditional Chinese (Taiwan)", "zh-TW", "Write strictly in standard Traditional Chinese for Taiwan (繁體中文/正體字). Do not output any Simplified Chinese characters.", item.context));
    console.log(`  -> zh-TW: "${stripThink(zh.response).trim()}"`);

    // de
    const de = await queryOllama(buildPrompt(item.text, "German", "de", "Write natural modern German mobile UI microcopy.", item.context));
    console.log(`  -> de:    "${stripThink(de.response).trim()}"`);
    console.log("");
  }
}

testNewStrings().catch(console.error);
