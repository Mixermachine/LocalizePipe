#!/usr/bin/env node
/**
 * check_judge_pool_console.js — proof that the control surface does what the plan claims.
 *
 * Every case runs a simulated pool (`--simulate`), so no provider is contacted and no allowance is
 * spent. The assertions are on the frame the panel actually renders, the exit code the launcher would
 * see, and the files the operator would read afterwards — not on log prose.
 *
 * Usage: node eval/scripts/check_judge_pool_console.js
 * Exit 0 when every case passes.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const runState = require('./lib/run_state');

const ROOT = runState.ROOT;
const RUN = 'regen-2026-12-01';
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN);
const FRAMES = path.join(RUN_ROOT, 'check_frames.txt');
let counter = 0;
// A simulation writes its control artifacts under its own root, so a rehearsal can never overwrite the
// exit code of a live run.
const SIM_ROOT = path.join(ROOT, 'eval', 'runs', `${RUN}-sim`);
const EXIT_FILE = path.join(SIM_ROOT, 'judge_pool_exit.json');
const LEDGER = path.join(ROOT, 'eval', 'reports', 'judge_usage.jsonl');
const LOCK = path.join(ROOT, 'eval', 'reports', 'judge.lock');

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

function run(extra, attemptsOverride = null, timeoutMs = 90_000) {
  try { fs.unlinkSync(FRAMES); } catch { /* fresh */ }
  try { fs.unlinkSync(EXIT_FILE); } catch { /* fresh */ }
  // Each case gets its own lifetime-counter file: attempts are meant to persist, which would make a
  // second case start against a cell the first one already gave up on.
  const attempts = attemptsOverride || path.join(RUN_ROOT, `check_attempts_${counter++}.json`);
  // Only a case-local store is cleared: an override is the state under test, not scratch space.
  if (!attemptsOverride) { try { fs.unlinkSync(attempts); } catch { /* fresh */ } }
  const args = [path.join(ROOT, 'eval', 'scripts', 'judge_pool.js'), `--run=${RUN}`, '--simulate', '--no-ansi', '--console',
    `--console-frame-dump=${path.relative(ROOT, FRAMES)}`, `--attempts=${path.relative(ROOT, attempts)}`,
    // Every case runs a slice of the corpus on purpose; without this the pool correctly refuses to call a
    // truncated run complete.
    '--allow-partial', ...extra];
  const res = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', timeout: timeoutMs });
  const frames = fs.existsSync(FRAMES) ? fs.readFileSync(FRAMES, 'utf8') : '';
  const exit = fs.existsSync(EXIT_FILE) ? runState.readJson(EXIT_FILE) : null;
  return { code: res.status, stdout: res.stdout || '', stderr: res.stderr || '', frames, exit, log: readPoolLog() };
}

function readPoolLog() {
  const f = path.join(ROOT, 'eval', 'reports', `judge_pool_${RUN}_sim.log`);
  try { return fs.readFileSync(f, 'utf8'); } catch { return ''; }
}

const lastFrame = (frameText) => frameText.split('\n----\n').filter(Boolean).pop() || '';
const effectiveIn = (frameText) => {
  const m = [...frameText.matchAll(/requested (\d+) {2}ceiling ([0-9-]+) {2}effective (\d+) {2}live (\d+)/g)];
  return m.map(x => ({ requested: Number(x[1]), ceiling: x[2], effective: Number(x[3]), live: Number(x[4]) }));
};

