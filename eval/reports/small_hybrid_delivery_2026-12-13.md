# SMALL_HYBRID — delivery claim (2026-12-15)

Plan: `eval/plans/2026-12-13-small-hybrid-coverage.md` (ship runbook S1–S7). This file replaces the
2026-12-13 "delivery readiness statement" (which said "do not ship"); the hold was lifted by the operator on
2026-12-14 and the runbook was executed to the end. Every number below is in the shipping dataset and every gate
is re-run by one command (§7).

## 1. What ships

- **Routing mode:** `SMALL_HYBRID` = `translategemma-12b` + `index-translate-9b`. 271 languages (`en` is `SOURCE`),
  four family cells per language. The two heavy families (`translategemma-27b`, `index-translate-35b`) are
  **unmeasured at this delivery** (operator decision `heavy-families-contract`); their cells carry no `harmRate`
  and `EXTENDED_HYBRID` resolves from the measured small families only.
- **Shipping dataset:** `dsv-f8ae693e8af2b9b4` (`eval/dataset/routing_dataset.json`), content digest
  `a6c1e505b045444b`, exported from v3 evidence and promoted in S5.
- **Instrument:** `ec907e04beca07b5` = `openai/gpt-6.2-sol`, thinking `medium` declared in
  `eval/judge_instrument_declaration.json`; all 515 selected cells were judged on it.
- **Rating rule (operator decision `score-mapping-v3`, no 0–10 score):** `harmRate = harm / (N × 100)` with the
  severity ladder 0:100, 1:10, 2:3, 3:1, 4:0 — **lower is better**. `NOT_RECOMMENDED` if the cell is a
  `language_failure` knockout (the only knockout, decision `d-knockout`) or `script_fidelity < 9.0` or
  `placeholder_markup_integrity < 7.0`; otherwise `EXCELLENT ≤ 0.0231`, `GOOD ≤ 0.0687`, `ACCEPTABLE ≤ 0.1205`.
  The cuts live once in `eval/scripts/lib/tier_rule.js`; the runtime contract (`Severity.kt`, `ModelRouting.kt`,
  `GeneratedCell.harmRate`) compares harmRate lower-is-better.
- **Directives:** 123 supplied directives (`custom_steering_instructions.json`), 244 measured cells steered under
  the current text (`measured_under_current_text`), 271 base cells.

## 2. The measured table

540 non-source small-family cells: **515 measured** (12b 258, 9b 257), **25 unmeasured**.

| tier | cells |
|---|---|
| EXCELLENT | 50 |
| GOOD | 86 |
| ACCEPTABLE | 43 |
| NOT_RECOMMENDED | 336 |
| unmeasured | 25 |

- **Knockouts:** 114 cells (`language_failure` only).
- **Support:** 108 `SUPPORTED`, 162 `INDETERMINATE` (no language is `UNSUPPORTED_LOCAL`: that state requires all
  four families measured and the heavy families are unmeasured at this delivery).
- **Best small family:** `translategemma-12b` 90 languages, `index-translate-9b` 178, none 2.
- **RED (small hybrid, measured and below ACCEPTABLE):** 160 = **140 floor** (both small families measured, none
  reaches ACCEPTABLE) + **20 partial** (one small family unmeasured) + **0 capped**; **2 unmeasurable** (`sc`,
  `tk-Cyrl`). Recorded in `eval/steering/routing_small_hybrid_red_set.json` + `.sha256` (datasetId = contentHash).
- **Runtime behaviour (fixed 2026-12-15):** every language whose best measured small-family cell is
  NOT_RECOMMENDED is refused by default with the override hint — all **160 RED** (140 floor + 20 partial) in
  Small hybrid and in Extended hybrid. The 2 unmeasurable targets (`sc`, `tk-Cyrl`) are refused by default
  (`red-57-unmeasurable`); both refusals are overridden by `Allow translating below-bar or unmeasured languages`
  (Settings ▸ Advanced ▸ Quality). Extended hybrid is **hidden** from the wizard and settings until the heavy
  families are measured; a stored EXTENDED resolves to Small hybrid.
- **22 of 25 unmeasured cells are in 23 languages** (21 languages missing one small cell, 2 languages missing
  both); the remaining cells are the heavy families.

## 3. Settlement: what "well evaluated" means here

Audit `eval/reports/small_hybrid_coverage.json` over the qualified strict-E bytes (complete `cellState`: 44 rows,
prompt `v5-raw-delivery-and-named-language`, options recorded at temperature 0; strict-E directive match):

| state | cells |
|---|---|
| SETTLED_SCORED (two concordant verdicts, same bytes) | 401 |
| SETTLED_REFUSED (two concordant refusals, same bytes) | 114 |
| INDETERMINATE (2–1 split survived a third judgement) | 17 |
| NONCANON_ONLY (no canonical verdict) | 2 (`fj`, `or` on 12b) |
| NOTHING (no qualifying translation) | 6 |
| SOURCE | 2 (`en`) |

