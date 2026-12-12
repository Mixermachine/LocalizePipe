const fs = require('fs');
const crypto = require('crypto');

const wc = t => String(t).trim().split(/\s+/).filter(Boolean).length;
const shipped = JSON.parse(fs.readFileSync('eval/dataset/custom_steering_instructions.json', 'utf8'));

// R2 (plan 11.10): completeness plus explicit preservation of money/number furniture. os and bh both dropped a lot
// of harm in phase5a and then failed on ambiguous currency rows moving from ok to uncertain.
const L = { os: { lang: 'Ossetian', script: 'Cyrillic', base: 30 }, bh: { lang: 'Bihari', script: 'Devanagari', base: 27 } };
const armsC = { A0: {}, A_CUR: {} };
for (const [tag, { lang, script }] of Object.entries(L)) {
  armsC.A0[tag] = { text: shipped[tag].instruction, axis: 'baseline', words: wc(shipped[tag].instruction) };
  const text = 'Translate every clause of each string into ' + lang + ', written in ' + script
    + ' script, and keep the whole meaning including short qualifiers and adverbs. '
    + 'Keep every currency symbol, percent sign, numeric specifier and markup tag exactly where it stands beside its number.';
  if (wc(text) < L[tag].base + 3) throw new Error(`${tag}: candidate too short (${wc(text)} vs ${L[tag].base})`);
  armsC.A_CUR[tag] = { axis: 'structural', textByFamily: { 'index-translate-9b': text, 'translategemma-12b': text } };
}
fs.writeFileSync('eval/steering/arms_phase5c_cur_os_bh.json', JSON.stringify({
  note: 'R2 of the execution ladder: currency/number-preserving completeness for the two cells whose phase5a failure was the dual bound, not the effect.',
  arms: armsC,
}, null, 2) + '\n');

// R3: the same text that won on an/9b, measured on an/12b. A win on one model is not assumed to transfer (§11.2).
const armsD = { A0: {}, A_LANG: {} };
const anText = JSON.parse(fs.readFileSync('eval/steering/arms_phase5a_small_models.json', 'utf8'))
  .arms.A_LANG.an.textByFamily['translategemma-12b'];
armsD.A0.an = { text: shipped.an.instruction, axis: 'baseline', words: wc(shipped.an.instruction) };
armsD.A_LANG.an = { axis: 'script-language', textByFamily: { 'translategemma-12b': anText } };
if (wc(anText) < wc(shipped.an.instruction) + 3) throw new Error('an/12b candidate too short');
fs.writeFileSync('eval/steering/arms_phase5d_an12b.json', JSON.stringify({
  note: 'R3 of the execution ladder: the accepted an/9b text, measured on an/12b. Transport is a hypothesis, not a finding.',
  arms: armsD,
}, null, 2) + '\n');

const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const writePlan = (round, { cohort, families, arms, shipping, holmN, armsFile, note }) => {
  const dir = `eval/runs/steering-${round}`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${dir}/_round_plan.json`, JSON.stringify({
    round, rule: 'ladder', createdAt: new Date().toISOString(),
    cohort, families, arms, shipping, holmN, fwer: 0.05,
    armsFile, armsSha256: sha(armsFile), note,
  }, null, 2) + '\n');
};

writePlan('phase5c', {
  cohort: ['os', 'bh'], families: ['index-translate-9b'], arms: ['A_CUR'],
  shipping: ['os:index-translate-9b', 'bh:index-translate-9b'], holmN: 2,
  armsFile: 'eval/steering/arms_phase5c_cur_os_bh.json',
  note: 'R2: dual-bound repair for the two largest phase5a effects that were refused by it.',
});
writePlan('phase5d', {
  cohort: ['an'], families: ['translategemma-12b'], arms: ['A_LANG'],
  shipping: ['an:translategemma-12b'], holmN: 1,
  armsFile: 'eval/steering/arms_phase5d_an12b.json',
  note: 'R3: transport check of the accepted an/9b text on the other model.',
});

console.log('R2 arms sha', sha('eval/steering/arms_phase5c_cur_os_bh.json').slice(0, 12));
console.log('R3 arms sha', sha('eval/steering/arms_phase5d_an12b.json').slice(0, 12));
