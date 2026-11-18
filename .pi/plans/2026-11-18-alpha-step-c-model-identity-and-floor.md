---
title: "Alpha Step C — Model identity, 4B deprecation, honest floor"
status: draft
created: "2026-11-18T13:42:54.225Z"
type: feature
---

# Step C — Model identity, 4B deprecation, honest floor

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: implemented** · **Touches `src/`: settings + translation entry point** · **Quota: none**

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

## Implementation record

- **`recommendedSize`** now returns `TranslateGemmaSize?`: `null` for unknown RAM and for anything below 16 GB, 12B at 16 GB, 27B at 32 GB. Unknown RAM is treated as *unknown*, not as sufficient — that conflation is what used to hand an under-powered machine a deprecated model.
- **`recommendedModelId(provider, size?)`** and **`guidanceHtml(..., recommendedSize?)`** are nullable end to end. Below the floor the guidance names the 16 GB minimum, `index-translate:9b` (~6.4 GB storage) and 12B's ~8.1 GB storage / ~8.7 GB runtime, and the size table lists only the recommendable sizes (4B is no longer advertised).
- **4B removed from every default**: the Ollama combo, the HF combo, `huggingFaceModel` state default, its getter fallback, `activeEndpoint()`'s fallback, and both save paths. `SIZE_4B`, its regex and `LEGACY_OLLAMA_DEFAULT_MODEL` are retained so a persisted manual choice still parses; a manual 4B is never silently replaced, while an auto-derived legacy sentinel migrates to the machine recommendation.
- **"No model selected" is representable**: `TranslationSettingsService.ollamaModel` and `activeModel()` return `String?`, `SettingsSnapshot.ollamaModel` is nullable, and the settings combo shows empty rather than inventing a value.
- **Translation blocks instead of guessing** (D10): `LocalAiTranslationService.translateRows` returns every row as `ERROR` with an actionable message when no model is configured, and `requestOllama` has a second guard returning a `ProviderResult.Failure` rather than sending an unnamed model. No `!!` was introduced anywhere.
- **Tests updated, not deleted**: `TranslateGemmaSizingGuideTest` now asserts `null` below the floor and for unknown RAM, plus the new floor guidance and the legacy-4B parse; `TranslationSettingsServiceTest` covers the manual-4B preservation and the auto-derived migration, and its HF expectations moved to 12B. Full `gradlew test` suite passes.
- **One conflict found and fixed while implementing**: `activeEndpoint()` carried its own `?: "google/translategemma-4b-it"` fallback that the plan's file list did not mention. Removing only the documented call sites would have left 4B reachable through the endpoint.

## Gate review 6 (scoped delegate, Step C only) — findings and disposition

A single-reviewer, four-file review (framed narrowly after the five-model workflows overflowed
their response contract). Ten findings, all folded in:

- **C1 (critical, mine)** — the save path substituted the machine recommendation for an empty
  selection, which made "no model selected" unreachable from the UI and, because the setter
  always sets `ollamaModelManuallySelected = true`, silently reclassified an auto-derived user as
  manual just by pressing OK. Fixed with `setOllamaModelFromUi`: empty clears the value *and* the
  flag, the recommendation keeps a user auto-derived, anything else pins a manual choice.
- **C1b** — the test-translation snapshot did the same substitution; it now passes null through.
- **H1** — the Ollama availability check painted a red "Enter an Ollama model" error for exactly
  the users this step exists to help. Blank now skips the check with a neutral message.
- **H2/H3** — the two tests named for the legacy migration and for defaults never exercised either
  (a fresh service took the blank branch; an assignment through the setter made the "default"
  assertion vacuous). Replaced with real cases, plus the named missing ones: legacy 4B *variant*
  migrating, a manually chosen 4B variant surviving, empty-save keeping auto, recommendation-write
  keeping auto, explicit different model pinning, blank+manual reading as nothing, the legacy HF
  repository, and that neither selector resolves a deprecated family.
- **Minor** — `isModified()` compared `""` to `null` and was permanently true (fixed);
  `huggingFaceModel` normalised null but not blank and `activeEndpoint()` read raw state (both now
  go through the property); legacy detection was an exact string match, so `translategemma:4b-…`
  variants slipped through (now family-based via `sizeForModelId`); the 4B → 12B migration had no
  Hugging Face counterpart (added, gated on the old hardcoded default so a hand-typed custom repo
  is preserved); and the blocked-translation path returns before any progress callback, so the
  tool window reports "0 written, N errors" with the actionable text only in the row messages —
  recorded here as known, not fixed, because the progress contract belongs to Step E.

## Rollback

Revert the commit; settings schema is unchanged (no new field), so no migration is needed to go back.

## Out of scope

Choosing a model per language (E), severity (D), any mode UI.
