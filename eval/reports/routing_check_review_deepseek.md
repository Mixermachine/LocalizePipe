Mutation-tested against a temp copy (repo untouched; reviewed files unmodified). Baseline: 14/14.

| mutation | what it simulates | result |
|---|---|---|
| M1 | denominator = worst family, field names kept | **14/14**, bound 36.6 → 57.6 % |
| M2b | mixed-instrument language absorbed into `rows`, aggregates regenerated | **14/14** |
| M3 | all `delta` signs inverted (joint −1.33) | **14/14** |
| M4 | every `delta` shifted +7, halves untouched | **14/14** |
| M5 | `sumDefaultJ=0`, `boundVsDefault:null` | **14/14** (fail-open) |
| M9 | `decisive` flipped, `bestJ` rewritten | **14/14** |
| M8 | md gains "delivers 36.6 % fewer criticals in production" | **14/14** |
| M11 | folds added (2.65 instead of 1.33) | 13/14 ✅ |
| M7 | nothing routed → `signTest:null` (legitimate shape) | 12/14 ❌ spurious |

---

**1. (a) The worst-family denominator is still quotable — check 3 is a name test plus an identity between two derived fields.** M1 kept the field names `sumDefaultJ`/`sumBestJ`, re-pointed "default" at the worst family and recomputed `boundVsDefault` (57.6 %); 14/14 passed. The only real guard is that the strings `totalCriticalWorst`/`totalCriticalBest` are absent. Meanwhile every row already carries `families[f].J`, so the denominator is re-derivable from data and isn't. Nothing pins `d.defaultFamily` to the shipped default either. Replace check 3:

```js
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
check('the bound is against the deployed default, not the worst family', () => {
  if (d.defaultFamily !== 'translategemma-12b') throw new Error(`defaultFamily is "${d.defaultFamily}"`);
  let sumDefault = 0, sumBest = 0;
  for (const r of d.rows) {
    const fams = r.families || {}, cells = Object.entries(fams);
    if (cells.length < 2) throw new Error(`${r.tag} has ${cells.length} cell(s)`);
    const dflt = fams[d.defaultFamily];
    if (!dflt) throw new Error(`${r.tag} has no ${d.defaultFamily} cell`);
    if (r.defaultJ !== dflt.J) throw new Error(`${r.tag} defaultJ ${r.defaultJ} != cell ${dflt.J}`);
    const minJ = Math.min(...cells.map(([, c]) => c.J));
    if (r.bestJ !== minJ) throw new Error(`${r.tag} bestJ ${r.bestJ} != min ${minJ}`);
    if (!(r.bestJ <= r.defaultJ)) throw new Error(`${r.tag} best ${r.bestJ} worse than default ${r.defaultJ}`);
    sumDefault += dflt.J; sumBest += minJ;
  }
  if (sumDefault !== d.sumDefaultJ) throw new Error(`sumDefaultJ ${d.sumDefaultJ} != recomputed ${sumDefault}`);
  if (sumBest !== d.sumBestJ) throw new Error(`sumBestJ ${d.sumBestJ} != recomputed ${sumBest}`);
  const recomputed = Number(((sumDefault - sumBest) / sumDefault * 100).toFixed(1));
  if (!near(recomputed, d.boundVsDefault, 0.05)) throw new Error(`bound ${d.boundVsDefault} != ${recomputed}`);
  return `${d.boundVsDefault}% vs default (${sumDefault} → ${sumBest})`;
});
```

**2. (a) Cross-instrument comparison is not caught at all.** Check 1 verifies only that `r.instrument` is *a* hash-shaped string, and the artefact carries no per-family hash — so a mixed row is invisible. Check 2 is vacuous once `mixedInstrument.languages` empties. M2b absorbed `ab` (a two-hash language) into `rows` with `instrument:'4916a343dead'` and no check noticed; check 11 still printed "91 disclosed"-style text from the unconditional header. Re-derive purity from the verdict tree rather than from the writer's own field:

