#!/usr/bin/env node
/**
 * Regression checks for the routing-opportunity artefact.
 *
 * Mutation-tested twice. The first version passed 14/14 with a worst-family denominator, an absorbed mixed-instrument
 * language, inverted delta signs and a production-savings sentence in the markdown; the second still passed with
 * self-attested fold decisions, a fabricated sign-test p, deleted ranked rows and an invisible cohort gap. The rule
 * now: **nothing the artefact says about itself is accepted** — fold decisions, counts, p-values and the rendered
 * table are all rebuilt from `verdicts_v3`, and the markdown is parsed rather than substring-matched.
 *
 * Usage: node eval/scripts/check_routing_opportunity.js [--run=regen-2026-12-04]
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const RUN = arg('run', 'regen-2026-12-04');
const JSON_PATH = path.join(ROOT, 'eval', 'reports', `routing_opportunity_${RUN}.json`);
const MD_PATH = path.join(ROOT, 'eval', 'reports', `routing_opportunity_${RUN}.md`);
const VERDICTS = path.resolve(ROOT, arg('verdicts', path.join('eval', 'runs', RUN, 'verdicts_v3')));

let pass = 0, fail = 0;
// A tolerance must never fail open: NaN comparisons are false in JS, so a null metric would otherwise pass.
const near = (a, b, tol) => {
  if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= tol;
};
function check(name, fn) {
  try {
    const detail = fn();
    if (detail === false) throw new Error('returned false');
    pass++;
    console.log(`  ok  ${name}${typeof detail === 'string' ? ` — ${detail}` : ''}`);
  } catch (e) {
    fail++;
    console.log(`  FAIL ${name} — ${e.message}`);
  }
}

if (!fs.existsSync(JSON_PATH) || !fs.existsSync(MD_PATH)) { console.error(`refusing: missing artefact(s) for ${RUN}`); process.exit(2); }
if (!fs.existsSync(VERDICTS)) { console.error(`refusing: no verdict tree at ${path.relative(ROOT, VERDICTS)}`); process.exit(2); }
const d = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
const md = fs.readFileSync(MD_PATH, 'utf8');

function signP(better, worse) {
  const n = better + worse;
  if (!n) return null;
  const logFact = x => { let s = 0; for (let i = 2; i <= x; i++) s += Math.log(i); return s; };
  const k = Math.min(better, worse);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logFact(n) - logFact(i) - logFact(n - i) - n * Math.log(2));
  return Math.min(1, 2 * tail);
}

// Everything below is re-read from the verdict tree, so the artefact cannot attest to itself.
const hashes = new Map();          // tag -> Set(instrument)
const familiesOf = new Map();      // tag -> Set(family)
const verdictJ = new Map();        // tag -> family -> judge-critical mass, from the verdict itself
const rowFlags = new Map();        // tag -> family -> Map(row -> 0|1)
for (const fam of fs.readdirSync(VERDICTS)) {
  const dir = path.join(VERDICTS, fam);
  if (!fs.statSync(dir).isDirectory() || fam.startsWith('_')) continue;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json') || file.includes('.different-')) continue;
    const v = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const tag = file.replace(/\.json$/, '');
    if (!hashes.has(tag)) { hashes.set(tag, new Set()); familiesOf.set(tag, new Set()); }
    hashes.get(tag).add(v.instrument_sha256 || 'unknown');
    familiesOf.get(tag).add(fam);
    if (!rowFlags.has(tag)) rowFlags.set(tag, new Map());
    if (!verdictJ.has(tag)) verdictJ.set(tag, new Map());
    if (v.status === 'language_failure') {
      const idx = v.index || {};
      verdictJ.get(tag).set(fam, Math.max(0, Number(idx.C || 0) - Number(idx.U || 0)));
      continue;
    }
    {
      const judgeRows = (v.rows || []).filter(r => r.v === 'critical' && (r.veto_source === 'judge' || r.veto_source === 'both')).length;
      verdictJ.get(tag).set(fam, judgeRows);
    }   // one synthetic row: cannot be split into halves
    const flags = new Map();
    for (const row of v.rows || []) {
      if (row.v === 'language_failure') continue;
      flags.set(Number(row.r), row.v === 'critical' && (row.veto_source === 'judge' || row.veto_source === 'both') ? 1 : 0);
    }
    if (flags.size) rowFlags.get(tag).set(fam, flags);
  }
}
// Derive the cohort with the writer's own order of precedence, so each exclusion set can be compared exactly.
const derivedSingle = [], derivedNoDefault = [], derivedMixed = [];
for (const [tag, fams] of familiesOf) {
  if (fams.size < 2) { derivedSingle.push(tag); continue; }
  if (hashes.get(tag).size > 1) { derivedMixed.push(tag); continue; }
  if (!fams.has(d.defaultFamily)) derivedNoDefault.push(tag);
}

const halfOf = row => (row % 2 === 0 ? 'even' : 'odd');
const halfScore = (flags, which) => { let s = 0; for (const [row, val] of flags) if (halfOf(row) === which) s += val; return s; };
const sameSet = (a, b) => a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;

console.log(`routing opportunity checks — ${RUN}`);

// ------------------------------------------------------------------ cohort
check('purity and every exclusion set are re-derived from the verdicts', () => {
  for (const r of d.rows) {
    const h = hashes.get(r.tag);
    if (!h) throw new Error(`${r.tag} is compared but has no verdicts`);
    if (h.size > 1) throw new Error(`${r.tag} compared across ${h.size} instruments`);
    if (!h.has(r.instrument)) throw new Error(`${r.tag} instrument ${r.instrument} is not among its verdicts`);
    if (familiesOf.get(r.tag).size < 2) throw new Error(`${r.tag} has one family and cannot be compared`);
  }
  if (d.mixedInstrument.count !== d.mixedInstrument.languages.length) throw new Error('mixed count does not match its list');
  if (!sameSet(d.mixedInstrument.languages, derivedMixed)) throw new Error(`mixed disclosure differs from the verdicts (${derivedMixed.length} derived)`);
  if (!sameSet(d.excludedNoDefault, derivedNoDefault)) throw new Error(`no-default set differs from the verdicts (${derivedNoDefault.length} derived)`);
  if (!d.singleFamily) throw new Error('singleFamily accounting is missing');
  if (!sameSet(d.singleFamily.languages, derivedSingle)) throw new Error(`single-family set differs from the verdicts (${derivedSingle.length} derived)`);
  const partition = d.languagesInstrumentPure + d.mixedInstrument.count + d.excludedNoDefault.length + d.singleFamily.count;
  if (partition !== d.languagesTotal) throw new Error(`partition ${partition} != total ${d.languagesTotal} (${d.languagesTotal - partition} unexplained)`);
  if (d.rows.length !== d.languagesInstrumentPure) throw new Error(`compared ${d.rows.length} != declared pure ${d.languagesInstrumentPure}`);
  if (d.singleFamily.count > 0 && !md.includes(`single family, no comparison possible: **${d.singleFamily.count}**`)) throw new Error('single-family languages are not disclosed in the markdown');
  return `${d.rows.length} pure · ${derivedMixed.length} mixed · ${derivedNoDefault.length} no-default · ${derivedSingle.length} single-family of ${d.languagesTotal}`;
});

// ------------------------------------------------------------------ the bound, from each language's own cells
check('the compared languages are exactly the derivable set', () => {
  const expected = [...familiesOf.entries()]
    .filter(([tag, fams]) => fams.size >= 2 && hashes.get(tag).size === 1 && fams.has(d.defaultFamily))
    .map(([tag]) => tag).sort();
  const actual = d.rows.map(r => r.tag).sort();
  if (new Set(actual).size !== actual.length) throw new Error('a language is compared twice');
  if (!sameSet(actual, expected)) {
    const missing = expected.filter(t => !actual.includes(t));
    const extra = actual.filter(t => !expected.includes(t));
    throw new Error(`compared set differs from the verdicts (missing ${missing.slice(0, 4).join(',')} extra ${extra.slice(0, 4).join(',')})`);
  }
  return `${actual.length} languages, each once`;
});

check('the bound is against the deployed default, recomputed from cells', () => {
  if (d.defaultFamily !== 'translategemma-12b') throw new Error(`defaultFamily is "${d.defaultFamily}"`);
  if (!d.rows.length) {
    if (d.boundVsDefault !== null) throw new Error('no compared rows but a bound was published');
    return 'nothing scorable';
  }
  let sumDefault = 0, sumBest = 0;
  for (const r of d.rows) {
    const fams = r.families || {};
    const cells = Object.entries(fams);
    if (cells.length < 2) throw new Error(`${r.tag} has ${cells.length} cell(s)`);
    const truth = verdictJ.get(r.tag);
    if (!truth) throw new Error(`${r.tag} has no verdict masses`);
    // The artefact's cells must be the verdicts, not a copy of themselves.
    if (!sameSet(Object.keys(fams), [...truth.keys()])) throw new Error(`${r.tag} families differ from the verdicts`);
    for (const [f, c] of cells) {
      if (c.J !== truth.get(f)) throw new Error(`${r.tag}/${f} cell J ${c.J} != verdict ${truth.get(f)}`);
    }
    const dflt = fams[d.defaultFamily];
    if (!dflt) throw new Error(`${r.tag} has no ${d.defaultFamily} cell`);
    if (r.defaultJ !== dflt.J) throw new Error(`${r.tag} defaultJ ${r.defaultJ} != its own cell ${dflt.J}`);
    const minJ = Math.min(...[...truth.values()]);
    if (r.bestJ !== minJ) throw new Error(`${r.tag} bestJ ${r.bestJ} != best verdict mass ${minJ}`);
    if (!(r.bestJ <= r.defaultJ)) throw new Error(`${r.tag} best ${r.bestJ} is worse than default ${r.defaultJ}`);
    sumDefault += dflt.J;
    sumBest += minJ;
  }
  if (!near(d.sumDefaultJ, sumDefault, 0)) throw new Error(`sumDefaultJ ${d.sumDefaultJ} != recomputed ${sumDefault}`);
  if (!near(d.sumBestJ, sumBest, 0)) throw new Error(`sumBestJ ${d.sumBestJ} != recomputed ${sumBest}`);
  // A corpus with no criticals has no bound: 0/0 is not 0 %, and publishing one would be a fabricated zero.
  if (sumDefault === 0) {
    if (d.boundVsDefault !== null) throw new Error(`no criticals under the default, yet a bound of ${d.boundVsDefault} was published`);
    return 'nothing critical to bound';
  }
  const recomputed = Number(((sumDefault - sumBest) / sumDefault * 100).toFixed(1));
  if (!near(d.boundVsDefault, recomputed, 0.05)) throw new Error(`bound ${d.boundVsDefault} != ${recomputed}`);
  if ('totalCriticalWorst' in d || 'totalCriticalBest' in d) throw new Error('best-vs-worst fields are quotable');
  return `${d.boundVsDefault}% (${sumDefault} → ${sumBest})`;
});

check('the ranked table is recomputed from its own cells', () => {
  const margin = d.margin;
  const perHalf = Math.ceil(margin / 2);
  if (d.perHalfMargin !== perHalf) throw new Error(`perHalfMargin ${d.perHalfMargin} != ceil(${margin}/2)`);
  if (!new RegExp(`margin ${perHalf} per half`).test(d.validated.method)) throw new Error('method does not state the applied half-margin');
  for (const r of d.rows) {
    const cells = Object.entries(r.families || {});
    const sorted = [...cells].sort((a, b) => a[1].J - b[1].J);
    const [bestFamily, best] = sorted[0];
    if (r.bestJ !== best.J) throw new Error(`${r.tag} bestJ ${r.bestJ} != ${best.J}`);
    const tie = sorted.filter(([, c]) => c.J === best.J).length > 1;
    if (!tie && r.bestFamily !== bestFamily) throw new Error(`${r.tag} bestFamily ${r.bestFamily} != ${bestFamily}`);
    if (r.secondJ !== sorted[1][1].J) throw new Error(`${r.tag} secondJ ${r.secondJ} != ${sorted[1][1].J}`);
    if (r.gap !== r.secondJ - r.bestJ) throw new Error(`${r.tag} gap ${r.gap} != ${r.secondJ - r.bestJ}`);
    if (r.gainVsDefault !== r.defaultJ - r.bestJ) throw new Error(`${r.tag} gainVsDefault is inconsistent`);
    const decisive = r.gap >= margin && !best.languageFailure;
    if (r.decisive !== decisive) throw new Error(`${r.tag} decisive ${r.decisive} contradicts gap ${r.gap} / margin ${margin} / failed ${best.languageFailure}`);
  }
  if (d.decisive !== d.rows.filter(r => r.decisive).length) throw new Error('decisive count is stale');
  if (d.cleanUnderPostHocBest !== d.rows.filter(r => r.bestJ === 0).length) throw new Error('cleanUnderPostHocBest is stale');
  return `${d.decisive} decisive · ${d.cleanUnderPostHocBest} clean under post-hoc best`;
});

// ------------------------------------------------------------------ folds, rebuilt from the verdict tree
for (const [label, fold, scoreKey, selKey] of [
  ['fold 1', d.validated, 'chosenOdd', 'defaultOdd'],
  ['fold 2', d.validatedSwap, 'chosenEven', 'defaultEven'],
]) {
  check(`${label} decisions and counts are recomputed`, () => {
    const selectHalf = label === 'fold 1' ? 'even' : 'odd';
    const scoreHalf = label === 'fold 1' ? 'odd' : 'even';
    for (const r of fold.rows) {
      const perFamily = rowFlags.get(r.tag);
      if (!perFamily) throw new Error(`${r.tag} has no row-scored verdicts`);
      const scores = [...perFamily.entries()].map(([f, flags]) => [f, halfScore(flags, selectHalf)]).sort((a, b) => a[1] - b[1]);
      if (scores.length < 2) throw new Error(`${r.tag} has ${scores.length} row-scored family on the selection half`);
      const decisive = (scores[1][1] - scores[0][1]) >= d.perHalfMargin;
      const expectedChosen = decisive ? scores[0][0] : d.defaultFamily;
      const expectedGap = decisive ? scores[1][1] - scores[0][1] : null;
      if (r.selectionHalf !== selectHalf) throw new Error(`${r.tag} selectionHalf ${r.selectionHalf} != ${selectHalf}`);
      if (r.selectionGap !== expectedGap) throw new Error(`${r.tag} selectionGap ${r.selectionGap} != recomputed ${expectedGap}`);
      if (r.chosen !== expectedChosen) throw new Error(`${r.tag} chose ${r.chosen} but the ${selectHalf} half says ${expectedChosen}`);
      const chosenFlags = perFamily.get(r.chosen);
      if (!chosenFlags) throw new Error(`${r.tag} chose ${r.chosen}, which has no rows`);
      if (r[scoreKey] !== halfScore(chosenFlags, scoreHalf)) throw new Error(`${r.tag} ${scoreKey} ${r[scoreKey]} != recomputed ${halfScore(chosenFlags, scoreHalf)}`);
      const defaultFlags = perFamily.get(d.defaultFamily);
      if (!defaultFlags) throw new Error(`${r.tag} has no ${d.defaultFamily} rows`);
      if (r[selKey] !== halfScore(defaultFlags, scoreHalf)) throw new Error(`${r.tag} ${selKey} ${r[selKey]} != recomputed ${halfScore(defaultFlags, scoreHalf)}`);
      if (r.delta !== r[selKey] - r[scoreKey]) throw new Error(`${r.tag} delta ${r.delta} != ${r[selKey]} - ${r[scoreKey]}`);
      if (r.routed !== (r.chosen !== d.defaultFamily)) throw new Error(`${r.tag} routed flag disagrees with chosen ${r.chosen}`);
      if (r.chosen === d.defaultFamily && r.delta !== 0) throw new Error(`${r.tag} kept the default but has delta ${r.delta}`);
      if (r.routed && !(r.selectionGap >= d.perHalfMargin)) throw new Error(`${r.tag} routed without a decisive selection gap (${r.selectionGap})`);
    }

    // Counts are derived from the rows, not from stored totals, and the sign test must agree with them.
    const count = pred => fold.rows.filter(pred).length;
    const expected = {
      routed: count(r => r.routed),
      improved: count(r => r.routed && r.delta > 0),
      worsened: count(r => r.routed && r.delta < 0),
      tied: count(r => r.routed && r.delta === 0),
      languagesScored: fold.rows.length,
    };
    for (const k of Object.keys(expected)) if (fold[k] !== expected[k]) throw new Error(`${k} ${fold[k]} != derived ${expected[k]}`);
    if (!expected.improved && !expected.worsened) {
      if (fold.signTest) throw new Error('sign test present with nothing to test');
      return 'nothing routed';
    }
    if (!fold.signTest) throw new Error('sign test missing');
    if (fold.signTest.better !== expected.improved || fold.signTest.worse !== expected.worsened) {
      throw new Error(`sign test ${fold.signTest.better}/${fold.signTest.worse} != rows ${expected.improved}/${expected.worsened}`);
    }
    const p = signP(expected.improved, expected.worsened);
    if (!near(fold.signTest.p, p, 1e-6)) throw new Error(`sign test p ${fold.signTest.p} != recomputed ${p}`);
    return `${expected.improved} vs ${expected.worsened}, p=${p.toExponential(2)}`;
  });

  check(`${label} arithmetic closes`, () => {
    const gross = fold.rows.filter(r => r.delta > 0).reduce((s, r) => s + r.delta, 0);
    const lost = fold.rows.filter(r => r.delta < 0).reduce((s, r) => s + r.delta, 0);
    if (!near(fold.grossRemoved, gross, 0)) throw new Error(`gross ${fold.grossRemoved} != ${gross}`);
    if (!near(fold.lost, lost, 0)) throw new Error(`lost ${fold.lost} != ${lost}`);
    if (!near(fold.netDelta, gross + lost, 0)) throw new Error(`net ${fold.netDelta} != ${gross + lost}`);
    if (fold.rows.length + fold.languagesExcluded !== d.languagesInstrumentPure) throw new Error('scored + excluded does not account for the pure set');
    // The exclusion list must be exactly the languages this fold failed to score, or an exclusion can vanish while the
    // arithmetic still balances (7 listed, 8 claimed, 129 + 8 = 137).
    const scoredTags = new Set(fold.rows.map(r => r.tag));
    const unScored = d.rows.map(r => r.tag).filter(t => !scoredTags.has(t));
    if (fold.excluded.length !== fold.languagesExcluded) throw new Error(`${fold.excluded.length} exclusions listed but ${fold.languagesExcluded} claimed`);
    if (!sameSet(fold.excluded.map(e => e.tag), unScored)) throw new Error('the exclusions are not the languages this fold failed to score');
    for (const e of fold.excluded) if (!e.reason || !e.tag) throw new Error('an exclusion has no tag or reason');
    return `+${gross} / ${lost} = ${fold.netDelta}, ${fold.excluded.length} excluded`;
  });
}

// ------------------------------------------------------------------ joint block, recomputed
check('the folds are never added and the joint counts are recomputed', () => {
  const f1 = new Map(d.validated.rows.map(r => [r.tag, r]));
  const f2 = new Map(d.validatedSwap.rows.map(r => [r.tag, r]));
  const both = [...f1.keys()].filter(t => f2.has(t));
  const either = new Set([...f1.keys(), ...f2.keys()]);
  const routedEither = [...either].filter(t => (f1.get(t) && f1.get(t).routed) || (f2.get(t) && f2.get(t).routed)).length;
  const routedBoth = both.filter(t => f1.get(t).routed && f2.get(t).routed).length;
  const sameChoice = both.filter(t => f1.get(t).chosen === f2.get(t).chosen).length;
  if (d.joint.languagesBothFolds !== both.length) throw new Error(`joint cohort ${d.joint.languagesBothFolds} != ${both.length}`);
  if (d.joint.routedEitherFold !== routedEither) throw new Error(`routedEitherFold ${d.joint.routedEitherFold} != ${routedEither}`);
  if (d.joint.routedBothFolds !== routedBoth) throw new Error(`routedBothFolds ${d.joint.routedBothFolds} != ${routedBoth}`);
  if (d.joint.sameFamilyChosen !== sameChoice) throw new Error(`sameFamilyChosen ${d.joint.sameFamilyChosen} != ${sameChoice}`);
  if (d.joint.languagesFold1Only || d.joint.languagesFold2Only) throw new Error('fold cohorts differ, the joint block is stale');
  if (!both.length) {
    if (d.joint.meanPerLanguageOverFullRows !== null) throw new Error('no shared cohort but a joint figure was published');
    return 'no shared cohort';
  }
  const jointNet = both.reduce((s, t) => s + f1.get(t).delta + f2.get(t).delta, 0);
  if (!near(d.joint.meanPerLanguageOverFullRows, (jointNet / 2) / both.length, 0.01)) throw new Error('joint figure is not half the two folds over the shared cohort');
  // The sentence that carries the load must follow from these counts, not sit beside them.
  if (/agree on the total, not on the individual choices/.test(md) && sameChoice === both.length && routedBoth === routedEither) {
    throw new Error('markdown claims unstable choices while every choice agrees');
  }
  return `${d.joint.meanPerLanguageOverFullRows} per language over ${both.length}, ${routedBoth}/${routedEither} both/either, same family ${sameChoice}`;
});

// ------------------------------------------------------------------ markdown, parsed rather than substring-matched
check('the rendered fold table and p-values match the artefact', () => {
  const rows = md.split('\n').filter(l => /^\| [12] \(/.test(l));
  if (rows.length !== 2) throw new Error(`${rows.length} rendered fold rows`);
  for (const [label, fold] of [['1', d.validated], ['2', d.validatedSwap]]) {
    const line = rows.find(l => l.startsWith(`| ${label} (`));
    if (!line) throw new Error(`fold ${label} row missing`);
    const cells = line.split('|').map(c => c.trim()).filter((c, i, a) => i > 0 && i < a.length - 1);
    const p = fold.signTest ? `, p = ${fold.signTest.p.toExponential(2)}` : null;
    if (cells[1] !== String(fold.languagesScored)) throw new Error(`fold ${label} rendered scored ${cells[1]} != ${fold.languagesScored}`);
    if (cells[2] !== String(fold.languagesExcluded)) throw new Error(`fold ${label} rendered excluded ${cells[2]} != ${fold.languagesExcluded}`);
    if (cells[3] !== String(fold.routed)) throw new Error(`fold ${label} rendered routed ${cells[3]} != ${fold.routed}`);
    if (cells[4] !== String(fold.improved)) throw new Error(`fold ${label} rendered better ${cells[4]} != ${fold.improved}`);
    if (cells[5] !== String(fold.worsened)) throw new Error(`fold ${label} rendered worse ${cells[5]} != ${fold.worsened}`);
    if (cells[6] !== String(fold.tied)) throw new Error(`fold ${label} rendered tied ${cells[6]} != ${fold.tied}`);
    if (cells[7] !== `+${fold.grossRemoved}`) throw new Error(`fold ${label} rendered removed ${cells[7]} != +${fold.grossRemoved}`);
    if (cells[8] !== String(fold.lost)) throw new Error(`fold ${label} rendered lost ${cells[8]} != ${fold.lost}`);
    if (cells[9] !== `**${fold.netDelta}**`) throw new Error(`fold ${label} rendered net ${cells[9]} != **${fold.netDelta}**`);
    if (p) {
      const rendered = cells[10];
      const expected = `${fold.signTest.better} vs ${fold.signTest.worse}${p}`;
      if (rendered !== expected) throw new Error(`fold ${label} rendered sign test "${rendered}" != "${expected}"`);
    }
  }
  return 'both fold rows parsed and reconciled';
});

check('rendered exclusion gaps match the artefact', () => {
  const rendered = new Map();
  for (const line of md.split('\n')) {
    const m = line.match(/^- (\S+) \(gap (-?\d+)\)/);
    if (m) rendered.set(m[1], Number(m[2]));
  }
  // The gap comes from the verdict masses (runner-up minus best), so fabricating it in both folds and in the table
  // does not make it true.
  const expected = new Map();
  for (const e of [...d.validated.excluded, ...d.validatedSwap.excluded]) {
    const masses = verdictJ.get(e.tag);
    const gap = masses ? [...masses.values()].sort((a, b) => a - b).slice(1, 2).reduce((s, v, i, arr) => s, 0) : null;
    const sorted = masses ? [...masses.values()].sort((a, b) => a - b) : [];
    const derived = sorted.length >= 2 ? sorted[1] - sorted[0] : null;
    if (derived === null) throw new Error(`${e.tag} is excluded but has no comparable verdict masses`);
    if (e.gap !== derived) throw new Error(`${e.tag} exclusion gap ${e.gap} != verdict-derived ${derived}`);
    if (expected.has(e.tag) && expected.get(e.tag) !== e.gap) throw new Error(`${e.tag} excluded with two different gaps`);
    expected.set(e.tag, e.gap);
    void gap; void sorted;
  }
  if (rendered.size !== expected.size) throw new Error(`${rendered.size} rendered exclusions vs ${expected.size} in the artefact`);
  for (const [tag, gap] of expected) {
    if (!rendered.has(tag)) throw new Error(`${tag} excluded but not rendered`);
    if (rendered.get(tag) !== gap) throw new Error(`${tag} rendered gap ${rendered.get(tag)} != ${gap}`);
  }
  return `${rendered.size} exclusion lines reconciled`;
});

check('markdown renders no unset field and makes no unsanctioned claim', () => {
  if (/\b(undefined|NaN|Infinity)\b/.test(md)) throw new Error('markdown renders an unset field');
  const lines = md.split('\n');
  if (!lines.some(l => /not an achieved result/i.test(l))) throw new Error('no disclaimer line');
  if (!lines.some(l => /upper bound/i.test(l) && /optimistic by construction/i.test(l))) throw new Error('the bound is not marked optimistic');
  if (!/never be added/i.test(md)) throw new Error('the markdown does not forbid adding the folds');
  if (!/not shippable/i.test(md)) throw new Error('the table is not marked unshippable');
  // Statement form, not a lexicon: any line that quotes a percentage must be a table row, a sanctioned bound
  // statement, or a line that already carries its own caveat.
  for (const l of lines) {
    if (!/\d+(\.\d+)?\s*%/.test(l)) continue;
    // Only the bound statement may quote a percentage. A table row is not a licence: a fleet-wide claim dressed as a
    // table row is still a fleet-wide claim, and the honest markdown quotes `%` on exactly one line.
    const sanctioned = /^Upper bound on removed criticals:/.test(l);
    if (!sanctioned) throw new Error(`percentage quoted outside a sanctioned statement: ${l.slice(0, 80)}`);
  }
  for (const n of [d.boundVsDefault, d.sumDefaultJ, d.sumBestJ, d.languagesInstrumentPure, d.mixedInstrument.count,
    d.validated.netDelta, d.validatedSwap.netDelta, d.joint.meanPerLanguageOverFullRows]) {
    if (!md.includes(String(n))) throw new Error(`markdown never states ${n} — stale or unreconciled`);
  }
  const tests = [d.validated.signTest, d.validatedSwap.signTest].filter(Boolean);
  if (tests.length && tests.every(s => s.p > 0.05) && /agree on the total/.test(md)) throw new Error('markdown claims agreement the sign tests do not support');
  return 'disclaimer present, percentages sanctioned, headline numbers reconciled';
});

check('the ranked table discloses truncation truthfully', () => {
  const caption = md.match(/top (\d+) of (\d+)/);
  if (!caption) throw new Error('no truncation caption');
  const claimed = Number(caption[1]);
  const denominator = Number(caption[2]);
  if (denominator !== d.rows.length) throw new Error(`caption denominator ${denominator} != ${d.rows.length} compared languages`);
  const expectedShown = Math.min(40, d.rows.length);
  if (claimed !== expectedShown) throw new Error(`caption claims ${claimed}, expected ${expectedShown}`);
  const rendered = md.split('\n').filter(l => /^\| [^\s|]+ \| [0-9a-f]{8} \|/.test(l)).length;
  if (rendered !== claimed) throw new Error(`${rendered} ranked rows rendered, caption claims ${claimed}`);
  // Every rendered cell is reconciled against the artefact row it claims to show, in order.
  const rankedLines = md.split('\n').filter(l => /^\| [^\s|]+ \| [0-9a-f]{8} \|/.test(l));
  rankedLines.forEach((line, i) => {
    const cells = line.split('|').map(c => c.trim()).filter((c, j, a) => j > 0 && j < a.length - 1);
    const r = d.rows[i];
    if (!r) throw new Error(`rendered ranked row ${i + 1} has no corresponding artefact row`);
    if (cells[0] !== r.tag) throw new Error(`ranked row ${i + 1} tag ${cells[0]} != ${r.tag}`);
    if (!String(r.instrument).startsWith(cells[1])) throw new Error(`${r.tag} rendered instrument ${cells[1]} != ${r.instrument}`);
    if (cells[2] !== r.bestFamily) throw new Error(`${r.tag} rendered best ${cells[2]} != ${r.bestFamily}`);
    if (Number(cells[3]) !== r.bestJ) throw new Error(`${r.tag} rendered bestJ ${cells[3]} != ${r.bestJ}`);
    if (Number(cells[4]) !== r.secondJ) throw new Error(`${r.tag} rendered secondJ ${cells[4]} != ${r.secondJ}`);
    if (Number(cells[5]) !== r.defaultJ) throw new Error(`${r.tag} rendered defaultJ ${cells[5]} != ${r.defaultJ}`);
    if (Number(cells[6]) !== r.gap) throw new Error(`${r.tag} rendered gap ${cells[6]} != ${r.gap}`);
    if (cells[7] !== (r.decisive ? 'yes' : 'no')) throw new Error(`${r.tag} rendered decisive ${cells[7]} != ${r.decisive}`);
  });
  const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const r of d.rows.slice(claimed)) {
    if (new RegExp(`^\\| ${esc(r.tag)} \\| [0-9a-f]{8} \\|`, 'm').test(md)) throw new Error(`${r.tag} is beyond the claim but rendered as a ranked row`);
  }
  return `${rendered} of ${d.rows.length} rendered`;
});

check('mixed-instrument exclusion is disclosed with a count', () => {
  if (!/Mixed-instrument languages, excluded/.test(md)) throw new Error('no disclosure of mixed-instrument exclusion');
  if (!md.includes(String(d.mixedInstrument.count))) throw new Error('the disclosed count does not match the artefact');
  return `${d.mixedInstrument.count} disclosed`;
});

// ------------------------------------------------------------------ the narrative documents must carry the artefact's numbers
// A plan section or a night report that still quotes a retired figure is the most likely way a wrong number survives a
// corrected measurement, so those documents are reconciled against the artefact rather than left to the reader.
const DOCS = [
  path.join(ROOT, 'eval', 'plans', '2026-12-05-steering-improvement-program.md'),
  path.join(ROOT, 'eval', 'reports', 'night_run_steering_2026-12-06.md'),
];
check('the plan and the night report quote the current figures', () => {
  // The narrative describes the reference run. Reconciling a different run's artefact against it would compare two
  // different measurements, which is a false alarm rather than a finding.
  if (d.run !== 'regen-2026-12-04') return `narrative describes ${'regen-2026-12-04'}, this artefact is ${d.run}: not applicable`;
  if (!d.rows.length) return 'no compared rows: narrative reconciliation not applicable';
  const must = [String(d.boundVsDefault), String(d.validated.netDelta), String(d.validatedSwap.netDelta),
    String(d.joint.meanPerLanguageOverFullRows), String(d.mixedInstrument.count), String(d.languagesInstrumentPure)];
  // Retired values: quoted by earlier versions of the analysis and now wrong. Their reappearance means a stale copy.
  const retired = ['58 %', '58%', '+232', '1.08 per language'];
  for (const doc of DOCS) {
    if (!fs.existsSync(doc)) continue;
    const text = fs.readFileSync(doc, 'utf8');
    for (const n of must) if (!text.includes(n)) throw new Error(`${path.basename(doc)} never states ${n}`);
    // The fold-agreement line carries the load-bearing claim, so the whole tuple must match the artefact.
    const agreement = `${d.joint.routedEitherFold} routed by either`;
    if (text.includes('routed by either')) {
      const tuple = `${agreement} · ${d.joint.routedBothFolds} by both · same family in ${d.joint.sameFamilyChosen}/${d.joint.languagesBothFolds}`;
      if (!text.includes(tuple)) throw new Error(`${path.basename(doc)} fold-agreement line does not match the artefact`);
    }
    for (const r of retired) if (text.includes(r)) throw new Error(`${path.basename(doc)} still quotes the retired figure ${r}`);
  }
  return `${DOCS.length} documents reconciled`;
});

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);
