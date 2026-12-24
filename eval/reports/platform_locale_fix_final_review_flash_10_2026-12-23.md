## Verdict: REVISE

Fresh read-only inspection confirms the workspace is unchanged since the prior pass. Three material P1 blockers remain.

### P1-1 ÔÇö Profile resolution still guesses from version-catalog text (plan C1)

**Evidence**
- `ProjectLocaleProfiles.kt:154-177`: `collectGradleText` concatenates build scripts and `gradle/libs.versions.toml` into one string.
- `ProjectLocaleProfiles.kt:48-61`: `resolveCompose` direct `org.jetbrains.compose ÔÇª version <literal>` regexes run over that combined text, so an **unreferenced** catalog entry `compose = { id = "org.jetbrains.compose", version = "1.10.0" }` matches and returns `COMPOSE_1_10`, bypassing the requirement that `[plugins]` entries count only when referenced by a build script.
- `ProjectLocaleProfiles.kt:32-45`: `resolveAndroid` also runs over TOML; an unreferenced `[versions] minSdk = "24"` resolves `ANDROID_API_21` in projects with no build-script `minSdk` declaration (should be `UNKNOWN_PROFILE`). String literals containing `minSdk = 21` also match.

**Required fix**: separate Gradle script text from catalog text; run direct declaration patterns only on scripts; resolve catalog values only through explicit build-script references and fail closed on unreferenced/conflicting entries. Add regressions for both unattached catalog cases.

### P1-2 ÔÇö Malformed spellings resolve an identity, emit a migratable legacy issue, and poison valid siblings (plan B1/B2/F1/F2/D2)

**Evidence**
- `PlatformLocaleModels.kt:1079-1101`: `values-en-GB` yields a dynamic-invalid `UNSUPPORTED` candidate (`syntaxValid=false`) whose `internalTag` is still `en-GB`.
- `PlatformLocaleModels.kt:648-664`: the fallback branch still sets `resolvedInternalTag = group.defaultInternalTag` (`en-GB`) for that unsupported candidate.
- `PlatformLocaleModels.kt:789-870`: `addCandidateIssues` emits `SYNTAX_INVALID` **and** a blocking `LEGACY_NEEDS_MIGRATION` issue carrying `canonicalQualifier=values-en-rGB` and `targetInternalTag=en-GB`; `LocaleIssue.migratable` (`:119-131`) then returns `true`, enabling Migrate in `LanguageSettingsDialog` even though `LocaleMigrationEngine.preview` always blocks it (`UNSUPPORTED_SOURCE`).
- `StringsXmlScanner.kt:100-171`: duplicate-identity grouping uses `resolvedInternalTag` over `allResolvedLocaleFiles`; `conflictFolderNames` therefore excludes the valid folder too.
- `TranslationApplier.kt:331`/`:441`: `findSiblingLocaleConflict` treats the malformed sibling's resolved identity as a real conflict.
- `TranslationApplier.kt:496-512`: new-file preflight treats `values-en-GB` as mapping to canonical `values-en-rGB` and refuses creating the legitimate canonical folder.
- `StringsXmlScanner.kt:307-309`: malformed `parsedBcp47Tag` enters `existingLocaleTags`, so Add Language for the valid locale is refused with a migration suggestion that the engine cannot perform.

**Required fix**: for `UNSUPPORTED`/syntax-invalid candidates, do not expose `resolvedInternalTag` to conflict/duplicate/operability/applier-existence logic; drop the blocking `LEGACY_NEEDS_MIGRATION` issue (or remove its canonical target / `migratable` flag); exclude malformed candidates from duplicate aggregation, sibling conflict checks, new-file duplicate preflight, and `existingLocaleTags`. Add regression pairs (`values-en-GB` next to `values-en-rGB`, and next to `values-b+en+GB`) asserting one `SYNTAX_INVALID` for the malformed folder, no `CONFLICT` on the valid folder, Migrate disabled, and valid folder remains operable.

### P1-3 ÔÇö Unknown-profile applier skips sibling duplicate/conflict revalidation (plan C2/D2/G2.6ÔÇôG3)

**Evidence**
- `TranslationApplier.kt:381-410`: the `profileId == null` branch validates resolution-level issues, resolved identity, and binding platform agreement, then returns the file at `:410`.
- `TranslationApplier.kt:441`: `findSiblingLocaleConflict(...)` is only invoked in the known-profile branch.

**Repro**: unknown profile + settings row `en-GB` + sibling folders `values-en-rGB` and `values-b+en+GB` both resolve `en-GB`; scanner emits duplicate-folder `CONFLICT` and no rows, but a stale row for either folder with `internalLocaleTag = localeTag = en-GB` passes `ensureLocaleFile`, writes the XML, and updates the `en-GB` hash.

**Required fix**: run the sibling identity/target conflict preflight in the unknown-profile branch before any write (excluding malformed/unsupported siblings once P1-2 is fixed), and add a stale-row regression asserting refusal with file bytes and hash unchanged.

---

### Verified sound / context
- R1 registry artifacts and checker invariants, R2 exact-qualifier resolution, R3 removal of default-profile fallbacks in resolution paths, R4 cross-group binding rejection, R5 strict legacy persistence and shared ambiguity helper, and fix-round regressions for `czr`, `de-CH-1996`, `en-US-u-ca-gregory`, aliases, unknown-profile bindings, duplicate-target projection, and migration workflows were re-checked against current source and hold.
- Prior evidence still applies: 72 suites / 521 tests / 6 skipped / 0 failures/errors; registry check 298 tags / 1142 groups / 1312 candidates / 271 dataset tags; frozen paths `eval/dataset`, `eval/steering`, `src/generated` clean.
- No files were modified.
