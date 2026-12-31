#!/usr/bin/env node
'use strict';
/**
 * Four-family Icelandic picture, assembled from the rounds that actually hold each cell.
 *
 * The decision script reads one round per arm, and this data spans two rounds (9b/12b baselines were judged in
 * phase3a, 27b/35b in phase4a). Rather than re-buy four baselines to fit the script's shape, this assembles the
 * measured cells and applies the clear rule's clauses by hand, printing every number it used. It makes no
 * decision; it produces the table a decision is made from.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');

const rd = (round, arm, family, tag) => {
  const p = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`, 'verdicts_v3', family, `${tag}.json`);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
};
const rowsOf = v => new Map(((v && v.rows) || []).map(r => [Number(r.r), String(r.v)]));
const indexOf = v => (v && v.index) || {};

// Baselines: 9b/12b live in phase3a, 27b/35b in phase4a (their replicates respectively).
const BASE_ROUND = { 'index-translate-9b': 'phase3a', 'translategemma-12b': 'phase3a', 'translategemma-27b': 'phase4a', 'index-translate-35b': 'phase4a' };
const CAND_ROUND = { 'index-translate-9b': 'phase3b', 'translategemma-12b': 'phase3b', 'translategemma-27b': 'phase4a', 'index-translate-35b': 'phase4a' };

const FAMILIES = ['translategemma-12b', 'translategemma-27b', 'index-translate-9b', 'index-translate-35b'];
const TAG = 'is';

const floor = {};
for (const family of FAMILIES) {
  const round = BASE_ROUND[family];
  const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'runs', `steering-${round}-A0r2`, '_replicate_sample.json'), 'utf8'));
  if (!sample.cells.includes(`${family}|${TAG}`)) continue;
  const b = rowsOf(rd(round, 'A0', family, TAG));
  const r = rowsOf(rd(round, 'A0r2', family, TAG));
  let flips = 0;
  for (const [row, val] of b) if (r.get(row) !== val) flips++;
  floor[family] = { rowsFlip: flips, rate: flips / b.size, floorRows: Math.max(5, 2 * flips / b.size * 44), pairs: 1, family };
}

const out = [];
for (const arm of ['A0', 'A_FULL', 'A_BTN']) {
  for (const family of FAMILIES) {
    const baseRound = BASE_ROUND[family];
    const base = rd(baseRound, 'A0', family, TAG);
    const rep = rd(baseRound, 'A0r2', family, TAG);
    const cand = arm === 'A0' ? base : rd(CAND_ROUND[family], arm, family, TAG);
    if (!base || !cand) { out.push({ arm, family, note: 'missing cell' }); continue; }
    const vb = rowsOf(base), vr = rep ? rowsOf(rep) : new Map(), vc = rowsOf(cand);
    const stable = [...vb.entries()].filter(([row, v]) => v === 'critical' && vr.get(row) === 'critical').map(([row]) => row);
    const cleared = stable.filter(row => vc.get(row) === 'ok');
    const notCleared = stable.filter(row => vc.get(row) !== 'ok');
    const newCritical = [...vc.entries()].filter(([, v]) => v === 'critical').map(([row]) => row).filter(row => !stable.includes(row));
    const newMajor = [...vc.entries()].filter(([row, v]) => v === 'major'
      && ['ok', 'minor'].includes(String(vb.get(row))) && ['ok', 'minor'].includes(String(vr.get(row)))).map(([row]) => row);
    const ib = indexOf(base), ic = indexOf(cand);
    out.push({
      arm, family,
      scoreBase: ib.score, scoreCand: ic.score, okBase: ib.ok, okCand: ic.ok, cBase: ib.C, cCand: ic.C,
      uBase: ib.U, uCand: ic.U, stable, cleared, notCleared, newCritical, newMajor,
      floorRows: floor[family] ? Number(floor[family].floorRows.toFixed(1)) : null,
      passes: stable.length > 0 && notCleared.length === 0 && newCritical.length === 0 && newMajor.length === 0
        && ic.ok >= ib.ok && ic.U <= ib.U && Number(ic.score) >= Number(ib.score),
    });
  }
}

console.log('Icelandic across four families (instrument ec907e04, policy d2f420cf)\n');
console.log('| family | config | score | ok | C | U | stable crits | cleared | new crit | new major | clear rule |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of out) {
  if (r.note) { console.log(`| ${r.family} | ${r.arm} | — | — | — | — | — | — | — | — | ${r.note} |`); continue; }
  console.log(`| ${r.family} | ${r.arm} | ${r.scoreBase === r.scoreCand ? r.scoreCand : `${r.scoreBase} → ${r.scoreCand}`} | ${r.okBase === r.okCand ? r.okCand : `${r.okBase} → ${r.okCand}`} | ${r.cBase === r.cCand ? r.cCand : `${r.cBase} → ${r.cCand}`} | ${r.uBase === r.uCand ? r.uCand : `${r.uBase} → ${r.uCand}`} | ${JSON.stringify(r.stable)} | ${JSON.stringify(r.cleared)} | ${JSON.stringify(r.newCritical)} | ${JSON.stringify(r.newMajor)} | ${r.passes ? 'pass' : 'fail'} |`);
}
console.log('\nNoise floor per family (rows that flip on identical bytes):');
for (const [f, v] of Object.entries(floor)) console.log(`  ${f.padEnd(20)} flips ${v.rowsFlip}/44  rate ${(v.rate * 100).toFixed(1)}%  floor ${v.floorRows.toFixed(1)} rows`);
fs.writeFileSync(path.join(ROOT, 'eval', 'reports', 'is_four_family_2026-12-07.json'), JSON.stringify(out, null, 2) + '\n');
console.log('\nwrote eval/reports/is_four_family_2026-12-07.json');
