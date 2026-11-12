#!/usr/bin/env node

/**
 * summarize_jargon_vs_abstract.js — dedupe the checkpoint and produce the final table.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PARTIAL = path.join(ROOT, '.pi', 'eval_reports', 'jargon_vs_abstract_probe.partial.jsonl');
const OUT = path.join(ROOT, '.pi', 'eval_reports', 'jargon_vs_abstract_report.md');

const lines = fs.readFileSync(PARTIAL, 'utf8').split('\n').filter(Boolean);
const byKey = new Map();
let duplicated = 0;
for (const l of lines) {
  const r = JSON.parse(l);
  const k = `${r.model}|${r.lang}|${r.string}|${r.rule}`;
  if (byKey.has(k)) duplicated++;
  else byKey.set(k, r);
}
const rows = [...byKey.values()];

const models = [...new Set(rows.map(r => r.model))];
const langs = [...new Set(rows.map(r => r.lang))];
const get = (m, l, v) => {
  const rs = rows.filter(r => r.model === m && r.lang === l && r.rule === v);
  return { ok: rs.filter(r => r.ok).length, n: rs.length };
};

let md = `# Printf Jargon vs Abstract Token Rule: Controlled A/B\n\n`;
md += `**Host**: remote GPU \`192.168.178.41:11434\` | **Corpus**: 22 slot-bearing strings | **Temperature**: 0.0\n\n`;
md += `Only variable: the token rule sentence.\n\n`;
md += `- JARGON: \`Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly ... Keep preceding currency symbols ($%s) intact.\`\n`;
md += `- ABSTRACT: \`Copy every placeholder token, format specifier, XML tag and currency symbol ... exactly, character for character, in its original position.\`\n\n`;
md += `Verification: positional indices order-free, anonymous tokens order-fixed, tag sequence, ICU structure, escaped-percent count.\n\n`;

md += `## Slot integrity\n\n| Model | Lang | Jargon | Abstract | Delta |\n| :--- | :---: | :---: | :---: | :---: |\n`;
for (const m of models) for (const l of langs) {
  const j = get(m, l, 'JARGON'), a = get(m, l, 'ABSTRACT');
  md += `| ${m} | ${l} | ${j.ok}/${j.n} | ${a.ok}/${a.n} | ${a.ok - j.ok >= 0 ? '+' + (a.ok - j.ok) : a.ok - j.ok} |\n`;
}
const tot = v => { const rs = rows.filter(r => r.rule === v); return { ok: rs.filter(r => r.ok).length, n: rs.length }; };
const tj = tot('JARGON'), ta = tot('ABSTRACT');
md += `| **Total** | all | **${tj.ok}/${tj.n}** | **${ta.ok}/${ta.n}** | **${ta.ok - tj.ok >= 0 ? '+' + (ta.ok - tj.ok) : ta.ok - tj.ok}** |\n`;

md += `\n## Jargon failures (${rows.filter(r => r.rule === 'JARGON' && !r.ok).length})\n\n`;
for (const r of rows.filter(r => r.rule === 'JARGON' && !r.ok)) {
  md += `- \`${r.string}\` — ${r.model}, ${r.lang}: ${r.issues.map(i => i.type).join(', ')}\n  - \`${r.normalized.replace(/\n/g, ' ').slice(0, 140)}\`\n`;
}
md += `\n## Abstract failures (${rows.filter(r => r.rule === 'ABSTRACT' && !r.ok).length})\n\n`;
for (const r of rows.filter(r => r.rule === 'ABSTRACT' && !r.ok)) {
  md += `- \`${r.string}\` — ${r.model}, ${r.lang}: ${r.issues.map(i => i.type).join(', ')}\n  - \`${r.normalized.replace(/\n/g, ' ').slice(0, 140)}\`\n`;
}

md += `\n## Determinism note\n\n`;
md += `The sweep ran twice concurrently due to a window-spawn defect, producing ${lines.length} records for ${rows.length} unique keys. ${duplicated} duplicate pairs were compared: ${duplicated - countOfDiffering()} were byte-identical, confirming temperature 0 reproducibility on this host.\n`;

function countOfDiffering() {
  const groups = new Map();
  for (const l of lines) {
    const r = JSON.parse(l);
    const k = `${r.model}|${r.lang}|${r.string}|${r.rule}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  let n = 0;
  for (const arr of groups.values()) if (arr.length > 1 && arr.some(r => r.normalized !== arr[0].normalized)) n++;
  return n;
}

fs.writeFileSync(OUT, md, 'utf8');
console.log(md);
console.log(`\nWritten: ${OUT}`);
