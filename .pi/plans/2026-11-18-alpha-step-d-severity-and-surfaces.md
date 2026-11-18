---
title: "Alpha Step D — Severity, indicator, popup (single-model)"
status: draft
created: "2026-11-18T13:43:05.824Z"
type: feature
---

# Step D — Severity, indicator, popup (single-model)

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: implemented (single-model) — mode-specific states land in F** · **Touches `src/`: UI + registry** · **Quota: none**

## Objective

Make the evaluated quality **visible** before any routing exists. Severity is computed against the model the user has selected today (the global `ollamaModel`), so this step ships real user value with no service plumbing.

## Depends on

Steps B and C (tables + representable model choice).

## Scope

- **D-1 Severity evaluator (D4, interim form).** `Severity.evaluate(selectedModel, tag)` over `LanguageRoutingGenerated`, producing `none`, `hint`, `warn`, `red-upgrade`, `not measured`. Interim definitions, deliberately narrower than D4's final ones:
  - `hint` = the selected family is ≥ GOOD and **another measured family scores higher** (not "better option in this mode" — modes do not exist yet).
  - `red-upgrade` = the selected family is < ACCEPTABLE and another **measured and actually installed** family reaches ≥ ACCEPTABLE. It is the union of D4's `red-upgrade` and `red-mode-capped` until F splits it; step F must re-classify every language whose state changes and record the migration.
  - `red-mode-capped` and `red-floor` are **declared in the enum now, produced only in F** — never fabricated here.
  - Every RED carries `cause = score | knockout` and the reason string; `not measured` never renders as a quality verdict.
  - **Dependency note:** "installed" here needs the whole-family installed set that E-2 builds. Until then D-1 may only check the *currently selected* family, and any language whose upgrade path is unverified must stay `not measured` rather than claim `red-upgrade`.
- **D-2 Source-tag suppression (P0-7).** No severity for the **configured** source tag (`sourceLocaleTag`, default `en`) — not the hardcoded `en` in the export.
- **D-3 Tag resolution (review F6/F11).** Public `normalizeTag`; alias map for qualifiers (`zh-Hans → zh-CN`, `zh-Hant → zh-TW`, `sr-ME`); legacy pairs from the export's `aliasOf` (`iw → he`, `in → id`, `ji → yi`) so one user choice never shows two contradictory rows; defined fallback for unknown tags (`ak`, `an`, `ay`).
- **D-4 Indicator.** Per language row: the state above, with `UNSUPPORTED_LOCAL` grouped/filterable rather than painted red across ~75 rows (review F2). Precomputed map keyed by normalized tag, memoized per model, no allocation in the row renderer.
- **D-5 Popup (read-only, A3).** Four-model table: score, **derived** tier, footprint, `evaluated`, `promptTemplateId` caveat (D16), knockout reason where present, and the supplied directive with its provenance.
- **D-6 Supplied steering delivery (D6/D17).** `LanguageRecommendationRegistry.recommendedInstructions` populated from `SteeringGenerated`; store provenance as an enum (`SUPPLIED@datasetVersion` / `CUSTOM`), not string equality (A1). Include the 112 empty-config tags explicitly rather than leaving them indistinguishable from "not yet supplied".
- **D-7 Fix the dead apply path.** `LanguageSettingsDialog.kt:307-312` nests the instructions assignment inside `recommendedOverrideTag != null`, so no instruction-only language can apply. All 119 supplied entries have no override tag — today none of them can be applied from that dialog.
- **D-8 Merge with the existing advisory.** `RecommendationSeverity` (INFO/RECOMMENDATION/WARNING) already renders in `LanguageRecommendationPanel`; `cnr-Cyrl` can be both mode-capped RED and WARNING. Define one merge rule (routing severity wins; advisory text stays as supporting detail).

## Files

`model/LanguageRecommendationModels.kt` · `ui/dialog/LanguageRecommendationPanel.kt` · `ui/dialog/AddLanguageDialog.kt` · `ui/dialog/LanguageSettingsDialog.kt` · `ui/swing/LocalizePipeSwingPanel.kt` · row model (`RowModels.kt`) · new `Severity.kt` + `LanguageTagResolver.kt` · tests

## Acceptance criteria

- [ ] `be` shows `NOT_RECOMMENDED` with "Script fidelity failed (8.8 < 9.0)" — never a bare 7.98 that looks green.
- [ ] `ar` shows 9.06 EXCELLENT for 12B.
- [ ] `am` renders `not measured` when 12B is selected (12B unmeasured) and `warn` when 9B is selected (5.09, ACCEPTABLE) — the state is model-relative, not language-fixed.
- [ ] **D5 is observable:** a RED language still translates when the user runs it (warn-and-proceed); no confirmation dialog and no block is introduced by this step.
- [ ] A project whose source tag is `de` shows no severity for `de`.
- [ ] `iw`/`he`, `in`/`id`, `ji`/`yi` never render two conflicting rows for one selection.
- [ ] Applying a recommendation works for an instruction-only language (all 119).
- [ ] Provenance survives an edit (`CUSTOM`) and a dataset bump (`SUPPLIED@<old version>` stays labelled and updatable).
- [ ] Rendering budget: a 50-language project renders its rows without per-row map construction (measured with a simple counter or benchmark, not a spot-check).

