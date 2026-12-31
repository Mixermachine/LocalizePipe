#!/usr/bin/env node
'use strict';
/**
 * review_shipping_dataset.js — read the v3 export before it is promoted; print the review-gate table.
 *
 * S5 of the SHIP RUNBOOK: "Read the per-language result: tiers by the final rating rule, the languages with no
 * canonical evidence, the RED populations. This is the review gate before the promotion."
 *
 * Reads eval/dataset/routing_dataset.v3.json (or --file=...) and prints:
 *   - dataset identity (datasetVersion, contentHash, rating rule, instrument);
 *   - measured/not-measured cells per family;
 *   - tier distribution over measured selected cells, per family and overall;
 *   - support distribution and the RED population in small hybrid (measured and below ACCEPTABLE);
 *   - languages with NO measured small-family cell (no canonical evidence);
 *   - knockout (language_failure) counts;
 *   - provenance: reviewer set, kind set, distinguishing / unsupported selections;
 *   - a SHA256 digest of the payload for the promotion record.
 *
 * Exit code 0 always: this reports; gates live in check_*.
 *
 * Usage: node eval/scripts/review_shipping_dataset.js [--file=eval/dataset/routing_dataset.v3.json] [--markdown]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const FILE = path.resolve(ROOT, arg('file', 'eval/dataset/routing_dataset.v3.json'));
const MD = argv.includes('--markdown');

const ds = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const { TIER_RANK } = require('./lib/tier_rule');
const SMALL = ['translategemma-12b', 'index-translate-9b'];
const HEAVY = ['translategemma-27b', 'index-translate-35b'];
const OK = new Set(['EXCELLENT', 'GOOD', 'ACCEPTABLE']);

const langs = Object.values(ds.languages || {});
const nonSource = langs.filter(l => !l.isSource);

const tiers = {}, support = {}, byFamily = {}, kinds = {}, reviewers = {};
for (const l of nonSource) support[l.support] = (support[l.support] || 0) + 1;
for (const fam of (Array.isArray(ds.modelCatalog?.families) ? ds.modelCatalog.families : Object.values(ds.modelCatalog?.families || {})).map(f => f.familyId)) {
  byFamily[fam] = { measured: 0, notMeasured: 0, tiers: {} };
}
for (const l of langs) {
  for (const [fam, c] of Object.entries(l.cells || {})) {
    if (!byFamily[fam]) byFamily[fam] = { measured: 0, notMeasured: 0, tiers: {} };
    const s = c.selected;
    if (!s) { byFamily[fam].notMeasured++; continue; }
    byFamily[fam].measured++;
    const t = s.derivedTier || 'NOT_EVALUATED';
    byFamily[fam].tiers[t] = (byFamily[fam].tiers[t] || 0) + 1;
    tiers[t] = (tiers[t] || 0) + 1;
    kinds[s.kind] = (kinds[s.kind] || 0) + 1;
    reviewers[s.reviewerModel] = (reviewers[s.reviewerModel] || 0) + 1;
  }
}

const noSmall = [];
const red = [];
let withDirective = 0;
for (const l of nonSource) {
  const smallCells = SMALL.map(f => l.cells?.[f]).filter(Boolean);
  const measured = smallCells.map(c => c.selected).filter(Boolean);
  if (!measured.length) { noSmall.push(l.tag); continue; }
  const best = measured.slice().sort((a, b) => (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) || ((a.harmRate ?? 99) - (b.harmRate ?? 99)))[0];
  if (!OK.has(best.derivedTier)) red.push(l.tag);
  if (l.suppliedDirective) withDirective++;
}
const knockouts = langs.flatMap(l => Object.values(l.cells || {})).filter(c => c.selected && c.selected.knockout).length;
const heavyMeasured = langs.flatMap(l => HEAVY.map(f => l.cells?.[f])).filter(c => c && c.selected).length;
const payload = JSON.stringify(ds.languages || {});
const digest = crypto.createHash('sha256').update(payload).digest('hex');

const lines = [];
const say = (s = '') => { lines.push(s); };
say(`# Shipping dataset review — ${path.relative(ROOT, FILE)}`);
say();
say(`- datasetVersion: \`${ds.datasetVersion}\``);
say(`- contentHash: \`${ds.contentHash}\``);
say(`- generatedBy: ${ds.generatedBy}`);
if (ds.v3Source) say(`- v3Source: rating=${ds.v3Source.rating}, knockout=${ds.v3Source.knockout}, instrument=${ds.v3Source.instrument}, bounds=${JSON.stringify(ds.v3Source.harmRateBounds)}`);
say(`- languages: ${langs.length} (${nonSource.length} non-source)`);
say(`- languages payload digest: ${digest.slice(0, 16)}`);
say();
say('## Per-family cells');
say();
say('| family | measured | not measured | tiers |');
say('| :--- | ---: | ---: | :--- |');
for (const [fam, v] of Object.entries(byFamily)) say(`| ${fam} | ${v.measured} | ${v.notMeasured} | ${JSON.stringify(v.tiers)} |`);
say();
say('## Tier distribution (selected measured cells, all families)');
say();
for (const t of ['EXCELLENT', 'GOOD', 'ACCEPTABLE', 'NOT_RECOMMENDED', 'NOT_EVALUATED']) say(`- ${t}: ${tiers[t] || 0}`);
say();
say('## Small-hybrid populations (non-source languages)');
say();
say(`- support: ${JSON.stringify(support)}`);
say(`- with a supplied directive: ${withDirective}`);
say(`- languages whose best measured small cell is below ACCEPTABLE (RED): ${red.length}`);
say(`- languages with NO measured small-family cell: ${noSmall.length}${noSmall.length ? ' — ' + noSmall.join(', ') : ''}`);
say(`- knockout cells (selected, any family): ${knockouts}`);
say(`- heavy families selected: ${heavyMeasured}`);
say();
say('## Provenance');
say();
say(`- kinds: ${JSON.stringify(kinds)}`);
say(`- reviewers: ${JSON.stringify(reviewers)}`);

const text = lines.join('\n') + '\n';
if (MD) process.stdout.write(text);
else {
  // compact console form: the same facts, no markdown table noise
  console.log(`dataset ${ds.datasetVersion} (${path.relative(ROOT, FILE)})`);
  console.log(`languages ${langs.length} (${nonSource.length} non-source), digest ${digest.slice(0, 16)}`);
  for (const [fam, v] of Object.entries(byFamily)) console.log(`  ${fam.padEnd(22)} measured ${String(v.measured).padStart(3)}  not measured ${String(v.notMeasured).padStart(3)}  tiers ${JSON.stringify(v.tiers)}`);
  console.log(`tiers: ${JSON.stringify(tiers)}`);
  console.log(`support: ${JSON.stringify(support)}`);
  console.log(`RED (best measured small below ACCEPTABLE): ${red.length};  no measured small cell: ${noSmall.length}${noSmall.length ? ' [' + noSmall.join(', ') + ']' : ''};  directives: ${withDirective}`);
  console.log(`knockouts: ${knockouts};  heavy selected: ${heavyMeasured};  kinds ${JSON.stringify(kinds)};  reviewers ${JSON.stringify(reviewers)}`);
}
