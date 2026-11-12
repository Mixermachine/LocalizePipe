---
title: "Montenegrin Language Support & Recommended Overrides Plan"
status: draft
created: "2026-10-29T21:34:04.385Z"
updated: "2026-10-29T22:32:13.096Z"
type: feature
---

# Montenegrin Language Support & Recommended Overrides Plan
Status: done | Created: 2026-10-29T21:34:04.385Z | Type: feature

---
# Plan: Language Recommendations & Info Box for Low-Coverage Languages (Montenegrin & Beyond)

## Context & Motivation
TranslateGemma 27b handles Montenegrin accurately when prompted with `cnr-Latn`, but fails catastrophically with bare `cnr` (hallucinating Tagalog, Chinese, Cebuano, etc.). However, external/frontier LLMs (such as GPT-4o, Claude 3.5, Gemini 1.5/2.0) often handle bare `cnr` and standard BCP-47 tags natively without tag translation workarounds.

Furthermore, in Compose Multiplatform (`composeResources`), `values-b+...` BCP-47 qualifiers (e.g. `values-b+cnr+Latn`) are not supported by Compose resource generators, whereas `values-cnr` works cleanly across both Android and Compose. Therefore, maintaining folder `values-cnr` with an AI translation override `cnr-Latn` is the ideal cross-platform pattern.

Rather than hardcoding a rigid runtime rewrite of `cnr` to `cnr-Latn` across all engines, LocalizePipe will:
1. Provide a **Recommendation Registry** that defines recommended translation overrides, instructions, and crisp advisory messages for languages with known quirks or low model coverage.
2. Present a **Crisp Info Box** (`LanguageRecommendationPanel`) in UI dialogs when such languages are selected, explaining the recommended setting clearly without verbosity.
3. Allow one-click / automatic application of recommended settings when adding a language or editing language settings, while keeping settings fully customizable and avoiding race conditions during dialog reloads.

---

## Architecture & Logic Changes

### 1. `LanguageRecommendationRegistry`
Create `de.aarondietz.localizepipe.model.LanguageRecommendation`:
```kotlin
enum class RecommendationSeverity { INFO, RECOMMENDATION, WARNING }

data class LanguageRecommendation(
    val localeTag: String,
    val recommendedOverrideTag: String? = null,
    val recommendedInstructions: String? = null,
    val infoMessage: String,
    val severity: RecommendationSeverity = RecommendationSeverity.RECOMMENDATION,
)
```
Create `de.aarondietz.localizepipe.model.LanguageRecommendationRegistry`:
- Curated recommendations for low-coverage / nuanced languages:
  - `cnr`: Recommend override `cnr-Latn`. Message: *"TranslateGemma requires 'cnr-Latn' to avoid hallucinations. External LLMs may support direct 'cnr'. Compatible with both Android and Compose."*
  - `cnr-Latn`: Message: *"TranslateGemma supports 'cnr-Latn' natively. Note: folder 'values-b+cnr+Latn' is Android-only; for Compose Multiplatform, use 'cnr' with override 'cnr-Latn'."*
  - `cnr-Cyrl`: Warning. Message: *"Cyrillic Montenegrin often drifts into Russian in smaller models. 'cnr-Latn' is recommended unless using a frontier external LLM."*
  - `sr`: Info. Message: *"Serbian supports both 'sr-Latn' (Latin) and 'sr-Cyrl' (Cyrillic). Set an override to pin your desired script."*
  - `sr-ME`: Recommend override `cnr-Latn` or `sr-Latn`. Message: *"Pin 'cnr-Latn' (Ijekavian) or 'sr-Latn' for consistent script and dialect."*
- Helper methods:
  - `findRecommendation(localeTag: String): LanguageRecommendation?` (case-insensitive, normalized BCP-47 comparison).
  - `knownTags(): Set<String>` (returns known tags so 3-letter ISO 639-3 codes not in `Locale.getISOLanguages()` surface in UI dialogs).

### 2. Centralized Locale Display Names
Centralize locale display logic into `GroupedStringRows.kt` (or a dedicated `LocaleDisplayUtil`):
- `localeDisplayName(localeTag: String): String`
  - Fallback map for ISO 639-3 and non-JDK standard codes:
    - `"cnr"` $\rightarrow$ `"Montenegrin"`
    - `"cnr-Latn"` $\rightarrow$ `"Montenegrin (Latin)"`
    - `"cnr-Cyrl"` $\rightarrow$ `"Montenegrin (Cyrillic)"`
    - `"sr-ME"` $\rightarrow$ `"Serbian (Montenegro)"`
- `localeDisplayLabel(localeTag: String): String` $\rightarrow$ `"$localeTag (${localeDisplayName(localeTag)})"`
- Remove duplicated private `localeDisplayName` and `localeDisplayLabel` implementations in `AddLanguageDialog.kt`, `KeyTranslationsDialog.kt`, `LocalizePipeSettingsConfigurable.kt`, and `LocalizePipeSwingPanel.kt` so search filtering (`"Montenegrin"`) works consistently everywhere.

