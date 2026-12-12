# Steering round phase5a — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 32 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 18/352 rows flip (5.1 %), floor 5.00 rows, pairs 8
- noise floor translategemma-12b: 23/352 rows flip (6.5 %), floor 5.75 rows, pairs 8

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_LANG | an | index-translate-9b | 22 | 12 | 10 | 5 | 0.02127 | 1 | no | dropHalf, significant |
| A_LANG | an | translategemma-12b | 6 | 3 | 3 | 5.75 | 0.375 | 1 | no | aboveFloor, significant |
| A_LANG | bh | index-translate-9b | 25 | 28 | -3 | 5 | 0.4531 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| A_LANG | bh | translategemma-12b | 12 | 31 | -19 | 5.75 | 0.00006604 | 0.00576 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| A_LANG | bo | index-translate-9b | 12 | 12 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A_LANG | bo | translategemma-12b | 22 | 20 | 2 | 5.75 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A_LANG | dz | index-translate-9b | 17 | 19 | -2 | 5 | 0.7266 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| A_LANG | dz | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| A_LANG | io | index-translate-9b | 32 | 32 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_LANG | io | translategemma-12b | 11 | 11 | 0 | 5.75 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_LANG | nr | index-translate-9b | 31 | 39 | -8 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A_LANG | nr | translategemma-12b | 13 | 18 | -5 | 5.75 | 0.3018 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A_LANG | os | index-translate-9b | 13 | 13 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| A_LANG | os | translategemma-12b | 18 | 18 | 0 | 5.75 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A_LANG | rn | index-translate-9b | 7 | 8 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |
| A_LANG | rn | translategemma-12b | 23 | 18 | 5 | 5.75 | 0.125 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A_MEAN | an | index-translate-9b | 22 | 20 | 2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A_MEAN | an | translategemma-12b | 6 | 3 | 3 | 5.75 | 0.25 | 1 | no | aboveFloor, significant |
| A_MEAN | bh | index-translate-9b | 25 | 20 | 5 | 5 | 0.2668 | 0.8956 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_MEAN | bh | translategemma-12b | 12 | 14 | -2 | 5.75 | 0.7539 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |
| A_MEAN | bo | index-translate-9b | 12 | 10 | 2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| A_MEAN | bo | translategemma-12b | 22 | 23 | -1 | 5.75 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| A_MEAN | dz | index-translate-9b | 17 | 22 | -5 | 5 | 0.2668 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| A_MEAN | dz | translategemma-12b | 22 | 18 | 4 | 5.75 | 0.2891 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| A_MEAN | io | index-translate-9b | 32 | 31 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A_MEAN | io | translategemma-12b | 11 | 6 | 5 | 5.75 | 0.2266 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A_MEAN | nr | index-translate-9b | 31 | 36 | -5 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| A_MEAN | nr | translategemma-12b | 13 | 17 | -4 | 5.75 | 0.3438 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| A_MEAN | os | index-translate-9b | 13 | 7 | 6 | 5 | 0.07031 | 0.7981 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_MEAN | os | translategemma-12b | 18 | 18 | 0 | 5.75 | 1 | 0.6594 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A_MEAN | rn | index-translate-9b | 7 | 8 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease |
| A_MEAN | rn | translategemma-12b | 23 | 19 | 4 | 5.75 | 0.125 | 1 | no | dropHalf, aboveFloor, significant |

Accepted cells: none
