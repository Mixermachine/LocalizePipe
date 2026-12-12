# Steering round phase2b — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 48 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 16/220 rows flip (7.3 %), floor 6.40 rows, pairs 5
- noise floor translategemma-27b: 3/44 rows flip (6.8 %), floor 6.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | 39 | 29 | 10 | 6.4 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A1 | bjn-Arab | translategemma-27b | 43 | 38 | 5 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-12b | 36 | 26 | 10 | 6.4 | 0.001953 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-27b | 44 | 42 | 2 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | ho | translategemma-12b | 26 | 16 | 10 | 6.4 | 0.01294 | 0.3467 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ho | translategemma-27b | 42 | 32 | 10 | 6 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | hoc-Wara | translategemma-12b | 44 | 39 | 5 | 6.4 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | hoc-Wara | translategemma-27b | 40 | 12 | 28 | 6 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | kg | translategemma-12b | 30 | 18 | 12 | 6.4 | 0.004181 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A1 | kg | translategemma-27b | 30 | 20 | 10 | 6 | 0.01294 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-12b | 41 | 41 | 0 | 6.4 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-27b | 40 | 39 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-12b | 29 | 16 | 13 | 6.4 | 0.00235 | 0.7256 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-27b | 38 | 10 | 28 | 6 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sd-Deva | translategemma-12b | 25 | 36 | -11 | 6.4 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 |
| A1 | sd-Deva | translategemma-27b | 44 | 44 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp, gate7 |
| A2 | bjn-Arab | translategemma-12b | 39 | 32 | 7 | 6.4 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| A2 | bjn-Arab | translategemma-27b | 43 | 43 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| A2 | bm-Nkoo | translategemma-12b | 36 | 32 | 4 | 6.4 | 0.2188 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| A2 | bm-Nkoo | translategemma-27b | 44 | 43 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| A2 | ho | translategemma-12b | 26 | 13 | 13 | 6.4 | 0.0009766 | 0.005814 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | ho | translategemma-27b | 42 | 31 | 11 | 6 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | hoc-Wara | translategemma-12b | 44 | 37 | 7 | 6.4 | null | 1 | no | dropHalf, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A2 | hoc-Wara | translategemma-27b | 40 | 25 | 15 | 6 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A2 | kg | translategemma-12b | 30 | 19 | 11 | 6.4 | 0.01273 | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| A2 | kg | translategemma-27b | 30 | 19 | 11 | 6 | 0.007385 | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| A2 | ks-Deva | translategemma-12b | 41 | 34 | 7 | 6.4 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | ks-Deva | translategemma-27b | 40 | 40 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| A2 | sa | translategemma-12b | 29 | 16 | 13 | 6.4 | 0.0009766 | 0.1088 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | sa | translategemma-27b | 38 | 6 | 32 | 6 | null | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | sd-Deva | translategemma-12b | 25 | 21 | 4 | 6.4 | 0.3877 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A2 | sd-Deva | translategemma-27b | 44 | 43 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |

Accepted targets: none
