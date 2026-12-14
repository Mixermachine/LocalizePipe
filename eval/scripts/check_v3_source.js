#!/usr/bin/env node
'use strict';
/**
 * check_v3_source.js — the v3 source must declare the approved rating rule, and no v3 cell may be selected
 * without it.
 *
 * Decision D is made (operator, 2026-12-13): no 0-10 score; harmRate (lower is better) with the language-failure
 * knockout and cuts 0.0231 / 0.0687 / 0.1205 (the FINAL RATING RULE in eval/plans/2026-12-13-small-hybrid-coverage.md).
 * So the shipping dataset may carry v3 cells, but only under a declared v3Source that names:
 *
 *   1. the instrument (and every selected v3 cell carries that instrument and a declared reviewer);
 *   2. the rating 'harmRate', the knockout 'language_failure', and the harmRate bounds from tier_rule.js;
 *   3. no selected v3 cell carries a 0-10 `score` (harmRate replaced it).
 *
 * Before the promotion the shipping dataset is still v3-free; that state stays valid (reported as such). The
 * candidate artifact `routing_dataset.v3.json` is validated whenever it exists.
 *
 * Usage: node eval/scripts/check_v3_source.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SHIPPING = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const CANDIDATE = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.v3.json');
const { HARM_RATE_BOUNDS } = require('./lib/tier_rule');
const failures = [];

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }

function validateDeclared(name, ds) {
  const v3Source = ds.v3Source;
  if (!v3Source) { failures.push(`${name} carries v3-sourced cells but declares no v3Source`); return; }
  if (v3Source.rating !== 'harmRate') failures.push(`${name}: v3Source.rating is ${v3Source.rating}, expected harmRate`);
  if (v3Source.knockout !== 'language_failure') failures.push(`${name}: v3Source.knockout is ${v3Source.knockout}, expected language_failure`);
  if (!v3Source.instrument) failures.push(`${name}: v3Source names no instrument`);
  if (v3Source.mapping !== undefined) failures.push(`${name}: v3Source carries a retired score mapping (${v3Source.mapping})`);
  for (const k of Object.keys(HARM_RATE_BOUNDS)) {
    if (!v3Source.harmRateBounds || v3Source.harmRateBounds[k] !== HARM_RATE_BOUNDS[k]) {
      failures.push(`${name}: v3Source.harmRateBounds.${k} is ${v3Source.harmRateBounds && v3Source.harmRateBounds[k]}, expected ${HARM_RATE_BOUNDS[k]}`);
    }
  }
  const declared = new Set(v3Source.reviewers || []);
  let bad = 0, v3 = 0, scored = 0;
  for (const l of Object.values(ds.languages || {})) {
    for (const c of Object.values(l.cells || {})) {
      const s = c.selected;
      if (!s || !String(s.sourceRun || '').startsWith('v3:')) continue;
      v3++;
      if (!s.v3 || s.v3.instrument !== v3Source.instrument || !declared.has(s.reviewerModel)) bad++;
      if (typeof s.score === 'number') scored++;
      if (typeof s.harmRate !== 'number') failures.push(`${name}: ${s.sourceRun} selected cell without harmRate`);
    }
  }
  if (bad) failures.push(`${name}: ${bad} of ${v3} v3-selected cell(s) use an undeclared instrument or reviewer`);
  if (scored) failures.push(`${name}: ${scored} v3-selected cell(s) carry a 0-10 score`);
  console.log(`${name}: ${v3} v3-selected cell(s), instrument ${v3Source.instrument}, rating ${v3Source.rating}/${v3Source.knockout}${bad ? ` (${bad} bad)` : ''}`);
}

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
  if (v3) validateDeclared('shipping dataset', shipping);
  else console.log('shipping dataset: 0 v3-sourced cells (pre-promotion)');
}

if (fs.existsSync(CANDIDATE)) {
  const cand = readJson(CANDIDATE);
  if (!cand) failures.push('routing_dataset.v3.json exists but is unparseable');
  else validateDeclared('v3 candidate', cand);
} else {
  console.log('no v3 candidate artifact present (nothing to check)');
}

if (failures.length) {
  for (const f of failures) console.log('FAIL  ' + f);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('v3 source: ok');
