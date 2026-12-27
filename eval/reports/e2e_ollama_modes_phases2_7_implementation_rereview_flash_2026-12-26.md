# Independent Re-Review — E2E Ollama Modes, Phases 2–7

- Repo: `C:\git\LocalizePipe-2026-10-29`
- Branch: `feature/e2e-ui-testing` (HEAD `ea3c73dd`, uncommitted working tree; no commit/push)
- Review date: 2026-12-26
- Mode: read-only verification and independent re-execution of evidence gates; only this review file was created (no source/evidence/guard edits, no staging/commit)
- Inputs read: `eval/plans/2026-12-26-e2e-ollama-modes.md`, updated implementation report `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md`, first review `eval/reports/e2e_ollama_modes_phases2_7_implementation_review_flash_2026-12-26.md`, `eval/reports/e2e_xml_guard_validation.txt`, `eval/scripts/check_ui_test_results.js`, `eval/scripts/audit_ui_ide_logs.js`, `eval/scripts/snapshot_ui_run.sh`, `eval/scripts/ocr_audit_screenshots.js`, `.github/workflows/ui-tests.yml`, all final snapshots under `eval/reports/e2e_artifacts_2026-12-26/phase2_7_clean_*` and `unit_full_phases2_7`, production diff, production sources, and all `src/testUi*` E2E sources.

## 1. Verdict

### **NOT SOUND** — no P0, one P1 (the delivered Linux CI workflow is guaranteed to fail its own new XML stderr gate), plus P2 report/provenance notes.

The first review's three P1 items are substantively addressed and **all local final evidence is genuine and independently reproduces** (unit 607/83; four mock snapshots 11/11 with 17 screenshots and 10 raw logs; two real snapshots 4/4 with 10 screenshots and 4 raw logs; guards and raw-log audits pass; chronology/markers/source freeze verified). The remaining P1 is in the **unexecuted Phase 7 CI automation**: `check_ui_test_results.js` unconditionally fails any JUnit XML containing `[e2e] screenshot crop fallback`, while `BaseUiTest.screenshot()` emits that line on every screenshot on non-Windows hosts and the workflow runs on `ubuntu-latest`. Hosted CI was explicitly blocked (no commit/push), so this never surfaced in local runs, but as delivered the Linux workflow cannot pass.

No fabricated evidence, no test weakening, no frozen evaluation/steering data changes, and no false "all phases complete" claim remain.

## 2. Findings

### P1 — Major

#### P1-1. The new XML gate rejects Linux's expected screenshot crop-fallback stderr, so the delivered `ui-tests.yml` (ubuntu-latest) cannot pass
**Where:** `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/WindowActivation.kt:26`; `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/BaseUiTest.kt:452-460`; `eval/scripts/check_ui_test_results.js:208-215`; `.github/workflows/ui-tests.yml:13,74,79-81`; `eval/reports/e2e_ui_platform_validation_decisions_2026-12-26.md` Decisions §3.

**Evidence chain:**
1. `WindowActivation.foregroundWindowBounds()` returns `null` on every non-Windows host (`WindowActivation.kt:26`: `if (!isWindows) return null`).
2. `BaseUiTest.screenshot()` computes `cropped = bounds != null && cropScreenshot(...)` and on `!cropped` prints to stderr: `System.err.println("[e2e] screenshot crop fallback for $safeName: foregroundWindowBounds=$bounds; saving full screenshot uncropped")` (`BaseUiTest.kt:452-460`). Therefore **every** screenshot on Linux emits this line.
3. Gradle captures test stderr into JUnit XML `<system-err>` even without `showStandardStreams`: verified in final mock XML (e.g., `phase2_7_clean_mock_261_run1/results/TEST-de.aarondietz.localizepipe.e2e.EmptyProjectLifecycleMockE2ETest.xml` has suite-level `<system-err>` of 2014 bytes), and an earlier snapshot's XML contains the harness's own stderr line (`phase2_7_final_real_261_run1/results/TEST-de.aarondietz.localizepipe.e2e.OnboardingWizardE2ETest.xml` contains `[e2e] window activation did not confirm for 'basic-android-project'`).
4. `check_ui_test_results.js:208-215` matches `[e2e] screenshot crop fallback` across the whole XML text and pushes a failing error for any positive count.
5. The workflow runs on `ubuntu-latest` (`ui-tests.yml:13`), executes the tests under Xvfb/openbox (`:74`), then runs `node eval/scripts/check_ui_test_results.js ... --mode mock --screenshots ... --min-screenshots 17 ...` (`:79-81`) on both matrix legs.
6. The platform-decisions document explicitly states the non-Windows fallback line is the intended behavior, not a failure (`Decisions §3`: "WindowActivation is a no-op elsewhere and screenshot crop falls back ... with an explicit `[e2e] screenshot crop fallback` log line rather than silently saving an uncropped image").

