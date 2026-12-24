# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: high
- Events: 4352; tool calls: 75; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_research_migration_review_2_2026-12-23.jsonl
---# Independent Reviewer 2 Review ÔÇö Migration, Runtime/Persistence, UX Safety, Verification

**Plan reviewed:** `eval/plans/2026-12-23-platform-locale-research-and-migration.md`  
**Mode:** read-only review; no files were modified.  
**Verdict: `revise-before-implementation`**

The plan fixes the most important earlier misdesign: migration keeps existing internal settings keys and binds canonical folders to them (┬º2.1), so the `cnr` ÔåÆ `cnr-Latn` steering change found in the prior review is avoided in principle. It also correctly states no auto-migration, explicit per-root migration, persistent warnings, a durable journal concept, and a Play/evidence gate. However, Part 2 is still a concept sketch rather than an implementable data/state/UI contract. Several P0 contradictions would lose bindings, lose default/alias rows, classify migrated folders incorrectly at runtime, or make crash recovery non-resumable.

---

## P0 ÔÇö Blocking correctness / data-preservation issues

### P0-1. Binding contract contradicts existing settings persistence; every settings writer destroys bindings

Evidence:
- ┬º2.3 (lines 313ÔÇô339): bindings are stored in the same per-root settings file as an additive top-level field, and **ÔÇ£binding must reference an existing row.ÔÇØ**
- `scan/LocalizePipeSettingsStore.kt:53-77` serializes only rows that have `translationLocaleTag != null || disabled || instructions != null`. All-default rows are deliberately dropped; this is asserted by `LocalizePipeSettingsStoreTest.kt:188-199` (`serializesOmittingDefaultEntries`).
- `ui/toolwindow/LocalizePipeToolWindowController.kt:993-1011` (`writeAllLanguageSettings`) filters out default rows and **deletes the settings file** (`:1005-1008`) when no non-default languages remain.
- Other writers construct a fresh `LocalizePipeSettings(languages = ÔÇª)` and therefore would drop any new top-level `folderBindings` field:
  - `ui/dialog/LanguageSettingsDialog.kt:113-139` (`buildSaveDataPerRoot`)
  - `ui/onboarding/OnboardingWizard.kt:928-975` (`writeTargets`; also retains only selected/instructions/disabled keys at `:950-954`, so untouched alias rows can be dropped)
  - `apply/TranslationApplier.kt:212-229,296-317` (`applyInitialSettings` / `mergeInitialLanguageSettings`)

Consequence: a legacy folder with a default behavior row (`cnr`, no override/instructions/disabled) is the normal case. Migration wants a binding to `cnr`, but the row is not persistable and the file may be deleted by the next Apply. The binding then vanishes or references a non-existent row, and the migrated canonical folder falls back to the registry canonical tag (`cnr-Latn`) ÔÇö reintroducing the exact steering/disclosure change this plan exists to prevent.

**Required plan change:** Freeze one persistence contract and list every writer:
- Either (a) persist a row-existence marker for rows referenced by a binding (changes serializer/schema and the `serializesOmittingDefaultEntries` test), or
- (b) explicitly allow a binding to reference a valid internal tag without requiring a persisted `languages` entry, and define validation accordingly.
- Explicitly require `folderBindings` and unknown top-level fields to survive **all** writes: `LocalizePipeSettingsStore.parse/serialize`, `writeAllLanguageSettings`, `buildSaveDataPerRoot`, `OnboardingWizard.writeTargets`, `TranslationApplier.applyInitialSettings/mergeInitialLanguageSettings`, plus migration writes. Add round-trip tests proving a binding/row survives Language Settings Apply, onboarding commit, and Add Language initial settings.

### P0-2. The journal state machine is not crash-recoverable as written

