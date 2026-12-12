#!/usr/bin/env node
'use strict';
/**
 * Plan A, wave A0: classify the 72 inadmissible configurations. ZERO JUDGE CALLS.
 *
 * The re-score refuses a cell when fewer than 40 rows can be paired. That refusal is not a verdict, so before spending
 * anything this script splits the 72 by whether a tuned baseline could help at all:
 *
 *   T1a  genuine candidate, script a model can plausibly write       -> the comparison Plan A exists for
 *   T1b  genuine candidate, script in the documented unproducible set -> close as script-undeliverable
 *   T2   candidate measured but >=50% wrong_language                 -> does the shipped directive fix the language?
 *   T3   candidate unmeasurable (<40 rows)                           -> both sides need generating
 *
 * Output: eval/reports/planA_scope.json
 *
 *   node eval/scripts/classify_planA.js [--write]
 */
const fs = require('fs');
const path = require('path');
const { loadLadder, rowRanks } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const REPORTS = path.join(ROOT, 'eval', 'reports');
const WRITE = process.argv.includes('--write');
const ladder = loadLadder();

// Scripts no family in this programme has ever produced. Recorded in the wave decisions (ms1-ms15); adding a tag here
// is a claim that the model cannot write the script, so it must be a deliberate edit, not an inference.
// Script deliverability is MEASURED from the reference arm's translations, not declared. The first version of this file
// carried a hardcoded "unproducible" set; stored text refuted half of it - `sd-Khoj` delivers Khojki 44/44 and
// `ber-Tfng` delivers Tifinagh 39/44 - so those cells were filed as undeliverable when the model writes them fine.
// The registry below only maps a script name or code to the Unicode range used to count it.
// RANGES ARE BUILT FROM CODE POINTS, not from \uXXXX literals. JavaScript takes exactly four hex digits, so a literal
// range for Khojki (U+11200) parses as U+1120 followed by the character "0", and every astral script - Khojki U+11200,
// Sindhi U+112B0, Adlam U+1E900, Yezidi U+10E80 - was measured with a broken range and reported as delivered when it
// was not. String.fromCodePoint has no such limit and the 'u' flag keeps astral characters whole.
const SCRIPT_BLOCKS = {
  Khojki: [0x11200, 0x1124F], Sindhi: [0x112B0, 0x112FF], Tifinagh: [0x2D30, 0x2D7F],
  Adlam: [0x1E900, 0x1E95F], Nko: [0x07C0, 0x07FF], Mongolian: [0x1800, 0x18AF],
  Yezidi: [0x10E80, 0x10EBF], Limbu: [0x1900, 0x194F], Arabic: [0x0600, 0x06FF],
  Cyrillic: [0x0400, 0x04FF], Devanagari: [0x0900, 0x097F], Latin: [0x0041, 0x024F],
  Bengali: [0x0980, 0x09FF], Thai: [0x0E00, 0x0E7F], Ethiopic: [0x1200, 0x137F],
  Han: [0x4E00, 0x9FFF], Cans: [0x1400, 0x167F],
};
// Aliases so a profile's script code (`Tfng`, `Khoj`) resolves to the same block as its name.
const SCRIPT_ALIASES = { Tfng: 'Tifinagh', Khoj: 'Khojki', Sind: 'Sindhi', Adlm: 'Adlam', Nkoo: 'Nko', Mong: 'Mongolian' };
const SCRIPT_RANGES = Object.fromEntries(
  Object.entries(SCRIPT_BLOCKS).map(([name, [a, b]]) =>
    [name, new RegExp('[' + String.fromCodePoint(a) + '-' + String.fromCodePoint(b) + ']', 'gu')]));

/**
 * Share of rows where the named script is the DOMINANT one, not merely present. A presence test said `sd-Sind`
 * delivered Sindhi on 100% of rows while its output was Arabic with a stray character in range; dominance is what the
 * script-compliance gate uses, so it is what this classifier must use too. Unknown script => null (unverifiable).
 */