```js
const VERDICTS = path.join(ROOT, 'eval', 'runs', RUN, 'verdicts_v3');
check('every compared language is instrument-pure (re-derived from verdicts)', () => {
  const hashes = new Map();
  for (const fam of fs.readdirSync(VERDICTS)) {
    const dir = path.join(VERDICTS, fam);
    if (!fs.statSync(dir).isDirectory() || fam.startsWith('_')) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json') || file.includes('.different-')) continue;
      const v = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      const tag = file.replace(/\.json$/, '');
      if (!hashes.has(tag)) hashes.set(tag, new Set());
      hashes.get(tag).add(v.instrument_sha256 || 'unknown');
    }
  }
  const derivedMixed = new Set([...hashes].filter(([, h]) => h.size > 1).map(([t]) => t));
  for (const r of d.rows) {
    const h = hashes.get(r.tag);
    if (h && h.size > 1) throw new Error(`${r.tag} compared across ${h.size} instruments`);
    if (h && !h.has(r.instrument)) throw new Error(`${r.tag} instrument ${r.instrument} is not in the verdicts`);
  }
  const declared = new Set(d.mixedInstrument.languages);
  if (declared.size !== d.mixedInstrument.count) throw new Error('mixed count != list length');
  for (const t of derivedMixed) if (!declared.has(t)) throw new Error(`${t} mixes instruments but is not disclosed`);
  for (const t of declared) if (!derivedMixed.has(t)) throw new Error(`${t} is disclosed as mixed but does not mix`);
  const part = d.languagesInstrumentPure + d.mixedInstrument.count + d.excludedNoDefault.length;
  if (part > d.languagesTotal) throw new Error(`partition ${part} > total ${d.languagesTotal}`);
  return `${d.rows.length} pure, ${d.mixedInstrument.count} mixed (${derivedMixed.size} derived), ${d.excludedNoDefault.length} no-default of ${d.languagesTotal}`;
});
```

**3. (a) The markdown can still read as an achieved result, and the live artefact already does.** Check 4 pattern-matches three sentences the generator emits unconditionally, so it cannot fail on data; M8 added "**Routing removed 1.33 criticals per language on held-out rows and delivers 36.6 % fewer criticals in production**" while keeping the disclaimer and passed 14/14. The shipped md also satisfies every check while saying "**1.33 criticals removed per language**" (line 28) and "the same family is chosen in 70 of **undefined**" — an unset field no assertion sees. Replace checks 4 and 10's text half:

```js
check('markdown cannot read as an achieved result', () => {
  if (/\b(undefined|NaN|Infinity)\b/.test(md)) throw new Error('markdown renders an unset field');
  const lines = md.split('\n');
  if (!lines.some(l => /not an achieved result/i.test(l))) throw new Error('no disclaimer line');
  if (!lines.some(l => /upper bound/i.test(l) && /optimistic by construction/i.test(l))) throw new Error('the bound is not marked optimistic');
  for (const l of lines) {
    if (/not an achieved result/i.test(l)) continue;
    if (/deliver|saves|fewer criticals in production|will remove|achieved/i.test(l)) throw new Error(`unqualified claim: ${l.slice(0, 70)}`);
  }
  for (const n of [d.boundVsDefault, d.sumDefaultJ, d.sumBestJ, d.languagesInstrumentPure, d.mixedInstrument.count,
                   d.validated.netDelta, d.validatedSwap.netDelta, d.joint.meanPerLanguageOverFullRows]) {
    if (!md.includes(String(n))) throw new Error(`markdown never states ${n} — stale or unreconciled`);
  }
  if (md.includes(String(d.validated.netDelta + d.validatedSwap.netDelta))) throw new Error('markdown quotes the sum of the two folds');
  const st = [d.validated.signTest, d.validatedSwap.signTest];
  if (st.every(s => s && s.p > 0.05) && /real effect/i.test(md)) throw new Error('markdown claims an effect the sign tests do not support');
  return 'disclaimer present, no unqualified claim, headline numbers reconciled';
});
```

