# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: max
- Events: 5494; tool calls: 96; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: eval\reports\language_steering_plan_review_1_events.jsonl
---## Verdict: revise before implementation

I reviewed the plan read-only against the current branch. Several background claims check out:

- `resolveInstructions` does treat any non-blank explicit `instructions` as overriding the measured directive (`LocalAiTranslationService.kt:329-351`).
- The current help text is `"(Appended to translation prompt for this language.)"` (`LanguageSettingsDialog.kt:392`).
- Apply-recommendation does copy the directive into the custom box only when that box is blank (`LanguageSettingsDialog.kt:321-325`).
- The test baseline is currently 407 tests, 6 skipped, 0 failures (`build/reports/tests/test/index.html`).

However, the plan leaves several data-loss, UI-correctness, and verification traps unresolved.

## Blocking findings

### 1. The UI's "shipped measured directive" does not necessarily match the runtime `builtIn`

The plan defines `builtIn` as the existing `resolveInstructions` fallback, but says the UI displays the shipped directive for the selected locale. Those are not the same lookup.

- Runtime order: raw `effectiveLocaleTag`, raw `rowLocaleTag`, then `displayTag(effectiveLocaleTag)` (`LocalAiTranslationService.kt:340-342`).
- Existing helper order: `LanguageTagResolver.displayTag(localeTag)` first (`LanguageRecommendationModels.kt:163-172`), then `SteeringGenerated.directive(canonical)`.
- Concrete mismatch: `sr-ME` has its own directive (`SteeringGenerated.kt:117`), but `LanguageTagResolver` aliases `sr-me` to `cnr-latn` (`LanguageTagResolver.kt:29`). Runtime sends the `sr-ME` directive; `suppliedDirective("sr-ME")` returns the `cnr-Latn` directive.
- Runtime built-in also changes with the `translationLocaleTag` override (`effectiveLocaleTag`) and can be family-specific via `familyId`; the plan's UI wording does not address either, and does not require refreshing the area when the override field changes.

**Required plan change:** define one shared built-in resolver with the runtime order, use it in both `resolveInstructions` and the dialog, specify how UI display behaves for an override tag and per-family directives, and add tests for `sr-ME` (raw tag), an override-bearing row, and overriding/unsetting the override field.

### 2. Dialog currently drops provenance on every load/save cycle; the plan does not explicitly fix it

- `computeLanguageSettingsRows` merges disabled/tag/instructions only and never copies `instructionsProvenance` (`LanguageSettingsDialog.kt:39-90`); rows are created without provenance.
- `loadData` preserves edits as `Triple(disabled, translationLocaleTag, instructions)` (`LanguageSettingsDialog.kt:195-201`), dropping provenance and needing mode added.
- `pendingInitialSettingsMap` likewise drops provenance/mode.
- `appliedInstructionProvenance` is a single dialog-wide field set **after** `instructionsArea.text = rec.recommendedInstructions` (`LanguageSettingsDialog.kt:321-325`). The document listener `updateFromFields` runs synchronously and reads the old value, so the first Apply recommendation typically records `"CUSTOM"` instead of the supplied provenance. A prior row's value can also leak into another row.

**Required plan change:** explicitly carry mode and provenance through row construction, root merge, edit preservation, pending initial settings, and apply handlers; set applied provenance directly on the row rather than via a global flag after `setText`. Add round-trip tests: open saved `SUPPLIED@...` entry ÔåÆ Apply unchanged ÔåÆ provenance retained; Apply recommendation ÔåÆ supplied provenance; edit ÔåÆ `CUSTOM`; switching rows does not leak provenance.

### 3. Defaults and merge rules are underspecified and invite mode flips

The plan has three different "defaults" in flight: legacy parse missing mode ÔåÆ `OVERWRITE`, fresh dialog row ÔåÆ `APPEND`, and `SteeringInjectionTest` says "legacy constructor defaults to overwrite". Pin this down explicitly:

- `LanguageSettings.instructionMode` constructor default should be `OVERWRITE` so existing programmatic constructions (`LanguageSettings(instructions = ...)`) preserve old explicit-over-measured behavior.
- `LanguageSettingsRow` default should be `APPEND` for a fresh row.
- Only read a settings entry's mode when its `instructions` is non-null/non-blank. Otherwise an instructionless entry with default `OVERWRITE` (e.g. `disabled = true`) would make a fresh row reopen as Overwrite.
- Invalid mode **with** instructions should fall back to `OVERWRITE`, not `APPEND`; that is the legacy-safe behavior.
- `computeLanguageSettingsRows` must pair the winning instructions with the mode and provenance from the same root; an instructionless root must not reset a mode. Currently `mergedInstructions` is simply overwritten by the last non-null root (`LanguageSettingsDialog.kt:70-76`).
- Note the multi-root discrepancy: the dialog writes one merged row to every present root (`buildSaveDataPerRoot`), while translation loading uses `putIfAbsent` and therefore the first root's settings (`LocalizePipeToolWindowController.kt:523-530`). Either declare flattening as accepted existing behavior with deterministic precedence or preserve per-root values; the plan's "preserves per-root" wording currently overstates it.
- Serialization currently treats `instructions != null` as present even when blank (`LocalizePipeSettingsStore.kt:49,57`); the "null/blank" omission rule needs to be implemented consistently for both instructions and mode.

Add tests for: disabled/tag-only legacy entry reopening as Append; conflicting modes across roots; blank instructions plus stored mode; invalid mode with and without instructions; legacy load ÔåÆ save ÔåÆ load.

### 4. Initial-settings merge cannot satisfy the plan as stated

