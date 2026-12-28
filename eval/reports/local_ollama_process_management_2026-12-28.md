# Local Ollama Process Management — Implementation and Verification (2026-12-28)

Plan: `eval/plans/2026-12-27-local-ollama-process-management.md`
Branch: `feature/local-ollama-management` (from `75362212`)

> STATUS: implementation and verification complete on the Windows dev host (2026-12-28).

## Scope implemented

- **Core package** (`src/main/kotlin/de/aarondietz/localizepipe/ollama/`):
  - `OllamaEndpoint`: managed endpoints are literal `http://127.0.0.1:<port>` or
    `http://[::1]:<port>` with explicit port, plain HTTP, no credentials/query/fragment/path; display
    normalization and message redaction (`sanitizeForMessage` strips userinfo/query/fragment).
  - `OllamaBinaryLocator`: configured absolute executable first, then PATH/standard install paths;
    surrounding quotes and Windows `.cmd`/`.bat` wrappers rejected with actionable text; no shell,
    no network, no downloads.
  - `OllamaEndpointProbe`: bounded raw-socket TCP connect + raw HTTP/1.1 `GET /api/version`
    (3500 ms connect, 2000 ms read, 3000 ms absolute deadline, 8 KiB headers / 16 KiB body);
    classifications `OllamaVersion`, `ConnectionRefused`, `ConnectTimeout`, `Unreachable`,
    `ListeningUnrecognized`.
  - `OllamaProcessRunner` + `SystemOllamaProcessRunner`: direct executable spawn (`serve`) with
    `OLLAMA_HOST` derived from the parsed endpoint, capped log ring buffer, bounded log line reader
    (`BoundedLineReader`, 8 KiB chunks), bounded graceful-then-force descendant tree termination.
  - `OllamaProcessService` (app-level `@Service`, `OllamaProcessControl`): live-handle-only ownership,
    probe-first spawn (external daemons never signalled), single-flight serialized starts keyed by
    endpoint + executable override, waiter-independent background start, explicit Stop killing an
    in-progress start/tree and any owned handle (including after cancellation races), bounded
    early-exit/timeout cleanup, snapshot/listener API, dispose honoring `ollamaStopOwnedOnExit`
    read directly with cached fallback. No PID files, no adoption across sessions.
  - `OllamaOperationGate`: auto-start triggers only for user-initiated operations; disabled
    auto-start skips without resolving a starter; manual Start bypasses the opt-in flag but still
    requires a managed endpoint; shared sanitized `startFailureMessage` prefixing once.
- **Settings**: `ollamaAutoStartEnabled` (default false), `ollamaExecutablePath` (default blank,
  trimmed), `ollamaStopOwnedOnExit` (default true) are additive state keys. Advanced ▸ Connection
  adds auto-start checkbox, executable path field, stop-owned-on-exit checkbox, status, hint,
  Start/Stop buttons. Status/button rules and Start/Stop use displayed URL/path without Apply on
  background threads; passive refresh never starts; Settings Test gate runs off EDT with snapshot
  values; Models Download/Remove gates (version check moved off EDT; Remove gate before delete).
- **Onboarding**: Prerequisites offers auto-start opt-in under Local, disabled with note for
  non-local endpoints, seeded on page entry (Back/Continue discards uncommitted edits), committed on
  Continue. Start Ollama button appears when the endpoint is local and no version answers at all
  (including executable missing; click shows actionable error while install guidance remains).
  Updated `onboarding.target.notAnswering` copy and wrapped status/button layout so buttons are not
  clipped. Startup auto-open suppresses auto-start on its initial TARGET/VERIFY entry only.
  Verify uses per-run cancellation, cancels on leave/dispose, sanitizes failure messages, and
  restores passed state/Run after a cancelled re-run.
- **Tool-window controller**: background translation preflight gates through
  `ensureOllamaBeforeTranslation` (skips when auto-start disabled; redacted/bounded failure message;
  preserves existing busy/status/cancel flow); injectable starter seam.
- **Models panel**: gate wiring in background Download/Remove tasks; failure row text
  `failed — Could not start Ollama: …`; existing version/removal behavior preserved.
