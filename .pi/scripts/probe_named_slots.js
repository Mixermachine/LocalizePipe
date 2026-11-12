#!/usr/bin/env node

/**
 * probe_named_slots.js
 *
 * A/B: does a named-slot manifest beat a bare "copy tokens exactly" rule?
 *
 *   V0  abstract rule only      (current production wording)
 *   V1  abstract rule + named slot manifest (ordered, named, currency-bound)
 *
 * Metric: order-sensitive slot verification from lib/token_slots.js.
 * Runs against the LOCAL Ollama instance (no remote GPU).
 *
 * Usage: node probe_named_slots.js --window --wait [--langs=de,ja,sd-Arab]
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { extractSlots, buildSlotManifest, verifySlots } = require('./lib/token_slots.js');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');
const REPORT = path.join(PROJECT_ROOT, '.pi', 'eval_reports', 'named_slots_probe.json');

const HOST = 'localhost';
const PORT = 11434;

const BOLD = '\x1b[1m', CYAN = '\x1b[36m', GREEN = '\x1b[32m', YELLOW = '\x1b[33m', GRAY = '\x1b[90m', RED = '\x1b[31m', MAGENTA = '\x1b[35m', RESET = '\x1b[0m';

const MODELS = [
  { id: 'index-translate:9b', slug: 'index-translate-9b', type: 'index', label: 'Index-Translate 9B' },
  { id: 'translategemma:12b', slug: 'translategemma-12b', type: 'gemma', label: 'TranslateGemma 12B' }
];

const NAMES = {
  de: 'German', ja: 'Japanese', ar: 'Arabic', 'sd-Arab': 'Sindhi', ckb: 'Central Kurdish (Sorani)', hu: 'Hungarian'
};

const ABSTRACT_RULE = 'Copy every placeholder token, format specifier, XML tag and currency symbol from the source text exactly, character for character, in its original position, without adding or removing characters.';

function maybeWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: Named Slot Probe';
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

function post(endpoint, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = http.request({
      hostname: HOST, port: PORT, path: endpoint, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 180000
    }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try {
          const j = JSON.parse(data);
          resolve((j.message ? j.message.content : j.response || '').trim());
        } catch { resolve(''); }
      });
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

function buildPrompt(model, text, targetName, tag, variant) {
  const manifest = variant === 'V1' ? buildSlotManifest(text) : '';
  const manifestClause = manifest ? `\n${manifest}` : '';

  if (model.type === 'index') {
    let sys = 'You are a professional mobile application UI localization engine.\n';
    sys += `Translate from English to ${targetName} (${tag}).\n`;
    sys += 'Translate as concise mobile application microcopy.\n';
    sys += 'Return only the translated text with zero commentary or preamble.\n';
    sys += ABSTRACT_RULE;
    sys += manifestClause;
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  let turn = `You are a professional English to ${targetName} (${tag}) mobile application translator.\n`;
  turn += 'Translate as concise mobile application microcopy.\n';
  turn += 'Return only the translated text with zero commentary or preamble.\n';
  turn += ABSTRACT_RULE;
  turn += manifestClause;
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

const isChatty = (out, src) => out.length > src.length * 3 + 40 || /\n\s*[*-]\s/.test(out);

async function main() {
  const args = process.argv.slice(2);
  if (maybeWindow(args)) return;

  const langsArg = args.find(a => a.startsWith('--langs='));
  const langs = langsArg ? langsArg.split('=')[1].split(',').map(s => s.trim()) : ['de', 'ja', 'sd-Arab'];

  const dataset = JSON.parse(fs.readFileSync(DATASET, 'utf8')).filter(s => extractSlots(s.text).length > 0);

  console.log(`${BOLD}${CYAN}================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}  Named Slot Manifest Probe (local Ollama)                       ${RESET}`);
  console.log(`${BOLD}${CYAN}================================================================${RESET}`);
  console.log(`Host:      ${HOST}:${PORT}`);
  console.log(`Languages: ${langs.join(', ')}`);
  console.log(`Strings:   ${dataset.length} (all slot-bearing corpus entries)`);
  console.log(`Models:    ${MODELS.map(m => m.id).join(', ')}`);
  console.log(`Variants:  V0 abstract rule | V1 abstract rule + named manifest\n`);

  const results = [];
  const total = MODELS.length * langs.length * dataset.length * 2;
  let done = 0;
  const started = Date.now();

  const tick = (label) => {
    done++;
    const elapsed = (Date.now() - started) / 1000;
    const rate = done / Math.max(1, elapsed);
    const eta = Math.max(0, (total - done) / Math.max(0.001, rate));
    const pct = Math.floor((done / total) * 100);
    const w = 24, f = Math.floor((pct / 100) * w);
    const bar = '#'.repeat(f) + '-'.repeat(w - f);
    process.stdout.write(`\r\x1b[K[${bar}] ${String(pct).padStart(3)}% | ${done}/${total} | ${elapsed.toFixed(0)}s | ETA ${eta.toFixed(0)}s | ${label.padEnd(40)}`);
  };

  for (const model of MODELS) {
    for (const tag of langs) {
      const targetName = NAMES[tag] || tag;
      for (const s of dataset) {
        for (const variant of ['V0', 'V1']) {
          let out = '';
          try {
            out = await post('/api/generate', {
              model: model.id, prompt: buildPrompt(model, s.text, targetName, tag, variant),
              stream: false, options: OPTIONS, keep_alive: '10m'
            });
          } catch (e) {
            out = '';
          }
          const norm = normalize(out, s.text);
          const check = verifySlots(s.text, norm);
          results.push({
            model: model.slug, lang: tag, string: s.id, variant,
            source: s.text, raw: out, normalized: norm,
            slot_ok: check.ok, issues: check.issues, chatty: isChatty(norm, s.text)
          });
          tick(`${model.slug} ${tag} ${s.id} ${variant}`);
        }
      }
    }
  }

  process.stdout.write('\n\n');
  await post('/api/generate', { model: 'index-translate:9b', prompt: '', keep_alive: 0 }).catch(() => {});
  await post('/api/generate', { model: 'translategemma:12b', prompt: '', keep_alive: 0 }).catch(() => {});

  // ---- Aggregate ----
  const table = {};
  for (const r of results) {
    const key = `${r.model}|${r.lang}|${r.variant}`;
    table[key] = table[key] || { ok: 0, n: 0, chatty: 0 };
    table[key].n++;
    if (r.slot_ok) table[key].ok++;
    if (r.chatty) table[key].chatty++;
  }

  console.log(`${BOLD}${MAGENTA}Slot integrity by model / language / variant${RESET}`);
  console.log(`${'model'.padEnd(20)} ${'lang'.padEnd(9)} ${'V0'.padEnd(12)} ${'V1'.padEnd(12)} ${'delta'.padEnd(8)} ${'chatty V0/V1'}`);
  console.log('-'.repeat(84));
  const keys = Object.keys(table).sort();
  for (let i = 0; i < keys.length; i += 3) {
    const group = keys.slice(i, i + 3);
    const byVar = (v) => {
      const k = group.find(x => x.endsWith('|' + v));
      if (!k) return { pct: '-', n: 0, ok: 0 };
      const t = table[k];
      return { pct: `${t.ok}/${t.n}`, n: t.n, ok: t.ok, chatty: t.chatty };
    };
    const v0 = byVar('V0'), v1 = byVar('V1');
    const [model, lang] = group[0].split('|');
    const delta = (typeof v1.ok === 'number' && typeof v0.ok === 'number') ? (v1.ok - v0.ok) : 0;
    console.log(`${model.padEnd(20)} ${lang.padEnd(9)} ${String(v0.pct).padEnd(12)} ${String(v1.pct).padEnd(12)} ${(delta >= 0 ? '+' + delta : String(delta)).padEnd(8)} ${String(v0.chatty || 0).padStart(3)}/${v1.chatty || 0}`);
  }

  const agg = (v, model) => {
    const rs = results.filter(r => r.variant === v && (!model || r.model === model));
    return `${rs.filter(r => r.slot_ok).length}/${rs.length}`;
  };
  console.log('');
  for (const model of [...MODELS.map(m => m.slug), 'all']) {
    console.log(`${(model + ' TOTAL').padEnd(30)} V0 ${agg('V0', model === 'all' ? null : model).padEnd(8)}  V1 ${agg('V1', model === 'all' ? null : model)}`);
  }

  console.log(`\n${BOLD}Failure detail (first 25)${RESET}`);
  results.filter(r => !r.slot_ok).slice(0, 25).forEach(r => {
    console.log(`  ${r.model} ${r.lang} ${r.string} ${r.variant}: ${r.issues.map(i => i.type + ':' + i.name).join(', ')}`);
    console.log(`    ${GRAY}${JSON.stringify(r.normalized.slice(0, 110))}${RESET}`);
  });

  fs.mkdirSync(path.dirname(REPORT), { recursive: true });
  fs.writeFileSync(REPORT, JSON.stringify({ generated_at: new Date().toISOString(), langs, results }, null, 2), 'utf8');
  console.log(`\n${GREEN}Report: ${REPORT}${RESET}`);
  console.log(`${GRAY}Console closing.${RESET}`);
}

main().catch(e => { console.error(`${RED}${e.message}${RESET}`); process.exit(1); });
