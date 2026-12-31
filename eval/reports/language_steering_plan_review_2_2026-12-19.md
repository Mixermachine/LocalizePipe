# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: max
- Events: 4472; tool calls: 70; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: eval\reports\language_steering_plan_review_2_events.jsonl
---**VERDICT: NOT READY ÔÇö revise the plan before implementation.**

Read-only review against the current tree; no files were modified.

## Blocking findings

1. **The stored-mode default/round-trip contract is internally contradictory.**

   Sections 2.3 and 4.1 require:
   - legacy `LanguageSettings(instructions = ...)` constructor with omitted mode ÔåÆ `OVERWRITE`;
   - parsed entries with no instructions ÔåÆ `APPEND`;
   - no mode persisted for entries without instructions.

   A single non-null enum field cannot satisfy both defaults without making `LanguageSettings` equality/round-tripping inconsistent. Existing tests compare defaults directly:
   - `LocalizePipeSettingsStoreTest.kt:57-69` round-trips `LanguageSettings(disabled = true)` with no instructions;
   - `LocalizePipeSettingsStoreTargetsTest.kt:14-23` round-trips `LanguageSettings(translationLocaleTag = "de")` with no instructions.

   If the data-class default is `OVERWRITE`, those parsed entries return `APPEND` and `assertEquals` fails. If the default is `APPEND`, every existing `LanguageSettings(instructions = ...)` caller silently changes from replacement to duplicationÔÇöthe exact backward-compatibility failure this plan exists to prevent.

   **Required decision:** either (a) keep a canonical stored default of `OVERWRITE` for bare entries and make the dialog compute the effective fresh-row `APPEND` only when instructions are blank, or (b) make the stored enum nullable/unset and define explicit effective-mode helpers. State the exact result for all four inputs: instructions/no mode, instructions/append, instructions/overwrite, no instructions/any mode/invalid. Update affected test expectations explicitly, including invalid-mode fallback (currently only ÔÇ£falls back safelyÔÇØ is stated).

2. **ÔÇ£Current language steeringÔÇØ cannot be resolved from the selected locale alone.**

   Runtime resolution in `LocalAiTranslationService.kt:150,232-235,329-344` depends on:
   - the translation-locale override (`effectiveLocaleTag` first);
   - the row locale;
   - the display-tag fallback;
   - the model family.

   For example, a `cnr` row with translation override `cnr-Latn` receives the shipped `cnr-Latn` directive, while `SteeringGenerated` has no `cnr` language-level entry. A UI lookup based only on the selected row locale would claim ÔÇ£No measured language steeringÔÇØ and fail to show what overwrite replaces. The same issue applies to per-family `SteeringGenerated.familyDirectives`; the table is empty today but the runtime contract and `SteeringInjectionTest` explicitly support it.

   **Required:** share one resolver with the runtime semantics (effective tag ÔåÆ row tag ÔåÆ display fallback, plus family). Decide how per-family overrides are presented; showing only one language-level directive is not truthful for ÔÇ£what would be replaced.ÔÇØ Refresh the area when the override field changes, not only when table selection changes. Directive provenance should use `SteeringGenerated.DATASET_VERSION`, not `LanguageRoutingGenerated.DATASET_VERSION`; `LanguageRecommendationRegistry.suppliedDirective` currently uses the latter and a different lookup order.

3. **The dialog currently drops provenance, and the plan does not specify atomic preservation of mode/provenance across rows, roots and reloads.**

   Evidence:
   - `computeLanguageSettingsRows` (`LanguageSettingsDialog.kt:58-88`) merges `instructions` but never `instructionsProvenance`; opening Language Settings and pressing Apply therefore writes `instructionsProvenance = null` through `buildSaveDataPerRoot`.
   - `loadData` preserves edits only as `Triple(disabled, translationLocaleTag, instructions)` (`:195-201`), and the pending-initial-settings path does the same. Mode and provenance would be lost on controller reload/add-language refresh.
   - Multi-root merging picks the last non-null instructions. If mode/provenance are merged independently, the row can pair root AÔÇÖs instructions with root BÔÇÖs mode.
   - `onSelectionChanged` returns early when the selected index is unchanged (`:453-455`), so a controller-triggered reload can leave the detail area showing stale steering/warning state.

   **Required:** define one atomic row identity `(instructions, instructionMode, instructionsProvenance)` per contributing root/winner; carry all three through `computeLanguageSettingsRows`, `loadData`, `pendingInitialSettingsMap`, `buildSaveDataPerRoot`, and selection refresh. Blank instructions must normalize to the fresh `APPEND` display without persisting a mode. Add tests for provenance round-trip, multi-root mismatch, and same-index reload.

