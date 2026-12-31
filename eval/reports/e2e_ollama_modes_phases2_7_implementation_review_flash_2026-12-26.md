# Independent Implementation Review — E2E Ollama Modes, Phases 2–7

- Repo: `C:\git\LocalizePipe-2026-10-29`
- Branch: `feature/e2e-ui-testing` (HEAD `ea3c73dd`, uncommitted working tree)
- Review date: 2026-12-26
- Mode: read-only inspection and independent re-execution of read-only evidence gates (no files modified, no commit/stage)
- Reviewer: `opencode-go/deepseek-v4.1-flash:high` (single independent reviewer)
- Authoritative inputs read: `eval/plans/2026-12-26-e2e-ollama-modes.md` (§6 gates, §9 Phases 2–7), `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md`, `eval/reports/e2e_ollama_modes_implementation_2026-12-26.md`, `eval/reports/e2e_ui_platform_validation_decisions_2026-12-26.md`, `eval/reports/e2e_artifacts_2026-12-26/phase2_7_freeze_*`, current `git diff`/`git status`, production diffs, all `src/testUiShared` E2E sources, target adapters, Gradle/CI wiring, and the three eval guard scripts.

## 1. Overall verdict

### **NOT SOUND** — only because substantial plan items and some evidence/gate integrity issues remain; the implemented subset itself is well-evidenced and its final runs are genuinely green.

- **No P0 blocker found.** I found no fabricated final result, no failing final gate, no unsafe real-Ollama behavior in the recorded runs, and no production regression introduced by the Phase 2–7 fixes.
- **Final gate claims for the implemented subset are accurate and independently reproducible** (details in §3): unit suite currently parses to **607 tests / 83 suites / 0 failures / 0 errors / 6 skipped**; mock freezes have **11/11 testcases each, 17 screenshots, 10 raw logs**; real freezes have **4/4 testcases each, 10 screenshots, 4 raw logs**; guards pass in mode and fail cross-mode; frozen-source chronology is sound; real preflight/cleanup/validation JSON/system-out matches the report; no activation/crop fallback lines exist in the final `gradle.log`/system-out diagnostics.
- **However**, the report's top-level claim of a "full implementation of all phases" (`eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:3-5`) is not substantiated for a long list of explicit Phase 3/4/5 bullets, the authoritative XML-guard validation transcript is stale at the old 5-testcase/45-minute-workflow state, and the Phase 6 automation does not actually gate window activation, screenshot cropping, or the new mock screenshot count. These are P1 items for acceptance of the "Phases 2–7 in full" deliverable, even though they do not invalidate the final run snapshots that do exist.

## 2. Findings

### P1 — Major

#### P1-1. Substantial Phase 3–5 plan bullets are absent or only partially tested, and the report does not disclose them as boundaries
**Where:** `eval/plans/2026-12-26-e2e-ollama-modes.md:761-782` (Phase 3), `:786-816` (Phase 4), `:820-844` (Phase 5); report `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:3-5`, `:21-94`, `:233-242`; current tests under `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/`.

The implementation covers a meaningful subset (old-version prerequisite, Copy, Check again recovery, corrupt/partial tags, pull failure/retry, Verify failure/malformed/sanity/manual Run, locale invalid/zero-match/multi-select/Back, generation/empty/missing-model/unreachable Settings failures, keep-alive/source-order/Apply-Cancel/Remove-Download, tool-window actions/cancel/error/offline recovery, rich multi-root/malformed/legacy folders, empty-project restart, locale determinism, watchdog). But the following explicit plan items have **no E2E test and no explicit deferral** in the report's boundaries:

- **Phase 3:** Onboarding prerequisites unreachable/connection-refused and timeout (`plan:761-763`); Onboarding Verify cancellation (`plan:767-768`); `/api/pull` cancellation/abort (`plan:778`); Settings Test timeout and unsupported target (`plan:772-773`); tool-window scan errors, source-changed/identical statuses, partial write failure/read-only files (`plan:774-776`); rescan/cancel interactions (`plan:777`); window-close/X vs Not now and Escape behavior (`plan:780`); model page disk/VRAM warning states (`plan:765`; only machine summary text is asserted at `OnboardingNegativePathsMockE2ETest.kt:74-77`).
- **Phase 4:** actual commit-dialog/pre-flight flow (`plan:805`; only the checkbox is toggled at `SettingsFailureAndPersistenceMockE2ETest.kt:112,226,241`); language steering append/overwrite (`plan:806`); routing-mode changes on Mode page/Settings including heavy/specific-model persisted effects (`plan:807-808`); locale folder migration UI flows (`plan:806`); `localeWarningButton` / "Review in Languages" warning panel (`plan:794-795`; only the toolbar action is clicked); `OpenLocalizePipeIntentionAction` editor intention and registered `LocalizePipe.FinishSetup` action path (`plan:798-799`; the test explicitly substitutes a toolbar click at `SettingsTestTranslationAndReopenSetupE2ETest.kt:107-109`); Delete Translation preselection and full Languages add/remove/edit flows (`plan:792-793`; `ToolWindowActionsFailureAndCancelMockE2ETest.kt:151-169` only cancels/deletes); Models panel refresh (`plan:815-816`).
- **Phase 5:** multiple target locales, existing translations across many files, and source-locale changes (`plan:825-826`; Rich test only targets `de`); duplicate-key post-translation assertion (`RichProjectLocaleMockE2ETest.kt:53-54,80` inserts duplicates but never asserts their post-translation preservation); read-only/unwritable files, concurrent edits, and rollback/integrity (`plan:832-833`); first-incomplete-page resume and completed-run Finish setup restart (`plan:837`); reopening a previously configured project from scratch **without** auto-opening onboarding (`plan:838-839`) — in fact `ToolWindowTranslateE2ETest.kt:31`, `SettingsFailureAndPersistenceMockE2ETest.kt:34`, and `ToolWindowActionsFailureAndCancelMockE2ETest.kt:30` call `dismissAutoOnboarding` despite seeded project settings, so suppression is not asserted; multi-project/simultaneous projects, stale setup-hint check (`plan:840-841`); `ProviderRemovalNotifier` startup path/one-time behavior (`plan:843-844`).

