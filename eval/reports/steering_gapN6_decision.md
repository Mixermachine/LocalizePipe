# Steering round gapN6 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 62 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 4/88 rows flip (4.5 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 13/88 rows flip (14.8 %), floor 13.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | av | index-translate-9b | 41 | 39 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | av | translategemma-12b | 24 | 36 | -12 | 13 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C1 | ber-Tfng | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | ce | index-translate-9b | 41 | 41 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C1 | ce | translategemma-12b | 17 | 18 | -1 | 13 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | fa-AF | index-translate-9b | 41 | 42 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| C1 | fa-AF | translategemma-12b | 2 | 5 | -3 | 13 | 0.375 | 0.9295 | no | dualBound, dominance, harmDrop, significant |
| C1 | ga | index-translate-9b | 5 | 7 | -2 | 5 | 0.625 | 1 | no | dominance, harmDrop, significant |
| C1 | hoc-Deva | index-translate-9b | 40 | 41 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| C1 | hoc-Deva | translategemma-12b | 41 | 41 | 0 | 13 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C1 | ka | index-translate-9b | 5 | 5 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | ka | translategemma-12b | 11 | 8 | 3 | 13 | 0.4531 | 1 | no | dominance, harmDrop, significant |
| C1 | kj | index-translate-9b | 39 | 41 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C1 | kj | translategemma-12b | 20 | 20 | 0 | 13 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | mh | index-translate-9b | 36 | 30 | 6 | 5 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | mh | translategemma-12b | 16 | 18 | -2 | 13 | 0.7266 | 0.005103 | no | dominance, harmDrop |
| C1 | ng | index-translate-9b | 38 | 36 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | ng | translategemma-12b | 11 | 16 | -5 | 13 | 0.2266 | 0.03113 | no | dominance, harmDrop |
| C1 | rhg-Rohg | index-translate-9b | 44 | 41 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | rhg-Rohg | translategemma-12b | 42 | 17 | 25 | 13 | null | 1 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | sc | index-translate-9b | 28 | 32 | -4 | 5 | 0.2188 | 1 | no | dominance, harmDrop, significant |
| C1 | sc | translategemma-12b | 33 | 8 | 25 | 13 | 4.172e-7 | 0.003569 | no | dualBound, abstention |
| C1 | sn | translategemma-12b | 14 | 17 | -3 | 13 | 0.375 | 1 | no | dominance, harmDrop, significant |
| C1 | sw | index-translate-9b | 6 | 5 | 1 | 5 | 1 | 1 | no | significant |
| C1 | sw | translategemma-12b | 7 | 6 | 1 | 13 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | ti | index-translate-9b | 6 | 8 | -2 | 5 | 0.625 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | ti | translategemma-12b | 19 | 20 | -1 | 13 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C1 | vo | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C1 | vo | translategemma-12b | 16 | 41 | -25 | 13 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C1 | yi | index-translate-9b | 10 | 1 | 9 | 5 | 0.003906 | 1 | no | significant |
| C1 | yi | translategemma-12b | 10 | 12 | -2 | 13 | 0.7539 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C2 | av | index-translate-9b | 41 | 37 | 4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C2 | av | translategemma-12b | 24 | 17 | 7 | 13 | 0.1185 | 1 | no | dominance, harmDrop, significant |
| C2 | ce | index-translate-9b | 41 | 42 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C2 | ce | translategemma-12b | 17 | 21 | -4 | 13 | 0.4545 | 1 | no | dominance, harmDrop, significant |
| C2 | fa-AF | index-translate-9b | 41 | 42 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C2 | fa-AF | translategemma-12b | 2 | 3 | -1 | 13 | 1 | 1 | no | dualBound, dominance, harmDrop, significant |
| C2 | hoc-Deva | index-translate-9b | 40 | 40 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | hoc-Deva | translategemma-12b | 41 | 40 | 1 | 13 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | kj | index-translate-9b | 39 | 42 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C2 | kj | translategemma-12b | 20 | 15 | 5 | 13 | 0.2266 | 0.08477 | no | dualBound, abstention, significant |
| C2 | mh | index-translate-9b | 36 | 36 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable |
| C2 | mh | translategemma-12b | 16 | 18 | -2 | 13 | 0.6875 | 0.003896 | no | dominance, harmDrop |
| C2 | ng | index-translate-9b | 38 | 36 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | ng | translategemma-12b | 11 | 16 | -5 | 13 | 0.1797 | 0.000185 | no | dominance, harmDrop |
| C2 | rhg-Rohg | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | rhg-Rohg | translategemma-12b | 42 | 40 | 2 | 13 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | sc | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | sc | translategemma-12b | 33 | 4 | 29 | 13 | 3.725e-9 | 0.0001204 | **yes** |  |
| C2 | ti | index-translate-9b | 6 | 8 | -2 | 5 | 0.625 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C2 | ti | translategemma-12b | 19 | 22 | -3 | 13 | 0.25 | 1 | no | dominance, harmDrop, significant |
| C2 | vo | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | vo | translategemma-12b | 16 | 21 | -5 | 13 | 0.125 | 1 | no | dominance, harmDrop, significant |
| C2 | yi | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | yi | translategemma-12b | 10 | 14 | -4 | 13 | 0.3877 | 1 | no | dominance, harmDrop, significant |

Accepted cells: C2/sc/translategemma-12b