- **Documentation**: `README.md` updated for Ollama-only setup and process-management defaults;
  `doc/OLLAMA_PROCESS_MANAGEMENT.md` added.
- **Tests**:
  - Core unit suites: `OllamaEndpointTest`, `OllamaBinaryLocatorTest`, `OllamaEndpointProbeTest`,
    `OllamaProcessRunnerTest`, `OllamaProcessServiceTest`, `OllamaOperationGateTest`,
    `ToolWindowPreflightGateTest`.
  - Settings/UI unit tests: `OllamaProcessSettingsStoreTest`, `SettingsProcessManagementTest`,
    `SettingsModelsProcessGateTest`, `OnboardingProcessManagementTest`,
    `WizardPageRenderTest` process-control render assertion; existing settings tests updated to
    inject fake process control.
  - New mock E2E: `OllamaProcessManagementMockE2ETest` (registered in `build.gradle.kts`
    `mockOnlyE2eClasses` and `eval/scripts/check_ui_test_results.js` `MOCK_ONLY_TESTCASES`; mock
    contract now 12 testcases, real stays 4). Covers first-run opt-in default/visibility,
    persistence of all three controls, missing-executable actionable failure, onboarding explicit
    Start failure + retained install guidance, real owned-process lifecycle against a deterministic
    fake executable (C# TCP stub on Windows, shell+node stub elsewhere; fails loudly if toolchain
    missing), onboarding auto-start, stop-on-exit on IDE exit. Seven new screenshots:
    `onboarding-process-opt-in`, `onboarding-process-start-failure`,
    `onboarding-process-auto-started`, `settings-process-missing-executable`,
    `settings-process-start-failure`, `settings-process-owned-running`,
    `settings-process-owned-stopped`.
  - Updated `OnboardingNegativePathsMockE2ETest`: new copy assertions normalized for wrapped text;
    Windows dev-desktop foreground focus uses Not now button instead of synthetic Escape; Linux CI
    still requires Escape.
  - Updated `ToolWindowActionsFailureAndCancelMockE2ETest`: waits for the controller's 700 ms
    debounced VFS rescan to settle after the external-edit fixture write, so it cannot overwrite the
    transient model-gap block message on slower 2026.3.2 startup; assertions are unchanged.
  - Opt-in real smoke: `RealOllamaProcessSmokeTest` skipped in hermetic runs; enabled by
    `LOCALIZEPIPE_REAL_OLLAMA_SMOKE=owned|external`.

## Phase 0 (2026-12-28, Windows, Java 25.0.4.1)

- Closed loopback 127.0.0.1:11434 raw connect refused in **13 ms**; localhost refused in **8 ms**;
  `::1` refused in **10 ms**.
- `OLLAMA_HOST=127.0.0.1:11434` binds IPv4 loopback only, `GET /api/version` answered
  `{"version":"0.40.7"}`; `::1` refused.
- `OLLAMA_HOST=localhost:11434` bound IPv6 `[::1]` only on this host; not managed (no DNS).
- `OLLAMA_HOST=[::1]:11434` binds IPv6 loopback and answers when Host header is bracketed;
  unbracketed IPv6 Host header timed out (~2015 ms, bytes=0). Unsupported/unbracketed Host handles
  classified safely.
- Leftover probe Ollama processes killed; ports free.

## Review trail

- Plan review 1: NEEDS WORK (1 P0 probe timeout + 6 P1) — folded.
- Plan review 2: SOUND WITH MINOR NOTES — folded.
- Implementation review 1: NEEDS WORK — 2 P1 (probe-before-locator when external answers with
  executable missing; Stop must still terminate an already-owned process after joining a
  cancelled/reuse-probe job), 6 P2 (cleanup-stop mapping, single-flight override key, TargetPage
  re-seed on re-entry, VerifyPage leave cancellation, model gate tests, startup wizard/render
  tests, doc/redaction wording), P3 notes. All P1/P2 addressed; report saved at
  `eval/reports/local_ollama_process_management_impl_review_1_flash_max_2026-12-28.md`.
