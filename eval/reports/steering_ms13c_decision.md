# Steering round ms13c — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 1 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 3/44 rows flip (6.8 %), floor 6.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | bjn-Latn | translategemma-12b | 22 | 14 | 8 | 6 | 0.05737 | 0.6776 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds |

Accepted cells: none