**4. (d) The fold rows are never tied to their halves, so the sign of the whole conclusion is unverified.** `delta` is taken on trust: M3 negated every delta and re-derived every aggregate (net −176/−166, joint −1.33) → 14/14; M4 shifted every delta +7 while `chosenOdd`/`defaultOdd` stayed put → 14/14. The `routed` flag, the "kept the default ⇒ delta 0" invariant and the sign test's `better`/`worse` are all unrecomputed, and check 6's `improved+worsened+tied===routed` is three filters over the same array — arithmetic by construction. Replace the fold arithmetic block:

```js
for (const [label, fold, scoreKey, selKey] of [
  ['fold 1', d.validated, 'chosenOdd', 'defaultOdd'],
  ['fold 2', d.validatedSwap, 'chosenEven', 'defaultEven'],
]) {
  check(`${label} rows are the real paired difference`, () => {
    for (const r of fold.rows) {
      if (r.delta !== r[selKey] - r[scoreKey]) throw new Error(`${r.tag} delta ${r.delta} != ${r[selKey]} - ${r[scoreKey]}`);
      if (r.routed !== (r.chosen !== d.defaultFamily)) throw new Error(`${r.tag} routed flag disagrees with chosen ${r.chosen}`);
      if (r.chosen === d.defaultFamily && r.delta !== 0) throw new Error(`${r.tag} kept the default but has delta ${r.delta}`);
      if (r.routed && r.delta > 0 && !(r[scoreKey] < r[selKey])) throw new Error(`${r.tag} claims a gain while the chosen cell is worse`);
    }
    const better = fold.rows.filter(r => r.routed && r.delta > 0).length;
    const worse = fold.rows.filter(r => r.routed && r.delta < 0).length;
    if (!better && !worse) { if (fold.signTest) throw new Error('sign test present with nothing to test'); return 'nothing routed'; }
    if (!fold.signTest) throw new Error('sign test missing');
    if (fold.signTest.better !== better || fold.signTest.worse !== worse) throw new Error(`sign test ${fold.signTest.better}/${fold.signTest.worse} != rows ${better}/${worse}`);
    return `${better} vs ${worse}`;
  });
}
```
This also removes the M7 spurious failure: `signTest:null` is accepted exactly when nothing is routed, and required otherwise.

**5. (b) The ranked table — the most quotable block — is never recomputed although `families` is right there.** M9 flipped every `decisive` flag and rewrote `bestJ` while keeping `sumBestJ`/`boundVsDefault` consistent → 14/14. `bestFamily`, `secondJ`, `gap`, `gainVsDefault`, `decisive` and the applied margin are all taken on trust; `d.margin`/`d.perHalfMargin` are recorded but never compared with the method string that the md prints. Add:

