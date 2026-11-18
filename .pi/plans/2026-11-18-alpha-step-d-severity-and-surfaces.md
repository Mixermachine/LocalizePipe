---
title: "Alpha Step D — Severity, indicator, popup (single-model)"
status: draft
created: "2026-11-18T13:43:05.824Z"
type: feature
---

# Step D — Severity, indicator, popup (single-model)

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: not started** · **Touches `src/`: UI + registry** · **Quota: none**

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

## Rollback

Revert the commit. Two caveats stated honestly: this step **does** add a field (the provenance enum on `LanguageSettings`), so a revert leaves persisted provenance unread rather than absent; and severity is additive UI, so reverting restores the previous row rendering without touching translation behaviour.

## Out of scope

Mode selection, `effectiveModel`, any change to which model is used.
