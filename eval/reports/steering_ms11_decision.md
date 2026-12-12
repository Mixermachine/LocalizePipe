# Steering round ms11 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 42 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 7/176 rows flip (4.0 %), floor 5.00 rows, pairs 4
- noise floor translategemma-12b: 8/176 rows flip (4.5 %), floor 5.00 rows, pairs 4

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | ky | index-translate-9b | 4 | 2 | 2 | 5 | 0.625 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1a | ky | translategemma-12b | 10 | 12 | -2 | 5 | 0.7266 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease |
| T1a | ky-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | ky-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | ky-Latn | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | ky-Latn | translategemma-12b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1a | mn | index-translate-9b | 6 | 4 | 2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant |
| T1a | mn | translategemma-12b | 12 | 12 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1a | mn-Mong | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | mn-Mong | translategemma-12b | 42 | 44 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1a | ug | index-translate-9b | 4 | 3 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1a | ug | translategemma-12b | 17 | 23 | -6 | 5 | 0.2101 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |
| T1a | ug-Cyrl | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1a | ug-Cyrl | translategemma-12b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ky | index-translate-9b | 4 | 2 | 2 | 5 | 0.5 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1b | ky | translategemma-12b | 10 | 8 | 2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1b | ky-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ky-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ky-Latn | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | ky-Latn | translategemma-12b | 43 | 44 | -1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1b | mn | index-translate-9b | 6 | 8 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease |
| T1b | mn | translategemma-12b | 12 | 11 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1b | mn-Mong | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | mn-Mong | translategemma-12b | 42 | 44 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1b | ug | index-translate-9b | 4 | 2 | 2 | 5 | 0.625 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ug | translategemma-12b | 17 | 28 | -11 | 5 | 0.007385 | 0.9289 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | ug-Cyrl | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1b | ug-Cyrl | translategemma-12b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ky | index-translate-9b | 4 | 2 | 2 | 5 | 0.5 | 1 | no | aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | ky | translategemma-12b | 10 | 8 | 2 | 5 | 0.7539 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1c | ky-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ky-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ky-Latn | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | ky-Latn | translategemma-12b | 43 | 43 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable |
| T1c | mn | index-translate-9b | 6 | 6 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| T1c | mn | translategemma-12b | 12 | 8 | 4 | 5 | 0.125 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| T1c | mn-Mong | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | mn-Mong | translategemma-12b | 42 | 44 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1c | ug | index-translate-9b | 4 | 3 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, codeTotalsNotUp |
| T1c | ug | translategemma-12b | 17 | 33 | -16 | 5 | 0.001544 | 0.2194 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | ug-Cyrl | index-translate-9b | — | — | — | — | — | — | no | baseline cell missing |
| T1c | ug-Cyrl | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |

Accepted cells: none