4. **Recommendation/AddLanguage application is not specified atomically and will preserve existing provenance bugs.**

   In `LanguageSettingsDialog.kt:317-327`, `instructionsArea.text = ...` runs before `appliedInstructionProvenance` is assigned. Setting the document fires the document listener synchronously, so `updateFromFields` (`:431-447`) sees the old provenance and can mark the recommendation `CUSTOM`; the mode assignment would be exposed to the same ordering problem. `appliedInstructionProvenance` is also dialog-global rather than per-row.

   `AddLanguageDialog.kt:203-209` creates initial settings with instructions but no provenance; the plan only says to set `OVERWRITE`. `TranslationApplier.mergeInitialLanguageSettings` (`TranslationApplier.kt:296-310`) also currently keeps stale provenance when replacing instructions.

   **Required:** apply recommendation changes atomically under `isUpdatingUi` (or through a pure helper that writes row fields together): copy instructions only when they are actually applied, set `OVERWRITE` only in that case, keep provenance from the recommendation, and leave mode untouched for override-tag-only recommendations. Make AddLanguage carry mode and provenance into initial settings. Add explicit tests for override-only recommendations and AddLanguageDialog, neither of which appears in ┬º4.

## Additional gaps / non-material notes

- **Verification misses stated requirements:** no assertion for the tableÔÇÖs mode display, displayed directive provenance/version, override-tag-only recommendation preserving mode, AddLanguageDialog initial settings, multi-root mode pairing, or controller-triggered reload. Add these to ┬º4.
- **Blank custom + OVERWRITE does not replace anything** (the runtime table says it resolves to `builtIn`), yet ┬º4.2 asks for a warning whenever overwrite is selected with measured steering. Either condition the warning on non-blank custom text or word it as a future-mode description rather than ÔÇ£will replace.ÔÇØ
- **Preview/test seam remains undecided.** ÔÇ£Extract a panel if the dialog cannot be instantiatedÔÇØ leaves too much room to fall back to helper-only verification. Decide the seam in the plan and require the real component in the platform test.
- **`LanguageRecommendationPanel` applied state ignores instruction application:** `LanguageRecommendationPanel.kt:73-74` considers an instruction-only recommendation applied based on `currentOverride`, not instruction text. After applying a directive recommendation, the action link can remain visible. Related, but worth fixing or explicitly excluding while touching this flow.
- **Append + text identical to measured steering duplicates the directive by design.** After Apply ÔåÆ switch to Append, the text remains the supplied directive while the effective prompt contains it twice, and provenance may still read `SUPPLIED`. At minimum warn or relabel; otherwise the UI says ÔÇ£suppliedÔÇØ for a duplicated prompt.

## Verified correct

- Current test count is **407** from `build/test-results/test` XML (6 skipped), matching the planÔÇÖs baseline claim.
- Runtime currently replaces measured steering whenever explicit non-blank instructions exist, and `buildPrompt` uses the stated `Language-specific instructions:` label (`LocalAiTranslationService.kt:677-696`).
- `SteeringGenerated.familyDirectives` is empty in the current generated file and both generated dataset versions currently match, so the override/family resolution issue is a contract/UI correctness issue rather than an immediate dataset change.
- The scope is consistent with the authorization: no dataset, generated routing, evaluation-call, or shipping-artifact change is required for the described feature.
