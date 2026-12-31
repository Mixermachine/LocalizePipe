const http = require('http');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
}

function queryOllama(prompt) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: 'index-translate:9b',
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

function buildEnglishPrompt(text, targetName, targetTag, instruction, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary or preamble.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML markup tags (<b>, </b>) exactly.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

function buildChinesePrompt(text, targetChineseName, targetTag, instructionZh, context) {
  let promptContent = `请将以下英文移动应用UI文本翻译成${targetChineseName}（${targetTag}），并且严格遵循所有约束要求。\n\n`;
  promptContent += `【源文】\n${text}\n\n`;
  promptContent += `【约束要求】\n`;
  promptContent += `1. 【硬性要求】严禁修改、转写或遗漏任何格式占位符（如 %s, %d, %1$s, %.1f）以及 HTML/XML 标签（如 <b>, </b>），必须完全原样保留原始 ASCII 形式。\n`;
  if (instructionZh) promptContent += `2. 【硬性要求】${instructionZh}\n`;
  if (context) promptContent += `3. 【注意】上下文信息仅用于消除歧义，切勿输出到译文中：${context}\n`;
  promptContent += `\n只输出译文，不要有任何额外说明。`;

  return `<|im_start|>user\n${promptContent.trim()}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

const HARD_CASES = [
  {
    tag: "et",
    enName: "Estonian",
    zhName: "爱沙尼亚语",
    text: "Offline",
    context: "Network status indicator chip in header bar. Do not say online.",
    instEn: "Use standard Estonian mobile microcopy.",
    instZh: "使用标准爱沙尼亚语移动UI微文案。"
  },
  {
    tag: "sr-Cyrl",
    enName: "Serbian (Cyrillic)",
    zhName: "塞尔维亚语（西里尔字母）",
    text: "%1$s invited %2$s to %3$s",
    context: "Social activity feed item testing argument reordering.",
    instEn: "Write in Serbian Cyrillic (азбука). Keep format specifiers %1$s, %2$s, %3$s in ASCII.",
    instZh: "使用塞尔维亚语西里尔字母（азбука），严格保留 %1$s, %2$s, %3$s 为原始拉丁ASCII格式。"
  },
  {
    tag: "zh-TW",
    enName: "Traditional Chinese (Taiwan)",
    zhName: "中国台湾繁体中文",
    text: "Step %1$d of %2$d: Enter your phone number",
    context: "Onboarding multi-step wizard step indicator",
    instEn: "Write strictly in Traditional Chinese (繁體中文). Never use Simplified Chinese characters.",
    instZh: "严格使用中国台湾标准繁体字（繁體中文），严禁出现任何简体字。"
  },
  {
    tag: "zh-TW",
    enName: "Traditional Chinese (Taiwan)",
    zhName: "中国台湾繁体中文",
    text: "Syncing… %d%% complete",
    context: "Sync progress indicator with an escaped literal percentage sign %% following %d",
    instEn: "Write strictly in Traditional Chinese (繁體中文). Preserve %d%% exactly.",
    instZh: "严格使用繁体中文，严格保留 %d%% 占位符。"
  }
];

async function runHard() {
  console.log("=== HARD CASES BENCHMARK: Latency & Formatting Fidelity ===\n");

  for (const c of HARD_CASES) {
    console.log(`[${c.tag}] Text: "${c.text}"`);

    const t0 = Date.now();
    const enRes = await queryOllama(buildEnglishPrompt(c.text, c.enName, c.tag, c.instEn, c.context));
    const enMs = Date.now() - t0;
    const enOut = stripThink(enRes.response).trim();

    const t1 = Date.now();
    const zhRes = await queryOllama(buildChinesePrompt(c.text, c.zhName, c.tag, c.instZh, c.context));
    const zhMs = Date.now() - t1;
    const zhOut = stripThink(zhRes.response).trim();

    console.log(`  English Prompt:   "${enOut}" (${enMs}ms, ${enRes.eval_count} tok)`);
    console.log(`  Chinese instTrans:"${zhOut}" (${zhMs}ms, ${zhRes.eval_count} tok)`);
    console.log("------------------------------------------------------------------------------------------");
  }
}

runHard().catch(console.error);
