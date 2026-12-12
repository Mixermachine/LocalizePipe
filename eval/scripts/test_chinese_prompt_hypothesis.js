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

// 1. English Standard ChatML Prompt
function buildEnglishPrompt(text, targetName, targetTag, instruction, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary or preamble.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML markup tags (<b>, </b>) exactly.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

// 2. Official Bilibili instTrans Chinese Prompt Template
function buildOfficialChinesePrompt(text, targetChineseName, targetTag, instructionZh, context) {
  let promptContent = `请将以下英文移动应用UI文本翻译成${targetChineseName}（${targetTag}），并且严格遵循所有约束要求。\n\n`;
  promptContent += `【源文】\n${text}\n\n`;
  promptContent += `【约束要求】\n`;
  promptContent += `1. 【硬性要求】严禁修改、转写或遗漏任何格式占位符（如 %s, %d, %1$s, %.1f, #）以及 HTML/XML 标签（如 <b>, </b>），必须完全原样保留原始 ASCII 形式。\n`;
  if (instructionZh) {
    promptContent += `2. 【硬性要求】${instructionZh}\n`;
  }
  if (context) {
    promptContent += `3. 【注意】上下文信息仅用于消除歧义，切勿输出到译文中：${context}\n`;
  }
  promptContent += `\n只输出译文，不要有任何额外说明。`;

  return `<|im_start|>user\n${promptContent.trim()}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
}

const TEST_CASES = [
  {
    targetTag: "zh-TW",
    targetEn: "Traditional Chinese (Taiwan)",
    targetZh: "中国台湾繁体中文",
    instructionEn: "Write strictly in standard Traditional Chinese (繁體中文/正體字). Do not output any Simplified Chinese characters.",
    instructionZh: "严格使用中国台湾标准繁体正体字（繁體中文），严禁出现任何简体中文字形。",
    text: "Active now",
    context: "Chat avatar online status indicator"
  },
  {
    targetTag: "ar",
    targetEn: "Arabic",
    targetZh: "现代标准阿拉伯语",
    instructionEn: "Write natural Modern Standard Arabic. Keep all ASCII format tokens intact. Never append placeholders.",
    instructionZh: "使用自然现代标准阿拉伯语，严格保留所有格式占位符及ICU语法关键词，不得追加未出现的占位符。",
    text: "This field is required.",
    context: "Form submission validation error below an empty required input"
  },
  {
    targetTag: "ar",
    targetEn: "Arabic",
    targetZh: "现代标准阿拉伯语",
    instructionEn: "Preserve structural ICU syntax keywords (count, plural, one, other, #) in Latin ASCII.",
    instructionZh: "保留ICU复数模板关键词（count, plural, one, other）和数字占位符 # 为原始拉丁ASCII，不得翻译语法标记。",
    text: "{count, plural, one{# item} other{# items}}",
    context: "ICU message format string syntax preservation test."
  },
  {
    targetTag: "he",
    targetEn: "Hebrew",
    targetZh: "希伯来语",
    instructionEn: "Write natural Hebrew. Strictly preserve all HTML tags (<b>, </b>) wrapped around corresponding words.",
    instructionZh: "使用自然希伯来语，严格保留所有 HTML <b> 和 </b> 标签，不得遗漏或闭合错误。",
    text: "By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.",
    context: "Legal disclaimer footer with HTML bold tags preserved strictly"
  },
  {
    targetTag: "hu",
    targetEn: "Hungarian",
    targetZh: "匈牙利语",
    instructionEn: "Write natural Hungarian. Never rename format specifiers into named tokens (keep %s verbatim).",
    instructionZh: "使用自然匈牙利语，保持占位符 %s 不变，不得将其替换为命名占位符。",
    text: "Last updated %s ago",
    context: "Feed refresh timestamp where %s is a time span"
  },
  {
    targetTag: "fi",
    targetEn: "Finnish",
    targetZh: "芬兰语",
    instructionEn: "Write natural Finnish. Keep %.1f exactly formatted.",
    instructionZh: "使用自然芬兰语，严格保持浮点占位符 %.1f 完整无损，不得遗漏 % 符号。",
    text: "Download complete (%.1f MB)",
    context: "Download notification completion summary"
  },
  {
    targetTag: "uz-Latn",
    targetEn: "Uzbek (Latin)",
    targetZh: "乌兹别克语（拉丁字母）",
    instructionEn: "Write strictly in the official Uzbek Latin alphabet. Never use Cyrillic.",
    instructionZh: "严格使用官方乌兹别克语拉丁字母，严禁出现任何西里尔字母。",
    text: "Save changes",
    context: "Primary action button on user profile editing screen"
  }
];

async function runBenchmark() {
  console.log("==========================================================================================");
  console.log("   HYPOTHESIS TEST: English ChatML Prompt vs. Official Bilibili instTrans Chinese Prompt   ");
  console.log("==========================================================================================\n");

  for (const tc of TEST_CASES) {
    console.log(`Target: [${tc.targetTag}] "${tc.text}"`);

    // 1. Run English Prompt
    const enPrompt = buildEnglishPrompt(tc.text, tc.targetEn, tc.targetTag, tc.instructionEn, tc.context);
    const enRes = await queryOllama(enPrompt, 'index-translate:9b');
    const enOut = stripThink(enRes.response).trim();

    // 2. Run Official Chinese Prompt
    const zhPrompt = buildOfficialChinesePrompt(tc.text, tc.targetZh, tc.targetTag, tc.instructionZh, tc.context);
    const zhRes = await queryOllama(zhPrompt, 'index-translate:9b');
    const zhOut = stripThink(zhRes.response).trim();

    console.log(`  [English Prompt]:   "${enOut}"`);
    console.log(`  [Official Chinese]: "${zhOut}"`);
    console.log("------------------------------------------------------------------------------------------");
  }
}

runBenchmark().catch(console.error);
