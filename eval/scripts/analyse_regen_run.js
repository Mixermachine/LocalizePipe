#!/usr/bin/env node
/**
 * analyse_regen_run.js — Phase 2 report for a sweep run. Read-only over the run directory.
 *
 * Answers the questions the sweep exists to answer, with counts rather than impressions:
 *   coverage      which cells are complete, per family and in total
 *   context       what row 8 (the proximity "Close") became, beside the blind value
 *   integrity     slot-issue types per family, with the offending strings named
 *   agreement     how often the four families agree on a rendering where all four exist
 *   timing        measured seconds per string, per family, with a projection for the remainder
 *
 * Usage: node eval/scripts/analyse_regen_run.js [--run=regen-2026-11-30] [--out=path]
 */

const fs = require('fs');
const path = require('path');
const { verifySlots } = require('./lib/token_slots');
const { PROMPT_VERSION } = require('./lib/translate_prompt');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };

const RUN_ID = arg('run', 'regen-2026-11-30');
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN_ID);
const TRANS = path.join(RUN_ROOT, 'translations');
const META = path.join(RUN_ROOT, 'meta');
const CORPUS = path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const BLIND = path.join(ROOT, 'eval', 'steeredshipped_translations');
const OUT = path.resolve(ROOT, arg('out', path.join('eval', 'reports', `${RUN_ID}-analysis.md`)));

const FAMILIES = ['index-translate-9b', 'translategemma-12b', 'translategemma-27b', 'index-translate-35b'];

const corpus = JSON.parse(fs.readFileSync(CORPUS, 'utf8'));
const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function cellsOf(family) {
  const dir = path.join(TRANS, family);
  if (!fs.existsSync(dir)) return new Map();
  const out = new Map();
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    out.set(f.replace(/\.json$/, ''), path.join(dir, f));
  }
  return out;
}

function isComplete(arr, family, tag) {
  if (!Array.isArray(arr) || arr.length !== corpus.length) return false;
  if (!arr.every((t, i) => t && t.id === corpus[i].id && String(t.normalized_translation || '').trim())) return false;
  // Only cells produced by the current prompt count: a directory that still holds cells from an
  // earlier prompt version would otherwise inflate coverage and mix two experiments in one report.
  const meta = readJson(path.join(META, family, `${tag}.json`));
  return Boolean(meta && meta.promptVersion === PROMPT_VERSION);
}

// ---------------------------------------------------------------- coverage
const coverage = {};
const complete = new Map(); // family → Map(tag → array)
for (const family of FAMILIES) {
  const files = cellsOf(family);
  let full = 0, partial = 0;
  const done = new Map();
  for (const [tag, p] of files) {
    const arr = readJson(p);
    if (isComplete(arr, family, tag)) { full++; done.set(tag, arr); }
    else partial++;
  }
  const expected = Object.values(ds.languages).filter(l => !l.isSource && l.cells && l.cells[family]).length;
  coverage[family] = { expected, full, partial, missing: Math.max(0, expected - full - partial) };
  complete.set(family, done);
}

// ---------------------------------------------------------------- context probe
// Row 8 is the string that exposed the blind prompt: "Close" as a proximity label.
const row8 = corpus.findIndex(c => c.text === 'Close' && /proximity/i.test(c.context || '')) + 1;
const row8Lines = [];
for (const family of FAMILIES) {
  const done = complete.get(family);
  const tags = ['de', 'hi', 'am'].filter(t => done.has(t));
  for (const tag of tags) {
    const fresh = done.get(tag)[row8 - 1];
    const blindArr = readJson(path.join(BLIND, family, `${tag}.json`));
    const blind = Array.isArray(blindArr) ? blindArr[row8 - 1] : null;
    row8Lines.push({
      family, tag,
      fresh: fresh ? fresh.normalized_translation : null,
      blind: blind ? blind.normalized_translation : null,
    });
  }
}

// ---------------------------------------------------------------- integrity
const integrity = {};
for (const family of FAMILIES) {
  const byType = {};
  const offenders = [];
  for (const [tag, arr] of complete.get(family)) {
    for (const t of arr) {
      const v = verifySlots(t.source_text, t.normalized_translation);
      if (v.ok) continue;
      for (const issue of v.issues) byType[issue.type] = (byType[issue.type] || 0) + 1;
      offenders.push({ tag, id: t.id, types: v.issues.map(i => i.type) });
    }
  }
  integrity[family] = { byType, offenders, cells: complete.get(family).size };
}

// ---------------------------------------------------------------- agreement
const agreement = { languages: 0, strings: 0, unanimous: 0, examples: [] };
for (const [tag, lang] of Object.entries(ds.languages)) {
  if (lang.isSource) continue;
  const present = FAMILIES.filter(f => complete.get(f).has(tag));
  if (present.length < FAMILIES.length) continue;
  agreement.languages++;
  for (let i = 0; i < corpus.length; i++) {
    const renders = present.map(f => (complete.get(f).get(tag)[i].normalized_translation || '').trim());
    agreement.strings++;
    if (new Set(renders).size === 1) agreement.unanimous++;
    else if (agreement.examples.length < 12) {
      agreement.examples.push({ tag, row: i + 1, source: corpus[i].text, renders: Object.fromEntries(present.map((f, k) => [f, renders[k]])) });
    }
  }
}