### 3. TranslateGemma Language Mapper
Update `TranslateGemmaLanguageMapper.kt`:
- Add `"cnr-Latn"` and `"cnr-Cyrl"` to `supportedExactTags`.
- Ensure `toGemmaCode(localeTag)` does not silently strip `-Cyrl` or script subtags when fallthrough occurs.
- Include `LanguageRecommendationRegistry.knownTags()` in `supportedLocaleTagsForUi()`.

### 4. Persisting Initial Settings on Language Creation (Fixing Race Condition)
- Extend `AddLanguageRequest`:
  ```kotlin
  internal data class AddLanguageRequest(
      val localeTag: String,
      val targetIds: Set<String>,
      val initialSettings: LanguageSettings? = null,
  )
  ```
- In `TranslationApplier.addLanguage(...)`:
  - When creating the new locale folder and `strings.xml`, merge `initialSettings` into `localizepipe-settings.json` within the same `WriteCommandAction` for each selected resource root.
- In `LanguageSettingsDialog`:
  - When `AddLanguageDialog` returns an `AddLanguageRequest` with `initialSettings != null`, pass `initialSettings` into `loadData(preserveLocaleTag = request.localeTag, pendingInitialSettings = mapOf(request.localeTag to request.initialSettings))` so that the newly added table row immediately displays `cnr-Latn` and does not get clobbered by in-memory edits before the background scan completes.

---

## UI Changes

### 1. Reusable Info Box Component: `LanguageRecommendationPanel`
Create `LanguageRecommendationPanel : JBPanel<LanguageRecommendationPanel>(BorderLayout())`:
- Compact bordered panel with subtle background styling matching IntelliJ theme.
- Icon: `AllIcons.General.Information` (or `AllIcons.General.Warning` for warning severity).
- Crisp message label using HTML with explicit width wrapping to prevent horizontal dialog stretching.
- Embedded action button / `ActionLink` (e.g., `"Use recommended override (cnr-Latn)"`) shown when `currentOverride != recommendedOverrideTag`.
- Public methods: `setRecommendation(recommendation: LanguageRecommendation?, currentOverride: String?)`, `onApplyRecommendation(() -> Unit)`.

### 2. `AddLanguageDialog`
- Place `LanguageRecommendationPanel` directly below `localeComboBox`.
- Install an `ItemListener` on `localeComboBox` with an `isUpdatingLocaleOptions` guard flag to prevent firing repeatedly during search filtering in `localeFilterField`.
- If the recommendation offers a `recommendedOverrideTag`:
  - Show a checkbox: `[X] Apply recommended translation override: cnr-Latn` (checked by default).
  - Only reset the checkbox to checked when the normalized selected locale tag actually changes.
  - When checked, attach `LanguageSettings(translationLocaleTag = recommendedOverrideTag)` to `AddLanguageRequest`.

### 3. `LanguageSettingsDialog`
- In the **Selected Language Details** panel:
  - Embed `LanguageRecommendationPanel` directly above the override tag field.
  - When a table row is selected, update `LanguageRecommendationPanel` with the active row's locale tag and current override tag.
  - When the user clicks `"Use recommended override (cnr-Latn)"` inside the panel:
    - Set `overrideTagField.text = recommendedOverrideTag`.
    - If `recommendedInstructions != null` and `instructionsArea.text` is empty, populate `instructionsArea.text`.
    - Triggers existing `updateFromFields()` to mark table dirty and refresh state.
  - Call `detailPanel.revalidate()` and `detailPanel.repaint()` when panel visibility changes to maintain proper dialog layout.

---

## Verification & Testing
1. **Unit Tests**:
   - `LanguageRecommendationRegistryTest`: lookup for `cnr`, `cnr-Latn`, `cnr-Cyrl`, `sr`, case insensitivity, normalization.
   - `GroupedStringRowsTest` / `LocaleDisplayUtilTest`: verify `localeDisplayName("cnr") == "Montenegrin"`, `localeDisplayLabel("cnr") == "cnr (Montenegrin)"`, and search filter compatibility.
   - `TranslateGemmaLanguageMapperTest`: verify `toGemmaCode("cnr-Latn") == "cnr-Latn"`, `toGemmaCode("cnr-Cyrl") == "cnr-Cyrl"`, and script tag preservation.
   - `LocaleQualifierUtilTest`: verify round-trip `localeTagToQualifier("cnr") == "cnr"`, `qualifierToLocaleTag("cnr") == "cnr"`, and `localeTagToQualifier("cnr-Latn") == "b+cnr+Latn"`.
   - `LocalizePipeSettingsStoreTest`: verify serialization, parsing, and merging of initial settings for newly added languages.
2. **Integration / UI Verification**:
   - Add Language flow: select `cnr`, observe recommendation panel and checkbox, confirm `values-cnr` folder created and `localizepipe-settings.json` has `cnr-Latn` override without race conditions in `LanguageSettingsDialog`.
   - Language Settings flow: inspect `cnr` row, verify recommendation banner, test "Use Recommended" button and dirty table state persistence on Apply.