- Implementation review 2: NEEDS WORK — 0 P1; one P2 residual (VerifyPage generic failure message
  could echo credential-bearing URL) plus P3 notes (Run button stuck after cancelled re-run,
  Settings checker seam null fallthrough, doc wording, test notes). Fixed and covered by
  `testVerifyFailureMessageSanitizesCredentialsFromTranslationError`,
  `testPassedVerifyReentryRestoresRunButtonAfterCancelledRerun`, explicit seam null handling, and
  doc wording corrections. Report saved at
  `eval/reports/local_ollama_process_management_impl_review_2_flash_max_2026-12-28.md`.
- Implementation review 3: **SOUND WITH MINOR NOTES** — no P1/P2 blockers; verified VerifyPage
  sanitization/Run recovery, seam null handling, E2E activation fix and smoke-test safety. Minor
  notes folded (seam-returning-null test, Start-button doc wording, redaction-scope doc wording,
  E2E KDoc/stale message, smoke-test pid/descendant assertions). Report saved at
  `eval/reports/local_ollama_process_management_impl_review_3_flash_max_2026-12-28.md`.
- Delta review 4 (post-review3 changes, final report and gates): **SOUND WITH MINOR NOTES** —
  no P1/P2 blockers; confirmed doc wording, seam-null test presence, smoke cleanup, ToolWindowActions
  settle wait (assertions unchanged), and all report claims against disk logs/XML/reports. P3 notes
  folded into report accuracy (log attribution, v1 wording, per-log click-warn wording, mock E2E
  source edit timestamps); seam-null test remains valid for the seam-call assertion but has weak
  no-fallback discrimination (closed 11434 would also return null), and dead nullable fallback
  branches remain in the mock E2E helper (both harmless, documented). Report saved at
  `eval/reports/local_ollama_process_management_impl_review_4_delta_flash_max_2026-12-28.md`.

## Automated verification

