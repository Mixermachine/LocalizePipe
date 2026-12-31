# Steering round phase4b — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 4 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-35b: 0/88 rows flip (0.0 %), floor 5.00 rows, pairs 2
- noise floor translategemma-27b: 1/88 rows flip (1.1 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A_PM | cnr-Latn | translategemma-27b | 8 | 0 | 8 | 5 | 0.007813 | null | no | significant |
| A_PM | cnr-Latn | index-translate-35b | 8 | 0 | 8 | 5 | 0.007813 | null | no | significant |
| A_PM | is | translategemma-27b | 3 | 0 | 3 | 5 | 0.25 | null | no | aboveFloor, significant |
| A_PM | is | index-translate-35b | 3 | 2 | 1 | 5 | 1 | null | no | dropHalf, aboveFloor, significant |

Accepted cells: none