**Consequence:** once the workflow is committed/pushed and run, tests can pass and the "Verify JUnit XML, freshness, and screenshot evidence" step will still fail on all 17 screenshots per leg, wasting the 75-minute jobs and leaving CI red. The report's claim that the guard/CI gates are closed (`report:154-157`, `:166-169`, `:222-227`) is locally true on Windows only and is not sound for the delivered Linux workflow. Hosted CI was never executed, which is why this was not detected.

**Fix:** make the stderr assertion platform-aware (fail on activation/crop fallback only on Windows, or have `BaseUiTest` on non-Windows emit a distinct expected marker / allow crop fallback when `os.name` is not Windows), and record a negative fixture for crop fallback and an explicit Linux-positive expectation. Re-run `e2e_xml_guard_validation.txt` afterwards.

### P2 — Minor / Nits

#### P2-1. Report §2.3 quotes a stale `freeDiskGb=83` for the "Final preflight lines"
**Where:** `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:194`; final snapshots `phase2_7_clean_real_261_run1/system_out_diagnostics.txt` and `phase2_7_clean_real_263_run1/system_out_diagnostics.txt`.
The final clean real snapshots record `freeDiskGb=77/66/66/73` (261) and `77/77/76/76` (263). `freeDiskGb=83` appears only in the earlier `phase2_7_freeze_real_*` snapshots. All values still exceed the recorded `requiredDiskGb=14.5` and the gates passed, so the evidence is valid, but the report quote of "Final preflight lines" is inaccurate and should use the clean snapshot values.

#### P2-2. "All final gates below were executed after the final source edit" is imprecise for the unit archive and the audit script
**Where:** `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:135-138`; file mtimes.
- Last production edit: `LocalizePipeToolWindowController.kt` 21:12:25; last testUiShared edit: `ToolWindowActionsFailureAndCancelMockE2ETest.kt` 21:40:52; first final run (`phase2_7_clean_mock_261_run1`) started 21:43:24 → test/production source was frozen before all six final snapshots.
- `unit_full_phases2_7` started 21:20:30, i.e. before the 21:40:52 testUiShared edit (the unit source set does not compile testUiShared, and all production files predate 21:20:30, so the unit archive is still valid).
- `eval/scripts/audit_ui_ide_logs.js` was modified at 22:42:37, after the two `mock_261` snapshots were taken (run.start 21:43:24 / 22:01:58; snapshots 22:01 / 22:19) and 57 s after the earlier-in-time `mock_263_run2` run started (22:41:40). I re-ran the current audit script on all six snapshots and all pass, but the `harness_audit.txt` inside the two `mock_261` snapshots was generated by the prior script revision. The blanket sentence should state which gates/scripts changed when.

#### P2-3. `phase2_7_clean_mock_263_run1`/`run2` directory labels are chronologically inverted
**Where:** `run.start` content/mtime: `phase2_7_clean_mock_263_run2` started 22:41:40 (finished 23:03:58, 22m17s); `phase2_7_clean_mock_263_run1` started 23:04:21 (finished 23:24:53, 20m31s). The report table maps durations correctly to each directory, and both are consecutive, but labeling the earlier run `run2` is a provenance wrinkle; rename or add a note in the report.

