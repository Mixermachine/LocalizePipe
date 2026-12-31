## Verdict: REVISE

Workspace unchanged since the prior pass (latest `src/` edit `2026-12-24 00:55:24`; test XML `00:56:22`; 72 suites / 534 tests / 0 failures / 0 errors / 6 skipped; frozen paths `eval/dataset`, `eval/steering`, `src/generated` clean; registry regressions for `czr`, `de-CH-1996`, `en-US-u-ca-gregory` present and passing). R1ÔÇôR5 and all 31 prior blocker fixes are present and independently verified. One newly introduced P1 regression remains.

### P1 ÔÇö Onboarding silently ignores explicit language de-selection (regression of a previously fixed defect)

**Evidence**
- `src/main/kotlin/de/aarondietz/localizepipe/ui/onboarding/OnboardingWizard.kt:913-920` (`commit`): `session.targets.clear(); session.targets.addAll(chosen)` ÔÇö un-ticking removes the tag from the session's chosen targets.
- `OnboardingWizard.kt:928-961` (`writeTargets`): the strict `updateRootScope` transform builds `val merged = LinkedHashMap(scope.languages)` (`:939`) and only adds (`merged[tag] = merged[tag] ?: LanguageSettings(translationLocaleTag = tag)`, `:942-944`); rows no longer in `session.targets` are never removed. The in-code comment (`:940-941`) states "add-only ÔÇª no row is silently deleted".
- HEAD (`git show HEAD:ÔÇª/OnboardingWizard.kt:948-952`) explicitly did:
  `merged.keys.retainAll { tag -> tag in session.targets || instructions != null || disabled }`
  with the comment "Removing a tick removes the target: an add-only merge made the page unable to ever drop a language, while still looking like it had."

**Why blocking (plan Workstream C, C2/C3)**
- The plan only requires onboarding under an **unresolved profile** to avoid creating default bindings and to preserve existing rows. Extending add-only semantics to every profile silently reverses a deliberately fixed behaviour: a saved target row that the user explicitly unticks (the typical onboarding-written `LanguageSettings(translationLocaleTag = tag)` row) is written back unchanged, so the checkbox has no effect and there is no error. `component()` pre-populates `session.targets` from `existingTargets()` (`:809`), so this affects any resumed/edited onboarding. No test covers onboarding de-selection and the implementation report does not disclose the change.

**Required fix**
- In the `updateRootScope` transform, restore explicit-selection retention for non-steering rows before adding targets (e.g. retain `scope.languages` entries where `tag in session.targets || instructions != null || disabled`), keeping strict writer failure handling, preserved bindings, and the unknown-profile no-binding branch unchanged.
- Add a resumed-project regression: untick a saved `fr` row ÔåÆ row removed, steering/disabled rows and bindings preserved; plus an unresolved-profile case proving no bindings are created while explicit de-selection still behaves as documented.

### Verified sound this pass (independent inspection)
1. **R1/R2:** targeted registry inspection shows `czr` has only `unsupported:czr` UNSUPPORTED records (no CANONICAL/ACCEPTED_ALTERNATE); `de-CH-1996` is IANA-valid but `unsupported:de-ch-1996` (no collapse to `values-de-rCH`); `en-US-u-ca-gregory` is `unsupported:en-us-u-ca-gregory` (no `values-en-rUS` shadow). `check_platform_locale_registry.js` enforces these invariants and passes (`298 tags, 1142 groups, 1312 candidates, 271 dataset tags reconciled`); `build_platform_locale_registry.js --check` exit 0.
2. **Parsing/truth table:** positional `b+` subtag validation and removal of `rRR` collapse in `normalizeTag`; exact-qualifier lookup prefers supported over unsupported and never substitutes a canonical candidate for another spelling; malformed/unsupported folders excluded from scanner rows, applier, rebind, migration preview and add-language (fix 29ÔÇô31 regressions present and substantive).
3. **R3:** `ProjectLocaleProfiles` separates scripts from `gradle/libs.versions.toml`, requires anchored version/`minSdk` tokens and exact Compose plugin coordinates, returns null fail-closed; remaining `ANDROID_DEFAULT_PROFILE` uses are only the documented display/compat helpers and explicit minSdk range mapping.
4. **R4:** cross-group bindings refused (`bindingMatchesFolderIdentity`, `explicitRebindFolderBindings`, migration group guard); `ensureLocaleFile` validates row `localeTag` vs `internalLocaleTag`, path containment/direct-child layout/classifier kind+root, resolved/binding identity, blocking issue set and sibling duplicate/conflict in both branches (rollback on new-file failure).
5. **R5:** strict settings/metadata parsers fail closed on malformed typed/shape-invalid structures with no mutation; all production writers use `updateRootScope`/`updateForRoot`; shared `hasAmbiguousLegacyScope` covers `res`/`composeResources`/locale-marker sibling dirs and excludes unrelated siblings.
6. **Issue assignment/UI/tests:** absolute root + kind/profile/qualifier/identity IDs, per-folder duplicate/target conflicts with `relatedQualifiers`, no comma-joined qualifier, projector owner/malformed guards, dialog rebind/remove/migrate exact-request seams, banner dedup by issue id; workflow tests are meaningful (bytes/hash assertions present).
7. **VFS workaround (item 7):** `LocalVfsPlatformTestCase` reconciles VFS through file-level create/delete/content updates because the IDE test sandbox's Vue initializer throws on directory refresh/delete events; production migration/applier operate on real files + real VFS/index scans, so this is an acceptable test-fixture detail, not a hidden production defect.

### Non-blocking notes
- Dynamic exact-spelling **Android** candidates (`PlatformLocaleModels.kt:1181-1205`) carry `runtimeStatus = VERIFIED_LOADS` with only AAPT2/classifier evidence; still fail-closed (`play = UNVERIFIED` blocks `acceptedRelease`/creation), but the runtime label is optimistic.
- `TranslationApplier.deleteTranslations` (`:102-155`) lacks the path/identity containment checks `ensureLocaleFile` now performs (narrow stale-target TOCTOU).
- Corrupt settings/metadata produces a blocking persistence issue but scanner rows remain visible (apply refuses at write time).
- `LocaleIssue.migratable` includes `RUNTIME_UNVERIFIED`, so Compose 1.9 `values-cnr` enables Migrate while preview refuses `TARGET_NOT_ACCEPTED`.
- `LanguageSettingsDialog.localeIssueForRow` calls `matchesRow` without `folderQualifier`, so for a row with several same-identity per-folder issues the detail card picks by code/qualifier order rather than the row's exact folder (no wrong-folder write; Migrate disabled for conflicts, rebind/remove identity-scoped).
