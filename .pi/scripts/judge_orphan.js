#!/usr/bin/env node
/**
 * One-shot recovery judge: re-runs an orphaned .judge_*.txt prompt through the
 * configured judge model and writes the missing verdict JSON.
 * Usage: node .pi/scripts/judge_orphan.js --prompt="<.judge file>" --tag=mg --family=translategemma-27b
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const VERDICT_DIR = path.join(ROOT, '.pi', 'eval_steeredshipped_verdicts');
const PROGRESS = path.join(ROOT, '.pi', 'eval_reports', 'pending_steered_progress.log');
const JUDGE = 'opencode-go/glm-5.3';
const JUDGE_THINKING = 'off';
const JUDGE_TIMEOUT_MS = 300000;

const argv = process.argv.slice(2);
const get = k => { const a = argv.find(x => x.startsWith(`--${k}=`)); return a ? a.split('=').slice(1).join('=') : null; };
const promptPath = get('prompt');
const tag = get('tag');
const family = get('family');
if (!promptPath || !tag || !family) { console.error('need --prompt= --tag= --family='); process.exit(1); }

function maybeWindow() {
  if (argv.includes('--window') && !argv.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: orphan judge recovery';
    const pass = argv.filter(a => a !== '--window').concat('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const child = spawn('cmd.exe', ['/c', 'start', `"${title}"`, 'cmd.exe', '/c', `node "${__filename}" ${quoted}`],
      { stdio: 'ignore', windowsVerbatimArguments: true });
    child.unref(); process.exit(0);
  }
  return false;
}

async function main() {
  if (maybeWindow()) return;
  const t0 = Date.now();
  process.stdout.write(`judging ${tag}/${family} \r`);
  const out = await new Promise((resolve, reject) => {
    const a = ['-p', '--model', JUDGE];
    if (JUDGE_THINKING) a.push('--thinking', JUDGE_THINKING);
    a.push(`Read "${promptPath}" and output ONLY the JSON verdict.`);
    const child = spawn('pi', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], shell: true });
    let s = '', e = '';
    child.stdout.on('data', c => { s += c; process.stdout.write(`\rjudging ${tag}/${family} ${s.length}B\r`); });
    child.stderr.on('data', c => e += c);
    const timer = setTimeout(() => { child.kill(); reject(new Error('judge timeout')); }, JUDGE_TIMEOUT_MS);
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`judge exit ${code}: ${e.slice(0, 160)}`));
      const i = s.indexOf('{'), j = s.lastIndexOf('}');
      if (i < 0 || j < 0) return reject(new Error('no JSON in judge output'));
      try { resolve(JSON.parse(s.slice(i, j + 1))); } catch (err) { reject(new Error('judge JSON parse: ' + err.message)); }
    });
  });
  out.timestamp = new Date().toISOString();
  out.reviewer_model = JUDGE;
  out.reviewer_thinking = JUDGE_THINKING;
  out.eval_model_slug = family;
  out.target_tag = tag;
  const vPath = path.join(VERDICT_DIR, family, `${tag}.json`);
  fs.mkdirSync(path.dirname(vPath), { recursive: true });
  fs.writeFileSync(vPath, JSON.stringify(out, null, 2));
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${tag}/${family} ${out.overall_score} ${out.tier} recovery ${secs}s\n`);
  console.log(`\nverdict: ${out.overall_score} ${out.tier} (${secs}s) -> ${vPath}`);
  try { fs.unlinkSync(promptPath); } catch {}
}

main().catch(e => { console.error('fatal:', e.message); process.exit(1); });
