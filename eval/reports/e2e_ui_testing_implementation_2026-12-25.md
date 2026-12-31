# E2E UI Testing Implementation — Onboarding + Tool Window Operation

Date: 2026-12-25 (local execution carried into 2026-12-26)
Branch: `feature/e2e-ui-testing` (based on `ea3c73dd`)
Plan: `eval/plans/2026-12-25-e2e-ui-testing.md` (including §11 Implementation Amendments)
Plan reviews: `eval/reports/e2e_ui_plan_review_flash_{1..5}_2026-12-25.md`

## 1. Outcome

Implemented real IntelliJ-platform end-to-end UI tests for LocalizePipe onboarding and tool-window
operation on both approved IDE targets:

| Target | IDE build | Gradle task | Test worker | Suite size |
| --- | --- | --- | --- | --- |
| 2026.1 (baseline) | `261.22158.277` (`IdeProductProvider.IU`) | `testUi` | Java 21 (JBR 21.0.8) | 5 testcases |
| 2026.3.2 (current stable) | `263.9005.84` (`IdeInfo.IdeaUltimate` via `ide-starter-product-idea-ultimate`) | `testUiCurrent` | Java 25 (Zulu 25.0.4.1) | 5 testcases |

The suite contains four Starter/Driver E2E scenarios plus one offline mock-contract test.
Both targets pass Gate 4 double-run verification, the existing unit suite remains green, frozen
paths are untouched, and the XML result guard accepts both target outputs.

| Target | Gate run 1 | Gate run 2 | Result |
| --- | --- | --- | --- |
| 2026.1 (`testUi`) | PASS — 5/5, `e2e_artifacts_2026-12-25/testUi_run1` | PASS — 5/5, `e2e_artifacts_2026-12-25/testUi_run2` | All green |
| 2026.3.2 (`testUiCurrent`) | PASS — 5/5, `e2e_artifacts_2026-12-25/testUiCurrent_run1` | PASS — 5/5, `e2e_artifacts_2026-12-25/testUiCurrent_run2` | All green |

Final supporting gates: XML guard passes both targets and rejects missing/failing/missing-case
fixtures; existing unit suite `603 tests / 0 failures / 0 errors / 6 skipped` (82 suites);
frozen paths clean; CI workflow YAML parses with no local paths or secrets.

Run details:
- 2026.1 run 1: `BUILD SUCCESSFUL in 6m 21s`; XML start timestamps `2026-12-26T01:52:47Z`–`01:57:11Z`.
- 2026.1 run 2: `BUILD SUCCESSFUL in 6m 32s`; XML start timestamps `2026-12-26T01:59:21Z`–`02:03:53Z`.
- 2026.3.2 run 1: `BUILD SUCCESSFUL in 6m 16s`; XML start timestamps `2026-12-26T02:06:07Z`–`02:10:23Z`.
- 2026.3.2 run 2: `BUILD SUCCESSFUL in 6m 12s`; XML start timestamps `2026-12-26T02:12:36Z`–`02:16:51Z`.


## 2. Build and Source-Set Wiring (`build.gradle.kts`)

- IntelliJ Platform Gradle Plugin upgraded to `2.20.1`; base `intellijIdea("2026.1")` remains
  `testUi`.
- Added `intellijPlatformTesting.testIdeUi.registering` task `testUiCurrent` targeting
  `IntelliJPlatformType.IntellijIdea` version `2026.3.2`. IPGP auto-creates
  `src/testUiCurrent`; no manual `testClassesDirs`/`classpath` overrides are used.
- Shared E2E harness/mock/fixture sources live in `src/testUiShared/kotlin` and
  `src/testUiShared/resources`; both target source sets add those directories plus
  `sourceSets["main"].output` to compile/runtime classpaths. Each target compiles shared
  sources separately with its own `TargetIdeAdapter.kt` because Starter 261/263
  `TestCase`/`CIServer` descriptors differ binary-incompatibly.
- `afterEvaluate` replaces IPGP's default 261 Starter dependency on
  `testUiCurrentImplementation` with Starter `263.9005.84` artifacts
  (`ide-starter-squashed/junit5/driver`, `ide-starter-product-idea-ultimate`,
  `driver-client/sdk/model`).
- `testUi` explicitly pins runtime-scoped Starter 261 API artifacts on compile/runtime
  (`junit-jupiter-api/engine 5.13.4`, `junit-platform-launcher 1.13.4`,
  `kodein-di-jvm 7.26.1`); `testUiCurrent` pins the Starter 263 driver artifacts.