function scriptShare(tx, scriptName) {
  const canonical = SCRIPT_ALIASES[scriptName] || scriptName;
  const target = SCRIPT_RANGES[canonical];
  if (!target || !tx) return null;
  const rows = Array.isArray(tx) ? tx : Object.values(tx.rows || tx);
  if (!rows.length) return null;
  let hit = 0;
  for (const r of rows) {
    const text = String(r.normalized_translation || r.raw_translation || '');
    const count = (re) => (text.match(new RegExp(re.source, 'gu')) || []).length;
    const mine = count(target);
    if (!mine) continue;
    let beaten = false;
    for (const [name, re] of Object.entries(SCRIPT_RANGES)) {
      if (name === canonical) continue;
      if (count(re) > mine) { beaten = true; break; }
    }
    if (!beaten) hit++;
  }
  return { hit, rows: rows.length, share: hit / rows.length };
}

// 'Other' is the profile file's placeholder for a script it could not name: an instrument gap, not a claim that no
// family can write it. Kept apart so the record says which one applies.
const PLACEHOLDER_SCRIPTS = new Set(['Other']);

const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const profiles = readJson(path.join(ROOT, 'eval', 'steering', 'script_profiles.json')).profiles;
const defects = readJson(path.join(ROOT, 'eval', 'dataset', 'family_defects.json')) || { defects: [] };
const rescore = readJson(path.join(REPORTS, 'multiscript_rescore_sev2.json'));

const scriptOf = (tag) => {
  const p = profiles[tag] || profiles[String(tag).split('-')[0]];
  return p && p.expectedScripts ? p.expectedScripts : [];
};
const blockedBy = (tag, family) => {
  const d = (defects.defects || []).find(x => x.tag === tag);
  return d && (d.blockedFamilies || []).includes(family) ? d : null;
};

const inadmissible = (rescore.results || []).filter(r => r.verdict === 'inadmissible-baseline');
const cells = [];

for (const cfg of inadmissible) {
  // Baseline verdict shape.
  const basePath = path.join(ROOT, 'eval', 'runs', `steering-${cfg.round}-A0`, 'verdicts_v3', cfg.family, `${cfg.tag}.json`);
  let baseStatus = 'missing', baseRows = 0;
  const baseVerdict = readJson(basePath);
  if (baseVerdict) {
    baseStatus = baseVerdict.status || 'unknown';
    baseRows = (baseVerdict.rows || []).length;
  }

  // Candidate side: the best attempt by row count, since decide ranks by harm and we only need measurability here.
  let bestCand = null;
  for (const arm of ['T1a', 'T1b', 'T1c']) {
    const p = path.join(ROOT, 'eval', 'runs', `steering-${cfg.round}-${arm}`, 'verdicts_v3', cfg.family, `${cfg.tag}.json`);
    const v = readJson(p);
    if (!v) continue;
    const rows = v.rows || [];
    const ranks = rowRanks(v, null, ladder);
    const wrong = rows.filter(r => (r.codes || []).some(c => c.code === 'wrong_language')).length;
    if (!bestCand || rows.length > bestCand.rows) {
      bestCand = { arm, rows: rows.length, wrong, pairedRows: ranks.size };
    }
  }

  const scripts = scriptOf(cfg.tag);
  const prof = profiles[cfg.tag] || profiles[String(cfg.tag).split('-')[0]] || {};
  // A detector gap means the judge cannot see the script at all, so no comparison on this cell can speak about script
  // fidelity. It is reported separately from unproducibility: the script may be writable and still invisible.
  const detectorGap = prof.detectorGap === true;
  const placeholderScript = scripts.length > 0 && scripts.every(s => PLACEHOLDER_SCRIPTS.has(s));
  const defect = blockedBy(cfg.tag, cfg.family);

  // TIER NAMES must not collide with ARM names. T1a/T1b are steering arms; using them as tier labels made
  // `candidate.arm` ambiguous in the scope file - a reader could not tell an arm from a tier. Tiers are now words.
  //
  // Order: unproducible -> unmeasurable -> language-defect -> comparable, and the last step has an ADMISSION RULE:
  // a cell is only comparable if its REFERENCE ARM gets the language right (wrong_language <= 10% of rows). Otherwise
  // the shipped arm is itself language-failing, and a minimal directive that names the language would beat it by
  // construction - the trivial win that makes the comparison meaningless.
  const ref = bestCand;
  const txPath = ref ? path.join(ROOT, 'eval', 'runs', `steering-${cfg.round}-${ref.arm}`, 'translations', cfg.family, `${cfg.tag}.json`) : null;
  const tx = txPath && fs.existsSync(txPath) ? readJson(txPath) : null;
  const shares = scripts.map(sc => ({ script: sc, ...(scriptShare(tx, sc) || { share: null }) }));
  const known = shares.filter(x => x.share !== null);
  // Undeliverable only when the script is KNOWN to the range table and the reference arm delivers it on <50% of rows.
  const deliveredShare = known.length ? Math.max(...known.map(x => x.share)) : null;
  const unproducible = deliveredShare !== null && deliveredShare < 0.5;
  const refWrongShare = ref && ref.rows ? ref.wrong / ref.rows : 1;
  const admitted = Boolean(ref) && ref.rows >= 40 && refWrongShare <= 0.10;

  let tier, why;
  if (unproducible) {
    tier = 'script-unproducible';
    why = `script ${scripts.join('+')} is delivered on only ${(deliveredShare * 100).toFixed(0)}% of the reference arm's rows (measured), so it closes as script-undeliverable`;
  } else if (!ref || ref.rows < 40) {
    tier = 'unmeasurable';
    why = ref ? `reference arm has ${ref.rows} rows` : 'no candidate verdict at all';
  } else if (!admitted) {
    tier = 'language-defect';
    why = `reference arm delivers wrong_language on ${ref.wrong}/${ref.rows} rows (${(refWrongShare * 100).toFixed(0)}%): a minimal directive wins here by naming the language, so this tests whether the SHIPPED directive fixes the language, not whether the minimal one suffices`;
  } else {
    tier = 'comparable';
    why = `reference arm is language-correct (${ref.wrong}/${ref.rows} wrong_language), script ${scripts.join('+')} deliverable: minimal directive vs shipped directive is a fair comparison`;
  }
  if (defect) why += ` | family blocked for this tag (${defect.allowedFamilies.join(',')} allowed)`;

  cells.push({
    tag: cfg.tag, family: cfg.family, round: cfg.round, tier,
    scripts, deliveredShare, unproducible,
    baseline: { status: baseStatus, rows: baseRows },
    // The reference arm is named explicitly: 'the shipped directive' is not one number, and uz-Cyrl's three arms span
    // 1158 / 828 / 2054 harm. A comparison without a named reference cannot be reproduced.
    referenceArm: ref ? ref.arm : null,
    candidate: bestCand,
    admitted,
    familyBlocked: Boolean(defect),
    detectorGap: detectorGap || placeholderScript,
    baselineRows: baseRows,
    why,
  });
}