#### P2-4. Deferral table overstates "covers every outstanding Phase 3–5 bullet"
**Where:** `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md:218` vs table `:253-279`; plan bullets `eval/plans/2026-12-26-e2e-ollama-modes.md:781,842,866`.
The table is comprehensive and the status is correctly qualified, but a few minor sub-bullets are neither implemented nor listed:
- Phase 3 `Finish failure edge` (plan:781).
- Phase 3 Settings Test "validation error status" (only generation failure/empty output/missing models/unreachable are E2E-injected).
- Phase 4 `KeyTranslationsDialog` is opened/closed but key translation *editing* is not exercised (plan:790-791).
- Phase 5 "smoke skip path explicitly asserts no project settings/hash files were created" (plan:842) — `EmptyProjectLifecycleMockE2ETest` asserts no debris for the empty project, but `PluginStartupSmokeTest` itself asserts nothing about project settings/hash files.
- Phase 6 "partial/multi-chunk NDJSON edge cases" (plan:866) — malformed/stream/timeout accepted, but partial/multi-chunk framing is not asserted.
Recommend adding these as explicit minor deferrals or softening the "every outstanding Phase 3–5 bullet" wording.

#### P2-5. Guard validation transcript is abridged and negative fixtures are ephemeral
**Where:** `eval/reports/e2e_xml_guard_validation.txt`; `build/tmp/guard_final_fail`.
- Actual cross-mode runs emit 7 unexpected/missing bullets plus `expected 4 testcases, found 11` / `expected 11 testcases, found 4`; the transcript shows only the first 3 bullets and no count line (abridged, not verbatim).
- The transcript has activation-stderr injection but no crop-fallback negative fixture; I verified crop injection fails (`contains 1 [e2e] screenshot crop fallback`), but it is not recorded.
- The failure-fixture directory `build/tmp/guard_final_fail` is currently in the activation-injected state (`failures="0"` plus activation text), so the recorded "testsuite has failures=1" state is no longer reproducible from retained files; the fixture lives in gitignored `build/tmp`.

#### P2-6. Screenshot count floor, OCR local evidence, and real-mode observability limits
- `check_ui_test_results.js` enforces a count floor (17 mock / 10 real) and PNG validity, not an expected screenshot-name set; a regression replacing/duplicating a screenshot while keeping count/validity would pass.
- The report's local OCR statement (`--allow-missing-tesseract`, report:281) has no retained local OCR transcript in the snapshots. I independently confirmed tesseract is absent locally and the script's `--allow-missing-tesseract` path is explicit, but no local OCR evidence was produced.
- Real mode has no request recording, so the Settings Test call tag is proved indirectly: preflight records `settingsTestTag=index-translate:9b-opt`, and the real raw IDE logs show `Unloaded 'index-translate:9b-opt' after its batch` for both the Settings Test and tool-window runs (261 and 263). Onboarding Verify in the same runs unloaded base `index-translate:9b` (product onboarding path without `/api/show` profiles), which is consistent with the product code but shows the preflight resolved-`-opt` family value is not the tag onboarding actually calls. Both base and `-opt` tags are installed on this host, so the HF-only/no-base-tag path was not exercised by these real runs (covered only by the Phase 1 regression unit test).
- Real cleanup unload branch remains unexercised (`loadedBefore=[] unloaded=[] loadedAfter=[] failures=[]`), real platform SEVERE injection is wiring-only, hosted CI is unrun, and real mode remains four happy-path functional smokes — all disclosed in §3 / platform decisions.

## 3. Independent verification performed

All commands were read-only; I created only this review file.

### 3.1 Guard commands (exact per task) — all pass
- `node eval/scripts/check_ui_test_results.js <snap>/results --mode mock --screenshots <snap>/screenshots --min-screenshots 17 --since-file <snap>/run.start` for all four `phase2_7_clean_mock_*`: **rc=0**, each 11 testcases / 11 suites, 0 failed/errored/skipped, 17 PNGs, fresh marker.
- Same with `--mode real --min-screenshots 10` for both `phase2_7_clean_real_*`: **rc=0**, each 4 testcases / 4 suites, 10 PNGs, fresh marker.

