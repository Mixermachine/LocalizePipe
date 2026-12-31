## Fourth final read-only verification review

**Verdict: REVISE** ÔÇö one material P1 blocker remains. All four prior-final-review blockers (Kimi 4, flash_2 2, flash_3 2) are substantively fixed in current source/tests, and the fix plan AÔÇôG is implemented, but the row-projection fix for `BINDING_INVALID` is still cross-language unsafe.

### P1 ÔÇö Cross-group `BINDING_INVALID` issue still projects onto the foreign language's UI row and enables removal of its valid binding

**Evidence (current source, unchanged):**
- `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:461-474`: for `values-fr` bound to `de`, the `BINDING_INVALID` issue sets
  - `internalLocaleTag = binding.localeTag` (`"de"`),
  - `targetInternalTag = canonicalDefaultFor(candidate, group)` (`"fr"`).
- `PlatformLocaleModels.kt:217-240` (`LocaleIssueProjector.matchesRow`): returns true if **either** issue identity equals the row identity; `folderQualifier` is optional and not supplied by the only production caller.
- `src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/LanguageSettingsDialog.kt:979`: calls `matchesRow(issue, row.rootResourceRootPath, row.originKind, row.internalLocaleTag, row.localeTag)` with no qualifier/owner scoping. A `de` row in the same root/kind matches the `values-fr` issue through `internalLocaleTag = "de"`.
- `LanguageSettingsDialog.kt:992-1010`: `de` row selects this blocking issue, shows title/tooltip pointing at `values-fr`, and enables `RebindÔÇª`/`Remove bindingÔÇª` (`BINDING_INVALID` is in `bindingRepairable`; remove check matches `localeTag == "de"` or `qualifier == "values-fr"`).
- `LanguageSettingsDialog.kt:287-294` / `:958` (`explicitRemoveFolderBindings`): confirming removal from the `de` row deletes bindings matching `localeTag == "de"` (including a valid `values-de -> de` binding) as well as the broken `values-fr -> de` binding.

**Why blocking:** Violates fix plan F1 ("row detail/selected title shows the exact issue for that row only"; projector matches only same root + kind + row identity/qualifier) and F2 #5 (`values-de`/other roots unaffected). It is the same issueÔåÆrow projection defect class as the flash_3 blockers, and current tests miss it: `StringsXmlScannerLocaleAssignmentTest.kt:198` asserts issue fields only; `LanguageSettingsDialogUiTest.kt:456-566` uses synthetic issues and never projects an actual cross-group `BINDING_INVALID` onto a second row.

**Required fix:**
- Do not put the foreign `binding.localeTag` in the row-matching field. Keep `internalLocaleTag` as the folder's own identity (`fr`) and carry the mis-bound identity in a separate display field or message; do not give `BINDING_INVALID` an alias-matchable foreign `targetInternalTag`.
- Scope the dialog projector to the folder/owner identity (pass qualifier/owner scope into `matchesRow`), so an issue for `values-fr` cannot match row `de`.
- Add regressions: `values-fr -> de` must not match row `de`; dialog test asserting row `de` has no warning and `Rebind`/`Remove` disabled while row `fr` shows the issue and can repair it; removal from row `fr` preserves a valid `values-de -> de` binding.

### Verified sound in this pass

- **R1:** Targeted registry read: `czr` `iana.valid=false` ÔåÆ `UNSUPPORTED`/`unsupported:czr` on all kind/profile; `de-CH-1996` `iana.valid=true`, `platformRepresentable=false`, `UNSUPPORTED`/`unsupported:de-ch-1996` (no base collapse); `en-US-u-ca-gregory` valid, unrepresentable, `UNSUPPORTED`/`unsupported:en-us-u-ca-gregory`; 1312 candidates, **0** unsupported/supported qualifier collisions, **0** canonical/accepted rows with invalid syntax or `iana.valid=false`, every tag has `iana` metadata.
- **R2/R4:** Exact-qualifier resolution, cross-group binding refusal, applier row-identity check, malformed/unsupported/syntax-invalid refusal while existing unverified dynamic folders stay operable, and migration group guard are present (`PlatformLocaleModels.kt`, `TranslationApplier.kt:359-480`, `LocaleMigrationEngine.kt:160-205`).
- **R3:** No default-profile fallback in resolution/creation/migration/apply/onboarding: only remaining `ANDROID_DEFAULT_PROFILE` uses are the documented display/path helper (`LocaleQualifierUtil.kt:70-80`), override picker (`LanguageSettingsDialog.kt:1278,1326`), minSdk threshold mapping, and constants. `ProjectLocaleProfiles.kt` is fail-closed; onboarding keeps bindings untouched when profile is null (`OnboardingWizard.kt:942-956`).
- **R5:** Strict legacy settings/hash parsing with no-mutation behavior and shared `hasAmbiguousLegacyScope` (res/composeResources/marker siblings) verified in earlier passes and tests (`RootScopedPersistenceTest.kt`, `PlatformLocaleMigrationWorkflowTest.kt:695-725`).
- **F/G:** Distinct absolute-root issue IDs, per-folder conflict issues without comma-joined qualifiers, banner dedup by issue ID, dialog migrate seam request fields, and migration-to-working-state/crash-recovery/unknown-profile isolation tests are present and substantive.
- **Evidence:** test XML results = 72 suites, **511 tests, 6 skipped, 0 failures, 0 errors**, no source newer than results; frozen paths (`eval/dataset`, `eval/steering`, `src/generated`) diff empty; registry counts 298 tags / 1142 groups / 1312 candidates consistent with registry.json read.

### Non-blocking notes

- `PlatformLocaleMigrationWorkflowTest.refreshRoot` (`:82-121`) is a test-only VFS file-level reconciliation workaround for the sandbox Vue service failure on directory events; migration/applier still operate on real files/VFS/index and the workaround does not mask a production write bug (documented in the report). Acceptable as a fixture detail.
- `LocaleQualifierUtil.parseQualifierTag` retains a lenient parser, but its `normalizedLocaleTag` output is unused by resolution (display/classifier metadata only).
- `TranslationApplier.addLanguage` (`TranslationApplier.kt:233`) passes `relativeRoot` instead of the absolute root into the conflict-diagnostic `resolveFolder` call (only discarded issue IDs affected).
- Leftover untracked incomplete artifact `eval/reports/platform_locale_fix_final_review_flash_4_2026-12-23.jsonl` (no `.md`, proxy 503 error at head) should be removed or superseded.

No files were modified by this review.