The report's boundaries section (`report:233-242`) only mentions hosted CI, mock-only negative tests, some numeric Settings/intention coverage, and serial execution. It does not disclose the omissions above.

**Recommended fix:** either implement the missing scenarios (priority: configured-project no-auto-onboarding, commit-dialog pre-flight flow, onboarding prerequisite unreachable/timeout, Verify/pull cancellation, read-only/concurrent edits, commit/steering/routing UI paths) or add an explicit per-item deferral list to the report/boundaries and change the status from "full implementation of all phases" to "partial implementation with listed deferrals." Re-run the affected gates if tests or production seams are added.

#### P1-2. The authoritative XML-guard validation transcript is stale and contradicts the current 11-mock/4-real manifest and CI workflow
**Where:** `eval/reports/e2e_xml_guard_validation.txt:2`, `:19-28`, `:84-90`, `:106`; current manifest/wiring `build.gradle.kts:22-30`, `:189-203`, `eval/scripts/check_ui_test_results.js:21-71`, `.github/workflows/ui-tests.yml:14`, `:63-91`; report claims `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:104-108`, `:149-150`.

The retained transcript still records:
- workflow `timeout= 45` and only 3 gate steps (no freshness marker, OCR, or raw-log audit), while the current workflow is `timeout-minutes: 75` and has marker/OCR/log steps;
- all positive mock guard runs as **5 testcases across 5 suite(s)** from Phase 1 artifacts `e2e_artifacts_2026-12-25/...` or `mock_*_run*`, and real cross-mode failures as "expected 5 testcases, found 4";
- no 11-testcase mock or 4-testcase real positive validation from the Phase 2–7 manifest.

The script itself is correct and I independently re-ran it: all four freeze mock results pass `--mode mock` (11 testcases/11 suites), both freeze real results pass `--mode real` (4/4), and cross-mode checks fail as expected. But the **retained validation record is pre-Phase-2–7** (mtime 2026-12-26 08:49, before the final 19:20/20:16 runs), so the plan's Gate 4/Phase 6 evidence record is not updated.

**Recommended fix:** regenerate `eval/reports/e2e_xml_guard_validation.txt` after freezing against the current script/workflow, including: mock 11/11, real 4/4, mock-as-real and real-as-mock failures, invalid mode, missing directory, injected failure, missing real testcase, a `--screenshots`/`--min-screenshots` positive+negative, a `--since-file` stale-marker negative, and the current YAML/workflow static summary.

#### P1-3. Phase 6 automation does not actually gate activation/crop safety or the expected mock screenshot count; the per-log activation counter in `audit_ui_ide_logs.js` scans the wrong artifact
**Where:** `eval/scripts/audit_ui_ide_logs.js:74-90`; `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/BaseUiTest.kt:393-415`, `:418-459`; `.github/workflows/ui-tests.yml:76-91`; `eval/scripts/check_ui_test_results.js:280-318`; report `:154-157`, `:197-198`, `:206-210`.

- `BaseUiTest.activateWindow` emits `[e2e] window activation did not confirm ...` to **test stderr** (`BaseUiTest.kt:414`), and `screenshot()` emits `[e2e] screenshot crop fallback ...` to **test stderr** (`BaseUiTest.kt:450-452`). These lines appear in JUnit XML `<system-err>` / Gradle output (confirmed: `gradle.log` in the final snapshots has zero such lines; the earlier `phase2_7_final_real_261_run1` had 12 lines = 4 activation failures), **not** in raw `idea.log`.
- `audit_ui_ide_logs.js:74-90` reads raw `idea.log` files under `raw_logs/` and counts `window activation did not confirm` there; that count is structurally always zero, and it never fails the audit even if non-zero (`only unexpectedSevere/error` gate at `:87-90`). Thus the script's `activation_failures=0` column is not evidence.
- `harness_audit.txt`'s separate `window_activation_failures` and `screenshot_crop_fallbacks` values are produced by an **ad-hoc script in `build/tmp/snapshot_run_2026_12_26.sh:39-40` that is not retained in `eval/` or run by CI**. The final freeze `gradle.log` values are genuinely 0, but there is no retained in-repo/CI gate that fails on a regression.
- `check_ui_test_results.js` only enforces `--min-screenshots 10` (CI `ui-tests.yml:80`) for a mock suite that now emits **17** screenshots, and it checks no expected screenshot names or crop dimensions beyond `>=200x200`. A regression dropping all 7 new-test screenshots would still pass the guard. The report's guard command (`report:159-161`) also uses `--min-screenshots 10`.