// ---------------------------------------------------------------- 0. baseline: drain to zero
{
  const r = run(['--tasks=10', '--workers=2', '--task-ms-min=120', '--task-ms-max=250']);
  check('baseline drains to zero', r.code === 0, `exit ${r.code}`);
  check('exit file agrees with the process', Boolean(r.exit) && r.exit.code === r.code, r.exit ? `file ${r.exit.code}` : 'no exit file');
  check('final frame reports the counters', /finished — exit \d+, pending \d+, failed \d+, blocked \d+/.test(r.frames), lastFrame(r.frames).split('\n').pop());
  check('frame has no ANSI escapes', !r.frames.includes('\x1b'), 'grep ESC');
  check('every frame line fits 100 columns', r.frames.split('\n').every(l => l.length <= 100), `max ${Math.max(...r.frames.split('\n').map(l => l.length))}`);
  check('simulation leaves the real allowance lock alone', !fs.existsSync(LOCK), LOCK);
}

// ---------------------------------------------------------------- 1. + twice, then - while busy
{
  const r = run(['--tasks=60', '--workers=2', '--task-ms-min=700', '--task-ms-max=900', '--key-script=+,+,-,0', '--key-gap=700', '--seconds=7']);
  const seen = effectiveIn(r.frames);
  const maxLive = Math.max(...seen.map(s => s.live));
  check('+ twice reached four live workers', maxLive >= 4, `max live ${maxLive}`);
  check('- named the worker that would finish its call', /will exit after the call in flight/.test(r.log), '');
  check('0 alone does not end the run', /all workers retired/.test(r.log) && /idle at 0/.test(r.frames) && /time limit/.test(r.log), 'idle until the deadline');
  const q = run(['--tasks=30', '--workers=2', '--task-ms-min=500', '--task-ms-max=700', '--key-script=q', '--key-gap=500']);
  check('q with work left exits 3', q.code === 3, `exit ${q.code}`);
  check('stopped run records its pending count', Boolean(r.exit) && r.exit.pending > 0, r.exit ? `pending ${r.exit.pending}` : 'no exit file');
  check('no worker was interrupted mid-call', !/killed|SIGKILL/.test(r.log), '');
}

// ---------------------------------------------------------------- 1b. 0 is a pause, + resumes
{
  const r = run(['--tasks=40', '--workers=2', '--task-ms-min=400', '--task-ms-max=500', '--key-script=0,+,+', '--key-gap=900', '--seconds=6']);
  const seen = effectiveIn(r.frames);
  const zeroAt = seen.findIndex(s => s.effective === 0);
  const resumed = zeroAt >= 0 && seen.slice(zeroAt).some(s => s.effective > 0);
  check('after 0 the pool is still alive and drawing', zeroAt >= 0 && resumed, zeroAt < 0 ? 'never reached 0' : 'resumed drawing');
  check('+ after 0 brings workers back', /requested 1/.test(r.log) && /requested 2/.test(r.log), 'requested 1 and 2 after the retire');
  check('the time limit is what ends it, not the 0', /time limit/.test(r.log), '');
}

// ---------------------------------------------------------------- 1c. the fork cap is 12
{
  const presses = Array.from({ length: 20 }, () => '+').join(',');
  const r = run(['--tasks=40', '--workers=2', '--task-ms-min=2500', '--task-ms-max=3000', `--key-script=${presses}`, '--key-gap=60', '--seconds=6']);
  const seen = effectiveIn(r.frames);
  check('twenty judges are reachable', Math.max(...seen.map(s => s.effective)) >= 20, `max effective ${Math.max(...seen.map(s => s.effective))}`);
}

// ---------------------------------------------------------------- 2. failure accounting
{
  const r = run(['--tasks=6', '--workers=2', '--task-ms-min=80', '--task-ms-max=120', '--fail-all', '--max-attempts=1', '--max-dispatches=1']);
  check('exhausted cells exit 2', r.code === 2, `exit ${r.code}`);
  check('exhausted cells are blocked, not silently dropped', Boolean(r.exit) && r.exit.blocked === 6, r.exit ? `blocked ${r.exit.blocked}` : 'no exit file');
  check('blocked list is written for a human', fs.existsSync(path.join(SIM_ROOT, 'blocked.json')), 'blocked.json');
}

