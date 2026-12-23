# Steering round gapN1 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 60 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 6/88 rows flip (6.8 %), floor 6.00 rows, pairs 2
- noise floor translategemma-12b: 3/44 rows flip (6.8 %), floor 6.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | aa | index-translate-9b | 42 | 39 | 3 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | aa | translategemma-12b | 32 | 16 | 16 | 6 | 0.0004025 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C1 | ay | index-translate-9b | 36 | 37 | -1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C1 | ay | translategemma-12b | 27 | 23 | 4 | 6 | 0.3877 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | ch | index-translate-9b | 42 | 40 | 2 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | ch | translategemma-12b | 24 | 14 | 10 | 6 | 0.006348 | 1 | no | floorMeasured, dominance, significant |
| C1 | cv | index-translate-9b | 7 | 4 | 3 | 6 | 0.375 | 1 | no | dualBound, dominance, abstention, significant |
| C1 | fj | index-translate-9b | 36 | 37 | -1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | fj | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | ho | index-translate-9b | 24 | 24 | 0 | 6 | 1 | 1 | no | harmDrop, significant |
| C1 | hz | index-translate-9b | 44 | 44 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C1 | hz | translategemma-12b | 15 | 17 | -2 | 6 | 0.7744 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | kl | index-translate-9b | 14 | 15 | -1 | 6 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | kl | translategemma-12b | 22 | 21 | 1 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | kr | index-translate-9b | 34 | 33 | 1 | 6 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | kr | translategemma-12b | 15 | 8 | 7 | 6 | 0.03906 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | mni-Beng | index-translate-9b | 41 | 42 | -1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| C1 | mni-Beng | translategemma-12b | 43 | 38 | 5 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | nv | index-translate-9b | 36 | 24 | 12 | 6 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | nv | translategemma-12b | 20 | 15 | 5 | 6 | 0.125 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C1 | rw | index-translate-9b | 8 | 8 | 0 | 6 | 1 | 1 | no | harmDrop, significant |
| C1 | rw | translategemma-12b | 15 | 16 | -1 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | sw-KE | index-translate-9b | 7 | 5 | 2 | 6 | 0.5 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | sw-KE | translategemma-12b | 8 | 7 | 1 | 6 | 1 | 1 | no | floorMeasured, dualBound, harmDrop, significant |
| C1 | tn | index-translate-9b | 43 | 43 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C1 | tn | translategemma-12b | 19 | 17 | 2 | 6 | 0.6875 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | wa | index-translate-9b | 33 | 36 | -3 | 6 | 0.25 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | wa | translategemma-12b | 21 | 7 | 14 | 6 | 0.0001221 | 1 | no | floorMeasured, significant |
| C1 | za | index-translate-9b | 35 | 34 | 1 | 6 | 1 | 1 | no | harmDrop, significant |
| C1 | za | translategemma-12b | 23 | 12 | 11 | 6 | 0.01921 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C2 | aa | index-translate-9b | 42 | 42 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | aa | translategemma-12b | 32 | 21 | 11 | 6 | 0.01921 | 1 | no | floorMeasured, dualBound, abstention, significant |
| C2 | ay | index-translate-9b | 36 | 40 | -4 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C2 | ay | translategemma-12b | 27 | 20 | 7 | 6 | 0.09229 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C2 | ch | index-translate-9b | 42 | 42 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | ch | translategemma-12b | 24 | 16 | 8 | 6 | 0.03857 | 1 | no | floorMeasured, harmDrop, significant |
| C2 | fj | index-translate-9b | 36 | 44 | -8 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C2 | fj | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C2 | hz | index-translate-9b | 44 | 44 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | hz | translategemma-12b | 15 | 16 | -1 | 6 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C2 | kl | index-translate-9b | 14 | 13 | 1 | 6 | 1 | 1 | no | dominance, harmDrop, significant |
| C2 | kl | translategemma-12b | 22 | 20 | 2 | 6 | 0.625 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C2 | mni-Beng | index-translate-9b | 41 | 40 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | mni-Beng | translategemma-12b | 43 | 35 | 8 | 6 | 0.007813 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C2 | nv | index-translate-9b | 36 | 24 | 12 | 6 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C2 | nv | translategemma-12b | 20 | 16 | 4 | 6 | 0.2891 | 1 | no | floorMeasured, dualBound, dominance, harmDrop, abstention, significant |
| C2 | rw | index-translate-9b | 8 | 7 | 1 | 6 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C2 | rw | translategemma-12b | 15 | 19 | -4 | 6 | 0.2891 | 0.7508 | no | floorMeasured, dominance, harmDrop, significant |
| C2 | tn | index-translate-9b | 43 | 43 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| C2 | tn | translategemma-12b | 19 | 19 | 0 | 6 | 1 | 1 | no | floorMeasured, harmDrop, significant |
| C2 | wa | index-translate-9b | 33 | 36 | -3 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C2 | wa | translategemma-12b | 21 | 8 | 13 | 6 | 0.0002441 | 0.4318 | no | floorMeasured, dualBound, abstention, significant |
| C2 | za | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | za | translategemma-12b | 23 | 16 | 7 | 6 | 0.09229 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |

Accepted cells: none