**Recommended fix:** (a) remove/repurpose the inert raw-log activation counter; scan JUnit XML `<system-err>` (or Gradle output) in a retained gate script for `window activation did not confirm` and `screenshot crop fallback`; (b) commit the snapshot/harness audit script into `eval/scripts/` and run the activation/crop checks on Windows or explicitly document them as Windows-local-only evidence with a non-CI gate label; (c) for mock mode enforce `--min-screenshots 17` (or exact expected screenshot name set) and for real mode 10; optionally validate expected screenshot names and crop/frame dimensions.

### P2 — Minor / Nits

#### P2-1. Unit 607/83 result is true in `build/` but not archived; the retained `unit_full` snapshot says 606/83
**Where:** report `:139-144`; `eval/reports/e2e_artifacts_2026-12-26/unit_full/summary.txt` (606 tests / 83 suites), `unit_full/gradle.log` (06:16), vs `build/test-results/test/TEST-*.xml` (83 files, fresh 20:54) and `build/tmp/unit_final5.log` (607/83/0/0/6).
**Issue:** I independently parsed `build/test-results/test` and confirmed 607/83/0/0/6, and `build/test-results/test` timestamps are 20:54. But the report's stated evidence root is `eval/reports/e2e_artifacts_2026-12-26/phase2_7_freeze_*` and the only archived unit snapshot (`unit_full`) is the older 606 run. A reader inspecting `eval/reports/.../unit_full` gets a conflicting number, and `build/` is ephemeral.
**Fix:** copy the fresh 607 run XMLs/summary/log into a new snapshot (e.g. `unit_full_phases2_7`) and reference it in the report.

#### P2-2. Watchdog scheduled executor leaks if an exception occurs before the `try/finally`
**Where:** `BaseUiTest.kt:93-120` creates `watchdog` and schedules a 900 s `Runtime.halt(124)`; `:197-198` calls `context.runIdeWithDriver()` **before** `try`; `:216-264` `finally` calls `watchdog.shutdownNow()`.
**Issue:** If `Starter.newContext`, VM patch, `prepareContext`, config I/O, `PluginConfigurator.installPluginFromPath`, or `runIdeWithDriver()` throws, the `finally` is never entered and the daemon watchdog remains scheduled. In a multi-test gradle worker it can fire up to 15 minutes later and `halt(124)` the worker mid-suite, cascading a single setup failure into a worker crash. This is exactly the failure path watchdog hardening is meant to make clean.
**Fix:** move `try { ... } finally { watchdog.shutdownNow(); ... }` to cover all code after watchdog creation (or create watchdog just before `runIdeWithDriver()` and cancel in an outer `try/finally`).

#### P2-3. Real-mode transient busy-state waits are unconditional and can flake when the real model responds quickly
**Where:** `OnboardingWizardE2ETest.kt:98-104` (`Translating “Settings” into`), `ToolWindowTranslateE2ETest.kt:58-76` (`/4`, model-plan phase text), `SettingsTestTranslationAndReopenSetupE2ETest.kt:49-56` (`Testing translation in background`). All three run in real mode as well as mock mode.
**Issue:** Mock mode guarantees the transient state via the 1.5 s staged NDJSON stream. Real mode depends on a cold model load/prompt latency exceeding the 250 ms polling interval. A fast/cached real response could transition past the transient state before the first poll and fail a passing test after a fixed 10/15 s wait. The final real runs passed (cold loads took ~16 s), but the tests are timing-sensitive under a different model/runtime state.
**Fix:** gate the transient-state assertion to `profile.mode == MOCK` (or make the real assertion accept either the busy state or the already-completed success state; keep the strong transient assertion mock-only).

#### P2-4. Toolbar `Rescan` performs a synchronous recursive VFS refresh on the EDT
**Where:** `LocalizePipeToolWindowController.kt:180-195` called from `LocalizePipeSwingPanel.kt:743-745` (`actionPerformed` runs on the EDT); compare `LocalizePipeSettingsConfigurable.kt:692-702`, which does the same refresh inside a `Task.Backgroundable`.
**Issue:** `LocalFileSystem.refreshAndFindFileByPath(basePath)?.refresh(false, true)` with `asynchronous=false, recursive=true` blocks the calling thread while walking the project tree. On a large project/slow filesystem this can freeze the tool-window UI. The settings sync path is correctly off-EDT; the toolbar path is not.
**Fix:** schedule the refresh/scan via `Task.Backgroundable` (as the subsequent scan already does) or use an asynchronous VFS refresh plus a bounded wait before scanning, rather than blocking `actionPerformed`.

