#!/usr/bin/env node
/**
 * LocalizePipe: Overnight Unattended Benchmark Orchestrator
 *
 * Fully autonomous multi-model evaluation pipeline:
 * 1. Wave 1: 37 Core & Multi-Script / Nuanced Targets across all 4 models:
 *      - translategemma:12b (concurrency = 4) [NEW: Lightweight Duo]
 *      - index-translate:9b (concurrency = 4) [Lightweight Duo]
 *      - translategemma:27b (concurrency = 4) [Production Heavyweight]
 *      - index-translate:35b (concurrency = 3) [MoE Heavyweight]
 *    Subagent review (gemini-3.8-flash-high) runs immediately after each model.
 *    Generates lightweight duo synergy comparison report.
 *
 * 2. Wave 2: Complete Global Catalog (all remaining 194 targets):
 *      - translategemma:12b
 *      - index-translate:9b
 *      - translategemma:27b
 *      - index-translate:35b
 *    Final comparative report generated.
 *
 * Guarantees:
 * - Unattended, error-tolerant: never halts on single-target or transient failure.
 * - Single LLM in VRAM at any time (strict pre-flight and cleanup eviction).
 * - Instant resume: skips targets already translated or reviewed.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const http = require('http');

if (process.stdout._handle && process.stdout._handle.setBlocking) {
  process.stdout._handle.setBlocking(true);
}

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const TARGETS_CATALOG = dataPath('dataset/all_supported_targets.json');

// Configuration
let OLLAMA_HOST = process.env.OLLAMA_HOST || '192.168.178.41';
let OLLAMA_PORT = parseInt(process.env.OLLAMA_PORT || '11434', 10);

// Colors
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const GRAY = '\x1b[90m';

// Wave 1: 37 Core & Multi-Script Nuanced Targets
const WAVE_1_TARGETS = [
  // Multi-script / Ambiguous / Dialect-sensitive targets
  'cnr-Latn', 'cnr-Cyrl', 'uz-Latn', 'sr-Latn', 'sr-Cyrl', 'tk-Latn', 'ku-Latn',
  'zh-CN', 'zh-TW', 'ber-Latn', 'crh-Latn', 'bjn-Latn', 'bjn-Arab', 'bm-Latn',
  'bm-Nkoo', 'sd-Arab', 'sd-Deva', 'iu-Latn', 'iu-Cans',
  // Commercial Top-Tier Global App Targets
  'de', 'fr', 'es', 'it', 'pt-BR', 'pt-PT', 'ru', 'uk', 'pl', 'nl', 'tr',
  'ja', 'ko', 'hi', 'ar', 'id', 'vi', 'th'
];

const MODELS = [
  { id: 'translategemma:12b', slug: 'translategemma-12b', concurrency: 4, label: 'TranslateGemma 12B' },
  { id: 'index-translate:9b', slug: 'index-translate-9b', concurrency: 4, label: 'Index-Translate 9B' },
  { id: 'translategemma:27b', slug: 'translategemma-27b', concurrency: 3, label: 'TranslateGemma 27B' },
  { id: 'index-translate:35b', slug: 'index-translate-35b', concurrency: 3, label: 'Index-Translate 35B' }
];

// Parse CLI flags for host override if given
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--host=')) OLLAMA_HOST = arg.split('=')[1].trim();
  if (arg.startsWith('--port=')) OLLAMA_PORT = parseInt(arg.split('=')[1].trim(), 10);
}

// Unload all models from Ollama VRAM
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
                uRes.on('end', () => resUnload());
              });
              uReq.on('error', () => resUnload());
              uReq.write(JSON.stringify({ model: m, keep_alive: 0 }));
              uReq.end();
            });
            console.log('done.');
          }
        } catch {}
        resolve();
      });
    });
    req.on('error', () => resolve());
  });
}

function runScript(scriptRelativePath, args) {
  const fullPath = path.join(__dirname, scriptRelativePath);
  const start = Date.now();
  console.log(`\n${CYAN}>>> Spawning: node ${scriptRelativePath} ${args.join(' ')}${RESET}`);

  const res = spawnSync(process.execPath, [fullPath, ...args], {
    stdio: 'inherit',
    env: process.env
  });

  const durationSec = ((Date.now() - start) / 1000).toFixed(1);
  if (res.status === 0) {
    console.log(`${GREEN}<<< Completed successfully in ${durationSec}s${RESET}\n`);
    return true;
  } else {
    console.log(`${RED}<<< Exited with code ${res.status} after ${durationSec}s${RESET}\n`);
    return false;
  }
}

function launchSubagentReviewWindow(modelCfg, targetTags) {
  const targetsArg = `--targets=${targetTags.join(',')}`;
  const scriptPath = path.join(__dirname, 'run_subagent_reviews.js');
  const projectRoot = path.resolve(__dirname, '../..');
  const winTitle = `LocalizePipe: Gemini Review Subagents (${modelCfg.slug})`;

  console.log(`\n${BOLD}${YELLOW}>>> LAUNCHING ASYNC GEMINI REVIEWS FOR ${modelCfg.label} IN SEPARATE WINDOW <<<${RESET}`);

  const psCmd = `Start-Process cmd.exe -ArgumentList '/c title ${winTitle} && node "${scriptPath}" --eval-model=${modelCfg.id} ${targetsArg} --concurrency=3' -WorkingDirectory '${projectRoot}'`;
  spawnSync('powershell', ['-Command', psCmd]);
}

async function waitForVerdicts(modelCfg, targetTags) {
  const verdictsDir = dataPath('verdicts'), modelCfg.slug);
  const pending = targetTags.filter(t => !fs.existsSync(path.join(verdictsDir, `${t}.json`)));
  if (pending.length === 0) {
    console.log(`${GREEN}All ${targetTags.length} reviews already complete for ${modelCfg.label}!${RESET}`);
    return;
  }

  process.stdout.write(`Waiting for background Gemini reviews for ${BOLD}${modelCfg.label}${RESET}... `);
  while (true) {
    const remaining = targetTags.filter(t => !fs.existsSync(path.join(verdictsDir, `${t}.json`)));
    if (remaining.length === 0) {
      console.log(`${GREEN}DONE! (${targetTags.length}/${targetTags.length} verdicts)${RESET}`);
      break;
    }
    await new Promise(r => setTimeout(r, 5000));
  }
}

async function runModelBatch(modelCfg, targetTags, batchLabel, asyncReviews = false) {
  console.log(`\n${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}   [${batchLabel}] Model: ${modelCfg.label} (${targetTags.length} targets)   ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}\n`);

  // 1. Strict pre-flight VRAM eviction
  await unloadOllamaVRAM();

  // 2. Phase A: Translations
  const targetsArg = `--targets=${targetTags.join(',')}`;
  const transArgs = [
    `--host=${OLLAMA_HOST}`,
    `--port=${OLLAMA_PORT}`,
    `--model=${modelCfg.id}`,
    targetsArg,
    `--concurrency=${modelCfg.concurrency}`
  ];
  runScript('run_ollama_translations.js', transArgs);

  // 3. Post-translation VRAM eviction immediately
  await unloadOllamaVRAM();

  // 4. Phase B: Subagent Reviews
  if (asyncReviews) {
    launchSubagentReviewWindow(modelCfg, targetTags);
  } else {
    const reviewArgs = [
      `--eval-model=${modelCfg.id}`,
      targetsArg,
      `--concurrency=3`
    ];
    runScript('run_subagent_reviews.js', reviewArgs);
    runScript('generate_model_comparison.js', []);
  }
}

async function main() {
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}        LocalizePipe: High-Throughput Multilingual Benchmark Suite                      ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`Ollama Host:      ${BOLD}http://${OLLAMA_HOST}:${OLLAMA_PORT}${RESET} (AMD RX 9700 XT 16GB)`);
  console.log(`Start Time:       ${new Date().toLocaleString()}`);
  console.log(`Evaluated Models: ${MODELS.map(m => m.id).join(', ')}`);
  console.log(`Wave 1 Targets:   ${WAVE_1_TARGETS.length} high-priority / multi-script languages`);

  // Load complete catalog
  let allCatalogTags = [];
  if (fs.existsSync(TARGETS_CATALOG)) {
    try {
      const catalog = JSON.parse(fs.readFileSync(TARGETS_CATALOG, 'utf8'));
      allCatalogTags = Array.from(new Set(catalog.map(t => t.tag)));
    } catch (e) {
      console.error(`Failed to load targets catalog: ${e.message}`);
    }
  }

  const wave1Set = new Set(WAVE_1_TARGETS);
  const wave2Targets = allCatalogTags.filter(t => !wave1Set.has(t));
  console.log(`Wave 2 Targets:   ${wave2Targets.length} remaining catalog languages`);
  console.log(`Total Targets:    ${allCatalogTags.length}\n`);

  // Trap SIGINT / SIGTERM for VRAM cleanup
  process.on('SIGINT', async () => {
    console.log(`\n${YELLOW}Interrupted. Cleaning VRAM on ${OLLAMA_HOST}...${RESET}`);
    await unloadOllamaVRAM();
    process.exit(130);
  });

  // -------------------------------------------------------------
  // WAVE 1: 37 Core & Multi-Script Targets across all 4 models
  // -------------------------------------------------------------
  console.log(`\n${BOLD}${GREEN}>>> STARTING WAVE 1: 37 CORE TARGETS ACROSS ALL 4 MODELS <<<${RESET}`);
  for (let i = 0; i < MODELS.length; i++) {
    const model = MODELS[i];
    await runModelBatch(model, WAVE_1_TARGETS, `Wave 1 [${i + 1}/${MODELS.length}] ${model.label}`);
  }

  console.log(`\n${BOLD}${GREEN}========================================================================================${RESET}`);
  console.log(`${BOLD}${GREEN}   WAVE 1 FINISHED! ALL 4 MODELS EVALUATED ACROSS 37 CORE & MULTI-SCRIPT LANGUAGES     ${RESET}`);
  console.log(`${BOLD}${GREEN}========================================================================================${RESET}\n`);

  // Show summary after Wave 1
  runScript('generate_model_comparison.js', []);

  // -------------------------------------------------------------
  // WAVE 2: Full Catalog Remaining Targets
  // -------------------------------------------------------------
  if (wave2Targets.length > 0) {
    console.log(`\n${BOLD}${GREEN}>>> STARTING WAVE 2: ${wave2Targets.length} REMAINING CATALOG TARGETS <<<${RESET}`);
    for (let i = 0; i < MODELS.length; i++) {
      const model = MODELS[i];
      await runModelBatch(model, wave2Targets, `Wave 2 [${i + 1}/${MODELS.length}] ${model.label}`, true);
    }

    console.log(`\n${BOLD}${CYAN}>>> ALL GPU TRANSLATIONS FINISHED! AWAITING BACKGROUND GEMINI REVIEWS <<<${RESET}`);
    for (const model of MODELS) {
      await waitForVerdicts(model, wave2Targets);
    }
  }

  // Final summary
  console.log(`\n${BOLD}${GREEN}========================================================================================${RESET}`);
  console.log(`${BOLD}${GREEN}   FULL BENCHMARK COMPLETE ACROSS ALL REGISTERED LANGUAGES AND ALL 4 MODELS!           ${RESET}`);
  console.log(`${BOLD}${GREEN}========================================================================================${RESET}\n`);
  runScript('generate_model_comparison.js', []);
  await unloadOllamaVRAM();
}

main().catch(async (err) => {
  console.error(`${RED}Fatal error in benchmark orchestrator: ${err.message}${RESET}`);
  await unloadOllamaVRAM();
  process.exit(1);
});
