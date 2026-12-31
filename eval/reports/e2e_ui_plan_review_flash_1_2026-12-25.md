## Verdict: REVISE

### P0
None. The core approach (Gradle plugin `2.20.1`, built-in `testUi`/`src/testUi`, Starter + Driver on JUnit 5, `IdeProductProvider.IU` for 2026.1, mock Ollama, 4 E2E scenarios, CI on Xvfb) is feasible and matches the 2.20.1 docs.

### P1 — required fixes before implementation

1. **Wrong settings-file path in Scenario 2**
   - Plan §6.2.2 asserts `src/main/res/localizepipe-settings.json`.
   - Actual path is `src/main/localizepipe-settings.json`: `LocalizePipeSettingsStore.settingsFilePath()` writes next to the parent of `res` (`src/main/kotlin/.../scan/LocalizePipeSettingsStore.kt:101-103`, `592-594`). The plan itself uses the correct path in §4.3.
   - Fix the Scenario 2 assertion. Also state the hash file path explicitly: `src/main/localizepipe-source-hashes.json` (`SourceChangeMetadataStore.kt:31-33`); it is written on translation because `trackSourceChanges` defaults to `true` (`ProjectScanSettingsService.kt:16`), so this does not need to be conditional.

2. **Done-page assertion will fail on a real, unlisted production bug**
   - Plan §6.2.2 expects the Done page summary to contain `de (German)`.
   - `DonePage.component()` builds the summary eagerly from `session.targets` (`OnboardingWizard.kt:1053-1069`), while `session.targets` is only populated in `LanguagesPage.commit()` when Continue is clicked (`916-917`). All page components are built up front in `createCenterPanel()` (`1116-1119`, `1144-1149`). On a clean project the Done page therefore shows `target languages: —`.
   - Required: add this to §6.1 as an expected bug, reproduce it with the failing E2E assertion, and fix minimally in `DonePage` (e.g. keep the summary label and refresh it in `onEnter()`). Keep the assertion; do not weaken it to match the bug.

3. **Scenario 3 asserts against the model-plan tree before it exists**
   - Plan §6.2.3 says after initial scan “tree contains missing German rows”.
   - `renderModelPlan()` hides `modelPlanHost` whenever `batches.isEmpty()` (`LocalizePipeSwingPanel.kt:615-621`), and batches are populated only by translation via `onBatchState` (`LocalizePipeToolWindowController.kt`, translation path). Initial scan populates the grouped `JBTable` plus `Detected locales` / `Strings: ... | Locale rows: ...` labels in `updateState` (`LocalizePipeSwingPanel.kt:406-497`).
   - Fix: assert scan results against the table/labels, and assert the tree only during/after translation. Also account for the post-translation `scheduleRescan(100)` (`LocalizePipeToolWindowController.kt:668`) before asserting “tool window no longer busy”; wait for the settled post-rescan state.

4. **Mock `/api/generate` contract omits the unload request**
   - `LocalAiTranslationService` always sends a separate `POST /api/generate` with `{"model":"...","keep_alive":0}` and no `prompt` after each batch when keep-alive is disabled (default): `LocalAiTranslationService.kt:292-311`, `324-330`; `OllamaModelAvailabilityChecker.kt:182-199`. This happens in onboarding verification, tool-window translation, and settings Test translation.
   - Plan §4.2 only specifies translation NDJSON and says tests inspect model/prompt. A mock assuming `prompt` exists may error, and request assertions/counts will include unload calls.
   - Fix: explicitly branch on unload requests (no `prompt` / `keep_alive:0`), return HTTP 200 acknowledgement, record them separately, and filter them out of translation-request assertions. Also specify prompt extraction from the exact `Text: <source>` suffix rather than substring matching (`LocalAiTranslationService.buildPrompt`).

5. **Seeded `FolderBinding` is incomplete for the strict parser**
   - Plan §4.3 lists binding fields `id/platformTag/qualifier/localeTag`.
   - `parseBindingsStrict` requires an integer `schemaVersion` equal to `1` and only allows `schemaVersion,id,platformTag,qualifier,localeTag,originOperationId` (`LocalizePipeSettingsStore.kt:498-526`). Omitting `schemaVersion` makes the entire settings read fail, which blocks canonical-folder resolution (`UNBOUND_FOLDER`) and yields no scanner rows.
   - Fix: specify the exact JSON with `"schemaVersion": 1` (and optionally `originOperationId`), plus top-level `schemaVersion: 2` and the `rootScopes["ANDROID_RES:res"]` scope. The binding ID formula itself is correct: `sha256("ANDROID_RES:res|de|values-de").take(16)` matches `PlatformLocaleModels.kt:1488-1489`, `1526-1536`.

6. **Duplicate `Finish setup` visible text breaks Scenario 4 click**
   - After the automatic onboarding dialog is dismissed with `Not now`, `completedAt` remains null, so the tool window setup hint shows a button with text `Finish setup` (`LocalizePipeSwingPanel.kt:377-390`). The toolbar also has `FinishSetupAction` with text `Finish setup` (`109-115`, `395-399`), and the empty-state panel has another `Finish setup` button (`263`).
   - Plan §6.1 says to prefer existing action texts such as `Finish setup`; this is ambiguous for Driver.
   - Fix: add distinct accessible names for toolbar `FinishSetupAction` vs setup-hint button (and/or use `invokeAction("LocalizePipe.FinishSetup")` for the toolbar path), and scope the click in Scenario 4.

