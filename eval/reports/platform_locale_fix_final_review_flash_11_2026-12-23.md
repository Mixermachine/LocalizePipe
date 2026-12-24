## Verdict: REVISE

### P1-1 ÔÇö Malformed `values-en-GB` issue still projects onto the valid `en-GB` row (plan F2.4)

**Evidence**
- `LanguageSettingsDialog.kt:969-985`: `localeIssueForRow` calls `LocaleIssueProjector.matchesRow(...)` without the row's folder qualifier.
- `PlatformLocaleModels.kt:217-225`: `issueIdentityBelongsToQualifierOwner` resolves malformed `values-en-GB` through `candidateForFolderQualifier`; `deriveFolderCandidateExact` (`:1082-1103`) returns a dynamic-invalid candidate with `internalTag="en-GB"`, so `groupAliases` treats it as belonging to the valid `en-GB` group.
- `PlatformLocaleModels.kt:245-253`: the malformed issue's `internalLocaleTag="en-GB"` matches the valid row's identities. Being blocking, it is selected first.

**Repro:** root with `values-en-GB` (malformed), `values-en-rGB` (valid canonical), and settings row `en-GB`. The valid row displays the malformed folder's `SYNTAX_INVALID` issue and disables Migrate.

**Required fix:** match issues using the row's exact resolved folder qualifier, or prevent malformed/unsupported issue identities from aliasing a different folder's row. Add a real-scanner dialog regression for the `values-en-GB` + `values-en-rGB` pair.

### P1-2 ÔÇö Compose `values-cnr` is still blocked under `UNKNOWN_PROFILE` (plan C2, G2.5/G2.6)

**Evidence**
- `PlatformLocaleModels.kt:1061-1064`: bare three-letter language qualifiers are unconditionally marked `syntaxValid=false`.
- `PlatformLocaleModels.kt:417-421`: unknown-profile resolution requires `parsedInfo.syntaxValid`, so `values-cnr` gets `validScoped=false`, `resolvedInternalTag=null`, `parsedBcp47Tag=null`.
- Registry truth for Compose: `values-cnr` is `ACCEPTED_ALTERNATE` with `syntaxValid=true` in both `COMPOSE_1_9` and `COMPOSE_1_10`, but the unknown-profile branch never consults it.
- `StringsXmlScanner.kt:528-540` then produces no established identity/row, and `TranslationApplier.kt:386` refuses apply with `UNKNOWN_PROFILE`.

**Repro:** no resolvable Gradle metadata; Compose root with existing valid `values-cnr`, base strings, and single settings row `cnr-Latn`/`cnr`. Expected: readable/translatable with an `UNKNOWN_PROFILE` warning. Actual: no scanner row and apply refused.

**Required fix:** make unknown-profile syntax validation kind-aware so qualifiers valid in the supported profiles for that kind preserve their identity through the single-row/binding path, without granting canonical/release status. Add scanner/applier regression.

### P1-3 ÔÇö Existing-file apply does not verify that `localeFilePath` belongs to `row.resourceRootPath`/kind (plan D2, G3)

**Evidence**
- `TranslationApplier.kt:367-381`: `folderName` is taken from `file.parent`, while settings/profile resolution use `row.resourceRootPath`. There is no containment or qualifier check on `row.localeFilePath`.
- `TranslationApplier.kt:56-81`: after writing, hashes are updated under `row.resourceRootPath`, regardless of the file's actual root.

**Repro:** row with `resourceRootPath=rootA`, `localeFilePath=rootB/values-de/strings.xml`, `localeTag/internalLocaleTag=de`. Root A's resolution checks pass, root B's file is written, and root A's source hash is updated.

**Required fix:** reject existing-file rows whose normalized `localeFilePath` is not inside `row.resourceRootPath` for the row's kind/qualifier, with `IDENTITY_MISMATCH`/`CONFLICT` before any write. Add a cross-root stale-row regression asserting both roots' files and hashes stay unchanged.

### P1-4 ÔÇö Marker populate and deletion targets still guess identity from `parsedBcp47Tag` (plan C2/F1/B2, fixes 10/19)

**Evidence**
- `SourceChangeMarkerManager.kt:110-128`: `localeTag = resolution.resolvedInternalTag ?: resolution.parsedBcp47Tag` has no unsupported/syntax/blocking-issue gate. Reachable from `LocalizePipeSettingsConfigurable.kt:399`.
- `StringsXmlScanner.kt:249-268`: `scanDeletionTargets` uses the same fallback; reachable from `LocalizePipeToolWindowController.kt:237`, and `TranslationApplier.deleteTranslations` (`:102-138`) deletes checks and metadata without revalidation.
- This writes/offers identities for malformed `values-en-GB` (as `en-GB`), unsupported `values-de-CH-1996` (as `de-CH-1996`), and unknown-profile `UNBOUND_FOLDER` folders whose resolver deliberately returned `resolvedInternalTag=null` for zero/multiple matching rows.

**Required fix:** apply one shared established-identity gate (equivalent to `StringsXmlScanner.effectiveResolutionIdentity`) in both `buildPopulatePlan` and `scanDeletionTargets`, skipping unsupported, malformed, and blocking/unestablished folders. Add populate/delete regressions for the malformed pair, unsupported construct, and unknown-profile unbound folder.
