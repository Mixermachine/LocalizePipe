#!/usr/bin/env node
'use strict';
/**
 * Per-language verdict for the tag comparison.
 *
 * The plan's unit of claim is the LANGUAGE, not the tag: no single configuration reached certification, so what can be
 * said is which tag a language is better served by, and how consistently that holds across languages. Two inputs:
 *   - the selection reports (what happened per configuration),
 *   - the baseline harm each tag carries (what the tag costs before any steering).
 *
 * Direction per language: the tag whose best usable configuration has the lowest harm. A language where one tag is
 * unmeasurable on both families (the family cannot produce the script) is reported as such, not as a preference.
 *
 * The across-language claim is a sign test on the directions. 10 of 11 in the same direction is p = 0.012 and
 * reportable; 9 of 11 is p = 0.065 and is not (plan, section on tag claims).
 *
 *   node eval/scripts/report_multiscript_tag_claims.js [--write]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const WRITE = process.argv.includes('--write');
const REPORTS = path.join(ROOT, 'eval', 'reports');

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }

// Every selection report, newest wins per (family, tag).
const selections = [];
for (const f of fs.readdirSync(REPORTS).filter(f => /^multiscript_selection_.*\.json$/.test(f))) {
  const j = readJson(path.join(REPORTS, f));
  if (!j) continue;
  for (const s of (j.selected || [])) selections.push({ ...s, report: f });
}

const byTagFamily = new Map();
for (const s of selections) {
  const k = `${s.tag}|${s.family}`;
  const prev = byTagFamily.get(k);
  // Prefer a certified winner, then a measured result over an unmeasurable one.
  const score = x => (x.winner ? 3 : 0) + (x.harmBase !== null && x.harmBase !== undefined ? 1 : 0);
  if (!prev || score(s) >= score(prev)) byTagFamily.set(k, s);
}

// Group by language.
const languages = new Map();
for (const [k, s] of byTagFamily) {
  const language = String(s.tag).split('-')[0];
  if (!languages.has(language)) languages.set(language, []);
  languages.get(language).push(s);
}

function binomialTwoSided(k, n) {
  if (!n) return 1;
  const choose = (n2, k2) => { let r = 1; for (let i = 1; i <= k2; i++) r = r * (n2 - k2 + i) / i; return r; };
  const pmf = i => choose(n, i) * Math.pow(0.5, n);
  const obs = pmf(k);
  let p = 0;
  for (let i = 0; i <= n; i++) if (pmf(i) <= obs + 1e-12) p += pmf(i);
  return Math.min(1, p);
}

// Certification comes from the winners record, never from a selection report: a selection is a maximum of three
// shapes and is biased upward, and all three of this programme's selections failed confirmation.
const winnersRecord = readJson(path.join(ROOT, 'eval', 'steering', 'multiscript_winners.json')) || { configurations: [] };
const certifiedTags = new Set((winnersRecord.configurations || [])
  .filter(c => String(c.verdict || '').startsWith('certified'))
  .map(c => `${c.tag}|${c.family}`));

const rows = [];
for (const [language, tags] of [...languages.entries()].sort()) {
  if (tags.length < 2) continue;
  // Compare tags WITHIN a family. Harm is a property of (family, tag); mixing families lets a bad 12b draw condemn a
  // tag that the 9b family serves fine, which is the opposite of the question the plan asks.
  const perFamily = new Map();
  for (const t of tags) {
    if (t.harmBase === null || t.harmBase === undefined) continue;
    if (!perFamily.has(t.family)) perFamily.set(t.family, []);
    perFamily.get(t.family).push({ tag: t.tag, harmBase: t.harmBase, certified: certifiedTags.has(`${t.tag}|${t.family}`) });
  }
  const families = [];
  for (const [family, list] of perFamily) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.harmBase - b.harmBase);
    families.push({
      family,
      tags: sorted,
      preferred: sorted[0].tag,
      why: `${sorted.map(x => `${x.tag} ${x.harmBase}`).join(' vs ')}`,
    });
  }
  if (!families.length) continue;
  rows.push({
    language,
    families,
    unmeasurable: tags.filter(t => t.harmBase === null || t.harmBase === undefined).map(t => `${t.tag}:${t.family}`),
  });
}

// The claim, computed per family so two different model families never vote in the same tally.
const claim = { byFamily: {}, certified: [...certifiedTags] };
for (const r of rows) {
  for (const f of r.families) {
    const bucket = claim.byFamily[f.family] || { scriptWins: 0, bareWins: 0, languages: [] };
    const isScript = String(f.preferred).includes('-');
    if (isScript) bucket.scriptWins++; else bucket.bareWins++;
    bucket.languages.push({ language: r.language, preferred: f.preferred, harm: f.why });
    claim.byFamily[f.family] = bucket;
  }
}
for (const [family, b] of Object.entries(claim.byFamily)) {
  const n = b.scriptWins + b.bareWins;
  b.n = n;
  b.p = Number(binomialTwoSided(Math.min(b.scriptWins, b.bareWins), n).toFixed(4));
  b.reportable = n >= 10 && b.p <= 0.05 && Math.max(b.scriptWins, b.bareWins) / n >= 10 / 11;
}

console.log(`${rows.length} multi-script languages measured on at least one family with two comparable tags`);
if (!claim.certified.length) console.log('certified configurations: none - every direction below is a baseline comparison');
for (const [family, b] of Object.entries(claim.byFamily)) {
  console.log(`
${family}: ${b.scriptWins} prefer an explicit script tag, ${b.bareWins} prefer the bare tag over ${b.n} languages`);
  console.log(`  sign test p = ${b.p} -> ${b.reportable ? 'REPORTABLE' : 'not reportable (needs 10/11 same direction)'}`);
  for (const l of b.languages) console.log(`    ${l.language.padEnd(5)} ${String(l.preferred).padEnd(10)} ${l.harm}`);
}
const unmeasurable = rows.filter(r => r.unmeasurable.length).map(r => `${r.language} (${r.unmeasurable.join(', ')})`);
if (unmeasurable.length) console.log(`
tags with no usable baseline (family cannot produce the script): ${unmeasurable.join('; ')}`);

if (WRITE) {
  const out = path.join(REPORTS, 'multiscript_tag_claims.json');
  fs.writeFileSync(out, JSON.stringify({
    generatedAt: new Date().toISOString(),
    perLanguage: rows,
    claim,
    note: 'Direction is decided at each tag\'s baseline because no configuration was certified; a tag that no family can produce is not a preference.',
  }, null, 2) + '\n');
  console.log(`\nwrote ${path.relative(ROOT, out)}`);
}
