# End-to-End UI Testing for LocalizePipe (Onboarding + Tool Window Operation)

Status: PLANNED — three sequential v4.1 Flash-high plan reviews complete (review 1 REVISE,
reviews 2 and 3 SOUND WITH MINOR NOTES); all P1/P2 notes folded. Operator approved dual-target
coverage: **2026.1 baseline + 2026.3.2 current stable**. Amendment review 4 (REVISE: custom
source-set wiring, per-target Starter API compilation, CI per-target diagnostics) folded;
amendment re-review 5 **SOUND**. Awaiting operator approval to implement.
Branch: `feature/e2e-ui-testing` (created from `ea3c73dd`, `feature/commit-translation-preflight`).
Reference: `C:\Users\admin\Downloads\e2e.md` — adapted to this project, not followed blindly.

## 1. Scope and Interpretations

The reference asks for JetBrains Starter + Driver integration testing on JUnit 5 via the
IntelliJ Platform Gradle Plugin `testUi` task and `src/testUi` source set.

Operator decisions (planning Q&A):
- Production edits: **allow minimal accessible-name/testability hooks and targeted bug fixes**
  discovered during E2E; all production changes must be documented and justified.
- CI: **add a dedicated GitHub Actions UI-test job** (Ubuntu + Xvfb + XML guard + diagnostics).
- Scenarios: **4 high-value scenarios**.
- IDE coverage: **test both 2026.1 (project baseline) and current stable 2026.3.2**
  (build 263.9005.84, released 2026-12-17; latest stable as of planning). 2026.1 is neither
  current nor the oldest declared-compatible version (`sinceBuild = 253` -> 2025.3), but is the
  project's main build target. Current-stable E2E uses the same packaged plugin archive built
  against 2026.1, proving forward compatibility on the latest release; unit tests stay on the
  default 2026.1 target.
- "General operation of the terminal": the plugin has no integration with the IDE Terminal
  tool window. Planning interprets this as the plugin's own operational surfaces: the
  **LocalizePipe onboarding wizard** and the **LocalizePipe tool window** (scan, translate,
  toolbar/settings/finish-setup actions), plus the plugin Settings page reachable from it.
  If the operator meant IntelliJ's Terminal tool itself, there is no plugin surface there;
  that would be a separate, non-plugin task.

Primary risks to surface with E2E:
- First-run onboarding auto-open runs in real IDE mode (`OnboardingStartupActivity` skips only
  `isUnitTestMode`), so every fresh Starter context may see the setup dialog.
- Onboarding `LanguagesPage.writeTargets()` commits settings from a button handler through
  `blockOnWrite` on a pooled thread when called on EDT; closing the wizard may race the write.
- Onboarding `DonePage` builds its summary eagerly from `session.targets` and
  `session.settings.routingMode` while all page components are created before Languages
  commits; the Done page is expected to show `target languages: —` on a clean run instead of
  the chosen `de (German)` (and the mode text can be stale after a stored SPECIFIC run chooses
  Small). Plan expects the E2E assertion (summary contains `de (German)`) to expose this real
  bug; fix minimally by refreshing **both** mode and target text in `onEnter()` (or rebuilding
  the summary from current session state), never weaken the assertion.
- Onboarding `VerifyPage` auto-runs on enter and uses live Ollama HTTP endpoints; tests need a
  deterministic local Ollama-compatible mock.
- Tool window translation performs background scans/translations and writes files via
  `WriteCommandAction`; assertions must poll disk/UI states, never sleep.
- Onboarding and settings currently have few stable accessible names; adding minimal names is
  authorized, but visible text and behavior must not change.

## 2. Phase 0 Discovery (Repository Facts)

Already verified by static inspection:

| Item | Value |
| --- | --- |
| Gradle wrapper | Gradle `9.4.0` (`gradle/wrapper/gradle-wrapper.properties`) |
| IntelliJ Platform Gradle Plugin | `2.18.1` — **must upgrade to `2.20.1`** for built-in `testUi`/`src/testUi` |
| Main build/target IDE | `intellijIdea("2026.1")` (build `261`, < 262) |
| Current stable IDE (new target) | IntelliJ IDEA `2026.3.2`, build `263.9005.84` (released 2026-12-17) |
| Starter IDE selector / API | Per-target compiled adapters: 2026.1 uses `IdeProductProvider.IU` (Starter `261.22158.277`, 4-arg `CIServer.reportTestFailure`); 2026.3.2 uses product-artifact Kotlin extension `IdeaUltimate` (`com.jetbrains.intellij.tools:ide-starter-product-idea-ultimate:263.9005.84`, 7-arg `CIServer.reportTestFailure`). Starter `TestCase`/`CIServer` binary descriptors differ between 261 and 263; never share compiled classes across targets. |
| Target matrix | `testUi` -> 2026.1 source set `src/testUi`; custom `testUiCurrent` -> 2026.3.2 source set `src/testUiCurrent`; both compile shared sources (`src/testUiShared`) separately with their own `TargetIdeAdapter.kt`. |
| Kotlin / JVM | Kotlin `2.4.10`, Java/Kotlin target `21` |
| Existing tests | JUnit 4 (`junit:junit:4.13.2`), 603 tests / 6 skipped / 0 failures / 82 suites |
| Plugin ID | `de.aarondietz.LocalizePipe` |
| Tool window ID | `LocalizePipe` (`LocalizePipeToolWindowFactory`, Swing panel) |
| Actions | `LocalizePipe.FinishSetup` (`FinishSetupAction`); intention action `OpenLocalizePipeIntentionAction` |
| Configurable | `de.aarondietz.localizepipe.settings.project` → `LocalizePipeSettingsConfigurable` |
| VCS integration | `TranslationPreflightCheckinHandlerFactory` (`checkinHandlerFactory`) |
| Startup behavior | `OnboardingStartupActivity` auto-offers wizard once per installation in non-unit-test mode |
| UI framework | Swing (`JDialog`/`DialogWrapper`, `JPanel`, `JTree`, `JTable`, `JBTextField`) |
| External dependency | Ollama HTTP API, default `http://127.0.0.1:11434`; version floor `0.35.0` |
| Endpoints used | `/api/version`, `/api/tags`, `/api/show`, `/api/generate` (NDJSON stream), `/api/pull`, `/api/delete` |
| Host display | Windows desktop; port `127.0.0.1:11434` currently free |
| CI | only `.github/workflows/release-on-tag.yml` exists |
| Existing production hooks/seams | `settingsOverride`, `installedModelsPreview`, render seams; no accessible-name test hooks |
| Existing UI test approach | unit-level render tests only (`PanelScenarioGalleryTest`, `WizardPageRenderTest`, etc.) |

Post-upgrade discovery (Phase 1): run `intellijPlatformInfo --output=build/reports/intellij-platform/.../info.json`
and `tasks --all` via the visible-console launcher (avoid `--group="intellij platform"`
because the launcher strips embedded quotes); filter task output for `testUi`, and record
plugin ID, target IDE, registered tasks, and confirm `testUi` exists.

## 3. Phase 1 — Build and `testUi` Configuration

Edit `build.gradle.kts` only:
- Plugin version `org.jetbrains.intellij.platform` `2.18.1` → `2.20.1`.
- Keep base target `intellijIdea("2026.1")`, Java/Kotlin 21, existing `testFramework(Platform)`
  and JUnit 4 for unit tests untouched.
