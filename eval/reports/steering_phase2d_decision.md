# Steering round phase2d — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 32 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 17/220 rows flip (7.7 %), floor 6.80 rows, pairs 5
- noise floor translategemma-27b: 5/44 rows flip (11.4 %), floor 10.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | 40 | 30 | 10 | 6.8 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bjn-Arab | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | bm-Nkoo | translategemma-12b | 35 | 28 | 7 | 6.8 | 0.03906 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise |
| A1 | bm-Nkoo | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | ho | translategemma-12b | 20 | 18 | 2 | 6.8 | 0.7905 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A1 | ho | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | hoc-Wara | translategemma-12b | 44 | 36 | 8 | 6.8 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | hoc-Wara | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | kg | translategemma-12b | 31 | 20 | 11 | 6.8 | 0.01273 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A1 | kg | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | ks-Deva | translategemma-12b | 42 | 36 | 6 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | sa | translategemma-12b | 28 | 14 | 14 | 6.8 | 0.004344 | 0.1567 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A1 | sa | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |
| A1 | sd-Deva | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | bjn-Arab | translategemma-12b | 40 | 33 | 7 | 6.8 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| A3 | bjn-Arab | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | bm-Nkoo | translategemma-12b | 35 | 32 | 3 | 6.8 | 0.5488 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A3 | bm-Nkoo | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | ho | translategemma-12b | 20 | 9 | 11 | 6.8 | 0.007385 | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A3 | ho | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | hoc-Wara | translategemma-12b | 44 | 38 | 6 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A3 | hoc-Wara | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | kg | translategemma-12b | 31 | 16 | 15 | 6.8 | 0.0002747 | 0.07179 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| A3 | kg | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | ks-Deva | translategemma-12b | 42 | 38 | 4 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A3 | ks-Deva | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | sa | translategemma-12b | 28 | 13 | 15 | 6.8 | 0.00149 | 0.01748 | **yes** | significant, secondaryCodesDoNotRise |
| A3 | sa | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A3 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |
| A3 | sd-Deva | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |

Accepted targets: none