| Gate | Result |
| --- | --- |
| Final compile + unit suite (`test --rerun-tasks --no-configuration-cache compileTestUiKotlin compileTestUiCurrentKotlin`) | **PASS** — BUILD SUCCESSFUL 1m16s (`unit_final.log`); 95 suites, 732 tests, 0 failures, 0 errors, 7 skipped (the 7th skip is opt-in `RealOllamaProcessSmokeTest`; other 6 pre-existing/skipped tests). `SettingsModelsProcessGateTest` 6, `OnboardingProcessManagementTest` 17, `OllamaProcessServiceTest` 40. |
| Mock E2E 2026.1 (`testUi --rerun-tasks --no-configuration-cache`) | **PASS** — full `e2e_full261_v3` BUILD SUCCESSFUL 22m30s, 12/12 testcases, 24 screenshots; `OllamaProcessManagementMockE2ETest` re-run after activation-title fix (`e2e_ollama_final`, 2m51s); after the later shared `ToolWindowActions` wait edit, that test was re-run on 2026.1 (`e2e_261_tw_retry`, 2m55s, pass) and its XML merged. The `OllamaProcessManagementMockE2ETest` and `OnboardingNegativePathsMockE2ETest` XMLs from the 04:14–04:17 full run predate the 04:32 KDoc/wait-message-only source edits (no behavioral change; both re-ran on 2026.3.2 and toolwindow retried on 2026.1). Gate: `check_ui_test_results.js build/test-results/testUi --mode mock --screenshots build/reports/ui-test-screenshots/testUi --since-file build/tmp/e2e_full261_v3_marker` → **passed** (12 testcases / 12 suites, zero skipped/failed/errored, zero activation/crop-fallback lines). |
| Mock E2E 2026.3.2 (`testUiCurrent --rerun-tasks --no-configuration-cache`) | **PASS (with disclosed race fix + isolated rerun)** — first full attempt `e2e_full263_v1` never completed: `EmptyProjectLifecycleMockE2E` hit a 10m56s `WaitForException` at `EmptyProjectLifecycleMockE2ETest.kt:115` behind fresh-config trial/license promotion UI and the run was killed (test-executor exit -1); isolated `EmptyProjectLifecycleMockE2E` then passed (`e2e_263_empty_only`, 3m11s). Full `e2e_full263_v2` BUILD FAILED in 22m18s with 11/12 passing; only `ToolWindowActionsFailureAndCancelMockE2ETest` failed at its missing-model block message because the controller's debounced VFS rescan overwrote the transient blocked message within milliseconds (full-run raw log `…_1798429999552.log`: `Translation blocked: …` at 04:52:12.250, rescan started 12.256; the same race recurred in isolated intermediate retry `e2e_263_tw_retry.log` at 04:58:40.845 → 40.948, which also failed). After adding the settle wait in the test (no product change, assertions unchanged), isolated `e2e_263_tw_retry2` passed in 2m35s; merged XML + gate passed (12 testcases / 12 suites, zero skipped/failed/errored, zero activation/crop-fallback lines). `OllamaProcessManagementMockE2ETest` passed in the full 2026.3.2 run. A single uninterrupted 12/12 final-source run on 2026.3.2 was not repeated; the merged evidence is full-run 11/12 + isolated final-source retest for the one changed test. |
| Real E2E 2026.1 (`testUi -Pe2eOllama=real --rerun-tasks --no-configuration-cache`) | **PASS** — `real261_run1` BUILD SUCCESSFUL 9m04s; 4/4 testcases, 10 screenshots, zero skipped/failed/errored; `check_ui_test_results.js build/test-results/testUiRealOllama --mode real --screenshots build/reports/ui-test-screenshots/testUiRealOllama --since-file build/tmp/real261_marker` → **passed**; `audit_ui_ide_logs.js` 4 raw logs, SEVERE=0, ERROR=0, `benign_click_warn=1` in each of the 4 logs (4 total); `/api/ps` before/after empty. |
| Real E2E 2026.3.2 (`testUiCurrent -Pe2eOllama=real --rerun-tasks --no-configuration-cache`) | **PASS** — `real263_run1` BUILD SUCCESSFUL 8m41s; 4/4 testcases, 10 screenshots, zero skipped/failed/errored; gate `--mode real` **passed**; `audit_ui_ide_logs.js` 4 raw logs, SEVERE=0, ERROR=0, `benign_click_warn=0` in each of the 4 logs; `/api/ps` before/after empty. |
| Cached plugin verifier (`verifyPluginProjectConfiguration` + cached 2026.1/2026.3.2 `verifyPlugin`) | **PASS** — `verify_cached` BUILD SUCCESSFUL 4m10s with a temporary init script restricting `verifyPlugin.ides` to cached `out/ide-tests/cache/builds/IU-261.22158.277` and `IU-263.9005.84` (no downloads). Verifier 1.411: IU-261.22158.277 **Compatible** (119.9 s), IU-263.9005.84 **Compatible** (225.3 s); report HTML under `build/reports/pluginVerifier/`. `verifyPluginProjectConfiguration` succeeded with only the pre-existing `since-build='253'` vs target `261` warning. |
| Hermetic check (real Ollama stopped; no spawn/port leak) | **PASS** — final unit suite and cached verifier ran with no `ollama` process running; after the owned smoke, `Get-Process ollama*` returned none and ports 11434/11455/11456/11457 had no LISTEN sockets. Mock E2E runs use `MockOllamaServer` binding 127.0.0.1:11434 and the deterministic fake executable; no real `ollama` process was spawned or left behind. |

## Real local Ollama smoke (Windows dev machine, visible consoles)

Host executable: `C:\Users\admin\AppData\Local\Programs\Ollama\ollama.exe`, version `0.40.7`
(`/api/version` returned `{"version":"0.40.7"}`). All Gradle smoke runs used the visible titled
console launcher (`build/tmp/launch_visible_gradle.ps1`); the external daemon ran from
`build/tmp/run_ollama_visible.bat` in a visible titled command window and was stopped with its
process/window after real E2E.

