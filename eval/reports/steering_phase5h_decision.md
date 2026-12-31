# Steering round phase5h — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 12 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 15/264 rows flip (5.7 %), floor 5.00 rows, pairs 6

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_ROLE | ku-Latn | translategemma-12b | 15 | 17 | -2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| A_ROLE | or | translategemma-12b | 15 | 10 | 5 | 5 | 0.1797 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| B_UI | ga | translategemma-12b | 14 | 15 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| B_UI | st | translategemma-12b | 17 | 17 | 0 | 5 | 1 | 0.4688 | no | dropHalf, aboveFloor, significant, targetedFalls |
| B_UI | tk | translategemma-12b | 12 | 17 | -5 | 5 | 0.2266 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| B_UI | xh | translategemma-12b | 15 | 14 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: none
