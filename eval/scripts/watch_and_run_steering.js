/**
 * LocalizePipe: Benchmark Supervisor & Auto-Trigger for Steered Evaluations
 *
 * Monitors the active 4-model global benchmark. Once all 4 models complete
 * all 231 translations and verdicts, it automatically unloads VRAM and
 * launches the Steered Benchmark Runner for the two smaller models (12B + 9B).
 *
 * It used to wait forever. A judge run that died left this spinning with no way to
 * tell a slow model from a dead one, so it now gives up on a stall and exits non-zero.
 *
 * Stall policy (operator decision, 2026-11-19):
 *  - per directory, 10 minutes with no new verdict file;
 *  - a directory that has not started yet is queued, not stalled, because the VRAM
 *    policy runs one model at a time and the other three are idle by design;
 *  - on a stall: diagnose, exit non-zero, write nothing that could be mistaken for
 *    a completed run.
 *
 * One extra check is required by that sequential execution: if the active model
 * finishes and nothing starts the next one, every directory is either complete or
 * "not started", so no per-directory rule can fire. The supervisor therefore also
 * gives up when no directory has advanced at all for the same window. This is not a
 * wall-clock ceiling — a slow but progressing run never trips it.
 *
 * Usage:
 *   node watch_and_run_steering.js [--stall-minutes=N] [--probe]
 *     --stall-minutes=N  inactivity window, default 10 (fractions allowed for testing)
 *     --probe            print one status line and exit 0, never launches anything
 *
 * Test seam: LP_VERDICTS_DIR overrides the verdicts root.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const VERDICTS_DIR = process.env.LP_VERDICTS_DIR || dataPath('verdicts');
const TOTAL_TARGETS = 231;

const MODELS_TO_CHECK = [
  'translategemma-12b',
  'index-translate-9b',
  'translategemma-27b',
  'index-translate-35b'
];

function parseArgs(argv) {
  let stallMinutes = 10;
  let probe = false;
  for (const arg of argv) {
    if (arg === '--probe') probe = true;
    else if (arg.startsWith('--stall-minutes=')) {
      const value = Number(arg.split('=')[1]);
      if (!Number.isFinite(value) || value <= 0) {
        console.error(`Invalid --stall-minutes value: ${arg}`);
        process.exit(2);
      }
      stallMinutes = value;
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return { stallMinutes, probe };
}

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

/**
 * A directory is stalled only if it is incomplete AND has produced something:
 * a queued model has no progress to lose, and a finished one has nothing left to do.
 */
function findStalledDirectory(state, now, stallMs) {
  for (const model of MODELS_TO_CHECK) {
    const entry = state[model];
    if (entry.count >= TOTAL_TARGETS || entry.count === 0) continue;
    const idleMs = now - entry.lastProgressAt;
    if (idleMs > stallMs) return { model, entry, idleMs };
  }
  return null;
}

function statusLine(state) {
  return MODELS_TO_CHECK
    .map(m => `${m}: ${state[m].count}/${TOTAL_TARGETS}`)
    .join(' | ');
}

async function main() {
  const { stallMinutes, probe } = parseArgs(process.argv.slice(2));
  const stallMs = stallMinutes * 60 * 1000;
  const now0 = Date.now();
  const state = {};
  for (const model of MODELS_TO_CHECK) {
    state[model] = { count: getVerdictCount(model), lastProgressAt: now0 };
  }

  console.log(`\n========================================================================================`);
  console.log(`   LocalizePipe: Automated Benchmark Supervisor & Steered Evaluator Trigger             `);
  console.log(`========================================================================================`);
  console.log(`Monitoring 4-model baseline benchmark for completion across all ${TOTAL_TARGETS} targets.`);
  console.log(`Giving up after ${stallMinutes} minute(s) without progress in a started model.\n`);

  if (probe) {
    console.log(statusLine(state));
    return;
  }

  while (true) {
    const now = Date.now();

    for (const model of MODELS_TO_CHECK) {
      const count = getVerdictCount(model);
      if (count > state[model].count) {
        state[model] = { count, lastProgressAt: now };
      } else {
        state[model].count = count;
      }
    }

    const idleSeconds = Math.max(...MODELS_TO_CHECK.map(m => (now - state[m].lastProgressAt) / 1000));
    process.stdout.write(
      `\r[${new Date().toLocaleTimeString()}] ${statusLine(state)}   idle ${Math.round(idleSeconds)}s   `,
    );

    if (isBenchmarkComplete()) {
      console.log(`\n\n>>> 4-MODEL GLOBAL BENCHMARK 100% COMPLETE! <<<`);
      console.log(`>>> AUTO-LAUNCHING STEERED SMALL-MODEL BENCHMARK (12B + 9B) <<<\n`);
      break;
    }

    const stalled = findStalledDirectory(state, now, stallMs);
    if (stalled) {
      console.error(
        `\n\nSTALLED: '${stalled.model}' has produced nothing for ` +
          `${Math.round(stalled.idleMs / 1000)}s ` +
          `(${stalled.entry.count}/${TOTAL_TARGETS} verdicts, window ${stallMinutes} min).`,
      );
      console.error(`Directory: ${path.join(VERDICTS_DIR, stalled.model)}`);
      console.error(`Exiting non-zero; no summary written.`);
      process.exit(1);
    }

    // Sequential execution: the active model can finish and nothing start the next one,
    // leaving every directory complete or un-started, where no per-directory rule fires.
    const anyProgressAt = Math.max(...MODELS_TO_CHECK.map(m => state[m].lastProgressAt));
    if (now - anyProgressAt > stallMs) {
      console.error(
        `\n\nSTALLED: no directory advanced for ${Math.round((now - anyProgressAt) / 1000)}s ` +
          `(window ${stallMinutes} min).`,
      );
      console.error(`Status: ${statusLine(state)}`);
      console.error(`Exiting non-zero; no summary written.`);
      process.exit(1);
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
  console.error(`Supervisor failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
});