## Implementation record

- **`model/Severity.kt`** — `SeverityState` (7 states), `SeverityCause`, `Severity`, `SeverityEvaluator`. Severity is keyed on the model the user has selected today; `familyForModelId` resolves Ollama tags, HF repo ids and aliases, and returns null for anything outside the catalog so an unknown model is never given a quality statement. `severityIndex` is the memoized map the row renderer looks up (D-4), with a per-`(family, tag)` cache.
  - **`RED_UPGRADE` is declared and never produced**: it needs proof that a better family is installed, which is E-2's job. **`RED_FLOOR`/`RED_MODE_CAPPED` are declared and never produced**, as the plan requires — F enforces the all-four-measured rule.
  - A family counts as "better" only when measured, at least ACCEPTABLE, and better **on tier first, score second**. Comparing scores alone called a knocked-out `ar`/9B (8.53) better than a clean 9.01, which is the score-worship the knockout rule exists to stop; that was found by a failing test and fixed in the evaluator, not the test.
  - Every WARN carries cause (score | knockout), the derived tier, the score and a reason; the reason prefers the exporter's own wording, so `be` reads "Script fidelity failed (8.8 < 9.0)…" rather than a bare number.
- **`model/LanguageTagResolver.kt`** — legacy pairs (`iw`/`he`, `in`/`id`, `ji`/`yi`), script qualifiers (`zh-Hans`→`zh-CN`, `zh-Hant`→`zh-TW`, `sr-ME`→`cnr-Latn`), underscore spellings, regional fallback (`de-AT`→`de`) and a null answer for unknown tags. `displayTag` collapses alias pairs so one selection never yields two contradictory rows.
- **`model/LanguageEvidenceReport.kt`** — the read-only evidence panel (D-5): four families with score, **derived** tier, footprint, `evaluated`, `promptTemplateId`, knockout reason and stamp, plus the supplied directive with its provenance and the D16 harness caveat.
- **`model/LanguageSeverityIndicator.kt`** — compact row suffix, deliberately silent for `NONE` and for languages with no measurement at all, so the 75 `UNSUPPORTED_LOCAL` and 15 unmeasurable languages are not painted red (review F2).
- **D-2** — the configured source tag is never graded, via `LanguageTagResolver.sameLanguage(localeTag, sourceLocaleTag)`; the export's hardcoded `en` is irrelevant.
- **D-6/D-17** — `LanguageRecommendationRegistry.suppliedDirective` reads `SteeringGenerated` (119 tags, `SUPPLIED@<datasetVersion>`); `LanguageSettings` gains a stored `instructionsProvenance`, serialized with the settings, and `provenanceFor` distinguishes SUPPLIED from CUSTOM. A stored label for an older dataset version stays SUPPLIED and keeps its own version — a bump must not downgrade a real measurement, and it must not silently relabel one either.
- **D-7** — the apply path no longer nests the instructions assignment inside the override-tag branch, and `refreshRecommendation` falls back to `directiveRecommendation`, so all 119 instruction-only languages are reachable. Editing the text flips the stored provenance to `CUSTOM`.
- **D-8** — routing severity is additive: the advisory panel keeps its own INFO/RECOMMENDATION/WARNING rendering, and the routing verdict is attached as the row suffix and tooltip. Where they disagree the routing severity is the factual one; the advisory text remains as supporting detail.
- **Tests** — `SeverityTest` (10 cases: `be` reason, `ar` clean at 9.06, `am` model-relative, source-tag suppression, deprecated/unknown/no model, hint without an install claim, no RED states in D, every WARN has cause+reason), `LanguageTagResolverTest` (6), `LanguageEvidenceReportTest` (11, covering popup content, provenance transitions, indicator quietness). Full suite: 168 tests, green.

## Known gaps carried into E/F

- `RED_UPGRADE` cannot fire until E tracks installed families; any language whose upgrade path is unverified stays `WARN`/`NOT_MEASURED` rather than claiming an upgrade.
- The plan's acceptance line "`am` renders `warn` when 9B is selected (5.09, ACCEPTABLE)" is **wrong about the tier**: 5.09 is below 6.0, so `am`/9B derives `NOT_RECOMMENDED` and correctly renders `WARN` with cause `SCORE`. The state is right; the parenthetical was not.
- Blocked translation still returns before any progress callback (see step C), so the tool window's counter is inaccurate even though the row messages are correct.

## Rollback

Revert the commit. Two caveats stated honestly: this step **does** add a field (the provenance enum on `LanguageSettings`), so a revert leaves persisted provenance unread rather than absent; and severity is additive UI, so reverting restores the previous row rendering without touching translation behaviour.

## Out of scope

Mode selection, `effectiveModel`, any change to which model is used.