- `AddLanguageDialog` builds initial settings with only `translationLocaleTag` and `instructions` (`AddLanguageDialog.kt:201-209`). The plan says set `OVERWRITE`, but does not say to populate `instructionsProvenance`.
- `TranslationApplier.mergeInitialLanguageSettings` (`TranslationApplier.kt:296-312`) copies only tag/instructions/disabled and does not copy provenance. Adding a blind `instructionMode = initialSettings.instructionMode ?: existing.instructionMode` would flip an existing mode whenever the initial settings are override-only and carry a non-null default mode.
- The plan's test bullet says "does not overwrite existing values", but current behavior *does* replace existing instructions when `initialSettings.instructions != null`.

**Required plan change:** specify conditional merge behavior: when initial instructions are non-null, replace instructions and copy their paired mode and provenance; when initial instructions are null/blank, preserve existing instructions, provenance, and mode untouched. `AddLanguageDialog` must write `instructionMode = OVERWRITE` and `instructionsProvenance = rec.instructionProvenance` (or the supplied fallback) when it creates recommended instructions. Test both merge cases and new-entry creation.

### 5. Recommendation Apply can flip mode without applying instructions

The current handler only writes instructions when the box is blank (`LanguageSettingsDialog.kt:321`). The plan's "applying recommended instructions sets `OVERWRITE`" must live inside that same guard. Otherwise clicking Apply on a recommendation that contains instructions, while the box already holds the user's custom text, would change `APPEND` ÔåÆ `OVERWRITE` without replacing the text ÔÇö silently discarding the measured steering even though the click did not apply the recommended instructions.

Also, `LanguageRecommendationPanel` computes `isApplied` for instruction-only recommendations as `!currentOverride.isNullOrBlank()` (`LanguageRecommendationPanel.kt:73-75`), which keys off the override tag rather than whether instructions were applied. That makes "Applied"/action-link state wrong in the very path the plan changes.

**Required plan change:** define the Apply handler behavior explicitly for all four cases (blank/filled instructions ├ù override-only/instruction-bearing recommendation), fix or specify applied-state detection, and add tests: existing custom + Apply does not change text or mode; override-only Apply leaves mode untouched; repeated Apply does not duplicate; instruction Apply sets mode/provenance together.

## Major findings

### 6. UI contract has contradictory semantics and unverifiable choices

- **Title/label:** The area is called "Current language steering" but shows the shipped measured directive. Under `OVERWRITE` the *current* steering is the custom text; under `APPEND` it is the combined text. Rename it to "Shipped/Measured language steering" or show both shipped and effective resolved steering. As written, the label is factually wrong in exactly the overwrite case the plan uses to justify showing it.
- **Warning condition:** Say explicitly whether the overwrite warning appears with blank custom instructions. Runtime ignores overwrite mode when custom is blank, so a warning saying it replaces steering would be false in that state.
- **Table display:** "e.g. an explicit mode column or unambiguous prefix" is not testable. Pick one exact presentation and define what is shown for rows with no instructions, where mode is not persisted and the fresh default is Append.
- **Layout:** The dialog is a fixed `750x550` with a `GridBagLayout` detail panel (`LanguageSettingsDialog.kt:229-405`); adding a long measured directive, two radios, warning, and help text risks clipping. Specify bounded wrapping/scroll behavior and make the smoke test assert component bounds/visibility, not merely a non-empty image.
- **Disabled/no-selection state:** The plan says handling must remain safe but does not specify radio selection/enabled state or current-steering text when `row == null` (`updateDetailPanelState`, lines 461-490); add it to the UI contract and tests.

### 7. UI test plan is not yet executable as written

- `LanguageSettingsDialogTest` is plain JUnit 4 (`org.junit.Test`); existing platform UI tests are JUnit 3-style `BasePlatformTestCase` with `fun test...` (`PanelConstructPlatformTest`, `SettingsPanelRenderTest`). Do not append platform tests to the existing class by default; specify a new `LanguageSettingsDialogUiTest : BasePlatformTestCase()` or a converted class.
- `LanguageSettingsDialog` calls `loadData()` in its constructor, which reads `controller.snapshot()` and `controller.readAllLanguageSettings()`. `LocalizePipeSwingPanel` has `applyStateForPreview`, but `LocalizePipeToolWindowController` has no equivalent state-injection seam. "Construct the real dialog ... or extract a seam if needed" is not a concrete design. Define the test seam up front (e.g., a small `LanguageSettingsPanel` accepting rows/state and callbacks, hosted by the dialog) and test the real component, including disabled/no-selection and row switching.
- Targeted test command omits `*LocalAiTranslationServiceTest`, despite section 4.1 adding tests there. Add it (and the recommendation-panel test if that class changes).
- Missing verification cases: `sr-ME`/override display mismatch; provenance retained across dialog Apply; recommendation Apply with existing custom text and override-only recommendation; no-instructions legacy entry reopening Append; conflicting modes across roots; AddLanguageDialog initial settings mode/provenance; blank instructions serialization; invalid mode fallback; warning/current-area refresh on override edit. Full-suite check should also assert the expected skipped count (currently 6), not just failures/errors.

## Minor verified notes

- The claim that the measured steering is "the text the routing table was scored under" is not universally true: generated cells include `directiveProvenance = "no-directive"` (e.g. `LanguageRoutingGenerated.kt` `aa`/`index-translate-9b`). Phrase it as the default steering contract for directive-scored cells.
- Node gates do exist at the named paths and the plan's no-paid-calls scope is consistent with the repo; the plan should still state they run in visible titled consoles per `AGENTS.md`, and define the "plan/log update" artifact rather than leaving it unspecified.

No files were created, modified, or deleted.
