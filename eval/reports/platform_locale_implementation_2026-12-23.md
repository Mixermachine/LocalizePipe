# Platform locale research and migration implementation report

Date: 2026-12-23
Plan: `eval/plans/2026-12-23-platform-locale-research-and-migration.md`
Branch: `feature/language-steering-append-overwrite` (workspace changes remain uncommitted)

## Verdict

Implemented the approved research/evidence, platform locale identity, root-scoped persistence, explicit journaled migration, per-root UI, and release-readiness plan.

Sequential read-only implementation reviews (DeepSeek `deepseek-v4.1-flash`, thinking `high`, one reviewer at a time):

1. Review 1b: **REVISE** — `eval/reports/platform_locale_impl_review_1b_2026-12-23.md`.
   - P0: newly created canonical folders were not bound, leaving rows `UNBOUND_FOLDER` with no repair path.
   - P0: migration preview allowed cross-language rename (e.g. `values-he` → `values-fr` with preserved `fr`).
   - Both fixed (automatic deterministic canonical bindings across writers/applier; platform-group identity match in migration preview), with regression tests.
2. Review 2: **SOUND WITH MINOR NOTES** — `eval/reports/platform_locale_impl_review_2_2026-12-23.md`.
   - Minor notes addressed: `ensureLocaleFile` verifies the binding was persisted before writing; settings dialog uses the real project profile; explicit rebind/remove actions/helpers added; migration preview rejects source/preserved binding conflicts and reuses the strict settings snapshot; VERIFY rejects residual blocking issues; tests strengthened.
3. Review 3: **SOUND WITH MINOR NOTES** — `eval/reports/platform_locale_impl_review_3_2026-12-23.md`.
   - All five targeted fix areas verified; no P0/P1 blockers.
   - Non-blocking notes retained below (UI-thread profile/disk reads per selection; conservative duplicate-folder qualifier matching; empty folder/file created before rare binding post-check failure; click-to-write binding confirmation race; safe refusal when group aliases include another row; auto-binding of existing canonical default rows on settings apply).

An initial review attempt produced runaway reasoning with no verdict and was terminated; its raw output is retained as `platform_locale_impl_review_1_2026-12-23.attempt1-aborted.jsonl`. It is not counted as a review.

## Research and evidence deliverables

Under `eval/reference/platform_locales/`:

- `authorities.json` — pinned IANA registry, AOSP `locale_config.xml`, CLDR 49 likelySubtags, AAPT2/Android/Compose/Play authority records and SHA-256 hashes.
- `snapshots/` — pinned local copies (`language-subtag-registry.txt`, `aosp_locale_config.xml`, `cldr49_likelySubtags.json`) and `aapt2_tool_manifest.json`.
- `inventory.json` — scripted inventory of all 271 dataset tags, current catalog/model lists, existing folders/aliases, platform groups, and unverified/research gaps.
- `registry.schema.json` and `registry.json` — 298 tags, 1,150 platform groups, 1,318 candidate rows keyed by exact `(profile, kind, qualifier)` with syntax/runtime/policy/Play/evidence fields.
- `play_evidence.json` — incident/rule ledger, explicitly recording that operator-run Google Play upload probes were not run.
- `aapt2_fixture_evidence.json` — 17 local AAPT2 36.1.0 compile fixture cases, all exit 0; compile-only evidence (not runtime or Play proof).
- `research_report.md` — methodology, classifier rules, status definitions, limitations.

Scripts in `eval/scripts/`:

- `build_platform_locale_registry.js` (generates reference artifacts and chunked Kotlin; `--check` passes).
- `check_platform_locale_registry.js` (invariants, authority pins, required mappings, copy guards, generated Kotlin parity; passes).
- `probe_platform_locale_aapt2.js` (local AAPT2 fixture probe).

## Runtime implementation

