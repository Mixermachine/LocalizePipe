# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: max
- Events: 5590; tool calls: 89; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_plan_review_2_2026-12-23_events.jsonl
---# Reviewer 2 Review ÔÇö UI / verification / product behavior

**Plan reviewed:** `eval/plans/2026-12-23-platform-locale-identifiers-and-android-qualifiers.md`  
**Verdict: revise-before-implementation** ÔÇö do not authorize implementation until the blockers below are resolved in the plan.

The core direction is sound: the Play incident is correctly diagnosed, `values-b+sr+Latn+ME` is the right Android folder target, the central registry and pinned table are the right shape, and the plan correctly avoids automatic rewrites and excludes parked evaluation-copy cleanup. However, the plan leaves several product-behavior decisions unresolved that directly change what users translate, save, and see.

## Blockers

### 1. Canonical internal row is unresolved and would change translation behavior

The plan recommends keeping `cnr` as the primary user-facing/internal code while merging `cnr`, `cnr-Latn`, and `sr-ME` into one `sr-Latn-ME` platform group, but these are distinct measured rows with different runtime behavior:

- `src/main/kotlin/de/aarondietz/localizepipe/model/LanguageRecommendationModels.kt:49-57` recommends override `cnr-Latn` for `cnr`; `sr-ME` has its own recommendation at lines 73-75.
- `src/generated/kotlin/de/aarondietz/localizepipe/generated/SteeringGenerated.kt:28-29` has measured directives for `cnr-Cyrl` and `cnr-Latn`, but no directive for bare `cnr`.
- `src/generated/kotlin/de/aarondietz/localizepipe/generated/LanguageRoutingGenerated.kt:2368` and `:2492` are distinct `cnr` / `cnr-Latn` rows with different measured scores and directive provenance.
- `src/main/kotlin/de/aarondietz/localizepipe/translation/service/LocalAiTranslationService.kt:106,151,335` uses the effective tag or `row.localeTag` for routing, severity, and steering.

Consequently, if migration or new selection persists `cnr` where the project previously used `cnr-Latn`, a row without an override loses its shipped steering and can change routing/severity. The plan's own example label uses `cnr-Latn` while its recommendation says `cnr` is primary, so tests and UI copy cannot be pinned yet.

**Required fix:** Define two separate concepts explicitly: platform folder identity (`sr-Latn-ME` ÔåÆ `b+sr+Latn+ME`) and translation/settings row identity. Preserve existing internal row keys during migration, and decide a canonical key for new rows that does not alter measured translation behavior (for example, preserving `cnr-Latn` as the translation row while presenting `cnr` as the product display code, or proving and testing an alias resolution that keeps steering/routing identical). Add before/after tests for existing `cnr`, `cnr-Latn`, and `sr-ME` projects asserting effective tag, steering text, routing/severity decision, and saved settings fields are unchanged by folder migration.

### 2. Same-platform collisions are not modeled; scanner and settings can silently lose data

The plan says collisions will be detected, but the current code collapses them:

- `src/main/kotlin/de/aarondietz/localizepipe/scan/StringsXmlScanner.kt:47-50` puts normalized tags into sets and uses `localeFiles.associateBy { it.normalizedLocaleTag }`. If `values-cnr` and `values-b+sr+Latn+ME` (or two aliases) coexist, one file wins arbitrarily and the other is invisible; `scanLanguageTargets` dedupes `existingLocaleTags` at lines 215-216.
- `src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/LanguageSettingsDialog.kt:58-80` keys rows and root membership by exact raw tag; `:113-139` saves only the row's key. Mixed legacy/canonical keys across roots can produce duplicate rows or drop one root's fields.
- `src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/AddLanguageDialog.kt:218-223,250-251` checks existing locales by exact string. If one selected root contains a legacy alias and another does not, `TranslationApplier.addLanguage` (`src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt:154,164-186`) can create a second canonical folder beside the legacy one.
- `src/main/kotlin/de/aarondietz/localizepipe/scan/SourceChangeMetadataStore.kt:22-35,54-73` stores source hashes under internal `localeTag`. Any migration that renames the internal key must preserve or migrate these hashes too; the plan does not mention this file.

