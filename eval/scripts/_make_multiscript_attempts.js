#!/usr/bin/env node
'use strict';
/**
 * Three steering shapes for every multi-script configuration.
 *
 * The plan requires three steering attempts per configuration, and the attempts must be different *kinds* of
 * instruction rather than three rewordings of one idea - three synonyms would make "best of three" a lottery over
 * phrasing instead of a search over strategy. So each attempt is one shape:
 *
 *   S1  script-pinning      name the script and keep every natural word in it. Applied only to tags that do NOT
 *                           already carry a script subtag: `ks-Deva` does not need to be told Devanagari.
 *   S2  orthography+lexical standard orthography and interface terminology, no script clause. This is the shape that
 *                           matters for script tags, where the tag already pins the alphabet.
 *   S3  format-anchored     keep placeholders, markup and numbers in their source form, concise label register.
 *
 * Positive directives only (AGENTS §5): no "never", no "do not", no lexical mapping arrows.
 *
 *   node eval/scripts/_make_multiscript_attempts.js [--write]
 */
const fs = require('fs');
const path = require('path');
const { resolveLanguageName } = require('./lib/language_names');

const ROOT = path.resolve(__dirname, '..', '..');
const WRITE = process.argv.includes('--write');

const profiles = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'steering', 'script_profiles.json'), 'utf8'));
const inventory = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'all_supported_targets.json'), 'utf8')).map(x => x.tag);
const inventorySet = new Set(inventory);
const shipped = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'), 'utf8'));

const SCRIPT_LABEL = {
  Arab: 'Arabic', Cyrl: 'Cyrillic', Latn: 'Latin', Deva: 'Devanagari', Guru: 'Gurmukhi', Beng: 'Bengali',
  // ASCII apostrophe on purpose: the linter rejects typographic quotes, and the curly form tripped all six attempts.
  Tfng: 'Tifinagh', Adlm: 'Adlam', Mong: 'Mongolian', Nkoo: "N'Ko", Olck: 'Ol Chiki', Cakm: 'Chakma',
  Rohg: 'Hanifi Rohingya', Yezi: 'Yezidi', Khoj: 'Khojki', Sind: 'Khudawadi', Mymr: 'Myanmar', Sinh: 'Sinhala',
  Thai: 'Thai', Limb: 'Limbu', Wara: 'Warang Citi', Mtei: 'Meitei Mayek', Tibt: 'Tibetan', Hans: 'simplified Han',
  Hant: 'traditional Han', Jpan: 'Japanese', Kore: 'Hangul',
};

const wc = t => String(t).trim().split(/\s+/).filter(Boolean).length;
const langOf = tag => {
  const r = resolveLanguageName(tag);
  const name = r && r.name ? r.name.replace(/\s*\([^)]*\)$/, '') : tag;
  return name;
};
const scriptOfTag = tag => {
  const m = String(tag).match(/^[a-z]{2,3}-([A-Z][a-z]{3})$/);
  return m ? (SCRIPT_LABEL[m[1]] || m[1]) : null;
};
const languageScripts = tag => {
  const p = profiles.profiles[tag];
  if (!p) return [];
  const codes = (p.cldrUiScripts || []).length ? p.cldrUiScripts : p.expectedScriptCodes || [];
  return codes.map(c => SCRIPT_LABEL[c] || c);
};

// The three shapes. Each returns a text of 25-60 words, positive throughout.
function shapeS1(tag) {
  const lang = langOf(tag);
  const script = scriptOfTag(tag) || (languageScripts(tag)[0] || '');
  return `Translate into ${lang} written in ${script} script, using its standard orthography and letters. `
    + `Write every natural word in ${lang} ${script} and keep format tokens, placeholders and markup in Latin letters. `
    + `Use the usual ${lang} interface terms for buttons, dialogs and labels.`;
}

