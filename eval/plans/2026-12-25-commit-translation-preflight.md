# Commit Pre-Flight Translation Check (Opt-In)

Status: IMPLEMENTED; plan reviews 2/2 complete; implementation review SOUND WITH MINOR NOTES
- plan review 1 REVISE (3 P1 + P2s; all folded)
- plan review 2 SOUND WITH MINOR NOTES (notes folded)
- full suite 603 tests / 6 skipped / 0 failures-errors / 82 suites
Date: 2026-12-25
Branch: `feature/commit-translation-preflight`
Base: `4d2e4feb` (`feature/source-order-translations`)

## Goal

Add an optional pre-commit check in IntelliJ's native Commit dialog, similar to
"Analyze code before commit": when enabled and ticked for a commit, LocalizePipe scans the
whole project and blocks the commit if unfinished translations exist, with an explicit
"Commit Anyway" override. Selection is opt-in at two levels and starts unchecked for every
commit.

Requirements confirmed with the operator:
- Integration: IntelliJ native Commit dialog only (no Git hook / CLI coverage).
- Opt-in UX: Advanced setting controls availability; Commit dialog checkbox starts
  unchecked every commit ("Both, default unchecked").
- Scope: whole project (all discovered Android + Compose resource roots), independent of
  project scan include toggles.
- Unfinished: missing entries, source-stale entries, identical-to-base translations, and
  blocking locale/resource errors.
- Languages: all discovered locale folders, skipping languages marked disabled in
  LocalizePipe settings.
- Outcome: block with explicit override (Cancel / Commit Anyway).
- "Errors" are blocking structural/identity/persistence locale issues, not warning-like
  legacy/Play/runtime/unknown-profile warnings. Transient translation-run `RowStatus.ERROR`
  rows are not persisted and are out of scope.

## Behavior Contract

1. **Advanced setting (availability).** Plugin-wide Advanced > Translation files gains an
   unchecked-by-default checkbox `Enable commit translation pre-flight`
   (`name = "commitPreflightCheckBox"`). Default off. No onboarding changes.
2. **Commit dialog checkbox (per commit).** Only when the Advanced setting is on, the
   native Commit dialog shows a checkbox `Run LocalizePipe translation pre-flight`
   (`name = "commitPreflightRunCheckBox"`), unchecked by default for every commit. When the
   Advanced setting is off, no checkbox is shown and the handler always returns COMMIT
   without scanning or showing any indexing/dumb-mode prompt.
3. **Per-commit state reset.** The handler snapshots the checkbox state and immediately
   resets it to unchecked at the start of every `beforeCheckin()` attempt (before any scan
   or dialog), so reused non-modal commit workflows always start the next commit unchecked,
   including after Commit Anyway, Cancel, or an exception. `saveState()` persists nothing;
   `restoreState()` forces unchecked. Both modal and non-modal commit paths are in scope.
