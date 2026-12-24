## Verdict: REVISE

Fresh read-only pass over the unchanged workspace (no `src/` edits after 00:00; 72 XML suites, **528 tests, 0 failures, 0 errors, 6 skipped**; frozen `eval/dataset`, `eval/steering`, `src/generated` clean; targeted `registry.json` confirms `czr` / `de-CH-1996` emit synthetic `unsupported:*` qualifiers, not `values-*`). The prior eleven blocker sets and R1ÔÇôR5 are substantially implemented, but two material defects remain.

### P1-1 ÔÇö `KeyTranslationsDialog` bypasses the shared established-identity gate and exposes malformed/unsupported/unbound folders as locale variants (plan F1, prior P1-4)

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/KeyTranslationsDialog.kt:176`:
  `val localeTag = resolution.resolvedInternalTag ?: resolution.parsedBcp47Tag ?: continue`
- The dialog calls `resolveFolder(...)` (`:175`) but never calls `PlatformLocaleRegistry.establishedInternalIdentity(...)` and does not skip identity-blocking issues.
- Resolver returns `resolvedInternalTag = null` with a non-null `parsedBcp47Tag` for malformed `values-en-GB` (`"en-GB"`), unsupported `values-de-rCH-1996` (`"de-CH-1996"`), and unknown-profile `UNBOUND_FOLDER` folders (e.g. `values-b+sr+Latn+ME` ÔåÆ `"sr-Latn-ME"`).

**Repro:** Android root with base `values`, a valid `values-de` row for a key (so a grouped row exists), plus malformed `values-en-GB/strings.xml`. Double-clicking the grouped row opens `KeyTranslationsDialog`, whose `resolveAllVariantsForKey` adds an `en-GB` variant row pointing at `.../values-en-GB/strings.xml`; the table renders it and `Navigate to File` opens the malformed file. Same for `values-de-rCH-1996` and unknown-profile unbound folders.

**Required fix:** derive the variant tag via `PlatformLocaleRegistry.establishedInternalIdentity(resolution) ?: continue` (and skip folders with identity-blocking resolution issues/duplicate-conflict status). Add a real-scanner dialog regression with valid `values-de` + malformed `values-en-GB` + unsupported `values-de-rCH-1996` + unknown-profile unbound `values-b+sr+Latn+ME`, asserting none appear as variant rows/navigation targets.

### P1-2 ÔÇö `establishedInternalIdentity` returns resolved identity before blocking-issue check, so duplicate-conflict folders enter deletion targets and marker populate (plan D2/F/G2.7, prior P1-4)

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:411`: `if (resolution.resolvedInternalTag != null) return resolution.resolvedInternalTag` executes before the blocking-issue guard at `:412-419`.
- `PlatformLocaleModels.kt:717-725`: when another folder's binding targets the same `resolved` identity, a blocking `CONFLICT` issue is appended while `resolvedInternalTag` remains non-null.
- `src/main/kotlin/de/aarondietz/localizepipe/scan/StringsXmlScanner.kt:249-253` (`scanDeletionTargets`) and `src/main/kotlin/de/aarondietz/localizepipe/apply/SourceChangeMarkerManager.kt:113` (`buildPopulatePlan`) consume only `establishedInternalIdentity` with no identity-blocking filter.
- Delete action is enabled from non-empty `deleteTargets` (`LocalizePipeSwingPanel.kt:829`); `DeleteTranslationDialog` displays only `(N locales)`, not qualifiers/paths.

**Repro:** Android root with `values-cnr` (legacy) and `values-b+sr+Latn+ME`, settings row `cnr`, binding `values-b+sr+Latn+ME ÔåÆ cnr`. `values-cnr` resolves `cnr` and gets blocking `CONFLICT` from `otherAliases`; `establishedInternalIdentity` returns `"cnr"`. `scanDeletionTargets` emits both conflicted folders as `localeEntries` for each key, so deleting a key removes it from both folders at once and drops the `cnr` hash while scanner/applier treat both as blocked; `populateMarkers` also writes hashes for the blocked folder.

**Required fix:** keep duplicate aggregation in the scanner able to see these folders so duplicate-conflict reporting does not regress, but gate deletion targets and marker populate on identity-blocking resolution issues (`UNBOUND_FOLDER`, `CONFLICT`, `BINDING_INVALID`, `SYNTAX_INVALID`, `UNKNOWN_TAG`, `STALE_BINDING`) and scanner-level duplicate-conflict folders. Add a regression asserting the duplicate fixture produces no deletion-target/populate entries until explicit resolution, then produces them after.

### Verified sound

- **R1:** checker enforces complete `iana.valid` on canonical/accepted rows, unsupported non-collision, and regressions for `czr`, `de-CH-1996`, `en-US-u-ca-gregory`; targeted registry entries use `unsupported:*` qualifiers.
- **R2/R3/R4:** exact-qualifier candidates only, kind/profile-scoped truth table, fail-closed profile parsing with only documented non-resolution default-profile helpers (`LocaleQualifierUtil` display/path, `LanguageSettingsDialog` catalog/search, constants), cross-group binding rejection and applier identity/path/sibling checks remain in source and match passing tests.
- **R5:** strict legacy settings/hash parsers return typed `INVALID_STRUCTURE` without mutation; shared `hasAmbiguousLegacyScope` covers `res`/`composeResources`/marker siblings; persistence tests assert typed failures.
- **Tests/UI/workflow:** 26 workflow tests cover legacy migrationÔåÆclean scanÔåÆapply, multi-root same-basename, kind/profile isolation, accepted alternates, conflictÔåÆrepair, crash recovery, unknown-profile operability, and stale-row repair; dialog click seams assert exact absolute-root/request fields. The VFS reconciliation workaround in `LocalVfsPlatformTestCase` is a test-fixture detail, not masking an applier/scanner production path.

### Non-blocking notes
- `TranslationApplier.deleteTranslations` (`apply/TranslationApplier.kt:102-140`) does not revalidate `localeEntry.localeFilePath` containment against `target.resourceRootPath`/kind or re-resolve identity before deleting, unlike `ensureLocaleFile`.
- Compose 1.9 `values-cnr` (`RUNTIME_UNVERIFIED`) reports `migratable = true`, enabling Migrate while preview blocks `TARGET_NOT_ACCEPTED`; safe refusal but inconsistent affordance.

No files were modified; no Gradle/node/model/generator commands were run in this pass.
