# phase5a — small-model cohort round (2026-12-08)

Instrument `ec907e04beca07b5`, policy `d2f420cf`, reviewer `openai/gpt-6.2-sol`/`medium`.
Pre-registration: `eval/runs/steering-phase5a/_round_plan.json` (rule `ladder`, cohort of 8 reachable languages,
`holmN 32`, FWER 0.05, arms hash bound). Suites: `check_steering_decision.js` **25/25**.

## What was measured

Baseline is **the directive each language ships today** (24–36 words), not an empty text — an empty A0 would have
measured a language state that does not exist. Two candidates per language, written per model from that model's own
critical rows, each clearing the harness's 3-word axis delta:

| | 9b | 12b |
|---|---|---|
| `A_LANG` | script/language directive, 41 words | same axis, family-specific clauses |
| `A_MEAN` | completeness/meaning, 40 words | family-specific clauses |

64 judge calls: 16 baselines, 16 replicate cells, 32 arm cells (one retry after `translategemma-12b/dz` failed three
judgements on invalid v3 responses; the cell stays unmeasured and is reported as such).

## Result: 0 of 32 cells accepted

| arm | tag | family | harm | better/worse | raw p | pAdj@32 | blocked by |
|---|---|---|---|---|---|---|---|
| A_LANG | `an` | 9b | 2200 → 1218 | 13/4 | 0.049 | 1.000 | significance |
| A_MEAN | `os` | 9b | 1347 → 630 | 16/5 | 0.027 | 0.851 | dual bound, abstention |
| A_MEAN | `bh` | 9b | 2538 → 2005 | 14/4 | 0.031 | 0.988 | dual bound, abstention |
| A_MEAN | `io` | 12b | 1194 → 729 | 16/10 | 0.327 | 1.000 | significance |
| A_LANG | `os` | 12b | 1379 → 918 | 10/12 | 0.832 | 1.000 | dual bound |

Every other comparison fails more clauses, and several arms are actively worse: `bh`/12b harm 1175 → **3123**,
`nr`/12b 1448 → **1990**, `dz`/9b 1833 → **2207**.

**The binding constraint is multiplicity width, and it is arithmetic, not judgement.** At `holmN = 32` a cell needs
p < 0.0016 to pass; a 44-row cell reaches that only with roughly 14 discordant rows all in one direction. The largest
real effect here (`an`/9b, harm −982, 13 better / 4 worse) sits at p = 0.049, which becomes 1.000 after correction.

At width 1, five cells would have p < 0.05 — but two of those five fail dominance, two fail the dual bound, and one
fails both, so **none** of them would actually pass even then:

| cell | p | dominance | dual bound | would pass at width 1 |
|---|---|---|---|---|
| `A_LANG an` 9b | 0.049 | ok | ok | **yes** |
| `A_MEAN os` 9b | 0.027 | ok | fail | no |
| `A_MEAN bh` 9b | 0.031 | ok | fail | no |
| `A_MEAN os` 12b | 0.021 | fail | ok | no |
| `A_LANG bh` 12b | 0.0002 | fail | fail | no |

## What this settles

1. **One genuine acceptance exists in this data.** `A_LANG` on `an`/9b removes 982 severity-harm points with a
   dominance-clean ladder, both bounds intact and no abstention rise; it fails only because 32 comparisons were
   pre-registered. That is a candidate, not a proven improvement, and it needs either a single-comparison round or a
   confirmation judgement to become one.
2. **Per-model texts do not uniformly help.** The same axis that wins on `bh`/9b (harm −533) destroys `bh`/12b
   (harm +1948). This is the fifth independent observation of the same asymmetry and the strongest argument yet for
   per-model directives as the product format.
3. **The dual bound is doing real work.** Four of the five best effects move ambiguous currency rows from ok to
   uncertain; without that clause three of them would look like wins.
4. **Dominance refuses large, uneven gains.** `A_MEAN an`/12b drops 317 harm while worsening 14 rows against 7
   improvements. That is the clause behaving as designed, not a defect.

## Recommended next step (not executed)

Pre-register **one arm per cell** for `an`/9b (`A_LANG`) and `os`, `bh` on 9b (`A_MEAN`), which drops `holmN` to 3 and
makes the effect size the deciding question rather than the correction width. Cost: 2 confirmation calls plus the
dual-bound work that `os` and `bh` need first.

## Spend

Programme total to date: 114 judge calls, about **$3.30**. No translation spend (local GPU).

## Reproduction

```
eval/reports/steering_phase5a_decision_phase5a.json    the decision, self-checked
eval/runs/steering-phase5a/_round_plan.json            pre-registration, arms hash bound
node .pi/scripts/check_measurement_coverage.js --round=phase5a
```
