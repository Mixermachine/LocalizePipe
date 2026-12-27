## Verdict: SOUND WITH MINOR NOTES

All seven prior P1 findings from `eval/reports/e2e_ui_plan_review_flash_1_2026-12-25.md` are resolved in the revised plan:

1. **Settings path:** §4.3 and §6.2.2 now use `src/main/localizepipe-settings.json`; matches `LocalizePipeSettingsStore.settingsFilePath` (`scan/LocalizePipeSettingsStore.kt:101-103`).
2. **DonePage bug:** §1, §6.1, §6.2.2 now name the eager-summary bug and require fixing `DonePage` without weakening the `de (German)` assertion. Matches `ui/onboarding/OnboardingWizard.kt:914-917,1053-1069,1116-1149`.
3. **Scan vs model-plan tree:** §6.2.3 now asserts table/count labels after scan, treats tree assertions as optional during translation, and waits for post-translation `scheduleRescan(100)` settling. Matches `ui/swing/LocalizePipeSwingPanel.kt:406-497,615-621` and `ui/toolwindow/LocalizePipeToolWindowController.kt:668`.
4. **Unload contract:** §4.2 now separates unload requests, returns an acknowledgement, excludes unloads from translation assertions, and parses the `Text:` suffix. Matches `translation/service/LocalAiTranslationService.kt:292-330,697-720` and `settings/OllamaModelAvailabilityChecker.kt:182-199`.
5. **Binding schema:** §4.3 now includes binding `schemaVersion: 1`, all strict fields, and the deterministic ID. Matches `scan/LocalizePipeSettingsStore.kt:498-526` and `model/PlatformLocaleModels.kt:1488-1489,1529-1536`.
6. **Duplicate Finish setup:** §6.1/§6.2.4 now calls for distinct accessible names and `invokeAction("LocalizePipe.FinishSetup")`. Matches the three controls in `ui/swing/LocalizePipeSwingPanel.kt:263,377-399` and `plugin.xml`.
7. **`--rerun-tasks`:** §6.3 and workflow now force execution for both anti-flake runs and verify fresh XML timestamps.

### P0
None.

### P1
None.

### P2 — minor correctness/robustness fixes

1. **Mock `/api/delete` method is wrong in §4.2 (line 151).**
   `OllamaModelAvailabilityChecker.deleteModel` sends **`POST /api/delete`** with a JSON body; `executeRequest` POSTs whenever `postJsonBody != null` (`settings/OllamaModelAvailabilityChecker.kt:107-118,285-306`). The comment there says DELETE, but the implementation is POST. No planned scenario clicks Remove, so this does not block the four tests, but the mock contract should accept `POST /api/delete` (and optionally DELETE) and return 200, or future Settings-remove tests will get 404.

2. **Visible-console gate commands need path/quoting fixes.**
   The launcher is `eval/scripts/run_gradle_visible.bat`, not `run_gradle_visible.bat` in cwd. Its argument-collection loop strips double quotes (`%~1`), so `--group="intellij platform"` becomes two Gradle arguments. The Gate 3 command also uses single quotes around `--tests '*PluginStartupSmokeTest'`, which is fragile through the script's embedded PowerShell single-quoted command string. Prefer `powershell Start-Process ... cmd.exe /c "call eval\scripts\run_gradle_visible.bat ..."` as prior plans do, use `tasks --all` (or invoke Gradle directly with correct PowerShell quoting) for Gate 1, and use double quotes for `--tests "*PluginStartupSmokeTest"` (or a filtered log/property approach).

3. **Accessible-name plan is slightly under-specified/contradictory.**
   There are **three** duplicated `Finish setup` affordances: toolbar `FinishSetupAction` (`LocalizePipeSwingPanel.kt:395-403`), setup-hint button (`:377-390`), and empty-state button (`:263`). §6.1 refers to “two different `Finish setup` controls” and says `Settings` “remains visible text”; §6.2.4 asks for a unique accessible name for `Settings`. Explicitly assign distinct accessible names to all three Finish-setup controls and to custom toolbar actions used by tests (`Settings`, `Rescan`, `Translate`/`Cancel`), since the tool-window header can also expose a “Settings” gear. Also specify that the wizard primary button’s accessible name updates between `.Next` and `.Finish` when `primaryLabel()` changes.

4. **Add project-ready/indexing waits to every scenario, not only smoke.**
   Scenario 3 relies on `FilenameIndex` inside `StringsXmlScanner.scan` (`scan/StringsXmlScanner.kt:12,25`); opening the tool window while indexing is still running can produce an empty/partial initial scan and a flaky failure. Require `waitForIndicators(...)`/smart-mode readiness (or an explicit initial-scan completion wait) in Scenarios 2–4 as well.

5. **Mock prompt/fallback hardening.**
   `prompt.substringAfterLast("Text: ")` works for current `buildPrompt` output (`LocalAiTranslationService.kt:697-720`), but parsing the final `\nText: ` line is safer if steering/context ever contains that literal. Also state that fallback translations must pass **both** `TranslationSanity` and `TranslationOutputValidator` (XML-safe, placeholders/tags preserved; `translation/TranslationOutputValidator.kt`), not just length/marker checks. Add a small unit test for mock request classification (translation vs unload) and prompt extraction.

6. **Scenario 3’s optional model-plan-tree assertion can be racy.**
   With an instantaneous mock response, the `modelPlanHost` tree may disappear before an optional assertion runs. Either make it deterministic (e.g. a deliberately delayed NDJSON chunk from the mock while asserting the tree) or drop the tree assertion and keep the file/table assertions.

7. **Ensure Settings test controls are scrolled into view.**
   The Test panel is also inside the configurable’s `JBScrollPane` (`LocalizePipeSettingsConfigurable.kt:350`). Scenario 4 mentions scrolling for `Advanced`, but the Test source field/target combo/`Test translation`/result area may also be below the fold; explicitly scroll/ensure visibility before interacting.

8. **`dismissAutoOnboardingIfPresent` wording should be deterministic.**
   “wait for dialog … (or no dialog after indexing?)” could silently mask a stale Starter config and break Scenario 4’s “Finish setup opens at Welcome” assumption. Verify Starter config disposal (`OnboardingStore` state in `config/options/localizepipe-onboarding.xml`), and if not fresh, reset explicitly before launch. In smoke, assert the auto-open actually occurs rather than allowing absence.

9. **CI hardening notes (already acknowledged as risks).**
   Consider a preflight step printing RAM/CPU/`xvfb-run --help` and recording whether `org.gradle.configuration-cache=true` (`gradle.properties`) is compatible with `testUi`; add a documented `--no-configuration-cache` fallback if the first run hits a cache/store issue. The RAM and Ultimate-license risks are explicitly documented and escalated in §7/§10, which is appropriate for a first hosted run.