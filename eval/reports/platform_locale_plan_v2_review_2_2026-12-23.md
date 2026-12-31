# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: high
- Events: 4391; tool calls: 89; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_plan_v2_review_2_2026-12-23.jsonl
---# Independent v2 Review 2 ÔÇö Runtime, persistence, migration, architecture

**Plan reviewed:** `eval/plans/2026-12-23-platform-locale-identifiers-and-android-qualifiers.md`  
**Verdict: revise-before-implementation** ÔÇö the revised plan resolves the high-level direction from the first round, but several runtime and persistence contracts would still silently change translation behavior, lose per-root settings, or block crash recovery.

Read-only review; no files were modified.

---

## P0 ÔÇö Blocking correctness/data-preservation issues

### P0-1. Canonicalizing settings to `cnr-Latn` with override `cnr` does not preserve steering for old bare `cnr`

The plan says old `cnr` with no override migrates to a `cnr-Latn` settings row with `translationLocaleTag = "cnr"`, and asserts effective translation behavior is unchanged. That is false with the existing resolver.

Evidence:

- `src/main/kotlin/de/aarondietz/localizepipe/translation/service/LocalAiTranslationService.kt:233-235,328-335` passes both `effectiveLocaleTag` and `rowLocaleTag` into `LanguageRecommendationRegistry.measuredDirective`.
- `src/main/kotlin/de/aarondietz/localizepipe/model/LanguageRecommendationModels.kt:162-176` resolves steering as: lookup `effectiveLocaleTag` ÔåÆ **fallback to `rowLocaleTag`** ÔåÆ display-tag fallback.
- `SteeringGenerated.kt` has directives for `cnr-Latn` and `sr-ME`, but **no directive for bare `cnr`**.
- Therefore an old bare `cnr` row with no directive, migrated to row key `cnr-Latn` + override `cnr`, now finds the `cnr-Latn` directive in the row-key fallback. Its measured steering changes from none to `cnr-Latn`. If the old row had custom `APPEND` instructions, those instructions now append to `cnr-Latn` steering where previously there was no measured steering.
- The same migration also changes UI recommendation behavior: `LanguageSettingsDialog.kt:688-701` calls `findRecommendation(localeTag)` using the row key, so a migrated `sr-ME` row (key `cnr-Latn`, override `sr-ME`) displays `cnr-Latn` advice rather than `sr-ME` advice.

**Required plan change:** Define a migration representation that preserves both the folder identity and the **steering/routing fallback identity**. Prefer keeping existing settings keys (`cnr`, `sr-ME`, etc.) and binding the canonical folder to the existing key during migration; if settings keys must be canonicalized, the plan must explicitly change/define steering lookup semantics so an overridden legacy row does not inherit the canonical row's fallback directive, and must preserve recommendation/disclosure behavior for legacy overrides. Add direct tests through `resolveInstructions` and `measuredDirective` for old `cnr` (no override; custom APPEND; custom OVERWRITE), old `sr-ME`, and old `cnr-Latn` before/after migration.

### P0-2. Per-root settings are flattened by tag, so canonicalization loses per-root overrides, instructions, disabled state, and modes

The plan requires preserving per-root settings and alias/canonical rows, but the translation runtime currently flattens settings across roots:

- `src/main/kotlin/de/aarondietz/localizepipe/ui/toolwindow/LocalizePipeToolWindowController.kt:523-531` folds all roots' `LanguageSettings` into one `Map<String, LanguageSettings>` using `putIfAbsent(localeTag)`.
- `LocalAiTranslationService.kt:106,145,151,234` looks up settings only by `row.localeTag`.

If two roots both resolve to canonical key `cnr-Latn` but have different `translationLocaleTag`, instructions, `instructionMode`, or `disabled`, only the first root's entry is used for every row. Canonicalizing aliases makes this collision more likely, not less. The UI has the same lossy shape:

- `LanguageSettingsDialog.kt:44-105` merges all roots into one `LanguageSettingsRow` by exact `localeTag`.
- `LanguageSettingsDialog.kt:113-139` writes that single merged row back into every root in `presentInRoots`, overwriting root-specific values.