- `src/main/kotlin/.../model/PlatformLocaleGenerated.kt`, `PlatformLocaleModels.kt`, `ProjectLocaleProfiles.kt` — frozen profiles, canonical/legacy/alternate/arbitrary-tag classification, deterministic bindings, catalog/search, conflict preflight, `ensureCanonicalBindings`, release acceptance rules.
- `scan/LocaleQualifierUtil.kt`, `model/LanguageTagResolver.kt`, `model/LanguageRecommendationModels.kt` — canonical qualifier generation and stale guidance removal.
- `scan/LocalizePipeSettingsStore.kt`, `scan/SourceChangeMetadataStore.kt`, `apply/SourceChangeMarkerManager.kt` — schema v2 root-scoped settings/hashes/bindings, strict fail-closed parsing, atomic temp writes and per-parent locks, legacy ambiguity rejection, no key/hash rewrites.
- `apply/LocaleMigrationEngine.kt` — explicit preview/conflict/precondition/journaled migration and crash recovery (`WRITE_BINDING` → `RENAME_FOLDER` → `VERIFY` → `DONE`), group identity guard, source/target binding guards, fingerprint verification, no automatic migration/merge/delete.
- `apply/TranslationApplier.kt` — canonical add-language preflight across all targets, binding + initial settings single transaction, post-check before applying to newly created canonical folders, root-scoped hash updates.
- `scan/StringsXmlScanner.kt`, `translation/service/LocalAiTranslationService.kt`, `ui/toolwindow/LocalizePipeToolWindowController.kt`, `ui/dialog/AddLanguageDialog.kt`, `ui/dialog/LanguageSettingsDialog.kt`, `ui/dialog/KeyTranslationsDialog.kt`, `ui/swing/LocalizePipeSwingPanel.kt`, `ui/onboarding/OnboardingWizard.kt`, `settings/LocalizePipeSettingsConfigurable.kt` — resolver integration, per-root row identity/isolation, warnings/readiness banner, migration preview confirmation, explicit rebind/remove actions, per-kind/profile add/search/preflight, shared alias-aware display/search, preserved internal keys/steering.

## Verification

- Visible Gradle test run (phase18): **470 tests, 6 skipped, 0 failures, 0 errors**, 70 XML suites, `BUILD SUCCESSFUL`, latest test timestamp `2026-12-23T16:42:33.094Z`.
  - Log: `eval/reports/platform_locale_tests_2026-12-23.log`.
- `node eval/scripts/check_platform_locale_registry.js`:
  `platform locale registry check OK: 298 tags, 1150 groups, 1318 candidates, 271 dataset tags reconciled`.
- `node eval/scripts/build_platform_locale_registry.js --check`: exit 0.
- New tests: `PlatformLocaleRegistryTest`, `RootScopedPersistenceTest`, `LocaleMigrationEngineTest`, `PlatformLocaleDialogsTest`, `PerRootLanguageSettingsTest`, `TranslationApplierLocaleBindingTest`, `PlatformLocaleBindingHelperTest`; UI forced-scale render assertions updated for ≥125% native metrics; gallery locale warning scenario added.
- `git diff --name-only -- eval/dataset eval/steering src/generated` is empty; frozen dataset/steering/generated content unchanged.

## Explicit evidence limitations

- No Google Play Console upload/probe was run during implementation; `playStatus` values are pinned documented-rule evidence or `UNVERIFIED`/`NOT_APPLICABLE` as recorded, not observed Play acceptance for each candidate. The operator-run Play probe remains the external research step for changing that status.
- No Android emulator or Compose runtime fixtures were executed; Android/Compose runtime statuses rely on pinned authority rules, and Compose 1.9 multi-segment `b+` cases remain `RUNTIME_UNVERIFIED` where recorded.
- Local AAPT2 evidence is compile-only (17 cases) and explicitly does not claim runtime or Play acceptance.
- Workspace is uncommitted; no commit/push was performed in this implementation pass.