- IPGP's 2026.1 platform dependency pins `kotlin-stdlib:2.1.20`, which rejected Kotlin 2.4
  metadata during Starter shutdown (`Debug metadata version mismatch`); both test classpaths
  force `org.jetbrains.kotlin:kotlin-stdlib:2.4.10`.
- Compilation stays Kotlin/JVM 21. Only the `testUiCurrent` `Test` launcher uses the Java 25
  toolchain required by Starter 263 class file version 69.
- Each `Test` task sets `ui.test.screenshots.path` to its own directory:
  `build/reports/ui-test-screenshots/testUi` and `.../testUiCurrent`.

## 3. Shared Harness, Mock Ollama, and Fixture

### 3.1 `MockOllamaServer.kt` + `MockOllamaServerTest.kt`

- Loopback HTTP server bound to `127.0.0.1:11434`; fails fast if the port is busy rather than
  using a fallback port.
- Implements `/api/version` (`0.35.0`), `/api/tags` (installed `translategemma:12b` and
  `index-translate:9b`), `/api/show`, `/api/generate`, `/api/pull`, `/api/delete`, and unload
  requests (`keep_alive: 0`).
- Records method/path/body and classifies translation requests (`/api/generate` with non-zero
  prompt), extracts prompt/base text, and maps `Settings→Einstellungen`, `Welcome→Willkommen`,
  `Save→Speichern`, `Cancel→Abbrechen`, `LocalizePipe Sample→Meine App`; unload requests are
  excluded from translation assertions.
- Contract assertions are folded into one `@Test
  mockContractCoversRequestClassificationPromptExtractionTranslationsAndEndpoints()` so the
  cross-target suite has exactly five testcases.

### 3.2 Fixture (`src/testUiShared/resources/test-projects/basic-android-project/`)

- Minimal `src/main/res/values/strings.xml` (`app_name=LocalizePipe Sample`,
  `welcome_message=Welcome`, `action_save=Save`, `action_cancel=Cancel`,
  `dialog_title=Settings`) and `values-de/strings.xml` (`app_name=Lokalisierung`).
- `build.gradle.kts` (`minSdk = 24`) and `settings.gradle.kts` satisfy profile resolution
  without Android plugin/Gradle sync.
- `UiTestFixtures.kt` copies the fixture into a temp dir, computes deterministic binding IDs
  (`sha256Hex("ANDROID_RES:res|de|values-de").take(16)`), and seeds configured project settings
  (schema v2, `ANDROID_RES:res` root scope, `de` language and canonical binding) for the
  operation scenarios.

### 3.3 `BaseUiTest.kt`, `TargetIdeAdapter.kt`, `WindowActivation.kt`

- Per-target adapters:
  - `src/testUi/.../TargetIdeAdapter.kt`: `IdeProductProvider.IU`, version `2026.1`, 4-arg
    `CIServer.reportTestFailure`, `frame.waitForIndicators(5.minutes)`, and clean
    `profilerRunConfigurations.xml` seeded into context before launch.
  - `src/testUiCurrent/.../TargetIdeAdapter.kt`: `IdeInfo.IdeaUltimate` via the product-artifact
    extension `com.intellij.tools.ide.starter.product.idea.ultimate.IdeaUltimate`
    (`ide-starter-product-idea-ultimate`), version `2026.3.2`, 7-arg `CIServer.reportTestFailure`, `@OptIn(ManualWaitForIndicators::class)`
    `waitForIndicators(5.minutes)`; fail-on-IDE-exception delegates to
    `NoCIServer` + JUnit `fail`.
- `runWithIde` validates `path.to.build.plugin` and `ide.test.version`, installs fail-on-IDE-
  exception CI server, creates unique Starter context per target/test, sets trusted-project/no-
  tips options, suppresses unrelated paid plugins `org.jetbrains.completion.full.line,Docker`,
  deletes stale `options/localizepipe-onboarding.xml` for a fresh-install contract, installs
  the built plugin ZIP, launches IDE + Driver, and wraps `useDriverAndCloseIde`.
- Driver starts with no pre-block `waitForIndicators`: the first-run modal wizard blocks
  project indexing/indicators. Scenarios call `waitForIdeReady(frame)` after dismissing or
  finishing the wizard; it waits for indicators, maximizes the IDE frame, closes transient
  platform notifications, raises the IDE window, and waits for focus/window activation.
