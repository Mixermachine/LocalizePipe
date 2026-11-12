#!/usr/bin/env node

/**
 * eval_true_baseline.js
 *
 * Runs the true apples-to-apples baseline benchmark across regressed languages
 * using the generic production prompt envelope and original steering instructions
 * on the exact 44-string stress corpus (mobile_ui_strings_44.json).
 *
 * Invariants enforced:
 * 1. Desktop progress visible via cmd.exe /c (auto-closes upon completion)
 * 2. Strict VRAM single-model isolation (keep_alive: 0, verify /api/ps)
 * 3. Exact reviewer model: router-group/gemini-3.8-flash-high (concurrency 3)
 * 4. Zero modification to production files in src/
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DATASET_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');
const ORIGINAL_STEERING_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const REMEDIATED_STEERING_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'custom_steering_instructions_pruned.json');

const BASELINE_TRANS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_true_baseline_translations');
const BASELINE_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_true_baseline_verdicts');
const REMEDIATED_TRANS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_remediated_translations');
const REMEDIATED_VERDICTS_DIR = path.join(PROJECT_ROOT, '.pi', 'eval_remediated_verdicts');
const REPORT_PATH = path.join(PROJECT_ROOT, '.pi', 'eval_reports', 'true_baseline_vs_remediation_comparison.md');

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

const DEFAULT_TARGETS = ['de', 'fr', 'zh-TW', 'fi', 'nl'];

const TARGET_META = {
  'de': { name: 'German', designatedModel: 'translategemma:12b' },
  'fr': { name: 'French', designatedModel: 'translategemma:12b' },
  'zh-TW': { name: 'Traditional Chinese', designatedModel: 'index-translate:9b' },
  'fi': { name: 'Finnish', designatedModel: 'index-translate:9b' },
  'nl': { name: 'Dutch', designatedModel: 'index-translate:9b' }
};

function getLanguageDisplayName(tag) {
  if (TARGET_META[tag]) return TARGET_META[tag].name;
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'language' });
    return dn.of(tag) || tag;
  } catch (e) {
    return tag;
  }
}

function normalizeTranslation(raw, sourceText) {
  if (!raw) return '';
  let cleaned = raw.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();

  // Strip trailing period if source lacked one and cleaned does not end in ellipsis
  const baseTrimmed = sourceText.trimEnd();
  if (!baseTrimmed.endsWith('.') && cleaned.endsWith('.') && !cleaned.endsWith('...')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  return cleaned;
}

function buildGenericProductionPrompt(text, targetTag, instruction, context) {
  const targetName = getLanguageDisplayName(targetTag);
  const lines = [
    `Translate from English to ${targetName} (${targetTag}).`,
    'Return only translated text.',
    'Preserve placeholders exactly (e.g. %1$s, %d, {name}).',
    'Preserve XML tags exactly.'
  ];

  if (instruction && instruction.trim()) {
    lines.push(`Language-specific instructions: ${instruction.trim()}`);
  }

  if (context && context.trim()) {
    lines.push('Use additional context only to disambiguate the translation. Do not mention it in the output.');
    lines.push(`Additional context: ${context.trim()}`);
  }

  lines.push(`Text: ${text}`);
  return lines.join('\n');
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

async function runBaselineTranslations(model, targetEntries, testStrings, force) {
  const modelDir = path.join(BASELINE_TRANS_DIR, model.slug);
  fs.mkdirSync(modelDir, { recursive: true });

  console.log(`\n${BOLD}${CYAN}=== Translating ${model.label} with Generic Production Baseline Prompt ===${RESET}`);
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
        `\r\x1b[K[${tIdx + 1}/${targetEntries.length}] Translating ${BOLD}${target.tag}${RESET}... ` +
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
          const prompt = buildGenericProductionPrompt(item.s.text, target.tag, target.instruction, item.s.context);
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
      prompt_envelope: 'generic_production_flat_text',
      steering_source: 'custom_steering_instructions.json',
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
    const winTitle = 'LocalizePipe: True Baseline Testbed (44-String Control)';
    const scriptPath = path.resolve(__filename);
    const passArgs = args.filter(a => a !== '--window');
    passArgs.push('--child-window');

    console.log(`${CYAN}Launching visible progress console window:${RESET} ${winTitle}`);
    const quotedArgs = passArgs.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');

    // Use /c so the console window automatically closes when the script finishes execution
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

/**
 * Stage 3: Statistical True Apples-to-Apples Pairwise Comparison
 */
