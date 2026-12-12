# Steering round ms12 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 42 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 0/44 rows flip (0.0 %), floor 5.00 rows, pairs 1
- noise floor translategemma-12b: 1/44 rows flip (2.3 %), floor 5.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | pi | index-translate-9b | 44 | 42 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | pi | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1a | pi-Deva | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1a | pi-Deva | translategemma-12b | 36 | 24 | 12 | 5 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable |
| T1a | pi-Mymr | index-translate-9b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| T1a | pi-Mymr | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1a | pi-Sinh | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| T1a | pi-Sinh | translategemma-12b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1a | pi-Thai | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1a | pi-Thai | translategemma-12b | 44 | 36 | 8 | 5 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | unr-Beng | index-translate-9b | 41 | 42 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| T1a | unr-Beng | translategemma-12b | 42 | 41 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | unr-Deva | index-translate-9b | 41 | 42 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| T1a | unr-Deva | translategemma-12b | 37 | 13 | 24 | 5 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | pi | index-translate-9b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | pi | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | pi-Deva | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1b | pi-Deva | translategemma-12b | 36 | 28 | 8 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable |
| T1b | pi-Mymr | index-translate-9b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | pi-Mymr | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1b | pi-Sinh | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| T1b | pi-Sinh | translategemma-12b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable |
| T1b | pi-Thai | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| T1b | pi-Thai | translategemma-12b | 44 | 34 | 10 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | unr-Beng | index-translate-9b | 41 | 42 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| T1b | unr-Beng | translategemma-12b | 42 | 38 | 4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | unr-Deva | index-translate-9b | 41 | 40 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | unr-Deva | translategemma-12b | 37 | 19 | 18 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | pi | index-translate-9b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | pi | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | pi-Deva | index-translate-9b | 44 | 42 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | pi-Deva | translategemma-12b | 36 | 35 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable |
| T1c | pi-Mymr | index-translate-9b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| T1c | pi-Mymr | translategemma-12b | 36 | 39 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp, evaluable |
| T1c | pi-Sinh | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| T1c | pi-Sinh | translategemma-12b | 42 | 41 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable |
| T1c | pi-Thai | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| T1c | pi-Thai | translategemma-12b | 44 | 41 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | unr-Beng | index-translate-9b | 41 | 40 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | unr-Beng | translategemma-12b | 42 | 38 | 4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | unr-Deva | index-translate-9b | 41 | 40 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | unr-Deva | translategemma-12b | 37 | 22 | 15 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: none
