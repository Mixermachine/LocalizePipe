# Commit Translation Pre-Flight — Implementation Report

Date: 2026-12-25
Branch: `feature/commit-translation-preflight`
Base: `4d2e4feb` (`feature/source-order-translations`)
Plan: `eval/plans/2026-12-25-commit-translation-preflight.md`

Plan reviews:
- `eval/reports/commit_preflight_plan_review_flash_1_2026-12-25.md` — REVISE (3 P1 + P2s; all folded)
- `eval/reports/commit_preflight_plan_review_flash_2_2026-12-25.md` — SOUND WITH MINOR NOTES
  (minor notes folded into implementation/verification)

## Implemented Behavior

- **Advanced setting:** `TranslationSettingsService.commitPreflightEnabled` default off, with
  `commitPreflightEnabled()` / `setCommitPreflightEnabledFromUi(Boolean)`; Advanced >
  Translation files gains `Enable commit translation pre-flight`
  (`commitPreflightCheckBox`). Source-order controls remain in their own row; pre-flight is a
  separate row below.
- **Native commit integration:** `TranslationPreflightCheckinHandlerFactory` registered under
  `<checkinHandlerFactory>` in `plugin.xml`, with `<depends>com.intellij.modules.vcs</depends>`.
  Handler extends `CheckinHandler` and implements `DumbAware` using the review-sanctioned
  minimum path for 2025.3+ compatibility; it does not implement the 2026.1-only `CommitCheck`.
- **Per-commit checkbox:** when the Advanced setting is on, Commit dialog shows
  `Run LocalizePipe translation pre-flight` (`commitPreflightRunCheckBox`), initially
  unchecked. When the setting is off, no panel is returned and `beforeCheckin()` returns
  COMMIT immediately with no scan, message, or indexing prompt.
- **Per-commit reset:** `beforeCheckin()` snapshots and immediately clears the checkbox in
  every path (setting off, unchecked, dumb mode, cancellation, exception, Cancel, Commit
  Anyway). Panel `saveState()` is a no-op and `restoreState()` forces unchecked, so reused
  non-modal workflows start unchecked for the next commit.
- **Dumb/indexing handling:** handler is `DumbAware`; when explicitly ticked during dumb mode,
  it shows a clear unavailable-while-indexing message and returns CANCEL (no scanner/index
  call). Scanner has the same dumb-mode guard as defense-in-depth with a direct test.
- **Whole-project scan:** `TranslationPreflightScanner` uses `ScanScope.WHOLE_PROJECT`,
  Android + Compose enabled, `includeIdenticalToBase=true`, `trackSourceChanges=true`,
  ignoring project scan include toggles. It runs `StringsXmlScanner.scan` plus
  `scanLocaleReadiness` (so missing-folder stale bindings are caught) and passes readiness
  issues to the evaluator.
- **Unfinished criteria:** evaluator owns merge/filter order:
  1. merge scan locale issues + readiness issues `distinctBy { id }`;
  2. filter by shared `LocaleFolderEditability.applierBlockingIssueCodes`
     `{SYNTAX_INVALID, UNKNOWN_TAG, UNBOUND_FOLDER, CONFLICT, BINDING_INVALID,
     STALE_BINDING}` (code-only, intentionally not severity-based);
  3. filter issues attributed to disabled languages (normalized `internalLocaleTag` matches a
     disabled settings key, or issue qualifier matches a binding whose `localeTag` is
     disabled); root-level errors without disabled attribution still block;
  4. row findings are `MISSING`, `SOURCE_CHANGED`, `IDENTICAL`; `UP_TO_DATE`/`READY`/`ERROR`
     excluded. Settings/metadata persistence failures surface as `CONFLICT` and block;
     LEGACY/PLAY_*/RUNTIME_*/UNKNOWN_PROFILE/ORPHAN warnings are ignored.
- **Block with override:** findings open `TranslationPreflightDialog` (modal `DialogWrapper`)
  with summary, scrollable details (safe null qualifier/key formatting), custom actions
  **Commit Anyway** and **Cancel**; Cancel is marked default via
  `DialogWrapper.DEFAULT_ACTION`. Decision true commits, false cancels.
