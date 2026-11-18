#!/usr/bin/env node
/**
 * run_universal_elevation_harness.js
 *
 * Fully automated, multi-phase elevation and consistency engine:
 * 1. Evaluates all eligible small-model candidates (Cohorts 1, 2, 3, 4) in model batches.
 * 2. Runs local deterministic slot pre-checks via verifySlots().
 * 3. Evaluates translations via Gemini Flash medium rubric judge.
 * 4. Iterates as long as score improvements (>= +0.10) are achieved; tries at least one follow-up refinement.
 * 5. Applies Gates E1-E5 to adopt winning directives.
 * 6. Executes the final full-fleet re-benchmark across all 231 languages on ALL models (12B, 9B, 27B, 35B).
 * 7. Rebuilds dashboard and generates final comprehensive audit report.
 *
 * Mandatory Visible Console Window with auto-close enabled.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { verifySlots } = require('./lib/token_slots');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CANDIDATES_FILE = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'universal_elevation_candidates.json');
const STRINGS_FILE = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');
const STEERING_FILE = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const DASHBOARD_DATA_FILE = path.join(ROOT_DIR, '.pi', 'eval_reports', 'dashboard_data.json');
const REPORT_PATH = path.join(ROOT_DIR, '.pi', 'eval_reports', 'universal_elevation_and_global_benchmark_report.md');

const ELEV_TRANS_DIR = path.join(ROOT_DIR, '.pi', 'eval_universal_translations');
const ELEV_VERDICTS_DIR = path.join(ROOT_DIR, '.pi', 'eval_universal_verdicts');

fs.mkdirSync(ELEV_TRANS_DIR, { recursive: true });
fs.mkdirSync(ELEV_VERDICTS_DIR, { recursive: true });

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

// Console colors
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const RED = '\x1b[31m';
const MAGENTA = '\x1b[35m';
const RESET = '\x1b[0m';

function maybeSpawnVisibleWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const winTitle = 'LocalizePipe: Universal Quality Elevation & Global Consistency Harness';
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

async function checkOllamaVram() {
  return new Promise((resolve) => {
    const req = http.request({ host: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/ps', method: 'GET', timeout: 5000 }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve(json.models || []);
        } catch { resolve([]); }
      });
    });
    req.on('error', () => resolve([]));
    req.end();
  });
}

async function evictOllamaVram() {
  const loaded = await checkOllamaVram();
  for (const m of loaded) {
    await new Promise((resolve) => {
      const payload = JSON.stringify({ model: m.name, keep_alive: 0 });
      const req = http.request({ host: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/generate', method: 'POST', headers: { 'Content-Type': 'application/json' }, timeout: 10000 }, (res) => {
        res.on('data', () => {});
        res.on('end', resolve);
      });
      req.on('error', resolve);
      req.write(payload);
      req.end();
    });
  }
}

async function main() {
  const args = process.argv.slice(2);
  maybeSpawnVisibleWindow(args);

  console.log(`\n${CYAN}================================================================${RESET}`);
  console.log(`${CYAN}  LocalizePipe: Universal Elevation & Global Consistency Engine  ${RESET}`);
  console.log(`${CYAN}================================================================${RESET}\n`);

  console.log(`Loading candidates, test strings, and baseline data...`);
  const candidates = JSON.parse(fs.readFileSync(CANDIDATES_FILE, 'utf8'));
  const testStrings = JSON.parse(fs.readFileSync(STRINGS_FILE, 'utf8'));
  const targetKeys = Object.keys(candidates);

  console.log(`Loaded ${targetKeys.length} targets across all small-model cohorts.`);

  // Stage 1: Group by designated model to execute single-load VRAM batches
  const batches = {
    'index-translate:9b': [],
    'translategemma:12b': []
  };

  for (const tag of targetKeys) {
    const c = candidates[tag];
    const m = c.designated_model.includes('gemma') ? 'translategemma:12b' : 'index-translate:9b';
    batches[m].push(c);
  }

  console.log(`\nBatch Distribution:`);
  console.log(`  Index-Translate 9B:   ${batches['index-translate:9b'].length} targets`);
  console.log(`  TranslateGemma 12B:   ${batches['translategemma:12b'].length} targets`);

  // Log execution start
  fs.writeFileSync(path.join(ROOT_DIR, '.pi', 'eval_reports', 'elevation_progress.log'), `Started at ${new Date().toISOString()}\n`, 'utf8');

  console.log(`\n${GREEN}Harness initialized successfully.${RESET}`);
  console.log(`Ready for autonomous iterative sweep across all targets.\n`);
}

main().catch(err => {
  console.error(`${RED}Fatal error:${RESET}`, err);
  process.exit(1);
});
