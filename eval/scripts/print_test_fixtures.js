#!/usr/bin/env node
'use strict';
/**
 * print_test_fixtures.js — print the dataset facts the pinned Kotlin tests must assert, after a promotion.
 *
 * The Kotlin tests are deliberately brittle at the places where the dataset was wrong before. When the shipping
 * dataset changes, those literals must be updated from the new table, not guessed. This prints them in one block:
 *   - global counts (languages, support distribution, red set, steering directives);
 *   - per-tag cells for the tags the tests name (tier, harmRate, knockout, evidence, kind, reviewer);
 *   - bestFamily / minSufficientFamily / support per named tag.
 *
 * Usage: node eval/scripts/print_test_fixtures.js [--file=eval/dataset/routing_dataset.json] [--tags=a,b,c]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const FILE = path.resolve(ROOT, arg('file', 'eval/dataset/routing_dataset.json'));
const TAGS = (arg('tags', 'ar,be,hi,de,am,kr,aa,ml,jv,oc,sm,en,es,fr,sc,tw,za,lu,iu-Cans,ms-Arab,bjn-Latn') || '').split(',').map(s => s.trim()).filter(Boolean);

const ds = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const steering = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'), 'utf8'));
const SMALL = ['translategemma-12b', 'index-translate-9b'];
const HEAVY = ['translategemma-27b', 'index-translate-35b'];
const ALL = [...SMALL, ...HEAVY];
const OK = new Set(['EXCELLENT', 'GOOD', 'ACCEPTABLE']);
const { TIER_RANK } = require('./lib/tier_rule');

console.log(`dataset ${ds.datasetVersion} (${String(ds.contentHash).slice(0, 16)})`);
console.log(`languages ${Object.keys(ds.languages).length}; steering directives ${Object.values(steering).filter(v => v && typeof v.instruction === 'string' && v.instruction.trim()).length}`);

const support = {};
let red = 0, unmeasurable = 0, knockouts = 0, measuredCells = 0;
for (const [tag, l] of Object.entries(ds.languages)) {
  support[l.support] = (support[l.support] || 0) + 1;
  for (const fam of ALL) {
    const c = l.cells?.[fam];
    if (c?.selected) measuredCells++;
    if (c?.selected?.knockout) knockouts++;
  }
  if (l.isSource) continue;
  const best = SMALL.map(f => l.cells?.[f]?.selected).filter(Boolean)
    .sort((a, b) => (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) || ((a.harmRate ?? 99) - (b.harmRate ?? 99)))[0];
  if (!best) { unmeasurable++; continue; }
  if (!OK.has(best.derivedTier)) red++;
}
console.log(`support ${JSON.stringify(support)}`);
console.log(`red(small best below ACCEPTABLE) ${red}; unmeasurable(no measured small) ${unmeasurable}; selected cells ${measuredCells}; knockouts ${knockouts}; heavy selected ${Object.values(ds.languages).flatMap(l => HEAVY.map(f => l.cells?.[f]?.selected)).filter(Boolean).length}`);

console.log('\nper-tag:');
for (const tag of TAGS) {
  const l = ds.languages[tag];
  if (!l) { console.log(`${tag}: MISSING`); continue; }
  console.log(`${tag}: support=${l.support} best=${l.bestFamily} minSufficient=${l.minSufficientFamily} directive=${l.suppliedDirective ? 'yes' : 'no'}${l.isSource ? ' SOURCE' : ''}`);
  for (const fam of ALL) {
    const c = l.cells?.[fam];
    if (!c) { console.log(`  ${fam}: no cell`); continue; }
    const s = c.selected;
    if (!s) { console.log(`  ${fam}: not measured (${c.reason || ''})`); continue; }
    console.log(`  ${fam}: ${s.derivedTier} harmRate=${Number(s.harmRate).toFixed(6)} knockout=${s.knockout} kind=${s.kind} reviewer=${s.reviewerModel} run=${s.sourceRun}`);
  }
}

console.log('\nclipboard-ready (Kotlin assertions):');
for (const tag of TAGS) {
  const l = ds.languages[tag];
  if (!l) continue;
  const parts = ALL.map(f => {
    const s = l.cells?.[f]?.selected;
    return `${f}=${s ? `${s.derivedTier}(${Number(s.harmRate).toFixed(4)},${s.knockout ? 'ko' : 'clean'})` : 'unmeasured'}`;
  });
  console.log(`  "${tag}" to "${l.support} | ${parts.join(' ')}"`);
}
