# Steering round phase5e — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 10 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 10/176 rows flip (5.7 %), floor 5.00 rows, pairs 4
- noise floor translategemma-12b: 6/88 rows flip (6.8 %), floor 6.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_LANG | ia | index-translate-9b | 12 | 18 | -6 | 5 | 0.1796 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds |
| A_LANG | ji | index-translate-9b | 10 | 3 | 7 | 5 | 0.03906 | 0.07385 | no | significant |
| A_LANG | sd-Deva | translategemma-12b | 19 | 38 | -19 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| A_LANG | yi | index-translate-9b | 11 | 3 | 8 | 5 | 0.007813 | 0.1064 | no | significant, abstentionAndCompensationBothBounds |
| A_MEAN | sn | index-translate-9b | 9 | 11 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: none
