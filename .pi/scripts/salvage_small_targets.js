#!/usr/bin/env node

/**
 * salvage_small_targets.js
 *
 * Autonomous end-to-end salvage runner to evaluate all 25 heavy languages
 * across 5 sequential tiers, promoting qualifying targets into small_viable.
 *
 * Invariants:
 * 1. Desktop progress visible via cmd.exe /c (auto-closes upon completion)
 * 2. Strict VRAM single-model isolation (keep_alive: 0, verify /api/ps)
 * 3. Exact reviewer model: router-group/gemini-3.8-flash-high (concurrency 3)
 * 4. Model-native turn envelopes (Gemma <start_of_turn>, Index ChatML with <think>\n</think>\n)
 * 5. Anti-cheating compliance (strictly positive canonical directives <= 35 words)
 * 6. Zero modification to production files in src/
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DATASET_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');

const SALVAGE_TRANS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_salvage_translations');
const SALVAGE_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_salvage_verdicts');
const REPORT_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_reports', 'salvage_small_targets_report.md');
const CUSTOM_STEERING_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'custom_steering_instructions.json');

let OLLAMA_HOST = '192.168.178.41';
let OLLAMA_PORT = 11434;

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const MAGENTA = '\x1b[35m';

const MODELS = [
  { id: 'translategemma:12b', slug: 'translategemma-12b', label: 'TranslateGemma 12B', concurrency: 4 },
  { id: 'index-translate:9b', slug: 'index-translate-9b', label: 'Index-Translate 9B', concurrency: 4 }
];

const TIERS = {
  '1': {
    name: 'Tier 1: High-Probability Quick Wins',
    targets: ['sw-TZ', 'sw-KE', 'ml', 'ku-Latn', 'ckb']
  },
  '2': {
    name: 'Tier 2: Script & Dialect Variants',
    targets: ['cnr-Cyrl', 'sr-ME', 'uz']
  },
  '3': {
    name: 'Tier 3: Borderline Viable Polish',
    targets: ['sr-Cyrl', 'ht', 'be', 'hy', 'uz-Latn']
  },
  '4': {
    name: 'Tier 4: Challenging Low-Resource Exploration',
    targets: ['ga', 'fo', 'ka', 'mt', 'tg', 'tk-Latn', 'sn', 'yo', 'zu']
  },
  '5': {
    name: 'Tier 5: Hard Capacity Limit Verification',
    targets: ['kr', 'la', 'ia']
  }
};

const SALVAGE_STEERING = {
  // Tier 1: High-Probability Quick Wins
  'sw-TZ': {
    name: 'Swahili (Tanzania)',
    tier: 1,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Swahili (Kiswahili) mobile UI microcopy for Tanzania. Use concise imperative verb forms for buttons and accurate noun-class concords for system dialogs.'
  },
  'sw-KE': {
    name: 'Swahili (Kenya)',
    tier: 1,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Swahili (Kiswahili) mobile UI microcopy for Kenya. Use concise imperative verb forms for buttons and accurate noun-class concords for system dialogs.'
  },
  'ml': {
    name: 'Malayalam',
    tier: 1,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate strictly into standard Malayalam mobile UI microcopy written exclusively in Malayalam script (മലയാളം ലിപി). Use concise imperative verb forms for buttons and accurate case endings.'
  },
  'ku-Latn': {
    name: 'Kurdish (Kurmanji)',
    tier: 1,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Northern Kurdish (Kurmanji) written exclusively in the Latin Hawar alphabet (ç, ê, î, ş, û). Use concise imperative forms for mobile buttons and alerts.'
  },
  'ckb': {
    name: 'Central Kurdish (Sorani)',
    tier: 1,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Central Kurdish (Sorani) written exclusively in the Sorani Arabic-Persian script. Use concise active imperative verb forms for mobile buttons and clear phrasing for dialogs.'
  },

  // Tier 2: Script & Dialect Variants
  'cnr-Cyrl': {
    name: 'Montenegrin (Cyrillic)',
    tier: 2,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate strictly into standard Montenegrin written exclusively in the Cyrillic alphabet (азбука). Use authentic Montenegrin Ijekavian forms and concise action imperatives for buttons.'
  },
  'sr-ME': {
    name: 'Montenegrin / Serbian (Montenegro)',
    tier: 2,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate into standard Montenegrin / Serbian for Montenegro written exclusively in the Latin alphabet. Use authentic Ijekavian forms and concise action imperatives for mobile buttons.'
  },
  'uz': {
    name: 'Uzbek',
    tier: 2,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate strictly into contemporary standard Uzbek written in the official Latin alphabet (Oʻzbekcha: oʻ, gʻ, sh, ch). Use concise imperative verb forms for action buttons.'
  },

  // Tier 3: Borderline Viable Polish
  'sr-Cyrl': {
    name: 'Serbian (Cyrillic)',
    tier: 3,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate into standard Serbian written exclusively in Serbian Cyrillic script (азбука). All natural words, including text immediately before or after XML tags, must be strictly Cyrillic. Use concise imperative verb forms.'
  },
  'ht': {
    name: 'Haitian Creole',
    tier: 3,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Haitian Creole (Kreyòl Ayisyen) mobile UI microcopy. Use concise active imperative verb forms for buttons and clear standard phrasing for system dialogs.'
  },
  'be': {
    name: 'Belarusian',
    tier: 3,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate strictly into standard Belarusian (беларуская мова). Write in authentic Belarusian Cyrillic orthography using letters і, ў, and the apostrophe. Use concise active imperative verb forms for buttons.'
  },
  'hy': {
    name: 'Armenian',
    tier: 3,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Eastern Armenian mobile UI microcopy. Use standard infinitive forms for action buttons and accurate grammatical agreement for dialog alerts.'
  },
  'uz-Latn': {
    name: 'Uzbek (Latin)',
    tier: 3,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate strictly into contemporary standard Uzbek written exclusively in the Latin alphabet (Oʻzbekcha: oʻ, gʻ, sh, ch). Use concise imperative verb forms for action buttons.'
  },

  // Tier 4: Challenging Low-Resource Exploration
  'ga': {
    name: 'Irish',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Irish (Gaeilge) mobile UI microcopy. Use concise imperative verb forms for action buttons, clear phrasing for alerts, and accurate initial mutations.'
  },
  'fo': {
    name: 'Faroese',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Faroese mobile UI microcopy. Use concise imperative verb forms for buttons, accurate grammatical case inflections, and clear standard phrasing for alerts.'
  },
  'ka': {
    name: 'Georgian',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Georgian mobile UI microcopy written exclusively in Mkhedruli script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs.'
  },
  'mt': {
    name: 'Maltese',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Maltese mobile UI microcopy. Use concise imperative verb forms for action buttons, standard IT terminology, and accurate grammatical agreement for dialogs.'
  },
  'tg': {
    name: 'Tajik',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Tajik mobile UI microcopy written in Tajik Cyrillic script (ғ, ӣ, қ, ӯ, ҳ, ҷ). Use concise polite imperative verb forms for buttons.'
  },
  'tk-Latn': {
    name: 'Turkmen (Latin)',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Turkmen written exclusively in the official Latin alphabet (ý, ž, ä, ö, ü, ş, ç, ň). Use concise imperative verb forms for action buttons.'
  },
  'sn': {
    name: 'Shona',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Shona (chiShona) mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate noun-class concords for system notifications.'
  },
  'yo': {
    name: 'Yoruba',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into standard Yoruba (Èdè Yorùbá) mobile UI microcopy with standard tone markings. Use concise imperative verb forms for action buttons and clear phrasing for alerts.'
  },
  'zu': {
    name: 'Zulu',
    tier: 4,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate into natural standard isiZulu mobile UI microcopy. Use concise imperative verb forms for buttons and standard noun-class concord for system notifications.'
  },

  // Tier 5: Hard Capacity Limit Verification
  'kr': {
    name: 'Kanuri',
    tier: 5,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate into standard Kanuri mobile UI microcopy written in the standard Latin orthography. Use concise imperative verb forms for buttons and clear phrasing for system dialogs.'
  },
  'la': {
    name: 'Latin',
    tier: 5,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate into classical Latin mobile UI microcopy. Use concise imperative or gerundive verb forms for action buttons and accurate classical case agreement for system alerts.'
  },
  'ia': {
    name: 'Interlingua',
    tier: 5,
    designatedModel: 'translategemma:12b',
    instruction: 'Translate into standard Interlingua mobile UI microcopy according to IALA standards. Use concise imperative verb forms for action buttons and clear phrasing for system dialogs.'
  },

  // Already promoted / extra reference
  'cnr-Latn': {
    name: 'Montenegrin (Latin)',
    tier: 2,
    designatedModel: 'index-translate:9b',
    instruction: 'Translate strictly into standard Montenegrin written exclusively in the Latin alphabet (crnogorska latinica: č, ć, đ, š, ž). Use authentic Ijekavian forms and concise action imperatives for buttons.'
  }
};

const ALL_TARGETS = [
  ...TIERS['1'].targets,
  ...TIERS['2'].targets,
  ...TIERS['3'].targets,
  ...TIERS['4'].targets,
  ...TIERS['5'].targets
];

function normalizeTranslation(raw, sourceText) {
  if (!raw) return '';
  let cleaned = raw;
  if (cleaned.includes('</think>')) {
    cleaned = cleaned.split('</think>')[1];
  }
  cleaned = cleaned.replace(/^<think>[\s\S]*?<\/think>/i, '').trim();
  cleaned = cleaned.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();

  const baseTrimmed = sourceText.trimEnd();
  if (!baseTrimmed.endsWith('.') && cleaned.endsWith('.') && !cleaned.endsWith('...')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  return cleaned;
}

function buildElevatedPrompt(modelId, text, targetTag, instruction, context) {
  const isIndex = modelId.toLowerCase().includes('index-translate');
  const meta = SALVAGE_STEERING[targetTag] || { name: targetTag };
  const targetName = meta.name;

  const steeringClause = (instruction && instruction.trim())
    ? `\nLanguage-specific guidance:\n${instruction.trim()}`
    : '';
  const contextClause = (context && context.trim())
    ? `\nDisambiguation context: ${context.trim()}`
    : '';

  if (isIndex) {
    let sys = `You are a professional mobile application UI localization engine.\n`;
    sys += `Translate from English to ${targetName} (${targetTag}).\n`;
    sys += `Translate as concise mobile application microcopy.\n`;
    sys += `Return only the translated text with zero commentary or preamble.\n`;
    sys += `Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly as written in the source text without changing characters or adding spaces. Keep preceding currency symbols ($%s) intact.`;
    if (contextClause) sys += `${contextClause}`;
    if (steeringClause) sys += `${steeringClause}`;

    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  // TranslateGemma Google pretraining format
  let userTurn = `You are a professional English to ${targetName} (${targetTag}) mobile application translator.\n`;
  userTurn += `Translate as concise mobile application microcopy.\n`;
  userTurn += `Return only the translated text with zero commentary or preamble.\n`;
  userTurn += `Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly as written in the source text without changing characters or adding spaces. Keep preceding currency symbols ($%s) intact.`;
  if (contextClause) userTurn += `${contextClause}`;
  if (steeringClause) userTurn += `${steeringClause}`;
  userTurn += `\nPlease translate the following English text into ${targetName}:\n\n\n${text}`;

  return `<start_of_turn>user\n${userTurn}<end_of_turn>\n<start_of_turn>model\n`;
}

function unloadOllamaVRAM() {
  return new Promise((resolve) => {
    const req = http.get({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/ps',
      timeout: 5000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', async () => {
        try {
          const parsed = JSON.parse(data);
          const running = (parsed.models || []).map(m => m.name);
          if (running.length === 0) return resolve();

          for (const m of running) {
            process.stdout.write(`Evicting '${m}' from ${OLLAMA_HOST} VRAM... `);
            await new Promise((resUnload) => {
              const uReq = http.request({
                hostname: OLLAMA_HOST,
                port: OLLAMA_PORT,
                path: '/api/generate',
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                timeout: 10000
              }, (uRes) => {
                uRes.on('data', () => {});
                uRes.on('end', () => {
                  console.log(`${GREEN}Evicted${RESET}`);
                  resUnload();
                });
              });
              uReq.on('error', () => {
                console.log(`${RED}Evict failed (proceeding)${RESET}`);
                resUnload();
              });
              uReq.write(JSON.stringify({ model: m, keep_alive: 0 }));
              uReq.end();
            });
          }
          await new Promise(r => setTimeout(r, 1000));
          resolve();
        } catch (e) {
          resolve();
        }
      });
    });
    req.on('error', () => resolve());
  });
}

function queryOllama(prompt, modelId, onToken) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: modelId,
      stream: true,
      prompt: prompt,
      options: {
        temperature: 0.0,
        num_predict: 256,
        num_ctx: 2048,
        stop: ['<start_of_turn>', '<end_of_turn>', '<|im_end|>', '<|im_start|>', '<eos>']
      },
      keep_alive: '30m'
    });

    const req = http.request({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/generate',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 30000
    }, (res) => {
      let accumulated = '';
      let buffer = '';
      let meta = null;

      res.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed.response) {
              accumulated += parsed.response;
              if (onToken) onToken(parsed.response);
            }
            if (parsed.done) {
              meta = {
                eval_count: parsed.eval_count || 0,
                eval_duration: parsed.eval_duration || 0,
                total_duration: parsed.total_duration || 0
              };
            }
          } catch (e) {}
        }
      });

      res.on('end', () => {
        if (buffer.trim()) {
          try {
            const parsed = JSON.parse(buffer);
            if (parsed.response) accumulated += parsed.response;
            if (parsed.done) {
              meta = {
                eval_count: parsed.eval_count || 0,
                eval_duration: parsed.eval_duration || 0,
                total_duration: parsed.total_duration || 0
              };
            }
          } catch (e) {}
        }
        resolve({ text: accumulated.trim(), meta });
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Ollama request timed out after 30s'));
    });

    req.write(payload);
    req.end();
  });
}

async function translateStringWithRetry(prompt, modelId, onToken, maxRetries = 2) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await queryOllama(prompt, modelId, onToken);
    } catch (err) {
      lastErr = err;
      await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  }
  return { text: '', meta: null, error: lastErr ? lastErr.message : 'Translation failed' };
}

async function runSalvageTranslations(model, targetEntries, testStrings, force) {
  const modelDir = path.join(SALVAGE_TRANS_DIR, model.slug);
  fs.mkdirSync(modelDir, { recursive: true });

  console.log(`\n${BOLD}${CYAN}=== Translating ${model.label} with Salvage Steering ===${RESET}`);
  console.log(`Target Count:     ${targetEntries.length}`);
  console.log(`Output Directory: ${modelDir}\n`);

  for (let tIdx = 0; tIdx < targetEntries.length; tIdx++) {
    const target = targetEntries[tIdx];
    const finalPath = path.join(modelDir, `${target.tag}.json`);

    if (!force && fs.existsSync(finalPath)) {
      console.log(`[${tIdx + 1}/${targetEntries.length}] Skipping ${BOLD}${target.tag}${RESET} (already evaluated)`);
      continue;
    }

    const tmpPath = `${finalPath}.tmp_${Date.now()}`;
    const translations = [];
    let completed = 0;
    let totalTokens = 0;
    const langStart = Date.now();
    let tokenTimestamps = [];

    const updateLine = (extraMsg = '') => {
      const now = Date.now();
      const elapsed = Math.max(0.1, (now - langStart) / 1000);
      tokenTimestamps = tokenTimestamps.filter(t => (now - t) <= 3000);
      const rollingSpeed = (tokenTimestamps.length / Math.min(3.0, elapsed)).toFixed(1);

      process.stdout.write(
        `\r\x1b[K[${tIdx + 1}/${targetEntries.length}] Translating ${BOLD}${target.tag}${RESET} (${target.name})... ` +
        `${YELLOW}[${completed}/${testStrings.length} | ${elapsed.toFixed(0)}s | ~${rollingSpeed} tok/s]${RESET} ${extraMsg}`
      );
    };

    updateLine();

    const limit = model.concurrency || 4;
    const queue = testStrings.map((s, idx) => ({ s, idx }));
    let active = 0;

    await new Promise((resolve) => {
      function next() {
        if (queue.length === 0 && active === 0) return resolve();

        while (active < limit && queue.length > 0) {
          const item = queue.shift();
          active++;
          const prompt = buildElevatedPrompt(model.id, item.s.text, target.tag, target.instruction, item.s.context);
          const start = Date.now();

          translateStringWithRetry(prompt, model.id, () => {
            totalTokens++;
            tokenTimestamps.push(Date.now());
            updateLine();
          })
            .then(res => {
              translations[item.idx] = {
                id: item.s.id,
                source_text: item.s.text,
                context: item.s.context,
                dimension: item.s.dimension,
                expected_placeholders: item.s.expected_placeholders || null,
                expected_tags: item.s.expected_tags || null,
                raw_translation: res.text,
                normalized_translation: normalizeTranslation(res.text, item.s.text),
                latency_ms: Date.now() - start,
                eval_count: res.meta ? res.meta.eval_count : 0,
                eval_duration: res.meta ? res.meta.eval_duration : 0,
                error: res.error || null
              };
            })
            .catch(err => {
              translations[item.idx] = {
                id: item.s.id,
                source_text: item.s.text,
                context: item.s.context,
                raw_translation: '',
                normalized_translation: '',
                error: err.message
              };
            })
            .finally(() => {
              active--;
              completed++;
              updateLine();
              next();
            });
        }
      }
      next();
    });

    const totalDurationSec = (Date.now() - langStart) / 1000;
    const avgTokPerSec = (totalTokens / totalDurationSec).toFixed(1);
    updateLine(`${GREEN}DONE (${avgTokPerSec} tok/s avg)${RESET}\n`);

    const outputObj = {
      target_tag: target.tag,
      model: model.id,
      model_slug: model.slug,
      prompt_envelope: model.id.includes('index-translate') ? 'qwen_chatml_native' : 'translategemma_native',
      steering: target.instruction,
      timestamp: new Date().toISOString(),
      string_count: translations.length,
      translations
    };

    fs.writeFileSync(tmpPath, JSON.stringify(outputObj, null, 2), 'utf8');
    fs.renameSync(tmpPath, finalPath);
  }
}

function maybeSpawnVisibleWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const winTitle = 'LocalizePipe: Heavy-to-Small Salvage Testbed';
    const scriptPath = path.resolve(__filename);
    const passArgs = args.filter(a => a !== '--window');
    passArgs.push('--child-window');

    console.log(`${CYAN}Launching visible progress console window:${RESET} ${winTitle}`);
    const quotedArgs = passArgs.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');

    const child = spawn(
      'cmd.exe',
      ['/c', 'start', `"${winTitle}"`, 'cmd.exe', '/c', `node "${scriptPath}" ${quotedArgs}`],
      { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }
    );
    child.unref();
    console.log(`${GREEN}Console launched in separate window. Main process exiting cleanly.${RESET}`);
    process.exit(0);
  }
}

function evaluateBestCandidates(targetTags) {
  const rows = [];

  for (const tag of targetTags) {
    const meta = SALVAGE_STEERING[tag] || { name: tag, designatedModel: '' };
    let best = null;

    for (const model of MODELS) {
      const vPath = path.join(SALVAGE_VERDICTS_DIR, model.slug, `${tag}.json`);
      if (!fs.existsSync(vPath)) continue;

      const v = JSON.parse(fs.readFileSync(vPath, 'utf8'));
      const scores = v.scores || {};
      const lex = scores.lexical_ui_naturalness || 0;
      const gram = scores.grammar_morphology || 0;
      const pureScore = +(0.55 * lex + 0.45 * gram).toFixed(2);
      const tok = scores.placeholder_markup_integrity || 0;
      const script = scores.script_fidelity || 0;
      const ko = v.knockout_triggered || script < 9.0 || tok < 9.0;
      const effectiveTier = ko ? 'NOT_RECOMMENDED' : v.tier;

      const candidate = {
        model: model.label,
        modelSlug: model.slug,
        modelId: model.id,
        tag,
        name: meta.name,
        score: pureScore,
        storedScore: v.overall_score || 0,
        tier: effectiveTier,
        ko,
        tok,
        script,
        notes: v.summary_notes || v.low_rating_explanation || ''
      };

      if (!best || (!candidate.ko && best.ko) || (!candidate.ko && candidate.score > best.score)) {
        best = candidate;
      }
    }

    if (best) {
      rows.push(best);
    }
  }

  return rows;
}

function generateSalvageReport(targetTags) {
  console.log(`\n${BOLD}${MAGENTA}Generating Salvage Evaluation Report...${RESET}`);
  const rows = evaluateBestCandidates(targetTags);

  let md = `# Heavy-to-Small Language Salvage Evaluation Report\n\n`;
  md += `**Evaluation Date**: ${new Date().toISOString().split('T')[0]}\n`;
  md += `**Corpus Evaluated**: Exact 44 Stress Strings (\`mobile_ui_strings_44.json\`)\n`;
  md += `**GPU Host**: LAN host \`192.168.178.41:11434\` (single model in VRAM at a time)\n`;
  md += `**Reviewer Model**: \`router-group/gemini-3.8-flash-high\` under pure linguistic formula ($0.55 \\text{Lex} + 0.45 \\text{Gram}$)\n\n`;

  md += `## Salvage Results Matrix\n\n`;
  md += `| Target Tag | Language | Best Small Model | Score | Tier | Knockout | Token Integ | Script Fid | Promotion Verdict |\n`;
  md += `| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |\n`;

  let promotedCount = 0;

  for (const r of rows) {
    const isPromoted = !r.ko && (r.tier === 'GOOD' || r.tier === 'EXCELLENT' || (r.tier === 'ACCEPTABLE' && r.score >= 7.00 && r.tok >= 9.9 && r.script >= 9.5));
    if (isPromoted) promotedCount++;
    const statusStr = isPromoted ? '🟢 **PROMOTED TO SMALL**' : '🔴 *REMAINS HEAVY*';
    const koStr = r.ko ? '❌ YES' : '✔️ No';

    md += `| \`${r.tag}\` | ${r.name} | ${r.model} | **${r.score.toFixed(2)}** | **${r.tier}** | ${koStr} | ${r.tok.toFixed(1)}/10 | ${r.script.toFixed(1)}/10 | ${statusStr} |\n`;
  }

  md += `\n**Summary**: Successfully rescued **${promotedCount} / ${rows.length}** investigated targets into the \`small_viable\` catalog.\n\n`;

  md += `## Detailed Diagnostics\n\n`;
  for (const r of rows) {
    md += `### \`${r.tag}\` (${r.name}) - ${r.model}\n`;
    md += `- **Score**: ${r.score.toFixed(2)} (${r.tier})\n`;
    md += `- **Token Integrity**: ${r.tok.toFixed(1)}/10 | **Script Fidelity**: ${r.script.toFixed(1)}/10\n`;
    md += `- **Reviewer Notes**: ${r.notes}\n\n`;
  }

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, md, 'utf8');

  console.log(`\n${GREEN}Saved Salvage Report to: ${REPORT_PATH}${RESET}`);
  console.log('\n' + md);

  return rows;
}

function syncPromotions(rows) {
  let promoted = 0;
  const custom = fs.existsSync(CUSTOM_STEERING_PATH) ? JSON.parse(fs.readFileSync(CUSTOM_STEERING_PATH, 'utf8')) : {};

  for (const r of rows) {
    const isPromoted = !r.ko && (r.tier === 'GOOD' || r.tier === 'EXCELLENT' || (r.tier === 'ACCEPTABLE' && r.score >= 7.00 && r.tok >= 9.9 && r.script >= 9.5));
    if (!isPromoted) continue;

    promoted++;
    console.log(`${GREEN}Promoting \`${r.tag}\` (${r.name}) via ${r.model}...${RESET}`);

    // Copy translations and verdicts to remediated directory
    const transSrc = path.join(SALVAGE_TRANS_DIR, r.modelSlug, `${r.tag}.json`);
    const transDst = path.join(PROJECT_ROOT, '.pi', 'eval_remediated_translations', r.modelSlug, `${r.tag}.json`);
    const verdSrc = path.join(SALVAGE_VERDICTS_DIR, r.modelSlug, `${r.tag}.json`);
    const verdDst = path.join(PROJECT_ROOT, '.pi', 'eval_remediated_verdicts', r.modelSlug, `${r.tag}.json`);

    fs.mkdirSync(path.dirname(transDst), { recursive: true });
    fs.mkdirSync(path.dirname(verdDst), { recursive: true });

    if (fs.existsSync(transSrc)) fs.copyFileSync(transSrc, transDst);
    if (fs.existsSync(verdSrc)) fs.copyFileSync(verdSrc, verdDst);

    // Also copy to eval_verdicts
    const evalVerdDst = path.join(PROJECT_ROOT, '.pi', 'eval_verdicts', r.modelSlug, `${r.tag}.json`);
    fs.mkdirSync(path.dirname(evalVerdDst), { recursive: true });
    if (fs.existsSync(verdSrc)) fs.copyFileSync(verdSrc, evalVerdDst);

    // Update custom_steering_instructions.json
    const meta = SALVAGE_STEERING[r.tag];
    if (meta) {
      custom[r.tag] = {
        target_tag: r.tag,
        name: meta.name,
        instruction: meta.instruction
      };
    }
  }

  if (promoted > 0) {
    fs.writeFileSync(CUSTOM_STEERING_PATH, JSON.stringify(custom, null, 2), 'utf8');
    console.log(`\n${GREEN}Updated ${CUSTOM_STEERING_PATH} with ${promoted} promoted directives.${RESET}`);

    console.log(`${CYAN}Rebuilding dashboard website...${RESET}`);
    const dashScript = path.join(__dirname, 'generate_dashboard.js');
    spawnSync(process.execPath, [dashScript], { stdio: 'inherit' });
  } else {
    console.log(`\n${YELLOW}No newly promoted languages in this pass.${RESET}`);
  }
}

async function runTierPass(tierNum, force) {
  const tierInfo = TIERS[String(tierNum)];
  if (!tierInfo) {
    console.error(`${RED}Invalid tier: ${tierNum}${RESET}`);
    return;
  }

  console.log(`\n${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}    Executing ${tierInfo.name} (${tierInfo.targets.length} targets)                    ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}\n`);

  const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
  const targetEntries = tierInfo.targets.map(tag => {
    const meta = SALVAGE_STEERING[tag] || { name: tag, instruction: '' };
    return { tag, name: meta.name, instruction: meta.instruction };
  });

  // Stage 1: Sequential GPU Translations
  console.log(`\n${BOLD}${MAGENTA}>>> STAGE 1: SEQUENTIAL GPU TRANSLATION EXECUTION <<<${RESET}\n`);
  for (const model of MODELS) {
    console.log(`\n${BOLD}${CYAN}Preparing Salvage run for ${model.label} (${tierInfo.targets.length} targets)...${RESET}`);
    await unloadOllamaVRAM();
    await runSalvageTranslations(model, targetEntries, testStrings, force);
    await unloadOllamaVRAM();
  }

  // Stage 2: Parallel Subagent Reviews
  console.log(`\n${BOLD}${MAGENTA}>>> STAGE 2: PARALLEL SUBAGENT REVIEW FANOUT <<<${RESET}\n`);
  const reviewScript = path.join(__dirname, 'run_subagent_reviews.js');

  for (const model of MODELS) {
    console.log(`\n${BOLD}${YELLOW}>>> Running Gemini Audits for ${model.label} (${tierInfo.targets.length} targets) <<<${RESET}`);
    const reviewArgs = [
      reviewScript,
      `--eval-model=${model.id}`,
      `--targets=${tierInfo.targets.join(',')}`,
      `--trans-dir=${SALVAGE_TRANS_DIR}`,
      `--verdicts-dir=${SALVAGE_VERDICTS_DIR}`,
      `--concurrency=3`
    ];
    if (force) reviewArgs.push('--force');
    spawnSync(process.execPath, reviewArgs, { stdio: 'inherit' });
  }

  // Stage 3: Statistical Comparison Report & Auto-Promotion
  console.log(`\n${BOLD}${MAGENTA}>>> STAGE 3: SALVAGE REPORT SYNTHESIS <<<${RESET}\n`);
  const rows = generateSalvageReport(tierInfo.targets);
  syncPromotions(rows);
}

async function main() {
  const args = process.argv.slice(2);
  maybeSpawnVisibleWindow(args);

  console.log(`${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}    LocalizePipe: Heavy-to-Small Language Salvage Testbed                               ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}\n`);

  let targetFilter = null;
  let force = false;
  let stageFilter = null;
  let tierFilter = null;

  for (const arg of args) {
    if (arg.startsWith('--targets=')) {
      targetFilter = arg.split('=')[1].split(',').map(t => t.trim());
    } else if (arg.startsWith('--tier=')) {
      tierFilter = arg.split('=')[1].trim().toLowerCase();
    } else if (arg === '--force') {
      force = true;
    } else if (arg.startsWith('--stage=')) {
      stageFilter = arg.split('=')[1].trim().toLowerCase();
    }
  }

  if (tierFilter) {
    if (tierFilter === 'all') {
      for (let t = 1; t <= 5; t++) {
        await runTierPass(t, force);
      }
    } else {
      const requestedTiers = tierFilter.split(',').map(t => t.trim());
      for (const t of requestedTiers) {
        await runTierPass(t, force);
      }
    }
    console.log(`\n${GREEN}${BOLD}All requested tiers finished. Generating consolidated fleet report...${RESET}`);
    const allRows = generateSalvageReport(ALL_TARGETS);
    syncPromotions(allRows);
    console.log(`\n${GREEN}${BOLD}Console exiting cleanly.${RESET}`);
    process.exit(0);
  }

  const selectedTargets = targetFilter || ALL_TARGETS;

  if (!fs.existsSync(DATASET_PATH)) {
    console.error(`${RED}Error: Dataset not found at ${DATASET_PATH}${RESET}`);
    process.exit(1);
  }
  const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));

  const targetEntries = selectedTargets.map(tag => {
    const meta = SALVAGE_STEERING[tag] || { name: tag, instruction: '' };
    return {
      tag,
      name: meta.name,
      instruction: meta.instruction
    };
  });

  console.log(`Dataset Corpus:   ${BOLD}${testStrings.length} strings${RESET} (${DATASET_PATH})`);
  console.log(`Targets:          ${BOLD}${selectedTargets.join(', ')}${RESET}`);
  console.log(`Prompt Style:     ${BOLD}Model-Native Turn Envelopes (with <think> suppression)${RESET}\n`);

  const runTranslations = !stageFilter || stageFilter.includes('trans') || stageFilter === '1';
  const runReviews = !stageFilter || stageFilter.includes('rev') || stageFilter.includes('audit') || stageFilter === '2';
  const runReport = !stageFilter || stageFilter.includes('rep') || stageFilter === '3';

  // Stage 1: Sequential GPU Translations
  if (runTranslations) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 1: SEQUENTIAL GPU TRANSLATION EXECUTION <<<${RESET}\n`);
    for (const model of MODELS) {
      console.log(`\n${BOLD}${CYAN}Preparing Salvage run for ${model.label} (${selectedTargets.length} targets)...${RESET}`);
      await unloadOllamaVRAM();
      await runSalvageTranslations(model, targetEntries, testStrings, force);
      await unloadOllamaVRAM();
    }
  }

  // Stage 2: Parallel Subagent Reviews
  if (runReviews) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 2: PARALLEL SUBAGENT REVIEW FANOUT <<<${RESET}\n`);
    const reviewScript = path.join(__dirname, 'run_subagent_reviews.js');

    for (const model of MODELS) {
      console.log(`\n${BOLD}${YELLOW}>>> Running Gemini Audits for ${model.label} (${selectedTargets.length} targets) <<<${RESET}`);
      const reviewArgs = [
        reviewScript,
        `--eval-model=${model.id}`,
        `--targets=${selectedTargets.join(',')}`,
        `--trans-dir=${SALVAGE_TRANS_DIR}`,
        `--verdicts-dir=${SALVAGE_VERDICTS_DIR}`,
        `--concurrency=3`
      ];
      if (force) reviewArgs.push('--force');
      spawnSync(process.execPath, reviewArgs, { stdio: 'inherit' });
    }
  }

  // Stage 3: Statistical Comparison Report
  if (runReport) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 3: SALVAGE REPORT SYNTHESIS <<<${RESET}\n`);
    const rows = generateSalvageReport(selectedTargets);
    syncPromotions(rows);
  }

  console.log(`\n${GREEN}${BOLD}Salvage run complete. Console exiting cleanly.${RESET}`);
  process.exit(0);
}

if (require.main === module) {
  main().catch(err => {
    console.error(`${RED}Fatal error: ${err.message}${RESET}`);
    console.error(err.stack);
    process.exit(1);
  });
}
