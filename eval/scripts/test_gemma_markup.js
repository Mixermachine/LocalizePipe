const http = require('http');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
}

function queryOllama(prompt, model = 'translategemma:12b') {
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

function buildPrompt(text, targetName, targetTag, instruction, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f, %.2f, %d%%) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML/XLIFF markup tags (<b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) exactly around corresponding words.\n`;
  sys += `In ICU message patterns, preserve structural syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output.\nAdditional context: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  return `${sys.trim()}\n\nText: ${text}`;
}

async function testGemmaMarkup() {
  const text = "By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.";
  const context = "Legal disclaimer footer with HTML bold tags preserved strictly";

  console.log("=== Testing TranslateGemma 12B HTML Markup across European Languages ===");

  for (const [tag, name] of [["de", "German"], ["es", "Spanish"], ["fr", "French"], ["it", "Italian"]]) {
    const p = buildPrompt(text, name, tag, "Maintain professional mobile UI microcopy. Keep <b> and </b> tags strictly preserved around corresponding words.", context);
    const r = await queryOllama(p, 'translategemma:12b');
    console.log(`[${tag}]`, stripThink(r.response).trim());
  }
}

testGemmaMarkup().catch(console.error);
