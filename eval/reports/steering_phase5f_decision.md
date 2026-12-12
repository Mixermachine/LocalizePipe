# Steering round phase5f — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 6 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 10/264 rows flip (3.8 %), floor 5.00 rows, pairs 6

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_MEAN | ckb | translategemma-12b | 18 | 39 | -21 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A_MEAN | cv | translategemma-12b | 18 | 15 | 3 | 5 | 0.4531 | 0.3918 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise |
| A_MEAN | ji | translategemma-12b | 16 | 16 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_MEAN | mg | translategemma-12b | 18 | 15 | 3 | 5 | 0.375 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_MEAN | mi | translategemma-12b | 19 | 20 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A_MEAN | se | translategemma-12b | 19 | 21 | -2 | 5 | 0.5 | 0.00293 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |

Accepted cells: none
