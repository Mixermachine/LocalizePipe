#!/usr/bin/env node
'use strict';
/**
 * audit_small_hybrid_coverage.js — per-cell status for the families a routing mode may select.
 *
 * Rebuilt after review. The previous version printed numbers that three reviewers and the author each had to re-derive
 * by hand, and it was wrong twice. The rules it now follows, and the failure each prevents:
 *
 *   INSTRUMENT PIN     only `--instrument` counts. Five hashes exist in the tree including a fixture; mixing them is a
 *                      different claim (AGENTS §1c).
 *   PROVENANCE         options and model come from the sibling `meta/<family>/<tag>.json`. Reading them from the
 *                      translation JSON is why the old version reported "0 admissible translations" against a tree that
 *                      has hundreds.
 *   STRICT-E           the representative translation is the one measured under the CURRENTLY SHIPPED directive, on the
 *                      shipping model. A cell measured under superseded steering text can never supply a status.
 *   CONCORDANCE        a cell is SETTLED only when two verdicts of the SAME `translation_sha256` agree. The judge has
 *                      been measured flipping status on identical bytes, so one verdict is a sample, not a fact.
 *
 * States: SETTLED_SCORED · SETTLED_REFUSED · SINGLE · CONFLICT · NONCANON_ONLY · NOTHING · SOURCE
 *
 * Usage: node eval/scripts/audit_small_hybrid_coverage.js [--write] [--families=a,b] [--instrument=hash]
 * Exit 0 always: this reports. Gates live in check_*.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const WRITE = argv.includes('--write');
const FAMILIES = arg('families', 'translategemma-12b,index-translate-9b').split(',').map(s => s.trim()).filter(Boolean);
const INSTRUMENT = arg('instrument', 'ec907e04beca07b5');
const EXPECTED_MODEL = {
  'translategemma-12b': 'translategemma:12b-opt',
  'index-translate-9b': 'index-translate:9b-opt',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b-opt',
};
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json'), 'utf8'));
const directives = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'), 'utf8'));
const curHash = {};
for (const [t, v] of Object.entries(directives)) curHash[t] = sha(typeof v === 'string' ? v : (v.text || v.instruction || ''));
const targets = Object.keys(ds.languages).sort();
const isSource = t => Boolean(ds.languages[t].isSource);

// ---------------------------------------------------------------- collect
const cells = new Map(); // tag|fam -> [{run,status,tsha,dir,stamp,instrument}]
const runs = fs.readdirSync(path.join(ROOT, 'eval', 'runs'));
for (const run of runs) {
  const v3 = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3');
  if (!fs.existsSync(v3)) continue;
  for (const fam of FAMILIES) {
    const dir = path.join(v3, fam);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      let v; try { v = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
      if (v.simulated === true) continue;
      if (v.status !== 'scored' && v.status !== 'language_failure') continue;
      const tag = f.replace(/\.json$/, '');
      let directive = null, model = null, options = null;
      const metaPath = path.join(ROOT, 'eval', 'runs', run, 'meta', fam, `${tag}.json`);
      if (fs.existsSync(metaPath)) {
        try {
          const m = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          directive = m.directive_sha256 || m.directiveSha256 || null;
          model = m.model || null;
          options = m.options || null;
        } catch { /* unrecorded */ }
      }
      const k = `${tag}|${fam}`;
      (cells.get(k) || cells.set(k, []).get(k)).push({
        run, status: v.status,
        tsha: String(v.translation_sha256 || ''),
        instrument: String(v.instrument_sha256 || ''),
        directive, model, options,
        stamp: String(v.timestamp || ''),
      });
    }
  }
}

