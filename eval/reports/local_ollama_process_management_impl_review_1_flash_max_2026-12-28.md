## Verdict

The implementation is substantial and covers most of the approved plan, but it is **not fully sound as-is**. I found **no P0 issues**, **2 P1 correctness bugs**, and several P2 test/documentation/coverage gaps. The core architecture (single app-level service, live-handle ownership, external-daemon protection, bounded tree termination, waiter-independent cancellation, direct settings read at dispose, additive settings keys, UI/gate wiring) is otherwise consistent with the plan.

## P1 Findings

### P1-1 — Auto-start/manual Start fails when external Ollama is already answering but no executable is resolvable
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/ollama/OllamaProcessService.kt:506-533` (locator lookup at `:509`, early `FAILED` return around `:514-521`, pre-probe only at `:533`). The reuse branch probes before the locator (`:481-498`), but the external-probe path does not.

**Impact:** If `ollamaAutoStartEnabled` is on and a valid external Ollama is already running on the configured endpoint, but the executable is missing from PATH/standard locations or the configured path is invalid/quoted, `ensureRunning()`/`startManually()` returns `Failed("Ollama executable not found…")` without ever probing the live endpoint. This breaks tool-window Translate, Settings Test, Models Download/Remove, onboarding Target/Verify auto-start, and manual Settings Start in exactly the "already running externally" case the plan says must be a no-op. It also contradicts plan §3.3: “It probes existing Ollama first; if any valid Ollama version answers it does nothing.”

**Fix:** Perform the pre-probe before the locator failure path (or on `NotFound`, probe the endpoint and return `RUNNING_EXTERNAL`/`Available(external=true)` on `OllamaVersion`). Add tests with an external `OllamaVersion` probe **and** `locator(found = false)` for both `ensureRunning` and `startManually`.

### P1-2 — Stop can return success without stopping an already-owned process while an ensure/start job is active
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/ollama/OllamaProcessService.kt:481-487` (reuse probe returns `Cancelled` on `job.stopRequested` without touching `ownedHandle`), `:756-762` (`stopOwned` active-job branch only flags `job.stopRequested` and waits), `:801-829` (completion handling never re-checks/terminates `ownedHandle`), plus `:457-458` (an early Stop before `oldHandle` handling leaves an owned process on the old endpoint alive).

**Impact:** Repro: auto-start/caller runs `ensureRunning()` against an already-owned endpoint; the job spends up to ~3.5 s in the reuse probe; the user presses **Stop Ollama**. `stopOwned()` sets `stopRequested`, waits for the job, the reuse branch returns `Cancelled` without stopping the owned daemon, and `stopOwned()` returns `true`. The owned process remains alive and `RUNNING_OWNED`/`ownedPid` stays set, so the Stop button appears ineffective. The same can happen if Stop wins the race before `executeStart` reaches the `oldHandle` stop path for an endpoint switch.

**Fix:** After joining/cancelling an active job in `stopOwned()`, re-check `ownedHandle`; if it is still alive and the service is not disposing, call `terminateProcessTree`, clear ownership, and set `STOPPED`. Also handle `stopRequested` against an existing owned handle in `executeStart` cancellation paths (without killing already-owned processes when `disposed && stopPolicy == false`). Add tests: Stop during reuse probe and Stop racing an endpoint-switch job.

## P2 Findings

### P2-1 — Stop during early-exit/timeout cleanup can finish as `FAILED` instead of cancelled/stopped
**Evidence:** `OllamaProcessService.kt:612-660`. After a spawn fails/exits, `probeWinnerAfterEarlyExit()` returns null when `stopRequested` is set, but the branch still sets `FAILED` and returns `Failed(...)` (`:620-639`); the timeout branch (`:643-660`) similarly ends in `FAILED`/`Failed` if Stop arrives during tree termination.
**Fix:** Re-check `job.stopRequested`/`disposed` after cleanup and return `Cancelled` with `state = STOPPED` when the stop was user-requested (and not a dispose-policy release). Add a deterministic fake-probe test for Stop during early exit/timeout.

### P2-2 — Single-flight key ignores the executable-path override
**Evidence:** `OllamaProcessService.kt:359,370-374`. `StartJob` is keyed only by endpoint URL (`targetKey = key`), so a manual Settings Start (displayed path override) that arrives while an auto-start job for the same endpoint is in flight joins that job and silently uses the first caller's path.
**Fix:** Do not join an active job when `executablePathOverride` differs from the job's override (or key jobs by endpoint + effective override). Add a two-waiter test with different path overrides.

### P2-3 — TargetPage checkbox is not re-seeded from stored settings when re-entering the page
**Evidence:** `OnboardingWizard.kt:255` seeds `autoStartCheckBox` only in `component()`, while `onEnter()` at `:323-327` only starts a probe. The test `OnboardingProcessManagementTest.kt:156-163` claims “re-entering seeds from stored setting” but creates a **new** `TargetPage`, not the same page after Back/re-entry.
**Impact:** Toggle the checkbox, click Back, then Continue: the unsaved toggle persists on re-entry instead of reflecting the stored setting, contrary to plan §3.2 (“re-entering/creating the page seeds from the stored setting”).
**Fix:** Re-seed `autoStartCheckBox.isSelected` from `session.settings.autoStartLocalOllamaEnabled()` in `onEnter()` (and refresh enabled/note state), and test Back/re-entry through the page/wizard.

