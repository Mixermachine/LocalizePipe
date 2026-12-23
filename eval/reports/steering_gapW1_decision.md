# Steering round gapW1 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 32 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 2/88 rows flip (2.3 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | af | index-translate-9b | 2 | 4 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | ar | index-translate-9b | 2 | 1 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ar | translategemma-12b | 0 | 2 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | ar-EG | index-translate-9b | 0 | 1 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | ar-EG | translategemma-12b | 2 | 3 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ar-MA | index-translate-9b | 0 | 1 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | ar-MA | translategemma-12b | 0 | 3 | -3 | 5 | 0.25 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | ba | index-translate-9b | 3 | 5 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | ba | translategemma-12b | 11 | 13 | -2 | 5 | 0.625 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | be | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | be | translategemma-12b | 5 | 4 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | bg | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | bg | translategemma-12b | 1 | 3 | -2 | 5 | 0.625 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | bn | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | bn | translategemma-12b | 5 | 2 | 3 | 5 | 0.25 | 1 | no | dominance, significant |
| C1 | bs | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | bs | translategemma-12b | 3 | 4 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ca | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ca | translategemma-12b | 2 | 2 | 0 | 5 | 1 | 0.4141 | no | dualBound, dominance, harmDrop, significant |
| C1 | co | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | co | translategemma-12b | 3 | 1 | 2 | 5 | 0.5 | 1 | no | dominance, significant |
| C1 | cs | translategemma-12b | 2 | 3 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | da | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | da | translategemma-12b | 0 | 3 | -3 | 5 | 0.25 | 1 | no | dominance, harmDrop, significant |
| C1 | dv | index-translate-9b | 4 | 5 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | dv | translategemma-12b | 11 | 13 | -2 | 5 | 0.7539 | 1 | no | dominance, harmDrop, significant |
| C1 | el | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | el | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | es | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | es | translategemma-12b | 0 | 1 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | et | index-translate-9b | 0 | 1 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | et | translategemma-12b | 2 | 2 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |

Accepted cells: none