### 3.2 Raw-log audit — all pass
- `node eval/scripts/audit_ui_ide_logs.js <snap>/raw_logs --since-file <snap>/run.start` for all six snapshots: **rc=0**; 10 raw logs each mock, 4 each real; zero unexpected SEVERE/ERROR. Mock 261/263 `OnboardingNegativePaths` has 5 `SyncViewManager ... already been disposed` SEVERE lines (platform teardown metadata, classified benign); all other logs have 0. I independently confirmed a synthetic product `SEVERE` fails (rc=1), a synthetic `ERROR` fails (rc=1), and the actual benign SyncViewManager line passes.

### 3.3 Counts, freshness, markers, provenance
- Screenshot counts 17/17/17/17 mock and 10/10 real; XML counts 11/11/11/11 and 4/4; raw logs 10/10/10/10 and 4/4; all XML/PNG/raw-log mtimes postdate each snapshot's `run.start`.
- `run.start` content epoch matches its preserved mtime within <1 s for all six snapshots; `snapshot_ui_run.sh` copied with `cp -p` into each snapshot.
- `screenshot_audit.txt` dimensions match final PNGs (full frames 1534x910, dialogs 618x555/996x741/900x700).
- XML testcase names exactly match the 11 mock / 4 real manifest; build.gradle `mockOnlyE2eClasses` (7 classes) matches `check_ui_test_results.js` `MOCK_ONLY_TESTCASES` + `MOCK_CONTRACT_TESTCASE`; every `@Test` in source matches the script names.

### 3.4 Unit archive (`unit_full_phases2_7`)
- 83 XML files parsed independently: **suites=83, tests=607, failures=0, errors=0, skipped=6**; `summary.txt` matches; `gradle.log` shows `BUILD SUCCESSFUL in 57s`; `run.start` 21:20:30, XML 21:21:28.
- `SettingsTestTranslationModelResolutionTest` has 4 focused cases (HF-only, tuned profile, unreachable→Unknown no `/api/show`, unsupported target); `SourceOrderApplyTest#testMalformedTargetFallsBackToNormalUpsertWithoutBlockingTranslation` present and passing.

### 3.5 Negative fixtures reproduced
- Guard: invalid `--mode` fails; mock results as real fails (7 unexpected + count); real results as mock fails (7 missing + count); injected `<failure>`/`failures=1` fails; injected `[e2e] window activation did not confirm` fails; injected `[e2e] screenshot crop fallback` fails; marker newer than XML fails (XML and PNG predate marker); mock mode with 10 PNGs fails (floor 17).
- Audit: product SEVERE, product ERROR fail; benign SyncViewManager + platform metadata pass.

### 3.6 Real evidence content
- Both real snapshots contain, per test: `[e2e-real-ollama] preflight version=0.40.7 ... resolvedByFamily={translategemma-12b=translategemma:12b-opt, index-translate-9b=index-translate:9b-opt} settingsTestTag=index-translate:9b-opt psBefore=[] ... productTimeoutSeconds=300 retryCount=1`; 4 seeded `timeoutSeconds=300` lines; 4 cleanup lines with `loadedBefore=[] unloaded=[] loadedAfter=[] failures=[]`; `prerequisitesObserved='Ollama 0.40.7 answering'`; 6 validation lines all raw=normalized expected (`Einstellungen`, `Willkommen`, `Speichern`, `Abbrechen`), sanity=true, validatorValid=true.
- No `[e2e-mock-ollama]` markers in real XML; no `[e2e-real-ollama]` in mock XML; mock snapshots each have 10 fresh-config lines with `appSettingsPresent=false onboardingPresent=false productDefaultTimeoutSeconds=45`.
- Mode-token contexts exist under `out/ide-tests` (`*-RealOllama-*`); zero `localizepipe*.xml` remain under `*RealOllama*` contexts. Raw IDE logs corroborate real plugin execution (`LocalAiTranslationService - Unloaded 'index-translate:9b-opt' after its batch` in Settings Test and tool-window logs on both targets; `index-translate:9b` in onboarding logs).
- Zero `[e2e] window activation did not confirm` and zero `[e2e] screenshot crop fallback` lines in all six final `gradle.log`s and all XMLs.