### P2-4 — VerifyPage.onLeave does not cancel an in-flight verification translation
**Evidence:** `OnboardingWizard.kt:846-849` (`onLeave` sets `pageActive=false` and bumps `generation`, but leaves `cancelled` false), `:994` (`translateRows(..., shouldCancel = { cancelled })`), `:821` (one shared `cancelled` flag across runs); only `dispose()` sets `cancelled = true` (`:851-856`).
**Impact:** Clicking Back during Verify leaves the background translation/network/GPU work running until timeout; result is ignored only by generation checks, and a later run reusing the same shared `cancelled` flag cannot cancel the old run independently.
**Fix:** Use a per-run cancellation token (or generation-scoped cancelled state) and mark it cancelled in `onLeave()` as well as `dispose()`; add a Back-during-Verify test asserting the `shouldCancel` predicate flips.

### P2-5 — Models gate tests are weaker than the plan requires
**Evidence:** `SettingsModelsProcessGateTest.kt:117-157`: the delayed `/api/version` stub comment claims it proves the version check is off EDT, but the test only waits for eventual state; a synchronous 400 ms EDT check would still pass. No thread-recording checker seam is used as requested in plan §5.1. `SettingsModelsProcessGateTest.kt:95-115`: Remove covers only gate failure; there is no test that Remove skips the gate when auto-start is off or that a successful gate proceeds to deletion after the gate (panel sequencing), relying only on `OllamaOperationGateTest`.
**Fix:** Record the checker/delete invocation thread and assert it is off EDT; add Remove tests for autoStart off and Available-then-delete ordering.

### P2-6 — Startup auto-open suppression is tested only by manually toggling the session flag
**Evidence:** `OnboardingProcessManagementTest.kt:276-310,361-397` manually set `autoStartAllowedOnNextEnter=false`; there is no test constructing `OnboardingWizard(autoOpened=true, startAt=TARGET/VERIFY, processControl=fake)` and asserting no spawn, even though the implementation in `OnboardingWizard.kt:1367-1398` is the actual production path. Render tests (`WizardPageRenderTest.kt:251-284`) only assert PNG existence and use a session with `processControl=null`, so the new checkbox and Start button layout on the 560×360 page are not asserted.
**Fix:** Add wizard-level startup auto-open tests for TARGET and VERIFY plus Back/close cancellation; assert in render tests that the new controls fit/are visible with a fake process control and Start button visible state.

### P2-7 — Documentation and redaction wording mismatch
**Evidence:**
- `doc/OLLAMA_PROCESS_MANAGEMENT.md:90-91` says older daemons are “reported with update guidance rather than being started/managed”, but `OllamaProcessService` accepts any `OllamaVersion` in pre-probe/spawn wait (version floor is enforced only by product gates such as onboarding/download).
- `doc/OLLAMA_PROCESS_MANAGEMENT.md:17` says URL display/messages strip credentials, but `WizardSession.baseUrl` is seeded from `OllamaEndpoint.normalizedDisplayUrl` (`OnboardingWizard.kt:94`), which does not strip userinfo, and Target/Verify messages interpolate `session.baseUrl` raw (`OnboardingWizard.kt:549,943`). `OllamaEndpoint.kt:53-57` KDoc also claims `normalizedDisplayUrl` “Never includes credentials”, which is inaccurate.
**Fix:** Correct the doc/KDoc wording; display `OllamaEndpoint.sanitizeForMessage(session.baseUrl)` in Target/Verify status/error text while keeping the raw URL for HTTP calls; add a test with a credential-bearing stored URL asserting it is not echoed. (Start-failure text via `startFailureMessage` is now sanitized.)

## P3 / Minor Notes

- **E2E silently skips owned lifecycle:** `OllamaProcessManagementMockE2ETest.kt:505-510` returns `null` when `csc.exe` is unavailable on Windows, and the test still passes with the owned Start/Stop/exit-lifecycle block skipped. Consider a clearly reported skip/fail or ensuring the test environment provides the compiler.
- **Unbounded log line read:** `OllamaProcessRunner.kt:47-63` uses `BufferedReader.readLine()`; the ring buffer is bounded, but a pathologically long line without newline is not. Minor robustness issue.
- **Test gaps:** no service test for dead-owned crash pruning (`pruneDeadOwnedIfIdleLocked`), timeout tree cleanup test checks only the root (`OllamaProcessServiceTest.kt:423-443` does not attach a child), and dispose listener-cleanup test removes the listener itself first (`:763-780`).
- **Dead constant:** `OnboardingWizard.kt:122-124` `OnboardingProgressDefaults` is now unused.
- **ProviderRemovalNotifier / `project.getService`:** not an issue in scope. `ProviderRemovalNotifier.kt:26-29` already falls back to `ApplicationManager.getApplication().getService(TranslationSettingsService::class.java)`, so keeping `project.getService` first is harmless. `OllamaProcessService` correctly uses app-level `service<TranslationSettingsService>()`.
- **Verified sound areas:** live-handle-only ownership/external protection; bounded tree termination; waiter-independent cancellation; dispose stop policy direct read + cached fallback; settings defaults/trim/additive old-XML load; settings UI state precedence, remote Stop, displayed URL/path Start override; tool-window preflight extracted helper + test (`ToolWindowPreflightGateTest.kt`); mock E2E contract is 12 testcases (4 scenario + 1 mock contract + 7 mock-only) and real remains 4 in `build.gradle.kts:22-31,197-206` and `check_ui_test_results.js:31-83`; bundle copy and negative E2E assertion updated consistently.