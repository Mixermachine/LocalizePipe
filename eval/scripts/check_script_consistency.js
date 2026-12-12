#!/usr/bin/env node
'use strict';
/**
 * The script-consistency ledger, checked against known cases.
 *
 * A ledger nobody checks is a JSON file with opinions. These assertions pin the cases we established by hand, in both
 * directions: the cells that must be flagged, and the languages that must NOT be flagged because their orthography
 * legitimately mixes scripts inside one string (Japanese is kanji plus kana, and a naive per-row dominant-script test
 * scores it at 46 % on every family).
 *
 *   node eval/scripts/check_script_consistency.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const LEDGER = path.join(ROOT, 'eval', 'steering', 'script_consistency.json');

const checks = [];
const problems = [];
const ok = (name, detail) => checks.push(`${name}: ${detail}`);
const bad = (name, detail) => problems.push(`${name}: ${detail}`);

if (!fs.existsSync(LEDGER)) {
  console.error('refusing: no ledger at eval/steering/script_consistency.json (run build_script_consistency.js --write)');
  process.exit(2);
}
const ledger = JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
const cells = ledger.cells || [];
const find = (family, tag) => cells.find(c => c.family === family && c.tag === tag);

// 1 — the severe bare-tag cells established by hand must be flagged unstable.
const mustFlag = [
  ['index-translate-9b', 'ks'],
  ['index-translate-9b', 'ae'],
  ['index-translate-9b', 'ab'],
  ['index-translate-9b', 'pi'],
  ['translategemma-12b', 'iu'],
];
for (const [family, tag] of mustFlag) {
  const c = find(family, tag);
  if (!c) { bad(`missing cell ${family}/${tag}`, 'the ledger does not contain a cell we know exists'); continue; }
  if (c.band === 'unstable') ok(`flags ${family}/${tag}`, `${Math.round(c.consistency * 100)}% in ${c.dominantScript}`);
  else bad(`missed ${family}/${tag}`, `expected unstable, got ${c.band} at ${Math.round(c.consistency * 100)}%`);
}

// 2 — variant cells whose script subtag was ignored must be flagged as wrong script.
const mustBeWrongScript = [
  ['index-translate-9b', 'sd-Deva'],
  ['index-translate-9b', 'pa-Arab'],
  ['index-translate-9b', 'ms-Arab'],
  ['translategemma-12b', 'bm-Nkoo'],
];
for (const [family, tag] of mustBeWrongScript) {
  const c = find(family, tag);
  if (!c) { bad(`missing cell ${family}/${tag}`, 'variant cell absent from the ledger'); continue; }
  if (c.wrongScript === true) ok(`flags ${family}/${tag}`, `asked for ${c.expectedScript}, got ${c.dominantScript}`);
  else bad(`missed ${family}/${tag}`, `expected wrongScript, got ${c.wrongScript} (dominant ${c.dominantScript})`);
}

// 3 — a variant that was honoured must NOT be flagged.
const mustBeHonoured = [
  ['translategemma-12b', 'pa-Arab'],
  ['translategemma-12b', 'sd-Deva'],
  ['index-translate-9b', 'ku-Latn'],
  ['translategemma-12b', 'sr-Cyrl'],
];
for (const [family, tag] of mustBeHonoured) {
  const c = find(family, tag);
  if (!c) { bad(`missing cell ${family}/${tag}`, 'variant cell absent from the ledger'); continue; }
  if (c.subtagHonoured === true) ok(`honours ${family}/${tag}`, `${c.dominantScript} at ${Math.round(c.consistency * 100)}%`);
  else bad(`wrongly flags ${family}/${tag}`, `expected honoured, got dominant ${c.dominantScript} at ${Math.round(c.consistency * 100)}%`);
}

// 4 — languages whose orthography mixes scripts inside a string must be exempt, never unstable.
for (const tag of ['ja']) {
  const hits = cells.filter(c => c.tag === tag || c.tag.startsWith(`${tag}-`));
  if (!hits.length) { bad(`exemption ${tag}`, 'no cells found to check the exemption against'); continue; }
  const flagged = hits.filter(c => c.band === 'unstable');
  if (flagged.length) bad(`exemption ${tag}`, `${flagged.length} ${tag} cells counted as unstable despite mixed orthography`);
  else ok(`exempts ${tag}`, `${hits.length} cells reported as mixed orthography, none counted unstable`);
}

// 5 — same-script languages must be consistent, or the whole ledger is measuring the detector.
for (const tag of ['de', 'fr', 'es']) {
  const c = find('translategemma-12b', tag);
  if (!c) { bad(`control ${tag}`, 'control cell missing'); continue; }
  if (c.band === 'consistent') ok(`control ${tag}`, `${Math.round(c.consistency * 100)}% ${c.dominantScript}`);
  else bad(`control ${tag}`, `expected consistent, got ${c.band} at ${Math.round(c.consistency * 100)}%`);
}

// 5b — the regression cases the two rules were designed around. Each one is a measured failure, not a hypothesis:
// consistent but wrong script (`aa`, `ii`) and a requested script that was ignored (`sd-Deva`, `pa-Arab` on 9b).
const regressions = [
  ['index-translate-9b', 'aa', 'consistent-but-wrong', 'Afar returned Ethiopic, not Latin'],
  ['index-translate-9b', 'ii', 'consistent-but-wrong', 'Yi returned Han, not the Yi syllabary'],
  ['index-translate-9b', 'sd-Deva', 'wrong-script', 'asked Devanagari, got Arabic'],
  ['index-translate-9b', 'pa-Arab', 'wrong-script', 'asked Arabic, got Gurmukhi'],
];
// The expected script comes from the registry, not from the tag: for a bare tag the ledger cannot say what was
// wanted, which is exactly why `aa` and `ii` looked healthy before the registry existed.
const profilesFile = path.join(ROOT, 'eval', 'steering', 'script_profiles.json');
const profiles = fs.existsSync(profilesFile) ? JSON.parse(fs.readFileSync(profilesFile, 'utf8')).profiles : {};
for (const [family, tag, kind, why] of regressions) {
  const c = find(family, tag);
  if (!c) { bad(`regression ${family}/${tag}`, 'cell missing from the ledger'); continue; }
  const allowed = (profiles[tag] && profiles[tag].expectedScripts) || [];
  const outsideAllowed = allowed.length > 0 && !allowed.includes(c.dominantScript);
  if (kind === 'wrong-script') {
    if (c.wrongScript === true) ok(`regression ${family}/${tag}`, why);
    else bad(`regression ${family}/${tag}`, `expected a wrong script, got band ${c.band} dominant ${c.dominantScript}`);
  } else if (outsideAllowed) {
    ok(`regression ${family}/${tag}`, `${why} - dominant ${c.dominantScript} is outside the allowed set ${allowed.join('/')} (band ${c.band})`);
  } else {
    bad(`regression ${family}/${tag}`, `expected a script outside ${allowed.join('/')}, got ${c.dominantScript} (band ${c.band})`);
  }
}
// Bare `ks` must NOT be flagged for using Devanagari: that is a real Kashmiri script with its own tag. The ledger
// flags it as unstable, which is correct (three scripts in one cell), but the decision must route, not condemn.
const ks = find('index-translate-9b', 'ks');
if (ks && (ks.scriptFrequencies || {}).Devanagari > 0) ok('bare ks uses Devanagari', 'a valid script that must route to ks-Deva rather than count as harm');
else bad('bare ks', 'expected Devanagari rows in the 9b cell, which is why a 100%-Arabic rule would be wrong');

// 6 — the totals must agree with the cells, or the summary is describing a different file.
const unstable = cells.filter(c => !c.mixedOrthography && !c.subtag && c.band === 'unstable').length;
if (unstable !== ledger.totals.unstableBareCells) {
  bad('totals', `summary says ${ledger.totals.unstableBareCells} unstable bare cells, file contains ${unstable}`);
} else {
  ok('totals', `${unstable} unstable bare cells, ${ledger.totals.wrongScriptVariantCells} wrong-script variant cells`);
}

for (const c of checks) console.log(`ok   ${c}`);
for (const p of problems) console.error(`FAIL ${p}`);
console.log(`\n${checks.length} ok, ${problems.length} failed`);
process.exit(problems.length ? 1 : 0);