Evidence:
- ┬º2.5 (lines 366ÔÇô393) says: journal phase is ÔÇ£monotonically recordedÔÇØ; on startup/scan, resume only if current disk state matches the journalÔÇÖs **expected phase/precondition**, otherwise stop with a conflict.
- A crash between a state mutation and the journal phase update leaves disk **one step ahead** of the journal:
  - binding written, journal still `PLANNED`;
  - folder renamed, journal still `SETTINGS_WRITTEN`;
  - journal write itself partially written.
  Under the stated rule all of these look ÔÇ£inconsistentÔÇØ and permanently block ÔÇö contradicting ÔÇ£resume forward idempotently.ÔÇØ
- No atomic-write requirement for the journal, settings/binding file, or hash file. Current writers use `VfsUtil.saveText`/`createChildData`, which truncate in place. `LocalizePipeSettingsStore.parse` returns an empty settings object on malformed JSON (`scan/LocalizePipeSettingsStore.kt:17-19`), so a crash mid-write can lose all language settings. `OnboardingWizard.kt:961-970` already shows the correct temp-file + `ATOMIC_MOVE` pattern to mandate.
- ÔÇ£enough pre/post-state fingerprintsÔÇØ (┬º2.5 line 373) is unspecified; external-edit detection cannot be implemented or tested.
- No behavior defined for: corrupt/unparseable journal; stale journal whose root was moved/deleted or already completed; missing source and missing target; in-process exception (resume vs rollback); whether a failed/cancelled migration leaves a journal or can be abandoned; exact journal path.
- Journal path ÔÇ£beside the settings fileÔÇØ (`localizepipe-settings.json` lives in the **parent** of the resource root, e.g. `src/main/`, per `LocalizePipeSettingsStore.kt:12-14` and `LocalizePipeSettingsStoreTest.kt:70-78`) may be shared by multiple resource roots/kinds under one parent. Per-root vs per-parent ownership and name collisions are unresolved.

**Required plan change:** Add a concrete state/acceptance table per journal phase: accepted disk states (exactly at recorded phase or one completed step ahead; idempotent replay), exact fingerprint fields (folder file list + content hash of `strings.xml`/folder, relevant settings row+binding slice, relevant hash slice), atomic write/fsync/replace rules for journal/bindings/settings/hashes, corrupt/stale journal handling (diagnostic, never apply to a different root), explicit rollback/cancel vs resume policy, missing source/target handling, and exact journal file path/name derivation plus collision rule. Also specify behavior when editor documents inside the renamed folder have unsaved changes.

### P0-3. ÔÇ£Hash migrationÔÇØ and phase 4 contradict preserved internal keys

Evidence:
- ┬º2.1 (lines 269ÔÇô272): migration changes only the folder path + binding; internal keys are preserved. ┬º2.5 says ÔÇ£any path/qualifier-keyed metadata described belowÔÇØ but source hashes are keyed by **internal locale tag** (`scan/SourceChangeMetadataStore.kt:11-14,48-73`; `apply/SourceChangeMarkerManager.kt:32-46`).
- Yet ┬º2.4 item 6 (lines 357ÔÇô358) and ┬º2.5 phase 4 (`HASHES_MIGRATED`, line 379) still require migrating hash keys, blocking on ÔÇ£if both old and target keys exist with conflicting maps, block; equal duplicates may be dedupedÔÇØ, and exposing ÔÇ£source-hash migration statusÔÇØ in success copy (┬º2.2 line 307).
- With preserved internal keys and resolution returning the same internal tag, there is no oldÔåÆtarget key change. At best phase 4 is a no-op; at worst it invents a key rewrite/merge that can corrupt or conflict with hashes.

**Required plan change:** Remove hash-key migration or redefine phase 4 as verification-only: metadata parses, hashes for the preserved internal key still resolve, and no duplicate internal key/folder conflict exists. Update ┬º2.4 item 6, ┬º2.5 phases, ┬º2.2 success copy, ┬º2.7 wording, and tests. If an exceptional case genuinely changes effective key (e.g. pre-existing `sr-Latn-ME` row being bound to a legacy key), specify exact before/after keys and conflicts; otherwise do not include it.

