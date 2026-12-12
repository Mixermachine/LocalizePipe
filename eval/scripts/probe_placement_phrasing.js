#!/usr/bin/env node
/**
 * probe_placement_phrasing.js — where should the placement note live?
 *
 * Index-Translate 9B is a ChatML completion model: the user turn is prompt, not conversation. A
 * placement sentence printed inside the user turn gets continued into the answer — 59 of 65 German
 * cells echoed it. Gemma's template is unaffected. This probe varies the placement's position only,
 * on the rows that matter, and reports what each variant does to length and to row 8's sense.
 *
 * Usage: node eval/scripts/probe_placement_phrasing.js [--model=index-translate:9b] [--tag=de]
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };

const HOST = process.env.OLLAMA_HOST || '192.168.178.41';
const PORT = 11434;
const MODEL = arg('model', 'index-translate:9b');
const TAG = arg('tag', 'de');
const NAME = arg('name', 'German');

const corpus = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json'), 'utf8'));
const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json'), 'utf8'));
const directive = String(ds.languages[TAG].suppliedDirective || '').trim();

// The rows worth testing: the proximity probe, two rows the 9B echoed, the permission modal, the
// price line, and a long sentence as a control.
const ROWS = [5, 8, 17, 19, 24, 43];

function call(prompt) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: MODEL, prompt, stream: false, keep_alive: '5m',
      options: { temperature: 0.1, top_p: 0.9, num_predict: 256 },
    });
    const req = http.request({
      host: HOST, port: PORT, path: '/api/generate', method: 'POST', timeout: 240000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d).response || ''); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function normalize(raw) {
  let c = String(raw || '');
  if (c.includes('</think>')) c = c.split('</think>').pop();
  return c.replace(/^<think>[\s\S]*?<\/think>/i, '').replace(/^[\s"'\u201C\u201D]+|[\s"'\u201C\u201D]+$/g, '').trim();
}

const SYSTEM = [
  'You are a professional mobile application UI localization engine.',
  `Translate from English to ${NAME} (${TAG}).`,
  'Translate as concise mobile application microcopy.',
  'Return only the translated text with zero commentary or preamble.',
  'Keep every placeholder and tag exactly as written.',
  directive,
].filter(Boolean).join('\n');

const chatml = (system, user) => `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;

const VARIANTS = {
  // What shipped in the sweep: placement in the user turn, with an instruction not to mention it.
  'A user-turn': (src, ctx) => chatml(SYSTEM, `Placement (use it to choose the sense; do not translate it, do not mention it): ${ctx}\nText: ${src}`),
  // Placement as system metadata: the user turn stays a bare translation request.
  'B system': (src, ctx) => chatml(`${SYSTEM}\nPlacement of the string, for sense only: ${ctx}`, `Text: ${src}`),
  // Text first, placement after: the model answers from the text it sees first.
  'C after': (src, ctx) => chatml(SYSTEM, `Text: ${src}\nPlacement of this string (metadata, not part of it): ${ctx}`),
  // No label, bracketed, on one line.
  'D bracket': (src, ctx) => chatml(SYSTEM, `[${ctx}]\nText: ${src}`),
  // Control: the blind prompt, no placement at all.
  'E none': (src) => chatml(SYSTEM, `Text: ${src}`),
};

(async () => {
  console.log(`model=${MODEL} tag=${TAG} directive=${directive ? `${directive.split(/\s+/).length}w` : 'none'}`);
  const results = {};
  for (const [name, build] of Object.entries(VARIANTS)) {
    results[name] = [];
    for (const row of ROWS) {
      const item = corpus[row - 1];
      const raw = await call(build(item.text, item.context || ''));
      const out = normalize(raw);
      const bloated = item.text.length < 40 && out.length > Math.max(2.5 * item.text.length, item.text.length + 25);
      results[name].push({ row, source: item.text, out, bloated });
    }
    process.stdout.write(`\r done ${name}          \n`);
  }

  for (const row of ROWS) {
    const item = corpus[row - 1];
    console.log(`\n=== row ${row}  ${JSON.stringify(item.text)}`);
    console.log(`    placement: ${item.context}`);
    for (const name of Object.keys(VARIANTS)) {
      const r = results[name].find(x => x.row === row);
      console.log(`  ${name.padEnd(11)} ${r.bloated ? 'BLOATED ' : '        '}${JSON.stringify(r.out)}`);
    }
  }

  // Summary: which variants leak, and what each does to the proximity probe.
  console.log('\n=== summary');
  for (const name of Object.keys(VARIANTS)) {
    const rows = results[name];
    const leaks = rows.filter(r => r.bloated).map(r => r.row);
    const close = rows.find(r => r.row === 8).out;
    console.log(`  ${name.padEnd(11)} leaked rows [${leaks.join(',')}]  row8=${JSON.stringify(close)}`);
  }
})();
