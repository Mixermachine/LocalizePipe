---
title: "Alpha Step C — Model identity, 4B deprecation, honest floor"
status: draft
created: "2026-11-18T13:42:54.225Z"
type: feature
---

# Step C — Model identity, 4B deprecation, honest floor

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: not started** · **Touches `src/`: settings** · **Quota: none**

## Objective

Stop recommending a model we never evaluated, and stop pretending a machine that cannot run 12B has no options. After this step the plugin can represent "no model selected" and can tell the user why.

## Depends on

Step B for the catalog (display names, footprints). Not on routing.

## Scope

### 4B deprecation (D8)

- Remove `translategemma:4b` from the Ollama combo, the HF combo, and every default/fallback:
  `LocalizePipeSettingsConfigurable.kt:113,119,318,556`; `TranslationSettingsService.kt:47,104,142,151`; `recommendedGemmaSize` default at `:78`.
- Keep `SIZE_4B`, its regex and `LEGACY_OLLAMA_DEFAULT_MODEL` so a persisted manual choice still resolves — rendered as `evaluated = false` / `not measured`.
- Auto-derived users migrate through the existing sentinel (`ollamaModelManuallySelected == false`); manual users are **never** silently changed.

### Honest floor (D9/D10)

- `recommendedSize(ram: Long?): TranslateGemmaSize?` → `null` below 16 GB **and** when RAM is undetectable (unknown ≠ sufficient).
- Nullability propagates through: `recommendedModelId(provider, size?)`, `guidanceHtml(..., recommendedSize?)`, `defaultOllamaModelForMachine(): String?`, the `recommendedGemmaSize` field (`:78`), its assignment (`:111`), `updateModelGuidance()` (`:477`) and the ★ renderer (`:495-496`).
- `ollamaModel` stops auto-defaulting: "no model selected" becomes representable.
- Sub-minimum machines: translation blocked until an explicit choice; callout states the 16 GB minimum, 12B's ~8.1 GB download / ~8.7 GB runtime **and** that `index-translate-9b` (6.4 GB) is a valid specific-model choice on smaller machines (D9).
- Per-mode footprint feasibility is **not** solved here — that is E. This step only guarantees "no silent model".

## Files

`settings/TranslateGemmaSizingGuide.kt` · `settings/TranslationSettingsService.kt` · `settings/LocalizePipeSettingsConfigurable.kt` · tests: `TranslateGemmaSizingGuideTest`, `TranslationSettingsServiceTest`, `OllamaModelAvailabilityCheckerTest`

## Acceptance criteria

- [ ] `recommendedSize(8)` → `null`; `recommendedSize(null)` → `null`; `(16)` → 12B; `(32)` → 27B.
- [ ] `sizeForModelId("translategemma:4b-it-q4_K_M")` still returns `SIZE_4B` (legacy parse preserved).
- [ ] 4B absent from both provider defaults; HF default is `google/translategemma-12b-it`.
- [ ] A machine reporting 8 GB gets no auto-selected model and a callout naming the minimum; a manual 4B selection survives and is labelled `evaluated = false` (binding) and `not measured` (language state).
- [ ] No `!!`/crash paths introduced by the nullable recommendation (grep the six call sites).
- [ ] Existing tests updated, not deleted.

## Rollback

Revert the commit; settings schema is unchanged (no new field), so no migration is needed to go back.

## Out of scope

Choosing a model per language (E), severity (D), any mode UI.