- `WindowActivation.kt` is Windows-only (no-op `true`/`null` elsewhere): raises title-matched
  `idea*` process windows above an always-on-top developer terminal using PowerShell/C#,
  retries via Driver `waitFor` (no `Thread.sleep` in tests), and returns foreground bounds so
  screenshots are cropped to the active IDEA window/dialog on Windows. Linux/Xvfb CI relies on
  the single virtual desktop.
- `screenshot()` captures through `driver.takeScreenshot(container)`, verifies the returned
  `full_screen.png` exists, crops to the active IDEA window on Windows, moves it to
  `ui.test.screenshots.path/<target>_<test>_<name>.png`, and cleans temporary capture dirs.
- Wait helpers use Driver's `waitFor` (`waitForCondition`, `waitForText`, `waitForFile`,
  `waitForDialog`, `waitForNoOpenedDialogs`). `performActionButton` waits for the unique
  accessible component to be enabled and physically clicks it (Driver's synchronous
  `performAction` blocks on modal dialogs).

## 4. Minimal Production Testability Hooks and Bug Fixes

All production edits are accessible names plus the DonePage fix and missing intention
description resource; no visible copy, settings keys, steering, or generated code changed.

- `src/main/kotlin/.../ui/onboarding/OnboardingWizard.kt`
  - Accessible names: `LocalizePipe.Onboarding.{Back, Next, Finish, NotNow, Verify.Run,
    SourceLocale, LanguageSearch, Target.<tag>}`; `Next` switches to `.Finish` on Done;
    `createJButtonForAction` names the `Not now` cancel button.
  - **DonePage stale summary bug fixed**: summary is now held in one `WrappingText`, refreshed
    in `component()` and `onEnter()`, so it reflects committed mode/targets. Reproduced first
    by temporarily restoring the old eager summary; evidence under
    `eval/reports/e2e_done_summary_repro_{gradle.log,test.xml,failure.png}` (failure at
    "Done summary shows Small hybrid and de (German)"; screenshot/OCR shows
    `target languages: —`).
- `src/main/kotlin/.../ui/swing/LocalizePipeSwingPanel.kt`
  - Accessible names on panel/toolbar affordances: `LocalizePipe.Panel.{SetupHintButton,
    EmptyStateFinishSetup}`, `LocalizePipe.Toolbar.{Scope, Rescan, TranslateOrCancel,
    TranslateSelected, DeleteTranslation, Languages, LocaleReadiness, FinishSetup, Settings}`.
- `src/main/kotlin/.../settings/LocalizePipeSettingsConfigurable.kt`
  - Accessible names: `LocalizePipe.Settings.{SourceLocale, OllamaBaseUrl, KeepModelLoaded,
    KeepLoadedMinutes, SourceOrderSync, SyncTranslationOrder, CommitPreflight, TestSourceText,
    TestTargetLocale, TestTranslation, TestStatus, TestResult, Advanced}` and
    `LocalizePipe.Settings.ScrollBar` on the root `JBScrollPane` vertical scrollbar.
- `src/main/resources/intentionDescriptions/OpenLocalizePipeIntentionAction/description.html`
  - Added missing intention description so `SearchableOptionsRegistrarImpl` stops logging
    `Intention Description Dir URL is null: LocalizePipe; OpenLocalizePipeIntentionAction`
    as platform SEVERE when Settings opens (fixed after full-suite run 261b log).

## 5. E2E Scenarios (all per target, 5 testcases)

1. `PluginStartupSmokeTest.startupOpensFirstRunOnboardingAndSkipsCleanly()`
   - Asserts auto-opened `LocalizePipe setup`; `Not now` → `Skip setup?` → `Skip setup`
     closes cleanly; waits IDE ready; dialog absent; screenshot
     `smoke-startup-ready`.
2. `OnboardingWizardE2ETest.completesFirstRunSetupAndPersistsCanonicalProjectSettings()`
   - Walks Welcome → Prerequisites (`Ollama 0.35.0 answering`) → Mode (`Small hybrid`
     selected) → Models (`TranslateGemma 12B`, `Index-Translate 9B`, `installed`) → Verify
     (regex `Into German, answered in \d+ s: Einstellungen`, failure sentence absent) →
     Languages (`en` default, search `German` filters to `de (German)` checkbox, `(1
     selected)`) → Files → Context → Done summary (`Small hybrid` and `de (German)`).
   - Verifies `src/main/localizepipe-settings.json` schema v2, `ANDROID_RES:res`, `de`
     language, deterministic binding ID, `platformTag=de`, `qualifier=values-de`,
     `localeTag=de`, `originOperationId=auto-bind-settings-save`; source/target XML unchanged;
     no source-hashes file yet; mock `/api/version`, `/api/tags`, `/api/generate` with base
     text `Settings`. Screenshots: `welcome`, `verify-passed`, `languages`, `done`.
