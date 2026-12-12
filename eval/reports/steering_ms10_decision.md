# Steering round ms10 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 42 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 3/176 rows flip (1.7 %), floor 5.00 rows, pairs 4
- noise floor translategemma-12b: 5/176 rows flip (2.8 %), floor 5.00 rows, pairs 4

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | ff | index-translate-9b | 15 | 21 | -6 | 5 | 0.146 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease |
| T1a | ff | translategemma-12b | 26 | 23 | 3 | 5 | 0.4531 | 1 | no | dropHalf, aboveFloor, significant |
| T1a | ff-Adlm | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | ff-Adlm | translategemma-12b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | ff-Arab | index-translate-9b | 42 | 36 | 6 | 5 | null | 1 | no | dropHalf, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | ff-Arab | translategemma-12b | 43 | 32 | 11 | 5 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1a | kk | index-translate-9b | 2 | 4 | -2 | 5 | 0.5 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease |
| T1a | kk | translategemma-12b | 6 | 4 | 2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1a | kk-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1a | kk-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | mg | index-translate-9b | 10 | 7 | 3 | 5 | 0.375 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1a | mg | translategemma-12b | 18 | 24 | -6 | 5 | 0.1094 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | mg-Arab | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| T1a | mg-Arab | translategemma-12b | 43 | 27 | 16 | 5 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | ff | index-translate-9b | 15 | 17 | -2 | 5 | 0.7266 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease |
| T1b | ff | translategemma-12b | 26 | 22 | 4 | 5 | 0.2891 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls |
| T1b | ff-Adlm | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | ff-Adlm | translategemma-12b | 44 | 41 | 3 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | ff-Arab | index-translate-9b | 42 | 44 | -2 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable |
| T1b | ff-Arab | translategemma-12b | 43 | 29 | 14 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1b | kk | index-translate-9b | 2 | 2 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls |
| T1b | kk | translategemma-12b | 6 | 4 | 2 | 5 | 0.6875 | 1 | no | dropHalf, aboveFloor, significant |
| T1b | kk-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | kk-Arab | translategemma-12b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | mg | index-translate-9b | 10 | 9 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1b | mg | translategemma-12b | 18 | 15 | 3 | 5 | 0.25 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | mg-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1b | mg-Arab | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1c | ff | index-translate-9b | 15 | 14 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1c | ff | translategemma-12b | 26 | 21 | 5 | 5 | 0.2266 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |
| T1c | ff-Adlm | index-translate-9b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | ff-Adlm | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1c | ff-Arab | index-translate-9b | 42 | 24 | 18 | 5 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | ff-Arab | translategemma-12b | 43 | 42 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| T1c | kk | index-translate-9b | 2 | 1 | 1 | 5 | 1 | 1 | no | aboveFloor, significant |
| T1c | kk | translategemma-12b | 6 | 6 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| T1c | kk-Arab | index-translate-9b | — | — | — | — | — | — | no | candidate cell missing |
| T1c | kk-Arab | translategemma-12b | 44 | 43 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | mg | index-translate-9b | 10 | 10 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | mg | translategemma-12b | 18 | 17 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp |
| T1c | mg-Arab | index-translate-9b | 44 | 44 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| T1c | mg-Arab | translategemma-12b | 43 | 38 | 5 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |

Accepted cells: none
