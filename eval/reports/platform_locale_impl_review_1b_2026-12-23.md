- **Verdict: REVISE**

- **Material blockers**

  1. **New canonical folders are never bound, so persisted language settings make them permanently `UNBOUND_FOLDER` / blocked, with no migration repair path.**
     - Evidence:
       - `PlatformLocaleModels.kt:404-421`: a canonical/alternate folder with no matching `FolderBinding` and an existing group settings row (e.g. `languages["fr"]`) returns blocking `UNBOUND_FOLDER` and `resolvedInternalTag = null`.
       - `TranslationApplier.kt:233,261-263,278-290`: `addLanguage` creates `values-<qualifier>` and calls `applyInitialSettings`, which only merges `languages` and preserves `scope.folderBindings`; it never writes a `FolderBinding` for the new folder.
       - `AddLanguageDialog.kt:259-263`: selecting Apply recommendation passes non-null `initialSettings`, so a newly added language immediately gets a persisted settings row with no binding.
       - `LocalizePipeToolWindowController.kt:1033-1040`: `writeAllLanguageSettings` also only preserves bindings and never creates one for canonical folders carrying language rows.
       - `TranslationApplier.kt` (`ensureLocaleFile`, blocking set includes `UNBOUND_FOLDER`) refuses translation on that folder; `LocaleMigrationEngine.kt:127-129` rejects migration with `NO_MIGRATION_NEEDED` for the canonical accepted folder, so the user cannot repair it through the UI.
     - Required fix: whenever a canonical folder is created by `addLanguage` (and whenever settings are saved for an existing canonical folder that has a persisted language row), write the deterministic root-scoped `FolderBinding` (`PlatformLocaleRegistry.bindingId(scopeKey, platformTag, qualifier)`) in the same `updateRootScope` transaction; ensure `ensureLocaleFile` path also reuses the bound resolution rather than creating an unbound canonical folder. Add a regression test: add language with `initialSettings` ÔåÆ rescan ÔåÆ no `UNBOUND_FOLDER`, translation applies.

  2. **Migration does not verify that the preserved identity belongs to the source folderÔÇÖs platform group, allowing cross-language folder rename.**
     - Evidence:
       - `LocaleMigrationEngine.kt:124-139`: `preview` reads `sourceCandidate` only to reject canonical/unsupported sources; `preserved`/`group` are resolved independently from `request.preservedLocaleTag`, and `targetCandidate` is only checked to equal `targetQualifier`. `sourceCandidate`ÔÇÖs group/aliases are never compared with `preserved` or `groupAliases`.
       - Example: source `values-he` (`LEGACY_NEEDS_MIGRATION`), target `values-fr`, `preservedLocaleTag = "fr"` is accepted whenever `settings.languages` has no `fr` key, renaming Hebrew strings into a French folder bound to `fr`.
     - Required fix: in `preview` (before journal creation), require that `preserved` belongs to the source folderÔÇÖs resolved platform group (source candidateÔÇÖs internal tag / group aliases / accepted alias mapping for the profile) and that target candidate is in that same group; otherwise return a blocking `IDENTITY_MISMATCH`. Add a negative test with mismatched source/target identities.

- **Non-blocking notes**

  - `StringsXmlScanner.kt` (`scanDeletionTargets`, `scanLanguageTargets`) and `SourceChangeMarkerManager.kt` (`buildPopulatePlan`) use `readScopeLenient`, silently treating corrupt/unsupported settings as empty bindings/settings, unlike `scan`/`scanLocaleReadiness` which surface a blocking persistence issue. Consider `loadForRoot` + skip/refuse on `Failure` for deletion and language-target scans.
  - `LocalizePipeSettingsStore.parseLanguagesStrict` silently accepts `"translationLocaleTag": ""` (treats as null) and ignores unknown fields rather than failing closed; strict schema could tighten both if the plan requires no unknown fields.
  - `PlatformLocaleModels.addRefusal` contains a second unreachable `LEGACY_NEEDS_MIGRATION` check after the earlier combined check returns; harmless dead branch.
  - I did not run Gradle/tests (read-only review), so the reported 463/6/0 run was not independently verified.