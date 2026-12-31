# Independent Review — Hosted CI Validation (2026-12-27)

Reviewer: independent read-only review (Flash). Scope: `eval/reports/e2e_ci_validation_2026-12-27.md`,
updated §§ in `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md` and
`eval/plans/2026-12-26-e2e-ollama-modes.md`, CI commits `f7f4d267..0c85b8d4`, and hosted run
`52043787095` artifacts. No repository files were edited.

**Verdict: SOUND WITH MINOR NOTES** — no P0, no P1. The hosted CI run is genuinely green on both
targets, the recorded artifacts/logs support the report's central claims, `src/main` is unchanged,
and the Linux fixes do not weaken the activation/crop/XML gates. Minor report-accuracy, provenance,
and test-robustness notes are listed as P2 below.

## Verified (evidence)

- Run `52043787095`: push to `feature/e2e-ui-testing`, head `0c85b8d458ab108ffb9421cfe7645c9c9244eca1`
  (`0c85b8d4`), created `2026-12-27T02:21:58Z`, completed `02:44:35Z`, conclusion `success`
  (`run.json`; re-checked with `gh run view/list`). Jobs `160918448828` (2026.1/Java 21) and
  `160918448554` (2026.3.2/Java 25) both `success`; every step including XML gate, OCR, log audit
  and artifact upload succeeded. Job IDs/links in the report match.
- Commit chain: `58769b4b` (workflow push trigger), `7e86cedb` (`sun.nio.fs` exports),
  `f6b85478` (profiler config + dialog focus), `159f3c4a` (audit tolerances + `.idea` cleanup),
  `0c85b8d4` (xdotool/postClick/focus/toolbar fixes) all exist with the stated messages.
  `git diff --stat f7f4d267..0c85b8d4 -- src/main` is empty; the 12 changed files are confined to
  workflow/build/script/E2E harness/adapter paths.
- Artifacts: in each `ui-e2e-ide-*/build/reports/ui-test-screenshots/` tree there are exactly
  **17 screenshot PNGs and 10 raw IDE logs**; `build/test-results/` has **11 TEST XML suites / 11
  testcases per target**, all `failures=0 errors=0 skipped=0`, matching the listed 11 classes and
  `summary.txt`. (The download trees also contain Starter diagnostic duplicates under `out/ide-tests`
  — 43/39 PNGs and 36 logs total — so the report's counts should be understood as gate evidence
  counts.)
- Gate outputs match `ci.log`: both targets pass XML/freshness/screenshot gate (`freshSince=...`),
  OCR `17 screenshot(s) contain readable text`, and raw-log audit `10 raw log(s)`.
  Local reruns of `node eval/scripts/check_ui_test_results.js ... --allow-nonwindows-crop-fallback`
  and `node eval/scripts/audit_ui_ide_logs.js` on the downloaded artifacts reproduce both passes.
  2026.3.2 `OnboardingNegativePaths...` has `severe=15 unexpected_severe=0
  benign_platform_shutdown=15 error=0`; 2026.1 logs show `benign_click_warn=1` in 9 of 10 logs
  (`OnboardingNegativePaths` = 0), `severe=0`, `error=0`.
- Code review of fixes:
  - `build.gradle.kts` exports/opens `java.base/sun.nio.fs` for the two UI test tasks only; verified
    that `driver-sdk-263.9005.84` has `UiComponent.postClick(Point)` (nullable default) while
    `261.22158.277` does not, matching the reflection/fallback design in `BaseUiTest.kt:628-653`.
    `postGesture` queues events on `IdeEventQueue.postEvent` (async), as noted in P2-4.
  - `WindowActivation.kt:59-63,94-133`: Linux uses xdotool search/activate/verify; workflow installs
    xdotool (`ui-tests.yml:60-68`). Failure paths return `false` and are retried/logged in
    `BaseUiTest.activateWindow`; XML gate still rejects `[e2e] window activation did not confirm`.
    If xdotool is absent, `activateLinux` returns `true` (silent no-op) — P2-6.
  - `BaseUiTest.kt:670-687` dialog focus, `OnboardingWizardE2ETest.kt:118-125` focus-owner wait,
    `OnboardingNegativePathsMockE2ETest.kt:259-261` pre-Escape focus, and
    `ToolWindowActionsFailureAndCancelMockE2ETest.kt:139-149` pre-select before double-click are
    targeted harness stabilizations, not assertion removals.
  - `EmptyProjectLifecycleMockE2ETest.kt:97-102` removes generated `.idea` only before the second
    launch; persisted options and the debris assertions remain.
  - `TargetIdeAdapter` writes a non-Windows-valid profiler state; 2026.1 retains the known JVMDTrace
    id. `audit_ui_ide_logs.js` still fails unexpected SEVERE/ERROR (proved by earlier run
    `52039995293`, where `ApplicationImpl - Failed to save settings` was correctly rejected).
    Crop fallback remains allowed only via the explicit Linux CI flag; activation lines are never
    exempted (`check_ui_test_results.js:215-225`).
- Report limits are honest: hosted CI is Linux mock mode only; real Ollama remains local Windows
  smoke; macOS/Android Studio untested; 17 crop-fallback lines documented; 75-minute timeout is
  above the ~22-minute run wall time.

## Findings

### P0 (blocking correctness/security)
None.

### P1 (must fix)
None.

### P2 (minor / non-blocking)

