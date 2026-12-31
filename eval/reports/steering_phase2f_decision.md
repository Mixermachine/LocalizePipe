# Steering round phase2f — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 1 comparisons; invalid or missing tests carry p = 1.

- noise floor translategemma-12b: 17/220 rows flip (7.7 %), floor 6.80 rows, pairs 5
- noise floor translategemma-27b: 5/44 rows flip (11.4 %), floor 10.00 rows, pairs 1

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| A3 | sa | translategemma-12b | 28 | 13 | 15 | 6.8 | 0.00149 | 0.0005461 | **yes** | significant, secondaryCodesDoNotRise |

Accepted cells: A3/sa/translategemma-12b
