#!/usr/bin/env node
'use strict';
/**
 * Script-consistency ledger.
 *
 * The judge instrument only checks script when the tag carries a script subtag (`sd-Deva`, `cnr-Cyrl`). A bare tag
 * gets `script_gate.applicable = false`, so a cell can return four different alphabets and nothing deterministic
 * notices. That is a hole, and it silently favours bare tags in every bare-vs-variant comparison, because one
 * wrong-language row costs 100 on the severity ladder and only the variant is ever charged.
 *
 * Script detection needs no judge, so this ledger is free and can be recomputed at will. It answers, per cell:
 * which script dominates, how much of the cell is in it, and whether the tag's own script subtag was honoured.
 *
 *   node eval/scripts/build_script_consistency.js [--run=regen-2026-12-04] [--write]
 */
const fs = require('fs');
const path = require('path');
const { observedScripts } = require('./lib/judge_v3');

const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};
const RUN = arg('run', 'regen-2026-12-04');
const WRITE = process.argv.includes('--write');

// Script subtag -> the script name the detector reports. 'Other' covers syllabaries the detector groups together.
const SUBTAG_SCRIPT = {
  Latn: 'Latin', Cyrl: 'Cyrillic', Arab: 'Arabic', Deva: 'Devanagari', Guru: 'Gurmukhi',
  Beng: 'Bengali', Thai: 'Thai', Tibt: 'Tibetan', Grek: 'Greek', Armn: 'Armenian',
  Hebr: 'Hebrew', Geor: 'Georgian', Ethi: 'Ethiopic', Mlym: 'Malayalam', Taml: 'Tamil',
  Telu: 'Telugu', Knda: 'Kannada', Gujr: 'Gujarati', Orya: 'Oriya', Sinh: 'Sinhala',
  // N'Ko writes its own script, which the detector reports as 'Nko'. A missing mapping here read as "no expected
  // script", which made a tag the model ignored look like a tag that was never asked for.
  Nkoo: 'Nko',
  // Canadian Aboriginal syllabics are grouped with the other syllabaries by the detector.
  Cans: 'Other',
};
// A row counts toward a script only when at least this share of its letters is in that script.
const ROW_SHARE = 0.6;
// A cell is "consistent" when its dominant script covers at least this share of rows. Two thresholds, because
// 71-79 % is a different claim from 27 %: a cell that is mostly one script with some spill is a steering target,
// a cell that is four scripts in equal parts is not a cell at all.
const CONSISTENT = 0.8;
const BORDERLINE = 0.9;

// Languages whose standard orthography mixes scripts INSIDE a single string. Japanese is kanji plus kana, and a
// row-level "dominant script" flips between them depending on the ratio, so ja scores 46 % on every family and
// would be flagged by a naive gate. An exemption must be per language and explicit: a gate that flags Japanese on
// every model is obviously wrong, and a silent per-row fudge would hide a real mixed-script cell.
const MIXED_ORTHOGRAPHY = new Set(['ja']);

function rowScript(text) {
  const obs = observedScripts(String(text || ''));
  const total = Object.values(obs).reduce((a, b) => a + b, 0);
  if (!total) return { script: 'none', share: 0 };
  const [name, n] = Object.entries(obs).sort((a, b) => b[1] - a[1])[0];
  const share = n / total;
  return { script: share >= ROW_SHARE ? name : 'mixed', share };
}

function cellLedger(family, tag) {
  const p = path.join(ROOT, 'eval', 'runs', RUN, 'translations', family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  const list = Array.isArray(raw) ? raw : (raw.rows || []);
  if (!list.length) return null;

  const rows = list.map(r => rowScript(r.normalized_translation || r.raw_translation));
  const freq = {};
  for (const r of rows) freq[r.script] = (freq[r.script] || 0) + 1;
  const [dominant, dominantRows] = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];

  const subtag = (String(tag).split('-')[1] || '');
  const expected = SUBTAG_SCRIPT[subtag.charAt(0).toUpperCase() + subtag.slice(1).toLowerCase()] || null;
  const consistency = dominantRows / rows.length;
  const offMajority = rows.length - dominantRows;

  return {
    family,
    tag,
    rows: rows.length,
    dominantScript: dominant,
    dominantRows,
    consistency: Number(consistency.toFixed(3)),
    offMajorityRows: offMajority,
    mixedRows: freq.mixed || 0,
    subtag: expected ? subtag : null,
    expectedScript: expected,
    // Only meaningful when the tag names a script. 'honoured' means the named script is the dominant one at a rate
    // the cell can be trusted at; anything else is a tag the model read and then ignored.
    subtagHonoured: expected ? (dominant === expected && consistency >= CONSISTENT) : null,
    wrongScript: expected ? dominant !== expected : null,
    mixedOrthography: MIXED_ORTHOGRAPHY.has(String(tag).split('-')[0]),
    // An exempt language is banded 'exempt' rather than 'unstable': the raw numbers stay visible, and no consumer can
    // mistake a kanji/kana ratio for a defect by reading the band alone.
    band: MIXED_ORTHOGRAPHY.has(String(tag).split('-')[0]) ? 'exempt'
      : (consistency >= BORDERLINE ? 'consistent' : (consistency >= CONSISTENT ? 'borderline' : 'unstable')),
    scriptFrequencies: freq,
  };
}