**Required fix:** Model collisions explicitly in the scanner instead of keying only by canonical tag. Keep raw folder names/paths/qualifiers and surface multiple matching folders as a conflict; block applier writes for that root until resolved. Make Add Language's ÔÇ£already detectedÔÇØ check alias/platform-aware, and make `addLanguage` refuse before creating a folder when any existing alias occupies the same platform locale. Define deterministic alias lookup and save semantics for per-root settings so no existing key or field is dropped. Preserve or atomically migrate both `localizepipe-settings.json` and `localizepipe-source-hashes.json` keys, with mixed-root and collision tests.

### 3. Compose per-kind policy is unresolved and the applier cannot implement it yet

The plan correctly says Android and Compose must be treated separately, but open decision #2 has no concrete policy, source version, fixture, or acceptance criteria, and the implementation map is incomplete:

- `TranslationApplier.kt:154` computes one `folderName` before the target loop and ignores `target.originKind`; `ensureLocaleFile` at `:232-246` uses `row.localeQualifierRaw`; `applyInitialSettings` at `:185` persists the raw input tag.
- Existing recommendation copy at `LanguageRecommendationModels.kt:57` conflicts with the earlier Compose/Android assumptions and cannot be rewritten until the Compose policy is known.
- No Compose Multiplatform version or fixture project is named in the plan or repository dependencies.

**Required fix:** Resolve Compose support against a named Compose Multiplatform version/matrix and a small fixture project; document the expected folder qualifiers for `cnr`/`sr-Latn-ME` for Compose resources. Define the registry result per `ResourceKind`, including a typed unsupported result. Change `addLanguage` to resolve the qualifier inside the target loop from `target.originKind`, and `ensureLocaleFile` from `row.originKind`. Test Android and Compose separately, including mixed target lists, and block/mark unavailable per kind in the Add Language UI before any folder is created. Finalize recommendation copy only after this policy is settled.

### 4. Migration action lacks a concrete UX and state contract

Open decision #3 still leaves the product behavior undecided. The plan needs to specify:

- **Where** the issue appears: Language Settings row/detail, tool-window/locale-health surface, or both, and whether the action is per root or all roots.
- **What the confirmation shows**: exact old and new folder paths (`values-cnr` ÔåÆ `values-b+sr+Latn+ME`), the affected root/module, and whether `strings.xml` contents are preserved.
- **Conflict behavior**: if the target folder exists, show both folders and refuse without modifying either; never merge/delete.
- **State plumbing**: `ToolWindowUiState` / `LanguageSettingsRow` currently carry only tag and display name; legacy folder paths/conflict state need explicit fields. The implementation map also omits `LocalizePipeToolWindowController.kt` (`addLanguage` normalizes at `:762-813` and `writeAllLanguageSettings` at `:993`), `SourceChangeMetadataStore.kt`, and any model changes needed to carry migration state.
- **Failure/atomicity semantics**: a VFS folder rename plus settings write is not atomic across two files. Define validation and ordering, and what happens if the second write fails; do not claim atomicity unless rollback is implemented.
- **Live UI state**: preserve unsaved Language Settings edits and selected row across rescans/renames by platform identity, not raw tag (`LanguageSettingsDialog.kt:276-317,323`). Also specify whether translations continue writing into a legacy folder before migration; currently `ensureLocaleFile` returns `row.localeFilePath` directly for existing legacy files.

### 5. Verification plan cannot prove the claimed UI guarantees as written