#### P2-5. `IdeFailureReportingProofTest` proves the override wiring, not an actual platform `SEVERE` propagating through Starter
**Where:** `IdeFailureReportingProofTest.kt:14-23`; `src/testUi/.../TargetIdeAdapter.kt:109-113`; `src/testUiCurrent/.../TargetIdeAdapter.kt:109-118`; plan `:848-850`.
**Issue:** The test directly invokes `di.direct.instance<CIServer>().reportTestFailure(...)`. It proves the DI binding/override throws an `AssertionError`, which is useful, but it does not produce a real IDE `SEVERE`/exception on either target and verify Starter's watcher routes it. The report wording (`report:111-112`) accurately says "override routes to JUnit failure"; the plan wording asked for an actual platform error.
**Fix:** either add a real minimal IDE-error injection path (e.g. an internal test hook that triggers a plugin `SEVERE`) and assert the test fails, or explicitly state this is a wiring-only proof and downgrade the plan item.

#### P2-6. Real cleanup unload path was never exercised by the final real runs; only tag-selection helpers are unit-tested
**Where:** `E2eOllamaProfile.kt:168-218`; report `:191-193`; final real `system_out_diagnostics.txt` cleanup lines all show `loadedBefore=[] unloaded=[] loadedAfter=[] failures=[]`.
**Issue:** Because the product correctly unloaded models itself, `ownedLoaded` was always empty in the final real runs. The branch that actually unloads test-owned tags, the 60 s polling loop, unexpected-model handling against a real `/api/ps`, and cleanup failure behavior were not exercised end-to-end. The plan Gate 3 asks to verify cleanup safety; the recorded evidence proves "nothing to unload", not "unload worked". `MockOllamaServerTest` covers only pure selection helpers (and the excluded fake preflight run path).
**Fix:** add a controlled real-mode or stub integration test that leaves a test-owned model loaded (e.g. bypass product unload or pre-load a required model only if operator-approved / in a stub test) and verifies unload/polling/unexpected-model reporting; or explicitly record this as an untested real-mode cleanup path in residual risks.

#### P2-7. Real preflight still has the Phase 1 malformed-nested-JSON exception and 30 s deadline overshoot edge cases
**Where:** `RealOllamaPreflight.kt:115-141` (`parseVersion`/`parseModelNames` call `.jsonPrimitive` without wrapping non-primitive types), `:229-241` (deadline checked only after each HTTP call; each call may take 10 s + 5 s connect).
**Issue:** A structurally malformed response such as `{"version":{}}` or `{"models":[{"name":{}}]}` throws a serialization `IllegalArgumentException` rather than `PreflightFailure`; it still fails closed before IDE launch, but the error is less actionable and not the promised type. The 30 s overall deadline can overshoot by up to one in-flight request per call. This is the Phase 1 review P2 #3 item and is not mentioned in the Phase 2–7 report's limitations/residual sections (though it does not affect the final real runs).
**Fix:** wrap nested `jsonPrimitive` extraction in `runCatching` and convert to `PreflightFailure`; enforce the deadline with a remaining-time budget before each request (or a bounded `Future`/cancel), and record the residual in the report.

#### P2-8. Snapshot directories do not retain run markers or the snapshot/harness script; timestamps are copy times, so freshness cannot be independently audited from the snapshot alone
**Where:** `eval/reports/e2e_artifacts_2026-12-26/phase2_7_freeze_*` (all XML/PNG mtimes are the copy time, e.g. 20:34:15 for both run files copied at once); `build/tmp/snapshot_run_2026_12_26.sh` (not under `eval/scripts/`); report `:159-161`.
**Issue:** The report says each run used a run-start marker and `--since-file`, but the marker files and script are only in `build/tmp` (ephemeral/ignored), and the snapshot copies reset mtimes. I verified run chronology from XML `timestamp` and `system_out` content (runs genuinely post-date the last source edit at 19:17:20), but the frozen snapshots do not carry the provenance needed to re-run the freshness assertion.
**Fix:** archive the per-run `.start` marker, the exact guard command/transcript, and `snapshot_run_2026_12_26.sh` into each snapshot or a shared `eval/scripts/` file; preserve mtimes (or record XML timestamps) in the snapshot README.

