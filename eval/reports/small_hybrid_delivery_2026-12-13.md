# SMALL_HYBRID — delivery claim (updated 2026-12-18)

Plans: `eval/plans/2026-12-13-small-hybrid-coverage.md` (ship runbook S1–S7) and the operator-authorized
2026-12-18 live re-settlement + `sc` shipment recorded in `eval/steering/small_hybrid_resettle_2026-12-18.json`
and `eval/plans/2026-12-16-steering-judgement-gap.md`. This supersedes the 2026-12-15 delivery claim. Every number
below is in the shipping dataset and every gate is re-run by one command (§7).

## 1. What ships

- **Routing mode:** `SMALL_HYBRID` = `translategemma-12b` + `index-translate-9b`. 271 languages (`en` is `SOURCE`),
  four family cells per language. The two heavy families (`translategemma-27b`, `index-translate-35b`) are
  **unmeasured at this delivery** (operator decision `heavy-families-contract`); their cells carry no `harmRate`
  and `EXTENDED_HYBRID` resolves from the measured small families only.
- **Shipping dataset:** `dsv-95bc0487be8adf33` (`eval/dataset/routing_dataset.json`, contentHash
  `95bc0487be8adf334a8bcede7f4e51000ab6a4f4ff0d1fdbba830467774244ce`, export digest `7cd258181b525189`), exported
  from live v3 evidence after the 2026-12-18 re-settlement and promoted with operator authorization.
- **Instrument:** `ec907e04beca07b5` = `openai/gpt-6.2-sol`, thinking `medium` declared in
  `eval/judge_instrument_declaration.json`; all 514 selected cells were judged on it.
- **Rating rule (operator decision `score-mapping-v3`, no 0–10 score):** `harmRate = harm / (N × 100)` with the
  severity ladder 0:100, 1:10, 2:3, 3:1, 4:0 — **lower is better**. `NOT_RECOMMENDED` if the cell is a
  `language_failure` knockout (the only knockout, decision `d-knockout`) or `script_fidelity < 9.0` or
  `placeholder_markup_integrity < 7.0`; otherwise `EXCELLENT ≤ 0.0231`, `GOOD ≤ 0.0687`, `ACCEPTABLE ≤ 0.1205`.
  The cuts live once in `eval/scripts/lib/tier_rule.js`; the runtime contract (`Severity.kt`, `ModelRouting.kt`,
  `GeneratedCell.harmRate`) compares harmRate lower-is-better.
- **Directives:** **124** supplied directives (`custom_steering_instructions.json`; `sc` added with its 24-word
  confirmed directive), **245** measured cells steered under the current text (`measured_under_current_text`),
  **269** base cells.

## 2. The measured table

540 non-source small-family cells: **514 measured** (12b 259, 9b 255), **26 unmeasured**.

| tier | cells |
|---|---|
| EXCELLENT | 49 |
| GOOD | 85 |
| ACCEPTABLE | 49 |
| NOT_RECOMMENDED | 331 |
| unmeasured | 26 |

- **Knockouts:** 115 cells (`language_failure` only).
- **Support:** **110 `SUPPORTED`**, **160 `INDETERMINATE`** (no language is `UNSUPPORTED_LOCAL`: that state requires
  all four families measured and the heavy families are unmeasured at this delivery).
- **Best small family:** `translategemma-12b` 93 languages, `index-translate-9b` 176, none 1 (`tk-Cyrl`).
- **RED (small hybrid, measured and below ACCEPTABLE):** **159 = 137 floor** (both small families measured, none
  reaches ACCEPTABLE) + **22 partial** (one small family unmeasured) + **0 capped**; **1 unmeasurable**
  (`tk-Cyrl`). Recorded in `eval/steering/routing_small_hybrid_red_set.json` + `.sha256` (datasetId = contentHash).
- **Runtime behaviour:** every language whose best measured small-family cell is NOT_RECOMMENDED is refused by
  default with the override hint — all **159 RED** (137 floor + 22 partial) in Small hybrid and in Extended hybrid.
  The 1 unmeasurable target (`tk-Cyrl`) is refused by default (`red-57-unmeasurable`); refusals are overridden by
  `Allow translating below-bar or unmeasured languages` (Settings ▸ Advanced ▸ Quality). Extended hybrid is
  **hidden** from the wizard and settings until the heavy families are measured; a stored EXTENDED resolves to
  Small hybrid.
- **26 unmeasured small cells are in 25 languages** (24 languages missing one small cell, 1—`tk-Cyrl`—missing
  both); the remaining unmeasured cells are the heavy families.
