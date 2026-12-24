## Verdict: REVISE

Fresh read-only pass over the current workspace (`src/` unchanged since the 21:48ÔÇô21:52 edits; test-results dated 21:54). The build/registry claims check out, R1ÔÇôR5 and prior-round fixes 1ÔÇô16 hold on inspection, but the two unknown-profile defects introduced by fix 17 are still present in current source and are material P1 blockers.

---

### P1-1 ÔÇö Unknown-profile binding validation compares `binding.platformTag` with the raw parsed folder code, falsely blocking product-created canonical bindings for `values-iw` / `values-in` / `values-ji`

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:428-433` ÔÇö unknown-profile branch: `platformAgrees = bindingPlatform.equals(parsedNorm)` where `parsedNorm = normalizeTag(parsedTag)` from `parseFolderQualifier`.
- `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt:398-404` ÔÇö applier repeats the same literal comparison (`binding.platformTag` vs `resolution.parsedBcp47Tag`).
- Registry truth (pinned): Android canonical candidates are `he ÔåÆ values-iw` (`bcp47Tag "he"`), `id ÔåÆ values-in` (`bcp47Tag "id"`), `yi ÔåÆ values-ji` (`bcp47Tag "yi"`). `parseFolderQualifier("iw"/"in"/"ji")` yields the literal deprecated code; `validScoped` is true, so `platformAgrees` is `"he" == "iw"` ÔåÆ false.
- All product binding writers persist `candidate.bcp47Tag`, never the literal folder code: `PlatformLocaleModels.kt:1315-1352` (`ensureCanonicalBindings`), `TranslationApplier.kt:255-263` (`addLanguage`), `LanguageSettingsDialog.kt:248-290,909-923` (`explicitRebindFolderBindings`), `LocaleMigrationEngine.kt:225-229`.
- Known-profile path accepts exactly this binding (`PlatformLocaleModels.kt:598-612`; pinned by `PlatformLocaleRegistryTest.kt:455-465`). Same class also hits `values-b+cnr+Latn` bound with platform tag `sr-Latn-ME` (parsed code `cnr-Latn`).

**Impact under `UNKNOWN_PROFILE`** (absent/unparseable `minSdk`/Compose version, convention-plugin projects): blocking `BINDING_INVALID`, `resolvedInternalTag = null`, folder dropped from scanner rows via `blockerCodes` (`StringsXmlScanner.kt:82-92`), applier refuses writes (`TranslationApplier.kt:386-392`), the message is self-contradictory ("mis-bound identity 'he' / platform tag 'he' ÔÇª does not match folder identity 'he'"), and hash population falls back to the parsed key `iw`/`in`/`ji` (`SourceChangeMarkerManager.kt:111-117`). Violates plan C2 truth table and R4/D2.

**Required fix:** compare `binding.platformTag` against the folder's registry-resolved platform identity for the parsed tag/kind (platform-group `platformTag` or canonical candidate `bcp47Tag` across profiles, plus the literal parsed tag) in both `resolveFolder`'s unknown branch and the applier parity check. Add regressions: unknown profile + `values-iw`/`values-in`/`values-ji` with a binding produced by `ensureCanonicalBindings`/`addLanguage` ÔåÆ only `UNKNOWN_PROFILE`, no `BINDING_INVALID`, row emitted with preserved key `he`/`id`/`yi`, apply succeeds and hash lands on the preserved key; a genuinely cross-platform binding (`platformTag "fr"`) still refuses.

---

### P1-2 ÔÇö Unknown-profile resolution invents `normalizeTag(parsedTag)` as preserved identity when the folder's platform group has zero or multiple matching settings rows

**Evidence**
- `PlatformLocaleModels.kt:707-720` (`resolveUnscopedInternal`): returns `matches.single()` only when exactly one settings key matches; otherwise falls back to `normalizeTag(knownTag)`.
- `PlatformLocaleModels.kt:405-423` ÔÇö unknown-profile branch adopts `baseResolved` directly as `resolvedInternalTag` and emits no `UNBOUND_FOLDER`/`CONFLICT` ambiguity issue for multiple rows.
- `StringsXmlScanner.kt:70-105` emits a translatable row for the invented identity; `TranslationApplier.kt:389-397` accepts it (`resolvedTag == preservedIdentity`) and `SourceChangeMarkerManager.updateHash` writes persistent metadata under the invented key.

**Concrete case:** unknown profile, `values-b+sr+Latn+ME`, `settings.languages = {"cnr", "cnr-Latn"}`, no binding. Known profile ÔåÆ blocking `UNBOUND_FOLDER`, `resolvedInternalTag = null` (asserted by `PlatformLocaleRegistryTest.resolverRequiresBindingForCanonicalWhenRowsExistAndPreservesKey`). Unknown profile ÔåÆ resolves `"sr-Latn-ME"`, emits a row, and applying writes a new hash key `"sr-Latn-ME"` matching neither settings row, bypassing the `cnr`/`cnr-Latn` steering. With zero rows, identity also diverges from the known-profile group default (`cnr-Latn`). Same invariant class as prior-round P1-2 (guessed identity ÔåÆ guessed hash key).

**Required fix:** when zero or multiple settings rows match the folder's platform group and no unique binding establishes identity, return `resolvedInternalTag = null` plus the blocking ambiguity issue (mirroring the known-profile canonical `UNBOUND_FOLDER` rule); only use the parsed tag when it is the sole established identity. Add a regression for the two-alias-row no-binding case under unknown profile: blocking issue, no row/apply, zero file/hash mutation.

---

### Verified as sound this pass (non-blocking)

- **R1/A:** `czr` (`iana.valid=false`, `unsupported:czr`, no canonical/accepted), `de-CH-1996` (valid IANA, `platformRepresentable=false`, no base collapse), `en-US-u-ca-gregory` (valid base, unsupported, no `values-en-rUS` collision); checker enforces complete-identity and no-collision invariants (`check_platform_locale_registry.js:59-149`).
- **R2/B:** exact-qualifier lookup prefers supported over unsupported; `values-en-GB`/`values-en-rgb` ÔåÆ `SYNTAX_INVALID`; Android `values-b+en+GB` dynamic-exact `ACCEPTED_ALTERNATE` `PLAY_UNVERIFIED` but operable; Compose 1.10 canonical accepted; Compose dynamic candidates `RUNTIME_UNVERIFIED`; malformed `b+`/separator forms rejected in parser.
- **R3/C:** `ProjectLocaleProfiles` fail-closed with bounded parse and anchored version tokens; no `defaultProfile()` fallback in resolution paths; remaining `ANDROID_DEFAULT_PROFILE` uses are display/catalog only (`LocaleQualifierUtil.kt:64-77` has no production caller; `LanguageSettingsDialog.kt:1278,1326` are catalog display/search helpers); `buildSaveDataPerRoot` fails closed on unknown profile.
- **R4/D:** cross-group bindings rejected; applier validates row identity/binding/sibling conflicts; migration `preview` enforces same platform group, duplicate target and binding conflicts; arbitrary `values-b+aa+ET` rebind/apply path works; new-file branch preflights conflicts, verifies binding inside the settings transaction and rolls back on failure.
- **R5/E:** strict settings/source-hash parsers reject malformed types/blank keys/unknown fields with typed failures and no mutation; shared `hasAmbiguousLegacyScope` covers `res`/`composeResources`/marker siblings only.
- **F/G:** issue IDs include absolute root/kind/profile/qualifier/identity; per-folder conflict issues with `relatedQualifiers`; projector matches root/kind/owner-scope; migration workflow tests exercise legacyÔåÆcleanÔåÆapply, multi-root same-basename, kind/profile isolation, crash recovery, unknown-profile operability, duplicate/stale-row refusalÔåÆrepair. Test-only VFS reconciliation workaround is a fixture detail in `LocalVfsPlatformTestCase`/workflow tests, not masking a production path (production migration/applier operate on real temp files).
- **Gates:** `build/test-results/test` totals = 72 suites, 519 tests, 0 failures, 0 errors, 6 skipped (newest 21:54); earlier in-session registry check printed `298 tags, 1142 groups, 1312 candidates, 271 dataset tags reconciled`; `git diff --name-only -- eval/dataset eval/steering src/generated` empty.

### Non-blocking notes
1. `scan/LocaleQualifierUtil.kt:65-95` ÔÇö unreferenced-from-production helper still fabricates qualifiers for unsupported/malformed tags (`czr` ÔåÆ `b+czr`); prefer `""` or removal.
2. `model/ProjectLocaleProfiles.kt:137-148` ÔÇö `parseCatalogVersions` overwrites duplicate `[versions]` aliases across files instead of treating conflicting values as ambiguous ÔåÆ null.
3. Implementation report lacks the plan-mandated grep command/result for `rootRelativePath`-only matchers (my grep shows only display/scope-key uses remain in `src/main/kotlin`).
4. `unsupported:<tag>` qualifiers are non-`values-` strings; consumers must not assume `candidate.qualifier` is always a folder path.

No files were modified and no mutating commands were run.