#### P2-9. Minor report/evidence wording and coverage nits
- `report:172-173` says "the earlier onboarding-negative suite’s platform-disposal lines are recorded with their classification", but the **final** `phase2_7_freeze_mock_261_run1/2` `OnboardingNegativePathsMockE2E` logs also contain 5 benign `SyncViewManager` SEVERE lines (`harness_audit.txt` shows `severe=5 unexpected_severe=0 benign_platform_shutdown=5`); the wording should say final 261 runs include the classified platform-disposal lines, not only an earlier suite.
- `report:200-202` says Prerequisites matched literal `Ollama 0.40.7 answering`, but final diagnostics do not print the actual matched sentence (only test pass implies it). Recommend logging the observed prerequisite sentence in `RealOllamaProfile.waitForPrerequisitesAnswering` as it does for models/validation, so the claim is directly in evidence.
- `eval/reports/e2e_ollama_modes_screenshot_audit.txt` remains the Phase 1 audit (10 shots, old snapshots), while Phase 2–7 mock snapshots have 17; the report does not claim it was updated, but it is a stale retained artifact next to the new evidence. Either regenerate or label it historical.
- `ToolWindowActionsFailureAndCancelMockE2ETest.kt:207-218` checks the failed row immediately after `Errors: 1`/not `Translating` and takes a screenshot; it does not explicitly wait for the scheduled post-translation rescan to settle and then re-assert the row remains `Error`, so it is not a tight proof of the specific merge fix (the retry later still passes, and Rich test covers persistent error rows after settle).
- `ToolWindowActionsFailureAndCancelMockE2ETest.kt:253-261` only asserts `!Status: Translating` plus a loosely matched explanatory string for the RunGate block fix; it does not assert the new `Status: Idle` state specifically.
- `SettingsFailureAndPersistenceMockE2ETest.kt:285-287` and `:240-241` assert settings persistence/requests but not the Settings UI numeric/timeout/retry/temperature controls (the report explicitly lists these as unit-only, so this is only a note that the Phase 4 "advanced controls" coverage remains non-E2E).
- `git status` lists `src/main/.../apply/StringsXmlSourceOrder.kt`, `src/main/.../apply/TranslationApplier.kt`, and `src/test/.../StringsXmlSourceOrderTest.kt` as modified, but `git diff`/`git hash-object` show **no content delta** (stat/line-ending cache only). This matches the report's "reverted" statement; no production change is present. I did not find any change in frozen paths (`RoutingMode.kt`, `src/generated`, `eval/dataset`, `eval/steering`).

## 3. Independent verification results (what I re-ran / checked)

All commands below were read-only; I did not edit files or stage changes.

