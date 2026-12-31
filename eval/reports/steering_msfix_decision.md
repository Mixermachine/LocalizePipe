# Steering round msfix — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 24 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 2/132 rows flip (1.5 %), floor 5.00 rows, pairs 3
- noise floor translategemma-12b: 12/176 rows flip (6.8 %), floor 6.00 rows, pairs 4

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | ku-Latn | index-translate-9b | 5 | 6 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease |
| T1a | ku-Latn | translategemma-12b | 15 | 18 | -3 | 6 | 0.25 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | sd-Deva | index-translate-9b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | sd-Deva | translategemma-12b | 24 | 17 | 7 | 6 | 0.1185 | 1 | no | dropHalf, significant, codeTotalsNotUp |
| T1a | tk-Latn | index-translate-9b | 3 | 3 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | tk-Latn | translategemma-12b | 16 | 13 | 3 | 6 | 0.4531 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | uz | index-translate-9b | 5 | 8 | -3 | 5 | 0.4531 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | uz | translategemma-12b | 4 | 10 | -6 | 6 | 0.03125 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | ku-Latn | index-translate-9b | 5 | 10 | -5 | 5 | 0.1797 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | ku-Latn | translategemma-12b | 15 | 17 | -2 | 6 | 0.625 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | sd-Deva | index-translate-9b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | sd-Deva | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1b | tk-Latn | index-translate-9b | 3 | 4 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| T1b | tk-Latn | translategemma-12b | 16 | 13 | 3 | 6 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | uz | index-translate-9b | 5 | 5 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds |
| T1b | uz | translategemma-12b | 4 | 8 | -4 | 6 | 0.2891 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease |
| T1c | ku-Latn | index-translate-9b | 5 | 10 | -5 | 5 | 0.2266 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |
| T1c | ku-Latn | translategemma-12b | 15 | 18 | -3 | 6 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1c | sd-Deva | index-translate-9b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | sd-Deva | translategemma-12b | 24 | 36 | -12 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | tk-Latn | index-translate-9b | 3 | 5 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1c | tk-Latn | translategemma-12b | 16 | 12 | 4 | 6 | 0.3438 | 1 | no | dropHalf, aboveFloor, significant |
| T1c | uz | index-translate-9b | 5 | 6 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1c | uz | translategemma-12b | 4 | 3 | 1 | 6 | 1 | 1 | no | dropHalf, aboveFloor, significant |

Accepted cells: none
