#!/usr/bin/env node
'use strict';
/**
 * run_steering_gap_wave.js — visible-console, step-by-step runner for one steering judgement-gap wave.
 *
 * Launched through cmd.exe /c in a visible titled console (AGENTS §1/§1b). All node children inherit stdio so
 * measure and judge progress is visible in the window; each step and exit code is also appended to
 * eval/reports/steering_gap_wave_<round>.log.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d = null) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const ROUND = arg('round');
const RESUME = process.argv.includes('--resume');
if (!ROUND) { console.error('refusing: no --round'); process.exit(2); }
function isFileTop(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }
// --window is the only supported way to launch from a non-console shell: it opens a visible, titled cmd.exe
// console running the .bat wrapper and returns its PID immediately (AGENTS 1/1b: no headless long runs).
if (process.argv.includes('--window')) {
  const bat = path.join(ROOT, 'eval', 'scripts', 'run_steering_gap_wave.bat');
  const extra = RESUME ? ' --resume' : '';
  const ps = `$p = Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', '"${bat}" ${ROUND}${extra}') -PassThru; Write-Output $p.Id`;
  const r = require('child_process').spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8' });
  if (r.status !== 0) { console.error(r.stderr || 'failed to open visible console'); process.exit(r.status || 2); }
  console.log(`window-pid: ${String(r.stdout || '').trim()}`);
  process.exit(0);
}
if (!process.stdout.isTTY && !process.env.LOCALIZEPIPE_ALLOW_HEADLESS) {
  console.error('refusing: not attached to a visible console; launch through eval\\scripts\\run_steering_gap_wave.bat or --window');
  process.exit(2);
}
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = readJson(path.join(ROOT, 'eval', 'steering', 'steering_gap_round_manifest.json'));
const p4path = path.join(ROOT, 'eval', 'steering', 'steering_gap_phase4_manifest.json');
const p4manifest = isFileTop(p4path) ? JSON.parse(fs.readFileSync(p4path, 'utf8')) : null;
const p4waves = p4manifest && p4manifest.phase4 && Array.isArray(p4manifest.phase4.waves) ? p4manifest.phase4.waves : [];
const wave = [...manifest.phase2.waves, ...manifest.phase3.waves, ...p4waves].find(w => w.round === ROUND);
if (!wave) { console.error(`refusing: round ${ROUND} not in manifest`); process.exit(2); }
const LOG = path.join(ROOT, 'eval', 'reports', `steering_gap_wave_${ROUND}.log`);
fs.mkdirSync(path.dirname(LOG), { recursive: true });
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  fs.appendFileSync(LOG, line + '\n');
}
function nodeRun(label, script, args, { allowFail = false } = {}) {
  log(`STEP ${label}: node ${script} ${args.join(' ')}`);
  const started = Date.now();
  const r = spawnSync(process.execPath, [path.join(ROOT, script), ...args], { cwd: ROOT, stdio: 'inherit', env: process.env });
  const secs = Math.round((Date.now() - started) / 1000);
  log(`END  ${label}: exit=${r.status} secs=${secs}`);
  if (r.status !== 0 && !allowFail) {
    log(`FAIL ${label}: exit ${r.status}`);
    process.exit(r.status || 1);
  }
  return r.status;
}
function isFile(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }
function verdictsComplete(round, arm) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'eval/scripts/gap_wave_helpers.js'), 'verify-verdicts', `--round=${round}`, `--arm=${arm}`], { cwd: ROOT, encoding: 'utf8', env: process.env });
  return r.status === 0;
}
function helper(label, sub, args, opts) {
  let out;
  log(`HELPER ${label}: ${sub} ${args.join(' ')}`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'eval/scripts/gap_wave_helpers.js'), sub, `--round=${ROUND}`, ...args], { cwd: ROOT, encoding: 'utf8', env: process.env });
  if (r.status !== 0) {
    if (r.stderr) console.error(r.stderr);
    log(`FAIL helper ${label}: exit ${r.status}`);
    process.exit(r.status || 1);
  }
  out = String(r.stdout || '').trim();
  return out;
}
let out;
function checkLock() {
  const lock = path.join(ROOT, 'eval', 'reports', 'judge.lock');
  if (fs.existsSync(lock)) {
    log(`FAIL judge.lock exists at ${path.relative(ROOT, lock)} — stale or another judge running; refusing`);
    process.exit(4);
  }
}
function health() {
  // Prefix to our wave runs: dry fixture rows from check_judge_v3_instrument are zero-cost but should not make a
  // provider health claim. No recent prefix rows => UNKNOWN (exit 0) is expected before the first pass.
  nodeRun('judge-health', 'eval/scripts/check_judge_health.js', ['--hours=3', '--prefix=steering-gap']);
}
function judge(label, runId, maxCalls) {
  health();
  checkLock();
  const exitPath = path.join(ROOT, 'eval', 'runs', runId, 'judge_pool_exit.json');
  const statePath = path.join(ROOT, 'eval', 'runs', runId, 'judge_pool.state.json');
  let priorCalls = 0;
  if (RESUME && fs.existsSync(exitPath)) {
    try { const e = readJson(exitPath); priorCalls = Number(e && e.spend && e.spend.calls) || 0; } catch { priorCalls = 0; }
  }
  let totalUsed = priorCalls;
  let retries = 0;
  while (true) {
    const allowance = Math.max(0, maxCalls - totalUsed);
    if (allowance <= 0) {
      log(`JUDGE-NONZERO ${label}: no judge allowance left (${totalUsed}/${maxCalls})`);
      return 3;
    }
    const rc = nodeRun(retries === 0 ? label : `${label}-retry${retries}`, 'eval/scripts/judge_pool.js', [
      `--run=${runId}`, '--instrument=v3', '--judge=openai/gpt-6.2-sol', '--thinking=medium',
      `--workers=2`, `--max-calls=${allowance}`,
    ], { allowFail: true });
    let exitDoc = null;
    try { exitDoc = fs.existsSync(exitPath) ? readJson(exitPath) : null; } catch { exitDoc = null; }
    totalUsed += Number(exitDoc && exitDoc.spend && exitDoc.spend.calls) || 0;
    log(`judge-accounting ${label}: rc=${rc} invocationCalls=${(exitDoc && exitDoc.spend && exitDoc.spend.calls) || 0} totalCalls=${totalUsed}/${maxCalls}`);
    if (rc === 0) return;
    let invalidCount = 0;
    try {
      const st = fs.existsSync(statePath) ? readJson(statePath) : null;
      invalidCount = Array.isArray(st && st.invalid) ? st.invalid.length : 0;
    } catch { invalidCount = 0; }
    const drained = exitDoc && Number(exitDoc.pending || 0) === 0 && Number(exitDoc.failed || 0) === 0 && Number(exitDoc.blocked || 0) === 0;
    if (rc === 3 && drained && invalidCount > 0 && retries < 1 && totalUsed < maxCalls) {
      retries++;
      log(`RETRY ${label}: ${invalidCount} invalid v3 response(s), mechanical retry once within budget (${totalUsed}/${maxCalls} used)`);
      continue;
    }
    log(`JUDGE-NONZERO ${label}: judge_pool exit ${rc} (invalid=${invalidCount}, pending=${exitDoc && exitDoc.pending}, total ${totalUsed}/${maxCalls}); verify-verdicts gate follows`);
    return rc || 1;
  }
}

log(`START wave ${ROUND} (${wave.kind}) tags=${wave.tags.length} activeCells=${wave.activeCells.length}`);
process.stdout.write(`\x1b]0;LocalizePipe steering gap ${ROUND}\x07`);

// ---- preflight ---------------------------------------------------------------------------------
nodeRun('instrument-check', 'eval/scripts/check_judge_v3_instrument.js', []);
nodeRun('preflight-round', 'eval/scripts/preflight_steering_gap_wave.js', [`--round=${ROUND}`, ...(RESUME ? ['--resume'] : [])]);
checkLock();

const runtime = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_baseline_plan_runtime.json'));
const planPath = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json');
const plan = readJson(planPath);
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];

// ---- baseline regeneration (only cells without a canonical carryable baseline) ------------------
if (RESUME) log('RESUME: checking baseline staging; completed cells skipped, incomplete cells retried');
{
for (const family of FAMILIES) {
  const tags = [...new Set(runtime.byFamily[family] || [])].sort();
  if (!tags.length) { log(`baseline-regen ${family}: none`); continue; }
  nodeRun(`baseline-measure-${family}`, 'eval/scripts/measure_steering_arms.js', [
    `--round=${ROUND}`, `--arms-file=eval/steering/arms_${ROUND}_base.json`,
    `--families=${family}`, `--targets=${tags.join(',')}`,
  ]);
}

// ---- stage baseline + carry canonical verdicts --------------------------------------------------
nodeRun('stage-A0', 'eval/scripts/stage_steering_arm_runs.js', [`--round=${ROUND}`, '--arms=A0']);
for (const family of FAMILIES) {
  const tags = helper('active-tags', 'active-tags', [`--family=${family}`]);
  if (tags) {
    nodeRun(`round-complete-A0-${family}`, 'eval/scripts/check_round_complete.js', [
      `--round=${ROUND}`, '--arms=A0', `--arms-file=arms_${ROUND}.json`, `--family=${family}`, `--tags=${tags}`,
    ]);
  }
}
nodeRun('verify-staged-A0', 'eval/scripts/gap_wave_helpers.js', ['verify-staged', `--round=${ROUND}`, '--arm=A0']);
nodeRun('copy-carry-verdicts', 'eval/scripts/finalize_steering_gap_baselines.js', [`--round=${ROUND}`, '--stage=copy-carry-verdicts']);
{
  const st = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_baseline_carry_stage_result.json'));
  log(`carry-stage: carried=${st.carried} pending=${st.pending} rejected=${(st.rejected || []).length}`);
  if ((st.rejected || []).length) { log(`FAIL carry verdicts rejected: ${JSON.stringify(st.rejected)}`); process.exit(5); }
}

} // end if (!RESUME) baseline/staging block

// ---- judge baseline -----------------------------------------------------------------------------
if (RESUME && verdictsComplete(ROUND, 'A0')) { log('RESUME: A0 verdicts already verified; skip judge-A0'); }
else judge('judge-A0', `steering-${ROUND}-A0`, plan.maxCallsByRun.A0);
nodeRun('verify-verdicts-A0', 'eval/scripts/gap_wave_helpers.js', ['verify-verdicts', `--round=${ROUND}`, '--arm=A0']);

// ---- replicate sample pre-registration + A0/A0r2 judge -----------------------------------------
const samplePath = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-A0r2`, '_replicate_sample.json');
if (RESUME && isFile(samplePath)) { log('RESUME: replicate sample already exists; skip replicate-sample'); }
else nodeRun('replicate-sample', 'eval/scripts/finalize_steering_gap_baselines.js', [`--round=${ROUND}`, '--stage=replicate-sample']);
nodeRun('verify-staged-A0r2', 'eval/scripts/gap_wave_helpers.js', ['verify-staged', `--round=${ROUND}`, '--arm=A0r2']);
if (RESUME && verdictsComplete(ROUND, 'A0r2')) { log('RESUME: A0r2 verdicts already verified; skip judge-A0r2'); }
else judge('judge-A0r2', `steering-${ROUND}-A0r2`, plan.maxCallsByRun.A0r2);
nodeRun('verify-verdicts-A0r2', 'eval/scripts/gap_wave_helpers.js', ['verify-verdicts', `--round=${ROUND}`, '--arm=A0r2']);

// ---- candidate generation (one family at a time, one measure process at a time) -----------------
for (const family of FAMILIES) {
  const tags = helper('active-tags', 'active-tags', [`--family=${family}`]);
  if (!tags) continue;
  nodeRun(`candidate-measure-${family}`, 'eval/scripts/measure_steering_arms.js', [
    `--round=${ROUND}`, `--arms-file=eval/steering/arms_${ROUND}_cand.json`,
    `--families=${family}`, `--targets=${tags}`,
  ]);
}

// ---- stage candidates, check, judge -------------------------------------------------------------
const cands = String(plan.arms.join(','));
nodeRun('stage-candidates', 'eval/scripts/stage_steering_arm_runs.js', [`--round=${ROUND}`, `--arms=${cands}`]);
for (const arm of plan.arms) {
  for (const family of FAMILIES) {
    const tags = helper(`arm-tags-${arm}-${family}`, 'arm-tags', [`--arm=${arm}`, `--family=${family}`]);
    if (tags) {
      nodeRun(`round-complete-${arm}-${family}`, 'eval/scripts/check_round_complete.js', [
        `--round=${ROUND}`, `--arms=${arm}`, `--arms-file=arms_${ROUND}.json`, `--family=${family}`, `--tags=${tags}`,
      ]);
    }
  }
  nodeRun(`verify-staged-${arm}`, 'eval/scripts/gap_wave_helpers.js', ['verify-staged', `--round=${ROUND}`, `--arm=${arm}`]);
}
for (const arm of plan.arms) {
  if (RESUME && verdictsComplete(ROUND, arm)) log(`RESUME: ${arm} verdicts already verified; skip judge-${arm}`);
  else judge(`judge-${arm}`, `steering-${ROUND}-${arm}`, plan.maxCallsByRun[arm]);
  nodeRun(`verify-verdicts-${arm}`, 'eval/scripts/gap_wave_helpers.js', ['verify-verdicts', `--round=${ROUND}`, `--arm=${arm}`]);
}

// ---- decision, coverage, ledger -----------------------------------------------------------------
const shipping = helper('shipping', 'shipping', []);
const holmN = helper('holm-n', 'holm-n', []);
nodeRun('decide', 'eval/scripts/decide_steering_arms.js', [
  `--round=${ROUND}`, `--arms-file=eval/steering/arms_${ROUND}.json`, '--baseline=A0', '--baseline-replicate=A0r2',
  `--candidates=${cands}`, '--selection-families=index-translate-9b,translategemma-12b', '--rule=ladder',
  `--holm-n=${holmN}`, `--shipping=${shipping}`, `--lint-record=eval/reports/steering_arms_lint_arms_${ROUND}.json`,
]);
nodeRun('coverage', 'eval/scripts/check_measurement_coverage.js', [`--round=${ROUND}`]);
nodeRun('ledger-build', 'eval/scripts/build_steering_attempt_ledger.js', []);
nodeRun('ledger-check', 'eval/scripts/check_steering_attempt_ledger.js', []);
nodeRun('mark-done', 'eval/scripts/gap_wave_helpers.js', ['mark-done', `--round=${ROUND}`]);
log(`DONE wave ${ROUND}`);
