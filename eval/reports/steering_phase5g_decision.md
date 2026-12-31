# Steering round phase5g — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 6 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 11/264 rows flip (4.2 %), floor 5.00 rows, pairs 6

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_MEAN | as | translategemma-12b | 12 | 10 | 2 | 5 | 0.7266 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_MEAN | cy | translategemma-12b | 13 | 11 | 2 | 5 | 0.7539 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise |
| A_MEAN | dv | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| A_MEAN | si | translategemma-12b | 12 | 6 | 6 | 5 | 0.07031 | 1 | no | significant, secondaryCodesDoNotRise |
| A_MEAN | so | translategemma-12b | 14 | 11 | 3 | 5 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_MEAN | ug | translategemma-12b | 16 | 32 | -16 | 5 | 0.001544 | 0.03555 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease |

Accepted cells: none