1. **Job durations are mislabeled / inconsistent with timestamps.**
   `eval/reports/e2e_ci_validation_2026-12-27.md:42-43` reports `21m 22s (02:22:09–02:44:34Z)` and
   `20m 04s (02:22:10–02:43:27Z)`. Those parentheticals span **22m25s** and **21m17s** (from
   `run.json` job `startedAt`/`completedAt`), while 21m22s and 20m04s are the Gradle
   `BUILD SUCCESSFUL in ...` durations (`ci.log:1630,773`). The same mislabel appears in
   `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:293-296`. Either label
   the times as Gradle suite times or use the actual job durations.

2. **Failure-history table understates observed failures in run `52033250903` (and one audit effect in `52036494151`).**
   `eval/reports/e2e_ci_validation_2026-12-27.md:81` mentions only the profiler SEVERE and the
   `OnboardingNegativePaths` focus timeout. Verified from that run's logs/XML: 2026.1 had **8/11
   tests fail** via IDE-reported `Can't write state ... WinAsyncProfilerConfigurationType`, and
   2026.3.2 had **3/11 failures** (OnboardingNegativePaths `Skip setup?` wait at line 261;
   RichProject and SettingsFailure both timing out on `wizard 'LocalizePipe setup' focused` in
   `dismissAutoOnboarding`). The listed `f6b85478` fix covers all of them, but the "Observed
   failure" column omits the other two tests. Likewise `:82` omits that 2026.1's raw-log audit also
   failed on 4 unexpected `UnindexedFilesScanner` SEVERE lines in the EmptyProject log alongside
   the verified `RegisteredIndexes.getConfigurationState()` NPE. A factual summary should note the
   affected test counts or say "including".

3. **Audit profiler tolerance is not OS-scoped and is unused in the green run.**
   `eval/scripts/audit_ui_ide_logs.js:14-19,98` tolerates
   `ProfilerRunConfigurationsManager - Can't write state 'displayName = Windows Async Profiler ... WinAsyncProfilerConfigurationType'`
   described as a Linux/non-Windows platform mismatch, but the regex does not check `OS: Linux` in
   the block. On Windows this exact line would also be silently tolerated. The final hosted run
   emitted zero profiler SEVERE after `159f3c4a`'s known-id fix (2026.3.2 only has the 15-line
   shutdown race), so the exception could be removed or conditionally allowed only for non-Windows
   logs. This is a narrow exact-line tolerance and did not affect the green result, but it is the
   one tolerance that could mask a Windows-host platform failure. The implementation report's
   phrase "exact Linux platform SEVERE tolerances" (`...implementation_2026-12-26.md:301-303`) is
   therefore slightly broader than the code.

4. **New `LocaleReadiness` guard runs before the posted click is dispatched.**
   `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/RichProjectLocaleMockE2ETest.kt:200-203`
   calls `performActionButton` then checks `!ui.isDialogOpen("Language Settings")` once. On
   2026.3.2 `performActionButton` uses `postClick` (`BaseUiTest.kt:628-635`), which calls
   `Robot.postGesture` and returns after queuing AWT events on `IdeEventQueue`; the guard can
   therefore evaluate `true` before the click is processed (same for the following
   `Status: Idle` wait at `:204-208`). Downstream translation/dialog waits still fail if the wrong
   action was hit, so this is not gate weakening, but the assertion described in the report
   (`e2e_ci_validation_2026-12-27.md:83`) is timing-dependent; drain/idle the event queue or wait
   for a positive LocaleReadiness completion signal before checking dialog absence.

5. **Stale audit-script descriptions and provenance timestamps in the implementation report.**
   `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:148-150` says
   `audit_ui_ide_logs.js`'s "current revision" was re-run on all six final snapshots
   (`e2e_clean_audit_recheck.txt`, 00:09Z), but the script was changed later in `159f3c4a`
   (mtime 02:45; adds profiler/shutdown-race tolerances). `:204-207` still says the benign
   classification "covers only ... disposal/registry teardown lines", and `:254-255` says the script
   "only tolerates narrowly documented platform teardown lines" — both now contradict
   `audit_ui_ide_logs.js:14-19,94-108` and §2.6. Also `e2e_ci_validation_2026-12-27.md:63` says
   "one tolerated benign_click_warn per IDE-context log"; `summary.txt` shows 9 of 10 2026.1 logs
   have `benign_click_warn=1` and `OnboardingNegativePaths` has 0. Scope these statements to the
   pre-CI Windows snapshots/current script respectively.

6. **Absent xdotool is a silent Linux no-op.**
   `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/WindowActivation.kt:95` returns `true`
   when `xdotool --version` is unavailable. Hosted CI installs xdotool, so the green run's
   `zero activation failures` is real, but a local Linux run without xdotool would skip activation
   and log nothing, unlike the Windows failure path. Consider returning false (or logging an
   explicit skip) on Linux when xdotool is missing.

## Residual limits checked

- Hosted CI covers Linux mock mode only under Xvfb/openbox; real Ollama mode (local Windows smoke),
  macOS, and Android Studio remain outside this run, as the report states.
- Linux crop fallback is allowed only with `--allow-nonwindows-crop-fallback` in the Linux workflow;
  activation failures still fail the XML gate, and Windows/default gates remain strict.
- Removing generated `.idea` before the second empty-project launch intentionally avoids a
  Starter 261/Linux indexing-cache race; the second launch still restores captured options and
  asserts durable onboarding/empty-state behavior, but it does not cover a cached-`.idea` relaunch.
- `audit_ui_ide_logs.js` tolerances are exact platform-message lines except for the OS scoping
  note in P2-3; `benign_platform_shutdown` is a generic count of all benign SEVERE lines
  (currently all 15 are the documented 3-message Ultimate enable/shutdown race plus metadata).
