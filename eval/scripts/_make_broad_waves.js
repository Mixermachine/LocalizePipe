const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { resolveLanguageName } = require('./lib/language_names');

// 8-hour broadening run. Three pre-registered waves of six cells each (holmN 6 per wave, p < 0.0083), drawn from
// reachable languages that were never worked before. Script-defect cells get A_LANG; meaning-dominant cells get
// A_MEAN. Baseline per cell is the directive that ships today, so a win is a win over the incumbent.
//
// Deliberately NOT done here: no selection across waves, no re-use of a wave's p-value to justify the next wave.
// A cell that fails only on significance is recorded as measured-but-unproven, not retried until it passes.

const PLANNED = [
  // wave 1 — the five script-defect cells with headroom, plus one meaning-dominant 9b cell
  { tag: 'sd-Deva', fam: 'translategemma-12b', arm: 'A_LANG' },
  { tag: 'ia', fam: 'index-translate-9b', arm: 'A_LANG' },
  { tag: 'pa-Arab', fam: 'translategemma-12b', arm: 'A_LANG' },
  { tag: 'yi', fam: 'index-translate-9b', arm: 'A_LANG' },
  { tag: 'ji', fam: 'index-translate-9b', arm: 'A_LANG' },
  { tag: 'sn', fam: 'index-translate-9b', arm: 'A_MEAN' },
  // wave 2 — meaning-dominant 12b cells, six different languages
  { tag: 'se', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'cv', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'mi', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'ji', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'ckb', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'mg', fam: 'translategemma-12b', arm: 'A_MEAN' },
  // wave 3 — six more, 12b meaning-dominant
  { tag: 'so', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'dv', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'si', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'as', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'cy', fam: 'translategemma-12b', arm: 'A_MEAN' },
  { tag: 'ug', fam: 'translategemma-12b', arm: 'A_MEAN' },
];

const shipped = JSON.parse(fs.readFileSync('eval/dataset/custom_steering_instructions.json', 'utf8'));
const wc = t => String(t).trim().split(/\s+/).filter(Boolean).length;

const SCRIPT_BY_SUFFIX = { Devanagari: 'Devanagari', Arab: 'Arabic', Cyrl: 'Cyrillic', Latn: 'Latin', Tibt: 'Tibetan', Mtei: 'Meitei Mayek', Limb: 'Limbu' };
function scriptOf(tag) {
  const parts = tag.split('-');
  if (parts.length > 1) return SCRIPT_BY_SUFFIX[parts[1]] || null;
  return null;
}
function langOf(tag) {
  const r = resolveLanguageName(tag);
  return r && r.name ? r.name.replace(/\s*\([^)]*\)$/, '') : tag;
}

const waves = [PLANNED.slice(0, 6), PLANNED.slice(6, 12), PLANNED.slice(12, 18)];
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const report = [];

waves.forEach((cells, index) => {
  const round = `phase5${'efg'[index]}`;
  const arms = { A0: {}, A_LANG: {}, A_MEAN: {} };
  for (const { tag, fam, arm } of cells) {
    const entry = shipped[tag] && shipped[tag].instruction ? String(shipped[tag].instruction) : '';
    arms.A0[tag] = entry
      ? { text: entry, axis: 'baseline', words: wc(entry) }
      : { text: '', axis: 'baseline-none', words: 0 };
    const baseWords = entry ? wc(entry) : 0;
    const lang = langOf(tag);
    const script = scriptOf(tag);
    const scriptClause = script ? ', written in ' + script + ' script' : '';
    const text = arm === 'A_LANG'
      ? 'Translate into ' + lang + scriptClause + ' with its standard orthography. Keep the whole string in ' + lang
        + ' from the first word to the last, and leave format tokens in Latin letters. Render the whole sentence, keep the source order of its parts, and write every natural word inside the target script.'
      : 'Translate every clause of each string into ' + lang + ' and keep the whole meaning, including short qualifiers and adverbs. Keep placeholder tokens, currency symbols and numeric specifiers exactly as they stand. Preserve the reason or condition each sentence states, and keep the tone of the original.';
    if (wc(text) < baseWords + 3) throw new Error(`${tag}/${fam}: candidate ${wc(text)} words vs baseline ${baseWords}`);
    arms[arm][tag] = { axis: arm === 'A_LANG' ? 'script-language' : 'omission', textByFamily: { [fam]: text } };
    report.push({ round, tag, fam, arm, baseWords, candWords: wc(text) });
  }
  // an arm with no cells must not appear: a declared arm with no measurement manufactures invalid comparisons
  for (const k of ['A_LANG', 'A_MEAN']) if (!Object.keys(arms[k]).length) delete arms[k];

  const armsFile = `eval/steering/arms_${round}_broad.json`;
  fs.writeFileSync(armsFile, JSON.stringify({
    note: `Wave ${index + 1} of the 8-hour broadening run. Baseline is the shipped directive; candidates are written per family. holmN 6, pre-registered before measuring.`,
    arms,
  }, null, 2) + '\n');

  const dir = `eval/runs/steering-${round}`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${dir}/_round_plan.json`, JSON.stringify({
    round, rule: 'ladder', createdAt: new Date().toISOString(),
    cohort: [...new Set(cells.map(c => c.tag))],
    families: [...new Set(cells.map(c => c.fam))],
    arms: Object.keys(arms).filter(a => a !== 'A0'),
    shipping: cells.map(c => `${c.tag}:${c.fam}`),
    holmN: cells.length,
    fwer: 0.05,
    armsFile,
    armsSha256: sha(armsFile),
    cells,
    note: 'Wave pre-registration: holmN equals the number of cells in this wave, so a claim must beat p < 0.0083.',
  }, null, 2) + '\n');
  console.log(round, 'cells', cells.length, 'arms', Object.keys(arms).filter(a => a !== 'A0').join(','), 'sha', sha(armsFile).slice(0, 12));
});

for (const r of report) console.log(' ', r.round, r.tag.padEnd(9), r.fam.padEnd(20), r.arm.padEnd(7), 'baseline', String(r.baseWords).padStart(2), '-> candidate', r.candWords);