3. `ToolWindowTranslateE2ETest.scanTranslateAndWriteTranslationsFromToolWindow()`
   - Seeds configured project; opens LocalizePipe tool window; asserts initial scan summary
     `Strings: 4 | Locale rows: 4`, `Detected locales: ... de (German)`, grouped table rows
     (`welcome_message` Missing / `Welcome` / raw tag `de`; sentinel `app_name` absent);
     screenshot `initial-scan`.
   - Physical click `LocalizePipe.Toolbar.TranslateOrCancel`; waits for `values-de/strings.xml`
     to contain `Willkommen`, `Speichern`, `Abbrechen`, `Einstellungen`; verifies sentinel
     `Lokalisierung` preserved, base text never overwrites translation, source XML unchanged;
     awaits post-translation rescan (`Strings: 0 | Locale rows: 0`, Rescan enabled); verifies
     settings JSON valid and `localizepipe-source-hashes.json` exists; mock `/api/generate`
     and `/api/tags` observed. Screenshots: `post-translation`, `post-rescan`.
4. `SettingsTestTranslationAndReopenSetupE2ETest.settingsTestTranslationAndReopenSetupSkipFlow()`
   - Opens Settings from unique toolbar action; explicitly selects target `de (German)`, enters
     `Settings`, clicks `Test translation`, waits for `Test succeeded` and result
     `Einstellungen`; verifies mock `/api/generate` base text `Settings`; screenshot
     `settings-test-success`.
   - Expands `Advanced`, scrolls `LocalizePipe.Settings.ScrollBar` to maximum, asserts exact
     labels `Ollama base URL`, `Keep model loaded after translation`, `Keep loaded for
     (minutes)`, `Keep translated XML in source order`, `Sync all translation files now`,
     `Enable commit translation pre-flight`, and URL value `http://127.0.0.1:11434`; closes
     Settings via `Cancel`.
   - Reopens setup through unique accessible toolbar `LocalizePipe.Toolbar.FinishSetup`
     (`openOnboardingWizard(OnboardingEntryPoint.startPage())`, same entry as registered
     action; no blocking `invokeAction`); asserts Welcome; `Not now` → `Skip setup?` →
     `Continue setup` keeps wizard open; `Not now` → `Skip setup` closes both and leaves tool
     window open; no opened dialogs. Screenshot `reopened-wizard`.

## 6. Environment Findings and Resolutions

- 2026.1 platform SEVERE `ProfilerRunConfigurationsManager` state for macOS-only
  `JVMDTraceProfilerConfiguration`; fixed by seeding a valid clean `profilerRunConfigurations.xml`
  in the 2026.1 adapter (no profiler plugin suppression).
- Unrelated paid bundled plugins (`org.jetbrains.completion.full.line`, Docker) logged SEVERE
  state/serialization races during startup; suppressed with `idea.suppressed.plugins.id`
  (plugins not LocalizePipe dependencies; fail-on-IDE-exception unchanged).
- 2026.3.2 Ultimate product auto-starts a 30-day trial and displays a notification balloon over
  the tool-window toolbar; `dismissTransientNotifications` best-effort closes that platform
  `Close` balloon before toolbar actions/screenshots. In the final captures the trial editor
  tab/promo panel (`Your free Ultimate subscription trial is active`) remains visible in the
  editor area, and a platform "Cannot update plugin — Unable to identify where Localizepipe was
  installed from" balloon can remain at the bottom-right of smoke/post-rescan/post-translation
  frames; neither overlaps the tested tool-window toolbar/table or Settings controls.
- Driver's `performAction` and `invokeAction` block remote calls while modal dialogs run;
  physical clicks on unique accessible controls are used for modal-producing toolbar actions,
  and Settings Cancel/Finish-setup flows are driven through UI controls.
- `Escape` did not close Settings on 2026.3.2; test clicks the dialog `Cancel` button.
- Starter capture returns a prefixed path; screenshot helper moves the returned file. Windows
  captures are cropped to the active IDEA window; full-screen captures in Xvfb need no crop.
