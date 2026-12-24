Verdict: **REVISE**

Two material blockers remain in current source. Prior five review rounds' blockers (malformed `b+`/legacy normalization, profile guessing from malformed metadata, new-file apply writes before binding/identity checks, cross-group row projection, etc.) are fixed and verified; R1/R2/R4/R5 and the gate evidence otherwise hold.

## P1 blockers

### P1-1 ÔÇö Compose profile resolution still guesses a supported profile from metadata unrelated to Compose (R3 / plan C1)
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/model/ProjectLocaleProfiles.kt:57-74`
- `:65-69` adds **every** referenced `libs.versions.<alias>` value found in build files to the Compose candidate set, regardless of whether the Compose plugin references it.
- `:57-58` also matches a bare `[versions] compose[-_]?multiplatform = "ÔÇª"` without a Compose plugin declaration.
- `:70-74` only swaps `-`/`_`, so Gradle dotted accessors (`alias(libs.plugins.compose.multiplatform)`) don't resolve.

Reproduced with the same regexes on `java.util.regex` (Kotlin `Regex` engine):
- No Compose plugin at all + `[versions] ktor = "1.10.0"` / `libs.versions.ktor.get()` ÔåÆ **`COMPOSE_1_10`**; `coroutines = "1.9.0"` ÔåÆ **`COMPOSE_1_9`** (fail-open guess; violates R3 "missing/absent metadata yields UNKNOWN_PROFILE").
- Genuine Compose 1.10 via `[plugins]` alias + any other `libs.versions.kotlin.get()` or `junit = "1.9.2"` reference ÔåÆ **`null`** ÔåÆ false `UNKNOWN_PROFILE` blocking creation/migration/readiness.
- `alias(libs.plugins.compose.multiplatform)` with hyphenated catalog alias ÔåÆ `null`.

**Required fix:** resolve catalog indirection only from the `org.jetbrains.compose` plugin declaration/alias (and its `version.ref`/literal), never from arbitrary `libs.versions.*` references or unattached `[versions]` names; normalize `.` Ôåö `-` catalog accessors; add regressions for the four fixtures above.

### P1-2 ÔÇö `scan()` and `scanLocaleReadiness()` emit different issue IDs for the same duplicate-folder / orphan condition, so merged UI state double-counts (F1 stable ID + deduped count)
**Evidence:**
- `src/main/kotlin/de/aarondietz/localizepipe/scan/StringsXmlScanner.kt:117-119` (`duplicate-folders` suffix) vs `:359-361` (`duplicate-folders|$tag`).
- `StringsXmlScanner.kt:74-77` (orphan id uses `resolvedInternalTag ?: parsedBcp47Tag`) vs `:435-437` (orphan id uses `null` identity; `internalLocaleTag = null`).
- Merge and count: `LocalizePipeToolWindowController.kt:299` `localeIssues = (scanResult.localeIssues + readinessIssues + recoveryDiagnostics).distinctBy { it.id }`; `LocalizePipeSwingPanel.kt:408-414` counts `newState.localeIssues.distinctBy { it.id }`.

Both forms survive `distinctBy { it.id }`: a two-folder duplicate-identity conflict yields **4** blocking issues instead of 2; each parseable orphan yields **2** warnings instead of 1. Existing tests only merge both lists for the duplicate-target case (whose suffix matches), so this is untested.

**Required fix:** make both producers use one shared ID/identity helper for duplicate-folder conflicts and orphan issues; add a regression merging `scan().localeIssues + scanLocaleReadiness()` with `distinctBy { it.id }` asserting one issue per folder and banner count = distinct conditions.

## Verification that passed (concise)
- **R1:** registry targeted check: `czr` valid=false only `UNSUPPORTED`; `de-CH-1996` valid=true, `platformRepresentable=false`, no canonical/`values-de-rCH`; `en-US-u-ca-gregory` valid=true/unsupported, no `values-en-rUS`; 0 `UNSUPPORTED` with `values-` qualifiers; 0 cross-group qualifier collisions; generator `validateFullTag` enforces complete-tag validation (`build_platform_locale_registry.js:94-152,506,542-544`).
- **R2/R4:** exact `(kind,profile,qualifier)` lookup, no canonical substitution; dynamic Compose candidates `RUNTIME_UNVERIFIED`; malformed `b+`/legacy region rejected (`PlatformLocaleModels.kt:870,889`); cross-group bindings refused; applier checks both `internalLocaleTag`/`localeTag`, blocks bad/conflicting targets, preserves operable unverified dynamic folders, and preflights/rolls back new-file writes (`TranslationApplier.kt:360-427`, etc.).
- **R5:** strict legacy/v2 settings and metadata parsers with typed failures/no mutation; shared `hasAmbiguousLegacyScope` (`LocalizePipeSettingsStore.kt:337,552`; `SourceChangeMetadataStore.kt:100,106,162`).
- **C/binding/row:** no production resolution path falls back to default profile; remaining `ANDROID_DEFAULT_PROFILE` uses are `minSdk` threshold mapping (`ProjectLocaleProfiles.kt:42`), unused compat helper `LocaleQualifierUtil.localeTagToQualifier`, and override-catalog/search display (`LanguageSettingsDialog.kt:1278,1326`).
- **VFS workaround (#7):** acceptable test-only fixture detail ÔÇö `PlatformLocaleMigrationWorkflowTest.refreshRoot` reconciles file nodes because the bundled test IDE JS/Vue initializer breaks on directory events; production `migrateLocaleFolder` performs real `root?.refresh(false,true)` + `syncRefresh()` + `scheduleRescan(60)` (`LocalizePipeToolWindowController.kt:1119-1137`), and the engine operates on real files.
- **Gates:** read-only XML parse: 72 suites, **515 tests, 0 failures, 0 errors, 6 skipped** (latest `2026-12-23T19:59:36.574Z`); frozen paths diff empty; workspace unchanged since prior pass (no source modified after 21:12).

## Non-blocking notes
- `LocaleMigrationEngine.kt:178-190`: preview sibling conflict scan uses registry exact `candidateForQualifier` only; a dynamic/malformed sibling spelling mapping to the same canonical target (e.g. Android `values-sr-Latn-ME` vs `values-b+sr+Latn+ME`, Compose 1.10 `values-en-GB` vs `values-b+en+GB`) is not detected as `TARGET_CONFLICT`. UI currently disables Migrate when the scanner's blocking `CONFLICT` is selected on the row, but the engine/controller API is unprotected ÔÇö use `resolveFolder`/`candidateForFolderQualifier` here.
- `TranslationApplier.kt:212,230`: `addLanguage` preflight passes basename `rootRelativePath` as `resourceRootPath` to `resolveFolder`; only issue codes are read, but it violates the F1 absolute-root invariant if these issues are ever surfaced.
- `PlatformLocaleModels.kt:929-955`: unregistered dynamic exact spellings are labelled `ACCEPTED_ALTERNATE`; release gates still refuse via `PLAY_UNVERIFIED`/`RUNTIME_UNVERIFIED`, but the label is semantically wrong.
- Plan C3's "regression test that no production path calls `defaultProfile()` as a fallback" does not exist as a test (only grep/implementation-report evidence).
