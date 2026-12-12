#!/usr/bin/env node
/**
 * Report the no-directive baseline for every added script tag: harm, status, and whether the family can produce the
 * language at all. This is the baseline side of the tag comparison; a tag whose baseline is `language_failure` cannot
 * be compared against anything and is reported as unmeasurable rather than as a negative result.
 */
const fs = require('fs');
const path = require('path');

const ROUND = process.argv.find(a => a.startsWith('--round='))?.slice(8) || 'msbase2';
const RUN = process.argv.find(a => a.startsWith('--run='))?.slice(6) || `steering-${ROUND}-A0`;
const ARMS = process.argv.find(a => a.startsWith('--arms-file='))?.slice(12) || `eval/steering/arms_${ROUND}.json`;

const arms = JSON.parse(fs.readFileSync(ARMS, 'utf8')).arms.A0;
const families = ['index-translate-9b', 'translategemma-12b'];
const rows = [];

function readVerdict(family, tag) {
  const p = path.join('eval/runs', RUN, 'verdicts_v3', family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

for (const tag of Object.keys(arms).sort()) {
  const out = { tag, cells: {} };
  for (const family of families) {
    const v = readVerdict(family, tag);
    if (!v) { out.cells[family] = { state: 'unmeasured' }; continue; }
    const status = v.status || v.overall_status || null;
    const harm = typeof v.harm === 'number' ? v.harm : (v.derived && typeof v.derived.harm === 'number' ? v.derived.harm : null);
    out.cells[family] = { state: status === 'language_failure' ? 'language_failure' : 'measured', status, harm };
  }
  rows.push(out);
}

const unmeasurable = rows.filter(r => Object.values(r.cells).every(c => c.state !== 'measured'));
console.log(`${rows.length} tags in ${ROUND}`);
for (const r of rows) {
  const parts = families.map(f => {
    const c = r.cells[f];
    if (c.state === 'unmeasured') return `${f}=unmeasured`;
    if (c.state === 'language_failure') return `${f}=language_failure`;
    return `${f}=${c.harm === null ? '?' : c.harm}`;
  });
  console.log(`  ${r.tag.padEnd(12)} ${parts.join('  ')}`);
}
console.log(`\ntags with no usable baseline: ${unmeasurable.map(r => r.tag).join(' ') || 'none'}`);
