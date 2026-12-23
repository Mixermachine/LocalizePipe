# Steering round gapN4 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 60 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 4/44 rows flip (9.1 %), floor 8.00 rows, pairs 1
- noise floor translategemma-12b: 5/88 rows flip (5.7 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | ak | index-translate-9b | 36 | 37 | -1 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | ak | translategemma-12b | 25 | 19 | 6 | 5 | 0.03125 | 1 | no | significant |
| C1 | ccp-Cakm | index-translate-9b | 36 | 41 | -5 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C1 | ccp-Cakm | translategemma-12b | 20 | 13 | 7 | 5 | 0.1435 | 1 | no | significant |
| C1 | cu | index-translate-9b | 43 | 43 | 0 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C1 | cu | translategemma-12b | 31 | 22 | 9 | 5 | 0.03516 | 1 | no | dominance, significant |
| C1 | grt-Latn | index-translate-9b | 34 | 37 | -3 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C1 | grt-Latn | translategemma-12b | 23 | 19 | 4 | 5 | 0.3438 | 1 | no | dominance, harmDrop, significant |
| C1 | hoc-Wara | index-translate-9b | 25 | 22 | 3 | 8 | 0.6072 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | ig | index-translate-9b | 10 | 7 | 3 | 8 | 0.375 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | ig | translategemma-12b | 14 | 12 | 2 | 5 | 0.7266 | 1 | no | harmDrop, significant |
| C1 | ik | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | ik | translategemma-12b | 20 | 19 | 1 | 5 | 1 | 1 | no | dualBound, abstention, significant |
| C1 | lg | index-translate-9b | 41 | 44 | -3 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C1 | lg | translategemma-12b | 22 | 18 | 4 | 5 | 0.125 | 1 | no | dualBound, abstention, significant |
| C1 | ndc-Latn | index-translate-9b | 10 | 10 | 0 | 8 | 1 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C1 | ndc-Latn | translategemma-12b | 36 | 28 | 8 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable |
| C1 | om | index-translate-9b | 8 | 7 | 1 | 8 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | om | translategemma-12b | 20 | 21 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | pi-Mymr | translategemma-12b | 41 | 43 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | qu | index-translate-9b | 43 | 44 | -1 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C1 | qu | translategemma-12b | 26 | 20 | 6 | 5 | 0.07031 | 1 | no | dominance, significant |
| C1 | se | index-translate-9b | 9 | 9 | 0 | 8 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | se | translategemma-12b | 18 | 18 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | sg | index-translate-9b | 42 | 39 | 3 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | sg | translategemma-12b | 24 | 24 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ty | index-translate-9b | 41 | 40 | 1 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | ty | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| C1 | yo | index-translate-9b | 7 | 8 | -1 | 8 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C1 | yo | translategemma-12b | 17 | 21 | -4 | 5 | 0.2188 | 1 | no | dominance, harmDrop, significant |
| C2 | ak | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | ak | translategemma-12b | 25 | 21 | 4 | 5 | 0.2188 | 1 | no | dominance, harmDrop, significant |
| C2 | ccp-Cakm | index-translate-9b | 36 | 38 | -2 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C2 | ccp-Cakm | translategemma-12b | 20 | 11 | 9 | 5 | 0.03516 | 1 | no | dualBound, abstention, significant |
| C2 | cu | index-translate-9b | 43 | 43 | 0 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| C2 | cu | translategemma-12b | 31 | 31 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C2 | grt-Latn | index-translate-9b | 34 | 37 | -3 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp, evaluable |
| C2 | grt-Latn | translategemma-12b | 23 | 20 | 3 | 5 | 0.5488 | 1 | no | dualBound, abstention, significant |
| C2 | hoc-Wara | index-translate-9b | 25 | 24 | 1 | 8 | 1 | 1 | no | floorMeasured, dualBound, harmDrop, abstention, significant |
| C2 | ig | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | ig | translategemma-12b | 14 | 13 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C2 | ik | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| C2 | ik | translategemma-12b | 20 | 15 | 5 | 5 | 0.1797 | 1 | no | dualBound, abstention, significant |
| C2 | lg | index-translate-9b | 41 | 42 | -1 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp, evaluable |
| C2 | lg | translategemma-12b | 22 | 22 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C2 | ndc-Latn | index-translate-9b | 10 | 11 | -1 | 8 | 1 | 1 | no | floorMeasured, dominance, harmDrop, significant |
| C2 | ndc-Latn | translategemma-12b | 36 | 17 | 19 | 5 | null | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C2 | qu | index-translate-9b | 43 | 44 | -1 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| C2 | qu | translategemma-12b | 26 | 24 | 2 | 5 | 0.6875 | 1 | no | dominance, harmDrop, significant |
| C2 | se | index-translate-9b | 9 | 8 | 1 | 8 | 1 | 1 | no | floorMeasured, harmDrop, significant |
| C2 | se | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | sg | index-translate-9b | 42 | 39 | 3 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | sg | translategemma-12b | 24 | 21 | 3 | 5 | 0.5488 | 1 | no | dominance, harmDrop, significant |
| C2 | ty | index-translate-9b | 41 | 38 | 3 | 8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C2 | ty | translategemma-12b | 23 | 25 | -2 | 5 | 0.625 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |

Accepted cells: none