- Register a second Starter UI-test task targeting current stable **2026.3.2** and rely on
  IPGP 2.20.1 automatic custom-entry wiring:
  ```kotlin
  val testUiCurrent by intellijPlatformTesting.testIdeUi.registering {
      type = IntelliJPlatformType.IntellijIdea
      version = "2026.3.2"
  }
  ```
  Verified IPGP 2.20.1 behavior: registering this task creates/reuses the **`testUiCurrent`**
  source set (`src/testUiCurrent`), configures Starter closest to that entry's target platform
  (including product artifacts for build >= 262), sets `testClassesDirs` to that source set's
  classes, sets `classpath = files(sourceSet.runtimeClasspath,
  task.intellijPlatformClasspathConfiguration)`, calls `useJUnitPlatform()`, wires
  `archiveFile = buildPlugin.archiveFile` / `path.to.build.plugin`, sets
  `ide.test.version` from the target product version when not overridden, creates
  `prepareSandbox_testUiCurrent`, and uses `build/test-results/testUiCurrent`.
  **Never override `testClassesDirs`/`classpath`** (that would drop the 2026.3.2 platform and
  product/Starter classpath and leave the auto-created source set unused). Do not add manual
  `testFramework(Starter)` speculatively; verify automatic wiring instead.
- Compile each target separately (Starter 261 and 263 `TestCase`/`CIServer` descriptors are
  **binary-incompatible**; “compile once and share classes” is invalid):
  - shared test sources/resources live in `src/testUiShared/kotlin/.../e2e/` and
    `src/testUiShared/resources/test-projects/basic-android-project/`;
  - 2026.1 adapter in `src/testUi/kotlin/.../e2e/TargetIdeAdapter.kt`;
  - 2026.3.2 adapter in `src/testUiCurrent/kotlin/.../e2e/TargetIdeAdapter.kt`.
  Configure both IPGP-created source sets (`testUi` and `testUiCurrent`) to include the shared
  Kotlin source dir and shared resources dir in addition to their own target adapter dir
  (configure when/after IPGP creates the source sets, e.g. source-set `configureEach`/
  matching hook or `afterEvaluate`; verify directories are present before compile). Shared
  sources compile twice, once in each source set against that target's Starter artifact.
- Add explicit `testUiRuntimeOnly("junit:junit:4.13.2")` and
  `testUiCurrentRuntimeOnly("junit:junit:4.13.2")` **only if** Starter's graph raises the
  documented JUnit Vintage/runtime error (verify at runtime; do not add speculatively).
- Configure target-specific screenshot dirs via system property
  `ui.test.screenshots.path`: `build/reports/ui-test-screenshots/testUi` for 2026.1 and
  `build/reports/ui-test-screenshots/testUiCurrent` for 2026.3.2 (set on each `Test` task in
  Gradle; helper also includes target token in filenames). Avoid cross-target/run overwrites.
- Confirm `defaultRepositories()` already present.
- Keep testUi/testUiCurrent out of `test`, `check`, `build` (built-in behavior).
- Do not hardcode conflicting JVM toolchain targets.
- Fallback if custom-entry source-set wiring proves impossible: configure separate per-target
  source sets/directories and keep shared tests compiled per target with target-specific
  adapters; a property that only changes the Gradle target version is **not** sufficient
  because adapter/Starter selector and `CIServer` signatures differ. Document whichever
  approach is verified.

Create:
- `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/` (shared tests/helpers)
- `src/testUiShared/resources/test-projects/basic-android-project/`
- `src/testUi/kotlin/de/aarondietz/localizepipe/e2e/TargetIdeAdapter.kt` (2026.1)
- `src/testUiCurrent/kotlin/de/aarondietz/localizepipe/e2e/TargetIdeAdapter.kt` (2026.3.2)

Gate 1:
- `tasks --all` lists both `testUi` (2026.1) and `testUiCurrent` (2026.3.2), plus their
  sandbox/result wiring; `intellijPlatformInfo` records both targets.
- Visible console invocation uses the established launcher pattern from prior features:
  `powershell -NoProfile -Command '$p = Start-Process -FilePath "cmd.exe" -ArgumentList
  "/c","call eval\scripts\run_gradle_visible.bat <log> <args...>" -PassThru -WindowStyle
  Normal; Write-Output $p.Id'`, then wait asynchronously via `bg_run` `Wait-Process` on the
  actual Gradle wrapper PID (never block the tool call).
- `tasks` / `tasks --all`: launcher's argument loop strips embedded double quotes
  (`%~1`), so do not pass `--group="intellij platform"` with spaces; run `tasks --all` and
  filter the log for `testUi`, or verify via `intellijPlatformInfo` JSON instead.
- `compileTestUiKotlin` **and** `compileTestUiCurrentKotlin` both exit 0; verify each target
  output includes shared test classes + its own `TargetIdeAdapter` class (separate
  compilations, not shared classes); resolve Starter 261 vs 263 product/Starter artifacts
  (`ide-starter-product-idea-ultimate:263.9005.84`) and verify source sets include shared
  dirs; copy logs to `eval/reports/` as evidence.
- Verify actual `ide.test.version` system-property values for both tasks (product marketing
  versions such as `2026.1` / `2026.3.2`, not build numbers; fail loudly if unknown/mismatched
  in adapter). Record task source-set classpaths and result/report dirs.
- Optional early probe: run smoke on `testUiCurrent` to verify 2026.3.2 IDE downloads/launches
  with its adapter's `IdeaUltimate` selector; record any Starter/API/toolchain issue
  immediately.
- Gate 3 must also confirm the minimal fixture does not trigger a blocking Gradle
  import/sync dialog or IDE exception (it contains `build.gradle.kts` with `val minSdk = 24`
  for profile resolution); resolve fixture metadata minimally if it does and document.

## 4. Phase 2 — Harness, Mock Ollama, and Fixture

### 4.1 `BaseUiTest.kt`

Shared base and tests in `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/` compile
separately in each target source set. Per-target adapter files with the **same package/class
name** (`TargetIdeAdapter.kt`) in `src/testUi/kotlin/...` and `src/testUiCurrent/kotlin/...`
isolate incompatible Starter APIs:
- **2026.1 adapter** (compiled against Starter `261.22158.277`):
  - `TestCase(IdeProductProvider.IU, LocalProjectInfo(projectDir)).withVersion(version)` using
    `com.intellij.ide.starter.ide.IdeProductProvider`.
  - `CIServer` implementation overriding the exact **4-parameter**
    `reportTestFailure(testName, message, details, linkToLogs)` signature; fails the test via
    `org.junit.jupiter.api.fail { ... }` on any IDE exception/failure.
- **2026.3.2 adapter** (compiled against Starter `263.9005.84` + product artifact
  `com.jetbrains.intellij.tools:ide-starter-product-idea-ultimate:263.9005.84`):
  - `TestCase(IdeaUltimate, LocalProjectInfo(projectDir)).withVersion(version)` using the
    Kotlin extension `com.intellij.tools.ide.starter.product.idea.ultimate.IdeaUltimate`
    (`IdeProductProvider` no longer exists in 263; verify exact constructor/extension call at
    compile). The product artifact is supplied automatically by IPGP Starter for build >= 262.
  - `CIServer` implementation overriding the exact **7-parameter** `reportTestFailure(
    testName, message, details, linkToLogs, SyntheticTestKind, boolean, List<TestMetadata>)`
    signature (resolve exact imports/names from Starter 263); fails the test via
    `org.junit.jupiter.api.fail` on any IDE exception/failure.
