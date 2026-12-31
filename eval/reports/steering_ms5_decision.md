# Steering round ms5 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 24 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 3/88 rows flip (3.4 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 12/220 rows flip (5.5 %), floor 5.00 rows, pairs 5

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | iu | index-translate-9b | 36 | 36 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | iu | translategemma-12b | 17 | 18 | -1 | 5 | 1 | 0.8278 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | iu-Cans | index-translate-9b | 33 | 37 | -4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1a | iu-Cans | translategemma-12b | 16 | 21 | -5 | 5 | 0.0625 | 0.2927 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | ku | index-translate-9b | 8 | 6 | 2 | 5 | 0.625 | 1 | no | dropHalf, aboveFloor, significant, codeTotalsNotUp |
| T1a | ku | translategemma-12b | 17 | 15 | 2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | ku-Latn | index-translate-9b | 6 | 7 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ku-Latn | translategemma-12b | 14 | 18 | -4 | 5 | 0.125 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | iu | index-translate-9b | 36 | 34 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | iu | translategemma-12b | 17 | 18 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | iu-Cans | index-translate-9b | 33 | 41 | -8 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | iu-Cans | translategemma-12b | 16 | 18 | -2 | 5 | 0.625 | 0.6486 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | ku | index-translate-9b | 8 | 5 | 3 | 5 | 0.25 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1b | ku | translategemma-12b | 17 | 16 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| T1b | ku-Latn | index-translate-9b | 6 | 10 | -4 | 5 | 0.2891 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ku-Latn | translategemma-12b | 14 | 16 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | iu | index-translate-9b | 36 | 36 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp, evaluable |
| T1c | iu | translategemma-12b | 17 | 22 | -5 | 5 | 0.0625 | 0.08203 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | iu-Cans | index-translate-9b | 33 | 36 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | iu-Cans | translategemma-12b | 16 | 15 | 1 | 5 | 1 | 0.2927 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | ku | index-translate-9b | 8 | 4 | 4 | 5 | 0.125 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | ku | translategemma-12b | 17 | 18 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | ku-Latn | index-translate-9b | 6 | 7 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | ku-Latn | translategemma-12b | 14 | 19 | -5 | 5 | 0.1797 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |

Accepted cells: none
