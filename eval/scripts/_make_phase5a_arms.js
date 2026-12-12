const fs = require('fs');
const crypto = require('crypto');

// Round phase5a, rebuilt after review pass 2.
//
// A0 is what ships today: every cohort language already carries a directive of 24-36 words, so an empty baseline
// would have measured a language state that does not exist. Candidates must beat the incumbent, and the harness
// requires a candidate to add at least three words over its baseline, so each candidate is written to clear that
// margin with real content rather than filler.
//
// Cohort: reachable (SUPPORTED / INDETERMINATE), both families scored, ranked by total criticals, ties by tag.
// nr 46, io 41, bh 36, dz 36, os 32, rn 31, bo 30, an 29.  (se also 29, loses the tie on tag order.)

const COHORT = {
  nr: { lang: 'South Ndebele', script: 'Latin' },
  io: { lang: 'Ido', script: 'Latin' },
  bh: { lang: 'Bihari', script: 'Devanagari' },
  dz: { lang: 'Dzongkha', script: 'Tibetan' },
  os: { lang: 'Ossetian', script: 'Cyrillic' },
  rn: { lang: 'Kirundi', script: 'Latin' },
  bo: { lang: 'Tibetan', script: 'Tibetan' },
  an: { lang: 'Aragonese', script: 'Latin' },
};

const shipped = JSON.parse(fs.readFileSync('eval/dataset/custom_steering_instructions.json', 'utf8'));
const wc = t => String(t).trim().split(/\s+/).filter(Boolean).length;

// Legitimate clauses, not padding: each one names something the model must do with this language or this cell.
const LANG_CLAUSES = {
  'index-translate-9b': [
    'Keep the whole string in the target form from the first word to the last.',
    'Write every natural word in the target script, and leave format tokens in Latin letters.',
  ],
  'translategemma-12b': [
    'Render the whole sentence, not a summary of it, and keep the source order of its parts.',
    'Translate the string itself and keep the output free of commentary about it.',
  ],
};
const MEAN_CLAUSES = {
  'index-translate-9b': [
    'Keep every clause, including short qualifiers and adverbs that soften or limit the action.',
    'Preserve placeholders and numeric specifiers exactly as they appear in the source string.',
  ],
  'translategemma-12b': [
    'Carry the full meaning of the sentence, including the reason or condition it states.',
    'Keep interface verbs in the form used for buttons and menu entries.',
  ],
};

const arms = { A0: {}, A_LANG: {}, A_MEAN: {} };
const report = [];

for (const [tag, { lang, script }] of Object.entries(COHORT)) {
  const entry = shipped[tag];
  if (!entry || !entry.instruction) throw new Error(`no shipped directive for ${tag}`);
  const baseText = entry.instruction;
  const baseWords = wc(baseText);
  arms.A0[tag] = { text: baseText, axis: 'baseline', words: baseWords };

  for (const family of ['index-translate-9b', 'translategemma-12b']) {
    const langText = [
      'Translate into ' + lang + ', written in ' + script + ' script with its standard orthography.',
      LANG_CLAUSES[family][0],
      LANG_CLAUSES[family][1],
    ].join(' ');
    const meanText = [
      'Translate every clause of each string into ' + lang + ' and keep the whole meaning.',
      MEAN_CLAUSES[family][0],
      MEAN_CLAUSES[family][1],
    ].join(' ');

    arms.A_LANG[tag] = arms.A_LANG[tag] || { axis: 'script-language', textByFamily: {} };
    arms.A_MEAN[tag] = arms.A_MEAN[tag] || { axis: 'omission', textByFamily: {} };
    arms.A_LANG[tag].textByFamily[family] = langText;
    arms.A_MEAN[tag].textByFamily[family] = meanText;

    report.push({ tag, family, baseWords, langWords: wc(langText), meanWords: wc(meanText) });
  }
}

const short = report.filter(r => r.langWords < r.baseWords + 3 || r.meanWords < r.baseWords + 3);
if (short.length) {
  for (const r of short) console.error('too short vs baseline:', JSON.stringify(r));
  throw new Error(`${short.length} candidate texts do not clear the 3-word axis delta`);
}

const out = {
  note: 'Round phase5a. A0 is the shipped directive for each language (axis baseline, measured not linted). Candidates are written per family from that family\'s dominant defect and clear the 3-word axis delta against the incumbent.',
  arms,
};
fs.writeFileSync('eval/steering/arms_phase5a_small_models.json', JSON.stringify(out, null, 2) + '\n');
console.log('words per cell:');
for (const r of report) console.log(' ', r.tag.padEnd(4), r.family.padEnd(20), 'baseline', String(r.baseWords).padStart(2), '| A_LANG', String(r.langWords).padStart(2), '| A_MEAN', String(r.meanWords).padStart(2));
console.log('arms sha', crypto.createHash('sha256').update(fs.readFileSync('eval/steering/arms_phase5a_small_models.json')).digest('hex').slice(0, 12));
