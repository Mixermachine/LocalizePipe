# Routing opportunity — measured from `regen-2026-12-04`

Generated 2026-12-06T11:14:32.759Z. No new translation, no new judgement. Judge-sourced criticals only.

**This is an estimate, not an achieved result.** Two numbers appear: an upper bound and a held-out estimate. The bound is optimistic by construction; the estimate is what routing would plausibly deliver.

## Upper bound, against the deployed default

Instrument-pure languages with a `translategemma-12b` cell: **137** of 230.
Critical rows under the default: **1657**; under each language's best family: **1051**.
Upper bound on removed criticals: **36.6 %** (best family chosen on the same rows it is scored on).

Mixed-instrument languages, excluded from every figure above: **91** (ab, bo, ch, cnr, co, cr, crh-Latn, cs, …). A family win across two instrument hashes cannot be differenced.

Languages with a single family, no comparison possible: **0** (none).

Languages without a `translategemma-12b` cell: **2** (fj, pi).

## Held-out estimate

Method: select the best family on even-numbered rows (margin 1 per half), keep translategemma-12b unless decisive, score on odd-numbered rows. Conditional on both the default and the chosen cell are row-scored — **129 languages scored, 8 excluded** (listed below).

The two folds are paired halves of the same languages: fold 1 selects on even rows and scores on odd, fold 2 the reverse. **They must never be added** — that would count each language twice. Each fold scores 22 of the 44 rows.

| fold | scored | excluded | routed | better | worse | tied | removed | lost | net | sign test |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 (even→odd) | 129 | 8 | 75 | 53 | 6 | 16 | +189 | -13 | **176** | 53 vs 6, p = 1.75e-10 |
| 2 (odd→even) | 129 | 8 | 50 | 42 | 3 | 5 | +171 | -5 | **166** | 42 vs 3, p = 8.65e-10 |

Joint reading over the 129 languages both folds scored, per language's full 44 rows: **1.33 criticals removed per language**. The folds agree on the total, not on the individual choices — 85 languages are routed by either fold, only 40 by both, and the same family is chosen in 70 of 129. A stable total with unstable per-language choices is a reason to expect a real effect and a reason not to ship a per-language table from this data: the table is **not shippable** on this evidence.

Excluded because a cell cannot be split into halves (8 in fold 1, 8 in fold 2). The reason is shown per fold where the two differ:

- iu-Latn (gap 11) — fold 1: fewer than two row-scored families; fold 2: fewer than two row-scored families
- hoc-Wara (gap 10) — fold 1: default family failed outright (one synthetic row, cannot split); fold 2: fewer than two row-scored families
- ks (gap 10) — fold 1: fewer than two row-scored families; fold 2: fewer than two row-scored families
- bjn-Arab (gap 6) — fold 1: default family failed outright (one synthetic row, cannot split); fold 2: fewer than two row-scored families
- bm-Nkoo (gap 5) — fold 1: fewer than two row-scored families; fold 2: fewer than two row-scored families
- ks-Deva (gap 4) — fold 1: default family failed outright (one synthetic row, cannot split); fold 2: fewer than two row-scored families
- lif-Limb (gap 2) — fold 1: fewer than two row-scored families; fold 2: fewer than two row-scored families
- ii (gap 0) — fold 1: default family failed outright (one synthetic row, cannot split); fold 2: fewer than two row-scored families

## Ranked languages (top 40 of 137 by gap)