function families() {
  const w = path.join(ROOT, 'eval', 'workers.json');
  if (fs.existsSync(w)) {
    const j = JSON.parse(fs.readFileSync(w, 'utf8'));
    // workers.json describes machines, not families, so the fleet comes from the run's own translation directories.
    // Guessing a family list from a file that never held one is how a ledger ends up quietly covering one model.
    const list = (Array.isArray(j.families) ? j.families : [])
      .map(f => (typeof f === 'string' ? f : f.familyId || f.family)).filter(Boolean);
    if (list.length) return list;
  }
  const dir = path.join(ROOT, 'eval', 'runs', RUN, 'translations');
  return fs.readdirSync(dir).filter(f => fs.statSync(path.join(dir, f)).isDirectory());
}

const cells = [];
for (const family of families()) {
  const dir = path.join(ROOT, 'eval', 'runs', RUN, 'translations', family);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    const led = cellLedger(family, f.replace(/\.json$/, ''));
    if (led) cells.push(led);
  }
}

const bare = cells.filter(c => !c.subtag);
const variant = cells.filter(c => c.subtag);
// An exempt language is reported, never counted as unstable.
const unstableBare = bare.filter(c => !c.mixedOrthography && c.consistency < CONSISTENT);
const borderlineBare = bare.filter(c => !c.mixedOrthography && c.consistency >= CONSISTENT && c.consistency < BORDERLINE);
const exemptBare = bare.filter(c => c.mixedOrthography);
const wrongScript = variant.filter(c => c.wrongScript);
const lowConsistencyVariant = variant.filter(c => !c.wrongScript && c.consistency < CONSISTENT);

const ledger = {
  note: 'Deterministic script ledger. No judge involvement: this is computed from stored translation bytes, so it can '
    + 'be recomputed freely and never needs re-judging. A bare tag is never script-checked by the judge instrument, '
    + 'which is why the bare-vs-variant comparisons in earlier reports are confounded.',
  run: RUN,
  rowShareThreshold: ROW_SHARE,
  consistentThreshold: CONSISTENT,
  totals: {
    cells: cells.length,
    bareCells: bare.length,
    variantCells: variant.length,
    unstableBareCells: unstableBare.length,
    borderlineBareCells: borderlineBare.length,
    exemptMixedOrthographyCells: exemptBare.length,
    wrongScriptVariantCells: wrongScript.length,
    lowConsistencyVariantCells: lowConsistencyVariant.length,
  },
  worstBare: unstableBare
    .sort((a, b) => a.consistency - b.consistency)
    .slice(0, 40)
    .map(c => ({ family: c.family, tag: c.tag, dominantScript: c.dominantScript, consistency: c.consistency, offMajorityRows: c.offMajorityRows })),
  borderlineBare: borderlineBare
    .sort((a, b) => a.consistency - b.consistency)
    .slice(0, 40)
    .map(c => ({ family: c.family, tag: c.tag, dominantScript: c.dominantScript, consistency: c.consistency, offMajorityRows: c.offMajorityRows })),
  exemptMixedOrthography: exemptBare.map(c => ({ family: c.family, tag: c.tag, consistency: c.consistency })),
  wrongScriptVariant: wrongScript.map(c => ({ family: c.family, tag: c.tag, expectedScript: c.expectedScript, dominantScript: c.dominantScript })),
  lowConsistencyVariant: lowConsistencyVariant.map(c => ({ family: c.family, tag: c.tag, expectedScript: c.expectedScript, consistency: c.consistency })),
  cells,
};

console.log(`run ${RUN}: ${cells.length} cells (${bare.length} bare, ${variant.length} variant)`);
console.log(`  bare cells below ${CONSISTENT * 100}% consistency: ${unstableBare.length}`);
console.log(`  variant cells with the WRONG script: ${wrongScript.length}`
  + (wrongScript.length ? ` -> ${wrongScript.map(c => c.family + '/' + c.tag + ':' + c.dominantScript).join(', ')}` : ''));
console.log(`  variant cells right script but under ${CONSISTENT * 100}%: ${lowConsistencyVariant.length}`
  + (lowConsistencyVariant.length ? ` -> ${lowConsistencyVariant.map(c => c.family + '/' + c.tag + ' ' + Math.round(c.consistency * 100) + '%').join(', ')}` : ''));

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'steering', 'script_consistency.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(ledger, null, 2) + '\n');
  console.log(`wrote ${path.relative(ROOT, out)}`);
} else {
  console.log('dry: add --write to emit eval/steering/script_consistency.json');
}
