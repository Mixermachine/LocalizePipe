# Steering round gapN3 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 62 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 1/44 rows flip (2.3 %), floor 5.00 rows, pairs 1
- noise floor translategemma-12b: 3/44 rows flip (6.8 %), floor 6.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | ae | index-translate-9b | 40 | 42 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C1 | ae | translategemma-12b | 37 | 38 | -1 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | br | index-translate-9b | 33 | 29 | 4 | 5 | 0.2188 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C1 | br | translategemma-12b | 20 | 18 | 2 | 6 | 0.6875 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | crh-Cyrl | index-translate-9b | 40 | 40 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C1 | crh-Cyrl | translategemma-12b | 37 | 14 | 23 | 6 | 0.00000155 | 0.0005227 | no | floorMeasured, dualBound, abstention |
| C1 | eo | index-translate-9b | 5 | 3 | 2 | 5 | 0.5 | 1 | no | floorMeasured, significant |
| C1 | eo | translategemma-12b | 7 | 8 | -1 | 6 | 1 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C1 | fy | index-translate-9b | 7 | 10 | -3 | 5 | 0.25 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C1 | fy | translategemma-12b | 9 | 9 | 0 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | grt-Beng | index-translate-9b | 41 | 41 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C1 | grt-Beng | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | ii | index-translate-9b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | ii | translategemma-12b | 36 | 44 | -8 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp, evaluable |
| C1 | kg | index-translate-9b | 27 | 31 | -4 | 5 | 0.2188 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | kw | index-translate-9b | 29 | 34 | -5 | 5 | 0.1797 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | kw | translategemma-12b | 19 | 21 | -2 | 6 | 0.5 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | lu | index-translate-9b | 27 | 36 | -9 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C1 | lu | translategemma-12b | 36 | 17 | 19 | 6 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | nd | index-translate-9b | 41 | 41 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C1 | nd | translategemma-12b | 16 | 10 | 6 | 6 | 0.1094 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C1 | oj | index-translate-9b | 19 | 22 | -3 | 5 | 0.5811 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | oj | translategemma-12b | 20 | 32 | -12 | 6 | 0.01182 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C1 | sat-Olck | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C1 | sat-Olck | translategemma-12b | 34 | 7 | 27 | 6 | 1.49e-8 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C1 | ts | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C1 | ts | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| C1 | xh | index-translate-9b | 8 | 7 | 1 | 5 | 1 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C1 | xh | translategemma-12b | 14 | 15 | -1 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | xsr-Tibt | index-translate-9b | 37 | 36 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | xsr-Tibt | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | ae | index-translate-9b | 40 | 41 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C2 | ae | translategemma-12b | 37 | 27 | 10 | 6 | 0.03088 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C2 | br | index-translate-9b | 33 | 21 | 12 | 5 | 0.0004883 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C2 | br | translategemma-12b | 20 | 16 | 4 | 6 | 0.2891 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C2 | crh-Cyrl | index-translate-9b | 40 | 38 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C2 | crh-Cyrl | translategemma-12b | 37 | 21 | 16 | 6 | 0.0004025 | 0.05218 | no | floorMeasured, dualBound, abstention, significant |
| C2 | grt-Beng | index-translate-9b | 41 | 41 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C2 | grt-Beng | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C2 | ii | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| C2 | ii | translategemma-12b | 36 | 41 | -5 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C2 | kw | index-translate-9b | 29 | 34 | -5 | 5 | 0.1797 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C2 | kw | translategemma-12b | 19 | 21 | -2 | 6 | 0.5 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C2 | nd | index-translate-9b | 41 | 39 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | nd | translategemma-12b | 16 | 11 | 5 | 6 | 0.1797 | 0.7635 | no | floorMeasured, dualBound, significant |
| C2 | oj | index-translate-9b | 19 | 17 | 2 | 5 | 0.7744 | 1 | no | floorMeasured, significant |
| C2 | oj | translategemma-12b | 20 | 19 | 1 | 6 | 1 | 1 | no | floorMeasured, harmDrop, significant |
| C2 | sat-Olck | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C2 | sat-Olck | translategemma-12b | 34 | 32 | 2 | 6 | 0.7266 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C2 | ts | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C2 | ts | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | xsr-Tibt | index-translate-9b | 37 | 39 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C2 | xsr-Tibt | translategemma-12b | 17 | 21 | -4 | 6 | 0.2891 | 1 | no | floorMeasured, dominance, harmDrop, significant |

Accepted cells: none
