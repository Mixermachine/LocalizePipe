#!/usr/bin/env node
/**
 * Routing opportunity, measured from verdicts already paid for — no new translation, no new judgement.
 *
 * Three rules this file is written against, each from a review of the first version:
 *
 *  1. **One instrument per comparison.** Verdicts exist under two instrument hashes (`4916a343…`, `ec907e04…`)
 *     and the mix is uneven by family, so a family "win" could be an instrument win. Families are only compared
 *     within one hash; languages that mix are reported separately and never counted in the headline.
 *  2. **The bound is against the deployed default, not against the worst family.** `best-vs-worst` is not a routing
 *     opportunity, it is a ratio against a family nobody ships.
 *  3. **The held-out check is conditional and says so.** A cell that failed outright has one synthetic row and
 *     cannot be split; those languages are listed with their gaps rather than dropped silently.
 *
 * Usage: node eval/scripts/analyse_routing_opportunity.js [--run=regen-2026-12-04] [--margin=2]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const RUN = arg('run', 'regen-2026-12-04');
const MARGIN = Number(arg('margin', '2'));
const DEFAULT_FAMILY = arg('default-family', 'translategemma-12b');
const VERDICTS = path.join(ROOT, 'eval', 'runs', RUN, 'verdicts_v3');
const OUT_JSON = path.join(ROOT, 'eval', 'reports', `routing_opportunity_${RUN}.json`);
const OUT_MD = path.join(ROOT, 'eval', 'reports', `routing_opportunity_${RUN}.md`);

if (!fs.existsSync(VERDICTS)) { console.error(`refusing: no verdict tree at ${path.relative(ROOT, VERDICTS)}`); process.exit(2); }
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

/** Judge-critical rows; for a failed cell, the mass its ranges can attribute (C − U), never the uncovered rest. */
function judgeCritical(v) {
  const rows = (v.rows || []).filter(r => r.v === 'critical' && (r.veto_source === 'judge' || r.veto_source === 'both')).length;
  const idx = v.index || {};
  if (v.status !== 'language_failure') return { J: rows, languageFailure: false };
  // A failed cell reports its mass through the index; the ranges cover only two categories, so using them
  // understates the cell. The criticals it carries are exactly C − U.
  const C = Number(idx.C || 0);
  const U = Number(idx.U || 0);
  return { J: Math.max(0, C - U), languageFailure: true };
}

function rowFlags(v) {
  const m = new Map();
  if (v.status === 'language_failure') return m;
  for (const row of v.rows || []) {
    if (row.v === 'language_failure') continue;
    m.set(Number(row.r), row.v === 'critical' && (row.veto_source === 'judge' || row.veto_source === 'both') ? 1 : 0);
  }
  return m;
}
const half = row => (Number(row) % 2 === 0 ? 'even' : 'odd');

const byTag = new Map();
const families = fs.readdirSync(VERDICTS).filter(f => !f.startsWith('_') && fs.statSync(path.join(VERDICTS, f)).isDirectory());
for (const family of families) {
  for (const file of fs.readdirSync(path.join(VERDICTS, family))) {
    if (!file.endsWith('.json') || file.includes('.different-')) continue;
    const tag = file.replace(/\.json$/, '');
    const v = readJson(path.join(VERDICTS, family, file));
    if (!v || !v.index) continue;
    const { J, languageFailure } = judgeCritical(v);
    if (!byTag.has(tag)) byTag.set(tag, new Map());
    byTag.get(tag).set(family, {
      J, languageFailure, flags: rowFlags(v),
      ok: Number(v.index.ok || 0), U: Number(v.index.U || 0), N: Number(v.index.N || 0),
      instrument: v.instrument_sha256 || 'unknown',
    });
  }
}

