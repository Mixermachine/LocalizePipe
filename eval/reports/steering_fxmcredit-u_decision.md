# Steering round fxmcredit-u — decision

Baseline **A0**, replicate **A0r2**, identity `aaaaaaaaaaaaaaaa`.
Multiplicity: Holm over the **planned** family of 2 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 0/88 rows flip (0.0 %), floor 5.00 rows, pairs 2
- noise floor translategemma-27b: 0/88 rows flip (0.0 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | kg | translategemma-12b | 16 | 0 | 16 | 5 | 0.00003052 | 0.00006104 | no | dualBound, abstention |
| A1 | kg | translategemma-27b | 16 | 0 | 16 | 5 | 0.00003052 | 0.00006104 | no | dualBound, abstention |

Accepted cells: none
