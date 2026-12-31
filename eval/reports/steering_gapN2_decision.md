# Steering round gapN2 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 62 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 14/88 rows flip (15.9 %), floor 14.00 rows, pairs 2
- noise floor translategemma-12b: 7/88 rows flip (8.0 %), floor 7.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | ab | index-translate-9b | 40 | 43 | -3 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| C1 | ab | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | bi | index-translate-9b | 34 | 36 | -2 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C1 | bi | translategemma-12b | 20 | 17 | 3 | 7 | 0.5488 | 1 | no | dominance, harmDrop, significant |
| C1 | cr | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C1 | cr | translategemma-12b | 23 | 40 | -17 | 7 | 0.00007629 | 0.0006504 | no | dominance, harmDrop |
| C1 | crh-Latn | index-translate-9b | 31 | 42 | -11 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C1 | crh-Latn | translategemma-12b | 14 | 11 | 3 | 7 | 0.4531 | 1 | no | dominance, harmDrop, significant |
| C1 | fo | index-translate-9b | 6 | 5 | 1 | 14 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | fo | translategemma-12b | 13 | 12 | 1 | 7 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | gn | index-translate-9b | 43 | 42 | 1 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | gn | translategemma-12b | 23 | 22 | 1 | 7 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ia | translategemma-12b | 5 | 4 | 1 | 7 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | ie | index-translate-9b | 41 | 32 | 9 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | ie | translategemma-12b | 27 | 12 | 15 | 7 | 0.00149 | 1 | no | dualBound, dominance, abstention, significant |
| C1 | kv | index-translate-9b | 42 | 42 | 0 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | kv | translategemma-12b | 34 | 39 | -5 | 7 | 0.1797 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | la | index-translate-9b | 10 | 9 | 1 | 14 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | la | translategemma-12b | 11 | 13 | -2 | 7 | 0.6875 | 1 | no | dominance, harmDrop, significant |
| C1 | mni-Mtei | index-translate-9b | 40 | 39 | 1 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | mni-Mtei | translategemma-12b | 25 | 25 | 0 | 7 | 1 | 0.4523 | no | dualBound, harmDrop, abstention, significant |
| C1 | ny | index-translate-9b | 6 | 7 | -1 | 14 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ny | translategemma-12b | 14 | 15 | -1 | 7 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | sat-Latn | index-translate-9b | 37 | 41 | -4 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C1 | sat-Latn | translategemma-12b | 38 | 37 | 1 | 7 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | sw-TZ | index-translate-9b | 7 | 6 | 1 | 14 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | sw-TZ | translategemma-12b | 6 | 5 | 1 | 7 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | to | index-translate-9b | 43 | 41 | 2 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | to | translategemma-12b | 23 | 20 | 3 | 7 | 0.25 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | xsr-Deva | index-translate-9b | 40 | 39 | 1 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | xsr-Deva | translategemma-12b | 41 | 44 | -3 | 7 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| C2 | ab | index-translate-9b | 40 | 43 | -3 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C2 | ab | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C2 | bi | index-translate-9b | 34 | 25 | 9 | 14 | 0.01172 | 1 | no | dominance, harmDrop, significant |
| C2 | bi | translategemma-12b | 20 | 14 | 6 | 7 | 0.1094 | 1 | no | dualBound, harmDrop, abstention, significant |
| C2 | cr | index-translate-9b | 36 | 37 | -1 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C2 | cr | translategemma-12b | 23 | 13 | 10 | 7 | 0.01294 | 1 | no | dualBound, harmDrop, abstention, significant |
| C2 | gn | index-translate-9b | 43 | 44 | -1 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C2 | gn | translategemma-12b | 23 | 23 | 0 | 7 | 1 | 1 | no | dominance, harmDrop, significant |
| C2 | ie | index-translate-9b | 41 | 41 | 0 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | ie | translategemma-12b | 27 | 19 | 8 | 7 | 0.05737 | 1 | no | significant |
| C2 | kv | index-translate-9b | 42 | 42 | 0 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | kv | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | mni-Mtei | index-translate-9b | 40 | 38 | 2 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | mni-Mtei | translategemma-12b | 25 | 30 | -5 | 7 | 0.0625 | 0.002189 | no | dualBound, dominance, harmDrop, abstention |
| C2 | ny | index-translate-9b | 6 | 4 | 2 | 14 | 0.625 | 1 | no | dualBound, dominance, harmDrop, significant |
| C2 | ny | translategemma-12b | 14 | 14 | 0 | 7 | 1 | 1 | no | dominance, harmDrop, significant |
| C2 | sat-Latn | index-translate-9b | 37 | 44 | -7 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C2 | sat-Latn | translategemma-12b | 38 | 27 | 11 | 7 | 0.01273 | 1 | no | dualBound, abstention, significant |
| C2 | to | index-translate-9b | 43 | 44 | -1 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C2 | to | translategemma-12b | 23 | 19 | 4 | 7 | 0.2188 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C2 | xsr-Deva | index-translate-9b | 40 | 39 | 1 | 14 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | xsr-Deva | translategemma-12b | 41 | 37 | 4 | 7 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: none