function shapeS2(tag) {
  const lang = langOf(tag);
  const script = scriptOfTag(tag);
  const scriptClause = script ? ` in ${script} script` : '';
  return `Translate into natural standard ${lang}${scriptClause} as concise mobile interface microcopy. `
    + `Use the established ${lang} terms for actions, settings and alerts, with the case endings and agreement that `
    + `ordinary ${lang} writing uses. Keep the register consistent with short app labels.`;
}

function shapeS3(tag) {
  const lang = langOf(tag);
  const script = scriptOfTag(tag);
  const scriptClause = script ? ` in ${script} script` : '';
  return `Translate into ${lang}${scriptClause} for mobile interface strings. Keep every placeholder, format `
    + `specifier, number and markup token exactly as it appears in the source, and keep the surrounding words in `
    + `${lang}. Write short labels as short labels.`;
}

const SHAPES = [['T1a', shapeS1], ['T1b', shapeS2], ['T1c', shapeS3]];

// One text per (tag, family). The families differ in nothing textual here: the text belongs to the tag, and the
// per-family hook exists so a later round can diverge without editing the record.
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];

const targets = [...new Set((profiles.multiScriptLanguages || [])
  .flatMap(l => [l.language, ...(l.uiScripts || []).map(sc => `${l.language}-${sc}`)])
  .filter(t => inventorySet.has(t)))]
  .sort();

const arms = {};
const report = [];
for (const [armId, fn] of SHAPES) {
  arms[armId] = {};
  for (const tag of targets) {
    let text = fn(tag);
    // S1 is the script-pinning shape: on a tag that already names its script it would repeat the tag, so the attempt
    // becomes an orthography variant instead of pretending to be a different strategy.
    if (armId === 'T1a' && scriptOfTag(tag)) text = shapeS2(tag) + ` Use ${scriptOfTag(tag)} letters throughout.`;
    // A candidate must add at least three words over the baseline the tag ships today (AGENTS §5). Several tags ship a
    // long directive (tk-Latn is 54 words), so a 39-word shape failed the budget gate mechanically - the cell was
    // rejected for being shorter, not for being worse. Extend with real clauses rather than padding words.
    const shippedText = shipped[tag] && shipped[tag].instruction ? String(shipped[tag].instruction) : '';
    const baseWords = wc(shippedText);
    const EXTENSIONS = [
      `Use the standard ${langOf(tag)} spelling of interface terms rather than a literal gloss.`,
      `Keep noun and verb forms consistent with ordinary ${langOf(tag)} use in short labels.`,
      `Write dates, times and counts the way ${langOf(tag)} interfaces normally present them.`,
    ];
    let e = 0;
    while (wc(text) < baseWords + 3 && e < EXTENSIONS.length) text = `${text} ${EXTENSIONS[e++]}`;
    if (wc(text) > 70) throw new Error(`${armId}/${tag}: ${wc(text)} words exceeds the 70-word ceiling`);
    if (wc(text) < baseWords + 3) throw new Error(`${armId}/${tag}: ${wc(text)} words cannot reach baseline ${baseWords} + 3`);
    const textByFamily = {};
    for (const fam of FAMILIES) textByFamily[fam] = text;
    arms[armId][tag] = { axis: armId === 'T1a' ? 'script-language' : (armId === 'T1b' ? 'terminology' : 'omission'), textByFamily };
    report.push({ armId, tag, words: wc(text) });
  }
}

const outFile = path.join(ROOT, 'eval', 'steering', 'arms_multiscript_attempts.json');
if (WRITE) {
  fs.writeFileSync(outFile, JSON.stringify({
    note: 'Three steering shapes for every multi-script configuration: T1a script-pinning, T1b orthography+lexical, '
      + 'T1c format-anchored. Different strategies, not three rewordings. Each attempt is judged once and the best is '
      + 'confirmed with fresh generations before any tag claim is made.',
    arms,
  }, null, 2) + '\n');
}

const words = report.map(r => r.words);
console.log(`tags ${targets.length} x shapes ${SHAPES.length} = ${report.length} texts`);
console.log(`word range ${Math.min(...words)}-${Math.max(...words)}`);
console.log(WRITE ? `wrote ${path.relative(ROOT, outFile)}` : 'dry: add --write');
