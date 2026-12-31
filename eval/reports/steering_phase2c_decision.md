# Steering round phase2c — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 48 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 17/220 rows flip (7.7 %), floor 6.80 rows, pairs 5
- noise floor translategemma-27b: 5/44 rows flip (11.4 %), floor 10.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | 40 | 30 | 10 | 6.8 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-12b | 35 | 28 | 7 | 6.8 | 0.03906 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise |
| A1 | ho | translategemma-12b | 20 | 18 | 2 | 6.8 | 0.7905 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A1 | hoc-Wara | translategemma-12b | 44 | 36 | 8 | 6.8 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | kg | translategemma-12b | 31 | 20 | 11 | 6.8 | 0.01273 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-12b | 42 | 36 | 6 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-12b | 28 | 14 | 14 | 6.8 | 0.004344 | 0.2455 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A1 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |
| A45 | bjn-Arab | translategemma-12b | 40 | 41 | -1 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| A45 | bm-Nkoo | translategemma-12b | 35 | 32 | 3 | 6.8 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A45 | ho | translategemma-12b | 20 | 36 | -16 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| A45 | hoc-Wara | translategemma-12b | 44 | 41 | 3 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A45 | kg | translategemma-12b | 31 | 22 | 9 | 6.8 | 0.04904 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A45 | ks-Deva | translategemma-12b | 42 | 39 | 3 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A45 | sa | translategemma-12b | 28 | 18 | 10 | 6.8 | 0.01294 | 0.3659 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A45 | sd-Deva | translategemma-12b | 24 | 33 | -9 | 6.8 | 0.02246 | 0.3397 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, gate7 |
| A60 | bjn-Arab | translategemma-12b | 40 | 42 | -2 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| A60 | bm-Nkoo | translategemma-12b | 35 | 32 | 3 | 6.8 | 0.4531 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A60 | ho | translategemma-12b | 20 | 18 | 2 | 6.8 | 0.8145 | 0.0003662 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A60 | hoc-Wara | translategemma-12b | 44 | 40 | 4 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A60 | kg | translategemma-12b | 31 | 21 | 10 | 6.8 | 0.02127 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A60 | ks-Deva | translategemma-12b | 42 | 37 | 5 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A60 | sa | translategemma-12b | 28 | 17 | 11 | 6.8 | 0.003418 | 0.3659 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A60 | sd-Deva | translategemma-12b | 24 | 25 | -1 | 6.8 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |

Accepted targets: none
