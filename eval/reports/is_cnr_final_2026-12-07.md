# Closing report — Icelandic and Montenegrin (2026-12-07, final)

Instrument `ec907e04beca07b5`, policy `d2f420cf`, reviewer `openai/gpt-6.2-sol`/`medium`.
This closes the programme: every language measured on all four families, every decision recorded, nothing running.

## What per-model steering did (round phase4b, 5 calls)

Texts were written per model, from the critical rows each family actually has — the lever the four-family
run identified and the earlier rounds never pulled.

| tag | family | no directive | per-model text | verdict on the rule |
|---|---|---|---|---|
| `is` | 27b | 5.91 · 21 ok · **3 C** | **7.16 · 28 ok · 0 C** | refused: one stable critical became `major`, not `ok` |
| `is` | 35b | 6.82 · 27 ok · 6 C | 6.48 · 24 ok · 4 C | worse: new critical row 40, new `currency-detached` row 24 |
| `cnr-Latn` | 35b | 7.16 · 29 ok · **8 C** | **8.52 · 36 ok · 0 C · 0 U** | refused: 2 of 8 stable criticals remain (rows 24, 44) |
| `cnr-Latn` | 27b | 7.16 · 30 ok · 8 C | 7.39 · 27 ok · 0 C | refused: ok −3, new majors 12 and 18 |

`is`/27b and `cnr-Latn`/35b are the two largest improvements measured all night: **+7 ok rows each and every
critical removed or downgraded**, with no new critical, no new major, and a score gain of +1.25 and +1.36.

## Why neither is promoted

1. **`is`/27b**: 2 of 3 stable criticals cleared to `ok`; row 42 (`%1$s's digital identity was reset`) was
   downgraded to `major`, not cleared. All other clauses pass — ok up 7, abstention unchanged, score up, no new
   major, no new critical. The rule refuses because `major` is not `ok`, by design: that clause exists to stop a
   candidate converting defects into milder defects and calling it a fix.
2. **`cnr-Latn`/35b**: rows 24 and 44 remain critical. Row 24 is `"$%s / month"` rendered `"%s / mjesečno"` — the
   **currency symbol is dropped**, a mechanical defect a directive can fix. Row 44 is the long synchronization
   string.
3. **Confirmation was never bought** for either cell (2 calls), so even a clean pass could not be accepted.

## What this means for the product

- **Per-model steering works and is currently unshipable.** The wins above exist only because different families
  get different texts. `custom_steering_instructions.json` holds **one instruction per language**, so shipping
  `is`/27b's text would apply it to 9b and 35b too, where it is worse. A per-model directive format is a product
  change, not a measurement.
- **Shipping recommendation, unchanged where the format allows it:** `is` on 9b with no directive; `cnr-Latn`
  untouched; `cnr-Cyrl` excluded (`eval/language_status.json`).
- **`cnr-Latn` has 8 criticals on 27b and 35b with no directive** — so the routing default (12b) is the only thing
  keeping it presentable. That is a routing finding, not a steering one.

## Decisions for the operator

1. Does `critical → major` count as cleared when every other clause passes (opposite-side defects do not rise,
   ok rows up 7, score up 1.25)? If yes, `is`/27b is a promotion candidate after one confirmation call.
2. Buy the confirmation pair (2 calls) for `is`/27b and `cnr-Latn`/35b?
3. Does the product want per-model directives? Without it, none of tonight's largest gains can ship.

## Coverage and spend

- `node .pi/scripts/check_measurement_coverage.js --round=phase4b --also=phase3a,phase3b,phase4a` — `is` and
  `cnr-Latn` cover 4 families; `cnr-Cyrl` excluded by policy.
- Programme total: **47 judge calls, ≈ $1.36**. No translation spend (local GPU).

## Artefacts

```
eval/reports/is_cnr_shipping_2026-12-07.md        Montenegrin decision + evidence
eval/reports/is_four_family_2026-12-07.md         Icelandic across 4 families
eval/reports/open_decisions_2026-12-07.md         what is deliberately not done
eval/reports/steering_phase4b_decision_clear_4b.json   per-model decisions, self-checked
eval/language_status.json                          cnr-Cyrl non-working (policy)
.pi/scripts/analyse_is_four_family.js, check_measurement_coverage.js
```