### P0-4. Runtime and scanner consumers still flatten by tag; migrated folders misclassify outside the scanner

Evidence:
- ┬º2.3 line 339ÔÇô340 says runtime/UI must not flatten settings by `localeTag` alone, but ┬º2.7 and ┬º2.8 name no API/model change.
- Actual flattening remains: `ui/toolwindow/LocalizePipeToolWindowController.kt:523-531` folds all rootsÔÇÖ settings into one map with `acc.putIfAbsent(localeTag, langSettings)`; `translation/service/LocalAiTranslationService.kt:67,106,145,151,233-235` takes `Map<String, LanguageSettings>` keyed only by `row.localeTag`. With per-root bindings, root A and root B `cnr` rows can differ in override/instructions/mode/disabled, and root B silently uses root AÔÇÖs settings.
- Folders are classified independently in several consumers without bindings/settings:
  - `scan/ResourcePathClassifier.kt:18,30` returns one `normalizedLocaleTag`
  - `scan/StringsXmlScanner.kt:49-50` (`associateBy { it.normalizedLocaleTag }`), `scanDeletionTargets`, `scanLanguageTargets`
  - `apply/SourceChangeMarkerManager.kt:51-143,210-225` (`buildPopulatePlan`/`buildRemovePlan`/`findLocalizedFiles`)
  - `ui/dialog/KeyTranslationsDialog.kt:157-190` (`resolveAllVariantsForKey`)
  After migration, `values-b+sr+Latn+ME` will classify as `sr-Latn-ME` in these paths unless they receive root-scoped binding resolution. That creates duplicate rows, wrong delete targets, wrong hash keys, and wrong variant display.
- `model/LanguageAddModels.kt` / `ScanModels.kt` / `ToolWindowUiState` (`LocalizePipeToolWindowController.kt:1054-1075`) have no fields for platform status, qualifier, warnings/conflicts, or per-root detected locales (`ScanResult.detectedLocales: Set<String>` is global; `LanguageAddTarget.existingLocaleTags` is exact tags only). The warning UX in ┬º2.2 cannot be implemented against these models.

**Required plan change:** Specify the concrete runtime resolution contract (`(resourceRootPath, kind, internal localeTag)` or carrying resolved per-row settings), change `LocalAiTranslationService`/controller call sites explicitly, and require every classifier consumer to use the shared root-scoped resolver. Define the new/changed data models in `ScanModels.kt`, `AddLanguageModels.kt`, `DeleteTranslationModels.kt`, `RowModels.kt`, and `ToolWindowUiState` (issues/warnings, per-root resolved tags/statuses/qualifiers), and include them in the implementation map and tests.

---

## P1 ÔÇö Major underspecification / missing consumers

### P1-1. Binding lookup semantics, lifecycle, and stale-binding hazard are undefined

- ┬º2.3 shape includes both `platformTag` and `qualifier`, but resolution is described ambiguously as `(root, kind, detected qualifier/platform)` and validation mentions `platformTag/profile` (profile undefined).
- If lookup requires exact qualifier, a manual rename between accepted alternates breaks the binding and silently changes the row identity to the canonical internal tag.
- If the bound folder is deleted, the plan only says stale bindings ÔÇ£do not authorize deleting a row/folder and are surfaced as diagnostics.ÔÇØ It does not say whether a stale binding will later rebind a newly created folder with the same platform tag to the old row ÔÇö a silent misbinding hazard.
- Binding schema lacks an id/version/provenance; there is no duplicate/conflict rule at save time beyond ÔÇ£conflicting bindings are errors.ÔÇØ