- **Progress:** production uses `ProgressManager.runProcessWithProgressSynchronously` with
  `ThrowableComputable`, capture of the current indicator inside the computable,
  indeterminate/title-only progress (`LocalizePipe: Translation Pre-Flight`), and
  cancellation through `indicator.isCanceled`. This deliberately accepts a nested modal
  inside the 2026.1 commit workflow's modal progress instead of relying on unavailable
  workflow indicator lookup or blocking EDT on a pooled `Future.get()`. Null result /
  `ProcessCanceledException` / wait cancellation -> CANCEL; unexpected exception -> error
  message + CANCEL.
- **No side effects:** preflight only scans/reads; no translation, file edits, settings or
  metadata writes, no commit-message changes, no Git hooks/CLI integration.

## Files

Modified:
- `src/main/kotlin/de/aarondietz/localizepipe/apply/LocaleFolderEditability.kt`
  (exposed `applierBlockingIssueCodes`)
- `src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/settings/TranslationSettingsService.kt`
- `src/main/resources/META-INF/plugin.xml`

Added:
- `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightReport.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightScanner.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightCheckinHandler.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightCheckinHandlerFactory.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightCheckinPanel.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightDialog.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightEvaluatorTest.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightCheckinHandlerTest.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightScannerTest.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/settings/TranslationPreflightSettingsTest.kt`

## Verification

- Targeted new tests: evaluator 4 + handler 9 + scanner 5 + settings 3 = 21 tests, all green
  (initial targeted run 20 green; scanner dumb-mode guard added and run in full suite).
- Full visible Gradle suite (`commit_preflight_full` via `run_gradle_visible.bat`):
  **603 tests, 6 skipped, 0 failures/errors, 82 suites**.
  Latest test XML timestamp: `2026-12-25T18:30:21.495Z`.
  Log: `eval/reports/commit_preflight_tests_2026-12-25.log`.
- Plugin configuration verification: `verifyPluginProjectConfiguration` BUILD SUCCESSFUL
  (log: `eval/reports/commit_preflight_verifyconfig_2026-12-25.log`). Only the pre-existing
  since-build (253 vs target 261) warning was reported.
- Full `verifyPlugin` across all configured IDE downloads (2025.3.2, 2026.1, 2026.2, 2026.3,
  Android Studio 2026.2.2.1, recommended) was not run in this session to avoid very large
  network/IDE downloads; plugin descriptor/extension/dependency configuration was verified
  with `verifyPluginProjectConfiguration` and full platform tests.
- Frozen-path check:
  `git diff --name-only -- eval/dataset eval/steering src/generated` is empty.

## Review

Independent v4.1 Flash-high implementation review:
`eval/reports/commit_preflight_impl_review_flash_1_2026-12-25.md`

Verdict: **SOUND WITH MINOR NOTES** (no P0/P1 blockers).

Non-blocking P2 notes recorded for follow-up:
1. `TranslationPreflightDialog` relies on Cancel being last in `createActions()` because the OK
   action retains `DialogWrapper.DEFAULT_ACTION=true`; current behavior cancels on Enter but
   clearing the OK marker explicitly would make it robust to action reordering/platform order.
2. `TranslationPreflightReport.detailsText()` does not render the planned `(root)` key
   fallback or row message; scanner-generated rows always have nonblank keys.
3. Cancellation/indicator-cancel and explicit dumb-mode-off/unchecked handler tests could be
   expanded, as could production `runPreflightWithProgress` wiring coverage.
4. Scanner integration tests do not separately corrupt metadata (for a root-level metadata
   CONFLICT) or exercise a legacy-warning folder through the real scanner path.
5. The no-write scan test's commit-message assertion is local/vacuous; the scanner API has no
   commit-message parameter and file bytes/settings/metadata snapshots are verified.
6. `TranslationPreflightCheckinPanel` inherits the default no-op `refresh()` rather than
   overriding it; disabled attribution normalizes keys while scanner row skipping uses exact
   settings key lookup (canonical UI keys make them agree).

No code changes were made in response to these P2 notes.