- Frame resizing was deferred from `runWithIde` to `waitForIdeReady` so the startup modal
  onboarding dialog never overlaps a main-frame resize; dialog screenshots are cropped to the
  dialog window and need no resize before onboarding completes.
- Developer desktop always-on-top Windows Terminal: `WindowActivation` raises the IDE window
  (Windows-only) and is a no-op elsewhere; logs show no `[e2e] window activation did not
  confirm` lines in passing runs.

## 7. Verification Evidence

### 7.1 Full E2E runs (Gate 4)

All four final Gate runs used `--rerun-tasks --console=plain` via a visible titled console
(`run_gradle_visible.bat`), fresh temp project copies, and fresh Starter context directories
(`out/ide-tests/tests/IU-<build>` was removed before every run). Each run produced exactly five
JUnit XML testcases, zero skipped/failed/errored, ten PNG screenshots, and distinct fresh XML
timestamps. Runs were executed isolated (no concurrent agent shell commands) to avoid developer
desktop focus/mouse interference with real Driver clicks and window raising.

| Run | Task | Command log | Duration | XML timestamps (UTC) | Result | Snapshot |
| --- | --- | --- | --- | --- | --- | --- |
| 2026.1 run 1 | `testUi` | `e2e_gate4_261_run1f.log` | 6m 21s | 01:52:47–01:57:11 | PASS 5/5 | `testUi_run1` |
| 2026.1 run 2 | `testUi` | `e2e_gate4_261_run2f.log` | 6m 32s | 01:59:21–02:03:53 | PASS 5/5 | `testUi_run2` |
| 2026.3.2 run 1 | `testUiCurrent` | `e2e_gate4_263_run1g.log` | 6m 16s | 02:06:07–02:10:23 | PASS 5/5 | `testUiCurrent_run1` |
| 2026.3.2 run 2 | `testUiCurrent` | `e2e_gate4_263_run2g.log` | 6m 12s | 02:12:36–02:16:51 | PASS 5/5 | `testUiCurrent_run2` |

One harness robustness issue found during Gate repetition: resizing the IDE frame before the
startup modal wizard opened could race with startup UI repaint on 2026.3.2. Frame maximization
was moved to `waitForIdeReady` (after the wizard is dismissed/finished); dialog captures are
cropped to the active window, so onboarding screenshots remain clean without resizing while
modal. All four Gate runs above were executed after that change on frozen code.

#### testUi_run1 (testUi)

- Result: **PASS** — 5 testcases, 0 failures, 0 errors, 0 skipped.
- Snapshot: `eval/reports/e2e_artifacts_2026-12-25/testUi_run1/` (`gradle.log`, `results/TEST-*.xml`, `screenshots/*.png`, `ide_log_audit.txt`).
- IDE log audit: 0 `SEVERE`, 0 ` ERROR `, 0 `[e2e]` activation warnings across the four IDE logs; 261 logs contain one harmless `Click was unsuccessful on IdeFrameImpl` from focus setup per test, 263 logs contain none.
- XML start timestamps (UTC): MockOllamaServerTest `2026-12-26T01:52:47.927Z` (0.408s), OnboardingWizardE2ETest `2026-12-26T01:52:48.379Z` (98.848s), PluginStartupSmokeTest `2026-12-26T01:54:27.229Z` (72.564s), SettingsTestTranslationAndReopenSetupE2ETest `2026-12-26T01:55:39.795Z` (91.592s), ToolWindowTranslateE2ETest `2026-12-26T01:57:11.388Z` (77.664s).

#### testUi_run2 (testUi)

- Result: **PASS** — 5 testcases, 0 failures, 0 errors, 0 skipped.
- Snapshot: `eval/reports/e2e_artifacts_2026-12-25/testUi_run2/` (`gradle.log`, `results/TEST-*.xml`, `screenshots/*.png`, `ide_log_audit.txt`).
- IDE log audit: 0 `SEVERE`, 0 ` ERROR `, 0 `[e2e]` activation warnings across the four IDE logs; 261 logs contain one harmless `Click was unsuccessful on IdeFrameImpl` from focus setup per test, 263 logs contain none.
- XML start timestamps (UTC): MockOllamaServerTest `2026-12-26T01:59:21.337Z` (0.415s), OnboardingWizardE2ETest `2026-12-26T01:59:21.790Z` (102.409s), PluginStartupSmokeTest `2026-12-26T02:01:04.201Z` (73.677s), SettingsTestTranslationAndReopenSetupE2ETest `2026-12-26T02:02:17.881Z` (95.835s), ToolWindowTranslateE2ETest `2026-12-26T02:03:53.719Z` (78.844s).

