/**
 * LocalizePipe: Benchmark Supervisor & Auto-Trigger for Steered Evaluations
 *
 * Monitors the active 4-model global benchmark. Once all 4 models complete
 * all 231 translations and verdicts, it automatically unloads VRAM and
 * launches the Steered Benchmark Runner for the two smaller models (12B + 9B).
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const VERDICTS_DIR = dataPath('verdicts');
const TOTAL_TARGETS = 231;

const MODELS_TO_CHECK = [
  'translategemma-12b',
  'index-translate-9b',
  'translategemma-27b',
  'index-translate-35b'
];

function getVerdictCount(modelSlug) {
  const dir = path.join(VERDICTS_DIR, modelSlug);
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.tmp')).length;
}

function isBenchmarkComplete() {
  for (const m of MODELS_TO_CHECK) {
    const count = getVerdictCount(m);
    if (count < TOTAL_TARGETS) {
      return false;
    }
  }
  return true;
}

async function main() {
  console.log(`\n========================================================================================`);
  console.log(`   LocalizePipe: Automated Benchmark Supervisor & Steered Evaluator Trigger             `);
  console.log(`========================================================================================`);
  console.log(`Monitoring 4-model baseline benchmark for completion across all ${TOTAL_TARGETS} targets...\n`);

  while (true) {
    const counts = MODELS_TO_CHECK.map(m => `${m}: ${getVerdictCount(m)}/${TOTAL_TARGETS}`);
    process.stdout.write(`\r[${new Date().toLocaleTimeString()}] Status: ${counts.join(' | ')}   `);

    if (isBenchmarkComplete()) {
      console.log(`\n\n>>> 4-MODEL GLOBAL BENCHMARK 100% COMPLETE! <<<`);
      console.log(`>>> AUTO-LAUNCHING STEERED SMALL-MODEL BENCHMARK (12B + 9B) <<<\n`);
      break;
    }

    await new Promise(r => setTimeout(r, 10000));
  }

  // Launch steered benchmark in a dedicated visible console window
  const scriptPath = path.join(__dirname, 'run_steered_benchmark.js');
  const winTitle = 'LocalizePipe: Steered Small-Model Benchmark (12B + 9B)';
  const psCmd = `Start-Process cmd.exe -ArgumentList '/c title ${winTitle} && node "${scriptPath}"' -WorkingDirectory '${PROJECT_ROOT}'`;

  console.log(`Spawning steered benchmark console window: "${winTitle}"`);
  spawnSync('powershell', ['-Command', psCmd]);
  console.log(`Steered benchmark initiated. Supervisor finished.`);
}

main().catch(err => {
  console.error(`Supervisor error: ${err.message}`);
  process.exit(1);
});
