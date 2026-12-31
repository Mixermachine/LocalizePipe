**Verdict: REVISE**

The four prior-listed blocker groups remain fixed in current source. Three material P1 gaps remain.

### P1 ÔÇö Folder syntax parser still normalizes malformed `b+`/legacy spellings instead of rejecting them
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:853-878`.
- `b+` parts are joined with `-` and passed through `normalizeTag`; raw part syntax is never validated. `values-b+en-rUS`, `values-b+zh-Hant`, and `values-b+en_US` normalize to valid identities (`en-US`, `zh-Hant`) and resolve `syntaxValid=true`/`ACCEPTED_ALTERNATE`.
- Legacy `r[A-Za-z]{2}` accepts lowercase regions (`values-en-rgb` ÔåÆ `en-GB`) despite the documented `rRR` form.
- Existing-file apply does not block `PLAY_UNVERIFIED` (`TranslationApplier.kt:394-404`), so translations can be written into these malformed folders.

**Required fix:** Validate each raw `+`-separated subtag before normalization (reject `-`/`_` inside parts), require documented legacy `r[A-Z]{2}`, and add regressions asserting `syntaxValid=false`, `SYNTAX_INVALID`, and applier refusal with bytes/hash unchanged. (Plan R2/B1.)

### P1 ÔÇö Profile resolution still guesses a supported profile from unparseable metadata
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/model/ProjectLocaleProfiles.kt:34,51-54`.
- `minSdk` regex captures a leading integer without a trailing token boundary: `minSdk = 21.5`, `21foo`, `21-22`, `30 + 10` resolve as `ANDROID_API_21`.
- Direct Compose version patterns capture only major/minor and bypass the anchored `parseMajorMinor` helper: `org.jetbrains.compose version "1.10-beta"` resolves as `COMPOSE_1_10`.
- R3/C1 requires unparseable/ambiguous metadata to return `null`/`UNKNOWN_PROFILE`, never a guessed supported profile.

**Required fix:** Require complete literal tokens for `minSdk` and full anchored major.minor(.patch) version strings for direct Compose declarations; add malformed-metadata regressions asserting `null`. (Plan R3/C1.)

### P1 ÔÇö New-file apply branch writes folder/file before binding checks and neither branch verifies `row.internalLocaleTag`
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt:423-481`.
- The new-file path creates the directory, `strings.xml`, and empty XML at `:458-460` before `ensureCanonicalBindings` and `confirmedBinding` validation at `:461-480`. Existing conflicting bindings are preserved by `ensureCanonicalBindings` (`PlatformLocaleModels.kt:1260-1261`), so a refused row can leave a newly created folder/file behind.
- Identity checks compare only `row.localeTag` (`TranslationApplier.kt:383,386,413,417,429,466,476`), never `row.internalLocaleTag`, so a row whose preserved internal identity differs is not refused with `IDENTITY_MISMATCH`.

**Required fix:** Preflight binding conflicts and both identity fields before any filesystem write; roll back or order binding persistence atomically on failure; add regressions for null-`localeFilePath` conflicting bindings and divergent `localeTag`/`internalLocaleTag`. (Plan D2.)
