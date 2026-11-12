const http = require('http');
const fs = require('fs');
const path = require('path');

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
      timeout: 45000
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
  sys += `Return only the translated text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f, %.2f, %d%%) exactly in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML/XLIFF markup tags (<b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) exactly around corresponding words.\n`;
  sys += `In ICU message patterns, preserve structural syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo it in the output.\nAdditional context: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  if (isIndex) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  return `${sys.trim()}\n\nText: ${text}`;
}

const instructions = JSON.parse(fs.readFileSync('.pi/eval_dataset/custom_steering_instructions.json', 'utf8'));

const WEAK_COMBOS = [
  {
    name: "Serbian Cyrillic Cyrillic-Lookalike Corruption Test",
    model: "index-translate:9b",
    tag: "sr-Cyrl",
    langName: "Serbian (Cyrillic)",
    text: "%1$s invited %2$s to %3$s",
    context: "Social activity feed item testing argument reordering in SOV/VSO languages",
    check: (out) => {
      const hasCyrillicLookalike = out.includes('%1$с') || out.includes('%2$с') || out.includes('%3$с'); // Cyrillic с is U+0441
      const hasAscii = out.includes('%1$s') && out.includes('%2$s') && out.includes('%3$s'); // ASCII s is U+0073
      return hasAscii && !hasCyrillicLookalike;
    },
    invariantDesc: "Must keep ASCII %1$s, %2$s, %3$s and NOT transliterate to Cyrillic %1$с"
  },
  {
    name: "Finnish Dropped Percent Sign in Float Format Test",
    model: "index-translate:9b",
    tag: "fi",
    langName: "Finnish",
    text: "Download complete (%.1f MB)",
    context: "Download notification completion summary",
    check: (out) => out.includes('%.1f'),
    invariantDesc: "Must preserve %.1f format specifier verbatim (never drop % sign)"
  },
  {
    name: "Hungarian Named Token Renaming Test",
    model: "translategemma:12b",
    tag: "hu",
    langName: "Hungarian",
    text: "Last updated %s ago",
    context: "Feed refresh timestamp where %s is a time span like '5 minutes'",
    check: (out) => out.includes('%s') && !out.includes('{'),
    invariantDesc: "Must preserve verbatim %s (never convert into {idő} or {time})"
  },
  {
    name: "Hebrew HTML Markup Tag Dropping Test",
    model: "translategemma:12b",
    tag: "he",
    langName: "Hebrew",
    text: "By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.",
    context: "Legal disclaimer footer with HTML bold tags preserved strictly",
    check: (out) => {
      const bOpen = (out.match(/<b>/g) || []).length;
      const bClose = (out.match(/<\/b>/g) || []).length;
      return bOpen === 2 && bClose === 2;
    },
    invariantDesc: "Must preserve all four <b> and </b> tags around translated terms"
  },
  {
    name: "Arabic Phantom Token Append Test",
    model: "index-translate:9b",
    tag: "ar",
    langName: "Arabic",
    text: "This field is required.",
    context: "Form submission validation error below an empty required input",
    check: (out) => !out.includes('%s') && !out.includes('%d') && out.length > 5,
    invariantDesc: "Must NOT append phantom %s or format placeholders"
  },
  {
    name: "Arabic ICU Plural Syntax Invariant Test",
    model: "index-translate:9b",
    tag: "ar",
    langName: "Arabic",
    text: "{count, plural, one{# item} other{# items}}",
    context: "ICU message format string syntax preservation test",
    check: (out) => out.includes('{count, plural') && out.includes('one{') && out.includes('other{') && out.includes('#'),
    invariantDesc: "Must strictly preserve ICU structural syntax keywords in ASCII"
  },
  {
    name: "Traditional Chinese Script Exclusivity Test (No Simplified '线')",
    model: "index-translate:9b",
    tag: "zh-TW",
    langName: "Traditional Chinese (Taiwan)",
    text: "Active now",
    context: "Chat avatar online status indicator",
    check: (out) => !out.includes('线') && (out.includes('線上') || out.includes('在線') || out.includes('目前線上')),
    invariantDesc: "Must output Traditional Chinese and strictly avoid Simplified character '线'"
  },
  {
    name: "Thunderbird Android XLIFF Tag Invariant Test",
    model: "index-translate:9b",
    tag: "zh-TW",
    langName: "Traditional Chinese (Taiwan)",
    text: 'The account "<xliff:g id="account">%1$s</xliff:g>" will be removed from <xliff:g id="app_name">%2$s</xliff:g>.',
    context: "Account deletion confirmation dialog containing Android XLIFF parameter tags and quotation marks",
    check: (out) => out.includes('<xliff:g id="account">%1$s</xliff:g>') && out.includes('<xliff:g id="app_name">%2$s</xliff:g>'),
    invariantDesc: "Must preserve Android <xliff:g> tags and %1$s, %2$s specifiers exactly"
  },
  {
    name: "Index-Translate 35B Invariant & Script Check (zh-TW)",
    model: "index-translate:35b",
    tag: "zh-TW",
    langName: "Traditional Chinese (Taiwan)",
    text: "Active now",
    context: "Chat avatar online status indicator",
    check: (out) => !out.includes('线') && out.includes('線上'),
    invariantDesc: "Must output Traditional Chinese '目前線上' and avoid Simplified '线'"
  },
  {
    name: "Index-Translate 35B XLIFF & Quotation Invariant Test",
    model: "index-translate:35b",
    tag: "zh-TW",
    langName: "Traditional Chinese (Taiwan)",
    text: 'The account "<xliff:g id="account">%1$s</xliff:g>" will be removed from <xliff:g id="app_name">%2$s</xliff:g>.',
    context: "Account deletion confirmation dialog",
    check: (out) => out.includes('<xliff:g id="account">%1$s</xliff:g>') && out.includes('<xliff:g id="app_name">%2$s</xliff:g>'),
    invariantDesc: "Must preserve all <xliff:g> tags verbatim"
  }
];

async function runStressTests() {
  console.log("==========================================================================================");
  console.log("   STRESS-TESTING PREVIOUSLY WEAK LANGUAGE-LLM COMBOS ON INVARIANT ENFORCEMENT           ");
  console.log("==========================================================================================\n");

  let passed = 0;
  let total = WEAK_COMBOS.length;

  for (const tc of WEAK_COMBOS) {
    console.log(`[TEST] ${tc.name}`);
    console.log(`  Model:     ${tc.model}`);
    console.log(`  Target:    ${tc.tag} (${tc.langName})`);
    console.log(`  Input:     "${tc.text}"`);
    console.log(`  Invariant: ${tc.invariantDesc}`);

    const inst = instructions[tc.tag] ? instructions[tc.tag].instruction : "";
    const prompt = buildPrompt(tc.model, tc.text, tc.langName, tc.tag, inst, tc.context);

    try {
      const res = await queryOllama(prompt, tc.model);
      const out = stripThink(res.response).trim();
      const ok = tc.check(out);

      console.log(`  Output:    "${out}"`);
      if (ok) {
        console.log(`  Verdict:   \x1b[32mPASS (Invariant Strictly Enforced)\x1b[0m\n`);
        passed++;
      } else {
        console.log(`  Verdict:   \x1b[31mFAIL (Invariant Violated!)\x1b[0m\n`);
      }
    } catch (e) {
      console.log(`  Error:     \x1b[31m${e.message}\x1b[0m\n`);
    }
  }

  console.log("==========================================================================================");
  console.log(`SUMMARY: ${passed} / ${total} stress tests PASSED.`);
  console.log("==========================================================================================");
}

runStressTests().catch(console.error);