- **`sc`:** shipped with the confirmed 24-word directive. `sc|translategemma-12b` measures **ACCEPTABLE** (harm
  405, harmRate 0.092045, script 10, placeholder 10; two same-byte verdicts agree); `sc|index-translate-9b` has
  no qualifying translation under the directive (`NOTHING`) and remains unmeasured. `sc` is `SUPPORTED` on 12b.

## 3. Settlement: what "well evaluated" means here

Audit `eval/reports/small_hybrid_coverage.json` over the qualified strict-E bytes (complete `cellState`: 44 rows,
prompt `v5-raw-delivery-and-named-language`, options recorded at temperature 0; strict-E directive match):

| state | cells |
|---|---|
| SETTLED_SCORED (two concordant verdicts, same bytes) | 399 |
| SETTLED_REFUSED (two concordant refusals, same bytes) | 115 |
| INDETERMINATE (2–1 split survived a third judgement) | 17 |
| NONCANON_ONLY (no canonical verdict) | 2 (`fj`, `or` on 12b) |
| NOTHING (no qualifying translation) | 7 (six pre-existing + `sc/9b`) |
| SOURCE | 2 (`en`) |

- **17 INDETERMINATE** cells are byte-identical 2–1 splits after a third draw; they are recorded outcomes, never
  capability verdicts, and count as unmeasured. Judge disagreement on identical input is real; that is why
  settlement requires two agreeing draws and why a split stays unmeasured.
- **2 NONCANON_ONLY** (`fj`, `or` on 12b) hit the 3-attempt judgement cap on model-shape/evidence validation
  failures; they remain unmeasured.
- **7 NOTHING** cells (`ber-Tfng/9b`, `grt-Beng/12b`, `ik/9b`, `pi/12b`, `rhg-Latn/9b`, `ss/12b`, `sc/9b`):
  deterministic local generation failures recorded for the first six (`HTTP 500 prediction aborted, token repeat
  limit reached`, evidence in gap-wave `_mechanical_exclusions.json` / `steering-s3gap/_generation_failures.json`);
  `sc/9b` has no translation under the newly shipped directive and remains unmeasured.
- **2026-12-18 live re-settlement:** the steering-gap waves added newer strict-E evidence; the pre-resettle live
  audit was SETTLED_SCORED 336 / SETTLED_REFUSED 81 / INDETERMINATE 15 / SINGLE 99 / CONFLICT 1 / NONCANON 2 /
  NOTHING 6. Under the operator's approval ("Re-settle live + ship sc", up to 116 table calls + 1–2 sc calls):
  - **106 table judge calls** (base 100: 96 valid + 2 invalid responses + 2 pending; resume 5 calls completed
    4 SINGLE cells; third draw 1 call turned `mni-Beng/12b` 2–1 into INDETERMINATE; ~$2.3195).
  - **`sc` same-byte confirmation:** 1 call (~$0.035026) on `steering-gapC1-D1` bytes sha `7ed4fb20…`; agrees
    with the existing verdict -> SETTLED_SCORED; total sc confirmation+shipment calls 2/2.
  - Original settlement sweep spend remains **956 of 1,011** calls.
- **Operator-reviewed table changes from 2026-12-15:** 334 selected cells changed provenance/value; 130 harm
  changes; 14 tier changes (7 up, 7 down):
  - down: `af/9b GOOD→ACCEPTABLE`, `te/9b GOOD→ACCEPTABLE`, `ar/hr/nl 12b EXCELLENT→GOOD`, `ru/vi 9b EXCELLENT→GOOD`;
  - up: `da/no/ro 12b GOOD→EXCELLENT`, `ja/9b GOOD→EXCELLENT`, `fa-AF/lt/mk 12b NOT_RECOMMENDED→ACCEPTABLE`;
  - 11 best-family swaps; SUPPORTED 108→110; RED 160→159; unmeasurable targets 2→1.
- **Population statement (from the steering-ceiling analysis, plan §S7):** 88/123 directives on 12b and 106/123
  on 9b move harm less than the judge noise floor; directive wording is not what this delivery is deciding.

## 4. Limits (stated, not hidden)

1. **Model identity is tag + temperature 0** (operator decision A): no digest differentiation; the two campaign
   halves recorded as "v2" carry no 0.1 evidence (one is provably 0.0 by plan+runner, the other has no recorded
   options and is not load-bearing).
