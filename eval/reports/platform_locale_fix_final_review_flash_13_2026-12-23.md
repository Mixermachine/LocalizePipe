## Verdict: REVISE

Fresh read-only inspection of the current workspace confirms the implementation is unchanged since the previous pass (latest `src/` edit `2026-12-24T00:10:48`, test results newer: 72 suites, 530 tests, 6 skipped, 0 failures/errors; frozen paths clean). All prior twelve blocker sets and R1ÔÇôR5 are substantially present, but two material P1 defects from the shared malformed-sibling omission remain.

### P1-1 ÔÇö `addLanguage` treats a malformed sibling as owning the canonical target and refuses valid creation

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:1134-1137`: `values-en-GB` parses as `UNSUPPORTED`, `syntaxValid=false`, BCP47 `en-GB`.
- `PlatformLocaleModels.kt:1142-1160`: `deriveFolderCandidateExact` returns a `dynamic-invalid` `UNSUPPORTED` candidate with `internalTag="en-GB"`.
- `PlatformLocaleModels.kt:609-622`: `resolveFolder` computes `group` and `canonicalQualifier` **before** the `unsupportedOrMalformed` guard, so malformed `values-en-GB` resolves with `canonicalQualifier=values-en-rGB` (Android) / `values-b+en+GB` (Compose).
- `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt:227-239`: `addLanguage` preflight checks `existingResolution.canonicalQualifier == targetQualifier` on every `values*` child without the malformed/unsupported skip used in `findSiblingLocaleConflict` (`:345`) and the new-file sibling preflight (`:531`).

**Repro**
Android root (`minSdk = 21`) with `values/strings.xml` and malformed `values-en-GB/strings.xml`; `scanLanguageTargets().existingLocaleTags` is empty and the Add Language dialog allows `en-GB`, but `TranslationApplier.addLanguage("en-GB", target)` returns `createdCount=0` with:
`Folder 'values-en-GB' already maps to platform target 'values-en-rGB' for profile ANDROID_API_21; migrate or resolve the existing folder instead of adding a duplicate.`

This contradicts plan B2/F2.4 and the fix-21 invariant that malformed folders stay untouched and must not poison valid sibling creation.

**Required fix**
Skip resolutions where `candidate?.policy == UNSUPPORTED || (!syntaxValid && !approvedLegacyMapping)` before the `canonicalQualifier`/duplicate checks in `addLanguage`; add a regression proving Add Language `en-GB` with a malformed `values-en-GB` sibling creates `values-en-rGB`, leaves malformed bytes untouched, and rescans with only the malformed folder's `SYNTAX_INVALID`.

### P1-2 ÔÇö Migration preview reports `TARGET_CONFLICT` from a malformed sibling and blocks valid migration

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/apply/LocaleMigrationEngine.kt:186-205`: the sibling scan resolves every `values-*` directory and treats `siblingResolution.canonicalQualifier == targetQualifier`, `candidate?.qualifier`, `parsedBcp47Tag`, `resolvedInternalTag`, and candidate tags as conflicts; there is no malformed/unsupported exclusion.
- For malformed `values-en-GB` on Compose, `resolveFolder` yields `resolvedInternalTag=null` but `parsedBcp47Tag="en-GB"` and `canonicalQualifier=values-b+en+GB` (`PlatformLocaleModels.kt:609-622`), so the sibling matches target `values-b+en+GB`.

**Repro**
Compose `COMPOSE_1_10` root with base `values`, legacy `values-en-rGB/strings.xml`, malformed `values-en-GB/strings.xml`, and settings row `en-GB`: `LocaleMigrationEngine.preview(... source "values-en-rGB", target "values-b+en+GB", preserved "en-GB")` returns `Blocked(TARGET_CONFLICT, ["Other folder already targets values-b+en+GB: values-en-GB"])`. The UI row's `LEGACY_NEEDS_MIGRATION` enables Migrate, then the click fails on this false conflict.

**Required fix**
Skip malformed/unsupported sibling resolutions in `LocaleMigrationEngine.preview` using the same predicate before building `siblingIdentities`/`targetsSame`; add regressions that preview is `Valid`, migration completes, malformed folder bytes remain unchanged, and post-migration apply works.
