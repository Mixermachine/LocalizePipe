#!/usr/bin/env node

/**
 * smoke_gpu_host.js — short liveness test for the remote GPU Ollama host.
 * Loads each small model once, translates one string with the current envelope,
 * reports tok/s, unloads, and verifies VRAM is empty again.
 */

const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const HOST = process.env.OLLAMA_HOST_IP || '192.168.178.41';
const PORT = 11434;
const B = '\x1b[1m', C = '\x1b[36m', G = '\x1b[32m', Y = '\x1b[33m', R = '\x1b[31m', GY = '\x1b[90m', X = '\x1b[0m';

function maybeWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe: GPU Host Smoke Test';
    const self = path.resolve(__filename);
    const pass = args.filter(a => a !== '--window' && a !== '--wait').concat('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const wait = args.includes('--wait');
    const sa = ['/c', 'start', `"${title}"`];
    if (wait) sa.push('/wait');
    sa.push('cmd.exe', '/c', `node "${self}" ${quoted}`);
    const ch = spawn('cmd.exe', sa, { stdio: wait ? 'inherit' : 'ignore', windowsVerbatimArguments: true });
    if (wait) { ch.on('exit', c => process.exit(c || 0)); return; }
    ch.unref(); process.exit(0);
  }
  return false;
}

function get(p) {
  return new Promise((res, rej) => {
    const req = http.get({ hostname: HOST, port: PORT, path: p, timeout: 8000 }, (r) => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch { res(d); } });
    });
    req.on('error', rej); req.on('timeout', () => { req.destroy(); rej(new Error('timeout')); });
  });
}

function post(payload) {
  return new Promise((res, rej) => {
    const body = JSON.stringify(payload);
    const req = http.request({
      hostname: HOST, port: PORT, path: '/api/generate', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: 120000
    }, (r) => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => { try { res(JSON.parse(d)); } catch { res({}); } });
    });
    req.on('error', rej); req.on('timeout', () => { req.destroy(); rej(new Error('timeout')); });
    req.write(body); req.end();
  });
}

const RULE = 'Copy every placeholder token, format specifier, XML tag and currency symbol from the source text exactly, character for character, in its original position, without adding or removing characters.';

function envelope(kind, text, lang, tag) {
  if (kind === 'index') {
    let sys = 'You are a professional mobile application UI localization engine.\n';
    sys += `Translate from English to ${lang} (${tag}).\n`;
    sys += 'Translate as concise mobile application microcopy.\n';
    sys += 'Return only the translated text with zero commentary or preamble.\n';
    sys += RULE;
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }
  let t = `You are a professional English to ${lang} (${tag}) mobile application translator.\n`;
  t += 'Translate as concise mobile application microcopy.\n';
  t += 'Return only the translated text with zero commentary or preamble.\n';
  t += RULE;
  t += `\nPlease translate the following English text into ${lang}:\n\n\n${text}`;
  return `<start_of_turn>user\n${t}<end_of_turn>\n<start_of_turn>model\n`;
}

const CASES = [
  { model: 'index-translate:9b', kind: 'index', lang: 'German', tag: 'de' },
  { model: 'translategemma:12b', kind: 'gemma', lang: 'German', tag: 'de' }
];

const SAMPLE = 'From $%.2f to $%.2f';

async function main() {
  maybeWindow(process.argv.slice(2));

  console.log(`${B}${C}================================================================${X}`);
  console.log(`${B}${C}  GPU host smoke test: ${HOST}:${PORT}${X}`);
  console.log(`${B}${C}================================================================${X}\n`);

  const t0 = Date.now();
  let ps;
  try { ps = await get('/api/ps'); }
  catch (e) { console.log(`${R}UNREACHABLE: ${e.message}${X}`); process.exit(1); }
  console.log(`${B}Reachable:${X}      yes (${Date.now() - t0} ms)`);
  console.log(`${B}VRAM at start:${X}     ${(ps.models || []).length === 0 ? G + 'empty (0 models)' + X : Y + ps.models.map(m => m.name).join(', ') + X}`);

  let pass = 0, fail = 0;

  for (const c of CASES) {
    process.stdout.write(`\n${B}${c.model}${X}\n`);
    const started = Date.now();
    let res;
    try {
      res = await post({
        model: c.model, prompt: envelope(c.kind, SAMPLE, c.lang, c.tag), stream: false,
        options: { temperature: 0.0, num_predict: 64, num_ctx: 2048, stop: ['<start_of_turn>', '<end_of_turn>', '<|im_end|>', '<|im_start|>', '<eos>'] },
        keep_alive: '2m'
      });
    } catch (e) {
      console.log(`  ${R}FAILED: ${e.message}${X}`); fail++; continue;
    }
    const wall = (Date.now() - started) / 1000;
    const out = (res.response || '').trim();
    const toks = res.eval_count || 0;
    const dur = (res.eval_duration || 0) / 1e9;
    const tps = dur > 0 ? (toks / dur).toFixed(1) : '?';
    const loadMs = ((res.load_duration || 0) / 1e6).toFixed(0);

    console.log(`  output:    ${JSON.stringify(out)}`);
    console.log(`  tokens:    ${toks} | tok/s ${tps} | load ${loadMs} ms | wall ${wall.toFixed(1)} s`);
    console.log(`  slots:     ${out.includes('$%.2f') ? G + 'intact ($%.2f x2)' + X : R + 'DAMAGED' + X}`);

    if (out && out.includes('$%.2f')) pass++; else fail++;

    await post({ model: c.model, prompt: '', keep_alive: 0 }).catch(() => {});
    await new Promise(r => setTimeout(r, 800));
    const after = await get('/api/ps').catch(() => ({ models: [] }));
    console.log(`  unloaded:  ${(after.models || []).length === 0 ? G + 'VRAM empty' + X : R + 'still resident: ' + after.models.map(m => m.name).join(', ') + X}`);
  }

  const final = await get('/api/ps').catch(() => ({ models: [] }));
  console.log(`\n${B}${C}================================================================${X}`);
  console.log(`  ${pass} pass / ${fail} fail | VRAM final: ${(final.models || []).length === 0 ? 'empty' : 'occupied'}`);
  console.log(`${B}${C}================================================================${X}`);
  console.log(`${GY}Console closing.${X}`);
}

main().catch(e => { console.error(`${R}${e.message}${X}`); process.exit(1); });
