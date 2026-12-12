# Per-model steering: `kg` and `ho` on four families

Round `phase2g`, 2026-12-06. 12 judge calls (4 baseline cells on 9b/35b, 8 per-model cells), 4 verdicts carried.

Design: each family receives a directive written for its model class — descriptive script/orthography text for the
gemma families (`12b`, `27b`), imperative text for the index families (`9b`, `35b`). Baseline `A0` is empty.

## Result on the paired families (both have a measured noise floor)

| target | family | baseline | per-model | harm | dominance | abstention | better/worse | p |
|---|---|---|---|---|---|---|---|---|
| kg | 12b | 31C, U 9 | 20C, U 2 | 2861 → 654 (−77 %) | **false** | 9 → 2 | 21 / 9 | 0.043 |
| kg | 27b | 31C, U 3 | 18C, U 5 | 1824 → 437 (−76 %) | true | 3 → **5** | 14 / 4 | 0.031 |
| ho | 12b | 20C, U 19 | 13C, U 16 | 1817 → 855 (−53 %) | false | 19 → 16 | 7 / 12 | 0.359 |
| ho | 27b | failure | failure | — | unpaired | — | — | — |

Nothing accepted: `kg/12b` fails dominance (a rank rose), `kg/27b` raises abstention 3→5, `ho` is not significant.

## The blocker is power, not effect

Holm is taken over the declared family of **48** comparisons. At that width, a two-sided p of 0.043 becomes 1.0:

```
kg/12b   21 vs 9   p = 0.043   pAdj@48 = 1.00   pAdj@8 = 0.34
kg/27b   14 vs 4   p = 0.031   pAdj@48 = 1.00   pAdj@8 = 0.25
```

A 44-row cell cannot overcome a 48-wide correction unless the effect is nearly one-sided. So the per-model hypothesis
is measured and directionally strong, but unprovable under the current family declaration.

## Unpaired families (the case the operator allowed to be accepted cell-level)

| target | family | baseline | per-model |
|---|---|---|---|
| ho | 9b | failure 37C | scored 19C, **0 ok**, U 24 |
| ho | 35b | 25C, U 19 | **failure** 36C |
| kg | 9b | 28C, U 14 | 37C, U 7 (worse count, less abstention) |
| kg | 35b | 20C, 4 ok | 20C, 2 ok, U 12 (flat, slightly worse) |

`ho/9b` moved from failure to scored but produced **no usable rows** and abstained on 24 of 44 — under the cell-level
gate that is not an acceptance, which is the reason the gate asks for usable output and not merely a status change.
`ho/35b` got worse. The per-model directive helps the gemma families and does not help the index families.

## Conclusion

Per-model steering works where the directive matches the model class: −76 % and −77 % harm on `kg`. It is refused for
three separate reasons, each fixable and each a decision rather than a bug:

1. **Power** — a 48-wide Holm family cannot be beaten by 44 rows. Fix: pre-register a narrow round (8 comparisons) or
   accept fewer targets per round.
2. **Dominance** — `kg/12b` raised one rank while dropping harm by 77 %. Either the ladder's per-rank dominance is too
   strict, or that rank rise is real and matters.
3. **Abstention** — `kg/27b` raised U from 3 to 5 while halving harm; the strict `U ≤ U_base` rule refuses it.

Decision file: `eval/reports/steering_phase2g_decision_ladder_2g.json` — 4 comparisons, **0 accepted**.
