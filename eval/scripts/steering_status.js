#!/usr/bin/env node
// One status line per tree, computed from the files themselves. Watchers call this instead of embedding
// PowerShell that cannot parse its own arguments.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const ROUND = process.argv[2] || 'phase2a';
const root = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
if (fs.existsSync(root)) {
  let strings = 0, cells = 0, complete = 0;
  for (const arm of fs.readdirSync(root)) {
    const d = path.join(root, arm);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const family of fs.readdirSync(d)) {
      const dd = path.join(d, family);
      if (!fs.statSync(dd).isDirectory()) continue;
      for (const f of fs.readdirSync(dd)) {
        if (!f.endsWith('.json')) continue;
        cells++;
        const rows = Object.keys(JSON.parse(fs.readFileSync(path.join(dd, f), 'utf8')).rows || {}).length;
        strings += rows;
        if (rows === 44) complete++;
      }
    }
  }
  console.log(`round ${ROUND}: cells ${cells} complete ${complete} strings ${strings}`);
}
for (const arm of ['A0', 'A1', 'A0r2']) {
  const v = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`, 'verdicts_v3');
  let n = 0;
  if (fs.existsSync(v)) {
    for (const family of fs.readdirSync(v)) {
      const d = path.join(v, family);
      if (!fs.statSync(d).isDirectory() || family.startsWith('_')) continue;
      for (const f of fs.readdirSync(d)) if (f.endsWith('.json') && !f.includes('.different-') && f !== 'judge_manifest.json') n++;
    }
  }
  console.log(`  ${arm} verdicts: ${n}`);
}
