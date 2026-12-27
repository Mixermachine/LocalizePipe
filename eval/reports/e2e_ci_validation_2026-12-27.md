# E2E UI Suite — Hosted GitHub Actions CI Validation (2026-12-27)

Status: **HOSTED LINUX CI GREEN ON BOTH TARGETS — FINAL RUN
[52086196987](https://github.com/Mixermachine/LocalizePipe/actions/runs/52086196987)** — succeeded on
IDE 2026.1 (Java 21) and IDE 2026.3.2 (Java 25) at commit `9e404476`. The earlier run
[52043787095](https://github.com/Mixermachine/LocalizePipe/actions/runs/52043787095) at `0c85b8d4`
was the first green milestone; the final run includes the subsequent reliability, audit-scope,
and review-note fixes and supersedes it. Independent review of the final state
(`3ffc74f4`) (`eval/reports/e2e_ci_validation_review2_flash_2026-12-27.md`): **SOUND WITH MINOR
NOTES** — no P0, no P1; P2 wording/residual-risk notes recorded in §6.

Repository: `Mixermachine/LocalizePipe`; branch: `feature/e2e-ui-testing`; workflow:
`.github/workflows/ui-tests.yml` (`UI E2E Tests`). Hosted CI runs the deterministic mock-mode
suite on Ubuntu (`xvfb-run` + `openbox`); real-Ollama mode remains the local Windows functional
smoke documented in `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md`.

## 1. Workflow and commit chain

- The workflow is triggered by pushes (path-filtered to source, build, scripts, and workflow
  changes), pull requests to `main`, and `workflow_dispatch`; a per-ref concurrency group cancels
  superseded runs.
- Matrix: `2026.1` uses Java 21 / `testUi`; `2026.3.2` uses Java 25 / `testUiCurrent`. Both run
  `--rerun-tasks --no-configuration-cache --console=plain` after writing a fresh
  `build/ui-e2e-start-marker`, then run the XML/freshness/screenshot guard (Linux-only
  `--allow-nonwindows-crop-fallback`), OCR screenshot audit, retained raw IDE-log audit, and
  upload diagnostics (`ui-e2e-ide-2026.1`, `ui-e2e-ide-2026.3.2`).
- Preflight installs `xvfb`, `openbox`, `tesseract-ocr`, `xdotool`, and `wmctrl` when absent.
- Commits pushed for CI execution:
  - `f7f4d267` — Add dual-IDE E2E UI suite with mock/real Ollama modes and CI workflow
  - `58769b4b` — Run UI E2E workflow on feature pushes
  - `7e86cedb` — Export sun.nio.fs to Starter UI test workers on Linux
  - `f6b85478` — Make UI E2E profiler state and dialog focus Linux-safe
  - `159f3c4a` — Stabilize Linux UI E2E empty-project relaunch and platform log audit
  - `0c85b8d4` — Stabilize Linux UI E2E focus and toolbar clicks
  - `c0c33ea1` — Address hosted CI review notes (Linux-scoped profiler audit tolerance, missing-xdotool failure, drain queue before dialog-absence check)
  - `f326cf37` — Prefer IDEA client window for Linux dialog focus
  - `c95624e6` — Use wmctrl client windows for Linux dialog activation
  - `69cbc65a` — Fix wmctrl title parsing index
  - `dd0e68ff` — Use EWMH wmctrl activation only on Linux
  - `68d93ca6` — Tolerate exact 2026.3.2 index-dispose storage race in log audit
  - `65e20e12` — Retry table double-click after Linux layout settle
  - `00a88fbd` — Verify Linux input focus and request AWT focus for dialogs
  - `93b5e604` — Remove focus-breaking xdotool windowfocus from Linux activation
  - `02cf2677` — Cycle X input focus before wmctrl activation on Linux
  - `c70ce37d` — Slow mock stream for cancellation phase to remove click race
  - `2924005f` — Tolerate exact platform index/shutdown SEVERE races
  - `56847318` — Stabilize advanced scroll and tolerate trial-tab JCEF freeze diagnostic (compile fix follows; run `52083004820` cancelled)
  - `9c538cc4` — Fix isShowing method call in settings scroll guard
  - `9e404476` — Wait for posted action clicks and refresh scope toolbar state (final green run)
- `src/main` is unchanged from `f7f4d267` through `9e404476` (`git diff --name-only f7f4d267..9e404476 -- src/main` is empty); all subsequent CI fixes are confined to the E2E harness/adapters, test code, scripts, build worker JVM args, and workflow.

## 2. Final hosted run evidence

Run: [52086196987](https://github.com/Mixermachine/LocalizePipe/actions/runs/52086196987),
push event, branch `feature/e2e-ui-testing`, head
`9e404476058af92b102d07abe0b2f96456378335`, created `2026-12-27T09:11:11Z`, completed
`2026-12-27T09:37:30Z`, conclusion **success** (both jobs).

| Job | Runner / JDK / task | Time | Result | Artifacts |
| --- | --- | --- | --- | --- |
| [UI E2E (IDE 2026.1)](https://github.com/Mixermachine/LocalizePipe/actions/runs/52086196987/job/161054103482) | ubuntu-latest / Java 21 / `testUi` | 22m 05s (09:11:18-09:33:23Z) | **success**; 11/11 testcases, 0 failed/errored/skipped | `ui-e2e-ide-2026.1`: 17 PNG, 10 raw IDE logs |
| [UI E2E (IDE 2026.3.2)](https://github.com/Mixermachine/LocalizePipe/actions/runs/52086196987/job/161054103764) | ubuntu-latest / Java 25 / `testUiCurrent` | 26m 10s (09:11:19-09:37:29Z) | **success**; 11/11 testcases, 0 failed/errored/skipped | `ui-e2e-ide-2026.3.2`: 17 PNG, 10 raw IDE logs |

Both jobs passed every step: preflight, freshness marker, Gradle UI suite, JUnit XML gate,
OCR screenshot audit, raw IDE-log audit, and artifact upload.

### Gate outputs from the hosted run

- **JUnit XML / freshness / screenshot guard** (from CI logs):
  - 2026.1: `UI test XML gate passed ... 11 testcases across 11 suite(s), zero skipped/failed/errored, 17 expected non-Windows crop fallback line(s) allowed` with `freshSince=.../build/ui-e2e-start-marker`.
  - 2026.3.2: same 11-testcase pass with 17 expected non-Windows crop fallback line(s) allowed and a fresh marker.
- **OCR screenshot audit**:
  - 2026.1: `OCR screenshot audit passed ... 17 screenshot(s) contain readable text.`
  - 2026.3.2: `OCR screenshot audit passed ... 17 screenshot(s) contain readable text.`
- **Retained raw IDE-log audit**:
  - 2026.1: `IDE log audit passed ... 10 raw log(s), zero SEVERE/ERROR.`
  - 2026.3.2: `IDE log audit passed ... 10 raw log(s), zero SEVERE/ERROR.`
- Local re-run of `audit_ui_ide_logs.js` on the downloaded final artifacts reproduced the pass
  results: 2026.1 `severe` benign counts only in `OnboardingNegativePathsMockE2ETest` (5 exact
  platform teardown lines) plus tolerated `SmoothRobot` click warnings (10 across 9 logs);
  2026.3.2 `severe` benign counts only in `OnboardingNegativePathsMockE2ETest` (5 exact platform
  teardown lines) plus 1 click warning in `ToolWindowActionsFailureAndCancelMockE2ETest`; both
  had `unexpected_severe=0` and `error=0`. The exact tolerances are documented in -4; every other
  SEVERE/ERROR still fails the audit.

### Testclasses (both targets: 11 testcases / 11 suites)

`MockOllamaServerTest`, `IdeFailureReportingProofTest`, `PluginStartupSmokeTest`,
`OnboardingWizardE2ETest`, `ToolWindowTranslateE2ETest`,
`SettingsTestTranslationAndReopenSetupE2ETest`, `OnboardingNegativePathsMockE2ETest`,
`SettingsFailureAndPersistenceMockE2ETest`, `ToolWindowActionsFailureAndCancelMockE2ETest`,
`EmptyProjectLifecycleMockE2ETest`, `RichProjectLocaleMockE2ETest`.

Per-class XML timings are retained in the archived `summary.txt` and test-results directories.

## 3. Failure history and Linux fixes

| Run / commit | Observed failure | Fix |
| --- | --- | --- |
| 52032006393 / `58769b4b` | 2026.3.2 Starter extraction on Linux hit `IllegalAccessError: superinterface check failed ... MultiRoutingFsPath ... sun.nio.fs` before tests | UI test workers now get `--add-exports=java.base/sun.nio.fs=ALL-UNNAMED --add-opens=java.base/sun.nio.fs=ALL-UNNAMED` (`7e86cedb`) |
| 52033250903 / `7e86cedb` | 2026.1: 8/11 tests failed because Starter surfaced the Linux profiler `Can't write state ... WinAsyncProfilerConfigurationType` SEVERE as an IDE failure; 2026.3.2: 3/11 failed (`OnboardingNegativePathsMockE2ETest` timed out waiting for the `Skip setup?` Escape path, and `RichProjectLocaleMockE2ETest` / `SettingsFailureAndPersistenceMockE2ETest` timed out waiting for `wizard 'LocalizePipe setup' focused` in `dismissAutoOnboarding`) | Platform-aware profiler config in both `TargetIdeAdapter`s (no Windows profiler item on non-Windows); explicit dialog-control focus before Escape and wizard activation/focus hardening (`f6b85478`) |
| 52036494151 / `f6b85478` | 2026.3.2 tests/XML/OCR passed but raw-log audit failed on Linux profiler SEVERE and Ultimate enable/shutdown race messages; 2026.1 `EmptyProjectLifecycleMockE2ETest` second launch hit `RegisteredIndexes.getConfigurationState()` NPE during Starter/Ultimate indexing race, and its raw-log audit also failed on four unexpected `UnindexedFilesScanner` SEVERE entries | Exact platform-message tolerances added to `audit_ui_ide_logs.js`; generated `.idea` cache removed before second launch (`159f3c4a`) |
| 52039995293 / `159f3c4a` | 2026.1 passed; 2026.3.2 failed 3 tests: OnboardingWizard typed into main editor (startup stole focus from modal dialog), RichProject click on `LocaleReadiness` raced toolbar re-wrap and hit `Languages` (opening a modal dialog), ToolWindowActions double-click was lost when details-pane relayout occurred between press/release | Linux xdotool window activation in `WindowActivation` (installed in workflow); component-targeted `postClick` via reflection on 2026.3.2 with stable-bounds physical-click fallback on 2026.1; `focusDialogControl` before typing in `LanguageSearch` plus focus-owner wait; pre-select `action_save` row and wait for details before double-click; assertion that LocaleReadiness does not open Language Settings (`0c85b8d4`) |
| 52043787095 / `0c85b8d4` | None | **Green on both targets** |
| 52047902643 / `c0c33ea1` | Review P2 follow-up; 2026.1 passed, 2026.3.2 `OnboardingWizardE2ETest` timed out waiting for `dialog control 'LocalizePipe.Onboarding.LanguageSearch' owns keyboard focus` (xdotool could activate the Openbox frame instead of the IDEA client window, leaving Java focus on the main frame) | Test xdotool ranking/activation attempt (`f326cf37`) |
| 52050991036 / `f326cf37` | Ranking X11 matches by PID did not reliably distinguish client from frame; both targets failed focus controls (and cascaded 2026.1 SettingsFailure sync / 2026.3.2 ToolWindowTranslate rescan waits) | Use `wmctrl -lp` to select WM-managed client windows only (installed in workflow), then activate/focus that exact client ID (`c95624e6`) |
| 52053558217 / `c95624e6` | `IndexOutOfBoundsException: No group 4` in the new wmctrl parser before any test could complete | Use regex group 2 for the title (`69cbc65a`) |
| 52054485334 / `69cbc65a` | `wmctrl` selected the right client, but following raw `xdotool windowactivate --sync` / `windowfocus` calls dropped focus immediately; focus tests failed again on both targets | Use only EWMH `wmctrl -i -a` on the client window and verify the active ID (`dd0e68ff`) |
| 52057470898 / `dd0e68ff` | 2026.1 **success**; 2026.3.2 all 11 tests, XML/freshness/screenshot guard, and OCR passed; raw-log audit failed only on a single platform index-dispose race (`CompositeBinaryBuilderMap - Can't resetPersistedState` with `ClosedStorageException: Storage already closed`) during plugin unload | Add exact platform-message tolerance to `audit_ui_ide_logs.js` (`68d93ca6`) |
| 52060475041 / `68d93ca6` | 2026.1 **success**; 2026.3.2 log audit now passed, but `ToolWindowActionsFailureAndCancelMockE2ETest` timed out opening `KeyTranslationsDialog` after a Linux double-click target mismatch (physical double-click after details layout shift) | Wait for settled table bounds, retry the physical double-click up to 3 times while polling dialog content (`65e20e12`) |
| 52063250489 / `65e20e12` | 2026.1 **success**; 2026.3.2 `ToolWindowActionsFailureAndCancelMockE2ETest` now passed, but `OnboardingNegativePathsMockE2ETest` still timed out waiting for `NotNow` focus (`wmctrl` active window did not guarantee X input focus / Java focusedWindow) | Require actual `xdotool getwindowfocus` match, use `windowfocus` without competing `windowactivate`, and request AWT focus directly on dialog/control (`00a88fbd`) |
| 52066261514 / `00a88fbd` | Both targets failed focus controls: the local X11 probe proved raw `xdotool windowfocus` (even on the already-focused dialog) makes Java drop `focusedWindow` to null, while `wmctrl -i -a` focuses both X and Java; the added `windowfocus` call briefly focused then immediately unfocused dialogs and cascaded failures | Remove `xdotool windowfocus` entirely, retry `wmctrl -i -a` until read-only `getwindowfocus` matches, and call AWT `Component.requestFocus()` on the target control (`93b5e604`) |
| 52069958251 / `93b5e604` | 2026.1 **success**; 2026.3.2 `OnboardingWizardE2ETest` timed out on `LanguageSearch` focus. Raw log shows X input focus was already on the dialog while Java `activeWindow` had reverted to `IdeFrame`, so `wmctrl -i -a` was a no-op (no new `FocusIn`) and control `requestFocus` stayed `UNKNOWN` | Force a focus cycle on another client window before `wmctrl -i -a`, producing a fresh `FocusIn` on the dialog; verified in local Xvfb + openbox probe (`02cf2677`) |
| 52073147880 / `02cf2677` | 2026.1 **success**; 2026.3.2 focus tests and log audit passed, but `ToolWindowActionsFailureAndCancelMockE2ETest` failed the cancellation assertion: with the 1.5 s mock stream, row 1 applied at 38.369 s just before the Cancel click took effect (cancel logged 39.902 s), so the file changed | Slow the mock generate stream to 6 s for the cancellation phase only (restored afterward), guaranteeing Cancel lands while row 1 is streaming (`c70ce37d`) |
| 52076356352 / `c70ce37d` | 2026.1 **success**; 2026.3.2 **all tests and XML/screenshot checks passed**; only the raw-log audit failed on exact platform teardown/index-reload races: `ApplicationImpl - Failed to save settings` (`force leave modal` during driver exit), `VfsAwareMapReduceIndex - Storage already closed:` with `ClosedStorageException`, and `UnindexedFilesScanner - Error while scanning` (`"this.myRegisteredIndexes" is null`) during plugin reload/exit | Add exact stack-marked audit tolerances for those three platform messages (no broad message matching), verified against downloaded logs (`2924005f`) |
| 52078930862 / `2924005f` | 2026.1 **success**; 2026.3.2 focus, cancellation, and log-audit teardown tolerances passed, but (a) `SettingsTestTranslationAndReopenSetupE2ETest` threw `IllegalComponentStateException: component must be showing` inside AssertJ `scrollToMaximum` while the newly-shown Advanced panel was still laying out, and (b) `ToolWindowTranslateE2ETest` log had a platform `PerformanceWatcherImpl - UI was frozen for 5439ms` SEVERE caused by Ultimate's auto-trial opening its built-in JCEF trial tab (`TrialTabVisionContent`) before test actions | Wait until the Advanced scroll bar reports `isShowing()` and set its `value` directly instead of AssertJ mouse scrolling; tolerate exact `PerformanceWatcherImpl` freeze summary only in logs containing `TrialTabVisionContent - Will open TRIAL_ACTIVE tab` (`9c538cc4`) |
| 52083004820 / `56847318` | Cancelled: the first push of the settings-scroll/audit-trial change failed both targets' `compileTestUiKotlin`/`compileTestUiCurrentKotlin` with `Function invocation 'isShowing()' expected` at `SettingsTestTranslationAndReopenSetupE2ETest.kt:79` (observed and fixed before any test executed) | Correct the Kotlin call to `component.isShowing()` in `9c538cc4`; the cancelled run is not a test result |
| 52083046978 / `9c538cc4` | 2026.1 and 2026.3.2 both green except `ToolWindowActionsFailureAndCancelMockE2ETest`: (a) after the second Scope click the scan ran `scope=Project` but the 2026.1 toolbar label stayed stale `Module` (UI hierarchy confirmed), and (b) on 2026.3.2 the posted Rescan click was asynchronous, so the following Translate click ran while the scan was busy and was ignored (`Translation already in progress`) | Wait for `driver.ui.robot.waitForIdle()` after posted action clicks, and nudge/reactivate the toolbar while waiting for Scope label plus scan Idle/counts (`9e404476`) |
| 52086196987 / `9e404476` | None - **final green hosted run**: both targets 11/11 testcases, XML/freshness/screenshot guard, OCR audit, and raw-log audit all passed | - |

All CI fixes after `0c85b8d4` are test-harness/test-code, audit-script, and workflow-only; no
production code (`src/main`) changed (`f7f4d267..9e404476`).

## 4. Explicit limits

- Hosted CI validates Linux mock mode under Xvfb/openbox with both pinned IDE versions. It does
  not run real Ollama mode, macOS, or Android Studio, and it does not replace the local Windows
  real-mode smoke.
- Linux screenshots still use the documented non-Windows crop fallback (17 stderr lines per
  target, allowed only by the explicit Linux CI flag; activation failures still fail the guard).
- The workflow's 75-minute job timeout remains above the observed ~26-minute final run.
- Linux window activation requires `xdotool` **and** `wmctrl`, installed by the workflow
  preflight; missing tools or missing focus are reported and fail activation rather than
  silently skipping. Activation uses EWMH `wmctrl -i -a` (after a brief focus cycle on another
  client to force a Java `FocusIn`) and never calls the focus-breaking `xdotool windowfocus` on
  the target.
- Raw-log audit: every CI-era tolerance anchors an exact platform message to matching
  stack/context: Linux-scoped profiler mismatch, exact Ultimate enable/shutdown/plugin-reload
  races, the `CompositeBinaryBuilderMap`/`VfsAwareMapReduceIndex`/`UnindexedFilesScanner`
  index-dispose races with their exception stack markers, `ApplicationImpl - Failed to save
  settings` with `force leave modal` at driver exit, and `PerformanceWatcherImpl` UI-freeze
  diagnostics in logs showing Ultimate's built-in trial JCEF tab auto-open. Two pre-existing
  Windows-phase tolerances (`MapReduceIndex - java.io.IOException`, `RegistryUpdater - Could
  not apply registry value`) are message-prefix-only, as reviewed in those earlier phases; the
  trial-JCEF freeze tolerance is log-scoped, so a product-caused freeze in that same test log
  would be masked (recorded residual risk in §6). Any other SEVERE/ERROR fails.

## 5. Retained local evidence

The final run artifacts and logs are archived locally under
`eval/reports/e2e_artifacts_2026-12-26/phase7_ci/hosted_run_52086196987/` (git-ignored):
`run.json`, `ci.log`, `summary.txt`, and both `ui-e2e-ide-2026.*` download trees. The earlier
first-green run remains archived under `hosted_run_52043787095/`. The authoritative copies are the
GitHub Actions run page and attached artifacts for run `52086196987`.

## 6. Independent review (final)

Reviewer: `opencode-go/deepseek-v4.1-flash:high` (fresh independent review; read-only). Report:
`eval/reports/e2e_ci_validation_review2_flash_2026-12-27.md`. Verdict: **SOUND WITH MINOR
NOTES** — no P0, no P1. Verified: run/artifact facts, 16 prior failed/cancelled runs honestly
listed, `src/main` unchanged from `f7f4d267` to `9e404476`, gates not improperly weakened
(activation failures still fail; exact stack/context audit tolerances; OCR strict in CI),
X11 activation loop and settings scroll/cancellation fixes safe.

P2 notes (non-blocking; no source change after the final green commit `9e404476`/
`3ffc74f4` so the reviewed CI result remains the shipping source state):
- Report §4 wording clarified: two pre-existing Windows-phase audit tolerances are
  message-prefix-only; the trial-JCEF freeze tolerance is log-scoped and records a disclosed
  residual risk of masking a product freeze in the same test log.
- `BaseUiTest`/`RichProjectLocaleMockE2ETest` wrap `driver.ui.robot.waitForIdle()` in
  `runCatching`; a wait failure would degrade to the pre-fix async-click race (false flake, not
  a false green) rather than failing loudly.
- `SettingsTestTranslationAndReopenSetupE2ETest` `component is JScrollBar` silently no-ops on
  a type mismatch; the subsequent 30 s labels wait still fails loudly without naming the scroll
  step.
- Linux `WindowActivation` selects the newest same-title wmctrl client without a PID check;
  safe in the single-IDE Xvfb session, noted for future multi-IDE use.
- Linux `.idea` cleanup before the empty-project second launch is disclosed and narrows cached
  `.idea` reopen coverage on CI.
