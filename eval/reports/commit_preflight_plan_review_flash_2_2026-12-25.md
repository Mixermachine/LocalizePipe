## Verdict: SOUND WITH MINOR NOTES

Read-only review of `eval/plans/2026-12-25-commit-translation-preflight.md` against `feature/commit-translation-preflight` (`4d2e4feb`) and the bundled IntelliJ 2026.1 jars (`IU-261.22158.277`). No files were modified.

### P0/P1 blockers

None. All three P1 findings from review 1 are resolved in the revised plan:

1. **2026.1 dumb-mode/indexing regression — resolved.** Verified in the bundled jars that `ProxyCommitCheck.isDumbAware()` delegates to `DumbService.isDumbAware(checkinHandler)`, which returns true for a `DumbAware` handler, and that `AbstractCommitWorkflow.checkDumbMode` suppresses the indexing prompt when every enabled check is usable in the current dumb-mode context. The plan therefore uses the sanctioned minimum (`CheckinHandler` + `DumbAware`), returns `COMMIT` immediately when the Advanced setting is off, and explicitly cancels with a clear message if the per-commit checkbox is ticked while indexing. Handler tests cover both setting-off/no-scan and dumb-mode cancel.

2. **Per-commit checkbox reset — resolved.** Verified `NonModalCommitWorkflowHandler.saveCommitOptionsOnCommit()` restores only options implementing `UnnamedConfigurable`, while `AbstractCommitWorkflowKt.saveState` calls `saveState` on all options. The planned panel implements only `RefreshableOnComponent` with no-op `saveState` and force-unchecked `restoreState`; independently, `beforeCheckin()` snapshots the checkbox and immediately clears it before every early return, scan, dialog result, Cancel, Commit Anyway, cancellation, or exception path. Repeated-commit/non-modal reuse tests are specified.

3. **Stale binding for deleted/missing folders — resolved.** Verified `StringsXmlScanner.scan()` cannot emit readiness stale bindings for missing folders, while `scanLocaleReadiness()` does at the binding loop (`StringsXmlScanner.kt` ~415–433). The revised plan merges readiness issues with scan issues via `distinctBy { it.id }`; both paths use the same `LocaleIssueProjector.issueId` inputs and resolution, so conflict/readiness issue IDs align. The code-only blocker set matches `LocaleFolderEditability.applierBlockingCodes` (`SYNTAX_INVALID`, `UNKNOWN_TAG`, `UNBOUND_FOLDER`, `CONFLICT`, `BINDING_INVALID`, `STALE_BINDING`) and intentionally ignores severity, covering both blocking rename-path `STALE_BINDING` and warning-level missing-folder/platform-mismatch `STALE_BINDING`. Tests for deleted/renamed folders and binding metadata mismatch are included.

Review 1’s non-blocking items are also largely addressed: disabled-language semantics are explicitly defined in rule 8 with both suppression and root-level blocking tests; labels are reconciled to `Run LocalizePipe translation pre-flight`; the two-row settings layout preserves the existing source-order row; `DialogWrapper.DEFAULT_ACTION` supports making Cancel the Enter/default action (verified in `DialogWrapper` bytecode); null qualifier/key formatting is specified; the shared blocker set is exposed rather than duplicated; and the missing test cases (repeated commits, stale binding, persistence `CONFLICT`, excluded warning/profile codes, disabled-language semantics, dumb/off behavior, and a real `LocalVfsPlatformTestCase` no-write scanner snapshot) are now listed.

### Remaining P2 / non-blocking findings

1. **P2 — The “active workflow progress indicator” path is unspecified and likely unavailable in 2026.1; the fallback creates nested modal progress, and `Future.get()` on EDT would block cancel.**
   - **Evidence:** `AbstractCommitWorkflow.executeSession` uses `TasksKt.withModalProgress`; bytecode shows `executeSession$2` runs on EDT and `PlatformTaskSupportKt` implements modal progress through `ProgressPipe`/`ProgressDialogUI` and `pumpEventsForHierarchy`, not by registering an indicator in `CoreProgressManager`’s thread-local `currentIndicators` map. `CoreProgressManager.getProgressIndicator()` only reads that thread-local map, so the public `ProgressManager.getProgressIndicator()` path will normally be null during the commit workflow, meaning the planned `runProcessWithProgressSynchronously` fallback will always run nested inside the workflow’s modal progress. Conversely, if an indicator is obtained and the plan runs the scanner on a pooled thread while waiting with `Future.get()` on EDT, the EDT event-pump (`pumpEventsForHierarchy`) is blocked and the modal Cancel button cannot be processed until the scan finishes.
   - **Required fix:** Name and verify one concrete mechanism. Either explicitly accept and verify the synchronous fallback on 2026.1 (documenting the nested-modal behavior), or implement 2026.1 `CommitCheck.runCheck`/coroutine progress (alongside the 2025.3-compatible handler) to get a real suspendable/cancelable progress path. Do not block EDT with an unpumped `Future.get()`; ensure scanner cancellation and indicator text updates are tested on the real 2026.1 path.

2. **P2 — Plugin verification step was not added after adding the VCS dependency.**
   - **Evidence:** Review 1 required adding `<depends>com.intellij.modules.vcs</depends>` and running plugin verification against configured IDE targets. The plan adds the dependency, but Workstream E/Verification only lists the Gradle test suite (`commit_preflight_full test`), log copy, frozen-path check, and implementation report. The repository’s `intellijPlatform.pluginVerification` block targets 2025.3.2, 2026.1, 2026.2, 2026.3, Android Studio 2026.2.2.1, and `recommended()`.
   - **Required fix:** Add a plugin-verification/configuration verification step (e.g. `verifyPluginProjectConfiguration` and `verifyPlugin`, or the project’s equivalent) to Workstream E/Verification and record the result; if network/IDE downloads make that infeasible, justify the omission explicitly.

3. **Minor — `beforeCheckin()` step 1 must be null-safe when the Advanced setting is off.**
   - **Evidence:** The plan says `getBeforeCheckinConfigurationPanel()` returns null when the setting is off, while the handler pseudocode starts with `snapshot selected = checkbox.isSelected` before checking the setting. The planned setting-off handler test would catch this, but the design text should state the null/panel-absent behavior explicitly.
   - **Required fix:** Make snapshot/reset null-safe or check the setting before touching the checkbox (`panel?.isSelected == true`; clear only if panel exists).

4. **Minor — Scanner’s own dumb-mode guard has no direct test.**
   - **Evidence:** The technical design adds `DumbService.isDumb(project) -> UnavailableIndexing` inside `TranslationPreflightScanner`, but handler tests use the injected `isDumbProvider` seam and no test directly exercises the scanner’s guard.
   - **Required fix:** Add a seam/test for `TranslationPreflightScanner` dumb-mode behavior, or explicitly document that the handler guard is the tested contract and the scanner guard is defense-in-depth.

5. **Minor — Clarify evaluator/readiness merge ownership.**
   - **Evidence:** Technical Design §3 says the scanner merges issues distinct by id and calls the evaluator, while §2 gives `TranslationPreflightEvaluator.evaluate(scan, readinessIssues, disabledAttribution)` both scan issues and readiness issues. Either the evaluator must merge `scan.localeIssues + readinessIssues` itself, or the scanner must pass an already-merged scan and an empty readiness list.
   - **Required fix:** State the single owner of the merge and filtering order (merge → filter disabled → select blocker codes) in the design so duplicates are not counted twice.

### Acceptance report