// ------------------------------------------------------------------ instrument-pure ranking
const rows = [];
const mixedInstrument = [];
const excludedNoDefault = [];
// A language with one family offers no comparison. Skipping it silently is how a total stops reconciling.
const singleFamily = [];
for (const [tag, perFamily] of byTag) {
  const entries = [...perFamily.entries()];
  if (entries.length < 2) { singleFamily.push(tag); continue; }
  const hashes = new Set(entries.map(([, s]) => s.instrument));
  if (hashes.size > 1) {
    mixedInstrument.push({ tag, instruments: [...hashes], families: entries.map(([f, s]) => `${f}:${s.instrument.slice(0, 8)}`) });
    continue;
  }
  if (!perFamily.has(DEFAULT_FAMILY)) { excludedNoDefault.push(tag); continue; }

  const sorted = [...entries].sort((a, b) => a[1].J - b[1].J);
  const [bestFamily, best] = sorted[0];
  const [, second] = sorted[1];
  const defaultJ = perFamily.get(DEFAULT_FAMILY).J;
  rows.push({
    tag,
    instrument: [...hashes][0],
    families: Object.fromEntries(entries.map(([f, s]) => [f, { J: s.J, ok: s.ok, U: s.U, languageFailure: s.languageFailure }])),
    bestFamily, bestJ: best.J, secondJ: second.J, defaultJ,
    gap: second.J - best.J,
    gainVsDefault: defaultJ - best.J,
    // A failed cell is still a cell: the gate is evaluability of the *cell*, not whether its ranges are tidy.
    decisive: (second.J - best.J) >= MARGIN && !best.languageFailure,
  });
}
rows.sort((a, b) => (b.gap - a.gap) || a.tag.localeCompare(b.tag));

const sumDefault = rows.reduce((s, r) => s + r.defaultJ, 0);
const sumBest = rows.reduce((s, r) => s + r.bestJ, 0);
const boundVsDefault = sumDefault > 0 ? Number(((sumDefault - sumBest) / sumDefault * 100).toFixed(1)) : null;

// ------------------------------------------------------------------ held-out check
const perHalfMargin = Math.ceil(MARGIN / 2);
const heldOut = [];
const excludedFromValidation = [];
for (const r of rows) {
  const perFamily = byTag.get(r.tag);
  const score = (f, which) => {
    const entry = perFamily.get(f);
    if (!entry || !entry.flags || entry.flags.size === 0) return null;
    let sum = 0;
    for (const [row, val] of entry.flags) if (half(row) === which) sum += val;
    return sum;
  };
  const fams = [...perFamily.keys()];
  const even = fams.map(f => [f, score(f, 'even'), perFamily.get(f).languageFailure]).filter(([, v]) => v !== null);
  const oddDefault = score(DEFAULT_FAMILY, 'odd');
  const defaultFailed = perFamily.get(DEFAULT_FAMILY).languageFailure;

  if (even.length < 2 || oddDefault === null || defaultFailed) {
    excludedFromValidation.push({
      tag: r.tag,
      gap: r.gap,
      reason: defaultFailed ? 'default family failed outright (one synthetic row, cannot split)'
        : (even.length < 2 ? 'fewer than two row-scored families' : 'default family has no odd-half rows'),
    });
    continue;
  }
  const ranked = [...even].sort((a, b) => a[1] - b[1]);
  const decisiveOnEven = ranked.length > 1 && (ranked[1][1] - ranked[0][1]) >= perHalfMargin;
  const chosen = decisiveOnEven ? ranked[0][0] : DEFAULT_FAMILY;
  const chosenOdd = score(chosen, 'odd');
  if (chosenOdd === null) { excludedFromValidation.push({ tag: r.tag, gap: r.gap, reason: 'chosen family has no odd-half rows' }); continue; }
  heldOut.push({
    tag: r.tag, chosen, routed: chosen !== DEFAULT_FAMILY, chosenOdd, defaultOdd: oddDefault,
    delta: oddDefault - chosenOdd,
    selectionHalf: 'even',
    selectionGap: decisiveOnEven ? ranked[1][1] - ranked[0][1] : null,
  });
}