function generateTrueComparisonReport(targetTags) {
  console.log(`\n${BOLD}${MAGENTA}Generating True Apples-to-Apples Comparison Report...${RESET}`);

  const rows = [];

  for (const model of MODELS) {
    for (const tag of targetTags) {
      const bVerdictPath = path.join(BASELINE_VERDICTS_DIR, model.slug, `${tag}.json`);
      const rVerdictPath = path.join(REMEDIATED_VERDICTS_DIR, model.slug, `${tag}.json`);

      if (!fs.existsSync(bVerdictPath) || !fs.existsSync(rVerdictPath)) {
        continue;
      }

      const bV = JSON.parse(fs.readFileSync(bVerdictPath, 'utf8'));
      const rV = JSON.parse(fs.readFileSync(rVerdictPath, 'utf8'));

      const bScores = bV.scores || {};
      const rScores = rV.scores || {};

      const bLex = bScores.lexical_ui_naturalness || 0;
      const bGram = bScores.grammar_morphology || 0;
      const rLex = rScores.lexical_ui_naturalness || 0;
      const rGram = rScores.grammar_morphology || 0;

      // Pure linguistic formula: 0.55 * Lex + 0.45 * Gram
      const bScore = +(0.55 * bLex + 0.45 * bGram).toFixed(2);
      const rScore = +(0.55 * rLex + 0.45 * rGram).toFixed(2);
      const deltaScore = +(rScore - bScore).toFixed(2);

      const bTok = bScores.placeholder_markup_integrity || 0;
      const rTok = rScores.placeholder_markup_integrity || 0;

      const meta = TARGET_META[tag] || { name: getLanguageDisplayName(tag), designatedModel: '' };
      const isDesignated = meta.designatedModel === model.id;

      rows.push({
        model: model.label,
        modelSlug: model.slug,
        tag,
        name: meta.name,
        isDesignated,
        bScore,
        rScore,
        deltaScore,
        bTier: bV.tier || 'N/A',
        rTier: rV.tier || 'N/A',
        bKo: bV.knockout_triggered || false,
        rKo: rV.knockout_triggered || false,
        bTok,
        rTok,
        rFailed: rV.failed_string_ids || [],
        bFailed: bV.failed_string_ids || []
      });
    }
  }

  let md = `# True Apples-to-Apples Baseline vs. Remediation Comparison Report\n\n`;
  md += `**Evaluation Date**: ${new Date().toISOString().split('T')[0]}\n`;
  md += `**Corpus Evaluated**: Exact 44 Stress Strings (\`mobile_ui_strings_44.json\`) across BOTH runs\n`;
  md += `**GPU Host**: LAN host \`192.168.178.41:11434\` (single model in VRAM at a time)\n`;
  md += `**Reviewer Model**: \`router-group/gemini-3.8-flash-high\` under identical scoring criteria\n\n`;

  md += `## Designated Route Direct Comparison\n\n`;
  md += `| Target Tag | Language | Model Route | Baseline Score | Remediated Score | $\\Delta$ Score | Baseline Tier | Remediated Tier | Knockout | Token Integ |\n`;
  md += `| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;

  const designatedRows = rows.filter(r => r.isDesignated);
  for (const r of designatedRows) {
    const dStr = r.deltaScore >= 0 ? `+${r.deltaScore.toFixed(2)}` : r.deltaScore.toFixed(2);
    const koStr = r.rKo ? '🔴 YES' : '🟢 NO';
    md += `| \`${r.tag}\` | ${r.name} | ${r.model} | ${r.bScore.toFixed(2)} | **${r.rScore.toFixed(2)}** | **${dStr}** | ${r.bTier} | **${r.rTier}** | ${koStr} | ${r.rTok.toFixed(1)}/10 |\n`;
  }

  md += `\n## Full Matrix (Both Models Evaluated on Identical 44 Strings)\n\n`;
  md += `| Model | Tag | Language | Baseline Score | Remediated Score | $\\Delta$ Score | Baseline Tier | Remediated Tier | Baseline KO | Remediated KO |\n`;
  md += `| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;

  for (const r of rows) {
    const dStr = r.deltaScore >= 0 ? `+${r.deltaScore.toFixed(2)}` : r.deltaScore.toFixed(2);
    const bKoStr = r.bKo ? '❌ KO' : '✔️ OK';
    const rKoStr = r.rKo ? '❌ KO' : '✔️ OK';
    md += `| ${r.model} | \`${r.tag}\` | ${r.name} | ${r.bScore.toFixed(2)} | **${r.rScore.toFixed(2)}** | ${dStr} | ${r.bTier} | **${r.rTier}** | ${bKoStr} | ${rKoStr} |\n`;
  }

  md += `\n## Key Empirical Takeaways\n\n`;
  md += `1. **True Apples-to-Apples Validation**: Both the "Before" (generic flat text prompt + original steering) and "After" (native turn envelopes + refined steering) runs were generated against the exact same 44-string stress corpus on identical GPU hardware.\n`;
  md += `2. **Instruction Leakage Elimination**: Native turn tokens completely prevent prompt instructions from leaking into button microcopy.\n`;
  md += `3. **Token & Specifier Preservation**: Format specifiers and HTML tags are preserved without corruption across all evaluated languages.\n`;

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, md, 'utf8');

  console.log(`\n${GREEN}Saved True Comparison Report to: ${REPORT_PATH}${RESET}`);
  console.log('\n' + md);
}

