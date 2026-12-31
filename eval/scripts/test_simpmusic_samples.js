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
  sys += `Preserve all XML/HTML markup tags (<b>, </b>) exactly.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output.\nAdditional context: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

async function testSimpMusicSamples() {
  const samples = [
    {
      id: "hint_empty_favorite",
      text: "Tap the heart on any song to keep it here.",
      context: "Empty library view placeholder onboarding tooltip guiding user to favorite songs"
    },
    {
      id: "fmt_update_release_notes",
      text: "Version %1$s available\nRelease: %2$s\n",
      context: "App update available popup containing newlines and positional version strings"
    },
    {
      id: "state_disabled_parenthetical",
      text: "Add to queue (disabled while a radio or mix is playing)",
      context: "Context menu item disabled state explanation in parentheses during active radio playback"
    },
    {
      id: "desc_setting_technical_stream",
      text: "Automatically search for 320kbps audio stream when available on the internet. Falls back to default quality if not found.",
      context: "Audio stream bitrate setting description with technical terms and conditional fallback logic"
    },
    {
      id: "dialog_lifecycle_warning",
      text: "Changing language will close your app. Are you sure?",
      context: "Modal confirmation dialog prompt before restarting the application process for language switch"
    }
  ];

  console.log("=== Testing 5 SimpMusic Real-World Samples on Index-Translate 9B (zh-TW & de) ===\n");

  for (const s of samples) {
    console.log(`[${s.id}] Input: "${s.text.replace(/\n/g, '\\n')}"`);
    
    // zh-TW
    const zhPrompt = buildPrompt(s.text, "Traditional Chinese (Taiwan)", "zh-TW", "Write strictly in standard Traditional Chinese for Taiwan (繁體中文/正體字). Do not output any Simplified Chinese characters.", s.context);
    const zhRes = await queryOllama(zhPrompt, 'index-translate:9b');
    console.log(`  -> zh-TW: "${stripThink(zhRes.response).trim().replace(/\n/g, '\\n')}"`);

    // de
    const dePrompt = buildPrompt(s.text, "German", "de", "Write natural modern German mobile UI microcopy.", s.context);
    const deRes = await queryOllama(dePrompt, 'index-translate:9b');
    console.log(`  -> de:    "${stripThink(deRes.response).trim().replace(/\n/g, '\\n')}"`);
    console.log("");
  }
}

testSimpMusicSamples().catch(console.error);