4. **2026.1 dumb-mode compatibility without regression.** To preserve the plugin's declared
   2025.3+ compatibility, do NOT implement the 2026.1-only `CommitCheck` interface. Use the
   explicitly review-sanctioned minimum: extend `CheckinHandler` AND implement
   `com.intellij.openapi.project.DumbAware`. In 2026.1 this makes `ProxyCommitCheck.isDumbAware()`
   true, so the framework never shows the commit-checks/IDE-indexing prompt because of this
   handler, with the feature off or on. When the checkbox is ticked during dumb/indexing
   mode, cancel the commit with a clear message ("LocalizePipe translation pre-flight is
   unavailable while indexing; retry after indexing completes") instead of invoking an
   index-dependent scanner. When unchecked or setting off, return COMMIT immediately
   without checking/depending on index state.
5. **Trigger.** When the commit-dialog checkbox is checked, `CheckinHandler.beforeCheckin()`
   runs the whole-project scan via `ProgressManager.runProcessWithProgressSynchronously`
   with a cancelable modal progress dialog (title-only/indeterminate; the scanner has no
   progress callback), accepting that this nests a modal progress inside the commit
   workflow's modal progress on 2026.1. This avoids the verified 2026.1 pitfalls: the
   workflow does not publish an indicator through `getProgressIndicator()`, and blocking
   EDT on a pooled `Future.get()` would prevent the modal Cancel button from pumping.
   If the user cancels the scan or the computable returns null/throws
   `ProcessCanceledException`, the commit is canceled.
6. **Whole-project scan.** Use a shared preflight scanner runner:
   - options: `ScanScope.WHOLE_PROJECT`, `currentModuleName = null`,
     `includeAndroidResources = true`, `includeComposeResources = true`
     (ignores project scan include toggles), `includeIdenticalToBase = true`,
     `trackSourceChanges = true` (detect source-stale rows wherever hash metadata exists);
   - `StringsXmlScanner.scan(options, shouldCancel)` for rows/locale issues;
   - `StringsXmlScanner.scanLocaleReadiness(options, shouldCancel)` passed to the evaluator,
     which merges (`distinctBy { it.id }`) so stale bindings for folders that no longer
     exist are diagnosed (plain `scan` only resolves existing folders).
   The scanner skips languages marked disabled in per-root settings for rows; locale
   issues are filtered consistently as defined in rule 8.
7. **Unfinished criteria.** The pre-flight report flags:
   - every row with `RowStatus.MISSING`;
   - every row with `RowStatus.SOURCE_CHANGED`;
   - every row with `RowStatus.IDENTICAL`;
   - every blocking issue whose **code** is in the shared applier blocker set
     `{SYNTAX_INVALID, UNKNOWN_TAG, UNBOUND_FOLDER, CONFLICT, BINDING_INVALID,
     STALE_BINDING}` (code-only, intentionally ignoring severity, matching
     `LocaleFolderEditability`). Settings/metadata persistence failures are surfaces by
     the scanner as `CONFLICT`. This catches both rename-path `STALE_BINDING` (BLOCKING)
     and binding-platform mismatch `STALE_BINDING` (WARNING).
   - Exclude `LEGACY_NEEDS_MIGRATION`, `PLAY_UNVERIFIED`, `PLAY_REJECTED`,
     `RUNTIME_UNVERIFIED`, `RUNTIME_MISMATCH`, `UNKNOWN_PROFILE`, `ORPHAN_LOCALE_FOLDER`;
   - `UP_TO_DATE`, `READY`, and `ERROR` row statuses are not separately flagged.
8. **Disabled languages semantics.** Build per-root/kind settings while filtering issues.
   A blocking issue is skipped when it is attributable to a disabled language: its
   `internalLocaleTag` (normalized) matches a disabled language settings key, or its
   folder qualifier matches a `FolderBinding` whose `localeTag` is disabled. Root-level
   issues with no attributable disabled language (settings/metadata persistence `CONFLICT`,
   unbound/malformed folder whose identity is unknown) still block. Document this rule in
   the report and test both attributed-disabled suppression and root-level error blocking.
9. **Block with override.** If no findings: return COMMIT immediately and commit proceeds.
   If findings exist: show a modal summary listing counts and details (resource root,
   locale/folder, key, status/message) with explicit buttons **Commit Anyway** and
   **Cancel**. Cancel is the default/Enter action; Commit Anyway requires explicit click.
   Commit Anyway returns COMMIT; Cancel returns CANCEL.
10. **No side effects.** The pre-flight never translates, edits files, changes settings,
    writes source-change metadata, or alters the commit message. It only reads and reports.
11. **No Git hook.** No `.git/hooks`, CLI, or external process integration.

## Technical Design

### 1. Setting + plugin dependency

`src/main/kotlin/de/aarondietz/localizepipe/settings/TranslationSettingsService.kt`
- Add `var commitPreflightEnabled by property(false)` to `TranslationState`.
- Add `commitPreflightEnabled()` and `setCommitPreflightEnabledFromUi(Boolean)`.

`src/main/resources/META-INF/plugin.xml`
- Add `<depends>com.intellij.modules.vcs</depends>` (required for VCS classes/extension).
- Register inside `<extensions defaultExtensionNs="com.intellij">`:
  `<checkinHandlerFactory implementation="de.aarondietz.localizepipe.vcs.TranslationPreflightCheckinHandlerFactory"/>`.

`src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`
- Keep the existing source-order checkbox/button in their own FlowLayout row (preserving
  same-parent behavior asserted by `SourceOrderSyncSettingsTest`).
- Change `translationFilesPanel` to a two-row vertical layout (BoxLayout Y_AXIS or
  BorderLayout with two FlowLayout rows): row 1 = source-order checkbox/button; row 2 =
  `commitPreflightCheckBox` "Enable commit translation pre-flight". Wire
  `commitPreflightCheckBox` into `createComponent`, `reset`, `apply`, `isModified`;
  tooltip explains per-commit checkbox, whole-project check, and Commit Anyway/Cancel.

### 2. Pure evaluator + shared blocker set

New file `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightReport.kt`
- `object TranslationPreflightEvaluator`:
  - `val blockingIssueCodes: Set<LocaleIssueCode>` shared by exposing
    `LocaleFolderEditability.applierBlockingIssueCodes` as an internal/public constant
    (no duplicate list) and using it in evaluation.
  - `fun evaluate(scan: ScanResult, readinessIssues: List<LocaleIssue>,
    disabledAttribution: (LocaleIssue) -> Boolean): TranslationPreflightReport`.
  - single owner of merge/filter order: merge `scan.localeIssues + readinessIssues`
    `distinctBy { it.id }` -> filter `code in shared blocker set` ->
    `filterNot(disabledAttribution)`; selects rows `{MISSING, SOURCE_CHANGED, IDENTICAL}`.
    Scanner passes raw readiness issues untouched.
  - `TranslationPreflightReport` contains deterministic sorted row findings and issue
    findings, counts per category, `isEmpty`, and safe formatting helpers:
    null `qualifier` rendered as `(root-level)`, missing key rendered `(root)`, issue
    message/status included. Labels use `Missing`, `Source changed`, `Identical to base`,
    and `Error` for formatting only.

### 3. Preflight scanner runner (whole project)

New file `src/main/kotlin/de/aarondietz/localizepipe/vcs/TranslationPreflightScanner.kt`
- `object TranslationPreflightScanner`:
  - `fun scan(project: Project, shouldCancel: () -> Boolean, onStatus: (String) -> Unit =
    {}): TranslationPreflightScanResult` executes the two scanner calls with the options
    in rule 6 inside read actions, maps disabled language attribution per root/kind from
    `LocalizePipeSettingsStore.loadForRoot` (handles settings failure by not treating any
    issue as disabled-attributed so root-level failure remains blocking), merges issues
    distinct by id, and calls evaluator.
  - Before scanning, if `DumbService.isDumb(project)` is true, return a dedicated
    `UnavailableIndexing` outcome handled by the handler as cancel-with-message (no
    scanner/index use). (The handler injects `isDumb` for tests.)
  - `TranslationPreflightScanResult = Completed(report) | UnavailableIndexing`.

### 4. VCS commit handler, panel, dialog

New files under `src/main/kotlin/de/aarondietz/localizepipe/vcs/`:
- `TranslationPreflightCheckinHandlerFactory.kt`:
  - `CheckinHandlerFactory.createHandler(panel: CheckinProjectPanel,
    commitContext: CommitContext): CheckinHandler` returns
    `TranslationPreflightCheckinHandler(panel.project)`.
- `TranslationPreflightCheckinHandler.kt`:
  - `class TranslationPreflightCheckinHandler(private val project: Project) :
    CheckinHandler(), DumbAware`.
  - Internal test seams with production defaults:
    `settingsProvider: (Project) -> TranslationSettingsService`,
    `scanRunner: (Project, shouldCancel, onStatus) -> TranslationPreflightScanResult`,
    `isDumbProvider: (Project) -> Boolean`,
    `decisionProvider: (TranslationPreflightReport) -> Boolean` (true = Commit Anyway),
    `messageSink` for errors/unavailable message.
  - `getBeforeCheckinConfigurationPanel()`: if Advanced setting off return null; else
    return reusable panel with checkbox `commitPreflightRunCheckBox` label
    `Run LocalizePipe translation pre-flight`, initially unchecked.
  - `beforeCheckin()`:
    1. read Advanced setting; if off clear existing panel checkbox (if any) and return
       COMMIT without touching scan/dumb logic; otherwise snapshot
       `selected = panel?.isSelected == true` and set `panel?.isSelected = false`
       immediately (null-safe per-commit reset in all paths);
    2. if `!selected` -> COMMIT;
    3. if `isDumbProvider(project)` -> messageSink unavailable + CANCEL;
    4. run scan via injected progress runner whose production default is
       `ProgressManager.runProcessWithProgressSynchronously(ThrowableComputable, title, true,
       project)`: inside the computable capture `ProgressManager.getInstance().progressIndicator`,
       set indeterminate/title, pass `shouldCancel = { indicator?.isCanceled == true }` and
       `onStatus` updates to the scanner, and treat null result / `ProcessCanceledException` /
       exception as CANCEL (never COMMIT), with error message for unexpected exceptions.
       No pooled-thread `Future.get()` on EDT, no workflow-indicator lookup, no nested event
       pump. Nested modal progress is an explicitly accepted 2026.1 behavior documented in
       the implementation report.
    5. if report empty -> COMMIT;
    6. otherwise `decisionProvider(report)`; true -> COMMIT, false -> CANCEL.
       Production decision opens `TranslationPreflightDialog`.
  - `saveState()` no-op; `restoreState()` forces checkbox unchecked; `refresh()` no-op.
- `TranslationPreflightCheckinPanel.kt`: `RefreshableOnComponent` implementation exposing
  `JCheckBox` and component; `getComponent`, `saveState` (no-op), `restoreState` (unchecked),
  `refresh` (no-op).
- `TranslationPreflightDialog.kt`: `DialogWrapper` (modal) with summary + scrollable
  details listing findings (using safe formatting), custom actions **Commit Anyway** and
  **Cancel**, with Cancel set as default button and dialog close treated as Cancel. Title
  `LocalizePipe Translation Pre-Flight`.

## Tests

1. **Evaluator tests** (`TranslationPreflightEvaluatorTest.kt`):
   - includes MISSING, SOURCE_CHANGED, IDENTICAL; excludes UP_TO_DATE/READY/ERROR;
   - includes all shared blocker codes; excludes LEGACY_NEEDS_MIGRATION, PLAY_UNVERIFIED,
     PLAY_REJECTED, RUNTIME_UNVERIFIED, RUNTIME_MISMATCH, UNKNOWN_PROFILE,
     ORPHAN_LOCALE_FOLDER;
   - null qualifier/key formatting renders safely; deterministic ordering/counts;
   - disabled attribution suppresses attributed issue while root-level CONFLICT remains;
     evaluator owns merge -> blocker-filter -> disabled-filter order.
2. **Scanner integration** (`TranslationPreflightScannerTest.kt`,
   `LocalVfsPlatformTestCase`):
   - Android + Compose roots, missing/stale/identical found; disabled rows skipped;
     include toggles ignored; all-discovered languages checked;
   - stale binding for a deleted/renamed-away folder reported via readiness merge
     (create binding then remove folder, assert STALE_BINDING in report); binding platform
     mismatch STALE_BINDING also reported; settings/metadata persistence failure surfaces
     as CONFLICT and blocks;
   - PLAY_UNVERIFIED/UNKNOWN_PROFILE/LEGACY warnings excluded;
   - scanner dumb-mode guard directly returns `UnavailableIndexing` without scanning;
   - disabled language attributed issue filtered; root-level error remains;
   - no-write snapshot: write settings + metadata + `strings.xml`, run real preflight
     scanner, assert all bytes and commit-message argument/state unchanged.
3. **Handler/panel tests** (`TranslationPreflightCheckinHandlerTest.kt`):
   - handler is `DumbAware`; setting off -> no panel, beforeCheckin COMMIT, scan runner
     never called (also covers indexing/dumb-off no prompt requirement at handler level);
   - setting on -> panel present, exact label, checkbox unchecked initially;
     unchecked -> COMMIT without scanning;
   - tick + empty report -> COMMIT; tick + findings + decision true -> COMMIT; decision
     false -> CANCEL; cancellation (ProcessCanceledException/null/indicator cancel) ->
     CANCEL; unexpected error -> CANCEL + message; checked during dumb mode -> CANCEL +
     unavailable message, no scan;
   - repeated commit/non-modal reuse test: tick, run `beforeCheckin`, assert scan called
     once and checkbox reset false; next `beforeCheckin` without re-ticking returns COMMIT
     and does not scan; re-tick scans again; cover after Commit Anyway, Cancel, and
     exception.
4. **Settings UI tests** (`TranslationPreflightSettingsTest.kt`):
   - default off, reset/apply/isModified, service round-trip;
   - source-order checkbox/button still share their row; commit checkbox is in a separate
     row under Translation files; existing `SourceOrderSyncSettingsTest` remains green.
5. **Verification**:
   - targeted test run then full visible suite via
     `Start-Process cmd.exe /c "call eval\scripts\run_gradle_visible.bat
     commit_preflight_full test --console=plain"`;
   - plugin configuration/verification task(s) (`verifyPluginProjectConfiguration`, and
     `verifyPlugin` where feasible; record result or explicit network/IDE-download
     justification);
   - copy log to `eval/reports/commit_preflight_tests_2026-12-25.log`;
   - frozen paths check `git diff --name-only -- eval/dataset eval/steering
     src/generated` empty;
   - implementation report `eval/reports/commit_preflight_implementation_2026-12-25.md`.

## Workstreams

- A. Setting + Advanced checkbox + VCS dependency/registration.
- B. Shared blocker set + evaluator + evaluator tests.
- C. Preflight scanner adapter (readiness merge, disabled attribution, dumb-mode guard) +
  integration/no-write tests.
- D. Handler/panel/dialog + seams + handler lifecycle tests.
- E. Full verification, log/report.

## Out of Scope

- Git pre-commit hooks / CLI enforcement.
- 2026.1-only `CommitCheck` implementation (kept to the 2025.3-compatible
  `CheckinHandler` + `DumbAware` minimum).
- Persisting transient tool-window `RowStatus.ERROR` states.
- Translating/fixing anything from the pre-flight dialog.
- Blocking on warning-like locale issues or base values-only projects.
- Onboarding integration or changes to evaluation datasets/steering/generated files.
