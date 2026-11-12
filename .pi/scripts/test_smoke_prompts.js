const http = require('http');
const fs = require('fs');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function normalizeTranslation(text) {
  return (text || '').replace(/^[\s"'\u201C\u201D]+|[\s"'\u201C\u201D]+$/g, '').trim();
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
  const isIndex = model.toLowerCase().includes('index-translate');

  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero explanation or commentary.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML markup tags (<b>, </b>) exactly around corresponding words.\n`;
  sys += `In ICU plural patterns, preserve syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo or mention it in the output.\nAdditional context: ${context}\n`;

  if (isIndex) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  return `${sys.trim()}\n\nText: ${text}`;
}

async function run() {
  const instructions = JSON.parse(fs.readFileSync('.pi/eval_dataset/custom_steering_instructions.json', 'utf8'));

  // Test 1: zh-TW on Index-Translate 9B for status_active (previously had simplified '线')
  console.log('Testing zh-TW on Index-Translate 9B...');
  const promptZh = buildPrompt(
    'index-translate:9b',
    'Active now',
    'Traditional Chinese (Taiwan)',
    'zh-TW',
    instructions['zh-TW'].instruction,
    'Status badge indicating the user is currently online and active.'
  );
  const resZh = await queryOllama(promptZh, 'index-translate:9b');
  console.log('zh-TW Output:', normalizeTranslation(stripThink(resZh.response)));

  // Test 2: ar on TranslateGemma 12B for err_required (previously appended unwanted '%s')
  console.log('\nTesting ar on TranslateGemma 12B...');
  const promptAr = buildPrompt(
    'translategemma:12b',
    'This field is required.',
    'Arabic',
    'ar',
    instructions['ar'].instruction,
    'Form validation error when an input field is left empty.'
  );
  const resAr = await queryOllama(promptAr, 'translategemma:12b');
  console.log('ar Output:', normalizeTranslation(stripThink(resAr.response)));
}

run().catch(console.error);