// ---------------------------------------------------------------- 3. provider pressure
{
  const r = run(['--tasks=4', '--workers=2', '--task-ms-min=80', '--task-ms-max=120', '--fail-class=timeout']);
  check('consecutive timeouts stop the pool', r.code === 4, `exit ${r.code}`);
  check('a timeout does not consume a judgement attempt', /judged 0\//.test(r.log) || !/judged [1-9]/.test(r.log), '');
  check('the throttle lowered the ceiling instead of hiding it', /ceiling lowered to/.test(r.log), '');
  check('pending work survives a provider stop', Boolean(r.exit) && r.exit.pending > 0, r.exit ? `pending ${r.exit.pending}` : 'no exit file');
}
{
  const r = run(['--tasks=4', '--workers=2', '--task-ms-min=80', '--task-ms-max=120', '--fail-class=auth']);
  check('auth stops immediately with exit 4', r.code === 4, `exit ${r.code}`);
  check('auth requeues the cells it refused', Boolean(r.exit) && r.exit.pending === 4, r.exit ? `pending ${r.exit.pending}` : 'no exit file');
}

// ---------------------------------------------------------------- 4. a blocked cell is not a green run
{
  // One run blocks everything it touches, a second run must not report a clean pool over that tree.
  const attempts = path.join(RUN_ROOT, `check_block_store.json`);
  try { fs.unlinkSync(attempts); } catch { /* fresh */ }
  run(['--tasks=3', '--workers=2', '--task-ms-min=60', '--task-ms-max=90', '--fail-all', '--max-attempts=1', '--max-dispatches=1'], attempts);
  const r2 = run(['--tasks=3', '--workers=2', '--task-ms-min=60', '--task-ms-max=90'], attempts);
  check('a second run reports the cells it skipped as blocked', Boolean(r2.exit) && r2.exit.preBlocked === 3, r2.exit ? `preBlocked ${r2.exit.preBlocked}` : 'no exit file');
  // And a tree where nothing is judgeable must not look green: block every cell of the run slice.
  const allBlocked = path.join(RUN_ROOT, 'check_block_all.json');
  const cells = {};
  for (const [tag, lang] of Object.entries(runState.loadDataset().languages)) {
    if (lang.isSource) continue;
    for (const family of Object.keys(lang.cells || {})) {
      cells[`${family}/${tag}@sim-${tag}`] = {
        family, tag, sha256: `sim-${tag}`, model: 'sim', dispatches: 1, judged: 1,
        classes: { timeout: 1 }, firstAt: new Date().toISOString(), lastAt: new Date().toISOString(),
        blocked: { at: new Date().toISOString(), reason: 'test', class: 'timeout', judge: 'test' },
      };
    }
  }
  fs.writeFileSync(allBlocked, JSON.stringify({ version: 1, cells }, null, 2));
  const r3 = run(['--workers=1'], allBlocked);
  check('a pool whose every cell is blocked exits non-zero', r3.code === 2, `exit ${r3.code}`);
}

// ---------------------------------------------------------------- 5. pressure does not manufacture a block
{
  const r = run(['--tasks=3', '--workers=2', '--task-ms-min=60', '--task-ms-max=90', '--fail-class=timeout', '--max-dispatches=2']);
  check('provider pressure never blocks an unjudged cell', Boolean(r.exit) && r.exit.blocked === 0, r.exit ? `blocked ${r.exit.blocked}` : 'no exit file');
}

// ---------------------------------------------------------------- 6. a fast second key is not lost
{
  const r = run(['--tasks=6', '--workers=1', '--task-ms-min=900', '--task-ms-max=1000', '--key-script=+,+,+', '--key-gap=40']);
  check('fast keys are deferred, not swallowed', /deferred \d+ms \(debounce\)/.test(r.log), '');
  check('all three keys apply (requested 4)', /requested 4/.test(r.frames), 'requested 4');
}

// ---------------------------------------------------------------- 7. the control CLI works while a pool holds the lock
{
  const lock = path.join(ROOT, 'eval', 'reports', 'judge.lock');
  const held = fs.existsSync(lock) ? fs.readFileSync(lock, 'utf8') : null;
  const control = path.join(ROOT, 'eval', 'runs', RUN, 'judge_pool.control.json');
  const before = fs.existsSync(control) ? fs.readFileSync(control, 'utf8') : null;
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, JSON.stringify({ token: 'test', host: require('os').hostname(), pid: process.pid, judge: 'test' }));
  const res = spawnSync(process.execPath, [path.join(ROOT, 'eval', 'scripts', 'judge_pool.js'), `--run=${RUN}`, '--stop'], { cwd: ROOT, encoding: 'utf8' });
  check('--stop signals a running pool instead of being refused by the lock', res.status === 0, `exit ${res.status}`);
  const after = fs.existsSync(control) ? JSON.parse(fs.readFileSync(control, 'utf8')) : null;
  check('--stop wrote requested 0 to the control file', Boolean(after) && after.requested === 0, after ? `requested ${after.requested}` : 'no control file');
  // Put the test lock away again: the real lock belongs to whatever is actually running.
  if (held === null) { try { fs.unlinkSync(lock); } catch { /* gone */ } } else fs.writeFileSync(lock, held);
  if (before !== null) fs.writeFileSync(control, before);
}