1. **Unit suite claim** — parsed all 83 `build/test-results/test/TEST-*.xml` files on disk: **tests=607, failures=0, errors=0, skipped=6**; `build/tmp/unit_final5.log` shows `BUILD SUCCESSFUL in 1m`; XML mtimes are 2026-12-26 20:54 local. The Settings regression XML is present. (The archived `unit_full` snapshot is the older 606 run; see P2-1.)
2. **Mock freeze snapshots** — independently ran `node eval/scripts/check_ui_test_results.js <results> --mode mock --screenshots <screenshots> --min-screenshots 10` for all four `phase2_7_freeze_mock_261/263_run1/2`: all pass **11 testcases / 11 suites, zero failed/errored/skipped**; each has **17 PNGs** and **10 raw logs**; `screenshot_audit.txt` lists 17 valid-dimension PNGs; fresh-config stdout has 10 `appSettingsPresent=false onboardingPresent=false productDefaultTimeoutSeconds=45` lines per run; `harness_audit.txt` shows 0 crop fallbacks/0 activation failures; `audit_ui_ide_logs.js` passes all 4 with zero unexpected SEVERE/ERROR (OnboardingNegative 261 has 5 classified platform-disposal SEVERE lines; 263 has 0).
3. **Real freeze snapshots** — independently ran the guard with `--mode real` for `phase2_7_freeze_real_261_run1` and `phase2_7_freeze_real_263_run1`: both pass **4 testcases / 4 suites**, **10 PNGs**, **4 raw logs**; `audit_ui_ide_logs.js` passes with zero unexpected SEVERE/ERROR; diagnostics contain preflight, 4 seeded lines, validation lines, and cleanup lines; all cleanup lines show `loadedBefore=[] unloaded=[] loadedAfter=[] failures=[]`; no `[e2e-mock-ollama]` markers in real XML; real outputs are under `testUiRealOllama`/`testUiCurrentRealOllama` paths as reported; real contexts are mode-token separated (Starter 263 truncated `SettingsTest...-a702` vs mock `-be4d` confirms separation despite truncation); no `localizepipe*.xml` remains under real contexts (only EmptyProject mock onboarding XML remains).
4. **Cross-mode guard behavior** — running mock results as `--mode real` fails with unexpected testcase/missing count; running real results as `--mode mock` fails with missing expected testcases; current code/manifest is aligned with `build.gradle.kts:22-30,193-195` (7 excluded classes in real; 4 shared = 4; mock adds 7 = 11). The retained `e2e_xml_guard_validation.txt` is stale (P1-2).
5. **Frozen-source chronology** — last source mtime across `build.gradle.kts`, `src/testUiShared`, `src/testUi`, `src/testUiCurrent`, `eval/scripts`, workflow, and production files is `BaseUiTest.kt` at 2026-12-26 19:17:20 local. Final real run XML starts 18:20:43Z = 19:20:43 local (after freeze); final mock freeze starts 18:38:36Z = 19:38:36 local (after real); markers exist at 19:19:51Z/19:28:34Z and 19:37:43/19:56:42/20:15:32/20:34:21 local; unit final5 at 20:53-20:54. No source edit after freeze.
6. **Production scope/diff** — `git diff --stat` shows only 5 tracked production files changed plus `build.gradle.kts` and `eval/scripts/run_gradle_visible.bat`: `LocalizePipeSettingsConfigurable.kt` (Settings Test provider fix + accessible names + sync VFS refresh), `SettingsModelsPanel.kt` (accessible names only), `OnboardingWizard.kt` (accessible names + DonePage summary refresh; pre-existing mtime 01:23, before Phase 2–7), `LocalizePipeSwingPanel.kt` (accessible names + `rescan(refreshFromDisk=true)` wiring), `LocalizePipeToolWindowController.kt` (rescan refresh, ERROR-row merge preservation, RunGate `statusText=Idle`/progress reset). No `RoutingMode.kt`, `src/generated`, `eval/dataset`, or `eval/steering` changes. `StringsXmlSourceOrder.kt`/`TranslationApplier.kt`/test appear in `git status` only due to stat/line-ending cache; hashes equal index.
7. **Workflow and scripts** — `.github/workflows/ui-tests.yml` is present, mock-only, 75-minute timeout, marker + `--rerun-tasks --no-configuration-cache`, XML/screenshot freshness, OCR, and raw-log gates; hosted run not attempted (attempt file `phase7_ci/hosted_validation_attempt.txt` documents `gh workflow run` rc=1, remote branch absent). `ocr_audit_screenshots.js` local run skipped OCR because `tesseract` is absent (`--allow-missing-tesseract`), matching report limitation. `audit_ui_ide_logs.js` and `check_ui_test_results.js` are present; activation/crop/expected-screenshot gate gaps are P1-3/P2-8.
8. **Mock server / profiles / harness behavior** — staged NDJSON `/api/generate` (4 frames, default 1.5 s) and `/api/pull` (progress frames, default 2.5 s), stateful tags/pull/delete, failure injection, fixed port fail-fast, and `generateDelayMs/pullDelayMs` override are implemented in `MockOllamaServer.kt`; `MockOllamaServerTest` exercises `/api/show`, stateful pull/delete, malformed tags/generation, 405/404, timeout/cancellation, preflight helpers/hardware/resolution/host-ownership. `E2eOllamaMode` absence/invalid handling is covered. Real profile canonical map, validators, failure polling, mode-token contexts, 300 s seed, and cleanup ownership match Phase 1 invariants.
9. **Screenshots/evidence** — final snapshot count and dimensions match `screenshot_audit.txt` (mock 17; real 10; full frames 1534x910/1536x912, dialogs 618x555/996x741/900x700); all PNGs pass guard signature/IHDR/dimension checks; no final `window activation did not confirm` or `screenshot crop fallback` lines exist in `gradle.log` or XML system-out/system-err (earlier `phase2_7_final_real_261_run1` had 4 activation failures, so final fix is real). `phase2_7_freeze_mock_263_run1`/`_run2` share byte-identical hashes for four deterministic onboarding screenshots; this is plausible deterministic rendering (distinct run mtimes/XML timestamps/raw logs confirm separate runs), not stale reuse.

## 4. Phase-by-phase compliance summary

| Phase | Status | Notes |
| --- | --- | --- |
| 2 — Mock progress / transient states | **Implemented, verified** | Staged NDJSON/pull, stateful tags, one missing model download/progress/completion, Verify/tool-window/Settings busy states; final mock 11/11 ×2 per target, 17 screenshots; real mode has no pull/delete. |
| 3 — Failure/negative/cancellation/navigation | **Partial** | Covered old-version/Copy/recovery, corrupt/partial tags, pull failure/retry, Verify failures/manual Run, language edges/Back/Skip; **missing** onboarding prerequisite unreachable/timeout, Verify cancellation, pull cancellation/abort, Settings timeout/unsupported target, read-only/partial-write/scan errors, X/Escape semantics, model page disk/VRAM warnings (P1-1). |
| 4 — Tool-window actions/features/persistence | **Partial** | Covered Rescan/Scope/Translate Selected/evidence/KeyTranslations/Delete/Languages-action/locale readiness, keep-alive, source-order sync, Apply/Cancel, Models Remove/Download; **missing/partial** commit-dialog flow, steering UI, routing-mode UI, localeWarningButton, intention action/registered FinishSetup path (toolbar substitute), Delete preselection, Models refresh (P1-1); production fixes are minimal and evidence-backed. |
| 5 — Project shapes/locale/lifecycle | **Partial** | Covered multi-root Android+Compose+feature, rich XML/plurals/arrays/entities/CDATA/comments, malformed/legacy folders, empty-project Skip/restart/setup hint/no debris; **missing** multi-locale/source-locale changes, duplicate-key post-assert, read-only/concurrent/rollback, first-incomplete-page resume, completed-run Finish restart, configured-project no-auto-onboarding, multi-project, stale setup-hint, ProviderRemovalNotifier (P1-1). |
| 6 — Harness/evidence hardening | **Mostly implemented; gate gaps** | Locale pin, watchdog (leak bug P2-2), raw-log retention (10/4 verified), marker-scoped balloon dismissal, crop fallback logging, Mock contract extras, failure proof (wiring-only P2-5); **automation gaps** for activation/crop/expected screenshot count and stale guard transcript (P1-2/P1-3). |
| 7 — CI/platform validation | **Partially complete by boundary** | Workflow updated (75 m, OCR/log gates); hosted CI not run (documented with `gh` attempt); platform decisions documented; network/Gradle distribution and openbox/Xvfb remain unverified (acceptable explicit boundary, but CI workflow itself is untested). |

