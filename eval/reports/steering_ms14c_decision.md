# Steering round ms14c — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 1 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 2/44 rows flip (4.5 %), floor 5.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | uz-Cyrl | translategemma-12b | 21 | 9 | 12 | 5 | 0.007538 | 0.02266 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: none
