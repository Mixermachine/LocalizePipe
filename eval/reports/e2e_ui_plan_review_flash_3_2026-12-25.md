## Verdict: SOUND WITH MINOR NOTES

Verified the revised plan against repository source at `ea3c73dd` on `feature/e2e-ui-testing` and against `C:\Users\admin\Downloads\e2e.md`. No files were modified.

The folded P1/P2 items from prior reviews match the source: settings path/schema/canonical binding (`LocalizePipeSettingsStore.kt:101-103,206-213,355-417,498-526`; `PlatformLocaleModels.kt:1488-1536`; `ProjectLocaleProfiles.kt:42-49,249-275`), DonePage eager summary bug (`OnboardingWizard.kt:1053-1069,1116-1149`), model-plan tree hidden with empty batches (`LocalizePipeSwingPanel.kt:615-621`), unload contract (`OllamaModelAvailabilityChecker.kt:182-199,285-306`; `LocalAiTranslationService.kt:292-330,697-720`), three `Finish setup` controls (`LocalizePipeSwingPanel.kt:263,377-395`, `plugin.xml:52-55`), Settings labels/default test target/RAM feasibility (`LocalizePipeSettingsConfigurable.kt:150-236,350,764-784,918-922`; `ModelRouting.kt:244-321`; `ModelCatalogGenerated.kt:25`), verify text (`LocalizePipeBundle.properties:48-49`), and CI/configuration-cache notes (`gradle.properties:2`, `eval/scripts/run_gradle_visible.bat`).

### P0
None.

### P1
None.

### P2 — minor accuracy/robustness fixes

1. **Contradictory mock prompt-parsing instructions (§4.2, lines 146-153).** The plan first says parse with `prompt.substringAfterLast("Text: ")`, then the next bullet says “not `substringAfterLast`” and specifies `prompt.lineSequence().lastOrNull { it.startsWith("Text: ") }?.removePrefix("Text: ")`. Required fix: keep only the final-line parser (or one canonical parser) in §4.2 so implementation cannot pick the contradictory instruction. Reference: `LocalAiTranslationService.kt:697-720` (`buildPrompt` appends `Text: $baseText` as the final line).

2. **Smoke helper naming and optional wording still contradict §4.4 (§6.2.1 lines 232-237).** Phase 3 still names `dismissAutoOnboardingIfPresent` and says the tool window entry exists “if exposed”, while §4.4 (lines 213-215) requires `dismissAutoOnboarding` to fail if the auto-opened `LocalizePipe setup` dialog is absent. Required fix: use `dismissAutoOnboarding` consistently and state the auto-open dialog is required; keep “if exposed” only for the optional tool-window button assertion. References: `OnboardingStartupActivity.kt:16-30`, `OnboardingWizard.kt:1272-1283`.

3. **Toolbar `Finish setup` action-ID attribution is inaccurate (§6.1 line 276).** The toolbar control is the unregistered inner `LocalizePipeSwingPanel.FinishSetupAction` (`LocalizePipeSwingPanel.kt:395-403`), while `LocalizePipe.FinishSetup` is a separate registered `ui.onboarding.FinishSetupAction` (`plugin.xml:52-55`, `FinishSetupAction.kt`). Both open the wizard, but they are not the same action. Required fix: reword to “use `invokeAction("LocalizePipe.FinishSetup")` for the authoritative reopen path; the inner toolbar affordance gets its own distinct accessible name and must not be clicked by ambiguous visible text.”

4. **DonePage fix should refresh the mode label too (§1 lines 29-33, §6.1 lines 293-295).** `DonePage.component()` computes both `actualMode = session.settings.routingMode.label` and `targets` eagerly (`OnboardingWizard.kt:1062-1069`). On a fresh default run the mode happens to be correct, but on a stored `SPECIFIC` run choosing Small the eager mode text can also be stale. Required fix: recompute/refresh both mode and target text in `onEnter()` (or rebuild the summary from current session state), not just the target portion.

5. **“missing German rows in table” is not the literal table text (§6.2.3 line 352).** The `Missing Locales` column displays raw locale tags from `group.missingLocales` (`GroupedStringRows.kt:36`, `LocalizePipeSwingPanel.kt:895,913`), i.e. `de`, not “German”. Required fix: assert `de` in the `Missing Locales` column / expected status labels, or phrase it explicitly as raw tags.

6. **Make fixture base strings and mock map alignment explicit (§4.2 lines 150-156, §4.3 lines 176-196).** The mock is keyed by exact prompt base text, but §4.3 specifies fixture keys without base strings, and §4.2 lists map entries by key name (`app_name` → `Meine App`). Required fix: specify exact base texts and the `values-de` sentinel (and ensure the sentinel differs from the base text so `StringsXmlScanner` marks it `UP_TO_DATE`, not skipped as `IDENTICAL`). References: `StringsXmlScanner.kt:165-180`.

7. **Account for the Languages page 150 ms search debounce (§6.2.2).** `LanguagesPage` rebuilds checkboxes from a 150 ms debounce timer (`OnboardingWizard.kt:815-820,874-899`). After typing `German`, the test must wait for `LocalizePipe.Onboarding.Target.de` to appear before clicking it (Driver wait, no sleep), rather than querying immediately. Add that explicit wait to Scenario 2.

8. **Confirm fixture Gradle-sync behavior in the smoke gate (§4.3 lines 178-181, §5).** `ProjectLocaleProfiles.collectGradleSources` requires a `build.gradle(.kts)` containing `minSdk` (`ProjectLocaleProfiles.kt:249-275`), so the fixture may trigger IDE Gradle project detection/sync. The plan’s fallback note is reasonable, but Gate 3 should explicitly verify no blocking Gradle import dialog/IDE exception occurs with the minimal fixture, and document the resolution if it does.

### Residual risks noted by the plan (already documented, no change required)

- Starter config freshness / onboarding auto-open determinism must be verified in Phase 1/2 (`OnboardingStartupActivity.kt:22-25` skips only `isUnitTestMode`).
- Ultimate IDE startup/license and runner RAM on GitHub-hosted Ubuntu are first-run CI risks; escalation is documented in §7/§10.
- Local port `127.0.0.1:11434` must be free; fail-fast behavior is correctly specified.