## 5. Residual risks and limitations

- **Hosted CI path unverified**: the workflow has never executed; openbox/Xvfb focus/click behavior, Linux Starter downloads, Java 25 worker provisioning, Ultimate trial startup, and 75-minute cold-start bound are unvalidated. Linux `WindowActivation` is a no-op, so `screenshot()` takes the uncropped fallback path on CI by design; only the fallback log line exists locally.
- **OCR**: local `tesseract` is unavailable, so no Phase 2–7 final OCR gate was executed locally; only PNG existence/signature/dimensions/freshness were verified. The CI OCR gate is unverified in practice.
- **Real mode** is a single happy-path functional smoke per target on this machine (Ollama 0.40.7, local `127.0.0.1:11434`, RAM 31 GB/free 83 GB); no model-quality/performance claims, no request-body recording, no real pull/delete, and the cleanup unload branch was not exercised (`loaded=[]` before/after). The `timeoutSeconds=300` seed is verified by seeded XML/log and post-run deletion, not UI read-back.
- **Snapshot archival**: Phase 1 `mock_261_run1` was overwritten/lost (acknowledged at `report:221-226`); the Phase 2–7 mock snapshot is independent and complete, but the Phase 1 report still lists the lost snapshot in its final table. Snapshot copy mtimes are not original run mtimes; use XML timestamps and system-out where provenance matters.
- **Timing sensitivity**: real-mode transient busy-state waits and macOS/other-host window activation/crop behavior remain timing/OS dependent (P2-3).
- **Production scope**: the Phase 2–7 fixes in `LocalizePipeToolWindowController.kt` (ERROR-row preservation, RunGate status reset), `LocalizePipeSettingsConfigurable.kt` (VFS refresh before sync), and `LocalizePipeSwingPanel.kt` (`rescan(refreshFromDisk=true)`) are minimal and evidence-backed, but they are behavior changes beyond the original Phase 1 single authorized Settings-Test fix; they should be explicitly captured in the operator's scope record / commit message. The toolbar synchronous VFS refresh (P2-4) is the main production-quality risk.

## 6. Recommended disposition

1. Before treating "Phases 2–7 implemented in full" as accepted: either implement the missing Phase 3–5 items in P1-1 or add an explicit, itemized deferral table and adjust the status/wording. If the operator accepts a narrower scope, mark the report **SOUND WITH MINOR NOTES for the implemented subset** rather than "full implementation".
2. Regenerate `eval/reports/e2e_xml_guard_validation.txt` against the current 11/4 guard/workflow and archive the fresh 607 unit run (P1-2, P2-1).
3. Close the Phase 6 gate holes: commit/run a retained guard for activation/crop fallback and enforce expected mock screenshot count/names (P1-3); fix the watchdog leak (P2-2); gate transient real-mode assertions to mock (P2-3); move toolbar refresh off the EDT (P2-4).
4. Add or explicitly defer the remaining P2 items in the report's limitations/residual section.

**Reviewer attestation:** This review was read-only. I did not modify any repository file, did not stage or commit anything, and did not run the E2E Gradle tasks (only read-only Node/Python checks over existing artifacts and `git`/file inspection).

