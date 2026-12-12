# Steering round phase3e — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 1 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-35b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2
- noise floor index-translate-9b: 3/132 rows flip (2.3 %), floor 5.00 rows, pairs 3
- noise floor translategemma-12b: 3/88 rows flip (3.4 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_IJEK | cnr-Cyrl | index-translate-35b | 1 | 0 | 1 | 5 | 1 | 0.06543 | no | aboveFloor, significant, abstentionAndCompensationBothBounds, gate7 |

Accepted targets: none
