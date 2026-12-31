# Steering round phase5d — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 1 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 18/352 rows flip (5.1 %), floor 5.00 rows, pairs 8
- noise floor translategemma-12b: 23/352 rows flip (6.5 %), floor 5.75 rows, pairs 8

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_LANG | an | translategemma-12b | 6 | 4 | 2 | 5.75 | 0.625 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |

Accepted cells: none
