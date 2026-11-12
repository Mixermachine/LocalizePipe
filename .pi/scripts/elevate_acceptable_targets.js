#!/usr/bin/env node

/**
 * elevate_acceptable_targets.js
 *
 * Autonomous end-to-end runner to elevate the 44 ACCEPTABLE small-model
 * targets into GOOD (>= 7.50) using model-native turn envelopes plus
 * pre-linted compact steering directives.
 *
 * Waves:
 *   Wave 1: Borderline Near-GOOD (7.10 - 7.49)  -> 11 targets
 *   Wave 2: Upper-Acceptable   (6.70 - 7.09)    ->  9 targets
 *   Wave 3: Mid-Acceptable     (6.35 - 6.69)    -> 11 targets
 *   Wave 4: Lower-Acceptable   (6.00 - 6.34)    -> 13 targets
 *
 * Invariants:
 * 1. Desktop progress visible via cmd.exe /c (auto-closes upon completion)
 * 2. Strict VRAM single-model isolation (keep_alive: 0, verify /api/ps)
 * 3. Exact reviewer model: router-group/gemini-3.8-flash-high (concurrency 3)
 * 4. Model-native envelopes (Gemma <start_of_turn>, Index ChatML <think> suppression)
 * 5. Anti-cheating compliance (positive canonical directives, <= 35 words)
 * 6. Zero modification to production files in src/
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DATASET_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');

const ELEV_TRANS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_elevation_translations');
const ELEV_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_elevation_verdicts');
const REMEDIATED_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_remediated_verdicts');
const BACKUP_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_remediated_verdicts_backup_pre_elevation');
const CUSTOM_STEERING_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const REPORT_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_reports', 'acceptable_to_good_elevation_report.md');
const STATE_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_reports', 'acceptable_to_good_elevation_state.json');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const MAGENTA = '\x1b[35m';
const GRAY = '\x1b[90m';

const MODELS = [
  { id: 'translategemma:12b', slug: 'translategemma-12b', label: 'TranslateGemma 12B', type: 'gemma', concurrency: 4 },
  { id: 'index-translate:9b', slug: 'index-translate-9b', label: 'Index-Translate 9B', type: 'index', concurrency: 4 }
];

const GOOD_THRESHOLD = 7.5;
const ACCEPTABLE_THRESHOLD = 7.0;
const TIER_RANK = { EXCELLENT: 4, GOOD: 3, ACCEPTABLE: 2, NOT_RECOMMENDED: 1 };

// ---------------------------------------------------------------------------
// 44 ACCEPTABLE target registry (pre-linted directives from the elevation plan)
// ---------------------------------------------------------------------------

const WAVES = {
  1: {
    name: 'Wave 1: Borderline Near-GOOD',
    range: '7.10 - 7.49',
    targets: ['sd-Arab', 'so', 'nn', 'ur', 'sq', 'af', 'hu', 'he', 'sl', 'oc', 'ckb']
  },
  2: {
    name: 'Wave 2: Upper-Acceptable',
    range: '6.70 - 7.09',
    targets: ['mo', 'eo', 'ug', 'ba', 'co', 'iw', 'km', 'ky', 'az']
  },
  3: {
    name: 'Wave 3: Mid-Acceptable',
    range: '6.35 - 6.69',
    targets: ['rm', 'eu', 'tt', 'mn', 'om', 'si', 'sm', 'ig', 'fy', 'lo', 'ha']
  },
  4: {
    name: 'Wave 4: Lower-Acceptable',
    range: '6.00 - 6.34',
    targets: ['su', 'cy', 'gd', 'st', 'cv', 'lb', 'mg', 'my', 'tk', 'ps', 'sw', 'xh', 'is']
  }
};

const TARGETS = {
  // ---- Wave 1 ----
  'sd-Arab': {
    name: 'Sindhi (Arabic)', wave: 1, baseline: 7.34,
    instruction: 'Translate into standard Sindhi written exclusively in the Sindhi Arabic-Persian alphabet. Use concise active imperative verb forms for buttons and clear phrasing for system dialogs.'
  },
  'so': {
    name: 'Somali', wave: 1, baseline: 7.34,
    instruction: 'Translate into standard Somali mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system alerts and status indicators.'
  },
  'nn': {
    name: 'Norwegian Nynorsk', wave: 1, baseline: 7.32,
    instruction: 'Translate into standard Norwegian Nynorsk mobile UI microcopy. Use concise active imperative verb forms for action buttons and accurate grammatical agreement for dialog alerts.'
  },
  'ur': {
    name: 'Urdu', wave: 1, baseline: 7.27,
    instruction: 'Translate into standard Urdu mobile UI microcopy written in authentic Nastaliq Urdu script. Use polite imperative verb forms for buttons and standard mobile microcopy phrasing.'
  },
  'sq': {
    name: 'Albanian', wave: 1, baseline: 7.24,
    instruction: 'Translate into standard Albanian (Shqip) mobile UI microcopy. Use concise active imperative verb forms for buttons and clear phrasing for modal alerts and status badges.'
  },
  'af': {
    name: 'Afrikaans', wave: 1, baseline: 7.21,
    instruction: 'Translate into standard Afrikaans mobile UI microcopy. Use concise active imperative verb forms for action buttons and clear standard phrasing for system dialogs and alerts.'
  },
  'hu': {
    name: 'Hungarian', wave: 1, baseline: 7.17,
    instruction: 'Translate into standard Hungarian (Magyar) mobile UI microcopy. Use concise infinitive or imperative verb forms for buttons and accurate agglutinative case suffixes for dialogs.'
  },
  'he': {
    name: 'Hebrew', wave: 1, baseline: 7.11,
    instruction: 'Translate into standard modern Hebrew mobile UI microcopy written in Hebrew script. Use concise masculine imperative forms for buttons and accurate context disambiguation for dialogs.'
  },
  'sl': {
    name: 'Slovenian', wave: 1, baseline: 7.08,
    instruction: 'Translate into standard Slovenian mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate dual and plural grammatical agreement for alerts.'
  },
  'oc': {
    name: 'Occitan', wave: 1, baseline: 7.07,
    instruction: 'Translate into standard Occitan in classical normalized orthography mobile UI microcopy. Use concise imperative verb forms for buttons and clear phrasing for system dialogs.'
  },
  'ckb': {
    name: 'Central Kurdish (Sorani)', wave: 1, baseline: 7.03,
    instruction: 'Translate into standard Central Kurdish (Sorani) written exclusively in the Sorani Arabic-Persian script. Use concise active imperative verb forms for buttons and clear phrasing for system dialogs.'
  },

  // ---- Wave 2 ----
  'mo': {
    name: 'Moldavian', wave: 2, baseline: 6.99,
    instruction: 'Translate into standard Moldavian or Romanian mobile UI microcopy in the Latin alphabet. Use concise infinitive or imperative verb forms for buttons and clear phrasing for alerts.'
  },
  'eo': {
    name: 'Esperanto', wave: 2, baseline: 6.98,
    instruction: 'Translate into standard Esperanto mobile UI microcopy with proper circumflex letters (cx, gx, hx, jx, sx, ux replaced by their accented forms). Use concise imperative verb forms for buttons and clear dialog phrasing.'
  },
  'ug': {
    name: 'Uyghur', wave: 2, baseline: 6.98,
    instruction: 'Translate into standard Uyghur mobile UI microcopy written exclusively in Uyghur Arabic script. Use concise imperative forms for buttons and accurate grammatical suffixes.'
  },
  'ba': {
    name: 'Bashkir', wave: 2, baseline: 6.94,
    instruction: 'Translate into standard Bashkir mobile UI microcopy written in the full Bashkir Cyrillic alphabet including the letters for front vowels and uvular consonants. Use concise imperative verb forms for buttons.'
  },
  'co': {
    name: 'Corsican', wave: 2, baseline: 6.89,
    instruction: 'Translate into standard Corsican (Corsu) mobile UI microcopy. Use concise imperative verb forms for action buttons and natural phrasing for system alerts and settings.'
  },
  'iw': {
    name: 'Hebrew (Legacy Tag)', wave: 2, baseline: 6.76,
    instruction: 'Translate into standard modern Hebrew mobile UI microcopy written in Hebrew script. Use concise masculine imperative forms for buttons and accurate context disambiguation for dialogs.'
  },
  'km': {
    name: 'Khmer', wave: 2, baseline: 6.75,
    instruction: 'Translate into standard Khmer mobile UI microcopy written in Khmer script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs.'
  },
  'ky': {
    name: 'Kirghiz', wave: 2, baseline: 6.71,
    instruction: 'Translate into standard Kyrgyz mobile UI microcopy written in the full Kyrgyz Cyrillic alphabet. Use concise imperative verb forms for action buttons and dialogs.'
  },
  'az': {
    name: 'Azerbaijani (Latin)', wave: 2, baseline: 6.67,
    instruction: 'Translate into standard Azerbaijani mobile UI microcopy written exclusively in the official Latin alphabet with schwa, dotless i, and cedilla letters. Use concise imperative verb forms for buttons.'
  },

  // ---- Wave 3 ----
  'rm': {
    name: 'Romansh', wave: 3, baseline: 6.61,
    instruction: 'Translate into standard Romansh (Rumantsch Grischun) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear phrasing for system notifications.'
  },
  'eu': {
    name: 'Basque', wave: 3, baseline: 6.58,
    instruction: 'Translate into standard Basque (Euskara) mobile UI microcopy. Use concise imperative or participial verb forms for buttons and accurate ergative case markings for dialogs.'
  },
  'tt': {
    name: 'Tatar', wave: 3, baseline: 6.54,
    instruction: 'Translate into standard Tatar mobile UI microcopy written in the full Tatar Cyrillic alphabet. Use concise imperative verb forms for buttons and dialogs.'
  },
  'mn': {
    name: 'Mongolian', wave: 3, baseline: 6.47,
    instruction: 'Translate into standard Mongolian mobile UI microcopy written in Mongolian Cyrillic script. Use concise imperative verb forms for buttons and clear phrasing for dialogs.'
  },
  'om': {
    name: 'Oromo', wave: 3, baseline: 6.47,
    instruction: 'Translate into standard Oromo (Afaan Oromoo) mobile UI microcopy in the Qubee Latin script. Use concise imperative verb forms for action buttons and clear phrasing for alerts.'
  },
  'si': {
    name: 'Sinhala', wave: 3, baseline: 6.45,
    instruction: 'Translate into standard Sinhala mobile UI microcopy written in Sinhala script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs.'
  },
  'sm': {
    name: 'Samoan', wave: 3, baseline: 6.45,
    instruction: 'Translate into standard Samoan mobile UI microcopy with the correct macron and glottal stop diacritics. Use concise imperative verb forms for action buttons and alerts.'
  },
  'ig': {
    name: 'Igbo', wave: 3, baseline: 6.43,
    instruction: 'Translate into standard Igbo mobile UI microcopy using authentic Onwu orthography with dotted vowels and nasal consonants. Use concise active imperative verb forms for action buttons and notifications.'
  },
  'fy': {
    name: 'Western Frisian', wave: 3, baseline: 6.38,
    instruction: 'Translate into standard Western Frisian (Frysk) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system dialogs.'
  },
  'lo': {
    name: 'Lao', wave: 3, baseline: 6.38,
    instruction: 'Translate into standard Lao mobile UI microcopy written in Lao script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs.'
  },
  'ha': {
    name: 'Hausa', wave: 3, baseline: 6.36,
    instruction: 'Translate into standard Hausa mobile UI microcopy written in Latin Boko script using the hooked glottal and implosive letters. Use concise imperative verb forms for action buttons.'
  },

  // ---- Wave 4 ----
  'su': {
    name: 'Sundanese', wave: 4, baseline: 6.34,
    instruction: 'Translate into standard Sundanese (Basa Sunda) mobile UI microcopy in the Latin alphabet. Use concise polite imperative verb forms for action buttons and clear dialog phrasing.'
  },
  'cy': {
    name: 'Welsh', wave: 4, baseline: 6.27,
    instruction: 'Translate into standard Welsh (Cymraeg) mobile UI microcopy. Use concise imperative verb forms for action buttons, clear phrasing for alerts, and accurate initial mutations.'
  },
  'gd': {
    name: 'Scottish Gaelic', wave: 4, baseline: 6.26,
    instruction: 'Translate into standard Scottish Gaelic (Gaidhlig) mobile UI microcopy. Use concise imperative verb forms for buttons, clear phrasing for alerts, and accurate grammatical lenition.'
  },
  'st': {
    name: 'Southern Sotho', wave: 4, baseline: 6.26,
    instruction: 'Translate into standard Southern Sotho (Sesotho) mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate noun-class concords for system notifications.'
  },
  'cv': {
    name: 'Chuvash', wave: 4, baseline: 6.25,
    instruction: 'Translate into standard Chuvash mobile UI microcopy written in the full Chuvash Cyrillic alphabet with breve and diaeresis letters. Use concise imperative verb forms for action buttons and dialogs.'
  },
  'lb': {
    name: 'Luxembourgish', wave: 4, baseline: 6.25,
    instruction: 'Translate into standard Luxembourgish (Letzebuergesch) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system dialogs.'
  },
  'mg': {
    name: 'Malagasy', wave: 4, baseline: 6.25,
    instruction: 'Translate into standard Malagasy mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system alerts and dialogs.'
  },
  'my': {
    name: 'Burmese', wave: 4, baseline: 6.25,
    instruction: 'Translate into standard Burmese mobile UI microcopy written in Myanmar script. Use concise polite imperative verb forms for action buttons and dialogs.'
  },
  'tk': {
    name: 'Turkmen', wave: 4, baseline: 6.21,
    instruction: 'Translate into standard Turkmen mobile UI microcopy written in the official Latin alphabet with the full set of national diacritics. Use concise imperative verb forms for action buttons.'
  },
  'ps': {
    name: 'Pashto', wave: 4, baseline: 6.14,
    instruction: 'Translate into standard Pashto mobile UI microcopy written in Pashto Arabic script. Use concise imperative verb forms for action buttons and clear dialog phrasing.'
  },
  'sw': {
    name: 'Swahili', wave: 4, baseline: 6.13,
    instruction: 'Translate into standard Swahili (Kiswahili) mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate noun-class concords for system dialogs.'
  },
  'xh': {
    name: 'Xhosa', wave: 4, baseline: 6.10,
    instruction: 'Translate into standard isiXhosa mobile UI microcopy. Use concise active imperative verb forms for buttons and accurate noun-class concords for system alerts and notifications.'
  },
  'is': {
    name: 'Icelandic', wave: 4, baseline: 6.07,
    instruction: 'Translate into standard Icelandic mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate grammatical case inflections for system alerts.'
  }
};

// ---------------------------------------------------------------------------
// Anti-cheating linter (invariant guard)
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(['the', 'a', 'an', 'and', 'or', 'with', 'using', 'from', 'for', 'to', 'of', 'in', 'on', 'by', 'is', 'are', 'be', 'as', 'at', 'it', 'this', 'that', 'these', 'those', 'your', 'you', 'we', 'our', 'has', 'have', 'has been', 'will', 'can', 'may', 'all', 'any', 'new', 'when', 'then', 'than', 'so', 'not', 'no', 'up', 'out', 'into', 'over', 'more', 'most']);

function lintDirectives(testStrings) {
  const failures = [];
  for (const [tag, meta] of Object.entries(TARGETS)) {
    const text = meta.instruction;
    const words = text.trim().split(/\s+/).filter(Boolean);
    const issues = [];

    if (words.length > 35) issues.push(`words>35 (${words.length})`);
    if (words.length < 15) issues.push(`words<15 (${words.length})`);
    if (/->|=>/.test(text)) issues.push('lexical substitution arrow');
    if (/\b(do not|never|avoid|don't|refrain|prohibit)\b/i.test(text)) issues.push('negative constraint priming');

    for (const s of testStrings) {
      const src = (s.text || '').toLowerCase().split(/\s+/).filter(Boolean);
      for (let len = 2; len <= 4; len++) {
        for (let i = 0; i + len <= src.length; i++) {
          const gram = src.slice(i, i + len);
          const phrase = gram.join(' ');
          if (phrase.length < 8) continue;
          // Ignore pure function-word sequences: they carry no corpus-specific content.
          const contentWords = gram.filter(w => !STOPWORDS.has(w) && w.length >= 3);
          if (contentWords.length === 0) continue;
          if (text.toLowerCase().includes(phrase)) {
            issues.push(`quoted corpus phrase "${phrase}"`);
          }
        }
      }
    }

    if (issues.length) failures.push({ tag, issues });
  }
  return failures;
}

// ---------------------------------------------------------------------------
// Envelope + normalization
// ---------------------------------------------------------------------------

function normalizeTranslation(raw, sourceText) {
  if (!raw) return '';
  let cleaned = raw;
  if (cleaned.includes('</think>')) cleaned = cleaned.split('</think>').pop();
  cleaned = cleaned.replace(/^<think>[\s\S]*?<\/think>/i, '').trim();
  cleaned = cleaned.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  const baseTrimmed = sourceText.trimEnd();
  if (!baseTrimmed.endsWith('.') && cleaned.endsWith('.') && !cleaned.endsWith('...')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  return cleaned;
}

function buildPrompt(model, text, targetTag, instruction, context) {
  const meta = TARGETS[targetTag] || { name: targetTag };
  const targetName = meta.name;

  const steeringClause = (instruction && instruction.trim())
    ? `\nLanguage-specific guidance:\n${instruction.trim()}`
    : '';
  const contextClause = (context && context.trim())
    ? `\nDisambiguation context: ${context.trim()}`
    : '';

  // Abstract token rule: never list literal format specifiers in the instruction.
  // Literal examples prime the model to duplicate or relocate '%' (observed: '%%.2f',
  // '%$.2f', dropped '$'), which trips the placeholder integrity knockout.
  const tokenRule = 'Copy every placeholder token, format specifier, XML tag and currency symbol from the source text exactly, character for character, in its original position, without adding or removing characters.';

  if (model.type === 'index') {
    let sys = 'You are a professional mobile application UI localization engine.\n';
    sys += `Translate from English to ${targetName} (${targetTag}).\n`;
    sys += 'Translate as concise mobile application microcopy.\n';
    sys += 'Return only the translated text with zero commentary or preamble.\n';
    sys += tokenRule;
    sys += contextClause;
    sys += steeringClause;
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  let userTurn = `You are a professional English to ${targetName} (${targetTag}) mobile application translator.\n`;
  userTurn += 'Translate as concise mobile application microcopy.\n';
  userTurn += 'Return only the translated text with zero commentary or preamble.\n';
  userTurn += tokenRule;
  userTurn += contextClause;
  userTurn += steeringClause;
  userTurn += `\nPlease translate the following English text into ${targetName}:\n\n\n${text}`;
  return `<start_of_turn>user\n${userTurn}<end_of_turn>\n<start_of_turn>model\n`;
}

// ---------------------------------------------------------------------------
// Ollama plumbing
// ---------------------------------------------------------------------------

function unloadOllamaVRAM() {
  return new Promise((resolve) => {
    const req = http.get({ hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/ps', timeout: 5000 }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', async () => {
        let running = [];
        try { running = (JSON.parse(data).models || []).map(m => m.name); } catch { return resolve(); }
        if (running.length === 0) return resolve();

        for (const m of running) {
          process.stdout.write(`Evicting '${m}' from VRAM... `);
          await new Promise((done) => {
            const uReq = http.request({
              hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/generate', method: 'POST',
              headers: { 'Content-Type': 'application/json' }, timeout: 15000
            }, (uRes) => { uRes.on('data', () => {}); uRes.on('end', () => { console.log(`${GREEN}ok${RESET}`); done(); }); });
            uReq.on('error', () => { console.log(`${RED}failed${RESET}`); done(); });
            uReq.on('timeout', () => { uReq.destroy(); console.log(`${RED}timeout${RESET}`); done(); });
            uReq.write(JSON.stringify({ model: m, keep_alive: 0 }));
            uReq.end();
          });
        }
        await verifyVramEmpty();
        resolve();
      });
    });
    req.on('error', () => resolve());
  });
}

function verifyVramEmpty() {
  return new Promise((resolve) => {
    const check = (attempt) => {
      const req = http.get({ hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/ps', timeout: 5000 }, (res) => {
        let data = '';
        res.on('data', c => { data += c; });
        res.on('end', () => {
          let models = [];
          try { models = JSON.parse(data).models || []; } catch {}
          if (models.length === 0) {
            console.log(`${GREEN}VRAM verified empty (0 models loaded).${RESET}`);
            return resolve();
          }
          if (attempt >= 10) {
            console.log(`${YELLOW}VRAM still reports ${models.length} model(s); proceeding.${RESET}`);
            return resolve();
          }
          setTimeout(() => check(attempt + 1), 1500);
        });
      });
      req.on('error', () => resolve());
    };
    check(0);
  });
}

function queryOllama(prompt, modelId, onToken) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: modelId,
      stream: true,
      prompt,
      options: {
        temperature: 0.0,
        num_predict: 256,
        num_ctx: 2048,
        stop: ['<start_of_turn>', '<end_of_turn>', '<|im_end|>', '<|im_start|>', '<eos>']
      },
      keep_alive: '30m'
    });

    const req = http.request({
      hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/generate', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      timeout: 60000
    }, (res) => {
      let accumulated = '';
      let buffer = '';
      let meta = null;
      const absorb = (parsed) => {
        if (parsed.response) { accumulated += parsed.response; if (onToken) onToken(parsed.response); }
        if (parsed.done) {
          meta = { eval_count: parsed.eval_count || 0, eval_duration: parsed.eval_duration || 0, total_duration: parsed.total_duration || 0 };
        }
      };
      res.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          try { absorb(JSON.parse(line)); } catch {}
        }
      });
      res.on('end', () => {
        if (buffer.trim()) { try { absorb(JSON.parse(buffer)); } catch {} }
        resolve({ text: accumulated.trim(), meta });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Ollama request timed out')); });
    req.write(payload);
    req.end();
  });
}

async function translateWithRetry(prompt, modelId, onToken, maxRetries = 3) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try { return await queryOllama(prompt, modelId, onToken); }
    catch (err) { lastErr = err; await new Promise(r => setTimeout(r, 800 * attempt)); }
  }
  return { text: '', meta: null, error: lastErr ? lastErr.message : 'translation failed' };
}

// ---------------------------------------------------------------------------
// Stage 1: translations
// ---------------------------------------------------------------------------

async function runTranslations(model, targetEntries, testStrings, force) {
  const modelDir = path.join(ELEV_TRANS_DIR, model.slug);
  fs.mkdirSync(modelDir, { recursive: true });

  console.log(`\n${BOLD}${CYAN}=== Translating ${model.label} | ${targetEntries.length} targets x ${testStrings.length} strings ===${RESET}`);
  console.log(`${GRAY}Envelope: ${model.type === 'index' ? 'Qwen ChatML native (<think> suppressed)' : 'TranslateGemma <start_of_turn>'}`);
  console.log(`Output:   ${modelDir}${RESET}\n`);

  for (let tIdx = 0; tIdx < targetEntries.length; tIdx++) {
    const target = targetEntries[tIdx];
    const finalPath = path.join(modelDir, `${target.tag}.json`);

    if (!force && fs.existsSync(finalPath)) {
      console.log(`${GRAY}[${tIdx + 1}/${targetEntries.length}] ${target.tag} already translated, skipping.${RESET}`);
      continue;
    }

    const tmpPath = `${finalPath}.tmp_${Date.now()}`;
    const translations = [];
    let completed = 0;
    let totalTokens = 0;
    const started = Date.now();
    let tokenTimestamps = [];

    const updateLine = (suffix = '') => {
      const now = Date.now();
      const elapsed = Math.max(0.1, (now - started) / 1000);
      tokenTimestamps = tokenTimestamps.filter(t => (now - t) <= 3000);
      const rolling = (tokenTimestamps.length / Math.min(3.0, elapsed)).toFixed(1);
      process.stdout.write(
        `\r\x1b[K[${tIdx + 1}/${targetEntries.length}] ${BOLD}${target.tag}${RESET} (${target.name}) ` +
        `${YELLOW}[${completed}/${testStrings.length} | ${elapsed.toFixed(0)}s | ~${rolling} tok/s]${RESET}${suffix}`
      );
    };
    updateLine();

    const limit = model.concurrency || 4;
    const queue = testStrings.map((s, idx) => ({ s, idx }));
    let active = 0;

    await new Promise((resolve) => {
      const next = () => {
        if (queue.length === 0 && active === 0) return resolve();
        while (active < limit && queue.length > 0) {
          const item = queue.shift();
          active++;
          const prompt = buildPrompt(model, item.s.text, target.tag, target.instruction, item.s.context);
          const t0 = Date.now();

          translateWithRetry(prompt, model.id, () => {
            totalTokens++;
            tokenTimestamps.push(Date.now());
            updateLine();
          }).then(res => {
            translations[item.idx] = {
              id: item.s.id,
              source_text: item.s.text,
              context: item.s.context,
              dimension: item.s.dimension,
              expected_placeholders: item.s.expected_placeholders || null,
              expected_tags: item.s.expected_tags || null,
              raw_translation: res.text,
              normalized_translation: normalizeTranslation(res.text, item.s.text),
              latency_ms: Date.now() - t0,
              eval_count: res.meta ? res.meta.eval_count : 0,
              eval_duration: res.meta ? res.meta.eval_duration : 0,
              error: res.error || null
            };
          }).catch(err => {
            translations[item.idx] = {
              id: item.s.id,
              source_text: item.s.text,
              context: item.s.context,
              raw_translation: '',
              normalized_translation: '',
              error: err.message
            };
          }).finally(() => {
            active--;
            completed++;
            updateLine();
            next();
          });
        }
      };
      next();
    });

    const durationSec = (Date.now() - started) / 1000;
    const avgTok = (totalTokens / durationSec).toFixed(1);
    updateLine(`${GREEN} DONE (${avgTok} tok/s avg)${RESET}\n`);

    const outputObj = {
      target_tag: target.tag,
      target_name: target.name,
      model: model.id,
      model_slug: model.slug,
      prompt_envelope: model.type === 'index' ? 'qwen_chatml_native' : 'translategemma_native',
      steering: target.instruction,
      timestamp: new Date().toISOString(),
      string_count: translations.length,
      translations
    };

    fs.writeFileSync(tmpPath, JSON.stringify(outputObj, null, 2), 'utf8');
    fs.renameSync(tmpPath, finalPath);
  }
}

// ---------------------------------------------------------------------------
// Stage 3: evaluation, promotion, reporting
// ---------------------------------------------------------------------------

function tierFromScore(score, knockout) {
  if (knockout) return 'NOT_RECOMMENDED';
  if (score >= 9.0) return 'EXCELLENT';
  if (score >= GOOD_THRESHOLD) return 'GOOD';
  if (score >= ACCEPTABLE_THRESHOLD) return 'ACCEPTABLE';
  return 'NOT_RECOMMENDED';
}

function loadElevationCandidate(tag) {
  let best = null;
  const perModel = {};

  for (const model of MODELS) {
    const vPath = path.join(ELEV_VERDICTS_DIR, model.slug, `${tag}.json`);
    if (!fs.existsSync(vPath)) continue;
    const v = JSON.parse(fs.readFileSync(vPath, 'utf8'));
    const s = v.scores || {};
    const lex = s.lexical_ui_naturalness || 0;
    const gram = s.grammar_morphology || 0;
    const tok = s.placeholder_markup_integrity || 0;
    const script = s.script_fidelity || 0;
    const pure = +(0.55 * lex + 0.45 * gram).toFixed(2);
    const ko = !!v.knockout_triggered || script < 9.0 || tok < 9.0;
    const knockoutReason = v.knockout_reason
      || (script < 9.0 ? `script fidelity ${script.toFixed(1)} < 9.0` : null)
      || (tok < 9.0 ? `token integrity ${tok.toFixed(1)} < 9.0` : null);

    const cand = {
      model: model.label,
      modelSlug: model.slug,
      modelId: model.id,
      tag,
      name: TARGETS[tag] ? TARGETS[tag].name : tag,
      baseline: TARGETS[tag] ? TARGETS[tag].baseline : null,
      score: pure,
      tier: tierFromScore(pure, ko),
      ko,
      knockoutReason,
      lex, gram, tok, script,
      notes: v.summary_notes || v.low_rating_explanation || '',
      verdict: v
    };
    perModel[model.slug] = cand;

    if (!best || (!cand.ko && best.ko) || (cand.ko === best.ko && cand.score > best.score)) best = cand;
  }

  return { best, perModel };
}

function writeReport(tags, scopeLabel) {
  const rows = tags.map(tag => loadElevationCandidate(tag)).filter(r => r.best);

  const elevated = rows.filter(r => r.best.tier === 'GOOD' || r.best.tier === 'EXCELLENT');
  const improved = rows.filter(r => r.best.baseline != null && r.best.score > r.best.baseline + 0.05);
  const knocked = rows.filter(r => r.best.ko);
  const allScores = rows.map(r => r.best.score);
  const mean = allScores.length ? allScores.reduce((a, b) => a + b, 0) / allScores.length : 0;

  let md = `# Acceptable-to-GOOD Elevation Report\n\n`;
  md += `**Scope**: ${scopeLabel}\n`;
  md += `**Evaluation Date**: ${new Date().toISOString()}\n`;
  md += `**Corpus**: 44 stress strings (\`mobile_ui_strings_44.json\`)\n`;
  md += `**Protocol**: Model-native turn envelopes + pre-linted compact steering\n`;
  md += `**Reviewer**: \`router-group/gemini-3.8-flash-high\` (concurrency 3)\n`;
  md += `**GPU Host**: \`${OLLAMA_HOST}:${OLLAMA_PORT}\` (strict single-model VRAM isolation)\n\n`;

  md += `## Headline Results\n\n`;
  md += `| Metric | Value |\n| :--- | :---: |\n`;
  md += `| Targets evaluated | ${rows.length} |\n`;
  md += `| Elevated to GOOD/EXCELLENT (>= 7.50, 0 KO) | **${elevated.length}** |\n`;
  md += `| Improved over baseline (> +0.05) | ${improved.length} |\n`;
  md += `| Still ACCEPTABLE (6.00 - 7.49) | ${rows.filter(r => r.best.tier === 'ACCEPTABLE').length} |\n`;
  md += `| Knockout (blocked) | ${knocked.length} |\n`;
  md += `| Cohort mean pure score | ${mean.toFixed(2)} |\n\n`;

  md += `## Per-Target Elevation Matrix\n\n`;
  md += `| Tag | Language | Baseline | Gemma 12B | Index 9B | Best | Tier | Delta | KO | Token | Script |\n`;
  md += `| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;

  for (const r of rows.sort((a, b) => (b.best.score - a.best.score))) {
    const g = r.perModel['translategemma-12b'];
    const i = r.perModel['index-translate-9b'];
    const gs = g ? `${g.score.toFixed(2)}${g.ko ? ' KO' : ''}` : '-';
    const is = i ? `${i.score.toFixed(2)}${i.ko ? ' KO' : ''}` : '-';
    const delta = r.best.baseline != null ? r.best.score - r.best.baseline : 0;
    const dStr = delta >= 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2);
    md += `| \`${r.best.tag}\` | ${r.best.name} | ${r.best.baseline != null ? r.best.baseline.toFixed(2) : '-'} | ${gs} | ${is} | **${r.best.score.toFixed(2)}** | ${r.best.tier} | ${dStr} | ${r.best.ko ? 'YES' : 'no'} | ${r.best.tok.toFixed(1)} | ${r.best.script.toFixed(1)} |\n`;
  }

  if (knocked.length) {
    md += `\n## Knockout Details\n\n`;
    for (const r of knocked) {
      md += `- \`${r.best.tag}\` (${r.best.name}) on ${r.best.model}: ${r.best.knockoutReason}\n`;
    }
  }

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, md, 'utf8');
  console.log(`\n${GREEN}Report written: ${REPORT_PATH}${RESET}`);

  return { rows, elevated, improved, knocked, mean };
}

const STEERED_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_steered_verdicts');
const BASE_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_verdicts');

function findPriorVerdict(modelSlug, tag) {
  for (const dir of [REMEDIATED_VERDICTS_DIR, STEERED_VERDICTS_DIR, BASE_VERDICTS_DIR]) {
    const p = path.join(dir, modelSlug, `${tag}.json`);
    if (!fs.existsSync(p)) continue;
    try { return { dir, path: p, verdict: JSON.parse(fs.readFileSync(p, 'utf8')) }; } catch {}
  }
  return null;
}

function syncPromotions(rows) {
  const custom = fs.existsSync(CUSTOM_STEERING_PATH)
    ? JSON.parse(fs.readFileSync(CUSTOM_STEERING_PATH, 'utf8'))
    : {};

  const promoted = [];
  const retained = [];

  for (const r of rows) {
    const tag = r.best.tag;
    const newRank = TIER_RANK[r.best.tier] || 1;

    // Hard invariant: a knockout or a sub-ACCEPTABLE result must never be written
    // over existing routing data. Elevation only ever moves targets upward.
    if (r.best.ko || newRank < TIER_RANK.ACCEPTABLE) {
      retained.push({ tag, name: r.best.name, tier: r.best.tier, score: r.best.score, ko: r.best.ko, reason: 'not promotable' });
      continue;
    }

    // Resolve current standing through the full dashboard fallback chain
    const prior = findPriorVerdict(r.best.modelSlug, tag);
    const oldTier = prior ? prior.verdict.tier : null;
    const oldScore = prior ? (prior.verdict.overall_score || 0) : 0;
    const oldRank = oldTier ? (TIER_RANK[oldTier] || 1) : 0;

    const isImprovement = newRank > oldRank;
    const isTieBreak = newRank === oldRank && r.best.score >= oldScore + 0.05;

    if (isImprovement || isTieBreak) {
      // Back up the pre-elevation verdict before overwriting
      const dst = path.join(REMEDIATED_VERDICTS_DIR, r.best.modelSlug, `${tag}.json`);
      if (fs.existsSync(dst)) {
        const bak = path.join(BACKUP_VERDICTS_DIR, r.best.modelSlug, `${tag}.json`);
        fs.mkdirSync(path.dirname(bak), { recursive: true });
        if (!fs.existsSync(bak)) fs.copyFileSync(dst, bak);
      }

      fs.mkdirSync(path.dirname(dst), { recursive: true });
      const payload = {
        ...r.best.verdict,
        elevation: {
          protocol: 'native_envelope_plus_compact_steering',
          previous_tier: oldTier,
          previous_score: oldScore || null,
          previous_source: prior ? path.basename(path.dirname(prior.dir)) : null,
          elevated_score: r.best.score,
          elevated_tier: r.best.tier,
          baseline_reference: r.best.baseline
        }
      };
      fs.writeFileSync(dst, JSON.stringify(payload, null, 2), 'utf8');

      // Note: eval_verdicts holds the pristine global baseline and is never written here.

      // Register / refresh the steering directive
      custom[tag] = {
        target_tag: tag,
        name: r.best.name,
        instruction: TARGETS[tag] ? TARGETS[tag].instruction : ''
      };

      promoted.push({ tag, name: r.best.name, model: r.best.model, from: oldTier, to: r.best.tier, score: r.best.score });
    } else {
      retained.push({ tag, name: r.best.name, tier: r.best.tier, score: r.best.score, ko: r.best.ko, reason: 'no net improvement' });
    }
  }

  fs.writeFileSync(CUSTOM_STEERING_PATH, JSON.stringify(custom, null, 2), 'utf8');

  const state = {
    updated_at: new Date().toISOString(),
    promoted,
    retained
  };
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8');

  if (promoted.length) {
    console.log(`\n${GREEN}${BOLD}Promoted ${promoted.length} target(s):${RESET}`);
    for (const p of promoted) {
      console.log(`  ${GREEN}+${RESET} ${p.tag.padEnd(8)} ${p.name.padEnd(28)} ${p.score.toFixed(2)}  ${p.from || 'n/a'} -> ${p.to}  (${p.model})`);
    }
    console.log(`\n${CYAN}Rebuilding dashboard...${RESET}`);
    spawnSync(process.execPath, [path.join(__dirname, 'generate_dashboard.js')], { stdio: 'inherit' });
  } else {
    console.log(`\n${YELLOW}No net promotions in this pass.${RESET}`);
  }

  return { promoted, retained };
}

// ---------------------------------------------------------------------------
// Window spawning + orchestration
// ---------------------------------------------------------------------------

function maybeSpawnVisibleWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const winTitle = 'LocalizePipe: Acceptable-to-GOOD Elevation';
    const scriptPath = path.resolve(__filename);
    const passArgs = args.filter(a => a !== '--window' && a !== '--wait');
    passArgs.push('--child-window');
    const quoted = passArgs.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const wait = args.includes('--wait');

    console.log(`${CYAN}Launching visible progress console window:${RESET} ${winTitle}${wait ? ' (blocking wait enabled)' : ''}`);
    const startArgs = ['/c', 'start', `"${winTitle}"`];
    if (wait) startArgs.push('/wait');
    startArgs.push('cmd.exe', '/c', `node "${scriptPath}" ${quoted}`);

    const child = spawn('cmd.exe', startArgs,
      { stdio: wait ? 'inherit' : 'ignore', windowsVerbatimArguments: true });

    if (wait) {
      child.on('exit', (code) => {
        console.log(`${GREEN}Visible console finished with exit code ${code}. Parent exiting cleanly.${RESET}`);
        process.exit(code || 0);
      });
    } else {
      child.unref();
      console.log(`${GREEN}Console launched. Main process exiting cleanly; window auto-closes on completion.${RESET}`);
      process.exit(0);
    }
    return;
  }
}

async function runWavePass(waveNum, testStrings, force) {
  const wave = WAVES[waveNum];
  if (!wave) { console.error(`${RED}Unknown wave: ${waveNum}${RESET}`); return; }

  console.log(`\n${BOLD}${MAGENTA}========================================================================================`);
  console.log(`  ${wave.name} (${wave.targets.length} targets, baseline ${wave.range})`);
  console.log(`========================================================================================${RESET}\n`);

  const targetEntries = wave.targets.map(tag => ({
    tag,
    name: TARGETS[tag].name,
    instruction: TARGETS[tag].instruction
  }));

  // Stage 1: translations
  console.log(`${BOLD}${MAGENTA}>>> STAGE 1: SEQUENTIAL GPU TRANSLATION <<<${RESET}`);
  for (const model of MODELS) {
    await unloadOllamaVRAM();
    await runTranslations(model, targetEntries, testStrings, force);
    await unloadOllamaVRAM();
  }

  // Stage 2: Gemini audits
  console.log(`\n${BOLD}${MAGENTA}>>> STAGE 2: PARALLEL GEMINI REVIEW FANOUT (concurrency 3) <<<${RESET}`);
  const reviewScript = path.join(__dirname, 'run_subagent_reviews.js');
  for (const model of MODELS) {
    console.log(`\n${BOLD}${YELLOW}Auditing ${model.label} (${wave.targets.length} targets)...${RESET}`);
    const reviewArgs = [
      reviewScript,
      `--eval-model=${model.id}`,
      `--targets=${wave.targets.join(',')}`,
      `--trans-dir=${ELEV_TRANS_DIR}`,
      `--verdicts-dir=${ELEV_VERDICTS_DIR}`,
      '--concurrency=3'
    ];
    if (force) reviewArgs.push('--force');
    spawnSync(process.execPath, reviewArgs, { stdio: 'inherit' });
  }

  // Stage 3: report + promotion
  console.log(`\n${BOLD}${MAGENTA}>>> STAGE 3: REPORT + PROMOTION <<<${RESET}`);
  const result = writeReport(wave.targets, wave.name);
  const syncResult = syncPromotions(result.rows);
  return { result, syncResult };
}

async function main() {
  const args = process.argv.slice(2);
  maybeSpawnVisibleWindow(args);

  console.log(`${BOLD}${CYAN}========================================================================================`);
  console.log(`    LocalizePipe: Acceptable-to-GOOD Elevation Testbed (44 targets, 4 waves)`);
  console.log(`========================================================================================${RESET}\n`);

  let waveFilter = null;
  let targetFilter = null;
  let stageFilter = null;
  let force = false;

  for (const arg of args) {
    if (arg.startsWith('--wave=')) waveFilter = arg.split('=')[1].trim().toLowerCase();
    else if (arg.startsWith('--targets=')) targetFilter = arg.split('=')[1].split(',').map(s => s.trim());
    else if (arg.startsWith('--stage=')) stageFilter = arg.split('=')[1].trim().toLowerCase();
    else if (arg === '--force') force = true;
  }

  const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));

  // Invariant gate: anti-cheating lint over every directive
  console.log(`${CYAN}Running AntiCheatingLinter over 44 directives...${RESET}`);
  const lintFailures = lintDirectives(testStrings);
  if (lintFailures.length) {
    for (const f of lintFailures) console.log(`${RED}LINT FAIL ${f.tag}: ${f.issues.join('; ')}${RESET}`);
    console.error(`${RED}Aborting: directive lint failures.${RESET}`);
    process.exit(1);
  }
  console.log(`${GREEN}Lint clean: 44/44 directives compliant.${RESET}\n`);

  console.log(`Corpus:    ${BOLD}${testStrings.length} strings${RESET}`);
  console.log(`Models:    ${MODELS.map(m => m.id).join(', ')}`);
  console.log(`Waves:     ${waveFilter || 'all'}`);
  console.log(`Force:     ${force}\n`);

  // Targeted single-language mode
  if (targetFilter) {
    const entries = targetFilter.map(tag => ({
      tag,
      name: TARGETS[tag] ? TARGETS[tag].name : tag,
      instruction: TARGETS[tag] ? TARGETS[tag].instruction : ''
    }));
    const runTrans = !stageFilter || stageFilter.includes('trans');
    const runRev = !stageFilter || stageFilter.includes('rev');
    const runRep = !stageFilter || stageFilter.includes('rep');

    if (runTrans) {
      for (const model of MODELS) {
        await unloadOllamaVRAM();
        await runTranslations(model, entries, testStrings, force);
        await unloadOllamaVRAM();
      }
    }
    if (runRev) {
      const reviewScript = path.join(__dirname, 'run_subagent_reviews.js');
      for (const model of MODELS) {
        const reviewArgs = [reviewScript, `--eval-model=${model.id}`, `--targets=${targetFilter.join(',')}`,
          `--trans-dir=${ELEV_TRANS_DIR}`, `--verdicts-dir=${ELEV_VERDICTS_DIR}`, '--concurrency=3'];
        if (force) reviewArgs.push('--force');
        spawnSync(process.execPath, reviewArgs, { stdio: 'inherit' });
      }
    }
    if (runRep) {
      const result = writeReport(targetFilter, `Targeted: ${targetFilter.join(', ')}`);
      syncPromotions(result.rows);
    }
    console.log(`\n${GREEN}${BOLD}Targeted run complete. Console exiting cleanly.${RESET}`);
    process.exit(0);
  }

  const waveList = (!waveFilter || waveFilter === 'all')
    ? [1, 2, 3, 4]
    : waveFilter.split(',').map(w => parseInt(w.trim(), 10)).filter(w => WAVES[w]);

  for (const w of waveList) {
    await runWavePass(w, testStrings, force);
  }

  // Consolidated fleet-wide rollup
  console.log(`\n${BOLD}${MAGENTA}========================================================================================`);
  console.log(`  CONSOLIDATED ROLLUP (all 44 targets)`);
  console.log(`========================================================================================${RESET}\n`);
  const allTags = Object.keys(TARGETS);
  const rollup = writeReport(allTags, 'All 44 ACCEPTABLE small-model targets');
  syncPromotions(rollup.rows);

  console.log(`\n${BOLD}${GREEN}========================================================================================`);
  console.log(`  ELEVATION CAMPAIGN COMPLETE`);
  console.log(`  Elevated to GOOD/EXCELLENT: ${rollup.elevated.length}/${rollup.rows.length}`);
  console.log(`  Cohort mean pure score:     ${rollup.mean.toFixed(2)}`);
  console.log(`  Knockouts:                  ${rollup.knocked.length}`);
  console.log(`========================================================================================${RESET}`);
  console.log(`${GRAY}Console window closing.${RESET}`);
  process.exit(0);
}

main().catch(err => {
  console.error(`${RED}Fatal error:${RESET}`, err);
  process.exit(1);
});
