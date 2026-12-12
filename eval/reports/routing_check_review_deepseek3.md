Baseline re-verified in an isolated copy (`/c/tmp/route_review`, repo untouched): honest artefact **15/15**, harness **29/29 + control**, and the three named fixes do hold — compared-set equality (`:120-135`), verdict-derived exclusion gaps (`:180-197`), and the exact fold-agreement tuple (`:434`). I then attacked the suite; two of my eight probes escaped.

## 1. High — exclusion *membership* is still artefact-attested; only the gap is derived

`check_routing_opportunity.js:261-262` proves `rows.length + languagesExcluded === 137` and that each listed exclusion has a non-empty reason. It never compares `fold.excluded.length` with `languagesExcluded`, nor the excluded tag set with the languages the fold failed to score. So an excluded language can vanish from both folds and from the report while the arithmetic still balances (7 listed, 8 claimed, 129 + 8 = 137). Escapes 15/15:

```diff
+// M34: an exclusion deleted from both folds and from the rendered list, stored counts untouched.
+add('m34-exclusion-dropped', () => {
+  const d = clone(baseJson);
+  for (const fold of [d.validated, d.validatedSwap]) fold.excluded = fold.excluded.filter(e => e.tag !== 'lif-Limb');
+  return d;
+}, () => baseMd.split(String.fromCharCode(10))
+       .filter(l => !l.startsWith('- lif-Limb (gap') && !l.startsWith('| lif-Limb |'))
+       .join(String.fromCharCode(10)));
```

Fix (verified: closes it, honest 15/15 and 29/29 unchanged):
```diff
     if (fold.rows.length + fold.languagesExcluded !== d.languagesInstrumentPure) throw new Error('scored + excluded does not account for the pure set');
+    const scoredTags = new Set(fold.rows.map(r => r.tag));
+    const unScored = d.rows.map(r => r.tag).filter(t => !scoredTags.has(t));
+    if (fold.excluded.length !== fold.languagesExcluded) throw new Error(`${fold.excluded.length} exclusions listed but ${fold.languagesExcluded} claimed`);
+    if (!sameSet(fold.excluded.map(e => e.tag), unScored)) throw new Error('the exclusions are not the languages this fold failed to score');
     for (const e of fold.excluded) if (!e.reason || !e.tag) throw new Error('an exclusion has no tag or reason');
```
The residue on (b): `reason` is only checked non-empty, so `iu-Latn` can be relabelled "default family failed outright" and the bullet and table row rewritten to match — that check cannot fail on writer output because the writer always emits one of three literals. Derive the cause from `rowFlags`/`status` per half, or drop the sentence.

## 2. High — the percentage guard is one table-row prefix away from sanctioning a production claim

`check_routing_opportunity.js:361` sanctions **any** line matching `/^\|/`. A fleet-wide savings claim therefore survives if it is dressed as a table row (it is not counted as a ranked row either, since the truncation check requires an 8-hex second cell):

```diff
+// M35: a fleet-wide percentage claim dressed as a table row.
+add('m35-table-row-claim', d => d,
+  () => baseMd + '\n| Routing removes 99 % of critical rows in the fleet | — | — | — | — | — | — | — |\n');
```
This is the same class as M26/M29, which the narrative claims are closed by the "statement-form" guard. Fix (the honest markdown quotes `%` on exactly one line, `:11`, so nothing false-fires):
```diff
-    const sanctioned = /^\|/.test(l) || /^Upper bound on removed criticals:/.test(l);
+    const sanctioned = /^Upper bound on removed criticals:/.test(l);
```
Verified: P1 now caught, artefact still 15/15, harness still 29/29.

## 3. Medium — the narrative documents are reconciled by six substrings and one *conditional* tuple

`check_routing_opportunity.js:426-441` pins only `36.6 / 176 / 166 / 1.33 / 91 / 137`. Every other published fold number is undefended: plan `:381` `75 · 53 · 6 · 16`, `:384` fold-2 counts, `:382/:385` `+189 / −13 / +171 / −5`, `:383/:386` `p ≈ 1.8 × 10⁻¹⁰`, `:379` `129 / 8`, and night report `:122-124`. Rewriting `75 · 53 · 6 · 16 → 175 · 93 · 6 · 16` (plan) and `50 · 42 · 3 · 5 → 500 · 420 · 3 · 5` (night) still passes 15/15. The tuple guard is also fail-open at `:432` (`if (text.includes('routed by either'))`) — deleting the whole fold-agreement line passes — and substring-based, so `185 routed by either · 40 by both · same family in 70/129` passes on the `85` suffix. Fix: parse the two plan/night tables cell-by-cell against `validated`/`validatedSwap` (as the artefact markdown now is), and make the tuple line unconditional with digit boundaries.

Separately, both documents state the degenerate corpus "now passes **13/13**" (plan `:413`, night `:137`). I rebuilt that corpus (all cells `language_failure`, `C=U=0`) and ran it: the writer emits exactly the claimed shape (`boundVsDefault: null`, 0 scored, 137 excluded) and the suite returns **13/15** — `bound null != NaN` at check 3 (the divide-by-zero the sentence says is gone) and the narrative fold-agreement check firing. No mutation in the harness exercises a degenerate tree, so the claim is unverified and false as published.

**ready-with-fixes** — findings 1 and 2 must land before the cover is claimed; both patches are verified not to disturb the 29/29.
