# Steering round phase5c — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 2 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 18/352 rows flip (5.1 %), floor 5.00 rows, pairs 8
- noise floor translategemma-12b: 23/352 rows flip (6.5 %), floor 5.75 rows, pairs 8

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_CUR | bh | index-translate-9b | 25 | 24 | 1 | 5 | 1 | 0.2266 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A_CUR | os | index-translate-9b | 13 | 9 | 4 | 5 | 0.2891 | 0.1567 | no | dropHalf, aboveFloor, significant |

Accepted cells: none
