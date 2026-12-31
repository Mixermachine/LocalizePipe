# Steering round ms2 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 30 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 5/132 rows flip (3.8 %), floor 5.00 rows, pairs 3
- noise floor translategemma-12b: 8/176 rows flip (4.5 %), floor 5.00 rows, pairs 4

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | sd | index-translate-9b | 4 | 6 | -2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | sd | translategemma-12b | 10 | 15 | -5 | 5 | 0.2266 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | sd-Arab | index-translate-9b | 5 | 6 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | sd-Arab | translategemma-12b | 11 | 12 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | sd-Deva | index-translate-9b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | sd-Deva | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1a | sd-Khoj | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1a | sd-Khoj | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1a | sd-Sind | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1a | sd-Sind | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | sd | index-translate-9b | 4 | 5 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | sd | translategemma-12b | 10 | 9 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1b | sd-Arab | index-translate-9b | 5 | 5 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | sd-Arab | translategemma-12b | 11 | 14 | -3 | 5 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | sd-Deva | index-translate-9b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | sd-Deva | translategemma-12b | 21 | 20 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | sd-Khoj | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | sd-Khoj | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | sd-Sind | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | sd-Sind | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | sd | index-translate-9b | 4 | 4 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | sd | translategemma-12b | 10 | 7 | 3 | 5 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1c | sd-Arab | index-translate-9b | 5 | 4 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | sd-Arab | translategemma-12b | 11 | 12 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | sd-Deva | index-translate-9b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, gate7 |
| T1c | sd-Deva | translategemma-12b | 21 | 36 | -15 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 |
| T1c | sd-Khoj | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | sd-Khoj | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | sd-Sind | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | sd-Sind | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |

Accepted cells: none
