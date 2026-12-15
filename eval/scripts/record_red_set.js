#!/usr/bin/env node
'use strict';
/**
 * record_red_set.js — record the small-hybrid RED set expectation for the shipping dataset.
 *
 * `verify_routing_contract.js` compares the live table against this recording, so a dataset change cannot
 * silently move the refused population: it fails the gate until somebody re-records and reads the diff.
 *
 * Definitions (v3 damage rule, operator decision score-mapping-v3):
 *   red          best measured SMALL family is below ACCEPTABLE (or no small family is measured is NOT red;
 *                that is `unmeasurable`, reported separately)
 *   redFloor     red, both small families measured, no heavy family reaches ACCEPTABLE
 *   partial      red, at least one small family not measured, no heavy family reaches
 *   capped       red, a heavy family reaches ACCEPTABLE (0 while heavy families are unmeasured)
 *   unmeasurable no measured small-family cell at all
 * Invariant: red == redFloor + partial + capped.
 *
 * Usage: node eval/scripts/record_red_set.js [--file=eval/dataset/routing_dataset.json] [--check]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const FILE = path.resolve(ROOT, arg('file', 'eval/dataset/routing_dataset.json'));
const CHECK = argv.includes('--check');
const OUT = path.join(ROOT, 'eval', 'steering', 'routing_small_hybrid_red_set.json');
const OUT_SHA = OUT + '.sha256';

const { TIER_RANK } = require('./lib/tier_rule');
const ds = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const SMALL = ['translategemma-12b', 'index-translate-9b'];
const HEAVY = ['translategemma-27b', 'index-translate-35b'];
const ALL = [...SMALL, ...HEAVY];
const OK = new Set(['EXCELLENT', 'GOOD', 'ACCEPTABLE']);

const bestOf = l => {
  const measured = SMALL.map(f => l.cells?.[f]?.selected).filter(Boolean);
  if (!measured.length) return null;
  return measured.slice().sort((a, b) => (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) || ((a.harmRate ?? 99) - (b.harmRate ?? 99)))[0];
};
const bothSmall = l => SMALL.every(f => l.cells?.[f]?.selected);
const heavyReaches = l => HEAVY.some(f => { const s = l.cells?.[f]?.selected; return s && OK.has(s.derivedTier); });

const red = [], unmeasurable = [];
for (const [tag, l] of Object.entries(ds.languages || {})) {
  if (l.isSource) continue;
  const best = bestOf(l);
  if (!best) { unmeasurable.push(tag); continue; }
  if (!OK.has(best.derivedTier)) red.push(tag);
}
const capped = red.filter(t => heavyReaches(ds.languages[t]));
const partial = red.filter(t => !heavyReaches(ds.languages[t]) && !bothSmall(ds.languages[t]));
const redFloor = red.filter(t => !heavyReaches(ds.languages[t]) && bothSmall(ds.languages[t]));

if (red.length !== redFloor.length + partial.length + capped.length) {
  console.error(`FAIL cardinality: red ${red.length} != floor ${redFloor.length} + partial ${partial.length} + capped ${capped.length}`);
  process.exit(1);
}

const payload = {
  description: 'Recorded expectation for verify_routing_contract.js. Re-record by running eval/scripts/record_red_set.js --write and reviewing the diff; the .sha256 sidecar is part of the record.',
  recordedAt: '2026-12-15',
  recordedBy: 'S6 of the SHIP RUNBOOK (v3 small-hybrid shipment)',
  datasetId: ds.contentHash,
  counts: {
    red: red.length,
    withDirective: red.filter(t => Boolean(ds.languages[t].suppliedDirective)).length,
    redFloor: redFloor.length,
    partial: partial.length,
    capped: capped.length,
    unmeasurable: unmeasurable.length,
  },
  languages: {
    red: red.slice().sort(),
    unmeasurable: unmeasurable.slice().sort(),
  },
};
const text = JSON.stringify(payload, null, 2) + '\n';
const sha = crypto.createHash('sha256').update(text).digest('hex');
console.log(`dataset ${String(ds.contentHash).slice(0, 12)}: red ${payload.counts.red} = ${payload.counts.redFloor} floor + ${payload.counts.partial} partial + ${payload.counts.capped} capped; ${payload.counts.unmeasurable} unmeasurable`);
if (CHECK) {
  if (!fs.existsSync(OUT)) { console.error('FAIL no recorded red set'); process.exit(1); }
  const now = fs.readFileSync(OUT, 'utf8');
  if (now !== text) { console.error('FAIL recorded red set differs from the dataset; re-record deliberately'); process.exit(1); }
  const sidecar = fs.existsSync(OUT_SHA) ? fs.readFileSync(OUT_SHA, 'utf8').trim().split(/\s+/)[0] : null;
  if (sidecar !== sha) { console.error('FAIL sidecar sha does not match'); process.exit(1); }
  console.log('red set: ok');
  process.exit(0);
}
const WRITE = argv.includes('--write');
if (!WRITE) { console.log('(dry: pass --write to record)'); process.exit(0); }
fs.writeFileSync(OUT, text);
fs.writeFileSync(OUT_SHA, `${sha}  routing_small_hybrid_red_set.json\n`);
console.log(`wrote ${path.relative(ROOT, OUT)} + .sha256`);
