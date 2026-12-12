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

async function testThunderbirdSamples() {
  const samples = [
    {
      id: "account_delete_dlg_instructions_fmt",
      text: 'The account "<xliff:g id="account">%1$s</xliff:g>" will be removed from <xliff:g id="app_name">%2$s</xliff:g>.',
      context: "Account removal confirmation dialog with XLIFF parameter tags and quotes"
    },
    {
      id: "notification_additional_messages",
      text: '+ <xliff:g id="additional_messages">%1$d</xliff:g> more on <xliff:g id="account">%2$s</xliff:g>',
      context: "Notification summary line showing count of additional messages on another email account"
    },
    {
      id: "general_no_subject",
      text: "(No subject)",
      context: "Message subject placeholder when an incoming or draft email has an empty subject line"
    },
    {
      id: "debug_export_logs_success",
      text: "Export successful. Logs might contain sensitive information. Be careful who you send them to.",
      context: "Diagnostic log export completion toast warning about security risks"
    },
    {
      id: "global_settings_privacy_incognito_keyboard_detail",
      text: "Ask the keyboard not to learn from what you type when composing messages",
      context: "Privacy settings description explaining incognito IME keyboard flag"
    }
  ];

  console.log("=== Testing 5 Thunderbird Samples on Index-Translate 9B (zh-TW & de) ===\n");

  for (const s of samples) {
    console.log(`[${s.id}] Input: "${s.text}"`);
    
    // zh-TW
    const zhPrompt = buildPrompt(s.text, "Traditional Chinese (Taiwan)", "zh-TW", "Write strictly in standard Traditional Chinese for Taiwan (繁體中文/正體字). Do not output any Simplified Chinese characters.", s.context);
    const zhRes = await queryOllama(zhPrompt, 'index-translate:9b');
    console.log(`  -> zh-TW: "${stripThink(zhRes.response).trim()}"`);

    // de
    const dePrompt = buildPrompt(s.text, "German", "de", "Write natural modern German mobile UI microcopy.", s.context);
    const deRes = await queryOllama(dePrompt, 'index-translate:9b');
    console.log(`  -> de:    "${stripThink(deRes.response).trim()}"`);
    console.log("");
  }
}

testThunderbirdSamples().catch(console.error);
