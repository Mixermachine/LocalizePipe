#!/usr/bin/env node
'use strict';
/**
 * Invariants for eval/dataset/script_guidance.json.
 *
 * The guide exists because a user does not know which script a language is written in. It is only useful if it can be
 * trusted, so every claim must trace to a stored decision and the two questions must stay separate:
 *   mostUsedScript  - a fact about the world (CLDR default, or a documented override with a reason)
 *   recommendedTag  - a fact about our measurements (lowest baseline harm among tags the family can produce)
 * A recommendation that contradicts the everyday script is allowed, but it must be flagged rather than silent.
 *
 *   node eval/scripts/check_script_guidance.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const g = read('eval/dataset/script_guidance.json');
const inventory = new Set(read('eval/dataset/all_supported_targets.json').map(x => x.tag));
const profiles = read('eval/steering/script_profiles.json');

const checks = [];
const check = (ok, name, detail) => { checks.push({ ok: Boolean(ok), name, detail }); };

// Evidence must exist for every harm figure the guide prints.
const harmIndex = new Map();
for (const f of fs.readdirSync(path.join(ROOT, 'eval', 'reports')).filter(x => /^multiscript_selection_.*\.json$/.test(x))) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'reports', f), 'utf8'));
  for (const s of j.selected || []) if (typeof s.harmBase === 'number') harmIndex.set(`${s.tag}|${s.family}`, s.harmBase);
}

check(Array.isArray(g.languages) && g.languages.length > 0, 'guide has languages');
check(g.languages.length === new Set(g.languages.map(l => l.language)).size, 'one entry per language');

let traced = 0;
for (const l of g.languages) {
  check(Boolean(l.mostUsedScript && l.mostUsedScript.code), `${l.language}: names a most used script`);
  check(Boolean(l.mostUsedScript && l.mostUsedScript.basis), `${l.language}: states the basis for the most used script`);
  check(!l.mostUsedScript || l.mostUsedScript.basis !== 'dominant script in measured output (CLDR names none)',
    `${l.language}: does not infer the everyday script from model output`);
  if (l.mostUsedScript && l.mostUsedScript.tag) {
    check(inventory.has(l.mostUsedScript.tag), `${l.language}: everyday tag ${l.mostUsedScript.tag} exists in the inventory`);
  }
  if (l.recommendedTag) {
    check(inventory.has(l.recommendedTag), `${l.language}: recommended tag ${l.recommendedTag} exists in the inventory`);
    const key = `${l.recommendedTag}|${l.recommendedFamily}`;
    check(harmIndex.has(key), `${l.language}: recommendation traces to a stored measurement (${key})`);
    check(harmIndex.get(key) === l.recommendedHarm, `${l.language}: reported harm equals the stored harm for ${key}`);
    if (harmIndex.has(key)) traced++;
    const opts = l.options || [];
    const best = opts.filter(o => o.best).sort((a, b) => a.best.harm - b.best.harm)[0];
    check(Boolean(best) && best.tag === l.recommendedTag, `${l.language}: recommendation is the lowest measured harm among deliverable tags`);
  }
  check(Array.isArray(l.notes), `${l.language}: carries notes when the two answers differ`);
  if (l.recommendedTag && !l.recommendedIsMostUsedScript) {
    check(l.notes.length > 0, `${l.language}: a recommendation that is not the everyday script is explained`);
  }
  // An option that no family can produce must not carry a harm.
  for (const o of l.options || []) {
    if (!o.best) check(Object.values(o.families || {}).every(v => v.harm === null), `${l.language}/${o.tag}: undeliverable option reports no harm`);
  }
}

// Every tag the programme measured for a language appears in that language's guide.
const master = read('eval/steering/arms_multiscript_attempts.json');
const guideTags = new Set(g.languages.flatMap(l => (l.options || []).map(o => o.tag)));
for (const tag of Object.keys(master.arms.T1a)) {
  const language = String(tag).split('-')[0];
  if (!g.languages.some(l => l.language === language)) continue;
  check(guideTags.has(tag) || guideTags.has(language), `${tag}: present in its language's guide`);
}

// The profile and the guide must agree on the everyday script.
for (const l of g.languages) {
  const p = (profiles.multiScriptLanguages || []).find(x => x.language === l.language);
  if (p && p.defaultScript) check(p.defaultScript === l.mostUsedScript.code, `${l.language}: guide and script profile agree on the everyday script`);
}

const failed = checks.filter(c => !c.ok);
for (const c of checks) if (!c.ok) console.log(`FAIL ${c.name}`);
console.log(`${checks.length - failed.length}/${checks.length} checks passed (${traced} recommendations traced to stored measurements)`);
process.exit(failed.length ? 1 : 0);
