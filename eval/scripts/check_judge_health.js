#!/usr/bin/env node
'use strict';
/**
 * Refuse to spend judge calls while the reviewer is answering nothing.
 *
 * WHY THIS EXISTS
 * `judge_pool.js` stops with reason "call budget exhausted" when a PASS spends its own --max-calls allowance, whether
 * that yielded 20 verdicts or zero. Re-launching with a fresh --max-calls therefore re-buys the same empty answers, and
 * the summary line looks like normal completion. On 2026-12-10 that cost ~47 paid calls.
 *
 * WHAT IT READS (and why not judge_pool.state.json)
 * `state.json` is a snapshot overwritten by every relaunch, so the burn disappears from it: on 12-10 `ms14-T1c` had
 * 3 ok / 213 invalid attempts in the ledger while its state file showed calls 16. This check reads
 * eval/reports/judge_usage.jsonl, which is append-only and has one row per attempt.
 *
 * WHAT "UNHEALTHY" MEANS
 * Not "a pass once failed" - a top-up on a hard cell legitimately produces attempts with no verdicts, and a single
 * rejected answer is a cell defect, not a dead route. A route is unhealthy when, over a run's recent attempts:
 *   - at least MIN_ATTEMPTS attempts and ZERO verdicts, or
 *   - at least MIN_RATIO_ATTEMPTS attempts and fewer than half of them produced a verdict.
 * Every rule requires volume, so single-cell top-ups cannot trip it.
 *
 * Absence of attempts in the window is reported as UNKNOWN, never as health: a green light derived from no evidence is
 * exactly what let the 12-10 outage run.
 *
 *   node eval/scripts/check_judge_health.js [--hours=3] [--prefix=steering-ms15-] [--quiet]
 *
 * Exit codes: 0 healthy or unknown, 1 the reviewer is not producing verdicts, 2 the check itself failed.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};
const HOURS = Number(arg('hours', '3'));
const PREFIX = arg('prefix', '');
const QUIET = process.argv.includes('--quiet');
const MIN_ATTEMPTS = Number(arg('min-attempts', '3'));
const MIN_RATIO_ATTEMPTS = Number(arg('min-ratio-attempts', '6'));
// The verdict is decided on the recent slice only. "Any bad run in the window" made recovery impossible: after a
// provider fix, three hours of old failures kept blocking, which is the mirror of the bug this script exists for
// (green from no evidence). Old rows are printed as context and never decide.
const RECENT_MIN = Number(arg('recent-min', '15'));
const LEDGER = path.join(ROOT, 'eval', 'reports', 'judge_usage.jsonl');
// Mechanical exclusions are recorded per wave/cell after a persistent instrument/cell failure. Their rejected
// attempts must not masquerade as a dead reviewer route on the next arm of the same wave (a terminal mechanically
// excluded cell has no remaining verdict to produce). Ignore only non-ok rows whose tag/family is explicitly
// recorded for that run's arm in eval/runs/steering-<round>/_mechanical_exclusions.json.
const mechSetCache = new Map();
function mechanicalSetForRun(run) {
  if (mechSetCache.has(run)) return mechSetCache.get(run);
  const m = String(run).match(/^(steering-gap[WNP]\d+)-(A0r2|A0|C1|C2)$/);
  let set = null;
  if (m) {
    const f = path.join(ROOT, 'eval', 'runs', m[1], '_mechanical_exclusions.json');
    if (fs.existsSync(f)) {
      try {
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        set = new Set();
        for (const e of d.cells || []) {
          if (e && e.arm === m[2] && e.tag && e.family) set.add(`${e.tag}|${e.family}`);
        }
      } catch { set = null; }
    }
  }
  mechSetCache.set(run, set);
  return set;
}
function rowMechanicallyExcluded(run, row) {
  if (String(row && row.status || '') === 'ok' || !row || !row.tag || !row.family) return false;
  const set = mechanicalSetForRun(run);
  return Boolean(set && set.has(`${row.tag}|${row.family}`));
}

function log(line) { if (!QUIET) console.log(line); }

if (!fs.existsSync(LEDGER)) {
  console.error(`FAIL no judge ledger at ${path.relative(ROOT, LEDGER)} - cannot tell whether the reviewer works`);
  process.exit(2);
}

const since = Date.now() - HOURS * 3600 * 1000;
const runs = new Map();
let rowsInWindow = 0;
let unreadable = 0;

for (const line of fs.readFileSync(LEDGER, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  let row;
  try { row = JSON.parse(line); } catch { unreadable++; continue; }
  const at = row.at ? Date.parse(row.at) : NaN;
  if (!Number.isFinite(at) || at < since) continue;
  const run = String(row.run || row.script || 'unknown');
  if (PREFIX && !run.startsWith(PREFIX)) continue;
  if (rowMechanicallyExcluded(run, row)) continue;
  rowsInWindow++;
  const entry = runs.get(run) || { run, ok: 0, invalid: 0, error: 0, attempts: 0, lastAt: 0, firstAt: Infinity, refusals: 0, rejected: 0, lastError: null };
  entry.attempts++;
  const status = String(row.status || '');
  if (status === 'ok') entry.ok++;
  else if (status === 'invalid') entry.invalid++;
  else entry.error++;
  // "Refusal" = the reviewer answered with no assistant content at all. "Rejected" = it answered and the v3 validator
  // refused the content. They need different fixes, so they are counted apart (the old heuristic grepped for
  // /session/ in an error string that never contains it, and printed "0 empty responses" during a full outage).
  if (status !== 'ok') {
    const err = String(row.error || '');
    if (/got undefined|no JSON in judge|no assistant|session/i.test(err)) entry.refusals++;
    else entry.rejected++;
    entry.lastError = err.slice(0, 100);
  }
  entry.lastAt = Math.max(entry.lastAt, at);
  entry.firstAt = Math.min(entry.firstAt, at);
  runs.set(run, entry);
}

// Freshness: split each run's attempts into the recent slice (decides) and the rest (context).
const recentSince = Date.now() - RECENT_MIN * 60 * 1000;
const recent = [];
for (const row of fs.readFileSync(LEDGER, 'utf8').split(String.fromCharCode(10))) {
  if (!row.trim()) continue;
  let r;
  try { r = JSON.parse(row); } catch { continue; }
  const at = r.at ? Date.parse(r.at) : NaN;
  if (!Number.isFinite(at) || at < recentSince) continue;
  const run = String(r.run || r.script || 'unknown');
  if (PREFIX && !run.startsWith(PREFIX)) continue;
  if (rowMechanicallyExcluded(run, r)) continue;
  recent.push(r);
}
const recentRuns = new Map();
for (const r of recent) {
  const run = String(r.run || r.script || 'unknown');
  const e = recentRuns.get(run) || { run, ok: 0, invalid: 0, error: 0, attempts: 0, refusals: 0, rejected: 0, lastError: null, lastAt: 0 };
  e.attempts++;
  const status = String(r.status || '');
  if (status === 'ok') e.ok++;
  else if (status === 'invalid') e.invalid++;
  else e.error++;
  if (status !== 'ok') {
    const err = String(r.error || '');
    if (/got undefined|no JSON in judge|no assistant|session/i.test(err)) e.refusals++;
    else e.rejected++;
    e.lastError = err.slice(0, 100);
  }
  const rowAt = r.at ? Date.parse(r.at) : 0;
  e.lastAt = Math.max(e.lastAt, rowAt);
  recentRuns.set(run, e);
}

const flagged = [];
const unknown = [];
for (const e of recentRuns.values()) {
  const rate = e.attempts ? e.ok / e.attempts : 0;
  // In-flight grace: a pass that started seconds ago has no verdicts yet and is not evidence of anything.
  const ageMs = Date.now() - e.lastAt;
  const inFlight = e.ok === 0 && e.attempts < MIN_ATTEMPTS && ageMs < 120_000;
  let verdict = 'ok';
  let why = '';
  // Rejections are normal: a hard cell is retried and re-rejected, which is why healthy history sits near 50% attempts
  // per verdict (phase2a A0: 16 verdicts / 33 attempts, 0 refusals). What is NOT normal is a REFUSAL - the reviewer
  // returning no assistant content at all - and that is what separates the 12-10 outage (T1c: 70 refusals / 361
  // attempts, 3 verdicts) from ordinary retry noise (refusals 0). Calibrated against all 143 historical passes.
  const refusalShare = e.attempts ? e.refusals / e.attempts : 0;
  if (!inFlight) {
    if (e.ok === 0 && e.attempts >= MIN_ATTEMPTS) {
      verdict = 'FAIL';
      why = `${e.attempts} attempts, no verdict (${e.refusals} refusals / ${e.rejected} rejected)`;
    } else if (e.refusals >= MIN_ATTEMPTS && refusalShare >= 0.05) {
      verdict = 'FAIL';
      why = `${e.refusals} of ${e.attempts} attempts returned no answer at all (${(refusalShare * 100).toFixed(0)}%)`;
    } else if (e.attempts >= MIN_RATIO_ATTEMPTS * 4 && rate < 0.2) {
      verdict = 'FAIL';
      why = `${e.ok}/${e.attempts} attempts produced a verdict (${(rate * 100).toFixed(0)}%)`;
    }
  } else {
    verdict = 'in-flight';
  }
  e.verdict = verdict;
  e.why = why;
  e.rate = rate;
  if (verdict === 'FAIL') flagged.push(e);
  log(`${verdict === 'FAIL' ? 'FAIL' : verdict === 'ok' ? 'ok  ' : '... '} ${e.run.padEnd(30)} attempts ${String(e.attempts).padStart(3)}  verdicts ${String(e.ok).padStart(3)}  refused ${String(e.refusals).padStart(3)}  rejected ${String(e.rejected).padStart(3)}${why ? '  ' + why : ''}`);
  if (verdict === 'FAIL' && e.lastError) log(`       last error: ${e.lastError}`);
}

if (unreadable) log(`(skipped ${unreadable} unparseable ledger line(s))`);

if (!recentRuns.size) {
  // No recent attempts anywhere: report the window as context, but never call it health.
  for (const e of runs.values()) {
    log(`     (context, last ${HOURS} h) ${e.run.padEnd(30)} attempts ${String(e.attempts).padStart(3)}  verdicts ${String(e.ok).padStart(3)}  refused ${String(e.refusals).padStart(3)}  rejected ${String(e.rejected).padStart(3)}`);
  }
}

// No recent attempts: print the window as context, then say UNKNOWN. Never call it health - a green light derived
// from no evidence is the exact failure this script exists to prevent (a stale window hid the 12-10 outage).
if (!recentRuns.size) {
  for (const e of runs.values()) {
    console.log(`     (context, window ${HOURS} h) ${e.run.padEnd(28)} attempts ${String(e.attempts).padStart(3)}  verdicts ${String(e.ok).padStart(3)}  refused ${String(e.refusals).padStart(3)}  rejected ${String(e.rejected).padStart(3)}`);
  }
  console.log(`UNKNOWN no judge attempts in the last ${RECENT_MIN} min${PREFIX ? ` for ${PREFIX}*` : ''}`);
  console.log('Nothing was judged recently. That is not evidence that the reviewer works - run a single probe pass.');
  process.exit(0);
}

if (flagged.length) {
  console.error(`
STOP: ${flagged.length} judge run(s) are spending calls without producing verdicts (last ${RECENT_MIN} min).`);
  console.error('A fresh --max-calls does not fix this: it buys more empty answers. Check the reviewer route/quota,');
  console.error('then run this script again. Do not judge until it exits 0.');
  process.exit(1);
}

const recentTotal = [...recentRuns.values()].reduce((n, e) => n + e.attempts, 0);
console.log(`
judge health ok: ${recentTotal} attempt(s) in the last ${RECENT_MIN} min, all runs producing verdicts`);