| language | instrument | best family | best J | runner-up J | default J | gap | decisive |
|---|---|---|---|---|---|---|---|
| aa | 4916a343 | translategemma-27b | 12 | 32 | 32 | 20 | yes |
| pa-Arab | 4916a343 | translategemma-12b | 9 | 27 | 9 | 18 | yes |
| ae | 4916a343 | translategemma-27b | 18 | 33 | 33 | 15 | yes |
| kv | 4916a343 | translategemma-27b | 21 | 34 | 34 | 13 | yes |
| iu-Latn | 4916a343 | translategemma-12b | 19 | 30 | 19 | 11 | yes |
| ms-Arab | 4916a343 | translategemma-27b | 7 | 18 | 18 | 11 | yes |
| hoc-Wara | 4916a343 | index-translate-9b | 24 | 34 | 44 | 10 | yes |
| kj | 4916a343 | translategemma-27b | 12 | 22 | 22 | 10 | yes |
| ks | 4916a343 | translategemma-12b | 20 | 30 | 20 | 10 | yes |
| rhg-Latn | 4916a343 | translategemma-27b | 9 | 19 | 19 | 10 | yes |
| ccp-Latn | 4916a343 | translategemma-27b | 10 | 19 | 22 | 9 | yes |
| ie | 4916a343 | translategemma-27b | 3 | 12 | 15 | 9 | yes |
| grt-Latn | 4916a343 | translategemma-27b | 14 | 22 | 22 | 8 | yes |
| kg | 4916a343 | index-translate-35b | 21 | 29 | 36 | 8 | yes |
| bh | 4916a343 | translategemma-27b | 3 | 10 | 10 | 7 | yes |
| nd | 4916a343 | index-translate-35b | 5 | 12 | 12 | 7 | yes |
| ay | 4916a343 | translategemma-27b | 20 | 26 | 26 | 6 | yes |
| bjn-Arab | 4916a343 | translategemma-12b | 36 | 42 | 36 | 6 | no |
| lg | 4916a343 | translategemma-27b | 16 | 22 | 22 | 6 | yes |
| bm-Nkoo | 4916a343 | translategemma-12b | 39 | 44 | 39 | 5 | yes |
| ce | 4916a343 | translategemma-27b | 20 | 25 | 25 | 5 | yes |
| fa-AF | 4916a343 | translategemma-27b | 0 | 5 | 5 | 5 | yes |
| iu-Cans | 4916a343 | translategemma-12b | 16 | 21 | 16 | 5 | yes |
| ji | 4916a343 | index-translate-35b | 3 | 8 | 14 | 5 | yes |
| ng | 4916a343 | translategemma-12b | 15 | 20 | 15 | 5 | yes |
| ba | 4916a343 | index-translate-35b | 1 | 5 | 12 | 4 | yes |
| ber-Latn | 4916a343 | translategemma-12b | 16 | 20 | 16 | 4 | yes |
| bjn-Latn | 4916a343 | translategemma-12b | 23 | 27 | 23 | 4 | yes |
| gv | 4916a343 | translategemma-27b | 16 | 20 | 20 | 4 | yes |
| ho | 4916a343 | translategemma-12b | 21 | 25 | 21 | 4 | yes |
| io | 4916a343 | translategemma-27b | 5 | 9 | 9 | 4 | yes |
| is | 4916a343 | index-translate-9b | 1 | 5 | 6 | 4 | yes |
| ks-Deva | 4916a343 | translategemma-12b | 34 | 38 | 34 | 4 | no |
| kw | 4916a343 | translategemma-27b | 14 | 18 | 18 | 4 | yes |
| na | 4916a343 | translategemma-12b | 11 | 15 | 11 | 4 | yes |
| an | 4916a343 | translategemma-27b | 2 | 5 | 5 | 3 | yes |
| bm-Latn | 4916a343 | translategemma-27b | 21 | 24 | 24 | 3 | yes |
| fo | 4916a343 | index-translate-35b | 2 | 5 | 9 | 3 | yes |
| iu | 4916a343 | translategemma-12b | 18 | 21 | 18 | 3 | yes |
| jv | 4916a343 | index-translate-35b | 1 | 4 | 6 | 3 | yes |

`decisive` means the best family beats the runner-up by at least the margin and the best cell is not a failed cell. `cleanUnderPostHocBest` (a best-of-four statistic, not an outcome any deployment achieves) counts 38 languages.

## Excluded from the held-out estimate (8)

| language | gap | reason |
|---|---|---|
| iu-Latn | 11 | fewer than two row-scored families |
| hoc-Wara | 10 | default family failed outright (one synthetic row, cannot split) |
| ks | 10 | fewer than two row-scored families |
| bjn-Arab | 6 | default family failed outright (one synthetic row, cannot split) |
| bm-Nkoo | 5 | fewer than two row-scored families |
| ks-Deva | 4 | default family failed outright (one synthetic row, cannot split) |
| lif-Limb | 2 | fewer than two row-scored families |
| ii | 0 | default family failed outright (one synthetic row, cannot split) |