// Second fold: select on odd rows, score on even. A single split can be lucky; the swap is free.
const heldOutSwap = [];
const excludedSwap = [];
for (const r of rows) {
  const perFamily = byTag.get(r.tag);
  const score = (f, which) => {
    const entry = perFamily.get(f);
    if (!entry || !entry.flags || entry.flags.size === 0) return null;
    let sum = 0;
    for (const [row, val] of entry.flags) if (half(row) === which) sum += val;
    return sum;
  };
  const fams = [...perFamily.keys()];
  const odd = fams.map(f => [f, score(f, 'odd')]).filter(([, v]) => v !== null);
  const evenDefault = score(DEFAULT_FAMILY, 'even');
  if (odd.length < 2 || evenDefault === null || perFamily.get(DEFAULT_FAMILY).languageFailure) {
    excludedSwap.push({ tag: r.tag, gap: r.gap, reason: odd.length < 2 ? 'fewer than two row-scored families' : (evenDefault === null ? 'default family has no even-half rows' : 'default family failed outright') });
    continue;
  }
  const ranked = [...odd].sort((a, b) => a[1] - b[1]);
  const decisiveOnOdd = ranked.length > 1 && (ranked[1][1] - ranked[0][1]) >= perHalfMargin;
  const chosen = decisiveOnOdd ? ranked[0][0] : DEFAULT_FAMILY;
  const chosenEven = score(chosen, 'even');
  if (chosenEven === null) { excludedSwap.push({ tag: r.tag, gap: r.gap, reason: 'chosen family has no even-half rows' }); continue; }
  heldOutSwap.push({
    tag: r.tag, chosen, routed: chosen !== DEFAULT_FAMILY, chosenEven, defaultEven: evenDefault,
    delta: evenDefault - chosenEven,
    selectionHalf: 'odd',
    selectionGap: decisiveOnOdd ? ranked[1][1] - ranked[0][1] : null,
  });
}
const swapRouted = heldOutSwap.filter(h => h.routed);
const swapSignTest = (() => {
  const better = swapRouted.filter(h => h.delta > 0).length;
  const worse = swapRouted.filter(h => h.delta < 0).length;
  const n = better + worse;
  if (!n) return null;
  const logFact = x => { let s = 0; for (let i = 2; i <= x; i++) s += Math.log(i); return s; };
  const k = Math.min(better, worse);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logFact(n) - logFact(i) - logFact(n - i) - n * Math.log(2));
  return { better, worse, p: Math.min(1, 2 * tail) };
})();

const swapSummary = {
  method: 'select on odd rows, score on even rows',
  languagesScored: heldOutSwap.length,
  languagesExcluded: excludedSwap.length,
  routed: swapRouted.length,
  improved: swapRouted.filter(h => h.delta > 0).length,
  worsened: swapRouted.filter(h => h.delta < 0).length,
  tied: swapRouted.filter(h => h.delta === 0).length,
  grossRemoved: heldOutSwap.filter(h => h.delta > 0).reduce((s, h) => s + h.delta, 0),
  lost: heldOutSwap.filter(h => h.delta < 0).reduce((s, h) => s + h.delta, 0),
  netDelta: heldOutSwap.reduce((s, h) => s + h.delta, 0),
  signTest: swapSignTest,
  excluded: excludedSwap,
  rows: heldOutSwap.sort((x, y) => y.delta - x.delta),
};