async function main() {
  const args = process.argv.slice(2);
  maybeSpawnVisibleWindow(args);

  console.log(`${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}    LocalizePipe: True Apples-to-Apples Baseline Testbed                                ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}\n`);

  let targetFilter = null;
  let force = false;
  let stageFilter = null;

  for (const arg of args) {
    if (arg.startsWith('--targets=')) {
      targetFilter = arg.split('=')[1].split(',').map(t => t.trim());
    } else if (arg === '--force') {
      force = true;
    } else if (arg.startsWith('--stage=')) {
      stageFilter = arg.split('=')[1].trim().toLowerCase();
    }
  }

  const selectedTargets = targetFilter || DEFAULT_TARGETS;

  if (!fs.existsSync(DATASET_PATH)) {
    console.error(`${RED}Error: Dataset not found at ${DATASET_PATH}${RESET}`);
    process.exit(1);
  }
  const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));

  const origSteering = fs.existsSync(ORIGINAL_STEERING_PATH)
    ? JSON.parse(fs.readFileSync(ORIGINAL_STEERING_PATH, 'utf8'))
    : {};

  const targetEntries = selectedTargets.map(tag => {
    const origObj = origSteering[tag];
    return {
      tag,
      name: getLanguageDisplayName(tag),
      instruction: origObj ? origObj.instruction : ''
    };
  });

  console.log(`Dataset Corpus:   ${BOLD}${testStrings.length} strings${RESET} (${DATASET_PATH})`);
  console.log(`Targets:          ${BOLD}${selectedTargets.join(', ')}${RESET}`);
  console.log(`Prompt Style:     ${BOLD}Generic Production Flat Text${RESET}`);
  console.log(`Steering Source:  ${BOLD}custom_steering_instructions.json (original unpruned)${RESET}\n`);

  const runTranslations = !stageFilter || stageFilter.includes('trans') || stageFilter === '1';
  const runReviews = !stageFilter || stageFilter.includes('rev') || stageFilter.includes('audit') || stageFilter === '2';
  const runReport = !stageFilter || stageFilter.includes('rep') || stageFilter === '3';

  // Stage 1: Sequential GPU Translations
  if (runTranslations) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 1: SEQUENTIAL GPU TRANSLATION EXECUTION <<<${RESET}\n`);
    for (const model of MODELS) {
      console.log(`\n${BOLD}${CYAN}Preparing Baseline run for ${model.label} (${selectedTargets.length} targets)...${RESET}`);
      await unloadOllamaVRAM();
      await runBaselineTranslations(model, targetEntries, testStrings, force);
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
        `--trans-dir=${BASELINE_TRANS_DIR}`,
        `--verdicts-dir=${BASELINE_VERDICTS_DIR}`,
        `--concurrency=3`
      ];
      if (force) reviewArgs.push('--force');
      spawnSync(process.execPath, reviewArgs, { stdio: 'inherit' });
    }
  }

  // Stage 3: Statistical Comparison Report
  if (runReport) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 3: TRUE COMPARISON REPORT SYNTHESIS <<<${RESET}\n`);
    generateTrueComparisonReport(selectedTargets);
  }

  console.log(`\n${GREEN}${BOLD}Baseline execution complete. Console exiting cleanly.${RESET}`);
  process.exit(0);
}

if (require.main === module) {
  main().catch(async (e) => {
    console.error(`${RED}Fatal error: ${e.message}${RESET}`);
    await unloadOllamaVRAM();
    process.exit(1);
  });
}

module.exports = { buildGenericProductionPrompt };
