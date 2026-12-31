## Verdict: REVISE

Workspace unchanged since the prior pass (latest `src/` edit `2026-12-24 00:37:24`, test XML `00:38:53`, 72 suites, 115 uncommitted entries). All prior-round fixes 1ÔÇô30, R1ÔÇôR5 and Workstreams AÔÇôG are present and verified in source/tests, but one P1 from the malformed-`b+` parsing class remains.

### P1 ÔÇö Raw `rXX` subtags inside `b+` spellings are normalized into a different valid identity (`en-US`, `de-CH`, ÔÇª), marked syntax-valid, and become operable/writable

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:1103-1113` (`parseFolderQualifierInternal`): raw `b+` parts pass only `Regex("[A-Za-z]{2,4}|[0-9]{3}")` (`:1108`), then are joined and passed through `normalizeTag` (`:1109`); raw `r[A-Z]{2}` is never rejected and is not validated positionally against language/script/region.
- `PlatformLocaleModels.kt:1323-1332` (`normalizeTag`): for any index > 0, `rXX` with uppercase letters collapses to region `XX` (`:1329`).
- `PlatformLocaleModels.kt:1142-1195` (`deriveFolderCandidateExact`): `en-rUS` ÔåÆ `normalizeTag` ÔåÆ `en-US`; `parsedInfo.syntaxValid` and `isCompleteValidPlatformTag` both pass, producing a `dynamic-exact` `ACCEPTED_ALTERNATE` candidate with `syntaxValid = true`, `runtime = VERIFIED_LOADS` (Android) / `RUNTIME_UNVERIFIED` (Compose), `play = UNVERIFIED` / `NOT_APPLICABLE` ÔÇö no `SYNTAX_INVALID`/`UNSUPPORTED`.
- `src/main/kotlin/de/aarondietz/localizepipe/scan/StringsXmlScanner.kt:89-93`: `PLAY_UNVERIFIED`/`RUNTIME_UNVERIFIED` are not in `blockerCodes`, so the folder yields a normal operable row (`localeTag=en-US`, file path in `values-b+en+rUS/`).
- `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt:450-466`: existing-file apply blocks only `SYNTAX_INVALID`, `UNKNOWN_TAG`, `UNBOUND_FOLDER`, `CONFLICT`, `BINDING_INVALID`, `STALE_BINDING` ÔÇö none is emitted, so the malformed folder is accepted and written.
- `PlatformLocaleModels.kt:1197-1200` (`classifyArbitraryTag`) and `bindingIdentityMatchesQualifier`/`validateBindingTag`: use the same `normalizeTag`, so `bindingIdentityMatchesQualifier("en-US", "values-b+en+rUS", ÔÇª)` is true; with a matching settings row the folder is instead reported as blocking `UNBOUND_FOLDER` (not `SYNTAX_INVALID`) and `explicitRebindFolderBindings` accepts it.

**Observed resolution (current build)**
- `values-b+en+rUS` (ANDROID_API_21 and COMPOSE_1_10): `syntaxValid=true`, candidate `ACCEPTED_ALTERNATE internal= en-US`, `resolvedInternalTag = en-US`, issues only `PLAY_UNVERIFIED` / `RUNTIME_UNVERIFIED`.
- `values-b+en+Latn+rUS` ÔåÆ `en-Latn-US`; `values-b+de+rCH` ÔåÆ `de-CH`; same pattern.
- Controls: `values-b+en-rUS` and `values-en-GB` correctly yield `syntaxValid=false`, blocking `SYNTAX_INVALID`.

**Why blocking (plan B1/B2, G3; R2)**
- The plan requires raw `b+` subtags to be validated as complete subtags before normalization and malformed `b+` forms rejected rather than normalized to a different folder/identity. `rUS` is not a region subtag; under BCP 47 that 3-letter slot is an extlang (explicitly unsupported by `parseTagParts`), never region `US`.
- Truth table: syntax-invalid folders must report blocking `SYNTAX_INVALID`, produce no operable row, be refused by the applier, and stay untouched. Here they are treated as valid unverified spellings and translations are written into them.
- Existing malformed-`b+` regressions cover `values-b+en-rUS`, `values-b+zh-Hant`, `values-b+en_US`, `values-b+en++US`, etc., but not the `+rXX` form.

**Required fix**
- Validate raw `b+` subtags positionally against the documented `b+` grammar before normalization (language `[a-z]{2,3}`, optional script `[A-Za-z]{4}`, optional region `[A-Za-z]{2}|[0-9]{3}`, in order; reject `r[A-Z]{2}` and misplaced/extra subtags), or stop applying the legacy `rRR` mapping inside `normalizeTag` for `b+`-derived joins (keep it only in the explicit legacy dash-form branch).
- Add regressions for both kinds/profiles on `values-b+en+rUS`, `values-b+de+rCH`, `values-b+en+Latn+rUS`: `syntaxValid=false`, blocking `SYNTAX_INVALID`, no candidate/`acceptedRelease`, excluded from scanner rows, refused by `ensureLocaleFile`/`addLanguage`/`explicitRebindFolderBindings`/migration preview, bytes/hashes unchanged; negative `bindingIdentityMatchesQualifier`/`validateBindingTag` assertions.

### Verified sound in this pass (independent inspection)

1. **R1/R2 registry:** `check_platform_locale_registry.js` result recorded `298 tags, 1142 groups, 1312 candidates, 271 dataset tags reconciled`; `build_platform_locale_registry.js --check` exit 0 (run before this read-only pass; workspace unchanged since). Targeted nested-candidate inspection: 0 qualifier/policy collisions, 0 `CANONICAL`/`ACCEPTED_ALTERNATE` on invalid IANA tags, 0 `UNSUPPORTED` rows with real `values-*` qualifiers; `czr` invalid ÔåÆ `unsupported:czr`; `de-CH-1996` valid but unrepresentable ÔåÆ `unsupported:de-ch-1996`; `en-US-u-ca-gregory` valid ÔåÆ `unsupported:en-us-u-ca-gregory` (no `values-en-rUS` shadow).
2. **R2 truth table:** exact-qualifier lookup prefers supported over unsupported; canonical/accepted evidence keyed by exact folder spelling; Compose 1.10 `values-cnr` accepted alternate vs Compose 1.9 runtime-unverified; Android `values-b+en+GB` unverified/operable; tests present in `PlatformLocaleRegistryTest` / workflow suite.
3. **R3 profile resolution:** `ProjectLocaleProfiles` splits scripts vs `libs.versions.toml`, requires anchored `minSdk`/version tokens, rejects unreferenced catalog entries and string literals; no default fallback in resolution/onboarding/dialog save/classifier; remaining `ANDROID_DEFAULT_PROFILE` uses are explicit minSdk range mapping, display-only override picker (`LanguageSettingsDialog.kt:1278,1326`) and uncalled `LocaleQualifierUtil.localeTagToQualifier`. Unknown-profile branch emits blocking `UNKNOWN_PROFILE` and blocks creation/migration/readiness while keeping syntax-valid folders operable/translatable.
4. **R4:** cross-group bindings refused (`bindingMatchesFolderIdentity`, `explicitRebindFolderBindings`); applier verifies row `localeTag`/`internalLocaleTag`, path containment/direct-child layout/classifier kind+root, resolved/binding identity match, sibling conflicts; migration `preview` enforces same platform group and skips malformed siblings (fix 30 regression present).
5. **R5:** strict settings/metadata document parsers fail closed on malformed/typed/shape-invalid structures with no mutation; shared `hasAmbiguousLegacyScope` covers `res`/`composeResources`/locale-marker sibling dirs and excludes unrelated siblings; regressions present.
6. **Issue assignment/UI:** absolute root + kind/profile/qualifier/identity IDs; per-folder duplicate/duplicate-target issues with `relatedQualifiers`; projector guards malformed/unsupported and foreign-identity issues; dialog Migrate/Rebind/Remove request exact root/kind/profile/source/target/preserved identity; banner dedup by issue id; workflow/dialog/scanner tests present and substantive.
7. **Test VFS workaround:** `LocalVfsPlatformTestCase` reconciles VFS via file-level create/delete/content updates because the test sandbox's bundled Vue initializer throws on directory refresh/delete events; production engine/applier operate on real temp files and real VFS/index scans, so this is a fixture limitation, not a hidden production bug.
8. **Gates:** 72 XML suites, 532 tests, 6 skipped, 0 failures/errors, latest XML `2026-12-23T23:38:52.731Z`; frozen paths `eval/dataset`, `eval/steering`, `src/generated` diff empty; fixes 29/30 and their regressions present.

### Non-blocking notes

- Unknown-profile arbitrary tag folder with two settings keys normalizing to the same tag (e.g. `aa-ET` + `aa-rET` for `values-b+aa+ET`) emits blocking `UNBOUND_FOLDER` with `internalLocaleTag=null`/`targetInternalTag=null` (`PlatformLocaleModels.kt:536-548`); `LocaleIssueProjector.matchesRow` returns false for both rows, so neither dialog row shows it or enables repair (narrow; requires duplicate-normalizing keys).
- `LocaleIssue.migratable` includes `RUNTIME_UNVERIFIED`, so Compose 1.9 `values-cnr` enables Migrate while `LocaleMigrationEngine.preview` refuses `TARGET_NOT_ACCEPTED` on click.
- Known-profile `BINDING_INVALID` whose binding also has a mismatched `platformTag` additionally emits a warning `STALE_BINDING` with null identity/target that matches no row (harmless banner entry).
- `normalizeTag`'s `rRR` rule outside `b+` lets tags like `en-rUS` validate/bind as `en-US` (`validateBindingTag`/`bindingIdentityMatchesQualifier`); fixing the P1 by restricting the legacy `rRR` rule to the explicit legacy folder branch also removes this.
