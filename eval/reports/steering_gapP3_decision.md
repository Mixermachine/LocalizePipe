# Steering round gapP3 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 27 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 2/88 rows flip (2.3 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 13/88 rows flip (14.8 %), floor 13.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | ab | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | av | translategemma-12b | 24 | 16 | 8 | 13 | 0.07681 | 1 | no | significant |
| C1 | ber-Tfng | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | ber-Tfng | translategemma-12b | 22 | 19 | 3 | 13 | 0.25 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | ch | translategemma-12b | 24 | 16 | 8 | 13 | 0.03857 | 1 | no | significant |
| C1 | dz | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | fo | index-translate-9b | 6 | 6 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | fo | translategemma-12b | 13 | 16 | -3 | 13 | 0.375 | 1 | no | dominance, harmDrop, significant |
| C1 | fy | translategemma-12b | 9 | 9 | 0 | 13 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | hz | translategemma-12b | 15 | 15 | 0 | 13 | 1 | 0.2195 | no | dominance, significant |
| C1 | io | index-translate-9b | 32 | 29 | 3 | 5 | 0.4531 | 1 | no | dualBound, dominance, abstention, significant |
| C1 | io | translategemma-12b | 9 | 14 | -5 | 13 | 0.2668 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | kr | index-translate-9b | 34 | 29 | 5 | 5 | 0.2668 | 1 | no | dualBound, abstention, significant |
| C1 | kr | translategemma-12b | 15 | 8 | 7 | 13 | 0.09229 | 1 | no | dualBound, abstention, significant |
| C1 | la | index-translate-9b | 10 | 6 | 4 | 5 | 0.2891 | 1 | no | dominance, significant |
| C1 | lu | translategemma-12b | 36 | 19 | 17 | 13 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | nd | translategemma-12b | 16 | 11 | 5 | 13 | 0.1797 | 1 | no | dualBound, significant |
| C1 | ny | index-translate-9b | 6 | 6 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ny | translategemma-12b | 14 | 13 | 1 | 13 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | pi | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | sa | index-translate-9b | 29 | 36 | -7 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C1 | se | index-translate-9b | 9 | 5 | 4 | 5 | 0.2188 | 1 | no | significant |
| C1 | st | index-translate-9b | 8 | 7 | 1 | 5 | 1 | 1 | no | significant |
| C1 | sw-KE | index-translate-9b | 7 | 8 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | sw-KE | translategemma-12b | 8 | 3 | 5 | 13 | 0.0625 | 1 | no | dualBound, harmDrop, significant |
| C1 | tw | translategemma-12b | 24 | 20 | 4 | 13 | 0.2188 | 1 | no | harmDrop, significant |
| C1 | yi | index-translate-9b | 10 | 1 | 9 | 5 | 0.003906 | 0.4995 | no | significant |

Accepted cells: none
