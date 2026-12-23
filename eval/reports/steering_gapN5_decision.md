# Steering round gapN5 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 62 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 5/88 rows flip (5.7 %), floor 5.00 rows, pairs 2
- noise floor translategemma-12b: 4/88 rows flip (4.5 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | am | index-translate-9b | 8 | 8 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | am | translategemma-12b | 11 | 10 | 1 | 5 | 1 | 1 | no | dominance, significant |
| C1 | ccp-Latn | index-translate-9b | 28 | 25 | 3 | 5 | 0.5811 | 1 | no | dualBound, harmDrop, abstention, significant |
| C1 | ccp-Latn | translategemma-12b | 27 | 14 | 13 | 5 | 0.007197 | 1 | no | dualBound, abstention, significant |
| C1 | ee | index-translate-9b | 42 | 41 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | ee | translategemma-12b | 21 | 18 | 3 | 5 | 0.25 | 1 | no | dualBound, abstention, significant |
| C1 | gv | index-translate-9b | 40 | 42 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| C1 | gv | translategemma-12b | 19 | 21 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | ji | index-translate-9b | 10 | 7 | 3 | 5 | 0.375 | 1 | no | dualBound, abstention, significant |
| C1 | ji | translategemma-12b | 13 | 11 | 2 | 5 | 0.7539 | 1 | no | dominance, significant |
| C1 | ki | index-translate-9b | 42 | 41 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, codeTotalsNotUp |
| C1 | ki | translategemma-12b | 17 | 19 | -2 | 5 | 0.625 | 0.002225 | no | dominance, harmDrop |
| C1 | ln | index-translate-9b | 39 | 36 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C1 | ln | translategemma-12b | 31 | 24 | 7 | 5 | 0.09229 | 1 | no | dominance, significant |
| C1 | na | index-translate-9b | 36 | 17 | 19 | 5 | null | 1 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C1 | na | translategemma-12b | 12 | 3 | 9 | 5 | 0.01172 | 1 | no | dualBound, abstention, significant |
| C1 | ndc-ZW | index-translate-9b | 6 | 8 | -2 | 5 | 0.5 | 1 | no | dominance, harmDrop, significant |
| C1 | ndc-ZW | translategemma-12b | 12 | 14 | -2 | 5 | 0.625 | 1 | no | dominance, harmDrop, significant |
| C1 | rhg-Latn | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | rhg-Latn | translategemma-12b | 19 | 9 | 10 | 5 | 0.03088 | 1 | no | significant |
| C1 | sa | index-translate-9b | 29 | 31 | -2 | 5 | 0.625 | 1 | no | dominance, harmDrop, significant |
| C1 | ss | index-translate-9b | 23 | 26 | -3 | 5 | 0.5078 | 0.7634 | no | dominance, harmDrop, significant |
| C1 | ss | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C1 | st | index-translate-9b | 8 | 7 | 1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | st | translategemma-12b | 17 | 17 | 0 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C1 | tw | index-translate-9b | 29 | 36 | -7 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| C1 | tw | translategemma-12b | 24 | 21 | 3 | 5 | 0.375 | 1 | no | dominance, harmDrop, significant |
| C1 | ve | index-translate-9b | 38 | 39 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| C1 | ve | translategemma-12b | 22 | 22 | 0 | 5 | 1 | 1 | no | harmDrop, significant |
| C1 | zu | index-translate-9b | 5 | 6 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C1 | zu | translategemma-12b | 10 | 12 | -2 | 5 | 0.7266 | 1 | no | dominance, harmDrop, significant |
| C2 | am | index-translate-9b | 8 | 9 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C2 | am | translategemma-12b | 11 | 12 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| C2 | ccp-Latn | index-translate-9b | 28 | 36 | -8 | 5 | 0.05737 | 0.2509 | no | dominance, harmDrop, significant |
| C2 | ccp-Latn | translategemma-12b | 27 | 13 | 14 | 5 | 0.002577 | 1 | no | significant |
| C2 | ee | index-translate-9b | 42 | 41 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | ee | translategemma-12b | 21 | 16 | 5 | 5 | 0.0625 | 1 | no | dualBound, abstention, significant |
| C2 | gv | index-translate-9b | 40 | 42 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| C2 | gv | translategemma-12b | 19 | 20 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C2 | ki | index-translate-9b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| C2 | ki | translategemma-12b | 17 | 18 | -1 | 5 | 1 | 0.1572 | no | dominance, harmDrop, significant |
| C2 | ln | index-translate-9b | 39 | 36 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| C2 | ln | translategemma-12b | 31 | 26 | 5 | 5 | 0.1797 | 1 | no | significant |
| C2 | na | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | na | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | ndc-ZW | index-translate-9b | 6 | 9 | -3 | 5 | 0.25 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| C2 | ndc-ZW | translategemma-12b | 12 | 13 | -1 | 5 | 1 | 1 | no | dualBound, dominance, abstention, significant |
| C2 | rhg-Latn | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| C2 | rhg-Latn | translategemma-12b | 19 | 11 | 8 | 5 | 0.07681 | 1 | no | significant |
| C2 | ss | index-translate-9b | 23 | 25 | -2 | 5 | 0.6875 | 1 | no | dominance, harmDrop, significant |
| C2 | ss | translategemma-12b | — | — | — | — | — | — | no | baseline cell missing |
| C2 | tw | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| C2 | tw | translategemma-12b | 24 | 21 | 3 | 5 | 0.375 | 1 | no | significant |
| C2 | ve | index-translate-9b | 38 | 37 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| C2 | ve | translategemma-12b | 22 | 22 | 0 | 5 | 1 | 1 | no | harmDrop, significant |

Accepted cells: none