- Shared `BaseUiTest` must not statically reference either Selector class or a fixed `CIServer`
  override signature; it calls `TargetIdeAdapter.testCase(projectDir, version)` and
  `TargetIdeAdapter.installFailOnIdeFailure()` (Kodein top-level `di = DI { extend(di);
  bindSingleton<CIServer>(overrides = true) { ... } }`, binding adapter's CIServer). Both
  adapters keep fail-on-IDE-exception behavior; never weaken it.
- `ide.test.version` is set by IPGP from `ProductInfo.getVersion()` (product marketing
  version, **not** build number; verify values in Gate 1). Shared helper requires it
  non-blank, passes to `.withVersion(version)`, and the adapter validates it matches its target
  (`2026.1` or `2026.3.2`); unexpected/unknown versions fail loudly. Do not assume Gradle
  property contains `261`/`263`.
- Use a unique `Starter.newContext` test name per test AND include the target IDE version
  token (e.g. `testName = "${baseName}-${versionToken}"`) so baseline/current artifacts do
  not collide; Starter hashes/sanitizes context names and IDE artifact dirs include product
  identity. Starter wipes `config` but preserves `system` (`IDEDataPaths.createPaths`);
  onboarding state is expected fresh per run because `OnboardingStore` lives in IDE config
  options — verify and document; if config is not fresh, isolate/reset appropriately before
  relying on auto-open.
- Install from `System.getProperty("path.to.build.plugin")` via
  `PluginConfigurator(this).installPluginFromPath(Path.of(pluginPath))`.
- `applyVMOptionsPatch` with `withXmx(2048)`,
  `addSystemProperty("idea.trust.all.projects", true)`,
  `addSystemProperty("ide.show.tips.on.startup.default.value", false)`.
  Add only proven-necessary unattended properties if a real blocker appears; document any.
- Fixture copying helper: recursively copy `basic-android-project` into JUnit 5 `@TempDir`;
  never mutate checked-in resources.
- Screenshot helper: reads `ui.test.screenshots.path` (Gradle sets target-specific
  `build/reports/ui-test-screenshots/testUi` or `.../testUiCurrent`; default
  `build/reports/ui-test-screenshots`), captures via `driver.takeScreenshot(...)` inside
  `try/finally`, unique filenames include target token + test/milestone; also capture on
  failure path.
- Shared wait helpers using `waitFor`, `waitForIndicators`, `shouldBe` etc. — no `Thread.sleep`.

### 4.2 `MockOllamaServer.kt`

In-process JDK `com.sun.net.httpserver.HttpServer` started before IDE launch and closed in
`finally`:
- Bind `127.0.0.1:11434` because real onboarding hardcodes `http://127.0.0.1:11434` and default
  settings also use it. Fail fast with a clear message if bind fails (e.g. local Ollama running)
  rather than silently talking to a real daemon.
- `GET /api/version` → `{"version":"0.35.0"}` (satisfies `OllamaVersionRequirement.MINIMUM`).
- `GET /api/tags` → `{"models":[{"name":"translategemma:12b"},{"name":"index-translate:9b"}]}`.
- `POST /api/show` → `{"parameters":"","modelfile":""}` (un-tuned profiles).
- `POST /api/generate` has **two request kinds**, both JSON bodies:
  1. **Unload request**: no `prompt` field, or `keep_alive == 0` (sent after each batch when
     keep-alive is disabled, default). Return HTTP 200 `{"done":true}` (JSON ack; callers only
     check status). Record separately as unload; exclude from translation-request assertions.
  2. **Translation request**: has `prompt` (and no unload keep-alive 0). Parse source text
     only from the final `Text: ` line:
     `prompt.lineSequence().lastOrNull { it.startsWith("Text: ") }?.removePrefix("Text: ")`
     (safer if steering/context contains "Text: "; do not use substring matching).
     Return deterministic NDJSON stream:
     `{"response":"<chunk>","done":false}\n{"response":"","done":true,"eval_count":5,"eval_duration":1000000000}\n`.
     Translation map keyed by exact base text (fixture base texts in §4.3):
     - `Settings` → `Einstellungen` (onboarding verification defaults target `de`),
     - `Welcome` → `Willkommen`, `Save` → `Speichern`, `Cancel` → `Abbrechen`,
       `LocalizePipe Sample` → `Meine App`;
     - fallback deterministic short text differing from source that passes **both**
       `TranslationSanity` (<= 60 chars, no reasoning markers, not echo) and
       `TranslationOutputValidator` (XML-safe, placeholders/tags preserved).
- `POST /api/pull` → minimal final NDJSON line if requested (not expected in happy path);
  `deleteModel` actually sends **`POST /api/delete`** with JSON body (accept POST and optionally
  DELETE) → 200; unknown endpoint → 404.
- Add a small JUnit 5 test in shared sources `src/testUiShared` (compiled per target, no IDE launch) for mock request classification
  (translation vs unload), final-line prompt extraction, and translation map/sanity; include it
  in expected testUi testcases (4 Starter scenarios + 1 mock-contract test = 5).
- Configure the JDK `HttpServer` with a small thread-pool executor (e.g.
  `Executors.newFixedThreadPool(4)`) so concurrent `/api/tags`, `/api/show`, `/api/generate`,
  and unload requests cannot serialize or deadlock; record request paths/bodies in
  thread-safe collections (translation requests separately from unloads) for assertions.
- Server is deterministic and offline. Start before IDE launch and close in `finally` even if
  `useDriverAndCloseIde` throws; ensure no stray port listener survives after each test.

### 4.3 Fixture `basic-android-project`

Minimal project copied to temp dir per test:
- `settings.gradle.kts`: `rootProject.name = "basic-android-project"`.
- `build.gradle.kts`: valid minimal Kotlin DSL containing `val minSdk = 24` (recognized by
  `ProjectLocaleProfiles` Android profile resolution without needing Android plugin/Gradle sync
  dependencies). If IDE Gradle sync complains, document actual error and use the smallest valid
  project metadata; do not invent an Android SDK requirement.
- `src/main/res/values/strings.xml`: source strings with exact base texts:
  `app_name` = `LocalizePipe Sample`, `welcome_message` = `Welcome`,
  `action_save` = `Save`, `action_cancel` = `Cancel`, `dialog_title` = `Settings`.
- `src/main/res/values-de/strings.xml`: partial existing translation
  `app_name` = `Lokalisierung` as a sentinel (differs from base text so `StringsXmlScanner`
  marks it `UP_TO_DATE`, not `IDENTICAL`, and must be preserved), leaving the other keys
  missing for tool-window translation. Mock map in §4.2 matches exact base texts above; the
  `app_name` map entry is unused for this fixture and must not overwrite the sentinel.
- No checked-in `localizepipe-settings.json` in the base clean fixture (onboarding writes it).
- Helper for tool-window scenarios seeds `src/main/localizepipe-settings.json` (project
  parent of `res`, i.e. `src/main/`) with exact schema-compatible structure:
  - top-level `"schemaVersion": 2`,
    `"rootScopes": { "ANDROID_RES:res": { "kind": "ANDROID_RES",
    "rootRelativePath": "res", "languages": { "de": { "translationLocaleTag": "de" } },
    "folderBindings": [ ... ] } }`;
  - binding object fields required by strict parser:
    `"schemaVersion": 1`, `"id": sha256("ANDROID_RES:res|de|values-de").take(16)`,
    `"platformTag": "de"`, `"qualifier": "values-de"`, `"localeTag": "de"`, optional
    `"originOperationId": "seed"` (or omit). Omitting `schemaVersion` on a binding makes strict
    parsing fail the whole settings read and blocks canonical folder resolution
    (`UNBOUND_FOLDER`), so include it exactly.
  - This helper only seeds reproducible project input; plugin scan/translate still runs for
    real. Onboarding `ensureCanonicalBindings` generates `originOperationId =
    "auto-bind-settings-save"` in Scenario 2.
- Hash file path is `src/main/localizepipe-source-hashes.json`
  (`SourceChangeMetadataStore`); `trackSourceChanges` defaults to `true`, so translation
  writes it.

### 4.4 Shared Onboarding helper

- Because every fresh Starter IDE context is a new installation, the first project open
  triggers the real `OnboardingStartupActivity` auto-offer.
- Verify Starter config disposal: `OnboardingStore` persists to
  `config/options/localizepipe-onboarding.xml`; Starter wipes `config` per run, so fresh
  context should auto-open. If implementation confirms config is not fresh, reset/isolate it
  explicitly before launch. Every scenario expecting auto-open must assert the
  `LocalizePipe setup` dialog actually appears (never silently allow absence).
- Helper `dismissAutoOnboarding(driver)`:
  1. wait for and require dialog `LocalizePipe setup` (fail if absent);
  2. click `Not now`;
  3. in confirmation dialog `Skip setup?`, click `Skip setup`;
  4. wait for no open dialogs.
- For the onboarding scenario do not dismiss; drive the wizard directly.
- For scenarios needing `Finish setup` reopen, invoke action `LocalizePipe.FinishSetup` (real
  action ID from `plugin.xml`) and assert wizard appears at the expected page.

Gate 2:
- `compileTestUiKotlin` and `compileTestUiCurrentKotlin` exit 0 with zero errors/warnings
  in new harness files and each target adapter.
- Unit test suite not yet required to be rerun until Gate 4, but no production code changed yet.

## 5. Phase 3 — Smoke Test Milestone

`PluginStartupSmokeTest.kt`:
- Copy clean fixture to `@TempDir`.
- Start mock Ollama (ensures onboarding probe would answer if wizard opens).
- Launch via `runIdeWithDriver().useDriverAndCloseIde { ... }`.
- `waitForIndicators(5.minutes)` after project open.
- Verify first-run onboarding auto-offer (`LocalizePipe setup` dialog) **must** appear (required
  assertion; helper fails if absent) without plugin exceptions; use
  `dismissAutoOnboarding` (Not now + Skip setup).
- Assert main `ideFrame` present; plugin tool window tool button/entry assertion is optional
  only if an exposed selector exists (do not invent one).
- Take screenshot `smoke-startup-ready.png` in finally; assert capture file exists.
- CIServer override guarantees zero IDE exceptions/freezes; test fails immediately on any.
- No feature interaction yet; do not add more scenarios until this gate passes.

Gate 3:
- Visible console targeted runs for **both targets** (via Start-Process launcher pattern above;
  avoid single quotes through the embedded PowerShell string and avoid embedded double-quote
  word splitting; use class-name filter without spaces, e.g. `--tests *PluginStartupSmokeTest`,
  verifying Gradle receives two arguments):
  - `call eval\scripts\run_gradle_visible.bat e2e_smoke_20261 testUi --rerun-tasks --tests *PluginStartupSmokeTest --console=plain`
  - `call eval\scripts\run_gradle_visible.bat e2e_smoke_20263 testUiCurrent --rerun-tasks --tests *PluginStartupSmokeTest --console=plain`
- Parse `build/test-results/testUi/TEST-*.xml` and
  `build/test-results/testUiCurrent/TEST-*.xml`: each has exactly the expected testcase, no
  `<skipped>`, `<failure>`, `<error>`; XML timestamps reflect each run.
- Screenshot exists under the target's configured screenshot directory
  (`build/reports/ui-test-screenshots/testUi/` or `.../testUiCurrent/`).
- Starter IDE logs inspected for unexpected exceptions (`out/ide-tests/tests/...`); record
  paths and copy relevant log to `eval/reports/`.

## 6. Phase 4 — Testability Hooks and Four E2E Scenarios

### 6.1 Minimal production testability hooks (authorized)

Only add accessible names (`accessibleContext.accessibleName = ...`) or non-behavioral hook
metadata where visible text/labels are insufficient; preserve all visible strings, layout,
logic, settings keys, and existing tests:
- Onboarding wizard (`OnboardingWizard.kt`):
  - dialog buttons Back/Continue/Finish with distinct names (e.g.
    `LocalizePipe.Onboarding.Back`, `.Next`, `.Finish`), `Not now` (`.NotNow`), optional
    confirmation dialog buttons. The primary button's accessible name must update between
    `.Next` and `.Finish` whenever `primaryLabel()` changes in `showPage()` (same button
    instance is reused);
  - Languages page: source-locale text field (`LocalizePipe.Onboarding.SourceLocale`),
    language search field (`...LanguageSearch`), dynamic target checkboxes
    (`LocalizePipe.Onboarding.Target.<tag>`, e.g. `.Target.de`) so `de` can be located without
    fragile row index;
  - Verify Run button if needed (`...Verify.Run`); Target Check again/fields already labelled.
- Tool window (`LocalizePipeSwingPanel.kt`): assign distinct accessible names to **all three
  `Finish setup` affordances** (inner toolbar `LocalizePipeSwingPanel.FinishSetupAction`,
  setup-hint button, empty-state button), and to custom toolbar actions used by tests
  (`Settings`, `Rescan`, `Translate`, `Cancel`, `Translate Selected`, etc.) because the
  tool-window header can also expose a "Settings" gear. The inner toolbar `Finish setup` is
  **not** the registered `LocalizePipe.FinishSetup` action (`ui/onboarding/FinishSetupAction`);
  use `invokeAction("LocalizePipe.FinishSetup")` for the authoritative reopen path, and give
  the inner toolbar affordance its own distinct accessible name; never click by ambiguous
  visible `Finish setup` text. Other action texts may remain visible text where unique, but
  custom toolbar actions used by tests need stable accessible names.
- Settings (`LocalizePipeSettingsConfigurable.kt`): `Advanced` toggle
  (`LocalizePipe.Settings.Advanced`), Ollama base URL field, test source text field, test target
  locale combo, `Test translation` button, test status/result fields, and new/advanced
  checkboxes if needed (all with stable accessible names); scroll them into view before
  clicking when inside `JBScrollPane`.
- No new test-only production branches or system properties unless the mock-server/port approach
  proves impossible; any such change must be proposed and documented.

If E2E uncovers real bugs:
- Reproduce with a failing E2E assertion/log first.
- Fix minimally on this branch (authorization granted), add/retain regression evidence; if fix
  is risky/ambiguous, pause and ask the operator.
- Candidate expected findings to verify/fix:
  - **DonePage stale summary**: eagerly built before Languages commits; expected summary
    `target languages: —` (and mode text can be stale after a stored SPECIFIC run chooses
    Small); fix minimally by refreshing **both** mode and target text in `onEnter()` (or
    rebuilding summary from current session state); keep the E2E assertion expecting
    `de (German)`.
  - Onboarding language settings async write race (`blockOnWrite` pooled thread) — wait for
    file; fix only if reproducible/user-visible.
  - Stale setup hint after onboarding completes or model availability changes; unexpected
    focus/dialog block on first-run auto-opened wizard.
  - Tool window scan/actions behavior against real VFS writes; settings Test translation
    model/availability selection; copy/state bug on reopening setup from `Finish setup`.

### 6.2 Four E2E scenarios

All tests launch the real packaged plugin in a real IntelliJ process for the selected target
(2026.1 via `testUi`, 2026.3.2 via `testUiCurrent`) via Starter; mock
only external Ollama HTTP. Use scoped queries (`ideFrame { dialog(...) / toolWindow("LocalizePipe") { ... } }`),
poll states, assert actual files on disk, and screenshot milestones/failure in `finally`.

1. **`PluginStartupSmokeTest`** — as Phase 3 above.

2. **`OnboardingWizardE2ETest`** — complete setup happy path:
   - Clean fixture + mock server; launch; wait for indexing/project readiness
     (`waitForIndicators(5.minutes)`) so the project base path/resource root is resolved; wait
     for auto-opened `LocalizePipe setup` dialog (must appear; do not allow absence).
   - Welcome page: assert title/body visible; click `Continue`.
   - Prerequisites page: auto-probes `/api/version`; wait for visible `Ollama 0.35.0 answering`;
     assert `Continue` enabled; click.
   - Mode page: assert Small hybrid selected; click `Continue`.
   - Models page: wait for model rows loaded from mock `/api/tags`; rows show display names
     `TranslateGemma 12B` and `Index-Translate 9B` with state `installed` (not raw tags);
     click `Continue`.
   - Verify page: auto-runs; wait for passed text matching regex
     `Into German, answered in \d+ s: Einstellungen` (time-dependent; no literal ellipsis);
     assert failure message absent; click `Continue`.
   - Languages page: source defaults `en`; click/focus Search field, type `German`; wait for
     the 150 ms refill debounce to show `LocalizePipe.Onboarding.Target.de` / `de (German)`
     checkbox before clicking it; assert count label `(1 selected)`; click `Continue`.
   - Files/Context pages: assert informational titles; click through.
   - Done page: **keep assertion** summary contains `Small hybrid` and `de (German)` (expected
     to expose the eagerly-built Done summary bug; fix as in §6.1, do not weaken assertion);
     click `Finish`.
   - Assert wizard closed and no dialogs remain.
   - **Disk assertions** (polled with `waitFor`):
     `src/main/localizepipe-settings.json` (parent of `res`, NOT `src/main/res/...`) exists,
     schema v2, `ANDROID_RES:res` scope, `languages.de.translationLocaleTag == "de"`,
     canonical binding for `values-de` present with deterministic id, `platformTag=de`,
     `qualifier=values-de`, `localeTag=de`, and `originOperationId="auto-bind-settings-save"`;
     no changes to `values/strings.xml` / `values-de/strings.xml`. Source-hashes file is not
     expected yet (only after translation).
   - Assert mock server received `/api/version`, `/api/tags`, `/api/generate` translation
     request; unload requests excluded from translation assertion; IDE exceptions zero via
     CIServer.
   - Screenshots: welcome, verify-passed, done (plus failure path).

3. **`ToolWindowTranslateE2ETest`** — general operation: scan, translate, write:
   - Seed configured project (language `de` + canonical binding); mock server; launch;
     `waitForIndicators(5.minutes)` (smart-mode/indexing ready; `StringsXmlScanner` uses
     `FilenameIndex` so scanning during indexing can return empty/partial results); dismiss
     auto onboarding (must appear; helper fails if missing).
   - Open `LocalizePipe` tool window (via tool window API/stripe; derive exact selector from
     live UI tree during implementation; do not invent IDs beyond `LocalizePipe`).
   - Wait for initial scan: assert scan results using the **grouped table / labels** visible
     after scan (`Detected locales: ...`, `Strings: N | Locale rows: M`, table `Missing Locales`
     column displays raw tag `de`, not "German", and expected row status). Do NOT assert
     model-plan tree here: `modelPlanHost` is hidden when batches are empty and batches exist
     only during/after translation.
   - Click `Translate` toolbar action; do not assert the model-plan tree (with an instant mock
     it can disappear before a tree assertion; optional tree coverage would need a deliberately
     delayed NDJSON mock and is out of scope); wait until `values-de/strings.xml` contains mock
     German translations for missing keys
     (`Willkommen`, `Speichern`, `Abbrechen`); sentinel existing `app_name` translation
     preserved; source `values/strings.xml` unchanged.
   - Account for post-translation `scheduleRescan(100)` in controller: wait for the settled
     post-rescan state (not busy/scanning/text stable) before final status assertions; assert
     `src/main/localizepipe-settings.json` still valid and
     `src/main/localizepipe-source-hashes.json` exists (trackSourceChanges defaults true, so
     unconditional).
   - Assert mock server recorded `/api/generate` translation request(s) (exclude unload
     requests) plus `/api/tags`; tool window no longer busy; screenshot post-translation and
     file snapshot.
   - Optional cancellation/rescan not included unless free of flakiness; keep scenario focused.

4. **`SettingsTestTranslationAndReopenSetupE2ETest`** — settings plus Finish setup:
   - Clean fixture; mock server; launch; `waitForIndicators(5.minutes)`/project ready;
     dismiss auto onboarding (must appear; helper fails if missing).
   - Open `LocalizePipe` tool window; click `Settings` toolbar action (unique accessible
     name); wait for Settings dialog showing LocalizePipe configurable.
   - Ensure Test panel controls are scrolled/visible in the configurable `JBScrollPane` before
     interacting. Source text field default/entered `Settings`; **explicitly select target
     `de (German)`** (default test target is locale-dependent: system language or `de` when
     system is `en`; never rely on the default). Click/focus field before typing if editing;
     click `Test translation`; wait for status `Test succeeded` and result `Einstellungen`;
     assert mock `/api/generate` translation request (unloads ignored).
     Precondition documented/verified: `ModelRouting.feasibility` requires runtime RAM >= 8.7 GB
     for Small hybrid (Windows host has 30.6 GB; verify ubuntu-latest; if a runner is below
     threshold, report as environment blocker/escalate rather than faking hardware).
   - Expand `Advanced` (accessible name), scroll/ensure controls visible in `JBScrollPane`;
     assert exact labels: `Ollama base URL` value `http://127.0.0.1:11434`,
     `Keep model loaded after translation` + `Keep loaded for (minutes)`,
     `Keep translated XML in source order` + `Sync all translation files now`,
     `Enable commit translation pre-flight`; toggle nothing destructive; close Settings
     (Cancel unless a save assertion is added and verified).
   - Reopen setup via authoritative action `invokeAction("LocalizePipe.FinishSetup")` (avoid
     ambiguous duplicate visible `Finish setup` click); assert `LocalizePipe setup` wizard
     opens at Welcome (no completed stage). Click `Not now` -> confirmation `Skip setup?` ->
     click `Continue setup` -> assert dialog remains open (negative cancel path); then click
     `Not now` -> `Skip setup` -> assert wizard closed, tool window remains, no dialogs remain.
   - Screenshots: settings test success, reopened wizard; CIServer zero exceptions.
   - Other negative paths (Ollama unreachable/too old on Prerequisites, failed verification
     text, failed Settings Test translation, completed-run Finish setup resume) are documented
     as intentionally deferred follow-up; Scenario 2/3/4 happy paths plus the skip-cancel check
     cover the agreed four-scenario scope.

### 6.3 E2E suite verification

Gate 4:
- Use `--rerun-tasks` (or otherwise force execution) for every `testUi`/`testUiCurrent`/`test`
  gate run so a standard Gradle `Test` task marked `UP-TO-DATE` can never satisfy a gate from
  stale XML; alternatively delete target results dirs before each run and verify fresh timestamps.
- Visible console full E2E runs for **both targets** (via Start-Process `cmd.exe /c "call
  eval\scripts\run_gradle_visible.bat <log> <task> --rerun-tasks --console=plain"`):
  - `testUi` (2026.1) -> `build/test-results/testUi/`
  - `testUiCurrent` (2026.3.2) -> `build/test-results/testUiCurrent/`
- For each target parse its XML dir: 5 expected testcases = 4 Starter E2E scenarios + 1
  mock-contract test (count exact, adjust if a scenario is split only with documented reason),
  zero skipped/failure/error, fresh timestamp.
- Run each target's complete UI suite **twice consecutively** with fresh temp projects and
  fresh Starter contexts; every run uses `--rerun-tasks` and each must have a distinct fresh
  XML timestamp in its target dir; all four runs green (anti-flake gate). Record logs/XML
  summaries under `eval/reports/`. (If runtime becomes prohibitive, escalate to operator
  before reducing the two-run requirement; never weaken silently.)
- Apply `--rerun-tasks` to targeted smoke/negative gate invocations when re-checking.
- Run existing full unit suite on default 2026.1 via visible console (same Start-Process
  launcher pattern):
  `call eval\scripts\run_gradle_visible.bat e2e_unit_full test --rerun-tasks --console=plain`; must remain green
  (603+ tests, zero failures) after any production hooks/bug fixes. Copy log to `eval/reports/`.
- Check `git diff --name-only -- eval/dataset eval/steering src/generated` is empty.
- After each target run, snapshot/copy screenshots + log + XML summary to run-specific
  `eval/reports/` paths (e.g. `e2e_ui_screenshots_<target>_run1/2`) before the next run so
  repeated runs do not overwrite evidence; inspect screenshots for every scenario/target and
  retain artifact paths in report.
- Write implementation report `eval/reports/e2e_ui_testing_implementation_2026-12-25.md`
  documenting build changes, hooks, scenarios, both target versions/test counts/timestamps,
  bugs found/fixed or deferred, and logs.

## 7. Phase 5 — CI Pipeline

Add separate `.github/workflows/ui-tests.yml` (do not modify `release-on-tag.yml`):
- Triggers: `pull_request` (or branch protection compatible) + `workflow_dispatch`; document
  trigger choice. No secrets required.
- Job on `ubuntu-latest`, timeout 45 minutes, separate from release/build/verify jobs.
- Matrix over two IDE targets with per-target paths:
  - `ide: "2026.1"`, `task: "testUi"`, `results: "build/test-results/testUi"`,
    `reports: "build/reports/tests/testUi"`,
    `screenshots: "build/reports/ui-test-screenshots/testUi"`
  - `ide: "2026.3.2"`, `task: "testUiCurrent"`,
    `results: "build/test-results/testUiCurrent"`,
    `reports: "build/reports/tests/testUiCurrent"`,
    `screenshots: "build/reports/ui-test-screenshots/testUiCurrent"`
  Use distinct artifact names per matrix entry (including IDE version); each launched IDE
  uses its own version. (Fallback only if custom-entry source-set wiring fails: separate
  per-target source sets/dirs and target-specific adapters, still two matrix entries.)
  Gradle `setup-gradle` caches Gradle dependencies; Starter IDE installers live under
  `out/ide-tests/installers` (not Gradle's dependency cache), so do not assume or claim
  matrix-separated Gradle caches; add a Starter-installer cache only if verified and desired.
- Steps:
  1. `actions/checkout@v4`
  2. `actions/setup-java@v4` distribution `temurin`, Java `21`
  3. `gradle/actions/setup-gradle@v4`
  4. Optional safe IDE/Starter cache only if implementation confirms the path (Starter
     installers under `out/ide-tests/installers`; first run downloads both target IDE
     versions' installer + JBR as needed; document). Verify `xvfb-run` exists on the
     runner or install `xvfb` explicitly (`sudo apt-get update && sudo apt-get install -y xvfb`).
     Add a preflight step recording `free -h`, `nproc`, `xvfb-run --help`/version (and RAM
     threshold note) for CI diagnostics.
  5. Run under Xvfb with visible virtual display for the matrix target, e.g.
     `xvfb-run --auto-servernum --server-args="-screen 0 1920x1080x24" ./gradlew ${{ matrix.task }} --rerun-tasks --no-configuration-cache --console=plain`
     (also ensure mock port 11434 free on Linux runner; no Ollama daemon). Use
     `--no-configuration-cache` for the matrix task if `org.gradle.configuration-cache=true` causes
     cache/store issues; record whether default cache works during local verification and
     document the chosen mode. Document the Small-hybrid RAM precondition (>= 8.7 GB) and the
     Ultimate IDE startup/license risk as first-run CI risks; if the GitHub-hosted Ubuntu runner
     reports less RAM or Ultimate cannot start/lack license, report the actual CI failure and
     escalate/choose a larger runner or documented workflow fix rather than weakening production
     feasibility checks.
  6. Explicit JUnit XML verification step after the matrix task: add
     `eval/scripts/check_ui_test_results.js` (Node script, repository eval/scripts convention)
     accepting a results directory argument (e.g. `node eval/scripts/check_ui_test_results.js
     ${{ matrix.results }}`) requiring `TEST-*.xml` to contain the expected test class names/
     testcases with no `<skipped>`, `<failure>`, `<error>`; exit nonzero otherwise.
     Set up Node (`actions/setup-node@v4`, node 22) or use runner Python; script must fail on
     missing/zero-testcase XML, not just pass Gradle exit. Verify script against **both**
     results dirs and a failing/missing fixture; test `testUiCurrent` produces
     `build/test-results/testUiCurrent` with the same 5 testcases.
  7. Unconditional (`if: always()`) diagnostics upload via `actions/upload-artifact@v4` using
     matrix paths: `${{ matrix.reports }}/`, `${{ matrix.results }}/`,
     `${{ matrix.screenshots }}/`, and Starter logs if present (`out/ide-tests/tests/`,
     `out/artifacts/`), with `if-no-files-found: ignore` where optional; include the matrix
     IDE version in artifact names so both targets retain separate HTML reports, XML, and
     screenshots.
- Gate 5:
  - Workflow YAML parses with available YAML parser (or `actionlint` if installed; otherwise
    Python `yaml.safe_load`/Ruby parse check) and contains no hardcoded local paths/secrets.
  - Verify expected testcase names in XML guard script match actual compiled test classes in
    **both** target source sets (shared tests + target adapters); test script against both
    passing local XML sets and a deliberately failing/missing XML fixture.
  - Verify YAML with available parser and check `xvfb-run` availability logic; no hardcoded
    local paths/secrets.
  - CI job is not run locally; document it as validated locally for command/YAML/script and
    pending first GitHub-hosted run.

## 8. Planned File Changes

Modify:
- `build.gradle.kts` (plugin `2.20.1`; dual UI-test targets: built-in `testUi` 2026.1 +
  custom `testUiCurrent` 2026.3.2 auto-wired by IPGP; shared sources added to both source
  sets; target-specific screenshot paths; optional `testUiRuntimeOnly` +
  `testUiCurrentRuntimeOnly` JUnit 4 only if needed).
- `src/main/kotlin/de/aarondietz/localizepipe/ui/onboarding/OnboardingWizard.kt`
  (minimal accessible names only, unless a bug fix is justified).
- `src/main/kotlin/de/aarondietz/localizepipe/ui/swing/LocalizePipeSwingPanel.kt`
  (minimal accessible names only, if needed).
- `src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`
  (minimal accessible names only, if needed).

Add:
- Shared compiled per target (`src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/`):
  - `BaseUiTest.kt`
  - `MockOllamaServer.kt`
  - `MockOllamaServerTest.kt`
  - `UiTestFixtures.kt` (project copy/settings seed/onboarding helpers as needed)
  - `PluginStartupSmokeTest.kt`
  - `OnboardingWizardE2ETest.kt`
  - `ToolWindowTranslateE2ETest.kt`
  - `SettingsTestTranslationAndReopenSetupE2ETest.kt`
- Target adapters (same package/class name):
  - `src/testUi/kotlin/de/aarondietz/localizepipe/e2e/TargetIdeAdapter.kt` (2026.1)
  - `src/testUiCurrent/kotlin/de/aarondietz/localizepipe/e2e/TargetIdeAdapter.kt` (2026.3.2)
- Shared fixture resources:
  `src/testUiShared/resources/test-projects/basic-android-project/...`
- `.github/workflows/ui-tests.yml`
- `eval/scripts/check_ui_test_results.js`
- `eval/reports/e2e_ui_testing_implementation_2026-12-25.md`
- `eval/reports/e2e_ui_plan_review_flash_{1,2,3,4,5}_2026-12-25.md`
- logs copied from visible-console runs into `eval/reports/`
- any additional focused regression unit test only if a production bug fix requires it.

Untouched:
- `eval/dataset/*`, `eval/steering/*`, `src/generated/*`
- Existing JUnit 4 tests' framework/setup unless a production change requires a bug-fix test
  update (prefer adding new tests).

## 9. Execution Rules / Constraints

- Follow AGENTS §1b: no long synchronous tool calls; launch Gradle/IDE runs (both `testUi` and
  `testUiCurrent`) in visible titled consoles via
  `eval/scripts/run_gradle_visible.bat`/`Start-Process`; wait asynchronously (`bg_run`
  `Wait-Process`); copy logs to `eval/reports/`.
- Gradle logs are UTF-16LE on Windows (`iconv -f UTF-16LE -t UTF-8`).
- Build titles/log names must not contain `|`.
- No `Thread.sleep`/polling loops in tests; use Driver wait/should APIs.
- No blind selector guesses: derive IDs/classes/components from source or live UI tree
  (`http://localhost:63343/api/remote-driver/`), and inspect failure screenshots/IDE logs.
- No network calls to real Ollama or external APIs from tests; mock server only on loopback.
- No secrets committed; no absolute local paths in tests/workflow.
- Do not modify production behavior beyond minimal authorized hooks and evidence-backed bug
  fixes; if a bug fix changes behavior or is ambiguous, stop and ask the operator.

## 10. Risks and Mitigations

- **Port 11434 occupied locally**: fail fast with clear message; operator can stop local Ollama
  or run in CI/clean environment; document in report. No silent fallback to a different port
  because onboarding hardcodes default URL.
- **Starter/IDE download time**: first runs download IntelliJ IDEA 2026.1 and 2026.3.2
  (+ JBR/JDK as needed; Starter installers under `out/ide-tests/installers`), with separate
  dependency resolution per source set; allow extended visible-console timeout (no synchronous
  wait in tool call); cache reuse on Windows for both targets.
- **First-run onboarding auto-dialog**: every fresh IDE context may open it; shared helper
  dismisses deterministically, and smoke verifies auto-offer behavior; if Starter instances
  retain config across tests unexpectedly, isolate config per test and document.
- **Fragile UI selectors**: prefer accessible names/stable IDs; add minimal hooks in authorized
  production files; avoid visible text ambiguity (`Translate` vs `Translate Selected`, dialogs
  with duplicate labels); scope within `ideFrame`/dialogs/tool window.
- **Async file writes**: all file assertions wrapped in `waitFor`; no fixed sleeps.
- **Mock endpoint drift**: use exact request/response contracts read from source; tests assert
  requests hit expected endpoints; 404 unknown endpoints to catch drift.
- **Dual target differences/API**: 2026.3.2 (263) requires product-artifact `IdeaUltimate`
  selector and has different Starter `TestCase`/`CIServer` signatures; 2026.1 (261) uses
  `IdeProductProvider.IU` + 4-arg `CIServer`. Never share compiled test classes/runtime
  classpath; compile shared sources separately in each IPGP-created source set with
  target-specific adapters. 2026.3.2 may also change UI/tool-window/onboarding structure or
  default IDE behavior. Verify both compiles + smoke in Phase 1; fix selectors/hooks or report
  version-specific bugs. If 2026.3.2 cannot run with Java/JBR setup, document actual blocker
  and escalate.
- **CI Linux differences**: testUi/testUiCurrent under Xvfb in a two-entry IDE matrix with
  per-target reports/results/screenshots paths; allow first-download time per target; XML
  guard per target results dir and unconditional artifacts per matrix job; Starter installer
  cache is not Gradle cache; if GitHub runner cannot run Ultimate IDE headlessly or RAM < 8.7
  GB, report actual failure and fix workflow/escalate rather than masking.

## 11. Definition of Done

- [ ] Plugin `2.20.1`; `testUi` (2026.1) and `testUiCurrent` (current stable 2026.3.2)
      auto-wired by IPGP with shared sources compiled **separately** per target and
      per-target `TargetIdeAdapter`s (correct Starter selector/CIServer signature) run via
      Starter + Driver on JUnit 5, no Remote Robot/JUnit 4 UI tests.
- [ ] `BaseUiTest` fails on IDE exceptions/freezes in both targets, applies unattended VM
      options, copies fixture to temp dirs, captures target-specific screenshots on
      failure/milestones.
- [ ] Mock Ollama server deterministic and offline; tests configure/assert it.
- [ ] 4 E2E scenarios + mock-contract test pass on two consecutive full runs **for each
      target** (`testUi` 2026.1 and `testUiCurrent` 2026.3.2; forced with `--rerun-tasks`,
      distinct fresh XML timestamps per target); each target's JUnit XML confirms all expected
      testcases executed with zero skipped/failure/error. Expected DonePage stale-summary bug
      reproduced and fixed (or escalated if ambiguous).
- [ ] Existing full unit suite `test` remains green after hooks/fixes.
- [ ] Protected paths untouched; production hooks/fixes minimal and documented.
- [ ] Dedicated CI workflow with Xvfb, two-target matrix, per-target reports/results/
      screenshots upload, XML verification script for both results dirs; YAML/script validated
      locally.
- [ ] Reports/logs/screenshots retained under `eval/reports/` (run-specific copies) and
      target-specific `build/reports/` dirs.
- [ ] Plan reviewed three times sequentially with v4.1 Flash-high plus focused amendment
      review(s); verdicts and fixups recorded before implementation.


## 12. Plan Review Log

Sequential v4.1 Flash-high reviews (one at a time):
1. `eval/reports/e2e_ui_plan_review_flash_1_2026-12-25.md` — **REVISE** (7 P1s + P2s):
   settings path, DonePage bug, scan-vs-tree assertion, mock unload branch, strict binding
   schema, duplicate Finish setup click, `--rerun-tasks` gate. All folded.
2. `eval/reports/e2e_ui_plan_review_flash_2_2026-12-25.md` — **SOUND WITH MINOR NOTES**
   (no P0/P1): POST `/api/delete`, launcher quoting, three Finish setup controls/toolbar
   accessible names/wizard primary name update, indexing waits all scenarios, final-line
   prompt parser + output validator + mock test, drop racy tree assertion, settings scroll,
   deterministic auto-open/dismiss, CI preflight/config-cache. All folded.
3. `eval/reports/e2e_ui_plan_review_flash_3_2026-12-25.md` — **SOUND WITH MINOR NOTES**
   (no P0/P1): contradictory prompt parser text, smoke helper naming/required auto-open,
   `LocalizePipe.FinishSetup` attribution, DonePage refresh both mode+targets, raw `de`
   table tag, exact base texts/sentinel alignment, 150 ms Languages debounce wait, fixture
   Gradle-sync gate. All folded.
4. `eval/reports/e2e_ui_plan_review_flash_4_2026-12-25.md` — **REVISE** on dual-target
   amendment (3 P1s + P2s): IPGP custom `testUiCurrent` auto-creates `src/testUiCurrent` and
   auto-wires Starter/classpath; must not override `testClassesDirs`/`classpath`; Starter
   261/263 `TestCase`/`CIServer` binary incompatible -> compile shared sources separately per
   target with target adapters (`IdeProductProvider.IU` + 4-arg CIServer for 2026.1;
   product-artifact `IdeaUltimate` + 7-arg CIServer for 2026.3.2); CI upload per-target
   reports/results/screenshots via matrix; plus single-target wording, screenshot collisions,
   explicit custom runtime config names, `ide.test.version` marketing-version clarification,
   refreshed fallback/log. All folded into this revision.
5. `eval/reports/e2e_ui_plan_review_flash_5_2026-12-25.md` — **SOUND** (no P0/P1/P2):
   focused amendment re-review confirms review 4 fold-ins and coherent per-target
   compilation/adapter/CI design.

### Amendment (post-review 3/4, operator-approved): current-stable target

- Added **2026.3.2** (current stable, build 263.9005.84) alongside **2026.1** to the E2E
  target matrix.
- Build: built-in `testUi` remains 2026.1; custom `testIdeUi` task `testUiCurrent` targets
  2026.3.2 and relies on IPGP automatic source set (`src/testUiCurrent`), Starter product
  artifacts, sandbox/classpath/results wiring. Shared sources `src/testUiShared` compile
  **separately** in both target source sets with per-target `TargetIdeAdapter.kt` adapters.
- Adapters isolate Starter selector and `CIServer` signature differences; shared `BaseUiTest`
  calls adapter APIs; `ide.test.version` is the product marketing version validated per
  adapter; unique Starter context names include target token.
- Target-specific screenshot dirs and run-specific `eval/reports/` snapshot copies prevent
  overwrites. CI matrix runs both targets with per-target reports/results/screenshots and
  XML guard argument; Starter installer cache is not Gradle cache.
- Local Gate 3/4 compile and run both targets; anti-flake gate repeats each target suite
  twice.

## 11. Implementation Amendments (recorded during execution)

These are the concrete implementation choices made while executing the reviewed plan; the
implementation report records their evidence and verification.

- **Java 25 test worker for 2026.3.2.** Starter `263.9005.84` is compiled for Java 25 (class
  file 69), while IPGP's default test worker is Java 21. Main and test compilation remain
  Kotlin/JVM 21; only the `testUiCurrent` test launcher uses the Java 25 toolchain. The CI
  matrix therefore uses `java: 21` for 2026.1/`testUi` and `java: 25` for
  2026.3.2/`testUiCurrent` instead of a single Java 21 setup step.
- **Readiness after modal onboarding.** The first-run modal wizard blocks Gradle import and
  indicator completion. `runWithIde` no longer waits for indicators before the scenario block;
  each scenario calls `waitForIdeReady(frame)` after dismissing/finishing the wizard. It also
  maximizes the IDE frame (only after the modal wizard is dismissed/finished, avoiding a
  startup-layout race) and raises it (with the Windows-only `WindowActivation` helper) so
  desktop terminals cannot cover clicks or full-screen captures; dialog screenshots are
  cropped to the active dialog window. `WindowActivation` is a no-op
  outside Windows and matches only `idea*` process windows; retries use Driver's `waitFor`.
- **Modal-safe clicks and Finish setup entry.** Driver's synchronous `performAction` and
  `invokeAction` block on the single remote connection while a modal dialog's event loop is
  active. `performActionButton` waits for the unique accessible component to be enabled and
  performs a physical click. Settings is closed via the dialog's `Cancel` button (Escape does
  not close Settings on 2026.3.2). Reopening setup uses the unique accessible toolbar action
  `LocalizePipe.Toolbar.FinishSetup`, which calls the same
  `openOnboardingWizard(OnboardingEntryPoint.startPage())` entry as the registered
  `LocalizePipe.FinishSetup` action, without ambiguous visible-text matching or a blocking
  `invokeAction` call.
- **Settings Advanced scrolling.** The root `JBScrollPane` vertical scrollbar carries
  accessible name `LocalizePipe.Settings.ScrollBar`; the test scrolls it to maximum before
  asserting the exact Advanced labels and Ollama URL value.
- **Platform hygiene (no weakened failure policy).** Unrelated bundled paid plugins
  `org.jetbrains.completion.full.line` and `Docker` are suppressed with
  `idea.suppressed.plugins.id` because their platform serialization/warmup races log SEVERE
  (`GeneralState`, `ObjectTree`); LocalizePipe depends only on platform/xml/vcs modules and
  fail-on-IDE-exception remains active. The 2026.1 adapter seeds a clean
  `profilerRunConfigurations.xml` (no macOS-only `JVMDTraceProfilerConfiguration` entry) to
  avoid the platform profiler state SEVERE. The missing intention description resource for
  `OpenLocalizePipeIntentionAction` was added under
  `src/main/resources/intentionDescriptions/OpenLocalizePipeIntentionAction/description.html`
  after the Settings run logged `SearchableOptionsRegistrarImpl ... Intention Description Dir
  URL is null` as SEVERE. On 2026.3.2 (Ultimate product) the auto-started trial notification
  balloon overlays the tool-window toolbar; the harness closes that platform balloon (`Close`)
  before toolbar actions and screenshots.
- **Fresh-install onboarding state.** The harness deletes
  `config/options/localizepipe-onboarding.xml` before every launch because Starter 263 retains
  config across runs while Starter 261 wipes it.
- **DonePage stale summary bug.** Reproduced by controlled reversion (`target languages: —` on
  Done before the fix; failure XML, screenshot and Gradle log saved as
  `eval/reports/e2e_done_summary_repro_*`), then fixed by refreshing the mode/target summary on
  component build and `onEnter()`. The E2E assertion was kept unchanged.
- **CI validation boundary.** `.github/workflows/ui-tests.yml` and XML guard were validated
  locally (YAML parse, positive/negative XML fixtures, commands/tool versions); the hosted
  GitHub Actions run remains pending. The workflow installs/starts `openbox` inside
  `xvfb-run` for window-manager focus and limits diagnostics uploads to reports/results/
  screenshots plus Starter `log/`, `reports/`, and `snapshots/` (not the full IDE cache tree).
- **Independent implementation review.** Verdict **SOUND WITH MINOR NOTES** (no P0/P1),
  stored at `eval/reports/e2e_ui_implementation_review_flash_2026-12-25.md`; P2 documentation,
  CI upload size, Xvfb WM, raw-log retention, and deferred-coverage notes are addressed or
  explicitly recorded in the implementation report §9/§11.