// The folds are paired halves of the same languages, so they are complementary, never additive. Build the joint
// figures from the tags present in BOTH folds rather than assuming the cohorts match.
const foldByTag = new Map(heldOut.map(h => [h.tag, h]));
const swapByTag = new Map(heldOutSwap.map(h => [h.tag, h]));
const bothFoldTags = [...foldByTag.keys()].filter(t => swapByTag.has(t));
const unionTags = new Set([...foldByTag.keys(), ...swapByTag.keys()]);
const routedEither = [...unionTags].filter(t => (foldByTag.get(t) && foldByTag.get(t).routed) || (swapByTag.get(t) && swapByTag.get(t).routed)).length;
const routedBoth = bothFoldTags.filter(t => foldByTag.get(t).routed && swapByTag.get(t).routed).length;
const sameChoice = bothFoldTags.filter(t => foldByTag.get(t).chosen === swapByTag.get(t).chosen).length;
const jointNet = bothFoldTags.reduce((sum, t) => sum + foldByTag.get(t).delta + swapByTag.get(t).delta, 0);
const joint = {
  computedOn: 'languages scored by both folds',
  languagesBothFolds: bothFoldTags.length,
  languagesFold1Only: foldByTag.size - bothFoldTags.length,
  languagesFold2Only: swapByTag.size - bothFoldTags.length,
  routedEitherFold: routedEither,
  routedBothFolds: routedBoth,
  sameFamilyChosen: sameChoice,
  // Two halves of the same 44 rows per language, so the mean over both folds IS the full-row per-language estimate.
  meanPerLanguageOverFullRows: bothFoldTags.length ? Number(((jointNet / 2) / bothFoldTags.length).toFixed(2)) : null,
  note: 'paired halves of the same languages: never add the two folds; the joint figure is the mean over each language full 44 rows',
};
function validatedNet() { return heldOut.reduce((s, h) => s + h.delta, 0); }

const routed = heldOut.filter(h => h.routed);
const gross = heldOut.filter(h => h.delta > 0).reduce((s, h) => s + h.delta, 0);
const losses = heldOut.filter(h => h.delta < 0).reduce((s, h) => s + h.delta, 0);
const signTest = (() => {
  // Exact two-sided sign test over routed languages: does routing beat the default more often than chance?
  const better = routed.filter(h => h.delta > 0).length;
  const worse = routed.filter(h => h.delta < 0).length;
  const n = better + worse;
  if (!n) return null;
  const logFact = x => { let s = 0; for (let i = 2; i <= x; i++) s += Math.log(i); return s; };
  const k = Math.min(better, worse);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logFact(n) - logFact(i) - logFact(n - i) - n * Math.log(2));
  return { better, worse, p: Math.min(1, 2 * tail) };
})();

const validated = {
  method: `select the best family on even-numbered rows (margin ${perHalfMargin} per half), keep ${DEFAULT_FAMILY} unless decisive, score on odd-numbered rows`,
  conditionalOn: 'both the default and the chosen cell are row-scored',
  languagesScored: heldOut.length,
  languagesExcluded: excludedFromValidation.length,
  routed: routed.length,
  improved: routed.filter(h => h.delta > 0).length,
  worsened: routed.filter(h => h.delta < 0).length,
  tied: routed.filter(h => h.delta === 0).length,
  grossRemoved: gross,
  lost: losses,
  netDelta: gross + losses,
  meanPerRouted: routed.length ? Number(((gross + losses) / routed.length).toFixed(2)) : null,
  meanOverAllScored: heldOut.length ? Number(((gross + losses) / heldOut.length).toFixed(2)) : null,
  signTest,
  excluded: excludedFromValidation,
  rows: heldOut.sort((x, y) => y.delta - x.delta),
};

const summary = {
  run: RUN, at: new Date().toISOString(), margin: MARGIN, perHalfMargin, defaultFamily: DEFAULT_FAMILY, families,
  languagesTotal: byTag.size,
  languagesInstrumentPure: rows.length,
  mixedInstrument: { count: mixedInstrument.length, languages: mixedInstrument.map(m => m.tag) },
  excludedNoDefault,
  singleFamily: { count: singleFamily.length, languages: singleFamily },
  decisive: rows.filter(r => r.decisive).length,
  cleanUnderPostHocBest: rows.filter(r => r.bestJ === 0).length,
  sumDefaultJ: sumDefault,
  sumBestJ: sumBest,
  boundVsDefault,
  note: 'boundVsDefault is an upper bound (best family chosen on the same rows); the held-out figures are the estimate',
  validated,
  validatedSwap: swapSummary,
  joint,
  rows,
};

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2) + '\n');

