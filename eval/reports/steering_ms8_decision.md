# Steering round ms8 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 42 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 4/176 rows flip (2.3 %), floor 5.00 rows, pairs 4
- noise floor translategemma-12b: 7/220 rows flip (3.2 %), floor 5.00 rows, pairs 5

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | az | index-translate-9b | 2 | 3 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | az | translategemma-12b | 8 | 8 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | az-Arab | index-translate-9b | 38 | 34 | 4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | az-Arab | translategemma-12b | 44 | 33 | 11 | 5 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | az-Cyrl | index-translate-9b | 34 | 38 | -4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1a | az-Cyrl | translategemma-12b | 37 | 34 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | tg | index-translate-9b | 5 | 5 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1a | tg | translategemma-12b | 10 | 14 | -4 | 5 | 0.2188 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | tg-Arab | index-translate-9b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| T1a | tg-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | tt | index-translate-9b | 7 | 4 | 3 | 5 | 0.375 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | tt | translategemma-12b | 12 | 17 | -5 | 5 | 0.2266 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | tt-Latn | index-translate-9b | 41 | 44 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1a | tt-Latn | translategemma-12b | 33 | 17 | 16 | 5 | 0.0004025 | 0.03507 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | az | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds |
| T1b | az | translategemma-12b | 8 | 6 | 2 | 5 | 0.625 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1b | az-Arab | index-translate-9b | 38 | 35 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | az-Arab | translategemma-12b | 44 | 40 | 4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | az-Cyrl | index-translate-9b | 34 | 37 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | az-Cyrl | translategemma-12b | 37 | 27 | 10 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | tg | index-translate-9b | 5 | 7 | -2 | 5 | 0.625 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | tg | translategemma-12b | 10 | 12 | -2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1b | tg-Arab | index-translate-9b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1b | tg-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | tt | index-translate-9b | 7 | 6 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | tt | translategemma-12b | 12 | 11 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | tt-Latn | index-translate-9b | 41 | 44 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1b | tt-Latn | translategemma-12b | 33 | 14 | 19 | 5 | 0.00006604 | 0.01164 | **yes** | significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | az | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | az | translategemma-12b | 8 | 4 | 4 | 5 | 0.2188 | 1 | no | aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | az-Arab | index-translate-9b | 38 | 34 | 4 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | az-Arab | translategemma-12b | 44 | 33 | 11 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | az-Cyrl | index-translate-9b | 34 | 28 | 6 | 5 | 0.1094 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | az-Cyrl | translategemma-12b | 37 | 40 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1c | tg | index-translate-9b | 5 | 5 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | tg | translategemma-12b | 10 | 11 | -1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | tg-Arab | index-translate-9b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| T1c | tg-Arab | translategemma-12b | 44 | 42 | 2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | tt | index-translate-9b | 7 | 6 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant |
| T1c | tt | translategemma-12b | 12 | 12 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | tt-Latn | index-translate-9b | 41 | 44 | -3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1c | tt-Latn | translategemma-12b | 33 | 15 | 18 | 5 | 0.0001211 | 0.09976 | no | significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: T1b/tt-Latn/translategemma-12b