### 3.7 Source/production scope and hygiene
- `git status`: HEAD `ea3c73dd`, branch `feature/e2e-ui-testing`, no upstream tracking, no new commits; all work uncommitted/untracked (state-only consistent with no commit/push).
- Production diff: 5 tracked production files (`LocalizePipeSettingsConfigurable.kt`, `SettingsModelsPanel.kt`, `OnboardingWizard.kt`, `LocalizePipeSwingPanel.kt`, `LocalizePipeToolWindowController.kt`) plus `build.gradle.kts` and `eval/scripts/run_gradle_visible.bat`. `StringsXmlSourceOrder.kt`, `TranslationApplier.kt`, `StringsXmlSourceOrderTest.kt` have working-tree hashes identical to index (stat/line-ending only).
- Frozen paths clean: `RoutingMode.kt`, `src/generated`, `eval/dataset`, `eval/steering` have zero status entries. Untracked `src/main/resources/intentionDescriptions/` is the documented pre-existing baseline.
- Production fixes match report: Settings Test resolves `/api/tags` + `/api/show` profiles and passes `installedModelsProvider = { installedForTest }` (`LocalizePipeSettingsConfigurable.kt:777-831`); toolbar `Rescan(refreshFromDisk=true)` runs the recursive VFS refresh inside `Task.Backgroundable.run(indicator)` (`LocalizePipeToolWindowController.kt:180-245`, `LocalizePipeSwingPanel.kt:743`); ERROR row survives scheduled rescan (`LocalizePipeToolWindowController.kt:288-305`); RunGate block resets `statusText="Idle"` and progress (`:543-551`); Settings sync refresh inside `Task.Backgroundable` (`LocalizePipeSettingsConfigurable.kt:685-700`).
- No pinned timestamps or host paths in test/build/guard sources (only the date-named evidence directory constant in `snapshot_ui_run.sh`); no `@Disabled`/`assumeTrue`/Assumptions in tests; no new user-facing product copy (diffs add accessible names/behavior fixes only; existing copy untouched, so no "measured/not measured/without a measurement" copy violation).
- Mock-only transient waits are gated with `if (profile.mode == E2eOllamaMode.MOCK)` in `OnboardingWizardE2ETest.kt:74-104`, `ToolWindowTranslateE2ETest.kt:58-76`, `SettingsTestTranslationAndReopenSetupE2ETest.kt:49-56`; `MockOllamaServer` still binds loopback:11434 fail-fast, `MockOllamaServerTest` covers `/api/show`, stateful pull/delete, HTTP/stream failures, malformed tags/generation, 404/405, timeout/cancellation, and preflight/hardware/ownership helpers; watchdog outer `finally` covers all setup code (`BaseUiTest.kt:93-272`).
- `audit_ui_ide_logs.js` no longer reports a meaningless activation count; its benign SEVERE classification is narrow (SyncViewManager disposal + platform metadata + two platform teardown patterns), and injected product SEVERE/ERROR fail.
- Report contains no benchmark/performance/quality claim; boundaries restrict real mode to functional smoke (benchmark claim corrected/absent). No new report claims of full plan completion beyond "CORE PHASES 2–7 IMPLEMENTED + EXPLICIT DEFERRALS".

### 3.8 Prior-review finding dispositions
- P1-1 (undisclosed incomplete Phase 3–5 bullets): **resolved in substance** — status qualified and itemized §3 deferral table added; minor uncited sub-bullets remain (P2-4).
- P1-2 (stale `e2e_xml_guard_validation.txt`): **resolved** — regenerated 22:44:39Z for 11-mock/4-real + 75 m workflow with positives, cross-mode, invalid mode, missing dir, screenshot floor, stale marker, injected failure, activation stderr; abridged output note P2-5.
- P1-3 (Phase 6 automation gaps): **resolved locally** — min-screenshots 17 in workflow/guard, XML stderr activation/crop gate, raw-log audit no longer has bogus counter; watchdog, transient gating, EDT refresh fixed; new CI-on-Linux contradiction P1-1.
- P2-1 (unit archive 607): **resolved** (`unit_full_phases2_7`, 607/83 verified). P2-2 watchdog: resolved. P2-3 transient waits: resolved. P2-4 EDT Rescan: resolved. P2-5 SEVERE proof: explicitly deferred/wiring-only in §3. P2-6 cleanup unload branch: explicitly recorded residual. P2-7 preflight malformed JSON/deadline: resolved (runCatching around jsonPrimitive, remaining-time budget). P2-8 markers/script/provenance: resolved (`cp -p`, run.start + snapshot_ui_run.sh retained; `run.start` epoch matches mtime). P2-9 wording nits: prerequisites observed sentence now logged; final `OnboardingNegativePaths` benign lines now described accurately; Error-row test now sleeps 1.5 s and re-asserts Error; RunGate asserts `Status: Idle`; duplicate-key post-translation asserted.

