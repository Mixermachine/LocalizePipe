# Steering round ms9 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 36 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 10/176 rows flip (5.7 %), floor 5.00 rows, pairs 4
- noise floor translategemma-12b: 4/176 rows flip (2.3 %), floor 5.00 rows, pairs 4

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | ha | index-translate-9b | 4 | 7 | -3 | 5 | 0.375 | 0.4581 | no | dominance, harmDrop, significant |
| T1a | ha | translategemma-12b | 12 | 10 | 2 | 5 | 0.6875 | 1 | no | significant |
| T1a | ha-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | ha-Arab | translategemma-12b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | so | index-translate-9b | 3 | 3 | 0 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| T1a | so | translategemma-12b | 12 | 13 | -1 | 5 | 1 | 1 | no | dominance, harmDrop, significant |
| T1a | so-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | so-Arab | translategemma-12b | 44 | 41 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | wo | index-translate-9b | 29 | 36 | -7 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | wo | translategemma-12b | 26 | 24 | 2 | 5 | 0.6875 | 1 | no | dominance, harmDrop, significant |
| T1a | wo-Arab | index-translate-9b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | wo-Arab | translategemma-12b | 42 | 40 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | ha | index-translate-9b | 4 | 7 | -3 | 5 | 0.25 | 1 | no | dominance, harmDrop, significant |
| T1b | ha | translategemma-12b | 12 | 10 | 2 | 5 | 0.625 | 1 | no | significant |
| T1b | ha-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ha-Arab | translategemma-12b | 44 | 38 | 6 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | so | index-translate-9b | 3 | 2 | 1 | 5 | 1 | 1 | no | dualBound, harmDrop, abstention, significant |
| T1b | so | translategemma-12b | 12 | 16 | -4 | 5 | 0.2891 | 1 | no | dualBound, dominance, harmDrop, significant |
| T1b | so-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | so-Arab | translategemma-12b | 44 | 42 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | wo | index-translate-9b | 29 | 30 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| T1b | wo | translategemma-12b | 26 | 20 | 6 | 5 | 0.146 | 1 | no | significant |
| T1b | wo-Arab | index-translate-9b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | wo-Arab | translategemma-12b | 42 | 39 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | ha | index-translate-9b | 4 | 7 | -3 | 5 | 0.25 | 1 | no | dominance, harmDrop, significant |
| T1c | ha | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1c | ha-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ha-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | so | index-translate-9b | 3 | 4 | -1 | 5 | 1 | 1 | no | dualBound, dominance, harmDrop, abstention, significant |
| T1c | so | translategemma-12b | 12 | 15 | -3 | 5 | 0.5078 | 1 | no | dominance, harmDrop, significant |
| T1c | so-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | so-Arab | translategemma-12b | 44 | 40 | 4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | wo | index-translate-9b | 29 | 24 | 5 | 5 | 0.2266 | 1 | no | dualBound, dominance, significant |
| T1c | wo | translategemma-12b | 26 | 23 | 3 | 5 | 0.5488 | 1 | no | significant |
| T1c | wo-Arab | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| T1c | wo-Arab | translategemma-12b | 42 | 41 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |

Accepted cells: none
