# Round 1 — Icelandic and Montenegrin Cyrillic (2026-12-07)

Instrument `ec907e04`, policy `d2f420cf`, reviewer `openai/gpt-6.2-sol`/`medium` for every cell in this report.
Baseline: `steering-phase3a-A0` (7 cells, $0.189). Replicate: `steering-phase3a-A0r2` (7 cells, $0.189).
Round 1 candidates: `steering-phase3b-A_{FULL,BTN,ICU}` (8 cells, $0.216).

## Noise floor (this round's own measurement)

| family | pairs | flips | rate | floor rows /44 |
|---|---|---|---|---|
| index-translate-9b | 3 | 17 / 132 | 12.9 % | 11.3 |
| index-translate-35b | 2 | 11 / 88 | 12.5 % | 11.0 |
| translategemma-12b | 2 | 8 / 88 | 9.1 % | 8.0 |

The judge disagrees with itself on roughly **one row in eight** when nothing changed. Any claim smaller than
~8–11 rows is indistinguishable from that.

## Decisions: 0 accepted

| arm | tag / family | ok | criticals | clear-rule outcome |
|---|---|---|---|---|
| `A_FULL` | `is` / 9b | 22 → **24** | 1 → 2 | refused: row 2 not cleared, **new critical row 1**, new major 29, new deterministic `29:escaped-percent-lost` |
| `A_BTN` | `is` / 9b | 22 → **24** | 1 → 3 | refused: row 2 not cleared, new criticals 21, 42, new majors 23, 24, 29 |
| `A_ICU` | `cnr-Cyrl` / 35b | 33 → **28** | 1 → 2 | refused: row 44 not cleared, new critical 39, new major 18, abstention 0 → 1 |

Decision files: `eval/reports/steering_phase3b_decision_clear_2b_{full,btn,icu}.json`.

## What the round actually learned

**1. Row 2 is not a verb-form defect.** The source is `Discard draft`, and the three judgements are:

```
A0      Forskrifinn burt      (not Icelandic for this)
A_FULL  Forsvipa drögum       (wrong)
A_BTN   Forsíða               (front page)
```

The infinitive directive (`A_BTN`) made it worse, not better: the model does not know the concept, so a
morphology instruction only moves the error. The plan's hypothesis that this row was a button-form defect is
**refuted**, and the hypothesis is retracted rather than reinterpreted.

**2. Completeness directives buy ok rows and pay in criticals.** `A_FULL` gains +2 ok on `is`/9b and +3 ok on
`is`/12b, while introducing new criticals on both and a lost `%` escape on row 29. A trade, not an improvement,
and the clear rule refuses trades by construction.

**3. `A_ICU` is confirmed as a no-op-to-negative on the shipping cell.** 35b's single defect (row 44) is a split
future (`преписат ће`), not ICU plumbing. On 9b, where the deterministic ICU defects live, `A_ICU` cleared none of
the two stable criticals and created a new one on row 44.

**4. A completeness directive is destructive on a clean language.** `A_FULL` on `cnr-Latn` (0 criticals before):
9b 33 → 27 ok with 4 new criticals; 12b 28 → 24 ok with 9 new criticals and a new `currency-detached` finding.
This is the concrete reason `cnr-Latn` gets no entry, and the reason a guard for it would be vacuous rather than
protective.

**5. Two "defects" in the old-instrument table were judge noise.** `cnr-Latn`/12b showed 2 criticals on the
2026-12-04 instrument; judged twice live, **neither is stable**. Any directive credited with fixing them would
have been credited with noise.

## Consequence for shipping

- `is` on 9b: **stay at A0** (22 ok, 1 critical, 1 abstention). Two directives each added 2 ok rows and 2–3 new
  criticals; on a 44-row cell with an 11-row noise floor, that is not an improvement. `is` needs no entry to ship.
- `cnr-Cyrl` on 35b: A0 (33 ok, 1 critical) is better than either candidate. Round 2 tests the one directive that
  targets the actual remaining defect: `A_FUT` (joined future tense), on 35b only, 1 translation + 1 judgement.
- `cnr-Latn`: unchanged, and now with measured evidence that changing it would be harmful.

## Spend

Round 0 14 calls ($0.378) + Round 1 8 calls ($0.216) = **22 calls, $0.594** of the 26-call base / 40-call cap.
