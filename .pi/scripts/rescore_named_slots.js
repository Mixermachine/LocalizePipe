#!/usr/bin/env node

/**
 * rescore_named_slots.js
 *
 * Re-scores the saved named-slot probe outputs with corrected verification
 * semantics (positional order free, anonymous order fixed, tags sequenced,
 * ICU structure only). No model calls required.
 */

const fs = require('fs');
const path = require('path');
const { verifySlots } = require('./lib/token_slots.js');

const ROOT = path.resolve(__dirname, '..', '..');
const IN = path.join(ROOT, '.pi', 'eval_reports', 'named_slots_probe.json');
const OUT = path.join(ROOT, '.pi', 'eval_reports', 'named_slots_probe_rescored.md');

const data = JSON.parse(fs.readFileSync(IN, 'utf8'));
const results = data.results.map(r => {
  const v = verifySlots(r.source, r.normalized);
  return { ...r, slot_ok_v2: v.ok, issues_v2: v.issues };
});

const models = [...new Set(results.map(r => r.model))];
const langs = [...new Set(results.map(r => r.lang))];
const variants = ['V0', 'V1'];

const cell = (model, lang, variant) => {
  const rs = results.filter(r => r.model === model && r.lang === lang && r.variant === variant);
  return `${rs.filter(r => r.slot_ok_v2).length}/${rs.length}`;
};

let md = `# Named Slot Manifest: Rescored Results\n\n`;
md += `Corpus: 22 slot-bearing strings. Semantics: positional order free, anonymous order fixed, tags sequenced, ICU structure only.\n\n`;

md += `| Model | Lang | V0 abstract rule | V1 + named manifest | Delta |\n| :--- | :---: | :---: | :---: | :---: |\n`;
for (const m of models) {
  for (const l of langs) {
    const count = (v) => {
      const rs = results.filter(r => r.model === m && r.lang === l && r.variant === v);
      return rs.filter(r => r.slot_ok_v2).length;
    };
    const d = count('V1') - count('V0');
    md += `| ${m} | ${l} | ${cell(m, l, 'V0')} | ${cell(m, l, 'V1')} | ${d >= 0 ? '+' + d : d} |\n`;
  }
}

const totals = (variant, model) => {
  const rs = results.filter(r => r.variant === variant && (!model || r.model === model));
  return { ok: rs.filter(r => r.slot_ok_v2).length, n: rs.length };
};

md += `\n## Totals\n\n| Scope | V0 | V1 | Delta |\n| :--- | :---: | :---: | :---: |\n`;
for (const m of [...models, null]) {
  const a = totals('V0', m), b = totals('V1', m);
  md += `| ${m || 'all models'} | ${a.ok}/${a.n} | ${b.ok}/${b.n} | ${b.ok - a.ok >= 0 ? '+' + (b.ok - a.ok) : b.ok - a.ok} |\n`;
}

md += `\n## Remaining Failures (V0 and V1)\n\n`;
const fails = results.filter(r => !r.slot_ok_v2);
if (!fails.length) md += `None.\n`;
for (const f of fails) {
  md += `- \`${f.string}\` (${f.model}, ${f.lang}, ${f.variant}): ${f.issues_v2.map(i => i.type).join(', ')}\n`;
  md += `  - output: \`${f.normalized.replace(/\n/g, ' ').slice(0, 160)}\`\n`;
}

// Per-string breakdown across languages to find which strings are simply unmovable
md += `\n## Per-String Outcome (all langs/models)\n\n| String | V0 ok | V1 ok |\n| :--- | :---: | :---: |\n`;
const strings = [...new Set(results.map(r => r.string))];
for (const s of strings) {
  const c = (v) => {
    const rs = results.filter(r => r.string === s && r.variant === v);
    return `${rs.filter(r => r.slot_ok_v2).length}/${rs.length}`;
  };
  md += `| \`${s}\` | ${c('V0')} | ${c('V1')} |\n`;
}

fs.writeFileSync(OUT, md, 'utf8');
fs.writeFileSync(IN.replace('.json', '_rescored.json'), JSON.stringify({ results }, null, 2), 'utf8');
console.log(md);
console.log(`\nWritten: ${OUT}`);
