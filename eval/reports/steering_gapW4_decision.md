# Steering round gapW4 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 31 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 2/88 rows flip (2.3 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | ne | index-translate-9b | 2 | 3 | -1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ne | translategemma-12b | 8 | 6 | 2 | 5 | 0.625 | 1 | no | dualBound, harmDrop, significant |
| C1 | nl | translategemma-12b | 1 | 1 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | nn | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | nn | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | no | index-translate-9b | 2 | 1 | 1 | 5 | 1 | 1 | no | dominance, significant |
| C1 | no | translategemma-12b | 0 | 3 | -3 | 5 | 0.25 | 1 | no | dominance, harmDrop, significant |
| C1 | oc | index-translate-9b | 2 | 3 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | oc | translategemma-12b | 4 | 5 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | pl | index-translate-9b | 1 | 0 | 1 | 5 | 1 | 1 | no | significant |
| C1 | pl | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ps | index-translate-9b | 4 | 5 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ps | translategemma-12b | 9 | 10 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | pt | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | pt | translategemma-12b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | pt-BR | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | pt-BR | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | pt-PT | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | pt-PT | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | rm | index-translate-9b | 5 | 2 | 3 | 5 | 0.25 | 1 | no | significant |
| C1 | rm | translategemma-12b | 7 | 8 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | ro | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ro | translategemma-12b | 0 | 1 | -1 | 5 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | ru | index-translate-9b | 1 | 2 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ru | translategemma-12b | 0 | 2 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | sk | index-translate-9b | 1 | 0 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | sk | translategemma-12b | 2 | 4 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | sl | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | sm | index-translate-9b | 3 | 2 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | sm | translategemma-12b | 12 | 17 | -5 | 5 | 0.125 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | sq | translategemma-12b | 2 | 4 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |

Accepted cells: none