// ---------------------------------------------------------------- 8. --unblock=<key> unblocks, not starts
{
  const store = path.join(RUN_ROOT, 'check_unblock.json');
  const entryKey = 'translategemma-12b/aa@sim-aa';
  fs.writeFileSync(store, JSON.stringify({
    version: 1,
    cells: { [entryKey]: { family: 'translategemma-12b', tag: 'aa', sha256: 'sim-aa', model: 'sim', dispatches: 2, judged: 1, classes: { timeout: 2 }, firstAt: new Date().toISOString(), lastAt: new Date().toISOString(), blocked: { at: new Date().toISOString(), reason: 'test', class: 'timeout', judge: 'test' } } },
  }, null, 2));
  const res = spawnSync(process.execPath, [path.join(ROOT, 'eval', 'scripts', 'judge_pool.js'), `--run=${RUN}`, '--simulate', `--attempts=${path.relative(ROOT, store)}`, `--unblock=${entryKey}`], { cwd: ROOT, encoding: 'utf8' });
  const after = runState.readJson(store);
  check('--unblock=<key> unblocks instead of starting a pool', res.status === 0 && after && !after.cells[entryKey].blocked, `exit ${res.status}`);
}

// ---------------------------------------------------------------- 9. an early exit still releases the allowance lock
{
  const lock = path.join(ROOT, 'eval', 'reports', 'judge.lock');
  try { fs.unlinkSync(lock); } catch { /* fresh */ }
  // A non-simulated invocation that exits before the pool starts: the lock is taken, then refused input
  // ends the process. If the exit hook is registered too late, the lock survives and blocks every judge.
  const res = spawnSync(process.execPath, [path.join(ROOT, 'eval', 'scripts', 'judge_pool.js'), `--run=${RUN}`, '--unblock=nonexistent'], { cwd: ROOT, encoding: 'utf8' });
  check('an early exit releases the allowance lock', res.status === 1 && !fs.existsSync(lock), `exit ${res.status}, lock ${fs.existsSync(lock) ? 'left behind' : 'released'}`);
}

// ---------------------------------------------------------------- 10. simulation never pays
{
  const before = fs.existsSync(LEDGER) ? fs.statSync(LEDGER).size : 0;
  run(['--tasks=3', '--workers=1', '--task-ms-min=80', '--task-ms-max=120']);
  const after = fs.existsSync(LEDGER) ? fs.statSync(LEDGER).size : 0;
  check('a simulated run adds no ledger line', before === after, `${before} → ${after}`);
}

const failed = results.filter(r => !r.ok);
console.log('');
console.log(`${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