7. **The “two consecutive full runs” gate can pass without executing twice**
   - Built-in `testUi` is a standard Gradle `Test` task (decompiled `TestIdeUiTask` extends `Test` and sets outputs/classpath normally). On the second identical invocation with identical inputs, Gradle can mark it `UP-TO-DATE`; the XML timestamp/anti-flake claim in Gate 4 would then be false.
   - Fix: specify `--rerun-tasks` (or a targeted `--rerun` plus fresh result dirs) for both consecutive runs and verify fresh XML timestamps each time. Apply the same reasoning to any gate where a previous XML could satisfy the check.

### P2 — accuracy and robustness notes

- **`BaseUiTest` CIServer override API**: the plan’s shorthand omits the required Kodein reassignment. Per the 2.20.1 docs it must be `di = DI { extend(di); bindSingleton<CIServer>(overrides = true) { object : CIServer by NoCIServer { override fun reportTestFailure(testName: String, message: String, details: String, linkToLogs: String?) { org.junit.jupiter.api.fail { ... } } } } }`. Verify the exact interface signature after dependency resolution (current `intellij-community` master has extra parameters; the 2.20.1 docs show the 4-argument form).
- **Settings Test target default is locale-dependent**: `defaultTestTargetLocaleTag()` (`LocalizePipeSettingsConfigurable.kt:918-922`) returns the JVM system language unless it is `en`; a non-English/non-German developer host would not default to `de (German)`. Explicitly select `de (German)` in the Test panel or assert the expected default conditionally.
- **Hardware feasibility precondition in settings Test**: `executeTestTranslation()` calls `ModelRouting.feasibility()` (`LocalizePipeSettingsConfigurable.kt:764-784`). With both models reported installed, the disk check is bypassed (`ModelRouting.kt:289-294`), but the RAM check still requires detected RAM >= 8.7 GB (`ramProblem`, `295-321`). Document/verify this precondition for the Windows host and `ubuntu-latest`.
- **Model row text**: Models page rows show display names `TranslateGemma 12B` / `Index-Translate 9B` and state `installed` (`SettingsModelsPanel.kt:251`, `306-310`), not the tags `translategemma:12b` / `index-translate:9b`. Clarify the assertion.
- **Verify-page text is time-dependent**: the actual string is `Into German, answered in <n> s: Einstellungen` (`LocalizePipeBundle.properties`, `OnboardingWizard.kt:700-711`). Use substring/regex matching or an accessible name; do not assert a literal with an ellipsis.
- **Keyboard input focus**: entering `German` in the language search field and editing test source text should click/focus the field before `keyboard { typeText(...) }`, per the reference UI testing rules.
- **Advanced controls may be below the scroll viewport**: expanding `Advanced` in the Settings dialog renders controls inside a `JBScrollPane`; Scenario 4 should scroll/ensure visibility rather than assuming all controls are immediately visible.
- **Source-order/pre-flight label assertions**: match actual labels in `LocalizePipeSettingsConfigurable.kt`: `Keep model loaded after translation` / `Keep loaded for (minutes)`, `Keep translated XML in source order` / `Sync all translation files now`, `Enable commit translation pre-flight`.
- **Missing failure-path coverage**: all four scenarios are happy paths except candidate bug discovery. Consider adding (or documenting as intentionally deferred) negative checks for: Ollama unreachable/too old on Prerequisites, verification failure text, `Skip setup` cancel (`Continue setup`), settings Test failure, and `Finish setup` after a *completed* run vs an unfinished run. The plan mentions “plus failure path” screenshots but defines no failure test.
- **Mock server concurrency**: use an executor on the JDK `HttpServer` so concurrent `/api/tags`, `/api/show`, `/api/generate`, and unload requests cannot serialize or deadlock; ensure `finally` closes the server even if `useDriverAndCloseIde` throws.
- **CI environment checks**: verify `xvfb-run` is present on `ubuntu-latest` (or install `xvfb` explicitly), and note the Ultimate IDE license/startup behavior as a first-run CI risk. Plan’s existing note to report actual failure rather than mask it is appropriate.
- **Starter context naming**: use a unique `Starter.newContext` test name per test to avoid artifact directory collisions; Starter wipes `config` but preserves `system` (`IDEDataPaths.createPaths`), so onboarding state should be fresh per run, but test names should still be distinct.
- **Plan wording/consistency**: `src/main/res/localizepipe-settings.json` (line 250) contradicts `src/main/localizepipe-settings.json` (line 148); fix both to the parent path. Also clarify whether “schema v2, canonical binding present” asserts `originOperationId == "auto-bind-settings-save"` generated by onboarding.

### Clarifying questions
None essential; the operator authorization for minimal production hooks/bug fixes and the four-scenario scope are sufficient.