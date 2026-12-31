## Verdict: REVISE

Fresh read-only inspection against the current workspace. Workspace is unchanged since the prior pass: no `src/`, `eval/scripts/`, or `eval/plans/` file is newer than `2026-12-24 01:17`; latest test XML remains `01:17:36Z` (read-only totals from `build/test-results`: 72 suites, 536 tests, 0 failures, 0 errors, 6 skipped). The 32 documented fixes (including fix 32 onboarding de-selection, `OnboardingWizard.kt:937-963`) are present. One P1 remains from the prior pass and is unaddressed.

### P1 ÔÇö Uppercase legacy language folder spelling is case-folded into a valid identity instead of rejected

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:1122-1131` (`parseFolderQualifierInternal`, non-`b+` branch):
  `val lang = parts[0].lowercase(Locale.ROOT)` is validated against `[a-z]{2,3}` and returned as `ParsedQualifier(lang, ..., syntaxValid = true)` for a 2-letter language (`:1129-1131`). The raw language subtag is never checked for the documented lowercase form, unlike the `b+` branch (`:1112`, requires raw `[a-z]{2,3}`) and the legacy region branch (`:1134-1137`, requires raw `r[A-Z]{2}`).
- For `values-EN`, `values-EN-rGB`, `values-En-rUS`, `deriveFolderCandidateExact` (`:1150-1203`) computes `normalized` from the already lower-cased `en`/`en-GB`, gets `completeSyntax = true`, finds the canonical qualifier differs from the folder name, and returns a `dynamic-exact` candidate (`:1189-1202`) with `qualifier = folderName`, `internalTag = en`, `syntaxValid = true`, `ACCEPTED_ALTERNATE`, Android `runtimeStatus = VERIFIED_LOADS`, `playStatus = UNVERIFIED`.
- Consequences in production paths:
  - `resolveFolder` exposes `resolvedInternalTag = en` / `en-GB` and treats the folder as syntax-valid.
  - `StringsXmlScanner` blocker codes (`scan/StringsXmlScanner.kt:95-99`) exclude `PLAY_UNVERIFIED`, so with no settings row the folder produces rows.
  - `TranslationApplier.ensureLocaleFile` (`apply/TranslationApplier.kt:450-460`) has no blocking code for it and writes translations into `values-EN/strings.xml`.
  - `LocaleMigrationEngine.preview` treats the source as syntax-valid/same-group (`apply/LocaleMigrationEngine.kt:138-192`), so `values-EN -> values-en` is offered as a valid migration instead of a malformed diagnostic-only folder.
- No test covers uppercase-language legacy spellings (`PlatformLocaleRegistryTest`, `StringsXmlScannerLocaleAssignmentTest`, `PlatformLocaleMigrationWorkflowTest`, `LanguageSettingsDialogUiTest` contain none of `values-EN`, `values-EN-rGB`, `values-En-rUS`).

**Why blocking (plan Workstream B, B1; truth table)**
- B1 requires the legacy syntax parser to accept only documented Android legacy forms (`values-xx`, `values-xx-rRR`) and to reject malformed/unsupported spellings rather than normalize them to a different folder. `values-EN` is accepted solely by dropping the folder's raw case; the same class as prior blockers fixed for `values-en-rgb` (fix 10), `b+en+rUS` (fixes 14/31), and `values-en-GB` (fix 21).
- The accepted truth table requires `syntaxValid=false` spellings to be diagnostic-only with existing files untouched; here the folder is exposed as operable and writable.

**Required fix**
- In the non-`b+` branch of `parseFolderQualifierInternal`, validate the raw language subtag before case-folding (`parts[0]` must match `^[a-z]{2,3}$`); do not case-fold `values-EN`/`values-En` into `en`. Return no `ParsedQualifier` (or an explicitly syntax-invalid one) so resolution yields `candidate == null`, `resolvedInternalTag == null`, `syntaxValid == false`, with a blocking issue. Extend the `unresolvedIssue` malformed-syntax classification (`:804-808`) so uppercase-language spellings yield `SYNTAX_INVALID` rather than only `UNKNOWN_TAG`.
- Add regressions (registry + scanner/readiness + applier + migration preview, both kinds/profiles) for `values-EN`, `values-EN-rGB`, `values-En-rUS`: no candidate, no identity, `acceptedRelease == false`, blocking `SYNTAX_INVALID`, no rows, applier refusal with file bytes/hash unchanged, and migration preview not treating the spelling as a valid source.

### Verified sound this pass (independent, read-only)
1. **R1/R2 registry and exact-spelling:** `czr` (`iana.valid=false`), `de-CH-1996` (valid, unrepresentable) and `en-US-u-ca-gregory` (valid base, unsupported) have only `unsupported:*` `UNSUPPORTED` candidates with no colliding platform qualifier; generator/checker invariants and generated Kotlin parity are wired in; `candidateForQualifier`/`resolveFolder` satisfy exact qualifier identity, no canonical substitution, and supported-over-unsupported preference.
2. **R3 fail-closed profiles:** `ProjectLocaleProfiles.kt` resolves scripts and `gradle/libs.versions.toml` separately, requires anchored numeric `minSdk` and anchored Compose version tokens/plugin coordinates, bounds scanning, returns `null` for absent/ambiguous/unsupported metadata; no fallback to default profile in resolution/onboarding/dialog save/classifier (remaining `ANDROID_DEFAULT_PROFILE` uses are the documented display/compat helpers in `LocaleQualifierUtil` and `LanguageSettingsDialog`).
3. **R4 binding/identity:** `bindingMatchesFolderIdentity`, `explicitRebindFolderBindings`, migration group guard, and both `ensureLocaleFile` branches validate row `localeTag`/`internalLocaleTag`, path containment/direct-child layout, classifier kind/root, resolved/binding identity, blocking issues, and sibling duplicate/conflict with rollback on new-file failure; unknown-profile branch preserves existing syntax-valid operability and binding-only identity.
4. **R5 persistence/ambiguity:** strict typed settings/metadata parsers fail closed on malformed/unknown/wrong-typed fields with no mutation; all writers use strict loads; shared `LocalizePipeSettingsStore.hasAmbiguousLegacyScope` covers `res`/`composeResources`/locale-marker siblings and both stores call it.
5. **Issue projection/UI/workflow tests:** `LocaleIssueProjector` requires absolute normalized root + kind + owner identity/malformed guards; issue IDs include root/kind/profile/qualifier/identity/code; duplicate folders/targets emit per-folder issues with `relatedQualifiers`; `LanguageSettingsDialog` Migrate/Rebind/Remove seams send exact absolute-root requests; banner dedups by issue id; `PlatformLocaleMigrationWorkflowTest` covers legacy migration to working state, multi-root/same-basename isolation, kind/profile scoping, unknown profile operability/hash update, conflicts, crash recovery, alias identities, and onboarding de-selection; the VFS reconciliation workaround in `LocalVfsPlatformTestCase` is a test-fixture detail while production uses real files/VFS scanner paths.
6. **Fix 32 onboarding:** `LanguagesPage.writeTargets` (`OnboardingWizard.kt:937-963`) restores explicit-selection retention (`retainAll { tag in session.targets || instructions != null || disabled }`), preserves bindings, and keeps the unknown-profile branch from creating bindings; both resumed-project regressions pass in the recorded suite.

### Non-blocking notes
- `LocaleQualifierUtil.parseQualifierTag` remains case/legacy-lenient for display-only use (`LocaleQualifierUtil.kt:46`); not on resolution/authorization paths.
- `LanguageTagResolver.rawTag` is unused dead code.
- `LocaleIssue.migratable` includes `RUNTIME_UNVERIFIED`, so Compose 1.9 legacy Migrate can be enabled while preview refuses `TARGET_NOT_ACCEPTED`.
- `LanguageSettingsDialog.localeIssueForRow` omits `folderQualifier` in its `matchesRow` call (detail selection order only; conflict/migrate/rebind guards prevent wrong-folder writes).
- Dynamic Android exact-spelling candidates carry `VERIFIED_LOADS` from classifier/AAPT2 evidence with Play `UNVERIFIED` still blocking release/creation.
- `SourceChangeMarkerManager.applyPlan` has a redundant `if (update.clear) ... else ...` ternary and reports `updatedEntries = 0` for Remove markers (observable count unchanged from HEAD).
