# Steering round ms6 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 24 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 5/220 rows flip (2.3 %), floor 5.00 rows, pairs 5
- noise floor translategemma-12b: 9/220 rows flip (4.1 %), floor 5.00 rows, pairs 5

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | tk | index-translate-9b | 5 | 7 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease |
| T1a | tk | translategemma-12b | 12 | 15 | -3 | 5 | 0.5488 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | tk-Latn | index-translate-9b | 3 | 4 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, gate7 |
| T1a | tk-Latn | translategemma-12b | 14 | 15 | -1 | 5 | 1 | 0.4056 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, gate7 |
| T1a | uz | index-translate-9b | 4 | 7 | -3 | 5 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | uz | translategemma-12b | 6 | 9 | -3 | 5 | 0.375 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |
| T1a | uz-Latn | index-translate-9b | 9 | 6 | 3 | 5 | 0.25 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise |
| T1a | uz-Latn | translategemma-12b | 8 | 6 | 2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant |
| T1b | tk | index-translate-9b | 5 | 4 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | tk | translategemma-12b | 12 | 14 | -2 | 5 | 0.7266 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | tk-Latn | index-translate-9b | 3 | 4 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, gate7 |
| T1b | tk-Latn | translategemma-12b | 14 | 13 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp, gate7 |
| T1b | uz | index-translate-9b | 4 | 5 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | uz | translategemma-12b | 6 | 6 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant |
| T1b | uz-Latn | index-translate-9b | 9 | 5 | 4 | 5 | 0.125 | 1 | no | dropHalf, aboveFloor, significant |
| T1b | uz-Latn | translategemma-12b | 8 | 7 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant |
| T1c | tk | index-translate-9b | 5 | 6 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1c | tk | translategemma-12b | 12 | 10 | 2 | 5 | 0.7266 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1c | tk-Latn | index-translate-9b | 3 | 5 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, gate7 |
| T1c | tk-Latn | translategemma-12b | 14 | 16 | -2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, gate7 |
| T1c | uz | index-translate-9b | 4 | 5 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, gate7 |
| T1c | uz | translategemma-12b | 6 | 5 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, gate7 |
| T1c | uz-Latn | index-translate-9b | 9 | 5 | 4 | 5 | 0.125 | 1 | no | dropHalf, aboveFloor, significant, codeTotalsNotUp |
| T1c | uz-Latn | translategemma-12b | 8 | 7 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |

Accepted cells: none
