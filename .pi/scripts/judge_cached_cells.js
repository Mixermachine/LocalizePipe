#!/usr/bin/env node
/**
 * judge_cached_cells.js — one-off: judge cells whose translations are already
 * cached in eval_steeredshipped_translations but have no verdict yet. No GPU work.
 *
 * Usage:
 *   node judge_cached_cells.js --cells=sm,su,tk --family=index-translate-9b
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(ROOT, '.pi', 'eval_dataset', 'routing_dataset.json');
const TRANS_DIR = path.join(ROOT, '.pi', 'eval_steeredshipped_translations');
const VERDICT_DIR = path.join(ROOT, '.pi', 'eval_steeredshipped_verdicts');
const PROGRESS = path.join(ROOT, '.pi', 'eval_reports', 'pending_steered_progress.log');

const JUDGE = 'opencode-go/glm-5.3';
const JUDGE_THINKING = 'off';
const PI_LAUNCHER = path.join(os.homedir(), '.pi', 'agent', 'bin', 'pi-launcher.js');
const JUDGE_TIMEOUT_MS = 300000;
const C = { r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', red: '\x1b[31m', b: '\x1b[1m' };

const FAMILIES = {
  'translategemma-12b': 'translategemma:12b',
  'index-translate-9b': 'index-translate:9b',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b',
};

const args = process.argv.slice(2);
function maybeWindow() {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: judge cached translations';
    const pass = args.filter(a => a !== '--window' && a !== '--wait').concat('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const startArgs = ['/c', 'start', `"${title}"`];
    if (args.includes('--wait')) startArgs.push('/wait');
    startArgs.push('cmd.exe', '/c', `node "${path.resolve(__filename)}" ${quoted}`);
    const child = spawn('cmd.exe', startArgs, { stdio: args.includes('--wait') ? 'inherit' : 'ignore', windowsVerbatimArguments: true });
    if (args.includes('--wait')) { child.on('exit', c => process.exit(c || 0)); return true; }
    child.unref(); process.exit(0);
  }
  return false;
}

const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));

function buildJudge(tag, name, model, directive, translations, slotIssues) {
  const rows = translations.map(t => `${t.id}\t${t.source_text}\t${t.normalized_translation}`).join('\n');
  const slot = slotIssues.length === 0
    ? 'All 44 strings passed deterministic placeholder/token verification.'
    : `WARNING: ${slotIssues.length} strings had deterministic slot corruption:\n` + slotIssues.map(s => `  - ${s.id}: ${s.issues.map(i => i.message).join('; ')}`).join('\n');
  return `You are an expert localization quality judge for ${name} (${tag}).
Evaluation Model: ${model}
Shipped Steering Directive: "${directive}"

DETERMINISTIC SLOT REPORT:
${slot}

RUBRIC (0-10 each): lexical_ui_naturalness, grammar_morphology, script_fidelity, placeholder_markup_integrity.
pure_linguistic_score = 0.55*lexical + 0.45*grammar
overall_score = 0.35*placeholder + 0.25*lexical + 0.25*grammar + 0.15*script

TIERS: EXCELLENT >=9.0 AND placeholder>=9.5 AND script>=9.5; GOOD >=7.5 AND placeholder>=8.5 AND script>=9.0; ACCEPTABLE >=6.0 AND script>=9.0; else NOT_RECOMMENDED.
KNOCKOUT: placeholder<7.0 OR script<9.0 => knockout_triggered true and tier NOT_RECOMMENDED.

TRANSLATIONS (TSV: id<TAB>source<TAB>target):
${rows}

DO NOT REASON. Answer instantly.

Respond with ONLY valid JSON:
{"target_tag":"${tag}","scores":{"lexical_ui_naturalness":n,"grammar_morphology":n,"script_fidelity":n,"placeholder_markup_integrity":n},"pure_linguistic_score":n,"overall_score":n,"tier":"...","knockout_triggered":bool,"knockout_reason":null,"summary_notes":"..."}`;
}

function judge(prompt, judgeId, thinking) {
  return new Promise((resolve, reject) => {
    const argv = [PI_LAUNCHER, '-p', '--no-tools', '--model', judgeId];
    if (thinking) argv.push('--thinking', thinking);
    argv.push(prompt);
    const child = spawn(process.execPath, argv,
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', c => out += c);
    child.stderr.on('data', c => err += c);
    const timer = setTimeout(() => { child.kill(); reject(new Error('judge timeout')); }, JUDGE_TIMEOUT_MS);
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`judge exit ${code}: ${err.trim().slice(0, 160)}`));
      let text = out.replace(/<think[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '');
      const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced) text = fenced[1];
      const a = text.indexOf('{'), b = text.lastIndexOf('}');
      if (a < 0 || b < 0) return reject(new Error(`no JSON in judge output: ${out.trim().slice(0, 120)}`));
      try { resolve(JSON.parse(text.slice(a, b + 1))); } catch (e) { reject(new Error('judge JSON parse: ' + e.message)); }
    });
  });
}

(async () => {
  if (maybeWindow()) return;
  const { verifySlots } = require('./lib/token_slots');
  const cellsArg = args.find(a => a.startsWith('--cells='));
  const familyArg = args.find(a => a.startsWith('--family='));
  const judgeArg = args.find(a => a.startsWith('--judge='));
  const judgeId = judgeArg ? judgeArg.split('=')[1] : JUDGE;
  const thinkArg = args.find(a => a.startsWith('--thinking='));
  const judgeThinking = thinkArg ? thinkArg.split('=')[1] : JUDGE_THINKING;
  const maxJudgesArg = args.find(a => a.startsWith('--max-judges='));
  const MAX_JUDGES = Math.max(1, parseInt(maxJudgesArg ? maxJudgesArg.split('=')[1] : '3', 10));

  const jobs = [];
  if (cellsArg && familyArg) {
    const family = familyArg.split('=')[1];
    const model = FAMILIES[family];
    if (!model) { console.error(`unknown family ${family}`); process.exit(1); }
    for (const tag of cellsArg.split('=')[1].split(',').map(s => s.trim()).filter(Boolean)) {
      jobs.push({ family, model, tag });
    }
  } else {
    for (const [family, model] of Object.entries(FAMILIES)) {
      const fDir = path.join(TRANS_DIR, family);
      if (!fs.existsSync(fDir)) continue;
      for (const file of fs.readdirSync(fDir)) {
        if (!file.endsWith('.json')) continue;
        const tag = file.replace(/\.json$/, '');
        const vPath = path.join(VERDICT_DIR, family, `${tag}.json`);
        if (!fs.existsSync(vPath)) jobs.push({ family, model, tag });
      }
    }
  }

  console.log(`${C.b}Judging ${jobs.length} cached translation cell(s) (concurrency=${MAX_JUDGES})${C.r}`);
  console.log(`Judge: ${judgeId} (thinking: ${judgeThinking})`);
  let done = 0, failed = 0, active = 0, idx = 0;

  async function worker() {
    while (idx < jobs.length) {
      const jobIdx = idx++;
      const { family, model, tag } = jobs[jobIdx];
      const lang = ds.languages[tag];
      if (!lang) { console.log(`  [${jobIdx + 1}/${jobs.length}] ${tag}/${family} unknown tag, skipped`); failed++; continue; }
      const vPath = path.join(VERDICT_DIR, family, `${tag}.json`);
      if (fs.existsSync(vPath)) { console.log(`  [${jobIdx + 1}/${jobs.length}] ${tag}/${family} verdict exists, skipped`); continue; }
      const tPath = path.join(TRANS_DIR, family, `${tag}.json`);
      if (!fs.existsSync(tPath)) { console.log(`  [${jobIdx + 1}/${jobs.length}] ${tag}/${family} no cached translations, skipped`); failed++; continue; }
      const translations = JSON.parse(fs.readFileSync(tPath, 'utf8'));
      const slotIssues = [];
      for (const t of translations) {
        const v = verifySlots(t.source_text, t.normalized_translation);
        if (!v.ok) slotIssues.push({ id: t.id, issues: v.issues });
      }
      const prompt = buildJudge(tag, lang.displayName, model, lang.suppliedDirective || '', translations, slotIssues);
      const t0 = Date.now();
      active++;
      process.stdout.write(`\r\x1b[K${C.c}[in-flight: ${active} | done: ${done}/${jobs.length}] starting ${tag}/${family}...${C.r}`);
      try {
        let verdict = null;
        for (let attempt = 1; attempt <= 2 && !verdict; attempt++) {
          try { verdict = await judge(prompt, judgeId, judgeThinking); }
          catch (e) { if (attempt === 2) throw e; }
        }
        verdict.timestamp = new Date().toISOString();
        verdict.reviewer_model = judgeId;
        verdict.reviewer_thinking = judgeThinking;
        verdict.eval_model_slug = family;
        verdict.target_tag = tag;
        fs.mkdirSync(path.dirname(vPath), { recursive: true });
        fs.writeFileSync(vPath, JSON.stringify(verdict, null, 2));
        done++;
        active--;
        const secs = ((Date.now() - t0) / 1000).toFixed(0);
        fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${tag}/${family} ${verdict.overall_score} ${verdict.tier} slots=${slotIssues.length} ${secs}s\n`);
        console.log(`\r\x1b[K  [${done + failed}/${jobs.length}] ${tag.padEnd(8)} ${family.padEnd(20)} ${C.g}${String(verdict.overall_score).padEnd(5)} ${verdict.tier}${C.r} slots=${slotIssues.length} ${secs}s`);
      } catch (err) {
        failed++;
        active--;
        fs.appendFileSync(PROGRESS, `${new Date().toISOString()} ${tag}/${family} FAILED ${err.message}\n`);
        console.log(`\r\x1b[K  [${done + failed}/${jobs.length}] ${tag.padEnd(8)} ${family.padEnd(20)} ${C.red}FAILED ${err.message.slice(0, 80)}${C.r}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(MAX_JUDGES, jobs.length || 1) }, () => worker()));
  console.log(`\n${C.b}done ${done}, failed ${failed}${C.r}`);
})().catch(e => { console.error('fatal:', e.message); process.exit(1); });
