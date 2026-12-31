#!/usr/bin/env node

/**
 * Phase A: Ollama Translation Runner Script
 *
 * Translates mobile UI test strings (25 items) for supported languages
 * using local TranslateGemma or Index-Translate via Ollama.
 *
 * Features:
 *   - Model-namespaced output: eval/translations/<model_slug>/<target_tag>.json
 *   - Strict single-model VRAM exclusivity: automatically unloads running models
 *     before starting and cleans up VRAM upon completion.
 *   - Concurrency: 3 in-flight single-string requests (saturates 2 GPU slots + 1 staged).
 *   - Model-tailored prompting: LocalizePipe format for TranslateGemma, canonical
 *     instTrans with hard/soft constraints for Index-Translate.
 *
 * Usage:
 *   node eval/scripts/run_ollama_translations.js --model=translategemma:27b
 *   node eval/scripts/run_ollama_translations.js --model=translategemma:27b --target=cnr-Latn
 *   node eval/scripts/run_ollama_translations.js --model=index-translate:9b --target=uz-Latn
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

if (process.stdout._handle && process.stdout._handle.setBlocking) {
  process.stdout._handle.setBlocking(true);
}

// Configuration
let OLLAMA_HOST = process.env.OLLAMA_HOST || 'localhost';
let OLLAMA_PORT = parseInt(process.env.OLLAMA_PORT || '11434', 10);
const DEFAULT_MODEL = 'translategemma:27b';
const CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 240000;
const MAX_STRING_RETRIES = 3;

const DATASET_PATH = path.resolve(__dirname, '../../eval/dataset/mobile_ui_strings_25.json');
const TARGETS_PATH = path.resolve(__dirname, '../../eval/dataset/all_supported_targets.json');
const BASE_OUTPUT_DIR = path.resolve(__dirname, '../../eval/translations');

// ANSI Color Helpers
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const GRAY = '\x1b[90m';

// Format model slug for directory naming
function getModelSlug(model) {
  let name = model.split('/').pop().split(':')[0];
  if (model.includes(':')) {
    const tag = model.split(':').pop();
    if (tag && tag !== 'latest') {
      name += `-${tag}`;
    }
  }
  return name.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-');
}

// Parse CLI flags
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    target: null,
    force: false,
    dryRun: false,
    reverse: false,
    model: DEFAULT_MODEL,
    concurrency: CONCURRENCY,
    limit: null,
    host: OLLAMA_HOST,
    port: OLLAMA_PORT
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--reverse') {
      options.reverse = true;
    } else if (arg.startsWith('--host=')) {
      options.host = arg.split('=')[1].trim();
    } else if (arg === '--host' && i + 1 < args.length) {
      options.host = args[++i].trim();
    } else if (arg.startsWith('--ollama-host=')) {
      options.host = arg.split('=')[1].trim();
    } else if (arg === '--ollama-host' && i + 1 < args.length) {
      options.host = args[++i].trim();
    } else if (arg.startsWith('--port=')) {
      options.port = parseInt(arg.split('=')[1].trim(), 10) || OLLAMA_PORT;
    } else if (arg === '--port' && i + 1 < args.length) {
      options.port = parseInt(args[++i].trim(), 10) || OLLAMA_PORT;
    } else if (arg.startsWith('--target=')) {
      options.target = arg.split('=')[1].trim();
    } else if (arg === '--target' && i + 1 < args.length) {
      options.target = args[++i].trim();
    } else if (arg.startsWith('--targets=')) {
      options.targets = arg.split('=')[1].trim().split(',').map(s => s.trim()).filter(Boolean);
    } else if (arg === '--targets' && i + 1 < args.length) {
      options.targets = args[++i].trim().split(',').map(s => s.trim()).filter(Boolean);
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg.startsWith('--model=')) {
      options.model = arg.split('=')[1].trim();
    } else if (arg === '--model' && i + 1 < args.length) {
      options.model = args[++i].trim();
    } else if (arg.startsWith('--concurrency=')) {
      options.concurrency = parseInt(arg.split('=')[1].trim(), 10) || CONCURRENCY;
    } else if (arg === '--concurrency' && i + 1 < args.length) {
      options.concurrency = parseInt(args[++i].trim(), 10) || CONCURRENCY;
    } else if (arg.startsWith('--limit=')) {
      options.limit = parseInt(arg.split('=')[1].trim(), 10);
    } else if (arg === '--limit' && i + 1 < args.length) {
      options.limit = parseInt(args[++i].trim(), 10);
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage: node run_ollama_translations.js [options]

Options:
  --model=<model>       Ollama model tag (default: translategemma:27b)
  --target=<tag>        Run single target (e.g. cnr-Latn, uz-Latn, de, ja)
  --force               Re-run and overwrite existing translation files
  --dry-run             Show targets without executing translations
  --concurrency=<num>   In-flight worker pool size (default: 3)
  --limit=<num>         Limit total languages processed (for batch smoke tests)
  -h, --help            Show this help message
`);
      process.exit(0);
    }
  }

  if (options.host) OLLAMA_HOST = options.host;
  if (options.port) OLLAMA_PORT = options.port;

  return options;
}

// Ollama VRAM Management: Query active models
async function getRunningOllamaModels() {
  return new Promise((resolve) => {
    const req = http.get({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/ps',
      timeout: 5000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve((parsed.models || []).map(m => m.name));
        } catch {
          resolve([]);
        }
      });
    });
    req.on('error', () => resolve([]));
  });
}

// Ollama VRAM Management: Explicitly evict a model
async function unloadOllamaModel(modelName) {
  return new Promise((resolve) => {
    const payload = JSON.stringify({
      model: modelName,
      keep_alive: 0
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
      timeout: 10000
    }, (res) => {
      res.on('data', () => {});
      res.on('end', () => resolve(true));
    });
    req.on('error', () => resolve(false));
    req.write(payload);
    req.end();
  });
}

// Enforce single-model VRAM exclusivity
async function ensureSingleModelVram(targetModel) {
  const running = await getRunningOllamaModels();
  for (const m of running) {
    if (m !== targetModel && m !== `${targetModel}:latest`) {
      process.stdout.write(`${YELLOW}Unloading prior model '${m}' from VRAM... ${RESET}`);
      await unloadOllamaModel(m);
      console.log(`${GREEN}unloaded.${RESET}`);
    }
  }
}

// Resolve human-readable language display name for models like Index-Translate
function getTargetDisplayName(targetTag) {
  const customNames = {
    'cnr': 'Montenegrin',
    'cnr-Latn': 'Montenegrin (Latin)',
    'cnr-Cyrl': 'Montenegrin (Cyrillic)',
    'uz-Latn': 'Uzbek (Latin)',
    'tk-Latn': 'Turkmen (Latin)',
    'sr-Latn': 'Serbian (Latin)',
    'sr-Cyrl': 'Serbian (Cyrillic)',
    'ku-Latn': 'Kurdish (Latin)',
    'zh-CN': 'Simplified Chinese',
    'zh-TW': 'Traditional Chinese',
    'crh-Latn': 'Crimean Tatar (Latin)',
    'bjn-Latn': 'Banjarese (Latin)',
    'bjn-Arab': 'Banjarese (Arabic)',
    'bm-Latn': 'Bambara (Latin)',
    'bm-Nkoo': "Bambara (N'Ko)",
    'iu-Latn': 'Inuktitut (Latin)',
    'iu-Cans': 'Inuktitut (Syllabics)',
    'sd-Arab': 'Sindhi (Arabic)',
    'sd-Deva': 'Sindhi (Devanagari)'
  };
  if (customNames[targetTag]) return customNames[targetTag];
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'language' });
    return dn.of(targetTag) || targetTag;
  } catch {
    return targetTag;
  }
}

// Model-tailored prompt builder
function buildPromptForModel(model, baseText, sourceLangCode, targetTag, gemmaCode, translationContext) {
  const isIndexTranslate = model.toLowerCase().includes('index-translate');

  if (isIndexTranslate) {
    const targetName = getTargetDisplayName(targetTag);
    // ChatML prompt with pre-closed empty think block instantly bypasses Qwen reasoning monologue!
    const contextLine = translationContext && translationContext.trim()
      ? `\nUse additional context only to disambiguate the translation. Do not mention it in output: ${translationContext.trim()}`
      : '';

    return `<|im_start|>system\nYou are a professional mobile UI translation engine. Return only the translated text.\nCRITICAL: Keep all variable placeholders and tags EXACTLY identical to the source text. Do not add numbers or convert %s to %1$s, and do not change %.1f to %1$.1f. Keep XML/HTML tags exact.<|im_end|>\n<|im_start|>user\nTranslate from English to ${targetName}:${contextLine}\nText: ${baseText}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  // Standard LocalizePipe prompt for TranslateGemma
  const normalizedContext = translationContext && translationContext.trim().length > 0
    ? translationContext.trim()
    : null;

  const lines = [
    `Translate from ${sourceLangCode} to ${gemmaCode}.`,
    'Return only translated text.',
    'Preserve placeholders exactly (e.g. %1$s, %d, {name}).',
    'Preserve XML tags exactly.'
  ];

  if (normalizedContext) {
    lines.push('Use additional context only to disambiguate the translation. Do not mention it in the output.');
    lines.push(`Additional context: ${normalizedContext}`);
  }

  lines.push(`Text: ${baseText}`);
  return lines.join('\n');
}

// Drop <think>...</think> block if emitted by reasoning models
function stripThink(text) {
  if (text.includes('</think>')) {
    text = text.split('</think>')[1];
  }
  return text.replace(/^<think>[\s\S]*?<\/think>/i, '').trim();
}

// Exact replica of LocalAiTranslationService.kt:alignTrailingPeriodToSource
function alignTrailingPeriodToSource(baseText, translatedText, removeAddedTrailingPeriod = true) {
  if (!removeAddedTrailingPeriod) return translatedText;

  const baseTrimmed = baseText.trimEnd();
  if (baseTrimmed.endsWith('.')) {
    return translatedText;
  }

  const translatedTrimmed = translatedText.trimEnd();
  if (!translatedTrimmed.endsWith('.') || translatedTrimmed.endsWith('...')) {
    return translatedText;
  }

  const trailingWhitespace = translatedText.substring(translatedTrimmed.length);
  return translatedTrimmed.slice(0, -1) + trailingWhitespace;
}

// Exact replica of LocalAiTranslationService.kt:normalizeEdgeEllipsisToSource
function normalizeEdgeEllipsisToSource(baseText, translatedText) {
  let normalizedText = translatedText;
  const baseTrimmed = baseText.trim();
  if (baseTrimmed.startsWith('...') || baseTrimmed.endsWith('...')) {
    return translatedText;
  }

  if (baseTrimmed.startsWith('…')) {
    const firstNonWs = normalizedText.search(/\S/);
    const leadingWhitespaceLength = firstNonWs === -1 ? normalizedText.length : firstNonWs;
    const content = normalizedText.substring(leadingWhitespaceLength);
    if (content.startsWith('...')) {
      normalizedText = normalizedText.substring(0, leadingWhitespaceLength) + '…' + content.slice(3);
    }
  }

  if (baseTrimmed.endsWith('…')) {
    const translatedTrimmedEnd = normalizedText.trimEnd();
    if (translatedTrimmedEnd.endsWith('...')) {
      const trailingWhitespace = normalizedText.substring(translatedTrimmedEnd.length);
      normalizedText = translatedTrimmedEnd.slice(0, -3) + '…' + trailingWhitespace;
    }
  }

  return normalizedText;
}

// Composite normalization
function normalizeTranslationToSource(baseText, translatedText, removeAddedTrailingPeriod = true) {
  const periodAligned = alignTrailingPeriodToSource(baseText, translatedText, removeAddedTrailingPeriod);
  return normalizeEdgeEllipsisToSource(baseText, periodAligned);
}

// HTTP request to Ollama with optional token streaming
function queryOllama(prompt, model, onToken) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: model,
      stream: true,
      prompt: prompt,
      options: {
        temperature: 0.0,
        num_predict: 256,
        num_ctx: 2048,
        stop: ["<|im_end|>", "<|im_start|>"]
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
      timeout: REQUEST_TIMEOUT_MS
    }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        let errData = '';
        res.on('data', chunk => { errData += chunk; });
        res.on('end', () => {
          reject(new Error(`Ollama HTTP ${res.statusCode}: ${errData}`));
        });
        return;
      }

      let lineBuffer = '';
      let fullResponse = '';
      let finalMeta = null;

      res.on('data', chunk => {
        lineBuffer += chunk.toString('utf8');
        let newlineIdx;
        while ((newlineIdx = lineBuffer.indexOf('\n')) !== -1) {
          const line = lineBuffer.slice(0, newlineIdx).trim();
          lineBuffer = lineBuffer.slice(newlineIdx + 1);
          if (!line) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed.response) {
              fullResponse += parsed.response;
              if (onToken) onToken(1);
            }
            if (parsed.done) {
              finalMeta = parsed;
            }
          } catch (e) {
            // ignore non-json line fragments
          }
        }
      });

      res.on('end', () => {
        if (lineBuffer.trim()) {
          try {
            const parsed = JSON.parse(lineBuffer.trim());
            if (parsed.response) {
              fullResponse += parsed.response;
              if (onToken) onToken(1);
            }
            if (parsed.done) finalMeta = parsed;
          } catch (e) {}
        }

        resolve({
          response: fullResponse,
          eval_count: finalMeta && finalMeta.eval_count ? finalMeta.eval_count : (fullResponse.length > 0 ? Math.ceil(fullResponse.length / 4) : 0),
          eval_duration: finalMeta ? finalMeta.eval_duration : 0,
          total_duration: finalMeta ? finalMeta.total_duration : 0
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Ollama request timed out after ${REQUEST_TIMEOUT_MS}ms`));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.write(payload);
    req.end();
  });
}

// Pre-flight check: Verify Ollama server and model
async function checkOllama(model, silent = false) {
  return new Promise((resolve) => {
    const req = http.get({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/tags',
      timeout: 5000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          const models = (parsed.models || []).map(m => m.name);
          const found = models.some(m => m === model || m === `${model}:latest` || m.startsWith(`${model}`));
          if (!found) {
            if (!silent) {
              console.error(`${RED}ERROR: Model '${model}' not found in Ollama at http://${OLLAMA_HOST}:${OLLAMA_PORT}!${RESET}`);
              console.error(`Available models: ${models.join(', ') || 'none'}`);
            }
            resolve(false);
          } else {
            resolve(true);
          }
        } catch {
          resolve(false);
        }
      });
    });

    req.on('error', (err) => {
      if (!silent) {
        console.error(`${RED}ERROR: Could not connect to Ollama at http://${OLLAMA_HOST}:${OLLAMA_PORT} (${err.message})${RESET}`);
      }
      resolve(false);
    });
  });
}

// Translate a single string with retry
async function translateSingleString(item, sourceLangCode, targetTag, targetGemmaCode, model, onToken) {
  const prompt = buildPromptForModel(model, item.text, sourceLangCode, targetTag, targetGemmaCode, item.context);

  let lastError = null;
  for (let attempt = 1; attempt <= MAX_STRING_RETRIES; attempt++) {
    const start = Date.now();
    try {
      const response = await queryOllama(prompt, model, onToken);
      const latencyMs = Date.now() - start;
      const rawText = stripThink((response.response || '').replace(/[\r\n]+$/, ''));
      const normalizedText = normalizeTranslationToSource(item.text, rawText, true);

      return {
        id: item.id,
        source_text: item.text,
        context: item.context,
        dimension: item.dimension,
        expected_placeholders: item.expected_placeholders || null,
        expected_tags: item.expected_tags || null,
        raw_translation: rawText,
        normalized_translation: normalizedText,
        latency_ms: latencyMs,
        eval_count: response.eval_count || 0,
        eval_duration: response.eval_duration || 0,
        error: null
      };
    } catch (err) {
      lastError = err.message;
      if (attempt < MAX_STRING_RETRIES) {
        await new Promise(r => setTimeout(r, 1000 * attempt));
      }
    }
  }

  return {
    id: item.id,
    source_text: item.text,
    context: item.context,
    dimension: item.dimension,
    raw_translation: null,
    normalized_translation: null,
    latency_ms: 0,
    eval_count: 0,
    eval_duration: 0,
    error: lastError || 'Max retries exceeded'
  };
}

// Worker pool to translate 25 strings for one language with strict concurrency
async function translateLanguageStrings(testStrings, sourceLangCode, targetTag, targetGemmaCode, model, concurrency, progressCallbacks) {
  const results = new Array(testStrings.length);
  let currentIndex = 0;

  async function worker() {
    while (currentIndex < testStrings.length) {
      const idx = currentIndex++;
      const item = testStrings[idx];
      results[idx] = await translateSingleString(
        item,
        sourceLangCode,
        targetTag,
        targetGemmaCode,
        model,
        progressCallbacks ? progressCallbacks.onToken : null
      );
      if (progressCallbacks && progressCallbacks.onStringDone) {
        progressCallbacks.onStringDone();
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, testStrings.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// Main execution routine
async function main() {
  const opts = parseArgs();
  const modelSlug = getModelSlug(opts.model);
  const outputDir = path.join(BASE_OUTPUT_DIR, modelSlug);

  // Load test dataset
  if (!fs.existsSync(DATASET_PATH)) {
    console.error(`${RED}Missing dataset file: ${DATASET_PATH}${RESET}`);
    process.exit(1);
  }
  const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));

  // Load target languages
  if (!fs.existsSync(TARGETS_PATH)) {
    console.error(`${RED}Missing targets file: ${TARGETS_PATH}${RESET}`);
    process.exit(1);
  }
  let allTargets = JSON.parse(fs.readFileSync(TARGETS_PATH, 'utf8'));

  // Filter if --target specified (prioritize exact tag match before gemmaCode match)
  if (opts.targets && opts.targets.length > 0) {
    const requested = new Set(opts.targets);
    allTargets = allTargets.filter(t => requested.has(t.tag));
  } else if (opts.target) {
    const exactMatches = allTargets.filter(t => t.tag.toLowerCase() === opts.target.toLowerCase());
    if (exactMatches.length > 0) {
      allTargets = exactMatches;
    } else {
      const gemmaMatches = allTargets.filter(t => t.gemmaCode.toLowerCase() === opts.target.toLowerCase());
      allTargets = gemmaMatches.length > 0 ? gemmaMatches : [{ tag: opts.target, gemmaCode: opts.target }];
    }
  }

  // Deduplicate by tag to ensure 1 file per tag
  const seenTags = new Set();
  let targetQueue = [];
  for (const t of allTargets) {
    if (!seenTags.has(t.tag)) {
      seenTags.add(t.tag);
      targetQueue.push(t);
    }
  }

  if (opts.limit && opts.limit > 0) {
    targetQueue = targetQueue.slice(0, opts.limit);
  }

  // Check existing files unless --force
  fs.mkdirSync(outputDir, { recursive: true });
  let pendingTargets = opts.force
    ? targetQueue
    : targetQueue.filter(t => !fs.existsSync(path.join(outputDir, `${t.tag}.json`)));

  if (opts.reverse) {
    pendingTargets = pendingTargets.slice().reverse();
  }

  console.log(`${BOLD}${CYAN}=== LocalizePipe: Multi-Model Translation Runner (Phase A) ===${RESET}`);
  console.log(`Model:            ${BOLD}${opts.model}${RESET} (slug: ${modelSlug})`);
  console.log(`Concurrency:      ${opts.concurrency} in-flight string requests`);
  console.log(`Test Corpus:      ${testStrings.length} strings`);
  console.log(`Total Targets:    ${targetQueue.length} (${pendingTargets.length} pending, ${targetQueue.length - pendingTargets.length} already done)`);
  console.log(`Output Directory: ${outputDir}\n`);

  if (opts.dryRun) {
    console.log(`${YELLOW}Dry-run mode. Pending targets:${RESET}`);
    for (const t of pendingTargets) {
      console.log(`  - ${t.tag} (gemma: ${t.gemmaCode})`);
    }
    return;
  }

  if (pendingTargets.length === 0) {
    console.log(`${GREEN}All targets already translated for ${opts.model}. Use --force to re-run.${RESET}`);
    return;
  }

  // Pre-flight check with auto-wait if server is paused/offline
  let warned = false;
  while (true) {
    const ready = await checkOllama(opts.model, warned);
    if (ready) {
      if (warned) console.log(`\n${GREEN}Ollama GPU server is back online! Resuming translations...${RESET}\n`);
      break;
    }
    if (!warned) {
      console.log(`\n${YELLOW}[GPU PAUSED] Ollama server at http://${OLLAMA_HOST}:${OLLAMA_PORT} is unreachable or offline.${RESET}`);
      console.log(`${YELLOW}Waiting for GPU server to resume... (will poll every 10s)${RESET}`);
      warned = true;
    }
    await new Promise(r => setTimeout(r, 10000));
  }

  // Enforce single-model VRAM exclusivity: evict other models before starting
  await ensureSingleModelVram(opts.model);

  // Setup graceful cleanup on interruption
  process.on('SIGINT', async () => {
    console.log(`\n${YELLOW}Interrupt received, evicting '${opts.model}' from VRAM...${RESET}`);
    await unloadOllamaModel(opts.model);
    process.exit(0);
  });

  let completedCount = 0;
  let failedCount = 0;
  const overallStart = Date.now();

  for (let i = 0; i < pendingTargets.length; i++) {
    const target = pendingTargets[i];
    const targetTag = target.tag;
    const gemmaCode = target.gemmaCode;
    const progressPrefix = `[${i + 1}/${pendingTargets.length}]`;
    const finalDestPath = path.join(outputDir, `${targetTag}.json`);

    if (!opts.force && fs.existsSync(finalDestPath)) {
      console.log(`${CYAN}${progressPrefix}${RESET} ${BOLD}${targetTag}${RESET} already completed by another runner. ${GRAY}[skip]${RESET}`);
      continue;
    }

    const langStart = Date.now();
    let completedStrings = 0;
    let liveTokens = 0;
    const tokenTimestamps = [];
    let maxVisibleWidth = 0;

    function onToken(count = 1) {
      liveTokens += count;
      tokenTimestamps.push(Date.now());
    }

    function onStringDone() {
      completedStrings++;
    }

    function renderStatus(isDone = false, errorMsg = null) {
      const elapsedTotalSec = Math.max(0.1, (Date.now() - langStart) / 1000);

      if (isDone) {
        const finalSpeed = (liveTokens / elapsedTotalSec).toFixed(1);
        const doneLine = `${CYAN}${progressPrefix}${RESET} Translating ${BOLD}${targetTag}${RESET} (code: ${gemmaCode})... ${GREEN}DONE${RESET} in ${elapsedTotalSec.toFixed(1)}s (${liveTokens} tok, ${finalSpeed} tok/s)`;
        const clearPad = ' '.repeat(Math.max(0, maxVisibleWidth - 65));
        process.stdout.write(`\r\x1b[K${doneLine}${clearPad}\n`);
        return;
      }

      if (errorMsg) {
        const errLine = `${CYAN}${progressPrefix}${RESET} Translating ${BOLD}${targetTag}${RESET} (code: ${gemmaCode})... ${RED}FAILED (${errorMsg})${RESET}`;
        const clearPad = ' '.repeat(Math.max(0, maxVisibleWidth - 65));
        process.stdout.write(`\r\x1b[K${errLine}${clearPad}\n`);
        return;
      }

      // Rolling window over last 3 seconds for instantaneous tok/s
      const now = Date.now();
      const cutoff = now - 3000;
      while (tokenTimestamps.length > 0 && tokenTimestamps[0] < cutoff) {
        tokenTimestamps.shift();
      }
      const windowTokens = tokenTimestamps.length;
      const windowSpan = Math.min(3.0, Math.max(0.5, (now - langStart) / 1000));
      const rollingSpeed = (windowTokens / windowSpan).toFixed(1);

      const statusMsg = `[${completedStrings}/${testStrings.length} strings | ${Math.round(elapsedTotalSec)}s | ~${rollingSpeed} tok/s]`;
      const currentPlain = `[${i + 1}/${pendingTargets.length}] Translating ${targetTag} (code: ${gemmaCode})... ${statusMsg}`;
      maxVisibleWidth = Math.max(maxVisibleWidth, currentPlain.length);

      const statusLine = `${CYAN}${progressPrefix}${RESET} Translating ${BOLD}${targetTag}${RESET} (code: ${gemmaCode})... ${YELLOW}${statusMsg}${RESET}`;
      process.stdout.write(`\r\x1b[K${statusLine}`);
    }

    // Initial render and 300ms continuous live status ticker
    renderStatus();
    const statusTicker = setInterval(() => {
      renderStatus();
    }, 300);

    try {
      const stringResults = await translateLanguageStrings(
        testStrings,
        'eng_Latn',
        targetTag,
        gemmaCode,
        opts.model,
        opts.concurrency,
        { onToken, onStringDone }
      );
      clearInterval(statusTicker);

      const hasErrors = stringResults.some(r => r.error !== null);
      if (hasErrors) {
        const errorCount = stringResults.filter(r => r.error !== null).length;
        renderStatus(false, `${errorCount}/${testStrings.length} strings errored`);
        failedCount++;
        continue;
      }

      const totalLangLatencyMs = Date.now() - langStart;
      const reportedTokens = stringResults.reduce((acc, r) => acc + r.eval_count, 0);
      liveTokens = reportedTokens > 0 ? reportedTokens : liveTokens;
      const avgSpeed = (liveTokens / (totalLangLatencyMs / 1000)).toFixed(1);

      const payload = {
        target_tag: targetTag,
        gemma_code: gemmaCode,
        source_code: 'eng_Latn',
        model: opts.model,
        model_slug: modelSlug,
        timestamp: new Date().toISOString(),
        total_latency_ms: totalLangLatencyMs,
        total_tokens: liveTokens,
        tokens_per_second: parseFloat(avgSpeed),
        translations: stringResults
      };

      // Atomic write: write to .tmp then rename to .json
      const tmpPath = path.join(outputDir, `${targetTag}.json.tmp`);
      const finalPath = path.join(outputDir, `${targetTag}.json`);

      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpPath, finalPath);

      renderStatus(true);
      completedCount++;
    } catch (err) {
      clearInterval(statusTicker);
      renderStatus(false, err.message);
      failedCount++;
    }
  }

  // Post-flight VRAM cleanup: evict model immediately on completion
  process.stdout.write(`Cleaning up: unloading '${opts.model}' from VRAM... `);
  await unloadOllamaModel(opts.model);
  console.log(`${GREEN}done.${RESET}`);

  const elapsedSec = ((Date.now() - overallStart) / 1000).toFixed(1);
  console.log(`\n${BOLD}=== Phase A Completed in ${elapsedSec}s ===${RESET}`);
  console.log(`Model:     ${BOLD}${opts.model}${RESET} (${modelSlug})`);
  console.log(`Completed: ${GREEN}${completedCount}${RESET}`);
  if (failedCount > 0) {
    console.log(`Failed:    ${RED}${failedCount}${RESET}`);
  }
}

main().catch(async (err) => {
  console.error(`${RED}Fatal error: ${err.stack || err.message}${RESET}`);
  process.exit(1);
});
