# Steering round ms1 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 12 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 0/44 rows flip (0.0 %), floor 5.00 rows, pairs 1
- noise floor translategemma-12b: 6/44 rows flip (13.6 %), floor 12.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | ks | index-translate-9b | 38 | 31 | 7 | 5 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ks | translategemma-12b | 19 | 23 | -4 | 12 | 0.4807 | 0.7371 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ks-Deva | index-translate-9b | 41 | 41 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1a | ks-Deva | translategemma-12b | 41 | 36 | 5 | 12 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | ks | index-translate-9b | 38 | 40 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ks | translategemma-12b | 19 | 16 | 3 | 12 | 0.6072 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| T1b | ks-Deva | index-translate-9b | 41 | 41 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ks-Deva | translategemma-12b | 41 | 31 | 10 | 12 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | ks | index-translate-9b | 38 | 40 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | ks | translategemma-12b | 19 | 16 | 3 | 12 | 0.6072 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| T1c | ks-Deva | index-translate-9b | 41 | 40 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1c | ks-Deva | translategemma-12b | 41 | 36 | 5 | 12 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |

Accepted cells: none
