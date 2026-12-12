# Steering round ms15 — decision

Baseline **A0**, replicate **A0r2**, identity `ec907e04beca07b5`.
Multiplicity: Holm over the **planned** family of 12 comparisons; invalid or missing tests carry p = 1.

- noise floor index-translate-9b: 0/44 rows flip (0.0 %), floor 5.00 rows, pairs 1
- noise floor translategemma-12b: 3/88 rows flip (3.4 %), floor 5.00 rows, pairs 2

| arm | target | family | J base | J cand | drop | floor | p | p(Holm) | accepted | failing |
|---|---|---|---|---|---|---|---|---|---|---|
| T1a | lif-Deva | index-translate-9b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1a | lif-Deva | translategemma-12b | 36 | 9 | 27 | 5 | null | 1 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | lif-Limb | index-translate-9b | 42 | 41 | 1 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1a | lif-Limb | translategemma-12b | 36 | 15 | 21 | 5 | 9.537e-7 | 0.0001943 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | lif-Deva | index-translate-9b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1b | lif-Deva | translategemma-12b | 36 | 3 | 33 | 5 | null | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1b | lif-Limb | index-translate-9b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1b | lif-Limb | translategemma-12b | 36 | 5 | 31 | 5 | 7.916e-9 | 0.00000148 | no | significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| T1c | lif-Deva | index-translate-9b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1c | lif-Deva | translategemma-12b | — | — | — | — | — | — | no | candidate cell missing |
| T1c | lif-Limb | index-translate-9b | 42 | 42 | 0 | 5 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| T1c | lif-Limb | translategemma-12b | 36 | 8 | 28 | 5 | 2.463e-7 | 0.000006642 | no | significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |

Accepted cells: none
