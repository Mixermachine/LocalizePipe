/**
 * LocalizePipe: Smoke Gate Evaluation Runner
 *
 * Runs the 6 critical commercial blocker languages (zh-TW, ar, he, hu, fi, uz-Latn)
 * across both TranslateGemma 12B and Index-Translate 9B using the extended 35-string corpus.
 *
 * Enforces:
 * - Hardened unified system context invariants
 * - Positive-only linguistic steering
 * - Robust post-generation output sanitization (stripping stray <think> tags and quotes)
 * - Automated Gemini 3.8 Flash audits
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

if (process.stdout._handle && process.stdout._handle.setBlocking) {
  process.stdout._handle.setBlocking(true);
}

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const DATASET_PATH = dataPath('dataset/mobile_ui_strings_44.json');
const INSTRUCTIONS_PATH = dataPath('dataset/custom_steering_instructions.json');
const TRANS_DIR = dataPath('smoke_translations');
const VERDICTS_DIR = dataPath('smoke_verdicts');
const BASELINE_VERDICTS_DIR = dataPath('verdicts');

const OLLAMA_HOST = process.env.OLLAMA_HOST || '192.168.178.41';
const OLLAMA_PORT = parseInt(process.env.OLLAMA_PORT || '11434', 10);
const CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 60000;
const MAX_STRING_RETRIES = 3;

// The 6 commercial blocker targets
const SMOKE_TARGETS = ['zh-TW', 'ar', 'he', 'hu', 'fi', 'uz-Latn'];

const MODELS = [
  { id: 'translategemma:12b', slug: 'translategemma-12b', label: 'TranslateGemma 12B' },
  { id: 'index-translate:9b', slug: 'index-translate-9b', label: 'Index-Translate 9B' }
];

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const GRAY = '\x1b[90m';

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
}

function normalizeTranslation(sourceText, translatedText) {
  if (!translatedText) return '';
  let cleaned = stripThink(translatedText);
  cleaned = cleaned.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (!sourceText.endsWith('.') && cleaned.endsWith('.')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  return cleaned;
}

function buildPrompt(model, text, targetName, targetTag, instruction, context) {
  const isIndex = model.toLowerCase().includes('index-translate');

  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.1f, %.2f, %d%%) in their original ASCII form.\n`;
  sys += `Preserve all XML/HTML/XLIFF markup tags (<b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) exactly around corresponding words.\n`;
  sys += `In ICU message patterns, preserve structural syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (context) sys += `Use additional context only to disambiguate the translation. Never echo or mention it in the output.\nAdditional context: ${context}\n`;
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  if (isIndex) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  return `${sys.trim()}\n\nText: ${text}`;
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
      keep_alive: '15m'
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
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`Failed to parse Ollama JSON: ${e.message}`));
          }
        } else {
          reject(new Error(`Ollama HTTP ${res.statusCode}: ${data}`));
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Ollama request timed out`));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function translateSingleString(item, targetName, targetTag, instruction, model) {
  const prompt = buildPrompt(model, item.text, targetName, targetTag, instruction, item.context);

  let lastError = null;
  for (let attempt = 1; attempt <= MAX_STRING_RETRIES; attempt++) {
    const start = Date.now();
    try {
      const response = await queryOllama(prompt, model);
      const latencyMs = Date.now() - start;
      const rawText = (response.response || '').replace(/[\r\n]+$/, '');
      const normalizedText = normalizeTranslation(item.text, rawText);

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
    error: lastError || 'Max retries exceeded'
  };
}

async function translateLanguage(testStrings, targetName, targetTag, instruction, model) {
  const results = new Array(testStrings.length);
  let currentIndex = 0;

  async function worker() {
    while (currentIndex < testStrings.length) {
      const idx = currentIndex++;
      const item = testStrings[idx];
      results[idx] = await translateSingleString(item, targetName, targetTag, instruction, model);
    }
  }

  const pool = Array.from({ length: Math.min(CONCURRENCY, testStrings.length) }, () => worker());
  await Promise.all(pool);
  return results;
}

function unloadOllamaVRAM() {
  return new Promise((resolve) => {
    const req = http.get({ hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/ps', timeout: 5000 }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', async () => {
        try {
          const parsed = JSON.parse(data);
          for (const m of (parsed.models || [])) {
            await new Promise(r => {
              const u = http.request({
                hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/generate', method: 'POST',
                headers: { 'Content-Type': 'application/json' }, timeout: 10000
              }, () => r());
              u.on('error', () => r());
              u.write(JSON.stringify({ model: m.name, keep_alive: 0 }));
              u.end();
            });
          }
        } catch {}
        resolve();
      });
    });
    req.on('error', () => resolve());
  });
}

async function main() {
  console.log(`\n${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}        LocalizePipe: Commercial Blocker Smoke Gate Evaluation (35 Strings)             ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}\n`);

  const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
  const instructionsMap = JSON.parse(fs.readFileSync(INSTRUCTIONS_PATH, 'utf8'));

  console.log(`Targets:       ${SMOKE_TARGETS.join(', ')} (6 commercial languages)`);
  console.log(`Test Corpus:   ${testStrings.length} strings (extended dataset)`);
  console.log(`Host:          http://${OLLAMA_HOST}:${OLLAMA_PORT}\n`);

  for (const model of MODELS) {
    const modelOutDir = path.join(TRANS_DIR, model.slug);
    fs.mkdirSync(modelOutDir, { recursive: true });
    // The review child is handed this path; do not rely on it to create its own parent.
    fs.mkdirSync(path.join(VERDICTS_DIR, model.slug), { recursive: true });

    await unloadOllamaVRAM();
    console.log(`\n${BOLD}${GREEN}>>> Translating Smoke Targets with ${model.label} <<<${RESET}`);

    for (const tag of SMOKE_TARGETS) {
      const entry = instructionsMap[tag];
      const targetName = entry ? entry.name : tag;
      const instruction = entry ? entry.instruction : '';
      const finalPath = path.join(modelOutDir, `${tag}.json`);

      process.stdout.write(`Translating ${BOLD}${tag}${RESET} (${targetName})... `);
      const start = Date.now();

      const results = await translateLanguage(testStrings, targetName, tag, instruction, model.id);
      const totalTokens = results.reduce((a, r) => a + r.eval_count, 0);
      const elapsedSec = ((Date.now() - start) / 1000).toFixed(1);

      const payload = {
        target_tag: tag,
        name: targetName,
        model: model.id,
        model_slug: model.slug,
        timestamp: new Date().toISOString(),
        total_latency_ms: Date.now() - start,
        total_tokens: totalTokens,
        translations: results
      };

      fs.writeFileSync(finalPath, JSON.stringify(payload, null, 2), 'utf8');
      console.log(`${GREEN}DONE${RESET} in ${elapsedSec}s (${totalTokens} tok)`);
    }

    await unloadOllamaVRAM();

    // Run subagent reviews for this model
    console.log(`\n${YELLOW}>>> Auditing ${model.label} via Gemini 3.8 Flash Subagents <<<${RESET}`);
    const scriptPath = path.join(__dirname, 'run_subagent_reviews.js');
    spawnSync(process.execPath, [
      scriptPath,
      `--eval-model=${model.id}`,
      `--targets=${SMOKE_TARGETS.join(',')}`,
      `--trans-dir=${TRANS_DIR}`,
      `--verdicts-dir=${VERDICTS_DIR}`,
      `--concurrency=3`
    ], { stdio: 'inherit' });
  }

  // Print Comparison Summary Table
  console.log(`\n${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}                        SMOKE GATE RESULTS SUMMARY TABLE                                ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}\n`);

  console.log(`Target      Language                  Model         Baseline Tier      Smoke Score  Smoke Tier     Verdict`);
  console.log(`-----------------------------------------------------------------------------------------------------------------`);

  for (const tag of SMOKE_TARGETS) {
    const entry = instructionsMap[tag];
    const name = entry ? entry.name : tag;

    for (const model of MODELS) {
      const baseFile = path.join(BASELINE_VERDICTS_DIR, model.slug, `${tag}.json`);
      const smokeFile = path.join(VERDICTS_DIR, model.slug, `${tag}.json`);

      const b = fs.existsSync(baseFile) ? JSON.parse(fs.readFileSync(baseFile, 'utf8')) : null;
      const s = fs.existsSync(smokeFile) ? JSON.parse(fs.readFileSync(smokeFile, 'utf8')) : null;

      const baseTier = b ? b.tier : 'N/A';
      const baseScore = b ? b.overall_score.toFixed(2) : '-';
      const smokeTier = s ? s.tier : 'PENDING';
      const smokeScore = s ? s.overall_score.toFixed(2) : '-';

      let verdict = 'Pending';
      if (s) {
        if (s.tier === 'EXCELLENT' || s.tier === 'GOOD') {
          verdict = `${GREEN}PASS (GATE CLEARED)${RESET}`;
        } else if (s.tier === 'ACCEPTABLE') {
          verdict = `${YELLOW}ACCEPTABLE${RESET}`;
        } else {
          verdict = `${RED}NOT_RECOMMENDED${RESET}`;
        }
      }

      console.log(
        tag.padEnd(12) +
        name.padEnd(26) +
        model.label.padEnd(14) +
        `${baseTier} (${baseScore})`.padEnd(19) +
        smokeScore.padEnd(13) +
        smokeTier.padEnd(15) +
        verdict
      );
    }
    console.log(`-`.repeat(113));
  }
}

main().catch(async (e) => {
  console.error(`${RED}Fatal smoke gate error: ${e.message}${RESET}`);
  await unloadOllamaVRAM();
  process.exit(1);
});
