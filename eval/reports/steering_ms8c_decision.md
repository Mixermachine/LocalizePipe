# Steering round ms8c — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 1 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 6/44 rows flip (13.6 %), floor 12.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | tt-Latn | translategemma-12b | 27 | 12 | 15 | 12 | 0.0002747 | 0.004077 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds |

Accepted cells: none
