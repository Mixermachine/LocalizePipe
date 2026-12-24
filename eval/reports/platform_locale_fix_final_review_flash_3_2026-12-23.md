## Verdict: REVISE

All previously reported blockers (Kimi 4 + flash_2 2) are substantively fixed, and the claimed gates check out in the unchanged workspace (72 suites, 506 tests, 6 skipped, 0 failures/errors; frozen paths empty). One material P1 class remains, plus a related row-projection gap; both are reproducible from current source and untested.

### P1 ÔÇö IssueÔåÆUI-row projection fails for preserved platform-group alias keys

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:651` (`addCandidateIssues`): `internalLocaleTag`/`targetInternalTag` are set from `candidate.internalTag` (or group default), never from the resolved preserved key.
- `PlatformLocaleModels.kt:526-538` (legacy branch): preserved key resolves to the existing settings alias (`resolved = existingKeys.single()`), which can differ from the candidate tag.
- `PlatformLocaleModels.kt:217-235` (`matchesRow`): matches only literal (lowercased) equality against `issue.internalLocaleTag`/`targetInternalTag`; no platform-group alias equivalence.
- Consumer: `LanguageSettingsDialog.kt:969-982` ÔÇö `selectedLocaleIssue = localeIssueForRow(row)` then `migrateFolderButton.isEnabled = selectedLocaleIssue?.migratable == true`; if no issue matches, the row shows no warning and Migrate/Rebind stay disabled.

**Concrete reproduction (Android, `ANDROID_API_21`, no binding)**
- Folder `values-cnr`, settings `languages = {"cnr-Latn": ...}`.
- `resolveFolder` picks candidate `cnr` (first candidate for `values-cnr`), resolves preserved key `cnr-Latn`, emits `LEGACY_NEEDS_MIGRATION` with `internalLocaleTag="cnr"`, `targetInternalTag="cnr"`, `canonicalQualifier="values-b+sr+Latn+ME"`.
- Dialog row identity is `cnr-Latn`; `matchesRow` compares `"cnr-latn"` vs `"cnr"` ÔåÆ false. `selectedLocaleIssue` is null; the affected row shows nothing and cannot start migration.
- Same failure for `values-b+cnr+Latn` / `values-sr-rME` with keys `cnr-Latn`, `sr-ME`, `sr-Latn-ME`, and `values-he` with key `iw`. Existing tests only use key `cnr` and test alias binding membership (`PlatformLocaleRegistryTest.kt:355`), not issueÔåÆrow projection.

**Why blocking**
- Plan Goal #1 and Workstream F1 require each issue to be assigned to the correct preserved internal identity **and affected UI row** with the migrate action enabled there; Workstream D1 explicitly names `cnr-Latn`, `sr-ME`, `he`/`iw` as preserved keys that must keep working. Today those legacy folders are not repairable from the row UI.

**Required fix**
- Either pass the resolved preserved identity into `addCandidateIssues`/`conflictIssue` so the issue identity equals the row identity (keeping candidate identity only for `canonicalQualifier`/evidence), or make `matchesRow` treat `PlatformLocaleRegistry.groupAliases` of the issue identity (for the issue's `kind`/`profileId`) as matching, while keeping root/kind isolation.
- Add regressions: scanner issue identity + `matchesRow` + a `LanguageSettingsDialog` row enabling Migrate for `values-cnr` with `cnr-Latn`/`sr-ME`, `values-b+cnr+Latn` with `cnr-Latn`, and `values-he` with `iw`; include a migration-to-working-state test using an alias preserved key.

### P1 ÔÇö Duplicate-target `CONFLICT` issues are unattachable to any UI row

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/scan/StringsXmlScanner.kt:141-176` (`byCanonicalTarget` in `scan`) and `:382-407` (`byTarget` in `scanLocaleReadiness`) emit `CONFLICT` with `internalLocaleTag = null`, `platformTag = null`, `targetInternalTag = null`.
- `matchesRow` (`PlatformLocaleModels.kt:217-235`) requires equality with `internalLocaleTag` or `targetInternalTag` (or `rowLocaleTag == internalLocaleTag`). With all identity fields null, every row match is false, so `localeIssueForRow` never selects these issues and the selected row/tooltip/action state never reflects the duplicate-target blocker (only the banner lists it).

**Why blocking**
- Plan F1 ("row detail/selected title shows the exact issue for that row only; migrate button enabled only for migratable issue on that row") and F2 #6 ("duplicate-target folders each get a visible blocking warning on their associated row/folder") require row-level attribution. A duplicate-target group that is not also a duplicate resolved identity (e.g. Compose 1.10 `values-cnr` + `values-b+cnr+Latn` with key `cnr`, or mixed identity/canonical collisions) leaves the conflict off every row.

**Required fix**
- Populate per-folder resolved identity on these issues (resolved internal tag / binding identity / preserved alias), or let the projector match folder-specific issues by the exact `qualifier` in addition to the mandatory absolute root + kind guard.
- Add a UI/scanner regression asserting a duplicate-target `CONFLICT` is the selected issue on its affected row(s) and the row detail shows root/kind/profile/qualifier.