// ---------------------------------------------------------------- timing
const timing = {};
for (const family of FAMILIES) {
  const dir = path.join(META, family);
  if (!fs.existsSync(dir)) { timing[family] = null; continue; }
  let seconds = 0, strings = 0, cells = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    const m = readJson(path.join(dir, f));
    if (!m || !m.seconds) continue;
    seconds += m.seconds; strings += m.strings || 0; cells++;
  }
  timing[family] = cells ? { cells, seconds, strings, perString: seconds / Math.max(1, strings) } : null;
}

// ---------------------------------------------------------------- report
const lines = [];
const pct = (a, b) => b ? `${(a / b * 100).toFixed(1)}%` : '—';
const totalExpected = Object.values(coverage).reduce((a, c) => a + c.expected, 0);
const totalFull = Object.values(coverage).reduce((a, c) => a + c.full, 0);

lines.push(`# Regen run ${RUN_ID} — analysis`, '');
lines.push(`Prompt version counted: \`${PROMPT_VERSION}\`. Cells produced by an earlier prompt are excluded.`, '');
lines.push(`Corpus: ${corpus.length} strings, row ${row8} is the proximity \`Close\` probe.`, '');
lines.push('## Coverage', '', '| family | expected | complete | partial | missing | complete % |', '| --- | --- | --- | --- | --- | --- |');
for (const f of FAMILIES) {
  const c = coverage[f];
  lines.push(`| ${f} | ${c.expected} | ${c.full} | ${c.partial} | ${c.missing} | ${pct(c.full, c.expected)} |`);
}
lines.push(`| **total** | **${totalExpected}** | **${totalFull}** | | | ${pct(totalFull, totalExpected)} |`, '');

lines.push('## Context probe — row ' + row8, '');
lines.push('`Close` sits in a proximity label. The blind prompt translated it as the dismiss action in every family.', '');
lines.push('| family | lang | blind | fresh | fixed |', '| --- | --- | --- | --- | --- |');
for (const r of row8Lines) {
  const fixed = r.fresh && r.blind ? (r.fresh !== r.blind ? 'yes' : 'same') : '—';
  lines.push(`| ${r.family} | ${r.tag} | ${JSON.stringify(r.blind)} | ${JSON.stringify(r.fresh)} | ${fixed} |`);
}
if (!row8Lines.length) lines.push('| — | — | — | — | no pilot cell yet |');
lines.push('');

lines.push('## Deterministic integrity', '', '| family | cells | issue types |', '| --- | --- | --- |');
for (const f of FAMILIES) {
  const i = integrity[f];
  const types = Object.entries(i.byType).map(([k, v]) => `${k}×${v}`).join(', ') || 'none';
  lines.push(`| ${f} | ${i.cells} | ${types} |`);
}
lines.push('');
const worst = FAMILIES.flatMap(f => integrity[f].offenders.slice(0, 6).map(o => ({ family: f, ...o })));
if (worst.length) {
  lines.push('Offending strings (first six per family):', '');
  for (const o of worst) lines.push(`- ${o.family}/${o.tag} — \`${o.id}\`: ${o.types.join(', ')}`);
  lines.push('');
}

lines.push('## Cross-family agreement', '');
lines.push(`Languages with all four families complete: **${agreement.languages}**. Strings compared: ${agreement.strings}. Unanimous: **${pct(agreement.unanimous, agreement.strings)}**.`, '');
if (agreement.examples.length) {
  lines.push('Divergence examples:', '');
  for (const e of agreement.examples.slice(0, 8)) {
    lines.push(`- ${e.tag} row ${e.row} \`${e.source}\``);
    for (const [f, r] of Object.entries(e.renders)) lines.push(`  - ${f}: ${JSON.stringify(r)}`);
  }
  lines.push('');
}

lines.push('## Timing', '', '| family | cells measured | s/string | strings/cell | projected h for remaining cells |', '| --- | --- | --- | --- | --- |');
for (const f of FAMILIES) {
  const t = timing[f];
  if (!t) { lines.push(`| ${f} | 0 | — | 44 | — |`); continue; }
  const remaining = coverage[f].expected - coverage[f].full;
  const hours = (t.perString * 44 * remaining) / 3600;
  lines.push(`| ${f} | ${t.cells} | ${t.perString.toFixed(2)} | ${(t.strings / t.cells).toFixed(1)} | ${hours.toFixed(1)} |`);
}
lines.push('');

const totalRemainingHours = FAMILIES.reduce((acc, f) => {
  const t = timing[f];
  if (!t) return acc + 0.5; // unknown family: a placeholder, not a measurement
  return acc + (t.perString * 44 * (coverage[f].expected - coverage[f].full)) / 3600;
}, 0);
lines.push(`Projected remaining GPU time at the measured rates: **${totalRemainingHours.toFixed(1)} h** (families not yet measured contribute a 0.5 h placeholder).`, '');

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join('\n'));

console.log(`coverage: ${totalFull}/${totalExpected} cells complete (${pct(totalFull, totalExpected)})`);
for (const f of FAMILIES) {
  const c = coverage[f];
  const t = timing[f];
  console.log(`  ${f.padEnd(20)} ${String(c.full).padStart(3)}/${c.expected}  ${t ? `${t.perString.toFixed(2)}s/str` : 'no timing'}`);
}
console.log('row 8 probe:', row8Lines.length ? `${row8Lines[0].tag}/${row8Lines[0].family} blind=${JSON.stringify(row8Lines[0].blind)} fresh=${JSON.stringify(row8Lines[0].fresh)}` : 'no pilot cell yet');
console.log(`report: ${path.relative(ROOT, OUT)}`);
