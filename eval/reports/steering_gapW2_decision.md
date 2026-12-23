# Steering round gapW2 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 29 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | eu | translategemma-12b | 10 | 10 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | fa | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | fa | translategemma-12b | 1 | 3 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | fr-CA | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | fr-CA | translategemma-12b | 2 | 1 | 1 | 5 | 1 | 1 | no | dualBound, dominance, significant |
| C1 | gd | index-translate-9b | 4 | 6 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | gd | translategemma-12b | 18 | 17 | 1 | 5 | 1 | 1 | no | dualBound, abstention, significant |
| C1 | gl | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | gl | translategemma-12b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | gu | index-translate-9b | 2 | 1 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | gu | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | he | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | he | translategemma-12b | 1 | 1 | 0 | 5 | 1 | 0.657 | no | dominance, harmDrop, significant |
| C1 | hi | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | hi | translategemma-12b | 2 | 3 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | hr | index-translate-9b | 1 | 0 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | hr | translategemma-12b | 0 | 2 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | ht | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ht | translategemma-12b | 6 | 7 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | hy | index-translate-9b | 3 | 3 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | hy | translategemma-12b | 8 | 6 | 2 | 5 | 0.625 | 1 | no | dominance, significant |
| C1 | id | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | id | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | in | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | in | translategemma-12b | 1 | 1 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | it | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | it | translategemma-12b | 3 | 3 | 0 | 5 | 1 | 1 | no | dominance, significant |
| C1 | iw | index-translate-9b | 3 | 2 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | iw | translategemma-12b | 1 | 2 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |

Accepted cells: none
