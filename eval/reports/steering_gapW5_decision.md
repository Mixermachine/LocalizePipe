# Steering round gapW5 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 24 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 0/88 rows flip (0.0 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 5/88 rows flip (5.7 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | sr-ME | index-translate-9b | 0 | 1 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | sr-ME | translategemma-12b | 4 | 1 | 3 | 5 | 0.25 | 1 | no | dualBound, dominance, abstention, significant |
| C1 | su | index-translate-9b | 2 | 3 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | su | translategemma-12b | 9 | 8 | 1 | 5 | 1 | 1 | no | significant |
| C1 | sv | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, significant |
| C1 | sv | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | dualBound, dominance, abstention, significant |
| C1 | ta | index-translate-9b | 2 | 1 | 1 | 5 | 1 | 1 | no | significant |
| C1 | ta | translategemma-12b | 2 | 3 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | te | index-translate-9b | 2 | 4 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | te | translategemma-12b | 5 | 4 | 1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | th | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | th | translategemma-12b | 3 | 4 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | tl | index-translate-9b | 1 | 2 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | tl | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | tr | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, significant |
| C1 | tr | translategemma-12b | 2 | 5 | -3 | 5 | 0.375 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | uk | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | significant |
| C1 | uk | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | significant |
| C1 | ur | index-translate-9b | 0 | 2 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | ur | translategemma-12b | 5 | 3 | 2 | 5 | 0.625 | 0.8438 | no | dualBound, dominance, harmDrop, significant |
| C1 | vi | index-translate-9b | 1 | 0 | 1 | 5 | 1 | 1 | no | dominance, significant |
| C1 | vi | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | significant |
| C1 | zh-CN | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | zh-CN | translategemma-12b | 0 | 0 | 0 | 5 | 1 | 1 | no | dualBound, harmDrop, significant |

Accepted cells: none
