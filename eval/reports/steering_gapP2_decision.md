# Steering round gapP2 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 27 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 8/88 rows flip (9.1 %), floor 8.00 rows, pairs 2
- noise floor translategemma-12b: 9/88 rows flip (10.2 %), floor 9.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | aa | translategemma-12b | 32 | 9 | 23 | 9 | 2.384e-7 | 0.0002832 | no | dualBound, abstention |
| C1 | ak | translategemma-12b | 25 | 22 | 3 | 9 | 0.375 | 1 | no | harmDrop, significant |
| C1 | an | index-translate-9b | 23 | 26 | -3 | 8 | 0.375 | 1 | no | dominance, harmDrop, significant |
| C1 | an | translategemma-12b | 5 | 5 | 0 | 9 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ccp-Cakm | translategemma-12b | 20 | 9 | 11 | 9 | 0.007385 | 0.8568 | no | dualBound, abstention, significant |
| C1 | ccp-Latn | index-translate-9b | 28 | 33 | -5 | 8 | 0.2668 | 1 | no | dominance, harmDrop, significant |
| C1 | ccp-Latn | translategemma-12b | 27 | 12 | 15 | 9 | 0.002599 | 1 | no | dualBound, abstention, significant |
| C1 | cu | translategemma-12b | 31 | 21 | 10 | 9 | 0.01294 | 1 | no | dualBound, dominance, significant |
| C1 | fj | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | hoc-Wara | index-translate-9b | 25 | 26 | -1 | 8 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ig | index-translate-9b | 10 | 8 | 2 | 8 | 0.6875 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | ig | translategemma-12b | 14 | 12 | 2 | 9 | 0.625 | 1 | no | dominance, harmDrop, significant |
| C1 | kl | index-translate-9b | 14 | 13 | 1 | 8 | 1 | 1 | no | harmDrop, significant |
| C1 | kl | translategemma-12b | 22 | 20 | 2 | 9 | 0.6875 | 1 | no | dominance, harmDrop, significant |
| C1 | kw | translategemma-12b | 19 | 20 | -1 | 9 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ln | translategemma-12b | 31 | 27 | 4 | 9 | 0.2891 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | mni-Mtei | translategemma-12b | 25 | 28 | -3 | 9 | 0.5078 | 0.1045 | no | dominance, harmDrop, significant |
| C1 | nv | index-translate-9b | 36 | 25 | 11 | 8 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | nv | translategemma-12b | 20 | 18 | 2 | 9 | 0.625 | 1 | no | dualBound, abstention, significant |
| C1 | os | translategemma-12b | 16 | 18 | -2 | 9 | 0.625 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | rhg-Rohg | translategemma-12b | 42 | 22 | 20 | 9 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | rw | index-translate-9b | 8 | 8 | 0 | 8 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | rw | translategemma-12b | 15 | 17 | -2 | 9 | 0.7266 | 1 | no | dominance, harmDrop, significant |
| C1 | sc | translategemma-12b | 33 | 7 | 26 | 9 | 2.161e-7 | 0.0005814 | no | dualBound, abstention |
| C1 | ss | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | to | translategemma-12b | 23 | 19 | 4 | 9 | 0.2188 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | xh | index-translate-9b | 8 | 7 | 1 | 8 | 1 | 1 | no | dominance, harmDrop, significant |

Accepted cells: none