**Required plan change:** Define lookup precedence (platform group vs exact qualifier, normalization/case), accepted-alternate behavior, binding id/schema version, stale-binding behavior (never auto-bind a new folder without explicit confirmation; explicit remove/bind repair actions), and how multiple rows in one platform group choose a binding.

### P1-2. Per-root UI model, warning surface, and save behavior are not concrete; unsaved-edit rule is left open

- ┬º2.6 says per-root rows/detail and no merged cross-root write, but current code merges by exact locale tag across roots (`LanguageSettingsDialog.kt:44-110`) and writes one merged row back to every root in `presentInRoots` (`:113-139`).
- No row model/id is defined for root/kind/platform/qualifier/status/warning, no selection/refresh identity (plan only says ÔÇ£by its preserved internal key and platform identityÔÇØ), no edit/save semantics when a root contains an IJE/alias key or an unbound canonical folder.
- Unsaved edits rule is explicitly deferred: ÔÇ£either block ÔÇª or migrate only persisted disk state ÔÇª Define and test one ruleÔÇØ (┬º2.6 lines 402ÔÇô405). That is a required product decision, not an implementation detail.
- Tool-window warnings have no model or component: `LocalizePipeSwingPanel.kt:408-413` shows a detected-locale summary only; no warning list/banner state in `ToolWindowUiState`, no gallery scenario specified.
- Add Language / override picker remain private/exact-tag/JDK-driven: `AddLanguageDialog` is private (`AddLanguageDialog.kt:71`), duplicate detection is exact `existingLocaleTags` equality (`:218-223,250-255`), and tag lists use `Locale.getISOLanguages()` (`AddLanguageDialog.kt:467`, `LanguageSettingsDialog.kt:795`, `TranslateGemmaLanguageMapper.kt:63-65,122-127`). Plan says ÔÇ£as neededÔÇØ rather than specifying replacement catalog/search API and alias-aware duplicate detection.

**Required plan change:** Freeze the unsaved-edit rule; define per-root `LanguageSettingsRow`/issue models, save/load flow, warning component/state + gallery scenario, AddLanguage/LanguageSelection catalog seam and platform-aware duplicate detection, and re-state the earlier planÔÇÖs concrete catalog/search/display/125%-fit requirements or explicitly supersede them.

### P1-3. Add-language / apply-folder write paths and fail-closed behavior dropped from the plan

- ┬º2.7 lists `addLanguage`, `ensureLocaleFile`, deletion/key-translation flows, onboarding, but no behavior is specified. Current code:
  - computes one folder name before iterating targets, ignoring per-target `originKind` (`TranslationApplier.kt:153-154`)
  - creates directories before validating all targets and writes initial settings under the raw tag (`:164-229`)
  - `ensureLocaleFile` reuses a legacy `row.localeFilePath` or falls back to `values-${row.localeQualifierRaw}` (`:232-246`)
  - onboarding retention can drop untouched alias rows (`OnboardingWizard.kt:950-954`)
- Part 1 defines fail-closed research policy, but Part 2 has no typed unsupported/conflict refusal-before-VFS-write contract or Add Language UI blocking behavior.

**Required plan change:** Specify per-kind qualifier resolution inside the target loop, preflight of **all** selected targets before any VFS write, typed refusal result for unsupported/conflicting targets (no folder created), platform-equivalent duplicate checks before OK, `ensureLocaleFile` refusal for legacy/mismatch folders, canonical initial-settings key per kind, and onboarding preservation of existing alias rows/bindings.

### P1-4. Verification plan is not actionable for the actual implementation surface

