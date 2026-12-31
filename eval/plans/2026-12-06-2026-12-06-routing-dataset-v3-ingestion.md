---
title: "Routing dataset: v3 ingestion, provenance, and a defensible score mapping"
status: draft
created: "2026-12-06T12:49:34.056Z"
type: fix
---

# Routing dataset: v3 ingestion, provenance, and a defensible score mapping

## Problem

`eval/dataset/routing_dataset.json` (231 languages, 924 cells, 704 measured, 220 pending) is the source of
`LanguageRoutingGenerated.kt`. It has four defects, none of which is "the table disagrees with the verdicts" — that
claim was refuted: `UNSUPPORTED_LOCAL` means *all four cells measured, none reached ACCEPTABLE*, and all 75 such
languages satisfy it.

1. **Provenance gap.** All 924 cells record `sourceRun`/`stamp`/`reviewerModel` but **no** `promptVersion` and **no**
   `delivery`. `gen1` cells predate `v5-raw-delivery-and-named-language`, so one table silently spans prompt
   generations and an eval-configuration cell (`delivery: raw`) can sit beside a shipped-configuration cell.
2. **No promotion path.** The exporter reads `eval/verdicts` plus seven promoted stores. `eval/runs/*/verdicts_v3` is
   not in `SOURCES`, and its judge (`openai/gpt-6.2-sol`) is outside `ELIGIBLE_REVIEWERS`, so the newest instrument can
   never enter the table. New measurements cannot correct routing.
3. **No v2→v3 currency.** v2 cells carry `overall_score`/`tier`/`knockout`; v3 verdicts carry per-row codes and an
   `index{}` whose `veto` is a *different* gate. A naive mapping demotes **47 currently-SUPPORTED languages**.
4. **`bestFamily` is an argmax among all-failing families.** `minSufficientFamily: null` yet a family name is published,
   so the UI names a recommendation that no cell earned.

## Non-goals

- No change to the frozen judge instrument (`eval/judge_policy_v3.json`, sha `d2f420cf…`) and no re-judging.
- No change to `src/` beyond regenerating the generated table, and only after the tier decision in Phase 4.
- No new measurement in Phases 1–3. No GPU, no judge calls.

## Phase 1 — the mapping, as data

`eval/steering/severity_ladder.json` gains a `score` block: `rank → harm weight` already exists; add
`scoreOf(rank_counts)` → 0–10 and `vetoOf(rank_counts)`.

- `harm = Σ count[rank] × cost[rank]`, `score = round(10 × (1 − harm / (44 × cost[0])), 2)`.
- `veto = count[0] > 0` (any unreadable row), replacing v2's share threshold.
- The mapping is written once, in the same file the order lives in, so it cannot drift from the weights.
- **Refusal:** a v3 verdict whose `policy_sha256`/`instrument_sha256` is unknown is not scored, not defaulted.

Verification: unit cases in `check_routing_dataset.js` — all-ok → 10 and no veto; one `wrong_language` row → veto and
score < 6; the same counts always produce the same score.

## Phase 2 — the adapter

New `eval/routing_adapters/v3.js`: `adapt(cell) → { score, derivedTier, knockout, instrumentSha256, policySha256,
judgeModel, promptVersion, delivery, measuredAt }`.

- `derivedTier` from `score` + `knockout` using the existing `deriveTier` bounds (6 / 7.5 / 9), unchanged.
- Provenance is copied from the verdict and its sibling meta file; a missing field is a **refusal**, never `null`.
- The adapter is pure: no I/O beyond reading the cell and its meta, no defaults, no coercion.

Verification: adapting a real `regen-2026-12-04` cell reproduces its harm from the ladder, and removing
`promptVersion` from the input makes the adapter throw.

## Phase 3 — ingestion and provenance

`export_routing_dataset.js`:

- register `eval/runs/*/verdicts_v3` as a **v3 source** with its own adapter, rather than adding a judge to
  `ELIGIBLE_REVIEWERS` (the eligibility gate is what currently quarantines v3 cells);
- every emitted cell carries `promptVersion`, `delivery`, `instrumentSha256`, `policySha256`, `judgeModel`,
  `measuredAt`; a cell missing any of them fails the export;
- `datasetVersion` bumps, and the export prints a per-language change summary (new score, old score, old tier, new tier).

Verification: export runs twice and is byte-identical; every one of the 924+ cells has the six provenance fields; the
summary lists every language whose tier would change, with the reason.

## Phase 4 — the tier decision (operator decision, not code)

Applying the mapping naively demotes **47 SUPPORTED languages**. Options:

- (a) regenerate and accept the 47;
- (b) keep SUPPORTED until a **v3** cell reaches ACCEPTABLE *and* was measured under the current prompt version;
- (c) dual-run both instruments for one cycle and compare.

Recommended: **(b)** — it cannot remove coverage the app has today, and it makes the promotion criterion explicit.

The 47-language list is produced by Phase 3 and reviewed before any tier changes.

## Phase 5 — `bestFamily` and regeneration

- `bestFamily` is emitted **only** when `minSufficientFamily !== null`; otherwise `null`.
- Regenerate `LanguageRoutingGenerated.kt`; the old/new tier diff is the review artifact.
- **Authorisation:** regenerating shipped Kotlin is a separate approval from this plan, per AGENTS §2.

Verification: no language has `bestFamily` without `minSufficientFamily`; the generated file's content hash matches the
dataset; `RoutingSnapshotTest` and `LanguageRoutingTest` pass.

## Phase 6 — the check that keeps it honest

`check_routing_dataset.js`:

1. every cell has the six provenance fields;
2. tier recomputes from `score` + `knockout`;
3. `bestFamily` implies `minSufficientFamily`;
4. no language loses SUPPORTED in this change unless a v3 cell reached ACCEPTABLE under the current prompt;
5. two consecutive exports are byte-identical;
6. a v3 cell adapted through the adapter equals the cell the exporter emitted.

## Risks

- **The mapping is a policy, not a measurement.** It must be versioned (`ladderVersion`) and cited in every cell, or a
  later reader cannot tell which weights produced a tier.
- **Cross-instrument mixing inside `eval/runs`.** 91 of 230 languages mix two instrument hashes; the adapter must refuse
  a language whose compared cells span instruments, exactly as the routing-opportunity analysis already does.
- **Silent coverage loss.** Phase 6 criterion 4 is the guard; without it a mapping change can quietly unship languages.

## Order

Phase 1 → 2 → 3 (construction, changes nothing shipped) → operator reviews the 47-language list → Phase 4 choice →
Phase 5 (needs authorisation) → Phase 6 wired into the suites.