#### testUiCurrent_run1 (testUiCurrent)

- Result: **PASS** — 5 testcases, 0 failures, 0 errors, 0 skipped.
- Snapshot: `eval/reports/e2e_artifacts_2026-12-25/testUiCurrent_run1/` (`gradle.log`, `results/TEST-*.xml`, `screenshots/*.png`, `ide_log_audit.txt`).
- IDE log audit: 0 `SEVERE`, 0 ` ERROR `, 0 `[e2e]` activation warnings across the four IDE logs; 261 logs contain one harmless `Click was unsuccessful on IdeFrameImpl` from focus setup per test, 263 logs contain none.
- XML start timestamps (UTC): MockOllamaServerTest `2026-12-26T02:06:07.276Z` (0.424s), OnboardingWizardE2ETest `2026-12-26T02:06:07.716Z` (94.578s), PluginStartupSmokeTest `2026-12-26T02:07:42.295Z` (71.231s), SettingsTestTranslationAndReopenSetupE2ETest `2026-12-26T02:08:53.528Z` (89.793s), ToolWindowTranslateE2ETest `2026-12-26T02:10:23.322Z` (78.039s).

#### testUiCurrent_run2 (testUiCurrent)

- Result: **PASS** — 5 testcases, 0 failures, 0 errors, 0 skipped.
- Snapshot: `eval/reports/e2e_artifacts_2026-12-25/testUiCurrent_run2/` (`gradle.log`, `results/TEST-*.xml`, `screenshots/*.png`, `ide_log_audit.txt`).
- IDE log audit: 0 `SEVERE`, 0 ` ERROR `, 0 `[e2e]` activation warnings across the four IDE logs; 261 logs contain one harmless `Click was unsuccessful on IdeFrameImpl` from focus setup per test, 263 logs contain none.
- XML start timestamps (UTC): MockOllamaServerTest `2026-12-26T02:12:36.051Z` (0.422s), OnboardingWizardE2ETest `2026-12-26T02:12:36.488Z` (90.643s), PluginStartupSmokeTest `2026-12-26T02:14:07.133Z` (74.557s), SettingsTestTranslationAndReopenSetupE2ETest `2026-12-26T02:15:21.691Z` (89.992s), ToolWindowTranslateE2ETest `2026-12-26T02:16:51.684Z` (74.771s).


### 7.2 Unit suite

Command: `call eval\scripts\run_gradle_visible.bat e2e_gate4_unit test --rerun-tasks --console=plain`
(`BUILD SUCCESSFUL in 1m 26s`).

- 82 suites, **603 tests, 0 failures, 0 errors, 6 skipped** (existing expected skips).
- Snapshot: `eval/reports/e2e_artifacts_2026-12-25/unit_run/` (`gradle.log`,
  `results/TEST-*.xml`, `summary.txt`).
- Unit suite ran after the production hooks/DonePage fix and while `BaseUiTest` was the only
  subsequent test-only harness edit (unit suite does not compile UI test sources).

### 7.3 XML guard, frozen paths, CI workflow

- **XML guard**: `node eval/scripts/check_ui_test_results.js <results>` passes on both
  final snapshots (`testUi_run1`, `testUiCurrent_run1`): "5 testcases across 5 suite(s), zero
  skipped/failed/errored" and rejects missing directory, injected `<failure>`, and missing
  expected suite/case fixtures with exit code 1. Record: `eval/reports/e2e_xml_guard_validation.txt`.
- **Workflow validation**: `.github/workflows/ui-tests.yml` parses with PyYAML (`pull_request`,
  `workflow_dispatch`; `ubuntu-latest`, 45-minute timeout; matrix 2026.1/Java 21/`testUi` and
  2026.3.2/Java 25/`testUiCurrent`; Node 22; Xvfb; per-target results/reports/screenshots;
  XML gate; unconditional diagnostics upload of reports/results/screenshots and IDE
  `log/reports/snapshots` only; `openbox` installed/started under Xvfb as window manager).
  Hardcoded-path/secret scan: none. Hosted run not executed locally.
