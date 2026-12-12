# Steering round phase2a — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 16 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 14/176 rows flip (8.0 %), floor 7.00 rows, pairs 4
- noise floor translategemma-27b: 8/44 rows flip (18.2 %), floor 16.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | 40 | 30 | 10 | 7 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bjn-Arab | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | bm-Nkoo | translategemma-12b | 35 | 28 | 7 | 7 | 0.03906 | 0.5786 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A1 | bm-Nkoo | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | ho | translategemma-12b | 20 | 18 | 2 | 7 | 0.7905 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A1 | ho | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | hoc-Wara | translategemma-12b | 44 | 36 | 8 | 7 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | hoc-Wara | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | kg | translategemma-12b | 31 | 20 | 11 | 7 | 0.01273 | 0.8948 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A1 | kg | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | ks-Deva | translategemma-12b | 42 | 36 | 6 | 7 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | sa | translategemma-12b | 28 | 14 | 14 | 7 | 0.004344 | 0.08357 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A1 | sa | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| A1 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 7 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |
| A1 | sd-Deva | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |

Accepted targets: none