- **Add Language is not testable in its current form.** `AddLanguageDialog` is private (`AddLanguageDialog.kt:71`) and its filter/catalog helpers are private (`:333,404,461`). Extract a shared internal catalog/search/filter API used by both dialogs, test it directly, and add a constructible/renderable seam similar to `LanguageSettingsDialog.buildCenterPanelForTest`.
- **125% scaling is not guaranteed.** `.pi/ui/README.md:96` explicitly states ÔÇ£No HiDPI. Scale factor is 1.0.ÔÇØ `LanguageSettingsDialogUiTest.kt:372` reads the ambient graphics scale (often 1.0 in tests), and `renderAndCheck` (`:331-390`) checks outer component bounds only. A table cell with clipped text still passes. The first table column is only 140 px (`LanguageSettingsDialog.kt:221`), so labels like `Montenegrin (Latin) ÔÇö cnr-Latn (Android: sr-Latn-ME)` will clip. Force or assert scale 1.25, render Add Language, override picker, Language Settings, and updated recommendation copy, and assert text fits cells or is exposed via tooltip/detail; check both table layout and dropdown width.
- **Search expectations are contradictory.** `cnr` and `Montenegrin` will also match the distinct `cnr-Cyrl` / `Montenegrin (Cyrillic)` row if it remains, so ÔÇ£finds one canonical entryÔÇØ must be restated as ÔÇ£one entry per platform identity; no duplicate `cnr`/`cnr-Latn`/`sr-ME` rows; list expected results explicitly.ÔÇØ Add `cnr-Cyrl`, `sr-Cyrl-ME`, mixed separator forms, and `Serbian (Latin, Montenegro)` cases.
- **Override picker preselection is broken for aliases.** `LanguageSelectionDialog.filterList` matches the preferred tag only by exact `it.tag.equals(targetTag)` (`LanguageSettingsDialog.kt:844-864`). With an existing override such as `cnr-Latn` or an alias, opening the picker can select index 0. Match preferred tags by registry alias identity and test it.
- **Unsupported-language UI/refusal is not tested.** The plan requires blocking/marking unavailable before folder creation (┬º3.4), but the verification list has no Add Language UI test for an Android-unavailable language and no applier test that refuses before creating a directory. Add both.
- **Release verification is narrower than the generated output.** The manual check only migrates the reported app's `values-cnr`. Also verify a fresh `addLanguage`-created folder, a migration fixture, and representative three-letter/script outputs (`ckb` ÔåÆ `values-b+ckb`, `ndc-ZW` ÔåÆ `values-b+ndc+ZW`, Cyrillic `sr-Cyrl-ME`) in a real AAB build with Play metadata/preflight. The static AOSP `locale_config.xml` snapshot is a good pinned reference, but it is not by itself proof of Play acceptance; record the Play preflight as the release oracle.
- **Existing tests and copy guard are omitted from the plan.** `LocaleDisplayUtilTest`, `FilesystemResourceLayoutScannerTest`, `LanguageSettingsDialogTest`, `LanguageSettingsDialogUiTest`, and `LanguageRecommendationRegistryTest` contain exact expected labels/qualifiers/copy that will need updating. Add assertions that stale `values-b+cnr+Latn` / bare-`cnr`-on-Android copy is gone, and that no new product string uses ÔÇ£not measuredÔÇØ (the parked measurement wording at `LanguageSeverityIndicator.kt:23` and `LanguageEvidenceReport.kt:103,114` must remain out of scope).
- **`zh-Hans` / `zh-CN` policy is ambiguous.** The target table says ÔÇ£e.g. `zh-Hans-CN` / platform canonicalÔÇØ while also saying existing valid folders are not renamed gratuitously. Pin the rule to preserve valid existing qualifiers (`zh-CN` ÔåÆ `zh-rCN`, `zh-Hans` ÔåÆ `b+zh+Hans`) and test it.

## Additional recommendations

- Show the **resource qualifier/folder** (or at least a tooltip/detail line) in addition to the Android BCP47 tag. For `sr-Latn-ME` they coincide, but for `ckb` the tag is `ckb` while the folder is `values-b+ckb`, and for `zh-CN` the folder is `values-zh-rCN`; users need the folder name to repair projects.
- When merging alias options in the catalog, ensure one deterministic recommendation is shown per platform identity; `LanguageRecommendationRegistry.findRecommendation` (`LanguageRecommendationModels.kt:126-152`) currently does exact normalized-key lookup and will otherwise show different advice for alias rows.
- Replace `AddLanguageDialog.normalizeLocaleTag` (`AddLanguageDialog.kt:404-411`) and any remaining qualifier construction through `Locale.forLanguageTag` (`LocaleQualifierUtil.kt:15,45`) with the pinned registry. Otherwise the UI can still rewrite tags according to the JDK/CLDR, contradicting the plan's ÔÇ£no JDK guessingÔÇØ rule.
- Keep the explicit confirmation that no implementation, dataset/routing changes, or evaluation-copy cleanup is authorized by this planning pass. That constraint is handled correctly in the draft.
