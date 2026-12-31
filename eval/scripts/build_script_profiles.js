#!/usr/bin/env node
'use strict';
/**
 * Expected-script profile registry.
 *
 * The gap this closes: the harness only ever checked script when a tag carried a script subtag, and the tag inventory
 * was accumulated from what the app shipped and what earlier sweeps used. A language whose second script was never
 * tagged was therefore not just unmeasured, it was unrepresentable. Nothing in the pipeline could say "`zh` has a
 * Traditional form" or "`az` is Cyrillic as often as Latin".
 *
 * Source of truth for scripts is CLDR `likelySubtags` (vendored at eval/dataset/cldr/likelySubtags.json), which names
 * a script for every language<->region pair and, crucially, carries alternate-script keys (`pa-Arab`, `zh-Hant`,
 * `az-Cyrl`). A language with more than one distinct script across its CLDR keys is multi-script by authority, not by
 * whether somebody happened to add a tag.
 *
 *   node eval/scripts/build_script_profiles.js [--write]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const WRITE = process.argv.includes('--write');
const CLDR = path.join(ROOT, 'eval', 'dataset', 'cldr', 'likelySubtags.json');
const INVENTORY = path.join(ROOT, 'eval', 'dataset', 'all_supported_targets.json');
const LEDGER = path.join(ROOT, 'eval', 'steering', 'script_consistency.json');

// CLDR script codes -> the names the deterministic detector reports. CLDR knows hundreds of scripts; the detector
// names a few dozen, so an unmapped script is recorded as the raw code and flagged, never silently dropped.
const SCRIPT_NAME = {
  Latn: 'Latin', Cyrl: 'Cyrillic', Arab: 'Arabic', Deva: 'Devanagari', Guru: 'Gurmukhi', Beng: 'Bengali',
  Thai: 'Thai', Tibt: 'Tibetan', Grek: 'Greek', Armn: 'Armenian', Hebr: 'Hebrew', Geor: 'Georgian',
  Ethi: 'Ethiopic', Mlym: 'Malayalam', Taml: 'Tamil', Telu: 'Telugu', Knda: 'Kannada', Gujr: 'Gujarati',
  Orya: 'Oriya', Sinh: 'Sinhala', Hang: 'Hangul', Hani: 'Han', Hans: 'Han', Hant: 'Han',
  Hira: 'Hiragana', Kana: 'Katakana', Nkoo: 'Nko', Cans: 'Other', Mymr: 'Myanmar', Khmr: 'Khmer',
  Laoo: 'Lao', Mong: 'Mongolian', Adlm: 'Adlam', Yezi: 'Yezidi', Khoj: 'Khojki', Sind: 'Sindhi',
  Limb: 'Limbu', Mtei: 'Meitei Mayek', Lana: 'Tai Tham', Tale: 'Tai Le', Wara: 'Warang Citi',
};

// Scripts that are historical, liturgical or otherwise not a UI choice. Recorded, but never a routing target.
const NOT_UI = new Set(['Bopo', 'Hanb', 'Glag', 'Shaw', 'Armi', 'Hatr', 'Nbat', 'Palm', 'Phli', 'Phlp', 'Krai',
  'Mult', 'Egyp', 'Xsux', 'Ital', 'Goth', 'Runr', 'Ogam', 'Phnx', 'Lyci', 'Lydi', 'Cari', 'Mero', 'Merc',
  'Sarb', 'Narb', 'Mani', 'Mand', 'Samr', 'Ugar', 'Xpeo', 'Brah', 'Khar', 'Sidd', 'Cpmn', 'Diak', 'Nand']);
// A living script was excluded here by mistake: Hanifi Rohingya (`Rohg`) is the modern written form of a living
// language, and excluding it made `rhg` invisible to every gap check. Pahawh Hmong (`Hmng`), Nyiakeng Puachue
// Hmong (`Hmnp`) and Tirhuta (`Tirh`) are likewise living, so they are scripts, not history.
//
// Living scripts with several CLDR codes are normalised to one name, or the variant codes invent multi-script
// languages: Syriac alone would make every Assyrian locale look digraphic.
const SCRIPT_ALIAS = { Syrn: 'Syrc', Syrj: 'Syrc', Syre: 'Syrc', Hmnp: 'Hmng' };

// The detector names a few dozen scripts and groups syllabaries under 'Other'. A profile whose allowed set collapses
// to ['Other'] is a profile the gate cannot speak for: Cyrillic Cree would pass and Latin Inuktitut would fail. Those
// languages are marked detectorGap and excluded from gating instead of pretending the catch-all means something.
const DETECTOR_GAP_SCRIPTS = new Set(['Cans', 'Yiii', 'Hmng', 'Hmnp', 'Limb', 'Wara', 'Mtei', 'Olck', 'Cakm', 'Rohg', 'Tfng']);

// CLDR lists a script only where it has locale data, so it misses real written forms. These overrides are evidence
// about living usage that CLDR does not carry, and each must say where it comes from. The Ajami group is the largest
// specific blind spot: `fr` and `en` data do not give CLDR a reason to know that Hausa, Wolof, Fulfulde, Somali and
// Malagasy are also written in Arabic script.
const MANUAL_SCRIPTS = {
  ha: { add: ['Arab'], why: 'Ajami is a living written form of Hausa (CLDR has ha-Arab only for CM/SD regions)' },
  wo: { add: ['Arab'], why: 'Wolofal: Arabic-script Wolof is in current use; CLDR lists only Latn' },
  ff: { add: ['Arab'], why: 'Fulfulde Ajami is in current use; ff-Adlm is Adlam, a different script' },
  so: { add: ['Arab'], why: 'Arabic-script Somali (Wadaad) is used; CLDR lists only Latn' },
  mg: { add: ['Arab'], why: 'Sorabe: Arabic-script Malagasy is attested in current liturgical use' },
  ks: { add: ['Deva'], why: 'Kashmiri is written in both Arabic and Devanagari; CLDR lists only Arab' },
  bm: { add: ['Nkoo'], why: "N'Ko is a living script for Bambara; CLDR lists only Latn" },
  bjn: { add: ['Arab'], why: 'Banjarese Jawi (Arabic script) is in current use; CLDR lists only Latn' },
  iu: { add: ['Cans', 'Latn'], why: 'Inuktitut syllabics and Latin are both in current use' },
  tt: { add: ['Latn'], why: 'Tatar Latin is in current use in addition to Cyrillic' },
  tk: { add: ['Cyrl'], why: 'Turkmen Cyrillic remains in use in some regions; CLDR lists only Latn' },
  zh: { add: ['Hant'], why: 'Traditional Chinese is a distinct written form, tagged by region only' },
  cnr: { add: ['Cyrl', 'Latn'], why: 'Montenegrin is written in both scripts', default: 'Latn', defaultWhy: 'Latin is the everyday script in official use; the Cyrillic tag is marked non-working in this build' },
  // CLDR has no bh/tw entry at all, so nothing supplies the DEFAULT script: an override that only widens the set
  // (`add`) left `expectedScripts` empty for both, and every reader silently skipped them. Each language has exactly
  // one attested script, so that script is the default; there is no choice being made here.
  bh: { add: ['Deva'], why: 'Bhojpuri is written in Devanagari; CLDR has no bh entry (Bihari is split into bho/mai/mag)', default: 'Deva', defaultWhy: 'the only script the override lists and the only one any family measures (0.886-0.955 Devanagari)' },
  tw: { add: ['Latn'], why: 'Twi is written in Latin; CLDR deprecates tw in favour of ak', default: 'Latn', defaultWhy: 'the only script the override lists; all four families measure 1.0 Latin' },
  ber: { add: ['Latn', 'Tfng'], why: 'Berber is written in Latin and Tifinagh; CLDR has no ber entry' },
};

if (!fs.existsSync(CLDR)) {
  console.error('refusing: no CLDR data at eval/dataset/cldr/likelySubtags.json');
  process.exit(2);
}
const likely = JSON.parse(fs.readFileSync(CLDR, 'utf8')).supplemental.likelySubtags;
const inventory = JSON.parse(fs.readFileSync(INVENTORY, 'utf8')).map(x => x.tag);
const inventorySet = new Set(inventory);
const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')) : { cells: [] };

// --- per-language script sets, from CLDR keys -------------------------------------------------------------
const byLanguage = {};
for (const [key, value] of Object.entries(likely)) {
  const parts = key.split('-');
  const language = parts[0];
  if (language === 'und') continue;
  const raw = (parts[1] && parts[1].length === 4) ? parts[1] : String(value).split('-')[1];
  if (!raw) continue;
  const script = SCRIPT_ALIAS[raw] || raw;
  (byLanguage[language] = byLanguage[language] || new Set()).add(script);
}
// CLDR is not the only evidence: manual overrides add written forms CLDR omits, and their provenance is kept.
const manualScripts = {};
for (const [language, spec] of Object.entries(MANUAL_SCRIPTS)) {
  manualScripts[language] = spec;
  for (const sc of spec.add) (byLanguage[language] = byLanguage[language] || new Set()).add(sc);
}
const defaultScriptOf = language => {
  // A documented override may state which of several scripts is the everyday one (cnr: Latin, though both are written).
  const override = manualScripts[language];
  if (override && override.default) return override.default;
  const v = likely[language];
  return v ? String(v).split('-')[1] : null;
};

// --- measured evidence: what the detector actually saw for this tag ---------------------------------------
const measuredByTag = {};
for (const c of ledger.cells || []) {
  measuredByTag[c.tag] = measuredByTag[c.tag] || [];
  measuredByTag[c.tag].push({ family: c.family, dominantScript: c.dominantScript, consistency: c.consistency, band: c.band });
}

const profiles = {};
const gaps = [];
for (const tag of inventory) {
  const language = tag.split('-')[0];
  const subtagScript = (tag.split('-')[1] && tag.split('-')[1].length === 4) ? tag.split('-')[1] : null;
  const cldrScripts = byLanguage[language] ? [...byLanguage[language]].sort() : [];
  const defaultScript = defaultScriptOf(language);
  const uiScripts = cldrScripts.filter(s => !NOT_UI.has(s));
  // What this tag is expected to produce. Three cases, and the third is the one that was invisible before:
  // an explicit script subtag; a bare tag (CLDR default); or a REGION that implies a different script, which no
  // subtag will ever announce. `zh-TW` is Traditional Chinese by region alone, and `zh`/`zh-CN` are Simplified.
  const tagResolved = likely[tag] ? String(likely[tag]).split('-')[1] : null;
  const expected = subtagScript ? [subtagScript]
    : [(tagResolved || defaultScript)].filter(Boolean);
  const regionExpressed = !subtagScript && tagResolved && defaultScript && tagResolved !== defaultScript;
  const measured = measuredByTag[tag] || [];

  profiles[tag] = {
    language,
    kind: subtagScript ? 'explicit-script-tag'
      : (regionExpressed ? 'region-expressed-script'
        : (uiScripts.length > 1 ? 'bare-tag-multi-script-language' : 'bare-tag')),
    expectedScripts: expected.map(s => SCRIPT_NAME[s] || s),
    expectedScriptCodes: expected,
    cldrAllScripts: cldrScripts,
    cldrUiScripts: uiScripts,
    multiScriptLanguage: uiScripts.length > 1,
    // Names the gate cannot verify because the detector folds THIS tag's expected script into its catch-all group.
    // It is a property of the expected set, not of the language: `ccp-Latn` is verifiable even though Chakma is not.
    detectorGap: expected.length > 0 && expected.every(sc => DETECTOR_GAP_SCRIPTS.has(sc)),
    measured,
    // A mismatch between what CLDR expects and what the model produced is the interesting case, and it is recorded
    // per tag rather than inferred later from a summary.
    measuredMatchesCldr: measured.length
      ? measured.every(m => expected.map(s => SCRIPT_NAME[s] || s).includes(m.dominantScript) && m.band !== 'unstable')
      : null,
  };

}

// Gaps are per LANGUAGE, not per tag: iterating tags produced one identical row per tag and made 8 languages look
// like 25. A script counts as representable when it has its own subtag tag, or when it is the language's CLDR
// default and the bare tag exists - the bare tag IS the default script.
const seenGap = new Set();
for (const language of [...new Set(inventory.map(t => t.split('-')[0]))]) {
  const set = byLanguage[language];
  if (!set) continue;
  const uiScripts = [...set].filter(s => !NOT_UI.has(s)).sort();
  if (uiScripts.length < 2) continue;
  if (seenGap.has(language)) continue;
  seenGap.add(language);
  const baseTagPresent = inventorySet.has(language);
  const defaultScript = defaultScriptOf(language);
  const representable = uiScripts.filter(sc => inventorySet.has(`${language}-${sc}`)
    || (baseTagPresent && sc === defaultScript));
  const missing = uiScripts.filter(sc => !representable.includes(sc));
  if (!missing.length) continue;
  gaps.push({
    language,
    baseTagPresent,
    defaultScript,
    cldrUiScripts: uiScripts,
    representableScripts: representable,
    missingScripts: missing,
    note: baseTagPresent
      ? 'the language is in the inventory but these scripts are unrepresentable: no tag exists to measure, route or refuse'
      : 'only script-qualified tags exist; the bare language tag is absent',
  });
}

// Class B: the language's default script has no tag at all, so its native written form cannot be measured, routed
// or refused. The earlier gap loop only looked at multi-script languages, which is exactly how `sat-Latn` with no
// Ol Chiki, and `ccp-Latn` with no Chakma, stayed invisible.
const classB = [];
for (const language of [...new Set(inventory.map(t => t.split('-')[0]))]) {
  const def = defaultScriptOf(language);
  if (!def) continue;                                       // no CLDR entry: reported separately
  const defName = SCRIPT_ALIAS[def] || def;
  const hasDefault = inventorySet.has(language) || inventorySet.has(`${language}-${defName}`);
  if (hasDefault) continue;
  classB.push({
    language,
    defaultScript: defName,
    tagsPresent: inventory.filter(t => t.split('-')[0] === language),
    why: 'the default script of this language has no tag: only a transliteration or an alternate script is representable',
  });
}

// Class D: the inventory carries a script tag that CLDR never names for that language. That is not an error in the
// tag, it is CLDR's blind spot - Bambara N'Ko, Banjarese Jawi, Kashmiri Devanagari, Inuktitut syllabics.
const classD = [];
for (const tag of inventory) {
  const m = tag.match(/^([a-z]{2,3})-([A-Z][a-z]{3})$/);
  if (!m) continue;
  const [, language, script] = m;
  const known = byLanguage[language];
  if (!known) continue;
  if (known.has(script) || known.has(SCRIPT_ALIAS[script])) continue;
  classD.push({ tag, language, script, why: 'inventory carries this script for the language; CLDR does not name it', manual: Boolean(manualScripts[language] && manualScripts[language].add.includes(script)) });
}

const multiScriptLanguages = Object.entries(byLanguage)
  .filter(([, set]) => [...set].filter(s => !NOT_UI.has(s)).length > 1)
  .map(([language, set]) => ({
    language,
    uiScripts: [...set].filter(s => !NOT_UI.has(s)).sort(),
    inInventory: inventorySet.has(language),
    defaultScript: defaultScriptOf(language),
    taggedScripts: [...set].filter(s => inventorySet.has(`${language}-${s}`)),
  }))
  .sort((a, b) => a.language.localeCompare(b.language));

const registry = {
  note: 'Expected-script registry. CLDR likelySubtags is the authority for which scripts a language uses; the tag '
    + 'inventory decides which of those are representable at all. A multi-script language with no tag for its other '
    + 'script cannot be measured, routed or refused, which is why it is listed as a gap rather than left implicit.',
  source: 'eval/dataset/cldr/likelySubtags.json (CLDR)',
  vendoredAt: fs.statSync(CLDR).mtime.toISOString(),
  inventory: 'eval/dataset/all_supported_targets.json',
  totals: {
    tags: inventory.length,
    explicitScriptTags: inventory.filter(t => /\-[A-Z][a-z]{3}$/.test(t)).length,
    multiScriptLanguagesInCldr: multiScriptLanguages.length,
    multiScriptLanguagesInInventory: multiScriptLanguages.filter(l => l.inInventory).length,
    gapLanguages: gaps.length,
  },
  multiScriptLanguages,
  gaps,
  classB,
  classD,
  manualOverrides: manualScripts,
  // The filters are part of the artefact: a check cannot verify that a living script was not excluded without seeing
  // the exclusion list, and Rohg was in it once, which made every `rhg` gap invisible.
  notUiScripts: [...NOT_UI].sort(),
  scriptAliases: SCRIPT_ALIAS,
  classCounts: {
    A_multiScriptOtherScriptUntagged: gaps.length,
    B_defaultScriptUntagged: classB.length,
    C_multiScriptLanguageAbsent: multiScriptLanguages.filter(l => !l.inInventory && !l.taggedScripts.length).length,
    D_inventoryScriptCldrDoesNotName: classD.length,
  },
  profiles,
};

console.log(`tags ${inventory.length} · explicit script tags ${registry.totals.explicitScriptTags}`);
console.log(`CLDR multi-script languages ${registry.totals.multiScriptLanguagesInCldr} · in inventory ${registry.totals.multiScriptLanguagesInInventory}`);
console.log(`class B (default script untagged): ${classB.length} -> ${classB.map(b => b.language + ':' + b.defaultScript).join(' ')}`);
console.log(`class C (multi-script language absent from inventory): ${registry.classCounts.C_multiScriptLanguageAbsent}`);
console.log(`class D (inventory script CLDR never names): ${classD.length} -> ${classD.map(d => d.tag).join(' ')}`);
console.log(`languages with unrepresentable scripts: ${gaps.length}`);
for (const g of gaps) {
  console.log(`  ${g.language.padEnd(6)} cldr ${g.cldrUiScripts.join('/').padEnd(24)} has ${(g.representableScripts.join(',') || 'NONE').padEnd(14)} missing ${g.missingScripts.join(',')}`);
}

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'steering', 'script_profiles.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(registry, null, 2) + '\n');
  console.log(`wrote ${path.relative(ROOT, out)}`);
} else {
  console.log('dry: add --write to emit eval/steering/script_profiles.json');
}
