# Steering round ms13 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 36 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 9/176 rows flip (5.1 %), floor 5.00 rows, pairs 4
- noise floor translategemma-12b: 20/264 rows flip (7.6 %), floor 6.67 rows, pairs 6

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | ber-Latn | index-translate-9b | 27 | 36 | -9 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | ber-Latn | translategemma-12b | 25 | 19 | 6 | 6.667 | 0.03125 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ber-Tfng | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1a | ber-Tfng | translategemma-12b | 13 | 16 | -3 | 6.667 | 0.25 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | bjn-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | bjn-Arab | translategemma-12b | 40 | 19 | 21 | 6.667 | null | 1 | no | significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | bjn-Latn | index-translate-9b | 37 | 36 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | bjn-Latn | translategemma-12b | 25 | 13 | 12 | 6.667 | 0.007538 | 1 | no | dropHalf, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | cnr | index-translate-9b | 2 | 8 | -6 | 5 | 0.03125 | 0.1196 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | cnr | translategemma-12b | 0 | 1 | -1 | 6.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | cnr-Latn | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | cnr-Latn | translategemma-12b | 2 | 2 | 0 | 6.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ber-Latn | index-translate-9b | 27 | 21 | 6 | 5 | 0.1094 | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | ber-Latn | translategemma-12b | 25 | 21 | 4 | 6.667 | 0.2188 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | ber-Tfng | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | ber-Tfng | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1b | bjn-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | bjn-Arab | translategemma-12b | 40 | 16 | 24 | 6.667 | null | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | bjn-Latn | index-translate-9b | 37 | 38 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | bjn-Latn | translategemma-12b | 25 | 8 | 17 | 6.667 | 0.0002213 | 1 | no | significant, codeTotalsNotUp |
| T1b | cnr | index-translate-9b | 2 | 7 | -5 | 5 | 0.0625 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | cnr | translategemma-12b | 0 | 1 | -1 | 6.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | cnr-Latn | index-translate-9b | 0 | 8 | -8 | 5 | 0.007813 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | cnr-Latn | translategemma-12b | 2 | 3 | -1 | 6.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | ber-Latn | index-translate-9b | 27 | 37 | -10 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1c | ber-Latn | translategemma-12b | 25 | 19 | 6 | 6.667 | 0.03125 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | ber-Tfng | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | ber-Tfng | translategemma-12b | 13 | 22 | -9 | 6.667 | 0.01172 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | bjn-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | bjn-Arab | translategemma-12b | 40 | 23 | 17 | 6.667 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | bjn-Latn | index-translate-9b | 37 | 38 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | bjn-Latn | translategemma-12b | 25 | 9 | 16 | 6.667 | 0.000145 | 0.003167 | no | significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | cnr | index-translate-9b | 2 | 4 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |
| T1c | cnr | translategemma-12b | 0 | 0 | 0 | 6.667 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | cnr-Latn | index-translate-9b | 0 | 9 | -9 | 5 | 0.003906 | 0.4399 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | cnr-Latn | translategemma-12b | 2 | 1 | 1 | 6.667 | 1 | 1 | no | aboveFloor, significant, targetedFalls, codeTotalsNotUp |

Accepted cells: none
