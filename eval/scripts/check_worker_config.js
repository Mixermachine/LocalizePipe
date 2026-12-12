#!/usr/bin/env node
/**
 * check_worker_config.js — one family label must mean one configuration.
 *
 * `regen-2026-12-01` recorded 226 cells under `index-translate-35b`, of which 181 came from
 * `index-translate:35b-opt` on the local iGPU at concurrency 1 and 45 from `index-translate:35b` on the
 * GPU host at concurrency 3. A per-family comparison of that label compares two runs, and the label cannot
 * say so. This check makes that impossible to ship by accident: it reads the worker plan and refuses any
 * family that resolves to more than one (model, concurrency) pair across enabled workers.
 *
 * Concurrency counts as part of the configuration because at temperature 0 Ollama still batches concurrent
 * requests; two concurrency levels are two measurement conditions, not a throughput knob.
 *
 * Exit codes: 0 consistent, 1 inconsistent, 2 unreadable/empty.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const FILE = arg('file', path.join(ROOT, 'eval', 'workers.json'));

const plan = JSON.parse(fs.readFileSync(path.resolve(ROOT, FILE), 'utf8'));
const enabled = Object.entries(plan.workers || {}).filter(([, w]) => w.enabled !== false);
if (!enabled.length) {
  console.error('no enabled workers in the plan');
  process.exit(2);
}

/** family -> config -> [worker names] */
const seen = new Map();
for (const [workerName, worker] of enabled) {
  for (const f of worker.families || []) {
    const key = `${f.model}@conc=${f.concurrency}`;
    if (!seen.has(f.id)) seen.set(f.id, new Map());
    const byConfig = seen.get(f.id);
    if (!byConfig.has(key)) byConfig.set(key, []);
    byConfig.get(key).push(workerName);
  }
}

const conflicts = [...seen.entries()].filter(([, byConfig]) => byConfig.size > 1);

for (const [family, byConfig] of [...seen.entries()].sort()) {
  if (byConfig.size === 1) continue;
  console.error(`CONFLICT ${family}`);
  for (const [config, workers] of byConfig) console.error(`  ${config}  (${workers.join(', ')})`);
}

if (conflicts.length) {
  console.error(`\n${conflicts.length} family label(s) cover more than one configuration.`);
  console.error('Either give each configuration its own family id (e.g. index-translate-35b-opt), or give');
  console.error('the same model tag and concurrency to every enabled worker for that family.');
  console.error(`families checked: ${seen.size}, workers: ${enabled.map(([n]) => n).join(', ')}`);
  process.exit(1);
}

console.log(`${seen.size} families, ${enabled.length} workers (${enabled.map(([n]) => n).join(', ')}): one configuration per family.`);
for (const [family, byConfig] of [...seen.entries()].sort()) {
  console.log(`  ${family.padEnd(22)} ${[...byConfig.keys()][0]}`);
}
