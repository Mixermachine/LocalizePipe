# Steering round ms3 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 36 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 12/220 rows flip (5.5 %), floor 5.00 rows, pairs 5
- noise floor translategemma-12b: 15/308 rows flip (4.9 %), floor 5.00 rows, pairs 7

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | bm | index-translate-9b | 21 | 18 | 3 | 5 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| T1a | bm | translategemma-12b | 27 | 23 | 4 | 5 | 0.3438 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1a | bm-Latn | index-translate-9b | 35 | 37 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1a | bm-Latn | translategemma-12b | 26 | 18 | 8 | 5 | 0.007813 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | bm-Nkoo | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | bm-Nkoo | translategemma-12b | 39 | 37 | 2 | 5 | 0.7539 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | sr | index-translate-9b | 0 | 2 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | sr | translategemma-12b | 2 | 2 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1a | sr-Cyrl | index-translate-9b | 1 | 3 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | sr-Cyrl | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | sr-Latn | index-translate-9b | 0 | 1 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | sr-Latn | translategemma-12b | 2 | 3 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | bm | index-translate-9b | 21 | 36 | -15 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1b | bm | translategemma-12b | 27 | 19 | 8 | 5 | 0.02148 | 1 | no | dropHalf, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | bm-Latn | index-translate-9b | 35 | 36 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | bm-Latn | translategemma-12b | 26 | 19 | 7 | 5 | 0.03906 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | bm-Nkoo | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | bm-Nkoo | translategemma-12b | 39 | 39 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | sr | index-translate-9b | 0 | 1 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | sr | translategemma-12b | 2 | 4 | -2 | 5 | 0.625 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | sr-Cyrl | index-translate-9b | 1 | 3 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | sr-Cyrl | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease |
| T1b | sr-Latn | index-translate-9b | 0 | 1 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | sr-Latn | translategemma-12b | 2 | 3 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | bm | index-translate-9b | 21 | 19 | 2 | 5 | 0.7266 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| T1c | bm | translategemma-12b | 27 | 22 | 5 | 5 | 0.0625 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1c | bm-Latn | index-translate-9b | 35 | 28 | 7 | 5 | 0.03906 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | bm-Latn | translategemma-12b | 26 | 22 | 4 | 5 | 0.125 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | bm-Nkoo | index-translate-9b | 44 | 41 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | bm-Nkoo | translategemma-12b | 39 | 28 | 11 | 5 | 0.0009766 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | sr | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant |
| T1c | sr | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | sr-Cyrl | index-translate-9b | 1 | 3 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1c | sr-Cyrl | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1c | sr-Latn | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | sr-Latn | translategemma-12b | 2 | 0 | 2 | 5 | 0.5 | 1 | no | aboveFloor, significant |

Accepted cells: none
