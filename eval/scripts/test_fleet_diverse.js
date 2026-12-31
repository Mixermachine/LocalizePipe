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

function buildPrompt(model, text, targetName, targetTag, instruction, context) {
  const isIndex = model.toLowerCase().includes('index-translate');

  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f, %.2f, %d%%) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML/XLIFF markup tags (<b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) exactly around corresponding words.\n`;
  sys += `In ICU message patterns, preserve structural syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output.\nAdditional context: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  if (isIndex) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  return `${sys.trim()}\n\nText: ${text}`;
}

async function testFleetDiverse() {
  const cases = [
    {
      model: "translategemma:12b",
      tag: "cnr-Latn",
      name: "Montenegrin (Latin)",
      text: "Save changes",
      inst: "Translate into standard Montenegrin using the 30-letter Latin alphabet. Use natural Montenegrin Ijekavian forms. Maintain concise, idiomatic mobile microcopy.",
      context: "Primary action button on user profile editing screen"
    },
    {
      model: "index-translate:9b",
      tag: "ja",
      name: "Japanese",
      text: 'The account "<xliff:g id="account">%1$s</xliff:g>" will be removed from <xliff:g id="app_name">%2$s</xliff:g>.',
      inst: "Translate into natural contemporary Japanese mobile UI microcopy. Keep all XML tags intact.",
      context: "Account deletion confirmation modal"
    },
    {
      model: "index-translate:35b",
      tag: "tr",
      name: "Turkish",
      text: "Need help? <a href=\"%s\">Contact support</a>",
      inst: "Translate into natural Turkish mobile microcopy. Preserve HTML anchor tags exactly around translated text.",
      context: "Help card link"
    }
  ];

  console.log("=== Testing Fleet on Diverse High-Fidelity Cases ===");
  for (const c of cases) {
    const p = buildPrompt(c.model, c.text, c.name, c.tag, c.inst, c.context);
    const r = await queryOllama(p, c.model);
    console.log(`[${c.model}] [${c.tag}] "${c.text}" -> "${stripThink(r.response).trim()}"`);
  }
}

testFleetDiverse().catch(console.error);