- **Frozen paths**: `git diff --name-only -- eval/dataset eval/steering src/generated` is empty.
- **Production diff**: `build.gradle.kts` (+78/-? total 4 files, 162 insertions, 26 deletions);
  production Kotlin changes are accessible names plus the DonePage summary refresh; plus
  `intentionDescriptions/OpenLocalizePipeIntentionAction/description.html`.
- **Full status**: new E2E sources/scripts/workflow/report/reviews/artifacts untracked or
  modified as listed in `eval/reports/e2e_xml_guard_validation.txt` (`git status --short`).

### 7.4 Screenshot inspection

All **40 captured PNGs** across the four final runs (10 per run: 4 onboarding, 1 smoke, 2
Settings, 3 tool-window) were inspected by OCR (`eval/reports/e2e_ui_screenshot_ocr_audit.txt`)
and dimensions verified. Windows captures are cropped to the active IDEA window/dialog; the
audit contains no developer-desktop/terminal text. Dimensions: wizard dialogs `618x555`,
Settings dialog `996x741` (2026.1) / `900x700` (2026.3.2), IDE main frame `1534x910` (2026.1)
/ `1536x912` (2026.3.2).

Confirmed visible content per target (identical scenario results across both Gate runs):
- Onboarding `welcome`: `LocalizePipe setup`, Welcome, body paragraphs, `Not now`.
- Onboarding `verify-passed`: Verify page with `Into German, answered in 0 s: Einstellungen`.
- Onboarding `languages`: language search with `de (German)` target row visible.
- Onboarding `done`: Done + `Mode: Small hybrid (recommended)  target languages: de (German)`.
- Settings `settings-test-success`: Settings dialog with LocalizePipe configurable,
  target `de (German)`, `Test translation Test succeeded`, result `Einstellungen`, `Advanced`.
- Settings `reopened-wizard`: `LocalizePipe setup` Welcome page (reopened via Finish setup).
- Smoke `smoke-startup-ready`: project frame open, no onboarding dialog.
- ToolWindow `initial-scan`: LocalizePipe tool window with toolbar (`Project`, `Rescan`,
  `Translate`, `Delete translation`, `Languages`, `Finish setup`, `Settings`),
  `Detected locales: de (German)`, `Strings: 4 | Locale rows: 4`, `Missing` rows and
  `welcome_message`/`Welcome`/`de`.
- ToolWindow `post-translation` / `post-rescan`: translated/settled tool window state (text
  `Strings: 0`/locale rows settled in UI; exact `Strings: 0 | Locale rows: 0` asserted by test).
- On both targets the platform trial tab/promo panel (`Your free Ultimate subscription trial is
  active`) is visible in the editor area of full-frame screenshots; on 2026.1/2026.3.2
  smoke/post-rescan/post-translation frames a platform "Cannot update plugin — Unable to
  identify where Localizepipe was installed from" balloon may also be visible at bottom-right.
  These lie outside the tested LocalizePipe tool-window toolbar/table and Settings controls.
  `dismissTransientNotifications` is best-effort and mainly removes the overlaid trial
  notification balloon when present.

## 8. Deviations from the Reviewed Plan

Recorded in `eval/plans/2026-12-25-e2e-ui-testing.md` §11:

- Java 25 test-worker toolchain for `testUiCurrent` (CI matrix Java 21/25) because Starter 263
  class files require Java 25; compilation stays JVM 21.
- No pre-block `waitForIndicators`; scenarios call `waitForIdeReady` after the modal onboarding
  wizard is dismissed/finished.
- Settings reopened through the unique accessible `LocalizePipe.Toolbar.FinishSetup` toolbar
  control instead of Driver `invokeAction` (same `openOnboardingWizard(OnboardingEntryPoint.startPage())`
  entry; avoids blocking the single remote connection while the modal wizard is open, and
  avoids ambiguous visible-text clicks).
- Added scrollbar accessible name for deterministic Advanced scrolling; added Windows-only
  window activation/cropping helper for desktop interference; suppressed unrelated paid plugins;
  seeded clean profiler state; added missing intention description resource; closed the
  2026.3.2 trial notification balloon before toolbar actions/screenshots.
- Controlled reproduction of the DonePage stale-summary bug before restoring the fix.

## 9. Risks and Limits