```acceptance-report
{
  "criteriaSatisfied": [
    {
      "id": "criterion-1",
      "status": "satisfied",
      "evidence": "Read-only review completed; verdict NOT SOUND (no P0; P1 completeness/evidence-gate findings; P2 notes). Verified unit 607/83/0/0/6 in build XML, mock 11/11 with 17 screenshots/10 raw logs for four freeze snapshots, real 4/4 with 10 screenshots/4 raw logs for two freeze snapshots, independent guard/audit passes and cross-mode failures, frozen-source chronology, production diff scope, and documented OCR/hosted-CI limitations."
    }
  ],
  "changedFiles": [],
  "testsAddedOrUpdated": [],
  "commandsRun": [
    {
      "command": "python parse of build/test-results/test/TEST-*.xml",
      "result": "passed",
      "summary": "83 suites, 607 tests, 0 failures, 0 errors, 6 skipped (fresh 20:54 local)"
    },
    {
      "command": "node eval/scripts/check_ui_test_results.js <freeze mock results> --mode mock --screenshots <dir> --min-screenshots 10 (x4)",
      "result": "passed",
      "summary": "All four phase2_7_freeze_mock snapshots passed 11/11 testcases with 17 PNGs"
    },
    {
      "command": "node eval/scripts/check_ui_test_results.js <freeze real results> --mode real --screenshots <dir> --min-screenshots 10 (x2)",
      "result": "passed",
      "summary": "Both phase2_7_freeze_real snapshots passed 4/4 testcases with 10 PNGs"
    },
    {
      "command": "node eval/scripts/audit_ui_ide_logs.js <freeze raw_logs> (x6)",
      "result": "passed",
      "summary": "10 raw logs per mock snapshot and 4 per real snapshot; zero unexpected SEVERE/ERROR (5 benign SyncViewManager lines in mock 261 OnboardingNegative)"
    },
    {
      "command": "cross-mode guard runs (mock results as real; real results as mock)",
      "result": "passed",
      "summary": "Both cross-mode checks failed as required with expected testcase/count errors"
    },
    {
      "command": "node eval/scripts/ocr_audit_screenshots.js <real freeze screenshots> --allow-missing-tesseract",
      "result": "not-run",
      "summary": "OCR skipped because tesseract is unavailable on this host; flag explicitly allowed"
    },
    {
      "command": "git status/diff/hash-object production and frozen-path inspection",
      "result": "passed",
      "summary": "Only 5 production files changed; frozen paths clean; StringsXmlSourceOrder/TranslationApplier content identical to index"
    }
  ],
  "validationOutput": [
    "Final freeze mock: 11/11 testcases, 17 screenshots, 10 raw logs, guard pass, raw IDE audit clean (x4).",
    "Final freeze real: 4/4 testcases, 10 screenshots, 4 raw logs, guard pass, raw IDE audit clean, preflight/validation/cleanup evidence present (x2).",
    "Source frozen at 2026-12-26 19:17:20; final runs started 19:20+; XML/unit timestamps confirm ordering.",
    "Stale eval/reports/e2e_xml_guard_validation.txt still shows 5 testcases/45-minute workflow; fresh 607 unit evidence not archived in eval artifacts.",
    "CI/workflow does not gate activation/crop fallback or mock min-screenshots=17; audit script's per-log activation count scans raw idea.log instead of test stderr."
  ],
  "residualRisks": [
    "Hosted GitHub Actions/openbox path remains unexecuted and unverified.",
    "Local OCR audit skipped (tesseract absent); CI OCR gate unverified in practice.",
    "Real cleanup unload branch was never exercised because product left loaded models empty before/after each final run.",
    "Real-mode transient busy-state waits and macOS/window activation behavior remain timing/OS-sensitive.",
    "Several Phase 3–5 plan bullets remain unimplemented and undisclosed in boundaries (P1-1).",
    "Phase 6 activation/crop/expected-screenshot gates are not enforced by CI and the guard validation transcript is stale (P1-2/P1-3)."
  ],
  "noStagedFiles": true,
  "diffSummary": "No files modified by this review; inspected uncommitted Phase 2–7 working tree (production fixes in ToolWindowController/SettingsConfigurable/SwingPanel/SettingsModelsPanel/OnboardingWizard; E2E sources, Gradle, scripts, workflow, reports and artifacts).",
  "reviewFindings": [
    "P0: none",
    "P1-1: Phase 3–5 plan bullets substantially incomplete and not itemized as deferrals (plan:761-844 vs report:3-5,21-94,233-242)",
    "P1-2: eval/reports/e2e_xml_guard_validation.txt stale at 5-testcase/45-minute workflow; current manifest is 11 mock/4 real and workflow 75m",
    "P1-3: Phase 6 automation does not gate window activation/crop fallback or mock screenshot count 17; audit script activation counter scans wrong artifact",
    "P2-1: retained unit_full is 606/83 while report claims 607/83; fresh 607 exists only in build/",
    "P2-2: BaseUiTest watchdog cannot be cancelled if setup before try/finally throws",
    "P2-3: transient busy-state waits unconditional in real mode (flaky if fast response)",
    "P2-4: toolbar Rescan does synchronous recursive VFS refresh on EDT",
    "P2-5: IdeFailureReportingProofTest proves DI override wiring only, not actual platform SEVERE routing",
    "P2-6: real cleanup unload path not exercised in final runs",
    "P2-7: RealOllamaPreflight malformed nested JSON can throw serialization exception and 30s deadline can overshoot",
    "P2-8: snapshot markers/script not retained and copy mtimes hide freshness provenance",
    "P2-9: minor report wording/coverage nits (benign SEVERE wording, prerequisites text not logged, stale screenshot_audit, Error-row test timing, loose RunGate assertion)"
  ],
  "manualNotes": "Review was read-only; no repo files were modified or staged. Final E2E evidence for the implemented subset is genuine and matches the reported counts; the NOT SOUND verdict is driven by P1 completeness and evidence/gate-integrity findings, not by false final run results. Detailed findings and fixes are in the output report at the configured subagent-artifacts path."
}
```
