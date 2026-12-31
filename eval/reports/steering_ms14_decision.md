# Steering round ms14 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 54 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 0/220 rows flip (0.0 %), floor 5.00 rows, pairs 5
- noise floor translategemma-12b: 17/264 rows flip (6.4 %), floor 5.67 rows, pairs 6

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | iu-Latn | index-translate-9b | 36 | 37 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1a | iu-Latn | translategemma-12b | 27 | 20 | 7 | 5.667 | 0.03906 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ku-Arab | index-translate-9b | 39 | 42 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| T1a | ku-Arab | translategemma-12b | 21 | 22 | -1 | 5.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | ku-Cyrl | index-translate-9b | 43 | 40 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ku-Cyrl | translategemma-12b | 36 | 36 | 0 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | ku-Yezi | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | ku-Yezi | translategemma-12b | 39 | 37 | 2 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | tk-Cyrl | index-translate-9b | 35 | 38 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | tk-Cyrl | translategemma-12b | 36 | 13 | 23 | 5.667 | null | 1 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | uz-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | uz-Arab | translategemma-12b | 43 | 40 | 3 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | uz-Cyrl | index-translate-9b | 5 | 6 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | uz-Cyrl | translategemma-12b | 21 | 10 | 11 | 5.667 | 0.007385 | 1 | no | significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | zh | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1a | zh | translategemma-12b | 1 | 2 | -1 | 5.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |
| T1a | zh-Hant | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant |
| T1a | zh-Hant | translategemma-12b | 7 | 3 | 4 | 5.667 | 0.2188 | 1 | no | aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1b | iu-Latn | index-translate-9b | 36 | 37 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1b | iu-Latn | translategemma-12b | 27 | 19 | 8 | 5.667 | 0.007813 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ku-Arab | index-translate-9b | 39 | 36 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ku-Arab | translategemma-12b | 21 | 22 | -1 | 5.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ku-Cyrl | index-translate-9b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ku-Cyrl | translategemma-12b | 36 | 32 | 4 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | ku-Yezi | index-translate-9b | 44 | 41 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ku-Yezi | translategemma-12b | 39 | 40 | -1 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | tk-Cyrl | index-translate-9b | 35 | 35 | 0 | 5 | 1 | 0.004751 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | tk-Cyrl | translategemma-12b | 36 | 18 | 18 | 5.667 | null | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | uz-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | uz-Arab | translategemma-12b | 43 | 42 | 1 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | uz-Cyrl | index-translate-9b | 5 | 6 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease |
| T1b | uz-Cyrl | translategemma-12b | 21 | 7 | 14 | 5.667 | 0.001312 | 1 | no | significant, secondaryCodesDoNotRise |
| T1b | zh | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1b | zh | translategemma-12b | 1 | 0 | 1 | 5.667 | 1 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1b | zh-Hant | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls |
| T1b | zh-Hant | translategemma-12b | 7 | 2 | 5 | 5.667 | 0.125 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | iu-Latn | index-translate-9b | 36 | 36 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp, evaluable |
| T1c | iu-Latn | translategemma-12b | 27 | 24 | 3 | 5.667 | 0.25 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | ku-Arab | index-translate-9b | 39 | 39 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | ku-Arab | translategemma-12b | 21 | 26 | -5 | 5.667 | 0.2668 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | ku-Cyrl | index-translate-9b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ku-Cyrl | translategemma-12b | 36 | 26 | 10 | 5.667 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | ku-Yezi | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ku-Yezi | translategemma-12b | 39 | 21 | 18 | 5.667 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable |
| T1c | tk-Cyrl | index-translate-9b | 35 | 32 | 3 | 5 | 0.375 | 0.08023 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | tk-Cyrl | translategemma-12b | 36 | 37 | -1 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | uz-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | uz-Arab | translategemma-12b | 43 | 41 | 2 | 5.667 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | uz-Cyrl | index-translate-9b | 5 | 5 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | uz-Cyrl | translategemma-12b | 21 | 21 | 0 | 5.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | zh | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | zh | translategemma-12b | 1 | 1 | 0 | 5.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1c | zh-Hant | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant |
| T1c | zh-Hant | translategemma-12b | 7 | 2 | 5 | 5.667 | 0.125 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds |

Accepted cells: none