┬º2.8 lists good headline items, but omits concrete tests for:
- `LocalAiTranslationService`/controller per-root mixed settings (`cnr` in root A vs root B with different override/instruction/mode/disabled);
- `SourceChangeMarkerManager` populate/remove with bound canonical folders and preserved hash keys;
- `KeyTranslationsDialog`, `scanDeletionTargets`, `ensureLocaleFile`, `addLanguage` mixed Android/Compose preflight, `applyInitialSettings`;
- `OnboardingWizard.writeTargets` binding/row retention;
- binding survival through `buildSaveDataPerRoot` / `writeAllLanguageSettings` / default-row persistence changes;
- Add Language unsupported/duplicate UI and refusal before folder creation;
- warning persistence/list synchronization/conflict diagnostic presentation;
- existing tests that must be updated (`LocalizePipeSettingsStoreTest.serializesOmittingDefaultEntries`, `LanguageSettingsDialogTest` root-merge/save data, `FilesystemResourceLayoutScannerTest` qualifier expectations).
- **125% render checks are not achievable with the current harness:** `.pi/ui/README.md:96` states ÔÇ£No HiDPI. Scale factor is 1.0.ÔÇØ; `LanguageSettingsDialogUiTest.kt:372` uses ambient `graphicsConfiguration.defaultTransform`, and `renderAndCheck` checks outer bounds only. Long labels in a 140 px first column will clip while passing bounds. The plan must state how scale is forced/asserted and text-fit/tooltip checks are made, or drop the claim.

### P1-5. ÔÇ£Release preflightÔÇØ product feature has no integration point

┬º2.2 says warnings persist and ÔÇ£release preflight reports the blockerÔÇØ; ┬º2.7 mentions a ÔÇ£release/preflight checkerÔÇØ and ┬º2.8 tests it, but the product currently has no preflight/release gate component (only eval scripts and the IDE plugin with scanner dialogs). It is unspecified whether this is an IDE action, a Gradle/Task hook, an external script, what it reads (project folders vs built AAB), and how it treats `legacyNeedsMigration`, conflicts, `unverified`, or `unsupported`.

**Required plan change:** Name the deliverable, trigger, input, output/exit behavior, and status policy. If it is external/operator-only, scope it out of product UI explicitly.

### P1-6. Journal placement and side-effect interactions need explicit handling

- Journal ÔÇ£beside the settings fileÔÇØ lands in the source-set parent directory (not `res/`); exact path/name, one-per-root vs one-per-parent, and whether it is hidden/ignored by VCS are unspecified. Settings/hash files already use the parent directory convention (`LocalizePipeSettingsStore.kt:12-14`).
- Migration folder rename while an editor has unsaved documents inside the folder, and VFS refresh/rescan behavior after journal/settings writes, are not covered by ┬º2.6 (which only covers unsaved edits inside the Language Settings dialog).
- Add: exact journal path derivation, collision rule, document-save/block rule, explicit VFS refresh/rescan trigger, and ensure scanner/UI ignore journal/hash files.

---

## P2 ÔÇö Smaller gaps / consistency notes

- **Warning copy tied to evidence axes:** ┬º2.2ÔÇÖs examples (ÔÇ£Android will not load this translation from this folderÔÇØ, ÔÇ£can be rejected by Google PlayÔÇØ) must be selected per folder from the registryÔÇÖs separate `syntaxValid`/`runtimeStatus`/`playStatus` evidence, not hardcoded for all `legacyNeedsMigration` folders. A folder that loads on some APIs must not be labeled ÔÇ£will not load.ÔÇØ
- **Conflict UX is only ÔÇ£user must resolveÔÇØ:** for duplicate legacy folders mapping to one canonical destination (`values-cnr` + `values-b+cnr+Latn` + distinct `cnr`/`cnr-Latn` rows), define the offered actions (open folder, preview conflict, manual resolution) and ensure non-selected rows/folders are never silently dropped. ÔÇ£Multiple candidate rows require explicit selectionÔÇØ needs candidate enumeration rules (never guess by display name).
- **Existing platform-tag rows (`sr-Latn-ME`, `sr-Cyrl-ME`):** if already present as row/folder keys, they are also binding candidates; state whether they are preserved as distinct rows, how binding ambiguity is resolved, and what hashes under those keys do.
- **Global `detectedLocales` / roots without `values` base:** scanner requires a base `values/strings.xml` (`StringsXmlScanner.kt:31-35`); legacy locale folders in a root lacking base are invisible to warnings and language targets. State whether out of scope or surfaced as diagnostics.
- **Per-root vk / target kind sharing one settings parent:** `kind` is in binding JSON, but `LocalizePipeSettingsStore.settingsFilePath(resourceRootPath)` keys by parent directory; confirm settings/journal can represent two resource roots/kinds sharing a parent without collision if that can occur.
- **`LocalizePipeSettingsConfigurable` UI language lists** derive from `TranslateGemmaLanguageMapper.supportedLocaleTagsForUi()` + `Locale.getISOLanguages()` (`TranslateGemmaLanguageMapper.kt:63-65`). Part 2 says ÔÇ£as neededÔÇØ; explicitly decide whether these lists remain model-test tags (scoped out) or must use the new catalog.

