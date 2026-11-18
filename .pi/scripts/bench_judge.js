#!/usr/bin/env node
/**
 * bench_judge.js — measure judge latency/validity for one existing translation set.
 * No GPU work: reads a translation file, builds the rubric prompt, calls `pi -p`.
 *
 *   node bench_judge.js --model=opencode-go/gemini-4-argon --thinking=off --compact
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(ROOT, '.pi', 'eval_dataset', 'routing_dataset.json');

const args = process.argv.slice(2);
const arg = (k, d) => { const a = args.find(x => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const MODEL = arg('model', 'opencode-go/gemini-4-argon');
const THINKING = arg('thinking', null);
const COMPACT = args.includes('--compact');
const TAG = arg('tag', 'fr');
const FAMILY = arg('family', 'translategemma-12b');
const TIMEOUT = parseInt(arg('timeout', '300'), 10) * 1000;

const transFile = path.join(ROOT, '.pi', 'eval_steeredshipped_translations', FAMILY, `${TAG}.json`);
const translations = JSON.parse(fs.readFileSync(transFile, 'utf8'));
const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
const lang = ds.languages[TAG];
const directive = lang.suppliedDirective || '';
const modelTag = { 'translategemma-12b': 'translategemma:12b', 'index-translate-9b': 'index-translate:9b', 'translategemma-27b': 'translategemma:27b', 'index-translate-35b': 'index-translate:35b' }[FAMILY];

const rows = translations.map(t => ({ id: t.id, source: t.source_text, context: t.context, target: t.normalized_translation }));
const payload = COMPACT
  ? translations.map(t => `${t.id}\t${t.source_text}\t${t.normalized_translation}`).join('\n')
  : JSON.stringify(rows, null, 2);

const prompt = `You are an expert localization quality judge for ${lang.displayName} (${TAG}).
Model under test: ${modelTag}
Shipped steering directive: "${directive}"

Score each dimension 0-10:
- lexical_ui_naturalness
- grammar_morphology
- script_fidelity
- placeholder_markup_integrity

${COMPACT ? 'TRANSLATIONS (TSV: id<TAB>source<TAB>target):' : 'TRANSLATIONS:'}
${payload}

Reply with ONLY this JSON, no prose:
{"target_tag":"${TAG}","scores":{"lexical_ui_naturalness":n,"grammar_morphology":n,"script_fidelity":n,"placeholder_markup_integrity":n},"overall_score":n,"tier":"EXCELLENT|GOOD|ACCEPTABLE|NOT_RECOMMENDED","knockout_triggered":false,"summary_notes":"one sentence"}`;

fs.writeFileSync(path.join(ROOT, '.pi', 'eval_reports', '.bench_prompt.txt'), prompt);

const PI_LAUNCHER = path.join(os.homedir(), '.pi', 'agent', 'bin', 'pi-launcher.js');
const argv = [PI_LAUNCHER, '-p', '--no-tools', '--model', MODEL];
if (THINKING) argv.push('--thinking', THINKING);
argv.push(prompt);

console.log(`model=${MODEL} thinking=${THINKING || '(default medium)'} payload=${COMPACT ? 'compact-TSV' : 'pretty-JSON'} promptChars=${prompt.length}`);

const t0 = Date.now();
const child = spawn(process.execPath, argv, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true });
let out = '', err = '';
child.stdout.on('data', c => out += c);
child.stderr.on('data', c => err += c);
const timer = setTimeout(() => { child.kill(); console.log(`TIMEOUT after ${TIMEOUT / 1000}s`); process.exit(3); }, TIMEOUT);

child.on('close', code => {
  clearTimeout(timer);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const a = out.indexOf('{'), b = out.lastIndexOf('}');
  let parsed = null;
  if (a >= 0 && b > a) { try { parsed = JSON.parse(out.slice(a, b + 1)); } catch {} }
  console.log(`exit=${code} wall=${secs}s validJson=${Boolean(parsed)} chars=${out.length}`);
  if (parsed) console.log('score=', parsed.overall_score, 'tier=', parsed.tier, 'scores=', JSON.stringify(parsed.scores));
  else console.log('raw head:', out.slice(0, 200).replace(/\n/g, ' '), '| err:', err.slice(0, 200).replace(/\n/g, ' '));
});
