const http = require('http');
const fs = require('path');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
}

function normalizeTranslation(sourceText, translatedText) {
  if (!translatedText) return '';
  let cleaned = stripThink(translatedText);
  cleaned = cleaned.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (!sourceText.endsWith('.') && cleaned.endsWith('.')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  return cleaned;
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

function buildPrompt(model, text, targetName, targetTag, instruction, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary or preamble.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML markup tags (<b>, </b>) exactly.\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output.\nAdditional context: ${context}\n`;

  return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

async function run() {
  const pureInstruction = "Translate strictly into standard Traditional Chinese for Taiwan (繁體中文). All characters must be authentic Taiwan Traditional Chinese glyphs (正體字). Follow contemporary Taiwanese mobile application conventions for all interface actions, labels, and dialogs. Maintain concise and natural microcopy.";

  const testStrings = [
    { id: "status_active", text: "Active now", context: "Chat avatar online status indicator" },
    { id: "btn_save", text: "Save changes", context: "Primary action button on user profile editing screen" },
    { id: "btn_discard", text: "Discard draft", context: "Button inside a message compose discard alert" },
    { id: "lbl_optional", text: "Optional", context: "Input label badge indicating a field does not require completion" },
    { id: "dialog_permission_location", text: "Allow app to access your location while using the app?", context: "System runtime permission modal body for GPS access" }
  ];

  console.log("=== Testing Pure Systemic Steering on Index-Translate 9B (zh-TW) ===");
  console.log("Instruction: " + pureInstruction + "\n");

  for (const item of testStrings) {
    const prompt = buildPrompt('index-translate:9b', item.text, 'Traditional Chinese (Taiwan)', 'zh-TW', pureInstruction, item.context);
    const res = await queryOllama(prompt, 'index-translate:9b');
    const cleaned = normalizeTranslation(item.text, res.response);
    console.log(`[${item.id}] "${item.text}" -> "${cleaned}"`);
  }
}

run().catch(console.error);
