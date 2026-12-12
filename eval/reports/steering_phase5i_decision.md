# Steering round phase5i — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 6 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 6/88 rows flip (6.8 %), floor 6.00 rows, pairs 2
- noise floor translategemma-12b: 2/44 rows flip (4.5 %), floor 5.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_ANCHOR | lu | index-translate-9b | 28 | 36 | -8 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| A_ANCHOR | lu | translategemma-12b | 27 | 28 | -1 | 5 | 1 | 0.8028 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, floorMeasured, codeTotalsNotUp |
| A_ANCHOR | na | index-translate-9b | 36 | 22 | 14 | 6 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A_ANCHOR | sc | index-translate-9b | 30 | 36 | -6 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| A_ANCHOR | tw | index-translate-9b | 30 | 37 | -7 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A_ANCHOR | za | index-translate-9b | 34 | 36 | -2 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |

Accepted cells: none