```js
check('the ranked table is recomputed from its own cells', () => {
  const margin = d.margin, perHalf = Math.ceil(margin / 2);
  if (d.perHalfMargin !== perHalf) throw new Error(`perHalfMargin ${d.perHalfMargin} != ceil(${margin}/2)`);
  if (!new RegExp(`margin ${perHalf} per half`).test(d.validated.method)) throw new Error('method does not state the applied half-margin');
  for (const r of d.rows) {
    const cells = Object.entries(r.families || {});
    const sorted = [...cells].sort((a, b) => a[1].J - b[1].J);
    const [bf, best] = sorted[0];
    if (r.bestJ !== best.J) throw new Error(`${r.tag} bestJ ${r.bestJ} != ${best.J}`);
    if (sorted.filter(([, c]) => c.J === best.J).length === 1 && r.bestFamily !== bf) throw new Error(`${r.tag} bestFamily ${r.bestFamily} != ${bf}`);
    if (r.secondJ !== sorted[1][1].J) throw new Error(`${r.tag} secondJ ${r.secondJ} != ${sorted[1][1].J}`);
    if (r.gap !== r.secondJ - r.bestJ) throw new Error(`${r.tag} gap ${r.gap} != ${r.secondJ - r.bestJ}`);
    if (r.gainVsDefault !== r.defaultJ - r.bestJ) throw new Error(`${r.tag} gainVsDefault inconsistent`);
    if (r.decisive !== (r.gap >= margin && !best.languageFailure)) throw new Error(`${r.tag} decisive ${r.decisive} disagrees with gap ${r.gap}/margin ${margin}/failed ${best.languageFailure}`);
  }
  if (d.decisive !== d.rows.filter(r => r.decisive).length) throw new Error('decisive count stale');
  if (d.cleanUnderPostHocBest !== d.rows.filter(r => r.bestJ === 0).length) throw new Error('cleanUnderPostHocBest stale');
  return `${d.decisive} decisive, ${d.cleanUnderPostHocBest} clean-under-post-hoc-best`;
});
```
(the name comparison is skipped on ties because the writer's `sort` is stable on `families` insertion order.)

**6. (b)/(c) Four assertions can only fail on a hand edit, and the numeric comparisons are fail-open.** `d.joint.computedOn === 'languages scored by both folds'` compares a stored literal to itself; `/top 40 of /` is hardcoded into the caption, so it says "top 40 of 12" on a 12-language run and asserts nothing about truncation; `/Mixed-instrument languages, excluded/` matches a header emitted unconditionally at count 0; `netDelta === gross + lost` restates the writer's own `gross + losses`. Worse, `Math.abs(NaN - x) > tol` is `false`, so M5 (`sumDefaultJ: 0`, `boundVsDefault: null`) passes 14/14 — the same fail-open shape sits in check 8. Also `rows.length + languagesExcluded === languagesInstrumentPure` is a partition of `rows` by construction, so it only fires on bookkeeping edits (M2/M6) and never on an analysis change (M2b). Replace the table/truncation/mixed assertions and harden every tolerance:

```js
// truncation must be measured from what was rendered, not matched in a template literal
const claimed = Number((md.match(/top (\d+) of (\d+)/) || [])[1]);
const rendered = (md.split('\n').filter(l => /^\| [^\s|]+ \| [0-9a-f]{8} \|/.test(l))).length;
if (!claimed) throw new Error('no truncation caption');
if (claimed > d.rows.length) throw new Error(`caption claims top ${claimed} of ${d.rows.length}`);
if (rendered > claimed) throw new Error(`${rendered} ranked rows rendered, caption claims ${claimed}`);
if (d.rows.length > claimed && rendered <= claimed) {
  const dropped = [d.rows[claimed], d.rows[d.rows.length - 1]].filter(Boolean).map(r => r.tag);
  for (const t of dropped) if (new RegExp(`\\| ${t} \\|`).test(md)) throw new Error(`${t} is beyond the claim but still rendered`);
}
if (d.mixedInstrument.count < 1) throw new Error('no mixed-instrument language excluded: the purity filter did not fire');
if (typeof d.joint.computedOn !== 'string' || !d.joint.languagesBothFolds) throw new Error('joint cohort not named');
if (!near((d.validated.netDelta + d.validatedSwap.netDelta) / 2 / d.joint.languagesBothFolds,
           d.joint.meanPerLanguageOverFullRows, 0.01)) throw new Error('joint figure is not half the two folds over the shared cohort');
if (!near(d.validated.netDelta, d.validated.grossRemoved + d.validated.lost, 0)) throw new Error('fold 1 net != gross + lost');
```

Not caught by any of these, and worth a seventh only if you want it: nothing verifies the **selection half was the only half used** — no `selectionGap` is emitted, so a regression that drops the margin and always routes to the argmin family (the in-sample failure the released estimate exists to avoid) leaves every field well-formed. That needs a writer field, not a check tweak: emit `selectionGap` per row (best vs runner-up on the *selection* half) and assert `r.routed ⇒ r.selectionGap >= d.perHalfMargin`.

Verdict: **not-ready** — three of the four motivating findings (worst-family denominator, cross-instrument comparison, markdown-as-result) pass at 14/14 under mutation M1/M2b/M8, the sign of `delta` is unverified (M3), and the shipped markdown contains "70 of undefined" that all 14 checks bless.