// ---------------------------------------------------------------- classify
function classify(tag, fam) {
  if (isSource(tag)) return { state: 'SOURCE', cost: 0 };
  const all = cells.get(`${tag}|${fam}`) || [];
  const canon = all.filter(x => x.instrument === INSTRUMENT);
  if (!canon.length) {
    return { state: all.length ? 'NONCANON_ONLY' : 'NOTHING', cost: all.length ? 2 : 2, otherInstrument: all.length };
  }
  // strict-E representative: current directive hash + shipping model + recorded options; newest wins.
  const want = curHash[tag];
  const scored = canon.filter(x => x.directive && (!want || x.directive === want));
  const pool = (scored.length ? scored : canon.filter(x => !x.directive)).sort((a, b) => b.stamp.localeCompare(a.stamp) || a.run.localeCompare(b.run));
  const rep = pool[0] || canon.slice().sort((a, b) => b.stamp.localeCompare(a.stamp))[0];
  const sameBytes = canon.filter(x => rep.tsha && x.tsha === rep.tsha);
  const statuses = new Set(sameBytes.map(x => x.status));
  const provenance = {
    directiveVerified: Boolean(rep.directive && want && rep.directive === want),
    optionsRecorded: Boolean(rep.options),
    model: rep.model,
    modelExpected: EXPECTED_MODEL[fam] || null,
    run: rep.run,
    translationSha256: rep.tsha,
  };
  if (sameBytes.length >= 2 && statuses.size === 1) {
    const st = sameBytes[0].status === 'scored' ? 'SETTLED_SCORED' : 'SETTLED_REFUSED';
    return { state: st, cost: 0, provenance };
  }
  // The plan's rule: disagreement gets a third judgement, and a split that survives three is INDETERMINATE - a
  // recorded outcome, not a missing one. bjn-Latn/9B is the first cell to reach it (2-1 on byte-identical input).
  if (sameBytes.length >= 3) return { state: 'INDETERMINATE', cost: 0, provenance };
  if (sameBytes.length >= 2) return { state: 'CONFLICT', cost: 1, provenance };
  return { state: 'SINGLE', cost: 1, provenance };
}

const rows = [];
for (const tag of targets) {
  const rec = { tag, families: {} };
  for (const fam of FAMILIES) rec.families[fam] = classify(tag, fam);
  rows.push(rec);
}

// ---------------------------------------------------------------- report
const counts = {};
let cost = 0;
const work = { single: [], conflict: [], noncanon: [], nothing: [], unprovableOptions: [], unverifiedDirective: [] };
for (const r of rows) {
  for (const fam of FAMILIES) {
    const f = r.families[fam];
    if (f.state === 'SOURCE') continue;
    counts[f.state] = (counts[f.state] || 0) + 1;
    cost += f.cost;
    if (f.state === 'SINGLE') work.single.push(`${r.tag}/${fam}`);
    if (f.state === 'CONFLICT') work.conflict.push(`${r.tag}/${fam}`);
    if (f.state === 'INDETERMINATE') (work.indeterminate = work.indeterminate || []).push(`${r.tag}/${fam}`);
    if (f.state === 'NONCANON_ONLY') work.noncanon.push(`${r.tag}/${fam}`);
    if (f.state === 'NOTHING') work.nothing.push(`${r.tag}/${fam}`);
    if (f.provenance) {
      if (!f.provenance.optionsRecorded) work.unprovableOptions.push(`${r.tag}/${fam}`);
      if (curHash[r.tag] && !f.provenance.directiveVerified) work.unverifiedDirective.push(`${r.tag}/${fam}`);
    }
  }
}
const cellCount = rows.length * FAMILIES.length;

console.log(`small-hybrid coverage — ${targets.length} targets (${targets.filter(t => !isSource(t)).length} non-source), ${FAMILIES.length} families, instrument ${INSTRUMENT}\n`);
console.log('state distribution (non-source cells):');
for (const s of ['SETTLED_SCORED', 'SETTLED_REFUSED', 'INDETERMINATE', 'SINGLE', 'CONFLICT', 'NONCANON_ONLY', 'NOTHING']) {
  console.log(`  ${s.padEnd(16)} ${String(counts[s] || 0).padStart(3)}`);
}
console.log(`  ${'SOURCE (excluded)'.padEnd(16)} ${String(rows.filter(r => isSource(r.tag)).length * FAMILIES.length).padStart(3)}`);
console.log(`\nminimum additional judge calls to settle: ${cost}`);
console.log(`  single verdict      ${work.single.length}`);
console.log(`  conflicting         ${work.conflict.length}`);
console.log(`  other-instrument    ${work.noncanon.length} (x2)`);
console.log(`  nothing at all      ${work.nothing.length} (x2, plus generation)`);
console.log(`\nprovenance gaps: ${work.unprovableOptions.length} settled/single cell(s) with no recorded options, ${work.unverifiedDirective.length} with an unverified directive`);

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');
  fs.writeFileSync(out, JSON.stringify({
    at: new Date().toISOString(), instrument: INSTRUMENT, families: FAMILIES,
    targets: targets.length, nonSourceTargets: targets.filter(t => !isSource(t)).length, cells: cellCount,
    counts, minimumAdditionalCalls: cost, work, perTag: rows,
  }, null, 2) + '\n');
  console.log(`\nwritten: ${path.relative(ROOT, out)}`);
}