## 4. Limits of this review

- I did not run any Gradle `test`/`testUi`/`testUiCurrent` task, any IDE, or the hosted CI workflow (per read-only review scope and operator no-commit/push state). All verification is file/artifact inspection plus read-only Node/Python/shell checks.
- Hosted GitHub Actions, openbox/Xvfb focus/click behavior, Linux Starter/Java 25 provisioning, OCR with real `tesseract`, and Linux raw-log formats remain unexecuted; the Linux crop-fallback finding is derived deterministically from source + guard + XML behavior, not from a hosted run.
- Real-mode cleanup unload branch, real platform SEVERE propagation, HF-only real path, and model-quality/latency remain unexercised as disclosed.
- Untracked report/review files have no VCS history, so I could not byte-compare the first review against its original; its content still states NOT SOUND and matches the historical pre-fix state. The first-review and implementation-report files share a 23:45:19 mtime (likely persisted together); no conclusion is drawn from that beyond noting untracked provenance.

```acceptance-report
{
  "criteriaSatisfied": [
    {
      "id": "criterion-1",
      "status": "satisfied",
      "evidence": "Independent re-review completed; verdict NOT SOUND with no P0, one P1 (Linux CI crop-fallback XML gate contradiction), and P2 report/provenance notes. All local final guards/audits/tallies/unit archive independently reproduced."
    }
  ],
  "changedFiles": [
    "eval/reports/e2e_ollama_modes_phases2_7_implementation_rereview_flash_2026-12-26.md"
  ],
  "testsAddedOrUpdated": [],
  "commandsRun": [
    {
      "command": "node eval/scripts/check_ui_test_results.js phase2_7_clean_{mock_261_run1,mock_261_run2,mock_263_run1,mock_263_run2}/results --mode mock --screenshots ... --min-screenshots 17 --since-file .../run.start",
      "result": "passed",
      "summary": "All four mock snapshots pass 11/11 testcases, 17 PNGs, fresh markers"
    },
    {
      "command": "node eval/scripts/check_ui_test_results.js phase2_7_clean_{real_261_run1,real_263_run1}/results --mode real --screenshots ... --min-screenshots 10 --since-file .../run.start",
      "result": "passed",
      "summary": "Both real snapshots pass 4/4 testcases, 10 PNGs, fresh markers"
    },
    {
      "command": "node eval/scripts/audit_ui_ide_logs.js <snap>/raw_logs --since-file <snap>/run.start (x6)",
      "result": "passed",
      "summary": "10 raw logs per mock snapshot and 4 per real; zero unexpected SEVERE/ERROR; only 5 classified platform SyncViewManager lines"
    },
    {
      "command": "node eval/scripts/check_ui_test_results.js build/tmp/guard_final_fail --mode mock and cross-mode/invalid/stale/crop/activation negatives",
      "result": "passed",
      "summary": "All negative fixtures failed as intended; stale marker, cross-mode, invalid mode, injected failure, activation and crop stderr injections all rc=1"
    },
    {
      "command": "python parse of unit_full_phases2_7/results/TEST-*.xml",
      "result": "passed",
      "summary": "83 suites, 607 tests, 0 failures, 0 errors, 6 skipped"
    },
    {
      "command": "git status/diff/hash-object and mtime/frozen-path/production-source inspection",
      "result": "passed",
      "summary": "No commit/push; frozen paths clean; source hash-identical stat-only files verified; production diffs match report"
    }
  ],
  "validationOutput": [
    "Mock final snapshots: 11/11 testcases, 17 screenshots, 10 raw logs, guards and raw-log audits pass (x4).",
    "Real final snapshots: 4/4 testcases, 10 screenshots, 4 raw logs, guards/audits pass; preflight, 4 seeded timeout lines, 6 validation lines, 4 cleanup lines, observed prerequisites sentence present (x2).",
    "Unit archive: 607 tests / 83 suites / 0 failures / 0 errors / 6 skipped.",
    "Source freeze: last production edit 21:12:25, last testUiShared edit 21:40:52 before first final run 21:43:24; audit script edited 22:42:37 after two mock_261 snapshots (current script re-run passes all six).",
    "P1: Linux CI workflow invokes XML guard that fails on [e2e] screenshot crop fallback, which BaseUiTest emits on every non-Windows screenshot (WindowActivation returns null on Linux).",
    "P2: report freeDiskGb=83 does not match final clean real snapshots (77/66/66/73 and 77/77/76/76); mock_263 run1/run2 labels inverted; deferral table has minor uncited sub-bullets."
  ],
  "residualRisks": [
    "Delivered ui-tests.yml cannot pass on ubuntu-latest as written until crop-fallback gating is made platform-aware (P1-1).",
    "Hosted CI/openbox/Xvfb, Linux Java 25 provisioning, OCR with tesseract, and Linux raw-log formats remain unexecuted.",
    "Real cleanup unload branch was not exercised; real platform SEVERE propagation is wiring-only; HF-only/no-base-tag path not exercised by real runs (both base and -opt tags installed).",
    "Local OCR gate skipped (tesseract absent) with no retained local OCR transcript.",
    "Report P2 inaccuracies: stale freeDiskGb=83 quote, frozen-gate chronology wording, inverted 263 run labels, a few minor deferral-table omissions, abridged guard transcript/ephemeral negative fixture, count-floor rather than expected screenshot-name check."
  ],
  "noStagedFiles": true,
  "diffSummary": "No repository source/evidence modified; only this re-review report was created under eval/reports/.",
  "reviewFindings": [
    "P0: none",
    "P1-1: Linux CI (ubuntu-latest) UI workflow will fail its new XML guard because BaseUiTest emits [e2e] screenshot crop fallback on every non-Windows screenshot and check_ui_test_results.js rejects that line (WindowActivation.kt:26, BaseUiTest.kt:452-460, check_ui_test_results.js:208-215, ui-tests.yml:13,74,79-81).",
    "P2-1: report:194 quotes freeDiskGb=83 for final preflight but final clean real snapshots show 77/66/66/73 and 77/77/76/76 (83 only in earlier freeze snapshots).",
    "P2-2: report:135-138 frozen-gate chronology imprecise: unit archive 21:20 predates last testUiShared edit 21:40 and audit script changed 22:42 after mock_261 snapshots; current audit passes all six.",
    "P2-3: phase2_7_clean_mock_263_run1/run2 directory labels chronologically inverted (run2 22:41-23:04, run1 23:04-23:25).",
    "P2-4: report:218 'every outstanding Phase 3-5 bullet' overstates table: finish failure edge, smoke skip debris assertion, Settings Test validation-error status, KeyTranslations editing, partial/multi-chunk NDJSON not listed.",
    "P2-5: e2e_xml_guard_validation.txt cross-mode outputs abridged; crop-fallback negative not recorded; negative fixture state in build/tmp overwritten/ephemeral.",
    "P2-6: guard enforces screenshot count floor not expected names; no retained local OCR transcript; real-mode actual call tag inferred from preflight + raw-log unload (index-translate:9b-opt), onboarding used base index-translate:9b.",
    "P2-7: disclosed residual limits remain (real cleanup unload branch unexercised, SEVERE proof wiring-only, hosted CI/OCR unrun)."
  ],
  "manualNotes": "Review was read-only except for creating the single requested re-review report at eval/reports/e2e_ollama_modes_phases2_7_implementation_rereview_flash_2026-12-26.md. All local final evidence is genuine and independently reproduced; the NOT SOUND verdict is driven by the deterministic Linux CI crop-fallback gate contradiction, with remaining P2 report/provenance nits. I did not run Gradle IDE tasks or hosted CI, and made no commit/push."
}
```