- **External preservation (`smoke_external`, 25 s Gradle, test time 0.256 s, pass; skipped=0):**
  started external `ollama serve` visibly; `startManually` returned `Available(external=true,
  startedByUs=false)`, snapshot state `RUNNING_EXTERNAL` with `ownedPid=null`; `stopOwned()`
  returned false and left the daemon answering; `ensureRunning` reused it; `dispose()` left it
  answering (`/api/version` still returned 0.40.7). Then the visible external process was stopped;
  no listener remained on 11434 (only TIME_WAIT sockets initially; connection failed without
  listener).
- **Owned lifecycle (`smoke_owned`, 38 s Gradle, test time 17.425 s, pass; skipped=0):**
  default-off `OllamaOperationGate.ensureAvailable(autoStartEnabled=false,
  trigger=MODELS_DOWNLOAD)` returned `Skipped` without resolving a starter and spawned nothing
  (`/api/version` null). `ensureRunning` spawns and owns the daemon (`RUNNING_OWNED`, live owned
  PID, `/api/version` and `/api/ps` both answered); second `ensureRunning` reused the same PID;
  `stopOwned()` terminated the process and captured descendants, port stopped answering, state
  `STOPPED`, `ownedPid=null`, second Stop no-op. Custom port `http://127.0.0.1:11455` started and
  stopped with the same contract. `ollamaStopOwnedOnExit=false`: `dispose()` left the owned daemon
  alive for manual cleanup, then it was killed and port cleared. `ollamaStopOwnedOnExit=true`:
  `dispose()` killed the owned process and port became closed. After the smoke: no `ollama*`
  process and no LISTEN on 11434/11455/11456/11457.
- **Console/log observation:** owned spawns used direct executable launch with no extra visible
  console window from the service; daemon log capture is bounded (ring buffer + 8 KiB line cap).
- **Limitation honestly recorded:** the real executable was exercised at service level by the two
  opt-in smoke runs; UI Start/Stop/auto-start/stop-on-exit click-through used the deterministic C#
  fake executable in `OllamaProcessManagementMockE2ETest` (real OS processes owned/stopped by the
  product), while real E2E exercised the external real 0.40.7 daemon. No manual interactive
  RunIDE click-through with the real binary was performed in this session, and the Linux Docker
  stub smoke (`lp-xtest2`) was not run on this Windows host (Linux process runner and fake path are
  covered by unit/mock E2E design and hosted CI).

## Verifier scope and deferred targets (operator-approved)

- In scope: `verifyPluginProjectConfiguration` plus cached `2026.1` and `2026.3.2` verifier only.
- Explicitly deferred/unrun (recorded residual risk): 2025.3.2, 2026.2, 2026.3 final if distinct,
  Android Studio 2026.2.2.1, `recommended()` IDE downloads.
- Final verifier outcome: **Compatible** on both cached targets (2026.1 and 2026.3.2) with no
  plugin problems reported; configuration check only the pre-existing since-build 253 vs 261
  warning. Deferred targets above remain explicitly unverified by decision.

## Residual risks and limitations

- macOS real process smoke/UI automation remains unverified; locator/path assumptions covered by
  pure tests only. Linux process execution path is implemented and exercised by the mock E2E's
  shell/node fake on hosted CI when run; local Windows gates used the C# fake.
- Real local smoke covers installed Ollama 0.40.7 on Windows only; other installed versions/layouts
  are not verified.
- Windows developer-desktop OS foreground focus can swallow synthetic Escape in the existing
  onboarding negative E2E; locally that one confirmation uses the equivalent Not now button, while
  the Linux CI job retains the Escape-key requirement.
- Owned-process lifecycle in E2E uses a deterministic fake executable rather than the host Ollama
  binary; real binary process behavior is covered by the opt-in real smoke test (service level) and
  real-mode scenario E2E covers external Ollama. No manual interactive RunIDE real-binary click-through
  or Linux Docker stub smoke was performed.
- ToolWindowActions E2E on 2026.3.2 needed a test-only settle wait for the controller's debounced
  VFS rescan; after that edit the full suite was not repeated end-to-end (full run 11/12 + isolated
  retest pass merged for the gate).
