#!/usr/bin/env node
'use strict';
/**
 * Preflight for the multi-script rounds.
 *
 * Three failures have each cost a round so far, and all three are detectable before a single paid call:
 *   - the local model server is down, so translation writes nothing while the log looks started;
 *   - a stale judge lock from a killed or rebooted pool blocks every judge pass;
 *   - a round has cells staged but no verdicts, so "judged" is assumed from the log rather than counted.
 *
 * It prints the state and exits non-zero when something must be fixed first.
 *
 *   node eval/scripts/multiscript_preflight.js [--round=ms3]
 */
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};
const problems = [];
const notes = [];

function checkOllama() {
  return new Promise(resolve => {
    const req = http.get({ host: '127.0.0.1', port: 11434, path: '/api/tags', timeout: 4000 }, res => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

function checkLock() {
  const p = path.join(ROOT, 'eval', 'reports', 'judge.lock');
  if (!fs.existsSync(p)) { notes.push('judge lock: free'); return; }
  let info = null;
  try { info = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { /* unreadable lock is still a lock */ }
  const pid = info && info.pid;
  let alive = false;
  if (pid) {
    try { process.kill(pid, 0); alive = true; } catch { alive = false; }
  }
  if (alive) notes.push(`judge lock: held by live pid ${pid} (${info.judge || 'unknown judge'})`);
  else problems.push(`judge lock: stale (pid ${pid || 'unknown'} is not running) - delete eval/reports/judge.lock`);
}

function countCells(round) {
  const base = path.join(ROOT, 'eval', 'runs', `steering-${round}`);
  if (!fs.existsSync(base)) return null;
  const arms = fs.readdirSync(base).filter(a => !a.startsWith('_') && fs.statSync(path.join(base, a)).isDirectory());
  const out = [];
  for (const arm of arms) {
    const transDir = path.join(base, arm);
    let cells = 0;
    for (const fam of fs.existsSync(transDir) ? fs.readdirSync(transDir) : []) {
      const d = path.join(transDir, fam);
      if (!fs.statSync(d).isDirectory()) continue;
      cells += fs.readdirSync(d).filter(f => f.endsWith('.json')).length;
    }
    const vDir = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`, 'verdicts_v3');
    let verdicts = 0;
    const walk = dir => {
      if (!fs.existsSync(dir)) return;
      for (const f of fs.readdirSync(dir)) {
        const full = path.join(dir, f);
        if (fs.statSync(full).isDirectory()) { if (!f.startsWith('_')) walk(full); continue; }
        if (f.endsWith('.json') && !f.includes('_manifest')) verdicts++;
      }
    };
    walk(vDir);
    out.push({ arm, cells, verdicts });
  }
  return out;
}

(async () => {
  const up = await checkOllama();
  if (up) notes.push('ollama: up');
  else problems.push('ollama: not answering on 127.0.0.1:11434 - start it before measuring, or translation writes nothing');

  checkLock();

  const round = arg('round', null);
  if (round) {
    const rows = countCells(round);
    if (!rows) problems.push(`round ${round}: no staged tree`);
    else {
      for (const r of rows) {
        const state = r.cells === 0 ? 'nothing staged' : (r.verdicts >= r.cells ? 'judged' : `${r.verdicts}/${r.cells} judged`);
        notes.push(`round ${round} ${r.arm}: ${r.cells} cells, ${state}`);
        if (r.cells > 0 && r.verdicts < r.cells) notes.push(`  -> ${round} ${r.arm} needs ${r.cells - r.verdicts} more judgement(s)`);
      }
    }
  }

  // A seed that refuses is silent unless the cell count is checked: wave 8's A0 held 8 of 16 cells and the four
  // missing ones would have been judged as "baseline cell missing" and filed as no-usable-attempt (state rule 19).
  // The baseline arm is a parameter: Plan A seeds B1 (minimal directive) rather than A0 (empty), and a coverage check
  // that hardcodes A0 would silently pass a round whose real baseline never generated.
  const baselineArm = String(arg('baseline-arm', 'A0'));
  const expectA0 = Number(arg('expect-baseline', arg('expect-a0', '0')));
  if (round && expectA0 > 0) {
    const rows = countCells(round) || [];
    const base = rows.find(r => r.arm === baselineArm);
    const have = base ? base.cells : 0;
    if (have < expectA0) problems.push(`round ${round} ${baselineArm}: ${have} cells staged, ${expectA0} expected - a seed was refused; seed or generate the missing baselines before judging`);
    else notes.push(`round ${round} ${baselineArm}: ${have}/${expectA0} expected cells staged`);
  }

  // Judge health, not judge presence: a pass that spends calls and returns nothing looks exactly like a pass that has
  // not run yet, because `judge_pool_exit.reason` says "call budget exhausted" in both cases.
  // The check is scoped to this round's runs and its output is forwarded, so a failure names the run and the reason.
  if (!process.argv.includes('--skip-judge-health')) {
    const { spawnSync } = require('child_process');
    // An outage is not round-local: the reviewer is one route. Check it globally, then report this round's slice for
    // context only - scoping the blocking decision to one round let ms14c scan clean while the reviewer was dead.
    const res = spawnSync(process.execPath, [path.join(__dirname, 'check_judge_health.js'), '--hours=3'], { encoding: 'utf8' });
    const out = String(res.stdout || '');
    const lines = out.split(String.fromCharCode(10));
    if (res.status === 0) {
      const unknown = lines.some(l => l.startsWith('UNKNOWN'));
      notes.push(unknown
        ? 'judge health: UNKNOWN (no judge attempts in the window) - not evidence that the judge works'
        : 'judge health: recent passes are producing verdicts');
    } else if (res.status === 1) {
      const fails = lines.filter(l => l.startsWith('FAIL') || l.trim().startsWith('last error'));
      problems.push('judge producing nothing - do not launch another judge pass (a fresh --max-calls buys empty answers):');
      for (const f of fails) problems.push(`  ${f.trim().replace(/^FAIL\s*/, '')}`);
    } else {
      problems.push(`judge health check FAILED TO RUN (exit ${res.status}): ${String(res.stderr || '').split(String.fromCharCode(10)).slice(0, 3).join(' ').trim() || 'no stderr'} - fix the checker, this is not a reviewer verdict`);
    }
    if (round) {
      const scoped = spawnSync(process.execPath, [path.join(__dirname, 'check_judge_health.js'), '--hours=24', `--prefix=steering-${round}-`], { encoding: 'utf8' });
      const sl = String(scoped.stdout || '').split(String.fromCharCode(10));
      const unknown = sl.some(l => l.startsWith('UNKNOWN'));
      const fails = sl.filter(l => l.startsWith('FAIL'));
      if (fails.length) problems.push(`round ${round} judge runs are failing: ${fails.map(f => f.trim()).join(' | ')}`);
      else if (unknown) notes.push(`round ${round}: no judge attempts yet - the round's own history proves nothing`);
      else notes.push(`round ${round}: judge runs in the last 24 h produced verdicts`);
    }
  }

  for (const n of notes) console.log(`ok   ${n}`);
  for (const p of problems) console.error(`FAIL ${p}`);
  console.log(`\n${problems.length ? 'fix the failures above before spending a call' : 'preflight clean'}`);
  process.exit(problems.length ? 1 : 0);
})();
