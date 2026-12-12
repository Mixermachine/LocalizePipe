# `sa` on four families — gate 0 for the A3 steering entry

Run: `steering-phase2f` (A0 baseline, A3 candidate), judged 2026-12-06. 5 judge calls; 3 verdicts carried
(12b A0, 12b A3, 27b A0) because they judged identical bytes.

| family | A0 (baseline) | A3 (candidate) | verdict |
|---|---|---|---|
| translategemma-12b | 28C, 4 ok, U 1 | 13C, 4 ok, U 0 | harm 2507→566, dominance ok, pAdj 0.026 — **accepted** |
| translategemma-27b | **language_failure**, 37C | 7C, 10 ok, U 1 | failure → working; **unpaired, cannot be accepted** |
| index-translate-9b | **language_failure**, 41C | 28C, 8 ok, U 1 | failure → working; **unpaired, cannot be accepted** |
| index-translate-35b | 37C, 4 ok | **language_failure**, 41C | **worse** — refused |

Decision written to `eval/reports/steering_phase2f_decision_ladder_sa.json`: 2 comparisons (12b, 27b),
**0 accepted targets**, because a target requires both selection families to pass and 27b's baseline failed
outright.

## What this means

A3 clearly helps `sa`: it halves harm on 12b and turns two outright failures into scored cells with 8–10 usable rows.
But the acceptance rule cannot express "failed → working": a `language_failure` baseline has one synthetic row, so
there is nothing to pair, the comparison is marked invalid, and p enters Holm as 1.

That is §7c-B, now with evidence rather than speculation. Two options:

1. **Cell-level acceptance** for exactly this shape: baseline `language_failure`, candidate `scored`, candidate
   `ok ≥ floor` usable rows and harm below the family floor. Requires a cell-level statistic and its own noise floor,
   because it is weaker evidence than a paired test.
2. **Give failed cells row identity** (the original §7c-B): re-judge `sa` baselines with per-row verdicts so pairing
   becomes possible at all. Costs a new instrument id and re-judging; makes the question answerable for every
   language where the baseline failed.

Until one is chosen, `A3/sa` is accepted on 12b and **not promoted** — promoting on one family would be exactly the
error the gate exists to prevent.