- Verifier matrix outside cached 2026.1/2026.3.2 is deliberately unrun per operator decision.

## Cross-platform CI addendum (2026-12-28, after review 4)

- **New workflow** `.github/workflows/ollama-cross-platform.yml` (commit `6e20c0bd`, macOS label
  adjusted in `b21ded5c`): runs on `ubuntu-latest`, `windows-latest`, and `macos-15-intel`
  (standard Intel x64 macOS runner) with Java 21 and Node 22, no Ollama installation, no model
  pull, and no tensors. It runs the Ollama package/settings/onboarding suites plus the new
  `OllamaPlatformProcessSmokeTest` with `LOCALIZEPIPE_OLLAMA_PLATFORM_SMOKE=1`.
- **`OllamaPlatformProcessSmokeTest`** (skipped in hermetic unit runs; enabled only by env): builds a
  fake daemon at runtime (C# executable via .NET Framework `csc.exe` on Windows; executable
  shell+Node HTTP server on Linux/macOS), then exercises real OS process behavior through
  `SystemOllamaProcessRunner` and `OllamaProcessService`: actual locator handling of the configured
  path (including Windows `.cmd` rejection and Unix executable-bit rejection), owned start,
  `/api/version` and empty `/api/ps`, reuse with one PID, Stop + descendant/port checks,
  stop-on-exit true/false dispose behavior, and external-daemon preservation. It never starts
  Ollama and uses no tensors.
- **CI evidence:** run `52258079872` (commit `b21ded5c`) **success** on all three runners. Each job
  reported 12 test suites, 124 tests, 0 failures, 0 errors, 0 skipped. `OllamaPlatformProcessSmokeTest`
  times: Ubuntu 0.794 s, Windows 2.339 s, macOS 15 Intel 4.018 s (macOS clean build took longer due
  to first-run dependency resolution; job timeout 45 min). Local Windows run: same 124 tests pass;
  local full hermetic unit suite after adding the test: 96 suites / 733 tests / 0 failures /
  0 errors / 8 skipped (the new opt-in platform smoke plus the 7 previous skips).
- **Runner note:** initial run `52255565215` passed Ubuntu and Windows but its `macos-latest` job
  was cancelled after ~15 min queue time ("not acquired by Runner of type hosted"; macOS arm64
  capacity notice). Switching to `macos-15-intel` acquired a runner and passed.
- **UI E2E follow-up:** branch pushes triggered the existing Linux mock UI E2E. The 2026.3.2 job's
  tests passed but the raw IDE log audit failed on narrow IntelliJ platform diagnostics:
  `UnindexedFilesScanner` `ClosedStorageException` (`MMappedFileStorage.asClosedStorageException`)
  shutdown variant (commit `b21ded5c`); the bundled Database Tools
  `CodeStyleSettingsServiceImpl$2` slow EDT extension-point listener notice (commit `bc71b324`);
  and the 2026.3.2 `SshEelMrfsBackend` extension-load failure during Gradle daemon-registry access
  (`MultiRoutingFileSystemProvider` / `PersistentDaemonRegistry.removeStopEvents`). All are
  tolerated only with exact class/stack/plugin markers in `eval/scripts/audit_ui_ide_logs.js`, and
  all three retained failed-run log sets pass the audit locally. On 2026.1, the new
  `OllamaProcessManagementMockE2ETest` once lost the physical Settings toolbar click on Linux CI
  after leaving onboarding (`Settings controls appear` timeout); an explicit
  `activateWindow(activeProjectName, force = true)` before that click now matches the rest of the
  suite. The fresh UI E2E run `52268024548` on commit `398ea5e1` then passed both targets
  (2026.1 and 2026.3.2), including XML/screenshot gates, OCR sanity, and raw IDE log audits; the
  cross-platform Ollama matrix remains green from run `52258079872`.

## Files changed / commit

- Product: `src/main/kotlin/de/aarondietz/localizepipe/ollama/*` (6 new files),
  `settings/{TranslationSettingsService,SettingsModelsPanel,LocalizePipeSettingsConfigurable}.kt`,
  `ui/onboarding/OnboardingWizard.kt`, `ui/toolwindow/LocalizePipeToolWindowController.kt`,
  `src/main/resources/messages/LocalizePipeBundle.properties`.
