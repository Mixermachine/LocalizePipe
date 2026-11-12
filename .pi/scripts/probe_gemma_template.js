#!/usr/bin/env node

/**
 * probe_gemma_template.js
 *
 * A/B probe: is the hand-rolled TranslateGemma envelope producing the
 * catastrophic results seen in the elevation campaign, or is the model
 * genuinely weak on these languages?
 *
 * Variants:
 *   A  hand-rolled envelope currently in use (long user turn + "\n\n\n" + text)
 *   B  canonical TranslateGemma minimal user turn + "\n\n" + text
 *   C  /api/chat with the model's real Ollama chat template (system + user roles)
 *
 * Usage: node probe_gemma_template.js --window --wait --lang=sd-Arab
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');

const HOST = '192.168.178.41';
const PORT = 11434;
const MODEL = 'translategemma:12b';

const BOLD = '\x1b[1m', CYAN = '\x1b[36m', GREEN = '\x1b[32m', YELLOW = '\x1b[33m', GRAY = '\x1b[90m', RED = '\x1b[31m', RESET = '\x1b[0m';

const NAMES = {
  'sd-Arab': 'Sindhi', 'ckb': 'Central Kurdish (Sorani)', 'sm': 'Samoan', 'ba': 'Bashkir', 'iw': 'Hebrew'
};

const STRING_IDS = [
  'btn_close_verb', 'label_close_adj', 'err_required', 'badge_stock',
  'fmt_currency_range', 'dialog_sync_conflict_long', 'fmt_greeting_single', 'btn_save'
];

function maybeWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: TranslateGemma Template Probe';
    const self = path.resolve(__filename);
    const pass = args.filter(a => a !== '--window' && a !== '--wait');
    pass.push('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const wait = args.includes('--wait');
    const startArgs = ['/c', 'start', `"${title}"`];
    if (wait) startArgs.push('/wait');
    startArgs.push('cmd.exe', '/c', `node "${self}" ${quoted}`);
    const child = spawn('cmd.exe', startArgs, { stdio: wait ? 'inherit' : 'ignore', windowsVerbatimArguments: true });
    if (wait) { child.on('exit', c => process.exit(c || 0)); return; }
    child.unref();
    process.exit(0);
  }
}

function post(endpoint, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = http.request({
      hostname: HOST, port: PORT, path: endpoint, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 120000
    }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve(parsed.message ? parsed.message.content.trim() : (parsed.response || '').trim());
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

function variantA(text, targetName, tag, instruction) {
  let turn = `You are a professional English to ${targetName} (${tag}) mobile application translator.\n`;
  turn += 'Translate as concise mobile application microcopy.\n';
  turn += 'Return only the translated text with zero commentary or preamble.\n';
  turn += 'Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly as written in the source text without changing characters or adding spaces. Keep preceding currency symbols ($%s) intact.';
  turn += `\nLanguage-specific guidance:\n${instruction}`;
  turn += `\nPlease translate the following English text into ${targetName}:\n\n\n${text}`;
  return `<start_of_turn>user\n${turn}<end_of_turn>\n<start_of_turn>model\n`;
}

function variantB(text, targetName) {
  return `<start_of_turn>user\nTranslate the following text from English into ${targetName}:\n\n${text}<end_of_turn>\n<start_of_turn>model\n`;
}

function variantB2(text, targetName) {
  return `<start_of_turn>user\nTranslate from English to ${targetName}:\n\n\n${text}<end_of_turn>\n<start_of_turn>model\n`;
}

// A' = current envelope but with an abstract token rule (no literal % examples)
function variantA2(text, targetName, tag, instruction) {
  let turn = `You are a professional English to ${targetName} (${tag}) mobile application translator.\n`;
  turn += 'Translate as concise mobile application microcopy.\n';
  turn += 'Return only the translated text with zero commentary or preamble.\n';
  turn += 'Copy every placeholder token, format specifier, XML tag and currency symbol from the source text exactly, character for character, in its original position.';
  turn += `\nLanguage-specific guidance:\n${instruction}`;
  turn += `\nPlease translate the following English text into ${targetName}:\n\n\n${text}`;
  return `<start_of_turn>user\n${turn}<end_of_turn>\n<start_of_turn>model\n`;
}

async function main() {
  const args = process.argv.slice(2);
  maybeWindow(args);

  const langArg = args.find(a => a.startsWith('--lang='));
  const tag = langArg ? langArg.split('=')[1] : 'sd-Arab';
  const targetName = NAMES[tag] || tag;

  const custom = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, '.pi', 'eval_dataset', 'custom_steering_instructions.json'), 'utf8'));
  const instruction = (custom[tag] && custom[tag].instruction)
    || 'Translate into standard mobile UI microcopy. Use concise imperative verb forms for buttons and clear phrasing for dialogs.';

  const dataset = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const strings = dataset.filter(s => STRING_IDS.includes(s.id));

  console.log(`${BOLD}${CYAN}TranslateGemma 12B Template Probe${RESET}`);
  console.log(`Language: ${tag} (${targetName})`);
  console.log(`Strings:  ${strings.length}`);
  console.log(`Template: ${JSON.stringify(await post('/api/chat', { model: MODEL, messages: [{ role: 'user', content: 'x' }], stream: false, options: { num_predict: 1 } }).then(() => 'loaded').catch(() => 'n/a'))}\n`);

  const rows = [];

  for (const s of strings) {
    const pA = variantA(s.text, targetName, tag, instruction);
    const pB = variantB(s.text, targetName);
    const pB2 = variantB2(s.text, targetName);

    const a = await post('/api/generate', { model: MODEL, prompt: pA, stream: false, options: OPTIONS, keep_alive: '10m' });
    const b = await post('/api/generate', { model: MODEL, prompt: pB, stream: false, options: OPTIONS, keep_alive: '10m' });
    const b2 = await post('/api/generate', { model: MODEL, prompt: pB2, stream: false, options: OPTIONS, keep_alive: '10m' });
    const a2 = await post('/api/generate', { model: MODEL, prompt: variantA2(s.text, targetName, tag, instruction), stream: false, options: OPTIONS, keep_alive: '10m' });
    const c = await post('/api/chat', {
      model: MODEL, stream: false, keep_alive: '10m',
      messages: [
        { role: 'system', content: `You are a professional English to ${targetName} mobile UI translator. Return only the translated text.` },
        { role: 'user', content: s.text }
      ],
      options: OPTIONS
    });

    const expectPh = s.expected_placeholders || [];
    const integrity = (out) => {
      if (!expectPh.length) return '-';
      const missing = expectPh.filter(p => !out.includes(p));
      return missing.length ? `MISSING ${missing.join(',')}` : 'ok';
    };

    rows.push({ id: s.id, src: s.text, A: a, B: b, B2: b2, A2: a2, C: c });
    console.log(`${BOLD}${s.id}${RESET}  ${GRAY}src: ${JSON.stringify(s.text)}${RESET}`);
    console.log(`  A  hand-rolled long  : ${JSON.stringify(a)}   ${integrity(a)}`);
    console.log(`  A' abstract token   : ${JSON.stringify(a2)}   ${integrity(a2)}`);
    console.log(`  B  minimal canonical : ${JSON.stringify(b)}   ${integrity(b)}`);
    console.log(`  B2 minimal + 3NL     : ${JSON.stringify(b2)}   ${integrity(b2)}`);
    console.log(`  C  /api/chat template: ${JSON.stringify(c)}   ${integrity(c)}`);
    console.log('');
  }

  const outPath = path.join(PROJECT_ROOT, '.pi', 'eval_reports', `gemma_template_probe_${tag}.json`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify({ tag, targetName, instruction, rows }, null, 2), 'utf8');
  console.log(`${GREEN}Written: ${outPath}${RESET}`);

  await post('/api/generate', { model: MODEL, keep_alive: 0, prompt: '' }).catch(() => {});
  console.log(`${GRAY}Console closing.${RESET}`);
}

main().catch(e => { console.error(`${RED}${e.message}${RESET}`); process.exit(1); });