const byTier = cells.reduce((m, c) => (m[c.tier] = (m[c.tier] || 0) + 1, m), {});
// T1b costs NOTHING: an unproducible script is closed from the registry, not measured. Counting it at 44/cell is how the
// first version of this table over-budgeted by several hundred calls.
const calls = {
  comparable: (byTier.comparable || 0) * 44,
  'language-defect': (byTier['language-defect'] || 0) * 44,
  'script-unproducible': 0,
  unmeasurable: (byTier.unmeasurable || 0) * 88,
};

const out = {
  generatedAt: new Date().toISOString(),
  note: 'Plan A wave A0. Classification only; no judge call was made. A tier is a statement about what a tuned baseline could buy, not about quality.',
  totals: {
    configurations: cells.length, byTier, callsIfRun: calls,
    recommendedPathCalls: calls.comparable + calls['language-defect'],
    note: 'script-unproducible closes at 0 calls by registry; unmeasurable needs both sides generated and is not part of the recommended path. language-defect is funded only after comparable has produced a reading.',
  },
  cells: cells.sort((a, b) => a.tier.localeCompare(b.tier) || a.tag.localeCompare(b.tag)),
};

if (WRITE) {
  fs.writeFileSync(path.join(REPORTS, 'planA_scope.json'), JSON.stringify(out, null, 2) + String.fromCharCode(10));
  console.log('wrote eval/reports/planA_scope.json');
}
console.log(`${cells.length} configurations · ${JSON.stringify(byTier)}`);
console.log(`calls if run: ${Object.entries(calls).map(([k, v]) => `${k} ${v}`).join(' · ')} · recommended path ${out.totals.recommendedPathCalls}`);
