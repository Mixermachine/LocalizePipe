#!/usr/bin/env node

/**
 * probe_jargon_vs_abstract.js
 *
 * Isolates the variable: the literal printf specifier list from the campaign prompt
 * versus an abstract token rule. Everything else identical.
 *
 *   JARGON    'Preserve every format specifier (%s, %d, %.1f, %.2f) ... Keep preceding
 *              currency symbols ($%s) intact.'
 *   ABSTRACT  'Copy every placeholder token, format specifier, XML tag and currency
 *              symbol ... exactly, character for character, in its original position.'
 *
 * Runs on LOCAL Ollama. Visible console. Order/dup/percent-aware verification.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { extractSlots, verifySlots } = require('./lib/token_slots.js');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(ROOT, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');
const REPORT = path.join(ROOT, '.pi', 'eval_reports', 'jargon_vs_abstract_probe.json');

let HOST = process.env.OLLAMA_HOST_IP || 'localhost';
const PORT = 11434;
const PARTIAL = path.join(ROOT, '.pi', 'eval_reports', 'jargon_vs_abstract_probe.partial.jsonl');
const BOLD = '\x1b[1m', CYAN = '\x1b[36m', GREEN = '\x1b[32m', YELLOW = '\x1b[33m', GRAY = '\x1b[90m', RED = '\x1b[31m', MAGENTA = '\x1b[35m', RESET = '\x1b[0m';

const MODELS = [
  { id: 'translategemma:12b', slug: 'translategemma-12b', type: 'gemma' },
  { id: 'index-translate:9b', slug: 'index-translate-9b', type: 'index' }
];

const NAMES = { de: 'German', ja: 'Japanese', 'sd-Arab': 'Sindhi', ckb: 'Central Kurdish (Sorani)' };

const RULES = {
  JARGON: 'Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly as written in the source text without changing characters or adding spaces. Keep preceding currency symbols ($%s) intact.',
  ABSTRACT: 'Copy every placeholder token, format specifier, XML tag and currency symbol from the source text exactly, character for character, in its original position, without adding or removing characters.'
};

function maybeWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: Jargon vs Abstract Probe';
    const self = path.resolve(__filename);
    const pass = args.filter(a => a !== '--window' && a !== '--wait');
    pass.push('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const wait = args.includes('--wait');
    const startArgs = ['/c', 'start', `"${title}"`];
    if (wait) startArgs.push('/wait');
    startArgs.push('cmd.exe', '/c', `node "${self}" ${quoted}`);
    const child = spawn('cmd.exe', startArgs, { stdio: wait ? 'inherit' : 'ignore', windowsVerbatimArguments: true });
    if (wait) { child.on('exit', c => process.exit(c || 0)); return true; }
    child.unref();
    process.exit(0);
    return true;
  }
  return false;
}

function post(payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = http.request({
      hostname: HOST, port: PORT, path: '/api/generate', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 180000
    }, (res) => {
      let d = '';
      res.on('data', c => { d += c; });
      res.on('end', () => { try { resolve((JSON.parse(d).response || '').trim()); } catch { resolve(''); } });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.write(body);
    req.end();
  });
}

const OPTIONS = {
  temperature: 0.0, num_predict: 256, num_ctx: 2048,
  stop: ['<start_of_turn>', '<end_of_turn>', '<|im_end|>', '<|im_start|>', '<eos>']
};

function buildPrompt(model, text, targetName, tag, ruleName) {
  const rule = RULES[ruleName];
  if (model.type === 'index') {
    let sys = 'You are a professional mobile application UI localization engine.\n';
    sys += `Translate from English to ${targetName} (${tag}).\n`;
    sys += 'Translate as concise mobile application microcopy.\n';
    sys += 'Return only the translated text with zero commentary or preamble.\n';
    sys += rule;
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }
  let turn = `You are a professional English to ${targetName} (${tag}) mobile application translator.\n`;
  turn += 'Translate as concise mobile application microcopy.\n';
  turn += 'Return only the translated text with zero commentary or preamble.\n';
  turn += rule;
  turn += `\nPlease translate the following English text into ${targetName}:\n\n\n${text}`;
  return `<start_of_turn>user\n${turn}<end_of_turn>\n<start_of_turn>model\n`;
}

function normalize(raw, source) {
  if (!raw) return '';
  let c = raw;
  if (c.includes('</think>')) c = c.split('</think>').pop();
  c = c.replace(/^<think>[\s\S]*?<\/think>/i, '').trim();
  c = c.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (!source.trimEnd().endsWith('.') && c.endsWith('.') && !c.endsWith('...')) c = c.slice(0, -1).trim();
  return c;
}

async function main() {
  const args = process.argv.slice(2);
  if (maybeWindow(args)) return;

  const hostArg = args.find(a => a.startsWith('--host='));
  if (hostArg) HOST = hostArg.split('=')[1].trim();

  const langsArg = args.find(a => a.startsWith('--langs='));
  const langs = langsArg ? langsArg.split('=')[1].split(',').map(s => s.trim()) : ['de', 'sd-Arab'];
  const dataset = JSON.parse(fs.readFileSync(DATASET, 'utf8')).filter(s => extractSlots(s.text).length > 0);

  console.log(`${BOLD}${CYAN}================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}  Jargon vs Abstract token rule                                  ${RESET}`);
  console.log(`${BOLD}${CYAN}================================================================${RESET}`);
  console.log(`Host: ${HOST}:${PORT}`);
  console.log(`Languages: ${langs.join(', ')} | Strings: ${dataset.length} | Models: ${MODELS.map(m => m.slug).join(', ')}\n`);

  // Resume support: load completed keys from the append-only checkpoint
  const doneKeys = new Set();
  if (fs.existsSync(PARTIAL)) {
    for (const line of fs.readFileSync(PARTIAL, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line);
        doneKeys.add(`${r.model}|${r.lang}|${r.string}|${r.rule}`);
      } catch {}
    }
    console.log(`Resume: ${doneKeys.size} results already on disk, skipping those.\n`);
  } else {
    fs.mkdirSync(path.dirname(PARTIAL), { recursive: true });
  }

  const total = MODELS.length * langs.length * dataset.length * 2;
  let done = 0;
  const t0 = Date.now();
  let results = [];

  for (const model of MODELS) {
    for (const tag of langs) {
      for (const s of dataset) {
        for (const ruleName of ['JARGON', 'ABSTRACT']) {
          const key = `${model.slug}|${tag}|${s.id}|${ruleName}`;
          if (doneKeys.has(key)) { done++; continue; }
          let out = '';
          try {
            out = await post({ model: model.id, prompt: buildPrompt(model, s.text, NAMES[tag] || tag, tag, ruleName), stream: false, options: OPTIONS, keep_alive: '10m' });
          } catch {}
          const norm = normalize(out, s.text);
          const check = verifySlots(s.text, norm);
          const row = { model: model.slug, lang: tag, string: s.id, rule: ruleName, source: s.text, normalized: norm, ok: check.ok, issues: check.issues };
          results.push(row);
          fs.appendFileSync(PARTIAL, JSON.stringify(row) + '\n', 'utf8');
          doneKeys.add(key);
          done++;
          const pct = Math.floor((done / total) * 100);
          const el = (Date.now() - t0) / 1000;
          const eta = Math.max(0, (total - done) / Math.max(0.001, done / el));
          const w = 24, f = Math.floor((pct / 100) * w);
          process.stdout.write(`\r\x1b[K[${'#'.repeat(f)}${'-'.repeat(w - f)}] ${String(pct).padStart(3)}% | ${done}/${total} | ${el.toFixed(0)}s | ETA ${eta.toFixed(0)}s | ${model.slug} ${tag} ${s.id} ${ruleName}   `);
        }
      }
    }
  }

  // Rebuild from checkpoint so a resumed run aggregates every result, not just new ones
  results = (() => {
    const rows = [];
    for (const line of fs.readFileSync(PARTIAL, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { rows.push(JSON.parse(line)); } catch {}
    }
    return rows;
  })();

  process.stdout.write('\n\n');
  for (const m of MODELS) await post({ model: m.id, prompt: '', keep_alive: 0 }).catch(() => {});

  const count = (model, lang, rule) => {
    const rs = results.filter(r => r.model === model && r.lang === lang && r.rule === rule);
    return { ok: rs.filter(r => r.ok).length, n: rs.length };
  };

  console.log(`${BOLD}${MAGENTA}Slot integrity: JARGON vs ABSTRACT${RESET}`);
  console.log(`${'model'.padEnd(20)} ${'lang'.padEnd(9)} ${'JARGON'.padEnd(10)} ${'ABSTRACT'.padEnd(10)} ${'delta'.padEnd(8)}`);
  console.log('-'.repeat(60));
  for (const m of MODELS) for (const l of langs) {
    const j = count(m.slug, l, 'JARGON'), a = count(m.slug, l, 'ABSTRACT');
    console.log(`${m.slug.padEnd(20)} ${l.padEnd(9)} ${`${j.ok}/${j.n}`.padEnd(10)} ${`${a.ok}/${a.n}`.padEnd(10)} ${(a.ok - j.ok >= 0 ? '+' + (a.ok - j.ok) : a.ok - j.ok)}`);
  }
  const jt = results.filter(r => r.rule === 'JARGON'), at = results.filter(r => r.rule === 'ABSTRACT');
  console.log('-'.repeat(60));
  console.log(`${'TOTAL'.padEnd(30)} ${`${jt.filter(r => r.ok).length}/${jt.length}`.padEnd(10)} ${`${at.filter(r => r.ok).length}/${at.length}`.padEnd(10)} ${at.filter(r => r.ok).length - jt.filter(r => r.ok).length >= 0 ? '+' : ''}${at.filter(r => r.ok).length - jt.filter(r => r.ok).length}`);

  console.log(`\n${BOLD}JARGON failures${RESET}`);
  jt.filter(r => !r.ok).forEach(r => {
    console.log(`  ${r.model} ${r.lang} ${r.string}: ${r.issues.map(i => i.type).join(', ')}`);
    console.log(`    ${GRAY}${JSON.stringify(r.normalized.slice(0, 110))}${RESET}`);
  });
  console.log(`\n${BOLD}ABSTRACT failures${RESET}`);
  at.filter(r => !r.ok).forEach(r => {
    console.log(`  ${r.model} ${r.lang} ${r.string}: ${r.issues.map(i => i.type).join(', ')}`);
    console.log(`    ${GRAY}${JSON.stringify(r.normalized.slice(0, 110))}${RESET}`);
  });

  fs.mkdirSync(path.dirname(REPORT), { recursive: true });
  fs.writeFileSync(REPORT, JSON.stringify({ generated_at: new Date().toISOString(), langs, results }, null, 2), 'utf8');
  console.log(`\n${GREEN}Report: ${REPORT}${RESET}\n${GRAY}Console closing.${RESET}`);
}

main().catch(e => { console.error(RED + e.message + RESET); process.exit(1); });