**Required plan change:** Key runtime settings resolution by `(resourceRootPath, locale identity)` rather than locale tag alone, or carry the per-root settings/effective identity on the row. Define how the settings UI represents differing per-root values (separate rows, per-root detail editor, or explicit merge rules that never write one root's value into another). Add mixed-root tests with `cnr`, `cnr-Latn`, and `sr-ME` settings differing in override/instructions/mode/disabled, both before and after migration.

### P0-3. ÔÇ£Resume idempotentlyÔÇØ contradicts the migration conflict preflight

The plan says a migration must block if the target canonical folder already exists, and also says a crash mid-migration leaves a state that the next migration can resume idempotently. Those rules conflict.

Folder rename, `localizepipe-settings.json`, and `localizepipe-source-hashes.json` are separate files; `WriteCommandAction` is not a crash-atomic filesystem transaction. Concrete partial states:

- Crash after folder rename (`values-cnr` ÔåÆ `values-b+sr+Latn+ME`) but before settings/hash migration: target folder exists with old settings/metadata. The current ÔÇ£target exists ÔåÆ blockÔÇØ rule blocks resume and reports a conflict.
- Crash after settings migration but before folder rename: old folder still exists with canonical settings key; the plan does not state whether this is resumable or a conflict.
- Copy-before-delete hash migration can leave both old and canonical hash keys; the plan does not define whether equal values are deduplicated, whether differing values are a conflict, or which ordering makes retry safe.

**Required plan change:** Specify a concrete migration state model and ordering. Distinguish ÔÇ£two pre-existing platform-equivalent folders/settingsÔÇØ from ÔÇ£the target produced by an interrupted rename.ÔÇØ Define recovery for each crash point, including hash-map equality/conflict rules and whether a migration marker or idempotent state inference is used. Test failure injection after each mutation step and verify retry resumes without data loss or a permanent conflict.

---

## P1 ÔÇö Major underspecification / missing consumers

### P1-1. Empty/default settings persistence is internally inconsistent

The plan requires settings JSON schema unchanged **and** says `writeAllLanguageSettings` must not drop empty/default entries needed to bind a canonical folder. But:

- `LocalizePipeSettingsStore.serialize` (`scan/LocalizePipeSettingsStore.kt:53-77`) omits any language whose fields are all default.
- `LocalizePipeToolWindowController.writeAllLanguageSettings` (`LocalizePipeToolWindowController.kt:993-1011`) filters out defaults and deletes the file when no non-default entries remain.
- Existing tests explicitly assert omission of default entries (`LocalizePipeSettingsStoreTest.serializesOmittingDefaultEntries`).

**Required plan change:** Choose one contract. If canonical folders can bind without an empty settings row (`none ÔåÆ canonical key`), state that no empty/default row is required and remove the contradictory requirement. If empty rows must be persisted, specify the exact schema/serialization change and update `writeAllLanguageSettings` and tests accordingly.

### P1-2. Scanner/classifier/conflict model is not concrete enough to implement

The plan says scanner results must expose platform resolution/status/conflicts and preserve raw paths, but current models cannot carry that:

- `ScanResult` only has `rows` and `detectedLocales` (`model/ScanModels.kt`).
- `LanguageAddTarget` only has `existingLocaleTags: List<String>` (`model/AddLanguageModels.kt`); it has no platform group, qualifier, status, or conflict/legacy folder list.
- `StringEntryRow` requires a non-null `localeTag` and `localeQualifierRaw`.
- `TranslationDeleteLocaleEntry` only has `localeTag`, `localeQualifierRaw`, `localeFilePath`.
- `AddLanguageDialog.kt:218-221,248-255` checks only exact tag equality against `existingLocaleTags`.
- `StringsXmlScanner.kt:46-50,144-164,215-218` collapses by `normalizedLocaleTag` and `associateBy`; the plan needs to define what `detectedLocales`, scan rows, delete targets, and `KeyTranslationsDialog` rows contain for:
  - a folder whose platform group maps to an alias key,
  - two folders in one root mapping to one platform group,
  - an unknown/malformed/unsupported folder,
  - conflicting settings vs metadata keys.

**Required plan change:** Specify result types (e.g., `LocaleIssue`/platform descriptor/conflict model), which consumers receive project-scoped resolution, and exact row/target representation for unmapped/legacy/conflicted folders. Include `model/ScanModels.kt`, `model/AddLanguageModels.kt`, `model/DeleteTranslationModels.kt`, `model/RowModels.kt`, and `ToolWindowUiState` in the implementation map.

### P1-3. Alias/canonical table is incomplete for existing platform-code settings and user-entered tags

The table defines `sr-Latn-ME` internal aliases as `cnr`, `cnr-Latn`, `sr-ME`, but existing projects can contain settings keys such as `sr-Latn-ME`, `sr-Cyrl-ME`, or other user-entered platform tags. Also:

- `LanguageTagResolver.kt` currently resolves unknown `sr-Latn-ME` through the base fallback to `sr` (`resolveKey`, base-language fallback). The revised plan says platform aliases must be checked first and `sr-Latn-ME` must not fall back to `sr`, but does not state migration/preservation rules for existing settings already using that key.
- For `he`/`iw`, `id`/`in`, `yi`/`ji`, the table says ÔÇ£collision/alias policy appliesÔÇØ but does not state which internal key is canonical for new rows (`he`? `iw`? `id`?). The dataset alias flags point to `he`, `id`, `yi`, which is different from the Android folder key.
- `tl`/`fil` and `mo`/`ro` remain deferred to an audit, and the canonical internal key for Compose creation is not stated.

**Required plan change:** Complete the mapping table for every existing/user-entered alias, including canonical internal key per target kind, legacy key migration/preservation behavior, and expected existing-project behavior when `sr-Latn-ME` changes from `sr` fallback to the platform group. Freeze the audit results before implementation authorization.

### P1-4. `addLanguage`/`applyInitialSettings` canonical key and per-kind behavior remain undefined

The plan says Android new entries use canonical internal key `cnr-Latn`, and `addLanguage` resolves qualifier per `target.originKind`. But:

- `TranslationApplier.addLanguage` (`apply/TranslationApplier.kt:151-185`) currently computes one qualifier before the target loop and passes the raw `normalizedLocaleTag` to `applyInitialSettings`.
- `applyInitialSettings` writes settings under that raw key (`TranslationApplier.kt:185,212-224`).
- For a mixed Android/Compose target list, it is unspecified whether Android target settings get canonical key `cnr-Latn`, Compose target settings get a different canonical key, and how `initialSettings` overrides map to each.
- Add Language duplicate detection must use platform-equivalent existing folders, not `target.existingLocaleTags` equality (`AddLanguageDialog.kt:218-221,248-255`), and must include legacy/conflicting folders even if they are not normal `existingLocaleTags`.

**Required plan change:** Define the canonical internal key and initial-settings key per `ResourceKind`, the per-target preflight duplicate check, and the typed failure result for unsupported/conflicting targets before any VFS write.

### P1-5. Source hashes and marker maintenance have no conflict/alias contract

The plan mentions moving source-change hashes from old key to canonical key, but not:

- what happens when both old and canonical keys exist with different key/hash maps,
- what happens when settings and metadata bind different alias keys (the plan calls this a conflict but does not define validation across both stores),
- `SourceChangeMarkerManager.buildPopulatePlan`/`removeMarkers` currently filter `normalizedLocaleTag != null` and key metadata by that tag (`apply/SourceChangeMarkerManager.kt:56-100,112-139`). With alias folders it can skip the second equivalent folder or write hashes under one alias key; it needs the same root-scoped resolver and conflict refusal as the scanner.

**Required plan change:** Add metadata merge/conflict rules and require `SourceChangeMarkerManager` to use the shared project-scoped resolver. Add tests for populate/remove with alias folders and conflicting settings/metadata.

### P1-6. Onboarding settings write can delete alias rows or show duplicate platform entries

`OnboardingWizard.kt:796-803` builds language choices from all dataset rows with `aliasOf == null`, so `cnr`, `cnr-Latn`, and `sr-ME` remain separate entries. If the new catalog collapses them, `writeTargets` (`OnboardingWizard.kt:928-955`) still retains only exact `session.targets` keys (except rows with instructions/disabled). Selecting the canonical `cnr-Latn` entry would delete existing `cnr`/`sr-ME` rows that lack instructions/disabled, losing their preserved overrides/effective identity. If the wizard continues to show all three, it violates the ÔÇ£one platform-group catalog entryÔÇØ requirement.

**Required plan change:** Define alias-aware target selection and merge/retention for onboarding, including preservation of all existing per-root fields and effective tags. Add onboarding write tests for existing `cnr`/`sr-ME` settings and target deselection.

---

## P2 ÔÇö Completeness, verification, and smaller gaps

- **Missing UI/catalog consumer:** `LocalizePipeSettingsConfigurable.kt:693-696` builds its language/test-target lists from `TranslateGemmaLanguageMapper.supportedLocaleTagsForUi()`, which uses `Locale.getISOLanguages()` (`translation/TranslateGemmaLanguageMapper.kt:63-65,122-127`). If the catalog is the sole UI source for language identity/search, either include this configurable and UI tag-list API in the plan or explicitly scope them out as translation-model options rather than platform/display options.
- **Compose version/fixture is still unnamed.** The plan states Compose supports 2/3-letter codes and `b+` forms, but gives no Compose Multiplatform version/matrix, source citation, or fixture path. Name the version and fixture before relying on Compose folder behavior; keep the AAB/Play preflight as the release oracle.
- **Static checker scope needs to exclude historical/eval mentions.** `values-cnr` and `values-b+cnr+Latn` occur in historical plans and probe scripts (e.g. `eval/plans/2026-10-29-montenegrin-language-recommendations.md`, `eval/scripts/probe_index_translate_template2.js`). Define the checker scope as product/runtime copy and generated tables, not all repository text.
- **`verify_steering_gap_result.js` allowed-path maintenance is correctly called out** (`eval/scripts/verify_steering_gap_result.js:420-447`), but the final list must include any new `src/main` files and main resources, and the plan should state that the allowed-path update happens in the same authorized implementation pass rather than before review.
- **General UI consumers through `LocaleDisplayUtil`** (`LocalizePipeSwingPanel`, `KeyTranslationsDialog`, settings/onboarding labels) will inherit display labels, but `GroupedStringRows.kt` still groups by exact `localeTag`; if platform-group dedupe is intended in the tool window row list, include that grouping model explicitly.

---

## Implementation-readiness checklist

**Specified well enough to guide work**
- Central platform locale registry concept with three domains: internal row key, platform group/qualifier, effective translation tag.
- Incident examples (`cnr`, `cnr-Latn`, `sr-ME`, `cnr-Cyrl`, `ckb`, `ndc-ZW`, Chinese forms) and separate syntax/platform/Play status axes.
- Android vs Compose policy at a high level; per-kind resolver requirement.
- No scan-time rewrite, explicit migration action, conflict refusal, source-hash migration intent.
- Broad test/render/release plan and static-checker intent.

**Still underspecified / missing**
- Exact steering/override semantics after settings-key canonicalization (P0-1).
- Per-root settings resolution in `LocalizePipeToolWindowController`/`LocalAiTranslationService` and per-root UI save semantics (P0-2).
- Migration state machine, crash recovery, hash conflict handling, and target-vs-resumed-state distinction (P0-3).
- Empty/default settings serialization contract (P1-1).
- Concrete scanner/conflict/issue models and missing model files (P1-2).
- Full alias/canonical table, including existing `sr-Latn-ME`/`sr-Cyrl-ME` and `he`/`id`/`yi` canonical keys (P1-3).
- `applyInitialSettings` per-kind key conversion and Add Language preflight models (P1-4).
- `SourceChangeMarkerManager` alias/conflict behavior (P1-5).
- Onboarding alias-retention behavior (P1-6).
- `LocalAiTranslationService.kt`, `model/ScanModels.kt`, `model/AddLanguageModels.kt`, `model/DeleteTranslationModels.kt`, `model/RowModels.kt`, `settings/LocalizePipeSettingsConfigurable.kt` as explicit implementation paths (or explicit scope-out).
- Compose version/fixture and static-checker scope (P2).

---

## Operator decisions needed before implementation

1. **Settings-key migration strategy:** keep existing legacy keys and bind canonical folders to them, or canonicalize keys with an explicit new steering-identity/override contract. This decides P0-1.
2. **Per-root settings model in UI and translation runtime:** whether one UI row may represent different settings across roots, or per-root rows/details are required. This decides P0-2.
3. **Crash-recovery contract:** whether migration uses a durable marker/journal or strictly infers state from folder/settings/hash combinations, and what conflict states are allowed after interruption.
4. **Compose policy and version:** name the Compose Multiplatform version/fixture and approve the per-kind canonical internal key/folder policy.
5. **Audit outcomes for all 271 dataset tags plus user-entered aliases:** freeze `acceptedAlternate`, `legacyNeedsMigration`, `unsupportedForAndroid`, and `tl`/`fil`/`mo`/`ro` decisions before authorizing the table.
6. **Scope approval for production paths:** explicitly authorize the additional files identified above, and approve the exact `verify_steering_gap_result.js` allowed-path update when implementation begins.
