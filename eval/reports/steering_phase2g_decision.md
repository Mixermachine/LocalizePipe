# Steering round phase2g — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 2 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 17/220 rows flip (7.7 %), floor 6.80 rows, pairs 5
- noise floor translategemma-27b: 5/44 rows flip (11.4 %), floor 10.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A3PL | ho | translategemma-12b | 20 | 13 | 7 | 6.8 | 0.1185 | 0.3593 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp, gate7 |
| A3PL | ho | translategemma-27b | 42 | 36 | 6 | 10 | null | null | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, gate7 |
| A3PL | kg | translategemma-12b | 31 | 20 | 11 | 6.8 | 0.01273 | 0.08555 | no | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp, gate7 |
| A3PL | kg | translategemma-27b | 31 | 18 | 13 | 10 | 0.00235 | null | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, gate7 |

Accepted targets: none
