# Icelandic across four families — 2026-12-07

Instrument `ec907e04beca07b5`, policy `d2f420cf`, reviewer `openai/gpt-6.2-sol`/`medium`.
This closes the coverage gap from the 02:00 round, which measured `is` on 2 of 4 families.

## Measured

| family | config | score | ok | C | U | stable criticals | cleared | new critical |
|---|---|---|---|---|---|---|---|---|
| 12b | A0 | 5.11 | 18 | 7 | 0 | 6 | — | — |
| 12b | A_FULL | 5.68 | 21 | 5 | 1 | 6 | 0 | [39] |
| 12b | A_BTN | 4.89 | 19 | 7 | 1 | 6 | 0 | [27] |
| 27b | A0 | 6.02 | 21 | 5 | 0 | 5 | — | — |
| 27b | **A_FULL** | 6.25 | 22 | **1** | 0 | 5 | **[2,43]** | [39] |
| 27b | A_BTN | 6.59 | 24 | 4 | 1 | 5 | [2] | [24,39] |
| 9b | A0 | 6.59 | 22 | **1** | 1 | [2] | — | — |
| 9b | A_FULL | 6.70 | 24 | 2 | 1 | [2] | 0 | [1] |
| 9b | A_BTN | 6.48 | 24 | 3 | 1 | [2] | 0 | [21,42] |
| 35b | **A0** | **6.82** | 27 | 6 | 1 | 6 | — | — |
| 35b | A_FULL | 6.82 | 25 | 5 | 1 | 6 | [25] | [22,40] |
| 35b | A_BTN | 6.36 | 25 | 5 | 1 | 6 | 0 | [8,40] |

## Noise floor, measured this round

| family | flips on identical bytes | floor |
|---|---|---|
| translategemma-12b | 4/44 (9.1 %) | 8 rows |
| translategemma-27b | 7/44 (15.9 %) | 14 rows |
| index-translate-9b | 7/44 (15.9 %) | 14 rows |
| index-translate-35b | 1/44 (2.3 %) | 5 rows |

The 35b floor rests on a single replicate pair and is the lowest measured anywhere; it is not a property to rely on.

## Conclusions

1. **No arm passes the clear rule on any family.** Every candidate trades: `A_FULL` on 27b clears 2 of 5 stable
   criticals and cuts 5 → 1, then introduces a new critical on row 39.
2. **The Icelandic defect is not one thing.** 9b has a single critical (row 2, `Discard draft`); 35b has six
   (rows 5, 7, 25, 28, 42, 44); 12b has six different ones. No single directive can target that set, which is
   consistent with every arm moving one family and damaging another.
3. **Ship `is` on 9b with no directive.** One critical is the fewest of any measured configuration. 35b scores
   higher on average (6.82, 27 ok) but carries six criticals; criticals outrank polish in the operator's severity
   order, so 9b remains the shipping family.

## Spend

8 translations (free), 12 judge calls ≈ $0.30. Programme total for `is` + `cnr-*`: 38 calls, ≈ $1.09.

## Reproduction

```
node .pi/scripts/analyse_is_four_family.js          # this table, from the stored verdicts
node .pi/scripts/check_measurement_coverage.js --round=phase4a --also=phase3a,phase3b   # green
```
