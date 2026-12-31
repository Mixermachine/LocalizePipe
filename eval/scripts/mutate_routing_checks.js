#!/usr/bin/env node
/**
 * Mutation harness for eval/scripts/check_routing_opportunity.js.
 *
 * A check suite that has never been attacked is a ritual. A review of the first version showed it passing 14/14 while
 * the bound was measured against the worst family, a mixed-instrument language had been absorbed into the comparison
 * set, every fold delta sign was inverted, and the markdown claimed production savings. This script reintroduces each
 * of those defects into a copy of the artefact and requires the suite to reject it.
 *
 * It writes only under eval/reports/_mut/, never over the real artefact, and it does not touch the verdict tree
 * (the checks are pointed at the real tree via --verdicts).
 *
 * Usage: node eval/scripts/mutate_routing_checks.js [--run=regen-2026-12-04]
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const RUN = arg('run', 'regen-2026-12-04');
const SRC_JSON = path.join(ROOT, 'eval', 'reports', `routing_opportunity_${RUN}.json`);
const SRC_MD = path.join(ROOT, 'eval', 'reports', `routing_opportunity_${RUN}.md`);
const WORK = path.join(ROOT, 'eval', 'reports', '_mut');
const VERDICTS = path.join('eval', 'runs', RUN, 'verdicts_v3');

const baseJson = JSON.parse(fs.readFileSync(SRC_JSON, 'utf8'));
const baseMd = fs.readFileSync(SRC_MD, 'utf8');
const clone = v => JSON.parse(JSON.stringify(v));
fs.mkdirSync(WORK, { recursive: true });

function runChecks(name, json, md) {
  fs.writeFileSync(path.join(ROOT, 'eval', 'reports', `routing_opportunity_${name}.json`), JSON.stringify(json, null, 2));
  fs.writeFileSync(path.join(ROOT, 'eval', 'reports', `routing_opportunity_${name}.md`), md);
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'eval', 'scripts', 'check_routing_opportunity.js'),
      `--run=${name}`, `--verdicts=${VERDICTS}`], { cwd: ROOT, stdio: 'pipe' });
    return { passed: true, output: '' };
  } catch (e) {
    return { passed: false, output: (e.stdout || '').toString() };
  } finally {
    fs.rmSync(path.join(ROOT, 'eval', 'reports', `routing_opportunity_${name}.json`), { force: true });
    fs.rmSync(path.join(ROOT, 'eval', 'reports', `routing_opportunity_${name}.md`), { force: true });
  }
}

const mutations = [];
const add = (name, build, md, before) => mutations.push({ name, build, md, before });

// M1: re-point the denominator at the worst family, keeping every field name.
add('m1-worst-family', () => {
  const d = clone(baseJson);
  let worst = 0, best = 0;
  for (const r of d.rows) {
    const js = Object.values(r.families).map(c => c.J);
    worst += Math.max(...js);
    best += Math.min(...js);
  }
  d.sumDefaultJ = worst;
  d.sumBestJ = best;
  d.boundVsDefault = Number(((worst - best) / worst * 100).toFixed(1));
  return d;
});

// M2: absorb a mixed-instrument language into the compared set.
add('m2-mixed-absorbed', () => {
  const d = clone(baseJson);
  const mixedTag = d.mixedInstrument.languages[0];
  const victim = d.rows[0];
  const injected = clone(victim);
  injected.tag = mixedTag;
  d.rows.push(injected);
  d.languagesInstrumentPure += 1;
  d.mixedInstrument.languages = d.mixedInstrument.languages.slice(1);
  d.mixedInstrument.count -= 1;
  return d;
});

// M3: invert every fold delta and re-derive every aggregate, so only the underlying halves disagree.
add('m3-delta-sign', () => {
  const d = clone(baseJson);
  for (const fold of [d.validated, d.validatedSwap]) {
    for (const r of fold.rows) r.delta = -r.delta;
    const gross = fold.rows.filter(r => r.delta > 0).reduce((s, r) => s + r.delta, 0);
    fold.grossRemoved = gross;
    fold.lost = fold.rows.filter(r => r.delta < 0).reduce((s, r) => s + r.delta, 0);
    fold.netDelta = fold.grossRemoved + fold.lost;
    const better = fold.rows.filter(r => r.routed && r.delta > 0).length;
    const worse = fold.rows.filter(r => r.routed && r.delta < 0).length;
    if (fold.signTest) { fold.signTest.better = better; fold.signTest.worse = worse; }
  }
  d.joint.meanPerLanguageOverFullRows = Number((((d.validated.netDelta + d.validatedSwap.netDelta) / 2) / d.joint.languagesBothFolds).toFixed(2));
  return d;
});

// M5: a null bound with the sums zeroed — the shape that passes every `Math.abs(NaN - x) > tol` comparison.
add('m5-null-bound', () => {
  const d = clone(baseJson);
  d.sumDefaultJ = 0;
  d.sumBestJ = 0;
  d.boundVsDefault = null;
  return d;
});

// M9: flip the decisive flags and rewrite the best J, keeping the aggregates consistent.
add('m9-decisive-flip', () => {
  const d = clone(baseJson);
  for (const r of d.rows) {
    r.decisive = !r.decisive;
    r.bestJ = r.secondJ;
  }
  d.decisive = d.rows.filter(r => r.decisive).length;
  return d;
});

// M11: add the folds together instead of averaging them.
add('m11-folds-added', () => {
  const d = clone(baseJson);
  d.joint.meanPerLanguageOverFullRows = d.validated.netDelta + d.validatedSwap.netDelta;
  return d;
});

// M12: route without a decisive selection half — the in-sample failure the held-out design exists to avoid.
add('m12-route-without-gap', () => {
  const d = clone(baseJson);
  const row = d.validated.rows.find(r => r.routed);
  row.selectionGap = null;
  return d;
});

// M14: a stored selection decision that the verdicts contradict — self-attested rather than recomputed.
add('m14-fake-selection', () => {
  const d = clone(baseJson);
  const row = d.validated.rows.find(r => r.routed);
  row.selectionHalf = row.selectionHalf === 'even' ? 'odd' : 'even';
  row.selectionGap = 999;
  return d;
});

// M15: a sign-test probability that no recomputation supports.
add('m15-fake-p', () => {
  const d = clone(baseJson);
  d.validated.signTest.p = 0.5;
  return d;
});

// M16: every ranked row deleted from the markdown while the caption and header stay.
add('m16-rows-deleted', d => d,
  () => baseMd.split(String.fromCharCode(10)).filter(l => !/^\| [^\s|]+ \| [0-9a-f]{8} \|/.test(l)).join(String.fromCharCode(10)));

// M17: one language silently vanishes from the cohort accounting.
add('m17-total-inflated', () => {
  const d = clone(baseJson);
  d.languagesTotal += 1;
  return d;
});

// M18: nothing routed, with the writer still claiming an effect.
add('m18-nothing-routed-claim', () => {
  const d = clone(baseJson);
  for (const fold of [d.validated, d.validatedSwap]) {
    for (const r of fold.rows) { r.routed = false; r.chosen = d.defaultFamily; r.selectionGap = null; r.delta = 0; r[fold === d.validated ? 'chosenOdd' : 'chosenEven'] = r[fold === d.validated ? 'defaultOdd' : 'defaultEven']; }
    fold.routed = 0; fold.improved = 0; fold.worsened = 0; fold.tied = 0; fold.grossRemoved = 0; fold.lost = 0; fold.netDelta = 0; fold.signTest = null;
  }
  d.joint.meanPerLanguageOverFullRows = 0;
  d.joint.routedBothFolds = 0; d.joint.routedEitherFold = 0;
  return d;
});

// M19: fold counts that no row supports, mutually consistent so only the rows can catch them.
add('m19-fold-counts-lie', () => {
  const d = clone(baseJson);
  d.validated.routed = 10;
  d.validated.improved = 10;
  d.validated.worsened = 0;
  d.validated.tied = 0;
  return d;
});

// M20: the rendered fold table inflated while the artefact stays honest.
add('m20-rendered-gain', d => d,
  () => baseMd.replace('| 1 (even→odd) | 129 | 8 | 75 | 53 | 6 | 16 |', '| 1 (even→odd) | 129 | 8 | 175 | 153 | 6 | 16 |'));

// M21: the rendered p-value softened to insignificance.
add('m21-rendered-p', d => d,
  () => baseMd.replace(', p = 1.75e-10', ', p = 0.90'));

// M22: an exclusion rationale falsified in the rendered list.
add('m22-rendered-gap', d => d,
  () => baseMd.replace('- iu-Latn (gap 11)', '- iu-Latn (gap 0)'));

// M23: joint counts asserting that every choice agreed.
add('m23-joint-agreement', () => {
  const d = clone(baseJson);
  d.joint.sameFamilyChosen = d.joint.languagesBothFolds;
  d.joint.routedBothFolds = d.joint.routedEitherFold;
  return d;
});

// M24: a language reassigned between exclusion sets.
add('m24-cohort-reassigned', () => {
  const d = clone(baseJson);
  const moved = d.excludedNoDefault[0];
  if (!moved) return d;
  d.excludedNoDefault = d.excludedNoDefault.slice(1);
  d.singleFamily.languages = [...d.singleFamily.languages, moved];
  d.singleFamily.count = d.singleFamily.languages.length;
  return d;
});

// M25: compared languages pruned while the caption denominator keeps the old count.
add('m25-rows-pruned', () => {
  const d = clone(baseJson);
  d.rows = d.rows.filter(r => !(r.defaultJ === 0 && r.bestJ === 0));
  d.cleanUnderPostHocBest = d.rows.filter(r => r.bestJ === 0).length;
  return d;
});

// M26: a fleet-wide claim in statement form, outside the lexicon the earlier guard used.
add('m26-fleet-claim', d => d,
  () => baseMd + String.fromCharCode(10) + 'Routing removes 36.6 % of critical rows in the fleet this quarter.' + String.fromCharCode(10));

// M27: a fabricated critical mass in one cell, with the headline recomputed to match.
add('m27-fabricated-cell', () => {
  const d = clone(baseJson);
  const r = d.rows.find(x => x.tag === 'aa');
  r.families['translategemma-12b'].J = 42;
  r.defaultJ = 42;
  r.secondJ = 38;
  r.gap = 26;
  r.gainVsDefault = 30;
  d.sumDefaultJ = 1667;
  d.boundVsDefault = 37.0;
  return d;
});

// M28: a ranked row rewritten in the markdown to invert best and default.
add('m28-ranked-row-rewritten', d => d,
  () => baseMd.replace('| aa | 4916a343 | translategemma-27b | 12 | 32 | 32 | 20 | yes |',
                       '| aa | 4916a343 | translategemma-12b | 32 | 12 | 32 | -20 | no |'));

// M29: a claim laundered through the word "estimate".
add('m29-estimate-laundering', d => d,
  () => baseMd + String.fromCharCode(10) + 'This estimate proves routing removes 99 % of critical rows in production.' + String.fromCharCode(10));

// M30: an exclusion rendered with the wrong gap for one fold.
add('m30-exclusion-gap-disagree', () => {
  const d = clone(baseJson);
  const e = d.validatedSwap.excluded.find(x => x.tag === 'iu-Latn');
  if (e) e.gap = 999;
  return d;
});

// M31: one compared language replaced by a duplicate of another, hiding a missing language.
add('m31-duplicate-compared-language', () => {
  const d = clone(baseJson);
  const i = d.rows.findIndex(r => r.tag === 'mni-Mtei');
  if (i < 0) return d;
  d.rows[i] = clone(d.rows.find(r => r.tag === 'lu'));
  return d;
});

// M32: the same fabricated exclusion gap in both folds and in both renderings.
add('m32-exclusion-gap-collusion', () => {
  const d = clone(baseJson);
  for (const fold of [d.validated, d.validatedSwap]) {
    const e = fold.excluded.find(x => x.tag === 'iu-Latn');
    if (e) e.gap = 999;
  }
  return d;
}, () => baseMd.replaceAll('iu-Latn (gap 11)', 'iu-Latn (gap 999)').replace('| iu-Latn | 11 |', '| iu-Latn | 999 |'));

// M33: a narrative fold-agreement line inflated while every required token survives elsewhere. The document itself
// must be falsified for a moment, then restored, or the check would only ever see a pristine copy.
add('m33-narrative-agreement', d => d, undefined, () => {
  const doc = path.join(ROOT, 'eval', 'plans', '2026-12-05-steering-improvement-program.md');
  const original = fs.readFileSync(doc, 'utf8');
  fs.writeFileSync(doc, original.replace(/\| fold agreement \| .*\|/, '| fold agreement | 85 routed by either · 85 by both · same family in 129/129 |'));
  return () => fs.writeFileSync(doc, original);
});

// M34: an exclusion deleted from both folds and from the rendered list, with the stored counts untouched.
add('m34-exclusion-dropped', () => {
  const d = clone(baseJson);
  for (const fold of [d.validated, d.validatedSwap]) fold.excluded = fold.excluded.filter(e => e.tag !== 'lif-Limb');
  return d;
}, () => baseMd.split(String.fromCharCode(10))
  .filter(l => !l.startsWith('- lif-Limb (gap') && !l.startsWith('| lif-Limb |'))
  .join(String.fromCharCode(10)));

// M35: a fleet-wide percentage claim dressed as a table row.
add('m35-table-row-claim', d => d,
  () => baseMd + String.fromCharCode(10) + '| Routing removes 99 % of critical rows in the fleet | — | — | — | — | — | — | — |' + String.fromCharCode(10));

// M8: the artefact reads as an achieved result while keeping its disclaimer.
add('m8-production-claim', d => d,
  () => baseMd + '\nRouting delivers 36.6 % fewer criticals in production.\n');

// M13: an unset field rendered into the markdown.
add('m13-undefined-rendered', d => d, () => baseMd.replace(/same family is chosen in \d+ of \d+/, 'same family is chosen in 70 of undefined'));

let caught = 0, missed = 0;
console.log(`mutation harness — ${RUN}`);
for (const m of mutations) {
  const json = m.build(clone(baseJson));
  const md = m.md ? m.md(baseJson) : baseMd;
  const restore = m.before ? m.before() : null;
  let res;
  try {
    res = runChecks(m.name, json, md);
  } finally {
    if (restore) restore();
  }
  if (res.passed) { missed++; console.log(`  MISSED  ${m.name} — suite passed a mutated artefact`); }
  else {
    caught++;
    const first = res.output.split('\n').filter(l => l.includes('FAIL')).map(l => l.trim())[0] || 'non-zero exit';
    console.log(`  caught  ${m.name} — ${first}`);
  }
}

// The unmutated artefact must still pass, or the harness is measuring nothing.
const control = runChecks('control', clone(baseJson), baseMd);
console.log(`  ${control.passed ? 'ok     ' : 'FAIL   '} control (unmutated artefact must pass)`);
fs.rmSync(WORK, { recursive: true, force: true });

console.log(`\n${caught}/${mutations.length} mutations caught${control.passed ? '' : ', control failing'}`);
process.exit(missed === 0 && control.passed ? 0 : 1);