2. **Cuts are fitted in-sample** on this instrument (`0.0231 / 0.0687 / 0.1205` derive from the harm ladder);
   they are a declared rule, not cross-validated thresholds.
3. **Judge same-bytes disagreement is real** (§3): 17 INDETERMINATE splits remain; no single-draw cell is ever
   selected; a 1–1 split with no third verdict is not settled.
4. **Heavy families are unmeasured** (`heavy-families-contract`): heavy cells carry no harmRate; no hybrid resolves
   to a heavy family; Extended hybrid is hidden from the UI; `UNSUPPORTED_LOCAL` stays 0.
5. **26 small-family cells are unmeasured** across 25 languages for the three causes above; 17 INDETERMINATE,
   2 NONCANON_ONLY, 7 NOTHING.
6. **`sc/9b` is NOT_MEASURED** even though `sc/12b` ships; `sc` is supported on its measured 12b cell only.
7. **Kotlin opt-in live tests** (`HeavyModelSpilloverLiveTest`, `BatchLifecycleLiveTest`, etc.) are skipped in
   the normal suite because `build/tmp/enable-live-ollama` is absent; the 22 GB 35B model is environment-bound.

## 5. Gates (re-verified 2026-12-19)

All green at hand-off:

- `node eval/scripts/reproduce_small_hybrid_claim.js` → **all 10 gate groups ok; `claim reproduces: ok`**
  (rating rule, v3 source, judge instrument, operator decisions, red set, unmeasured targets, measurement
  coverage, export determinism vs shipping contentHash, routing contract, generated Kotlin, review summary).
- `verify_routing_contract.js` — **16/16**; `check_v3_source.js`, `check_rating_rule.js`,
  `check_judge_effort.js --quiet`, `check_operator_decisions.js`, `check_measurement_coverage.js --round=sweep-1`,
  `check_shipping_hold.js` (only `an/9b` intentionally held), `check_unmeasured_targets.js` (1: `tk-Cyrl`),
  `record_red_set.js --check` (159 = 137 floor + 22 partial + 0 capped; 1 unmeasurable).
- `generate_routing_kotlin.js --check` — 4 generated files match export (`dsv-95bc0487be8adf33`).
- Kotlin suite: `gradlew test --no-build-cache --rerun-tasks` → **407 tests, 6 skipped (opt-in live), 0 failed**
  (fresh compile; latest `build/test-results/test` timestamp 2026-12-19T11:43:57Z). Snapshot golden regenerated
  after reviewing 34 changed language/mode lines; tests updated for the new support/RED/directive counts and the
  re-settled values (`ar` now HINT on 12b, `am`/`bg` fixtures, `tk-Cyrl` as sole never-measured target).
- Coverage exclusions for the shipping round: `eval/runs/steering-sweep-1/_coverage_exclusions.json` — heavy
  cells and small-family gaps declared with reasons; `check_measurement_coverage --round=sweep-1` ok.
- Promotion/settlement evidence: `eval/steering/steering_gap_promotions.json` + `.sha256` (shipped record);
  `check_steering_gap_promotions.js` **8 passed / 0 failed**, `CONFIRMED_PROMOTIONS 1`; `verify_steering_gap_result.js`
  **65 passed / 0 failed** (all 15 old waves, ledger, historical non-working population, authorized shipping
  paths, injections); `check_steering_attempt_ledger.js` **9,474 passed / 0 failed**.

## 6. What changed from prior claims

- The 2026-12-15 claim was 515 measured (12b 258, 9b 257), tiers EXCELLENT 50 / GOOD 86 / ACCEPTABLE 43 /
  NOT_RECOMMENDED 336, 160 RED, 2 unmeasurable, 123 directives, dataset `dsv-f8ae693e8af2b9b4` / digest
  `a6c1e505b045444b`.
- The 2026-12-18 live settlement plus `sc` shipment produces the table in §2: 514 measured, EXCELLENT 49 /
  GOOD 85 / ACCEPTABLE 49 / NOT_RECOMMENDED 331, 159 RED, 1 unmeasurable, 124 directives, dataset
  `dsv-95bc0487be8adf33` / digest `7cd258181b525189`.

## 7. Reproduce the whole claim

```
node eval/scripts/reproduce_small_hybrid_claim.js
```

Runs, in order: rating rule → v3 source → judge instrument → operator decisions → red set → unmeasured targets →
measurement coverage → export determinism vs the shipping contentHash → routing contract → generated Kotlin →
review summary. Expected last line: `claim reproduces: ok`.
