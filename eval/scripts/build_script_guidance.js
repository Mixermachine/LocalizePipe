#!/usr/bin/env node
'use strict';
/**
 * Guidance for a user who does not know which script a language is written in.
 *
 * Two different questions, and they must not be answered by one number:
 *   - "which script do people actually use?"  -> CLDR likelySubtags default, with the manual overrides for the scripts
 *                                                CLDR omits (Ajami, N'Ko, Shahmukhi). This is a fact about the world.
 *   - "which tag does the app render best?"   -> the lowest measured baseline harm among tags whose script the family
 *                                                can actually produce. This is a fact about our measurements.
 * When they disagree the guide says so instead of hiding it: a user choosing everyday script must not be silently
 * routed to a tag that only measured better because the other one cannot be produced at all.
 *
 * Evidence rules: every harm figure comes from a stored selection/decision file; a tag with no usable baseline is
 * reported as undeliverable, never as a low harm.
 *
 *   node eval/scripts/build_script_guidance.js [--write]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const WRITE = process.argv.includes('--write');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const profiles = read('eval/steering/script_profiles.json');
const inventory = read('eval/dataset/all_supported_targets.json');
const names = (() => { try { return read('eval/dataset/language_names.json'); } catch { return {}; } })();
const master = read('eval/steering/arms_multiscript_attempts.json');

const SCRIPT_NAMES = {
  Latn: 'Latin', Cyrl: 'Cyrillic', Arab: 'Arabic', Deva: 'Devanagari', Hebr: 'Hebrew', Grek: 'Greek',
  Nkoo: "N'Ko", Tfng: 'Tifinagh', Yezi: 'Yezidi', Mong: 'Mongolian', Cakm: 'Chakma', Rohg: 'Hanifi Rohingya',
  Olck: 'Ol Chiki', Adlm: 'Adlam', Mymr: 'Myanmar', Sinh: 'Sinhala', Thai: 'Thai', Limb: 'Limbu', Beng: 'Bengali',
  Khoj: 'Khojki', Sind: 'Khudawadi', Wara: 'Warang Citi', Mtei: 'Meitei Mayek', Hant: 'Traditional Han', Hans: 'Simplified Han',
  Tibt: 'Tibetan', Armn: 'Armenian', Geor: 'Georgian', Ethi: 'Ethiopic', Syrc: 'Syriac', Thaa: 'Thaana',
};

// ---- measured evidence: baseline harm per (tag, family) from every selection report, and deliverability.
const harm = new Map();       // `${tag}|${family}` -> number
const undeliverable = new Map(); // `${tag}|${family}` -> reason
const REPORTS = path.join(ROOT, 'eval', 'reports');
for (const f of fs.readdirSync(REPORTS).filter(x => /^multiscript_selection_.*\.json$/.test(x))) {
  const j = JSON.parse(fs.readFileSync(path.join(REPORTS, f), 'utf8'));
  for (const s of j.selected || []) {
    const k = `${s.tag}|${s.family}`;
    if (typeof s.harmBase === 'number') harm.set(k, s.harmBase);
    else if (s.why || (s.failures || []).length) undeliverable.set(k, (s.why || (s.failures || []).join(',')) || 'no usable baseline');
  }
}

const inventoryTags = new Set(inventory.map(x => x.tag));
const languages = new Map();
for (const p of profiles.multiScriptLanguages) {
  if (!p.inInventory) continue;
  if (!master.arms.T1a) continue;
  languages.set(p.language, p);
}

const guidance = [];
for (const [language, profile] of [...languages.entries()].sort()) {
  const override = (profiles.manualOverrides || {})[language];
  const scripts = new Set([...(profile.uiScripts || []), ...((override && override.add) || [])]);
  // Which script do people actually use? CLDR's default, unless a manual override documents a different living form.
  // A language CLDR does not name (class D, e.g. cnr) has no defaultScript: fall back to the dominant script actually
  // measured, then to the manual override, and say which basis was used.
  let mostUsed = profile.defaultScript || null;
  let mostUsedBasis = 'CLDR likelySubtags default';
  if (!mostUsed) {
    const dom = (profile.measured || []).map(m => m.dominantScript).filter(Boolean);
    if (dom.length) { mostUsed = dom.sort((a, b) => dom.filter(x => x === b).length - dom.filter(x => x === a).length)[0]; mostUsedBasis = 'dominant script in measured output (CLDR names none)'; }
    else if (override && (override.add || []).length) { mostUsed = override.add[0]; mostUsedBasis = 'manual override (CLDR names none)'; }
  }
  const tags = Object.keys(master.arms.T1a).filter(t => t === language || t.startsWith(`${language}-`));

  // A script tag whose script is the bare tag's own script is the same request twice (ku and ku-Latn both mean Latin
  // Kurdish). Keeping both would make the guide recommend a longer spelling of what the user already has, so the
  // redundant script tag is dropped and the bare tag carries that script.
  const bareScript = mostUsed || (tags.includes(language) ? null : null);
  const options = tags.map(tag => {
    const script = tag === language ? bareScript : tag.slice(language.length + 1);
    const perFamily = {};
    for (const family of ['index-translate-9b', 'translategemma-12b']) {
      const k = `${tag}|${family}`;
      perFamily[family] = harm.has(k)
        ? { harm: harm.get(k), deliverable: true }
        : { harm: null, deliverable: false, why: undeliverable.get(k) || 'not measured' };
    }
    const best = Object.entries(perFamily)
      .filter(([, v]) => v.deliverable)
      .sort((a, b) => a[1].harm - b[1].harm)[0] || null;
    return {
      tag,
      script,
      scriptName: SCRIPT_NAMES[script] || script,
      isMostUsedScript: script === mostUsed,
      families: perFamily,
      best: best ? { family: best[0], harm: best[1].harm } : null,
    };
  });

  // Both questions answered separately.
  const deduped = [];
  for (const o of options) {
    const clash = deduped.find(x => x.script === o.script);
    if (clash) {
      // Keep the shorter tag (the bare one) for this script.
      if (o.tag.length < clash.tag.length && clash.tag === language) { deduped[deduped.indexOf(clash)] = o; }
      continue;
    }
    deduped.push(o);
  }
  const mostUsedOption = deduped.find(o => o.isMostUsedScript) || null;
  const deliverableOptions = deduped.filter(o => o.best);
  const bestMeasured = [...deliverableOptions].sort((a, b) => a.best.harm - b.best.harm)[0] || null;

  const notes = [];
  if (!mostUsedOption) notes.push(`no tag exists for the most used script (${SCRIPT_NAMES[mostUsed] || mostUsed})`);
  if (mostUsedOption && !mostUsedOption.best) notes.push(`the ${SCRIPT_NAMES[mostUsed] || mostUsed} tag (${mostUsedOption.tag}) has no usable baseline: no family produces it`);
  if (mostUsedOption && bestMeasured && mostUsedOption.tag !== bestMeasured.tag) {
    notes.push(`${SCRIPT_NAMES[mostUsed] || mostUsed} is the everyday script, but ${bestMeasured.tag} measured better (${bestMeasured.best.harm} vs ${mostUsedOption.best ? mostUsedOption.best.harm : 'unmeasurable'})`);
  }
  if (override && override.why) notes.push(`manual script override: ${override.why}`);

  guidance.push({
    language,
    displayName: (names[language] && (names[language].name || names[language])) || language,
    mostUsedScript: {
      code: mostUsed,
      name: SCRIPT_NAMES[mostUsed] || mostUsed,
      basis: mostUsedBasis,
      tag: mostUsedOption ? mostUsedOption.tag : null,
    },
    otherScripts: deduped.filter(o => !o.isMostUsedScript).map(o => ({ code: o.script, name: o.scriptName, tag: o.tag, best: o.best })),
    recommendedTag: bestMeasured ? bestMeasured.tag : null,
    recommendedFamily: bestMeasured ? bestMeasured.best.family : null,
    recommendedHarm: bestMeasured ? bestMeasured.best.harm : null,
    recommendedIsMostUsedScript: Boolean(bestMeasured && bestMeasured.isMostUsedScript),
    options: deduped,
    notes,
  });
}

const withRec = guidance.filter(g => g.recommendedTag).length;
const disagree = guidance.filter(g => g.recommendedTag && !g.recommendedIsMostUsedScript).length;
console.log(`${guidance.length} multi-script languages with tags in the inventory`);
console.log(`  ${withRec} have a measured recommendation; ${disagree} recommend a tag other than the everyday script`);
console.log(`  ${guidance.length - withRec} have no deliverable tag at all`);
for (const g of guidance) {
  const mark = g.recommendedTag === g.mostUsedScript.tag ? '=' : '!';
  console.log(`  ${mark} ${g.language.padEnd(4)} ${String(g.mostUsedScript.name).padEnd(12)} everyday=${String(g.mostUsedScript.tag).padEnd(9)} recommended=${String(g.recommendedTag).padEnd(9)} ${g.recommendedHarm === null ? '' : 'harm ' + g.recommendedHarm}`);
}

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'dataset', 'script_guidance.json');
  fs.writeFileSync(out, JSON.stringify({
    generatedAt: new Date().toISOString(),
    note: 'Two separate answers per language: which script people use (CLDR default plus documented overrides), and which tag this app renders best (lowest measured baseline harm among tags the family can produce). When they differ, both are stated. No tag here is certified: no steering text passed confirmation, so every recommendation is a baseline comparison.',
    scriptNames: SCRIPT_NAMES,
    languages: guidance,
  }, null, 2) + '\n');
  console.log(`\nwrote ${path.relative(ROOT, out)}`);
}
