const fs = require('fs');
const crypto = require('crypto');
const { resolveLanguageName } = require('./lib/language_names');

// Wave i — the code that dominates every unworked cell is wrong_language, not omission. So the arm is a bare
// language anchor with no completeness request attached: say which language, say every word stays in it, and
// nothing else. Wave e showed that A_LANG helps some 9b cells and hurts others; wave h's 12b cells showed that a
// script anchor can itself produce mixed-script output. This wave isolates the anchor alone on six cells where the
// dominant defect is the language, including one 12b cell so the two models are directly comparable on the same
// shape.
const CELLS = [
  { tag: 'lu', fam: 'index-translate-9b' },
  { tag: 'na', fam: 'index-translate-9b' },
  { tag: 'sc', fam: 'index-translate-9b' },
  { tag: 'za', fam: 'index-translate-9b' },
  { tag: 'tw', fam: 'index-translate-9b' },
  { tag: 'lu', fam: 'translategemma-12b' },
];

const ROUND = 'phase5i';
const shipped = JSON.parse(fs.readFileSync('eval/dataset/custom_steering_instructions.json', 'utf8'));
const wc = t => String(t).trim().split(/\s+/).filter(Boolean).length;
const SCRIPT = { Latn: 'Latin', Arab: 'Arabic', Cyrl: 'Cyrillic', Deva: 'Devanagari', Tibt: 'Tibetan', Hans: 'simplified Chinese', Hant: 'traditional Chinese' };
const scriptOf = tag => (tag.includes('-') ? SCRIPT[tag.split('-')[1]] || null : null);
const langOf = tag => {
  const r = resolveLanguageName(tag);
  return r && r.name ? r.name.replace(/\s*\([^)]*\)$/, '') : tag;
};

const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const arms = { A0: {}, A_ANCHOR: {} };
const rows = [];

for (const { tag, fam } of CELLS) {
  const entry = shipped[tag] && shipped[tag].instruction ? String(shipped[tag].instruction) : '';
  arms.A0[tag] = entry
    ? { text: entry, axis: 'baseline', words: wc(entry) }
    : { text: '', axis: 'baseline-none', words: 0 };
  const baseWords = entry ? wc(entry) : 0;
  const lang = langOf(tag);
  const script = scriptOf(tag);
  // Only positive directives. No "do not switch", no "avoid": the review's mechanism is capture by a neighbour
  // language, and naming the target twice is what an anchor is for.
  let text = 'Translate this text into ' + lang + (script ? ', written in ' + script + ' script' : '')
    + '. Write every natural word in ' + lang + ' and keep the format tokens in Latin letters. Keep each string in '
    + lang + ' from the first word to the last.';
  if (wc(text) < baseWords + 3) text += ' Use the usual ' + lang + ' wording for interface labels.';
  if (wc(text) < baseWords + 3) throw new Error(`${tag}/${fam}: candidate ${wc(text)} words vs baseline ${baseWords}`);
  // The arms file is keyed by tag, so a tag measured on two models must carry one entry with both family texts.
  // Writing the entry per cell let the second cell's text overwrite the first, leaving lu/9b with an undefined text.
  arms.A_ANCHOR[tag] = arms.A_ANCHOR[tag] || { axis: 'script-language', textByFamily: {} };
  arms.A_ANCHOR[tag].textByFamily[fam] = text;
  rows.push({ tag, fam, baseWords, candWords: wc(text) });
}

const armsFile = `eval/steering/arms_${ROUND}_broad.json`;
fs.writeFileSync(armsFile, JSON.stringify({
  note: 'Wave i. One arm, A_ANCHOR: a bare target-language anchor with no completeness request, aimed at the code that dominates the remaining cells (wrong_language). Includes one 12b cell so the same shape can be compared across models.',
  arms,
}, null, 2) + '\n');

const dir = `eval/runs/steering-${ROUND}`;
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(`${dir}/_round_plan.json`, JSON.stringify({
  round: ROUND, rule: 'ladder', createdAt: new Date().toISOString(),
  cohort: [...new Set(CELLS.map(c => c.tag))],
  families: [...new Set(CELLS.map(c => c.fam))],
  arms: ['A_ANCHOR'],
  shipping: CELLS.map(c => `${c.tag}:${c.fam}`),
  holmN: CELLS.length, fwer: 0.05,
  armsFile, armsSha256: sha(armsFile), cells: CELLS,
  note: 'Pre-registered: holmN 6, so a claim must beat p < 0.0083. Arm shape chosen from the measured defect distribution (wrong_language dominant in all six cells), not from the failure of previous texts.',
}, null, 2) + '\n');

// Candidate-only file, because a baseline in a measure arms file makes measure try to re-translate the seeded cell.
const cand = { note: arms.note, arms: { A_ANCHOR: arms.A_ANCHOR } };
fs.writeFileSync(`eval/steering/arms_${ROUND}_cand.json`, JSON.stringify(cand, null, 2) + '\n');

for (const r of rows) console.log(r.tag.padEnd(6), r.fam.replace('translategemma-12b', '12b').replace('index-translate-9b', '9b').padEnd(4), 'baseline', String(r.baseWords).padStart(2), '-> candidate', r.candWords);
console.log('arms sha', sha(armsFile).slice(0, 12));