---

## Migration implementation-readiness checklist

**Specified well enough to guide work**
- Preserve existing internal settings keys; folder migration does not rewrite them.
- Root-scoped binding concept, additive to settings file.
- Explicit operator migration only; no auto-migrate/merge/delete.
- Persistent warning intent; neutral copy; no measurement-copy additions.
- Durable journal concept, configurable phases, no silent overwrite on conflict.
- Research/evidence gate and separate syntax/platform/Play statuses.
- Root-scoped runtime/UI resolution intent.

**Underspecified / missing**
- Persisted representation of bindings and default/alias rows; preservation across every settings writer.
- Binding schema/version/lookup precedence/lifecycle/stale-binding handling.
- Journal state acceptance matrix (ahead states), atomic write rules, fingerprints, corrupt/stale journal, missing target/source, rollback/cancel, exact path.
- Removal/redefinition of hash-key ÔÇ£migrationÔÇØ under preserved keys.
- Per-root runtime API (`LocalAiTranslationService`, controller), all classifier consumers, model types for issues/statuses/warnings.
- Concrete per-root Language Settings row/save model; unsaved-edit rule; warning UI/gallery scenario.
- AddLanguage/LanguageSelection catalog seam, alias-aware duplicate detection, fail-closed UI.
- `addLanguage`/`ensureLocaleFile` per-kind preflight/refusal, initial settings, onboarding retention.
- Release preflight deliverable and status behavior.
- Concrete verification tests per consumer and a real 125% render/text-fit method (current harness is 1.0 only).
- Exact open decisions currently deferred to implementation (binding name, journal name, unsaved-edit rule).

---

## Operator decisions needed before implementation

1. **Binding persistence contract:** persist empty/default rows referenced by bindings vs allow bindings to reference default internal tags without a persisted row; plus freeze binding field names/version and matching rules.
2. **Journal durability contract:** exact path/name/ownership; atomic write mechanism; resume-vs-rollback/cancel policy; handling of corrupt/stale journals and missing source/target; editor unsaved-document behavior during folder rename.
3. **Per-root UI model and surfaces:** one row per `(root, kind, internal key)` vs per-root detail pane; placement of warning/migration list and preview; the single unsaved-edit rule; whether `LocalizePipeSettingsConfigurable` language lists are in scope.
4. **Fail-closed and conflict UX:** exact copy/behavior per syntax/runtime/Play status; actions available for duplicate-folder conflicts; what users can do when migration is blocked; scope of `AddLanguage` refusal before folder creation.
5. **Release preflight deliverable:** product action vs Gradle/build hook vs external operator script; inputs; and policy for `legacyNeedsMigration`, conflict, `unverified`, and `unsupported`.
6. **125% verification:** approve a render-harness change to force scale and assert text fit/tooltips, or replace the requirement with another concrete UI-fit test.
7. **Scope authorization:** production `src/main` paths and static-gate allowed-path updates only after the above are frozen and the plan passes review.
