## Verification performed (nothing modified; read-only replication over `eval/runs/regen-2026-12-04/verdicts_v3`, scratch only in `%TEMP%`)

**(a) Symmetry — yes, in the compute path.** Both folds iterate the same 137 instrument‑pure languages with a `translategemma-12b` cell, build their candidate list with the identical `score()` predicate (null ⇒ missing or `language_failure`), apply `perHalfMargin = ceil(2/2) = 1`, and keep the default unless `ranked[1] − ranked[0] ≥ 1`. Replaying both folds independently gives the *same* scored set (129) and the *same* 8 exclusions (`bjn-Arab, bm-Nkoo, hoc-Wara, ii, iu-Latn, ks, ks-Deva, lif-Limb`); the one structural difference (fold 1 carries `languageFailure` in the candidate tuple, fold 2 does not) is inert because failed cells yield `flags.size === 0`. All 461 compared cells have exactly 44 rows, so both halves are always 22 rows. No asymmetry biases the numbers.

**(b) Separate reporting is right.** The folds share the same 129 languages and disjoint halves, so they are paired, not independent; adding them (176+166=342) would count 129 languages twice and 125 "routes" that are not 129 distinct decisions. What is missing is the caveat and the honest aggregate.

**(c) Reproduce exactly**, per language, not just in aggregate: fold1 129 scored / 8 excluded / 75 routed / 53 better / 6 worse / 16 tied / +189 −13 = **+176** (0 mismatches against `validated.rows`); fold2 129 / 50 / 42 / 3 / **+171 −5 = +166** (129 = 137 − 8, consistent).

## Findings

**1. [Medium] Fold 2 silently drops its exclusion accounting, so the two folds are reported on asymmetric footing.**
Fold 1 emits `languagesExcluded` plus `excluded: [{tag, gap, reason}]` and the markdown prints the 8 languages; the swap loop just `continue`s. The sets coincide *today* (verified by set equality), but nothing in the artifact lets a reviewer confirm that, and a cell that later gains partial row failures would shrink fold 2's scored set invisibly — at which point ×176 vs +166 would be over different denominators. Mirror `languagesScored/languagesExcluded/excluded` in `validatedSwap`.

**2. [Medium] The fold‑2 line does not sum and carries a strictly smaller evidence set than fold 1.**
The markdown reads `129 scored · 50 routed · 42 better · 3 worse · net 166`: 42+3=45, leaving 5 routed ties unstated (`tied` is not in `swapSummary`, though fold 1 prints 16). Fold 2 also omits `grossRemoved/lost` (+171/−5) and the exact sign test, which is overwhelming and one line of code away (42 vs 3, p ≈ 8.7e‑10). Two folds presented side by side should expose the same fields.

**3. [Medium] The swap is framed as corroboration, but the agreement is aggregate-only, and the folds must not be added.**
Of the 96 languages routed by either fold only 40 are routed by both (35 fold‑1 only, 10 fold‑2 only); the same family is chosen in 70/129; per-language deltas across the halves correlate r ≈ 0.12 (sd 2.47 vs 2.41). +176 vs +166 is a stable *total*, not stable per-language routing, and `validatedSwap`'s name plus "a single split can be lucky; the swap is free" reads as if it validated the choices. State: folds are paired and complementary (22 rows each, disjoint), not additive — if a single number is wanted, the honest one is 342 rows-halves / 129 languages = **171, i.e. +1.33 criticals per language over the full 44 rows**, not 176+166.

**4. [Low] Markdown details.** `Second fold (select on odd rows, score on even rows (2nd fold))` — nested parentheses from re-wrapping `swapSummary.method`. The "22 of 44" sentence appears once, *after* the fold‑2 line, so it is ambiguous whether it covers fold 1 (it does, for both — verified), and the "129 languages scored, 8 excluded" statement plus the `## Held-out estimate` heading are fold‑1‑scoped while fold 2 gets a single sentence with no coverage statement.

**5. [Low] `validatedSwap` persists a summary only, so fold 2 is not self-auditing.** There is no `rows` array and no `tied`; the published +166 can only be re-derived by re-running the writer over `verdicts_v3` (as I did). Add the per-language `{tag, chosen, routed, chosenEven, defaultEven, delta}` rows — the same shape `validated` already stores, which is what made fold 1 checkable.

**ready-with-fixes**
