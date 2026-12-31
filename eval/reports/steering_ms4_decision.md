# Steering round ms4 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 24 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 1/132 rows flip (0.8 %), floor 5.00 rows, pairs 3
- noise floor translategemma-12b: 10/220 rows flip (4.5 %), floor 5.00 rows, pairs 5

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | ms | index-translate-9b | 0 | 5 | -5 | 5 | 0.0625 | 0.1719 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ms | translategemma-12b | 3 | 2 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, codeTotalsNotUp |
| T1a | ms-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | ms-Arab | translategemma-12b | 22 | 42 | -20 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | pa | index-translate-9b | 2 | 0 | 2 | 5 | 0.5 | 1 | no | aboveFloor, significant, codeTotalsNotUp |
| T1a | pa | translategemma-12b | 4 | 4 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | pa-Arab | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1a | pa-Arab | translategemma-12b | 10 | 37 | -27 | 5 | 1.118e-7 | 0.000005912 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ms | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1b | ms | translategemma-12b | 3 | 2 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise |
| T1b | ms-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ms-Arab | translategemma-12b | 22 | 43 | -21 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1b | pa | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | pa | translategemma-12b | 4 | 5 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | pa-Arab | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | pa-Arab | translategemma-12b | 10 | 35 | -25 | 5 | 0.000001624 | 0.00001065 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1c | ms | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | ms | translategemma-12b | 3 | 2 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | ms-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ms-Arab | translategemma-12b | 22 | 39 | -17 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | pa | index-translate-9b | 2 | 1 | 1 | 5 | 1 | 1 | no | aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | pa | translategemma-12b | 4 | 5 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | pa-Arab | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | pa-Arab | translategemma-12b | 10 | 38 | -28 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: none
