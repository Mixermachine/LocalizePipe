# Steering round gapW3 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 34 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 3/88 rows flip (3.4 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | ja | index-translate-9b | 1 | 0 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ja | translategemma-12b | 2 | 2 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | jv | index-translate-9b | 4 | 2 | 2 | 5 | 0.5 | 1 | no | significant |
| C1 | jv | translategemma-12b | 6 | 6 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | km | index-translate-9b | 2 | 1 | 1 | 5 | 1 | 1 | no | significant |
| C1 | km | translategemma-12b | 6 | 7 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | kn | index-translate-9b | 3 | 2 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | kn | translategemma-12b | 8 | 10 | -2 | 5 | 0.7266 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | ko | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ko | translategemma-12b | 2 | 2 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | lb | index-translate-9b | 4 | 3 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | lb | translategemma-12b | 11 | 7 | 4 | 5 | 0.2891 | 1 | no | significant |
| C1 | li | index-translate-9b | 36 | 40 | -4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C1 | li | translategemma-12b | 3 | 8 | -5 | 5 | 0.0625 | 1 | no | dominance, harmDrop, significant |
| C1 | lo | index-translate-9b | 2 | 3 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | lo | translategemma-12b | 5 | 6 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | lt | index-translate-9b | 1 | 1 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | lt | translategemma-12b | 5 | 7 | -2 | 5 | 0.5 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | lv | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | lv | translategemma-12b | 3 | 5 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | mk | index-translate-9b | 2 | 3 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | mk | translategemma-12b | 2 | 3 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | ml | index-translate-9b | 3 | 2 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ml | translategemma-12b | 5 | 6 | -1 | 5 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | mo | index-translate-9b | 0 | 0 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | mo | translategemma-12b | 2 | 2 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | mr | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | mr | translategemma-12b | 5 | 4 | 1 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | mt | index-translate-9b | 4 | 5 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | mt | translategemma-12b | 9 | 7 | 2 | 5 | 0.625 | 1 | no | dualBound, abstention, significant |
| C1 | my | index-translate-9b | 4 | 4 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | my | translategemma-12b | 14 | 10 | 4 | 5 | 0.3877 | 1 | no | dualBound, dominance, abstention, significant |
| C1 | nb | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | nb | translategemma-12b | 2 | 2 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |

Accepted cells: none