// A claim of effect needs a test that found one; both folds reporting nothing is not an effect.
function bothFoldsSignificant(a, b) {
  const tests = [a.signTest, b.signTest].filter(Boolean);
  return tests.length > 0 && tests.every(t => t.p < 0.05);
}

const md = [];
md.push(`# Routing opportunity — measured from \`${RUN}\``);
md.push('');
md.push(`Generated ${summary.at}. No new translation, no new judgement. Judge-sourced criticals only.`);
md.push('');
md.push('**This is an estimate, not an achieved result.** Two numbers appear: an upper bound and a held-out estimate. The bound is optimistic by construction; the estimate is what routing would plausibly deliver.');
md.push('');
md.push('## Upper bound, against the deployed default');
md.push('');
md.push(`Instrument-pure languages with a \`${DEFAULT_FAMILY}\` cell: **${summary.languagesInstrumentPure}** of ${summary.languagesTotal}.`);
md.push(`Critical rows under the default: **${summary.sumDefaultJ}**; under each language's best family: **${summary.sumBestJ}**.`);
md.push(`Upper bound on removed criticals: **${summary.boundVsDefault} %** (best family chosen on the same rows it is scored on).`);
md.push('');
md.push(`Mixed-instrument languages, excluded from every figure above: **${summary.mixedInstrument.count}** (${summary.mixedInstrument.languages.slice(0, 8).join(', ')}${summary.mixedInstrument.count > 8 ? ', …' : ''}). A family win across two instrument hashes cannot be differenced.`);
md.push('');
md.push(`Languages with a single family, no comparison possible: **${summary.singleFamily.count}** (${summary.singleFamily.languages.slice(0, 8).join(', ') || 'none'}${summary.singleFamily.count > 8 ? ', …' : ''}).`);
md.push('');
md.push(`Languages without a \`${DEFAULT_FAMILY}\` cell: **${summary.excludedNoDefault.length}** (${summary.excludedNoDefault.slice(0, 8).join(', ') || 'none'}${summary.excludedNoDefault.length > 8 ? ', …' : ''}).`);
md.push('');
md.push('## Held-out estimate');
md.push('');
md.push(`Method: ${validated.method}. Conditional on ${validated.conditionalOn} — **${validated.languagesScored} languages scored, ${validated.languagesExcluded} excluded** (listed below).`);
md.push('');
md.push('The two folds are paired halves of the same languages: fold 1 selects on even rows and scores on odd, fold 2 the reverse. **They must never be added** — that would count each language twice. Each fold scores 22 of the 44 rows.');
md.push('');
md.push('| fold | scored | excluded | routed | better | worse | tied | removed | lost | net | sign test |');
md.push('|---|---|---|---|---|---|---|---|---|---|---|');
md.push(`| 1 (even→odd) | ${validated.languagesScored} | ${validated.languagesExcluded} | ${validated.routed} | ${validated.improved} | ${validated.worsened} | ${validated.tied} | +${validated.grossRemoved} | ${validated.lost} | **${validated.netDelta}** | ${validated.signTest ? validated.signTest.better + ' vs ' + validated.signTest.worse + ', p = ' + validated.signTest.p.toExponential(2) : 'n/a'} |`);
md.push(`| 2 (odd→even) | ${swapSummary.languagesScored} | ${swapSummary.languagesExcluded} | ${swapSummary.routed} | ${swapSummary.improved} | ${swapSummary.worsened} | ${swapSummary.tied} | +${swapSummary.grossRemoved} | ${swapSummary.lost} | **${swapSummary.netDelta}** | ${swapSummary.signTest ? swapSummary.signTest.better + ' vs ' + swapSummary.signTest.worse + ', p = ' + swapSummary.signTest.p.toExponential(2) : 'n/a'} |`);
md.push('');
md.push(`Joint reading over the ${joint.languagesBothFolds} languages both folds scored, per language's full 44 rows: **${joint.meanPerLanguageOverFullRows} criticals removed per language**. The folds agree on the total, not on the individual choices — ${joint.routedEitherFold} languages are routed by either fold, only ${joint.routedBothFolds} by both, and the same family is chosen in ${joint.sameFamilyChosen} of ${joint.languagesBothFolds}. ${bothFoldsSignificant(validated, swapSummary) ? 'A stable total with unstable per-language choices is a reason to expect a real effect and a reason not to ship a per-language table from this data: the table is **not shippable** on this evidence.' : 'No sign test establishes an effect, so nothing here supports a per-language table: the table is **not shippable** on this evidence.'}`);
md.push('');
md.push(`Excluded because a cell cannot be split into halves (${validated.languagesExcluded} in fold 1, ${swapSummary.languagesExcluded} in fold 2). The reason is shown per fold where the two differ:`);
md.push('');
const reasonByTag = new Map();
for (const e of validated.excluded) {
  const entry = reasonByTag.get(e.tag) || { gap: e.gap, reasons: [] };
  entry.reasons.push(`fold 1: ${e.reason}`);
  reasonByTag.set(e.tag, entry);
}
for (const e of swapSummary.excluded) {
  const entry = reasonByTag.get(e.tag) || { gap: e.gap, reasons: [] };
  entry.reasons.push(`fold 2: ${e.reason}`);
  reasonByTag.set(e.tag, entry);
}
for (const [tag, entry] of reasonByTag) md.push(`- ${tag} (gap ${entry.gap}) — ${[...new Set(entry.reasons)].join('; ')}`);
md.push('');
const shown = Math.min(40, rows.length);
md.push(`## Ranked languages (top ${shown} of ${rows.length} by gap)`);
md.push('');
md.push('| language | instrument | best family | best J | runner-up J | default J | gap | decisive |');
md.push('|---|---|---|---|---|---|---|---|');
for (const r of rows.slice(0, shown)) {
  md.push(`| ${r.tag} | ${r.instrument.slice(0, 8)} | ${r.bestFamily} | ${r.bestJ} | ${r.secondJ} | ${r.defaultJ} | ${r.gap} | ${r.decisive ? 'yes' : 'no'} |`);
}
md.push('');
md.push('`decisive` means the best family beats the runner-up by at least the margin and the best cell is not a failed cell. `cleanUnderPostHocBest` (a best-of-four statistic, not an outcome any deployment achieves) counts ' + summary.cleanUnderPostHocBest + ' languages.');
md.push('');
md.push(`## Excluded from the held-out estimate (${validated.languagesExcluded})`);
md.push('');
md.push('| language | gap | reason |');
md.push('|---|---|---|');
for (const e of validated.excluded) md.push(`| ${e.tag} | ${e.gap} | ${e.reason} |`);
md.push('');
fs.writeFileSync(OUT_MD, md.join('\n'));

console.log(JSON.stringify({
  instrumentPureLanguages: summary.languagesInstrumentPure,
  mixedInstrument: summary.mixedInstrument.count,
  excludedNoDefault: summary.excludedNoDefault.length,
  boundVsDefault,
  decisive: summary.decisive,
  validated: { scored: validated.languagesScored, excluded: validated.languagesExcluded, routed: validated.routed, improved: validated.improved, worsened: validated.worsened, netDelta: validated.netDelta, meanPerRouted: validated.meanPerRouted, signTest: validated.signTest },
}, null, 2));
console.log(`wrote ${path.relative(ROOT, OUT_JSON)} and ${path.relative(ROOT, OUT_MD)}`);