- **17 INDETERMINATE** cells are byte-identical 2–1 splits after a third draw; they are recorded outcomes, never
  capability verdicts, and count as unmeasured. During the sweep the second draw disagreed with the first on
  **13 of 188** two-draw cells (6.9 %) — the judge is not stable on identical input; that is why settlement needs
  two agreeing draws and why a split stays unmeasured.
- **2 NONCANON_ONLY** (`fj`, `or` on 12b) exhausted the 3-attempt judgement cap on model-shape/evidence
  validation failures across passes; they remain unmeasured.
- **6 NOTHING** cells (`ber-Tfng/9b`, `grt-Beng/12b`, `ik/9b`, `pi/12b`, `rhg-Latn/9b`, `ss/12b`): local
  generation is blocked deterministically by Ollama's token-repeat safety guard (`HTTP 500 prediction aborted,
  token repeat limit reached`); recorded in `eval/runs/steering-s3gap/_generation_failures.json`. `ms-Arab`'s
  retry stalled the same way, but its `regen-2026-12-04` translation qualifies and is judged normally.
- **Sweep spend: 956 of the 1,011-call ceiling** (417 before the pause, 193 + 7 + 187 + 125 + 21 + 3 + 3 in the
  resumed passes). The 329 verdicts written before the provider outage were kept, not re-bought.
- **Population statement (from the steering-ceiling analysis, plan §S7):** 88/123 directives on 12b and 106/123
  on 9b move harm less than the judge noise floor; directive wording is not what this delivery is deciding.

## 4. Limits (stated, not hidden)

1. **Model identity is tag + temperature 0** (operator decision A): no digest differentiation; the two campaign
   halves recorded as "v2" carry no 0.1 evidence (one is provably 0.0 by plan+runner, the other has no recorded
   options and is not load-bearing).
2. **Cuts are fitted in-sample** on this instrument (`0.0231 / 0.0687 / 0.1205` derive from the harm ladder);
   they are a declared rule, not cross-validated thresholds.
3. **Judge same-bytes disagreement is real** (§3): 17 splits and 13/188 second-draw disagreements. No single-draw
   cell is ever selected; a 1–1 split with no third verdict is not settled.
4. **Heavy families are unmeasured** (`heavy-families-contract`): heavy cells carry no harmRate; no hybrid
   resolves to a heavy family; Extended hybrid is hidden from the UI; `UNSUPPORTED_LOCAL` stays 0 because that
   support state requires all four families measured.
5. **25 small-family cells are unmeasured** for the three causes above; 23 languages carry at least one.
6. **2 NONCANON_ONLY cells** got no canonical verdict (attempt cap), **6 cells** have no qualifying translation.

## 5. Gates (S7)

All green at hand-off:

- `node eval/scripts/verify_routing_contract.js` — 16/16 checks pass (identity, rule, selection, settlement
  bijection with the audit, support/best/minSufficient, RED sidecar, directive identity, priming).
- `check_v3_source.js`, `check_rating_rule.js`, `check_judge_effort.js`, `check_operator_decisions.js`,
  `check_unmeasured_targets.js` (record now 2: `tk-Cyrl` and `sc`), `check_measurement_coverage.js --round=sweep-1`.
- `generate_routing_kotlin.js --check` — 4 generated files match the export.
- Kotlin suite: `gradlew test --no-build-cache --rerun-tasks` → **407 tests, 6 skipped (opt-in live), 0 failed**
  (including `LanguageRoutingTest`, `RoutingSnapshotTest` golden regenerated, `ModePolicyTest`, `SeverityTest`,
  `ModelRoutingTest`, `LanguageEvidenceReportTest`, `TranslationPolicyTest`). The opt-in live spillover test
  (`HeavyModelSpilloverLiveTest`, needs the 22 GB 35B model) is environment-bound: with it enabled on the dev
  machine Ollama's llama-server exits `std::bad_alloc` (20 GB free of 31 GB) — not a code regression; its policy
  preconditions were updated to the heavy-families contract (below-bar override).
- Coverage exclusions for the shipped round: `eval/runs/steering-sweep-1/_coverage_exclusions.json` — 536 heavy
  cells + 18 small-family gaps declared with a reason.
- `record_red_set.js --check` — red set + `.sha256` match the table.

## 6. What changed from the 2026-12-13 statement

The earlier statement listed 14 settled cells, a 40 % flip rate from five cells, and three open decisions. Those
five-cell flips were the signal that produced the settlement design; the full sweep then measured the flip rate
at 6.9 % (13/188 second draws) and the decision rule was settled as in §1. The delivery is now made on 515
twice-settled cells on the canonical instrument, with the 25 residual cells recorded as unmeasured.

## 7. Reproduce the whole claim

```
node eval/scripts/reproduce_small_hybrid_claim.js
```

Runs, in order: rating rule → v3 source → judge instrument → operator decisions → red set → unmeasured targets →
measurement coverage → export determinism vs the shipping contentHash → routing contract → generated Kotlin →
review summary. Expected last line: `claim reproduces: ok`.