- GitHub-hosted CI workflow is validated locally for YAML, commands, XML guard, and tool
  availability but has not yet run on GitHub. First-run risks: 2026.3.2 Ultimate startup and
  trial behavior on a fresh Linux environment, Ubuntu runner RAM (Small hybrid feasibility
  requires ≥ 8.7 GB; GitHub hosted runners typically provide ≥ 16 GB), Xvfb interaction, and
  first-time Starter IDE downloads (~2 GB) under the 45-minute job timeout.
- Windows window activation/cropping is a developer-desktop workaround; Linux CI uses the
  single Xvfb display path (no-op). On Windows, if window activation fails the screenshot
  helper logs `[e2e] ...` and falls back to an uncropped full-screen capture (all 40 final PNGs
  are cropped/clean; audit logs contain no activation warnings).
- The CI workflow starts `openbox` inside `xvfb-run` to provide a window manager for focus and
  window raising on Ubuntu (locally validated YAML/script only; first hosted run still needed).
- Raw run-2 IDE logs are retained in `testUi_run2/ide_logs` and `testUiCurrent_run2/ide_logs`;
  run-1 raw logs were overwritten by Starter context reuse during run 2, with the audited counts
  preserved in `ide_log_audit.txt` and full Gradle logs retained per run.
- The mock contract test covers request classification, prompt extraction, translation map/sanity,
  `/api/version`, `/api/tags`, `/api/generate` and unload separation; exercising `/api/show`,
  `/api/pull`, `/api/delete` endpoints in that unit test is a deferred minor coverage follow-up
  (handlers exist in `MockOllamaServer`).
- Deferred negative-path E2E coverage remains as documented in the plan (unreachable/old
  Ollama, failed verification/Test translation, completed-run Finish setup resume).

## 10. Artifact Index

- Plan: `eval/plans/2026-12-25-e2e-ui-testing.md`
- Plan reviews: `eval/reports/e2e_ui_plan_review_flash_{1..5}_2026-12-25.md`
- DonePage reproduction: `eval/reports/e2e_done_summary_repro_{gradle.log,test.xml,failure.png}`
- Run snapshots: `eval/reports/e2e_artifacts_2026-12-25/{testUi_run1,testUi_run2,testUiCurrent_run1,testUiCurrent_run2}/`
  (each: `gradle.log`, `results/TEST-*.xml`, `screenshots/*.png`, `ide_log_audit.txt`)
- Unit suite snapshot: `eval/reports/e2e_artifacts_2026-12-25/unit_run/`
- Evidence summaries at `eval/reports/e2e_ui_screenshot_ocr_audit.txt` and
  `eval/reports/e2e_xml_guard_validation.txt`; run snapshots include `gradle.log`,
  `results/TEST-*.xml`, `screenshots/*.png`, `ide_log_audit.txt`, `raw_logs_note.txt`, and
  run-2 raw `ide_logs/`.
- Earlier Gate 1–3 logs: `eval/reports/e2e_earlier_evidence/` (compile/task-probe logs and
  first passing smoke logs for both targets).
- Implementation review: `eval/reports/e2e_ui_implementation_review_flash_2026-12-25.md`
  (**SOUND WITH MINOR NOTES**; no P0/P1).

## 11. Independent Implementation Review and Resolution

Review verdict: **SOUND WITH MINOR NOTES** (no P0, no P1; artifact copied above). P2 notes
were handled as follows:

1. Report Starter selector wording corrected to `IdeInfo.IdeaUltimate` via the
   `ide-starter-product-idea-ultimate` product artifact.
2. Report trial/update-balloon wording corrected to best-effort dismissal and explicitly notes
   the remaining trial promo tab and occasional plugin-update balloon outside tested controls.
3. CI diagnostics upload narrowed to per-target reports/results/screenshots plus
   `out/ide-tests/tests/**/{log,reports,snapshots}/` instead of the full `out/ide-tests/tests`
   cache tree.
4. Xvfb focus risk addressed in the workflow by installing/starting `openbox` under
   `xvfb-run`; still explicitly pending first hosted CI verification.
5. Windows full-screen fallback on activation failure documented in Risks/Limits (no final
   capture affected).
6. `/api/show`, `/api/pull`, `/api/delete` contract-test assertions noted as a deferred minor
   coverage follow-up; core plan-required classification/extraction/map/version/tags/generate
   assertions remain covered.
7. Run-2 raw IDE logs retained in both run-2 snapshots, run-1 overwrite noted with audit
   retained, and earlier Gate 1–3 logs copied to `eval/reports/e2e_earlier_evidence/`.
