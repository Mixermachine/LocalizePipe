#!/usr/bin/env node
'use strict';
/**
 * check_v3_source.js — the shipping dataset must stay v3-free until decision D is made.
 *
 * v3 is now a registered exporter source (`--include-v3`). That makes it possible to ship a dataset whose cells came
 * from a mapping that has not been approved. This gate makes that impossible to do by accident:
 *
 *   1. the committed `routing_dataset.json` contains no `v3:` candidate anywhere;
 *   2. if `routing_dataset.v3.json` exists, it declares which mapping and knockout produced it;
 *   3. the v3 artifact's selected cells use only the canonical instrument and a declared reviewer.
 *
 * Usage: node eval/scripts/check_v3_source.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SHIPPING = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const CANDIDATE = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.v3.json');
const failures = [];

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }

const shipping = readJson(SHIPPING);
if (!shipping) failures.push('routing_dataset.json is missing or unparseable');
else {
  let v3 = 0;
  for (const l of Object.values(shipping.languages || {})) {
    for (const c of Object.values(l.cells || {})) {
      if (c.selected && String(c.selected.sourceRun || '').startsWith('v3:')) v3++;
      for (const v of c.variants || []) if (String(v.sourceRun || '').startsWith('v3:')) v3++;
    }
  }
  if (v3) failures.push(`shipping dataset carries ${v3} v3-sourced cell(s); it must stay v3-free until decision D`);
  else console.log('shipping dataset: 0 v3-sourced cells');
}

if (fs.existsSync(CANDIDATE)) {
  const cand = readJson(CANDIDATE);
  if (!cand) failures.push('routing_dataset.v3.json exists but is unparseable');
  else if (!cand.v3Source || !cand.v3Source.mapping || !cand.v3Source.knockout) {
    failures.push('routing_dataset.v3.json does not declare its mapping and knockout');
  } else {
    console.log(`v3 candidate declares ${cand.v3Source.mapping}/${cand.v3Source.knockout} on ${cand.v3Source.instrument}`);
    const declared = new Set(cand.v3Source.reviewers || []);
    let bad = 0, v3 = 0;
    for (const l of Object.values(cand.languages || {})) {
      for (const c of Object.values(l.cells || {})) {
        const s = c.selected;
        if (!s || !String(s.sourceRun || '').startsWith('v3:')) continue;
        v3++;
        if (!s.v3 || s.v3.instrument !== cand.v3Source.instrument || !declared.has(s.reviewerModel)) bad++;
      }
    }
    if (bad) failures.push(`${bad} of ${v3} v3-selected cell(s) use an undeclared instrument or reviewer`);
    else console.log(`v3 candidate: ${v3} selected cell(s), all on the declared instrument and reviewer`);
  }
} else {
  console.log('no v3 candidate artifact present (nothing to check)');
}

if (failures.length) {
  for (const f of failures) console.log('FAIL  ' + f);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('v3 source: ok');
