# Steering round gapP1 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 27 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 4/88 rows flip (4.5 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 6/88 rows flip (6.8 %), floor 6.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | am | index-translate-9b | 8 | 7 | 1 | 5 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | am | translategemma-12b | 11 | 14 | -3 | 6 | 0.5078 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | bo | index-translate-9b | 13 | 10 | 3 | 5 | 0.25 | 1 | no | dualBound, harmDrop, significant |
| C1 | br | index-translate-9b | 33 | 25 | 8 | 5 | 0.007813 | 0.5371 | no | dualBound, abstention, significant |
| C1 | br | translategemma-12b | 20 | 19 | 1 | 6 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | crh-Cyrl | translategemma-12b | 37 | 34 | 3 | 6 | 0.5078 | 0.3805 | no | significant |
| C1 | ff-Adlm | translategemma-12b | 44 | 43 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | ho | index-translate-9b | 24 | 27 | -3 | 5 | 0.5811 | 1 | no | dominance, harmDrop, significant |
| C1 | ie | index-translate-9b | 41 | 36 | 5 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | ie | translategemma-12b | 27 | 25 | 2 | 6 | 0.8036 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | ka | index-translate-9b | 5 | 5 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | ka | translategemma-12b | 11 | 9 | 2 | 6 | 0.6875 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | kj | translategemma-12b | 20 | 16 | 4 | 6 | 0.424 | 0.8568 | no | dualBound, abstention, significant |
| C1 | lif-Deva | translategemma-12b | 31 | 36 | -5 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | mh | index-translate-9b | 36 | 39 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C1 | ndc-Latn | index-translate-9b | 10 | 12 | -2 | 5 | 0.625 | 1 | no | dominance, harmDrop, significant |
| C1 | ndc-Latn | translategemma-12b | 36 | 17 | 19 | 6 | null | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable |
| C1 | om | index-translate-9b | 8 | 8 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | rhg-Latn | translategemma-12b | 19 | 13 | 6 | 6 | 0.1796 | 1 | no | dualBound, abstention, significant |
| C1 | rn | index-translate-9b | 8 | 5 | 3 | 5 | 0.25 | 1 | no | harmDrop, significant |
| C1 | rn | translategemma-12b | 21 | 20 | 1 | 6 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | sat-Olck | translategemma-12b | 34 | 36 | -2 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | sn | index-translate-9b | 11 | 14 | -3 | 5 | 0.375 | 1 | no | dominance, harmDrop, significant |
| C1 | tn | translategemma-12b | 19 | 19 | 0 | 6 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | wa | translategemma-12b | 21 | 7 | 14 | 6 | 0.0001221 | 1 | no | significant |
| C1 | za | index-translate-9b | 35 | 35 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | za | translategemma-12b | 23 | 4 | 19 | 6 | 0.000003815 | 0.01318 | no | dualBound, abstention |

Accepted cells: none
