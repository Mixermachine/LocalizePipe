#!/usr/bin/env node
/**
 * build_expected_inventory.js — the one list of cells the run owes, and why any are missing.
 *
 * Every consumer used to derive its own notion of "expected": the judge CLI counted existing translation
 * files, the dashboard did the same, the coverage checker demanded 920. So a complete 911-verdict tree could
 * report `expected=911, missing=0` while nine cells were simply absent, and no file said which nine or why.
 *
 * This writes the authority: all 920 dataset cells, each present or excluded with a stated reason, plus the
 * exact family/tag pairs. Consumers reconcile against this instead of guessing.
 *
 * Exclusions are data, not inference: a cell that failed on two hosts with the same error is named here with
 * that error, so a later reader can see a deterministic translation failure rather than a silent gap.
 */

const fs = require('fs');
const path = require('path');
const runState = require('./lib/run_state');

const ROOT = runState.ROOT;
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const RUN = arg('run', 'regen-2026-12-04');
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN);
const OUT = arg('out', path.join(RUN_ROOT, 'expected_cells.json'));

// The nine cells this run could not produce, with the error each one gave on repeated attempts.
// Kept here rather than inferred, because a silent gap is indistinguishable from a cell nobody noticed.
const KNOWN_EXCLUSIONS = {
  'index-translate-9b/ik': 'prediction aborted, token repeat limit reached',
  'index-translate-9b/rhg-Latn': 'prediction aborted, token repeat limit reached',
  'translategemma-12b/pi': 'prediction aborted, token repeat limit reached',
  'translategemma-12b/ss': 'prediction aborted, token repeat limit reached',
  'translategemma-27b/nv': 'empty translation (ms-Arab was recovered on retry)',
  'index-translate-35b/bm': 'prediction aborted, token repeat limit reached',
  'index-translate-35b/bm-Latn': 'prediction aborted, token repeat limit reached',
  'index-translate-35b/is': 'empty translation',
  'index-translate-35b/mt': 'empty translation',
};

const ds = runState.loadDataset();
const families = [...new Set(Object.values(ds.languages).flatMap(l => Object.keys(l.cells || {})))].sort();
const cells = [];
for (const family of families) {
  for (const [tag, lang] of Object.entries(ds.languages)) {
    if (lang.isSource || !lang.cells || !lang.cells[family]) continue;
    const key = `${family}/${tag}`;
    const transFile = path.join(RUN_ROOT, 'translations', family, `${tag}.json`);
    const present = fs.existsSync(transFile);
    const excluded = KNOWN_EXCLUSIONS[key];
    cells.push({
      family, tag, key,
      status: present ? 'present' : (excluded ? 'excluded' : 'missing'),
      reason: present ? null : (excluded || 'no translation file and no recorded exclusion'),
    });
  }
}

const counts = cells.reduce((acc, c) => { acc[c.status] = (acc[c.status] || 0) + 1; return acc; }, {});
const unexplained = cells.filter(c => c.status === 'missing');

const report = {
  run: RUN,
  generatedAt: new Date().toISOString(),
  expectedTotal: cells.length,
  counts,
  exclusions: cells.filter(c => c.status === 'excluded').map(c => ({ key: c.key, reason: c.reason })),
  missing: unexplained.map(c => c.key),
  cells,
};

// ---------------------------------------------------------------- reconcile verdicts, if asked
// `--check-verdicts=<dir>` answers the only question coverage ever needed: does every cell the inventory
// calls present have a verdict, and does any verdict exist for a cell that has no translation?
const vDir = arg('check-verdicts');
if (vDir) {
  const dir = path.resolve(ROOT, vDir);
  const have = new Set();
  if (fs.existsSync(dir)) {
    for (const family of fs.readdirSync(dir)) {
      const sub = path.join(dir, family);
      if (!fs.statSync(sub).isDirectory()) continue;
      for (const f of fs.readdirSync(sub)) if (f.endsWith('.json')) have.add(`${family}/${f.slice(0, -5)}`);
    }
  }
  const wanted = cells.filter(c => c.status === 'present').map(c => c.key);
  const judged = wanted.filter(k => have.has(k));
  const unjudged = wanted.filter(k => !have.has(k));
  const orphans = [...have].filter(k => !wanted.includes(k));
  console.log(`verdicts: ${judged.length}/${wanted.length} of the present cells` +
    ` · exclusions ${report.exclusions.length} · unjudged ${unjudged.length} · orphans ${orphans.length}`);
  if (unjudged.length) console.log(`  first unjudged: ${unjudged.slice(0, 8).join(', ')}`);
  if (orphans.length) console.error(`  ORPHAN verdicts (no translation in inventory): ${orphans.slice(0, 8).join(', ')}`);
  report.verdicts = { dir: path.relative(ROOT, dir), judged: judged.length, expected: wanted.length, unjudged, orphans };
  if (unjudged.length || orphans.length) process.exitCode = 1;
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));

console.log(`${RUN}: ${cells.length} cells — present ${counts.present || 0}, excluded ${counts.excluded || 0}, unexplained ${counts.missing || 0}`);
for (const c of unexplained) console.error(`UNEXPLAINED ${c.key}`);
console.log(path.relative(process.cwd(), OUT));
if (unexplained.length) process.exitCode = 1;
