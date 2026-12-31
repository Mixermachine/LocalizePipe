# Steering round msconf — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 1 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 7/44 rows flip (15.9 %), floor 14.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | tt-Latn | translategemma-12b | 26 | 11 | 15 | 14 | 0.00006104 | 0.01463 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds |

Accepted cells: none
