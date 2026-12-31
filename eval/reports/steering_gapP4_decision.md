# Steering round gapP4 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 26 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 8/44 rows flip (18.2 %), floor 16.00 rows, pairs 1
- noise floor translategemma-12b: 3/44 rows flip (6.8 %), floor 6.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | ae | translategemma-12b | 37 | 33 | 4 | 6 | 0.424 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | ay | translategemma-12b | 27 | 15 | 12 | 6 | 0.004181 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | bi | index-translate-9b | 34 | 34 | 0 | 16 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | bi | translategemma-12b | 20 | 15 | 5 | 6 | 0.0625 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | cr | translategemma-12b | 23 | 16 | 7 | 6 | 0.09229 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | ee | translategemma-12b | 21 | 21 | 0 | 6 | 1 | 1 | no | floorMeasured, harmDrop, significant |
| C1 | grt-Latn | translategemma-12b | 23 | 22 | 1 | 6 | 1 | 0.0386 | no | floorMeasured, dualBound, dominance, harmDrop |
| C1 | ia | index-translate-9b | 21 | 16 | 5 | 16 | 0.125 | 1 | no | floorMeasured, harmDrop, significant |
| C1 | ia | translategemma-12b | 5 | 7 | -2 | 6 | 0.625 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | ik | translategemma-12b | 20 | 20 | 0 | 6 | 1 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | ji | index-translate-9b | 10 | 2 | 8 | 16 | 0.007813 | 0.007141 | no | floorMeasured, dualBound, harmDrop, abstention |
| C1 | ji | translategemma-12b | 13 | 13 | 0 | 6 | 1 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C1 | lg | translategemma-12b | 22 | 20 | 2 | 6 | 0.625 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | mg-Arab | translategemma-12b | 43 | 43 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable |
| C1 | na | index-translate-9b | 36 | 28 | 8 | 16 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | na | translategemma-12b | 12 | 4 | 8 | 6 | 0.03857 | 0.5105 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | ndc-ZW | translategemma-12b | 12 | 12 | 0 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | oj | index-translate-9b | 19 | 17 | 2 | 16 | 0.7539 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | oj | translategemma-12b | 20 | 19 | 1 | 6 | 1 | 1 | no | floorMeasured, harmDrop, significant |
| C1 | qu | translategemma-12b | 26 | 27 | -1 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | sat-Latn | translategemma-12b | 38 | 29 | 9 | 6 | 0.04904 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | sg | translategemma-12b | 24 | 20 | 4 | 6 | 0.424 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | sw | index-translate-9b | 6 | 4 | 2 | 16 | 0.5 | 1 | no | floorMeasured, harmDrop, significant |
| C1 | sw-TZ | index-translate-9b | 7 | 6 | 1 | 16 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | sw-TZ | translategemma-12b | 6 | 5 | 1 | 6 | 1 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, significant |
| C1 | ve | translategemma-12b | 22 | 23 | -1 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |

Accepted cells: none
