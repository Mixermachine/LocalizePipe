# Steering round phase2e — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 48 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A3 | de | translategemma-12b | 3 | 2 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A3 | fr | translategemma-12b | 1 | 1 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant |

Accepted targets: none