- Tests: `src/test/kotlin/.../ollama/{OllamaEndpointTest,OllamaBinaryLocatorTest,OllamaEndpointProbeTest,OllamaProcessRunnerTest,OllamaProcessServiceTest,OllamaOperationGateTest,RealOllamaProcessSmokeTest}.kt`,
  `testing/FakeOllamaProcessControl.kt`,
  `settings/{OllamaProcessSettingsStoreTest,SettingsProcessManagementTest,SettingsModelsProcessGateTest,OllamaKeepAliveSettingsTest,SettingsPanelRenderTest,SourceOrderSyncSettingsTest,TranslationPreflightSettingsTest,SettingsTestTranslationModelResolutionTest}.kt`,
  `ui/onboarding/{OnboardingProcessManagementTest,WizardPageRenderTest}.kt`,
  `src/testUiShared/kotlin/.../e2e/{OllamaProcessManagementMockE2ETest,OnboardingNegativePathsMockE2ETest,ToolWindowActionsFailureAndCancelMockE2ETest,BaseUiTest}.kt` (plus test-only edits already tracked in existing files).
- Build/CI contract: `build.gradle.kts`, `eval/scripts/check_ui_test_results.js`, `README.md`,
  `doc/OLLAMA_PROCESS_MANAGEMENT.md`.
- Reports/plans: `eval/plans/2026-12-27-local-ollama-process-management.md`,
  `eval/reports/local-ollama_process_plan_review{1,2}_flash_max_2026-12-27.md`,
  `eval/reports/local_ollama_process_management{,_impl_review_1_flash_max,_impl_review_2_flash_max,_impl_review_3_flash_max,_impl_review_4_delta_flash_max}_2026-12-28.md`.
- MCP plan/reviews remain uncommitted and unstarted on purpose.
- Branch: `feature/local-ollama-management` (from `75362212`). Feature commit created after
  verification and pushed to origin; exact SHA is shown in the final handoff/git log.

### Final PR #1 CI verification (commit `8e5d0f49`)

- PR #1 (`[DO NOT MERGE] Add local Ollama process management`) was opened against `main` only
  for CI validation because this branch is stacked on earlier unmerged work; it remains open and
  unmerged.
- **Ollama Real Binary Tests (PR)** run `52297886852` **passed** on `ubuntu-latest`,
  `windows-latest`, and `macos-26` (Apple Silicon). The workflow is PR-only (non-draft PR to
  `main` matching Ollama paths) plus manual dispatch; it downloads the official checksum-verified
  Ollama 0.40.7 binary, verifies the archive SHA256, installs no models/tensors, and verifies the
  owned-process smoke actually executed (`skipped="0"`). Windows and Linux installs use
  `eval/scripts/install_ollama_ci.ps1` / `.sh`; macOS uses arm64 `ollama-darwin.tgz`.
- **Ollama Cross-Platform Tests** run `52297886839` **passed** on all three runners after rerunning
  the capacity-cancelled `macos-26` job: each 12 suites / 124 tests / 0 failures / 0 errors /
  0 skipped; `OllamaPlatformProcessSmokeTest` passed on Arm64 macOS (`3.119 s`).
- **UI E2E Tests** run `52297886804` **passed** on both IDE targets: IDE 2026.1 (29m18s) and
  IDE 2026.3.2 (24m44s), including XML/screenshot gates, OCR, and raw IDE log audits.
- Fixes found during verification:
  - `828ce363` — notify start listeners before releasing waiters in `OllamaProcessService`,
    eliminating a Windows CI flake where a late listener callback could race a removed listener.
  - `8e5d0f49` — make `install_ollama_ci.sh` register an absolute binary directory on
    `GITHUB_PATH`; the relative path worked locally but not for Gradle workers on Ubuntu/macOS.
- All PR checks on commit `8e5d0f49` are green (`gh pr checks 1`: 8/8 pass); no checks were
  weakened to get there.
