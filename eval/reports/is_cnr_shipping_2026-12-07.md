# Shipping decision — Icelandic and Montenegrin (2026-12-07)

Instrument `ec907e04beca07b5`, policy `d2f420cf`, reviewer `openai/gpt-6.2-sol`/`medium`, 44-row cells.
Noise floor measured this night on the same instrument: 9b 12.9 %, 35b 12.5 %, 12b 9.1 % of rows flip when the
bytes do not change (§`eval/reports/is_cnr_round1.md`).

## The answer

**Both languages ship as they are today, and one existing entry should be deleted.**

| tag | shipping family | today's entry | decision |
|---|---|---|---|
| `is` | index-translate-9b | none | **keep none.** A0: 22 ok, 1 critical, 1 abstention |
| `cnr-Cyrl` | index-translate-35b | 47-word directive | **remove it.** A0 beats it by 11 harm points and 4 ok rows |
| `cnr-Latn` | index-translate-9b | 28-word directive | untouched; no round touched it, and a completeness directive on it produced 4 new criticals |

## The evidence on the one cell that has an entry

`cnr-Cyrl` / `index-translate-35b`, harm = severity-ladder cost over the 44 rows (lower is better; a
`wrong_language` row costs 100, meaning 10, grammar/register 3, form 1):

| configuration | ok rows | critical | majors | abstention | harm | score |
|---|---|---|---|---|---|---|
| **A0 — no directive** | **33** | 1 (`meaning`) | 2 | 0 | **42** | **8.41** |
| A_IJEK — Ijekavian as a rule, lint clean | 30 | 0 | 1 | 1 | 43 | 8.18 |
| A_SHIP — my rewrite of the entry | 30 | **5 `wrong_language`** | 5 | 1 | — | 7.16 |
| A_FUT — joined future tense | 30 | 1 | 2 | 1 | — | 7.95 |
| **A_INC — the entry shipped today** | 29 | 0 | 3 | 1 | **53** | 7.84 |

The shipped directive removes the single critical and costs 4 ok rows, 1 abstention and **11 harm points**.
Its text is also not lint-clean: it contains `never` (negative priming) and `characters` (a corpus word).

The rewrite that dropped those words (`A_SHIP`) was much worse: 5 rows came out in **Ekavian** Serbian
(`промене`, `обавештења` where Montenegrin wants `промјене`, `обавјештења`) and were judged `wrong_language` —
the top of the operator's severity order. The incumbent's parenthetical examples were load-bearing. Enforcing
Ijekavian as a rule instead (`A_IJEK`) recovers that: 0 criticals, no `wrong_language`, harm 43 — statistically
indistinguishable from empty.

## Why nothing is promoted

- `is`: two directives each bought 2 ok rows and paid 2–3 new criticals. Row 2 (`Discard draft` →
  `Forskrifinn burt`) is a lexical gap, not a form defect; a morphology directive rendered it `Forsíða`.
- `cnr-Cyrl`: every candidate loses to empty on harm, and empty is what removing the entry gives.
- `cnr-Latn`: a completeness directive cost 6 ok rows and added 4 criticals on 9b, 4 ok and 9 criticals on 12b.
  Its two "criticals" on the 2026-12-04 instrument are **not stable** under re-judging: they were noise.

## What this requires

Removing the `cnr-Cyrl` entry is a `src/` change (regenerate `SteeringGenerated.kt`) and therefore an operator
decision, not an agent one. It is the only change this night justifies, and it is a deletion, not a new text.

If the operator prefers to keep a `cnr-Cyrl` entry, the only measured alternative that is not worse than empty on
`wrong_language` is `A_IJEK` (harm 43 vs 42, lint clean, 0 criticals) — a defensible choice for a policy that
prefers no critical row over a lower total, but not an improvement on harm.

## Spend

26 judge calls, **$0.79**: Round 0 14, Round 1 8, four single-cell rounds 4. Base budget 26, cap 40.

## Reproduction

```
eval/runs/steering-phase3a-A0{,-A0r2}     baselines + replicate (14 cells)
eval/runs/steering-phase3b-A_{FULL,BTN,ICU}   Round 1 (8 cells)
eval/runs/steering-phase3{c,d,e}-A_{FUT,SHIP,INC,IJEK}   single-cell rounds
eval/reports/steering_phase3{b,d,e}_decision_*.json   decisions, self-checked
```
