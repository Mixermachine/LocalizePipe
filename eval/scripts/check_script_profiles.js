#!/usr/bin/env node
'use strict';
/**
 * The script-profile registry, checked.
 *
 * The registry's job is to be complete about which languages have more than one written form and which of those
 * forms the tag inventory can express. These checks pin the cases that took real work to find, so a rebuild cannot
 * quietly lose them: the four gap classes, the Ajami overrides, the composite scripts, and the control that a
 * single-script language is not flagged.
 *
 *   node eval/scripts/check_script_profiles.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(ROOT, 'eval', 'steering', 'script_profiles.json');
const STATUS = path.join(ROOT, 'eval', 'language_status.json');

const checks = [];
const problems = [];
const ok = (m) => checks.push(m);
const bad = (m) => problems.push(m);

if (!fs.existsSync(REGISTRY)) {
  console.error('refusing: no registry at eval/steering/script_profiles.json (run build_script_profiles.js --write)');
  process.exit(2);
}
const reg = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'));
const has = (list, pred) => list.some(pred);
const gapOf = l => (reg.gaps || []).find(g => g.language === l);

// 1 — the closure property, which is what matters once the tags exist: every UI script of every multi-script
// language in the inventory must have a tag. Before 2026-12-08 this failed for 30 languages; the check now guards the
// state rather than the gap list, so deleting a tag re-opens the hole loudly.
const inv = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'all_supported_targets.json'), 'utf8')).map(x => x.tag));
const untagged = [];
for (const l of reg.multiScriptLanguages || []) {
  if (!l.inInventory && !(l.uiScripts || []).some(sc => inv.has(`${l.language}-${sc}`))) continue;
  for (const sc of l.uiScripts || []) {
    if (!inv.has(`${l.language}-${sc}`) && !inv.has(l.language)) untagged.push(`${l.language}-${sc}`);
  }
}
if (untagged.length) bad(`multi-script languages with no tag for a script they use: ${untagged.join(', ')}`);
else ok(`every multi-script language in the inventory has a tag per script (${(reg.multiScriptLanguages || []).length} languages checked)`);

// 1b — the specific tags that were added to close the gap must still be there.
for (const tag of ['zh-Hant', 'uz-Cyrl', 'uz-Arab', 'mn-Mong', 'ug-Cyrl', 'ku-Arab', 'sat-Olck', 'ccp-Cakm', 'rhg-Rohg',
  'grt-Beng', 'mni-Beng', 'wo-Arab', 'ha-Arab']) {
  if (inv.has(tag)) ok(`tag present ${tag}`);
  else bad(`tag missing ${tag}: a script that was representable has become unrepresentable again`);
}

// 2 — class C stays a decision, not a silence: languages absent from the inventory must be recorded.
const classC = (reg.multiScriptLanguages || []).filter(l => !l.inInventory && !(l.uiScripts || []).some(sc => inv.has(`${l.language}-${sc}`)));
if (classC.length > 0 && reg.classCounts.C_multiScriptLanguageAbsent !== classC.length) {
  bad(`class C count ${reg.classCounts.C_multiScriptLanguageAbsent} disagrees with ${classC.length} languages in the file`);
} else {
  ok(`class C recorded (${classC.length} languages absent from the inventory)`);
}

// 3 — class D is evidence about CLDR, not a defect: keep the list non-empty and named.
if ((reg.classD || []).length > 0) ok(`class D recorded (${reg.classD.length} tags CLDR does not name)`);
else bad('class D is empty: the inventory carries script tags CLDR never names, so an empty list means the check is dead');

// 4 — Ajami and the other CLDR misses must come from the override table, with a reason.
for (const [language, script] of [['wo', 'Arab'], ['ff', 'Arab'], ['so', 'Arab'], ['mg', 'Arab'], ['ha', 'Arab'], ['bm', 'Nkoo'], ['ks', 'Deva']]) {
  const o = (reg.manualOverrides || {})[language];
  if (!o) { bad(`no manual override for ${language}`); continue; }
  if (!(o.add || []).includes(script)) { bad(`${language} override does not add ${script}`); continue; }
  if (!o.why || o.why.length < 20) { bad(`${language} override has no provenance`); continue; }
  ok(`override ${language}+${script}`);
}

// 5 — a living script must not sit in the not-UI exclusion. The property is about the filter, not about whether a
// language in our inventory happens to use it: Syriac and Pahawh Hmong are living even though no tag here uses them.
// Rohg was in this list once, which made every `rhg` gap invisible.
const notUi = new Set(reg.notUiScripts || []);
for (const script of ['Rohg', 'Hmng', 'Hmnp', 'Tirh', 'Syrc', 'Olck', 'Cakm', 'Tfng', 'Mtei', 'Limb', 'Wara']) {
  if (notUi.has(script)) bad(`living script ${script} is in the not-UI exclusion list`);
  else ok(`living script ${script} not excluded`);
}

// 5b — a profile the gate cannot speak for must say so, instead of passing a catch-all group.
const CATCH_ALL = new Set(['Other']);
const silent = Object.entries(reg.profiles || {}).filter(([, p]) => {
  const exp = p.expectedScripts || [];
  return exp.length > 0 && exp.every(x => CATCH_ALL.has(x)) && p.detectorGap !== true;
});
if (silent.length) bad(`profiles with a catch-all expected set and no detectorGap: ${silent.map(([t]) => t).join(', ')}`);
else ok('every catch-all profile is marked detectorGap');
for (const t of ['cr', 'iu', 'iu-Cans', 'oj']) {
  const p = reg.profiles[t];
  if (p && p.detectorGap === true) ok(`${t} marked detectorGap`);
  else bad(`${t} should be detectorGap: syllabics are not detected`);
}
// A Latin tag for the same language must stay verifiable: the gap is the script, not the language.
for (const t of ['iu-Latn']) {
  const p = reg.profiles[t];
  if (p && p.detectorGap !== true) ok(`${t} stays verifiable`);
  else bad(`${t} must not be detectorGap: Latin is detected`);
}

// 6 — composite scripts must be profiled, not exempted.
const ja = reg.profiles['ja'];
const ko = reg.profiles['ko'];
if (ja && (ja.cldrAllScripts || []).includes('Jpan')) ok('ja profiled as Jpan');
else bad('ja is not profiled as Jpan (Han + kana)');
if (ko && (ko.cldrAllScripts || []).includes('Kore')) ok('ko profiled as Kore');
else bad('ko is not profiled as Kore (Hangul + Han)');

// 7 — the policy file must carry every class A and B language, and must not exclude them from runs.
const status = fs.existsSync(STATUS) ? JSON.parse(fs.readFileSync(STATUS, 'utf8')) : { statuses: {} };
for (const g of reg.gaps || []) {
  const e = status.statuses[g.language];
  if (!e || !e.scriptUnrepresented) { bad(`${g.language} not recorded as script-unrepresented`); continue; }
  if (e.excludeFromRuns === true) { bad(`${g.language} is excluded from runs: script gaps are not translation verdicts`); continue; }
  ok(`policy records ${g.language}`);
}

// 8 — control: a single-script, single-tag language must not be flagged in any class.
for (const language of ['de', 'fr', 'es']) {
  const flagged = gapOf(language)
    || (reg.classB || []).some(b => b.language === language)
    || (reg.classD || []).some(d => d.language === language);
  if (flagged) bad(`control ${language} is flagged as a script gap`);
  else ok(`control ${language} unflagged`);
}

for (const c of checks) console.log(`ok   ${c}`);
for (const p of problems) console.error(`FAIL ${p}`);
console.log(`\n${checks.length} ok, ${problems.length} failed`);
process.exit(problems.length ? 1 : 0);
