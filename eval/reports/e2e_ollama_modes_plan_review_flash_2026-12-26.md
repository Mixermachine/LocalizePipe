## Verdict: REVISE

The architecture is directionally sound: the mode property, profile seam, mock preservation, output isolation, real preflight, canonical assertions, mode-aware XML guard, and phase outline are coherent, and the planned Gradle/IPGP wiring is feasible. However, I found real-mode feasibility, safety, and assertion gaps that must be corrected before implementation.

## Findings

### P0 — Must fix before implementation

1. **Real-mode test waits do not raise the product's 45-second Ollama request timeout.**
   - Plan §4.2 lines 208–211 and §8 line 407 rely on 5-minute real-profile test waits for cold model loads.
   - Product code: `TranslationSettingsService.kt:82` defaults `timeoutSeconds` to `45L`. `OnboardingWizard.kt:738` copies `session.settings.requestTimeoutSeconds()` into Verify; `LocalAiTranslationService.kt:503–530` builds the HTTP/stream timeouts from that value and retries per `retryCount`; `LocalizePipeSettingsConfigurable.kt:765–810` uses the Settings snapshot timeout; tool-window translation uses app settings.
   - A cold load of `index-translate:9b` (6.4 GB) or `translategemma:12b` (8.1 GB) can exceed 45 s. The product will show `Not working yet: Ollama request timed out after 45s…` or `Test failed`, and the test will wait five minutes before failing.
   - **Correction:** add an explicit real-mode mechanism: either seed app-level `options/localizepipe.xml` in the Starter context with `timeoutSeconds=300` before launch (and delete/reset it per run), or pre-warm the exact model tag the product will call before launching the IDE, after confirming `/api/ps` is empty, with `keep_alive`, and treat/clean it up as test-owned. State that test waits alone are insufficient. Gate 3 should record the effective product request timeout.

2. **The Prerequisites page version assertion is missing from the mode-variable assertion inventory.**
   - Plan §2 lines 52–59 and §4.3 omit `OnboardingWizardE2ETest.kt:42`, which hard-codes `waitForDialogText(..., "Ollama 0.35.0 answering", 60.seconds)`.
   - The product renders `Ollama <observed version> answering` (`OnboardingWizard.kt:387`). Any real Ollama version other than literally `0.35.0` (e.g. `0.36.x`) fails the shared scenario on Prerequisites.
   - **Correction:** add a profile seam for the Prerequisites assertion: mock keeps the exact `Ollama 0.35.0 answering`; real expects `Ollama <preflight version> answering` derived from the observed `/api/version` (or a profile-defined matcher that validates the version), and records the observed version in evidence. Add it to §2, §4.2, and §4.3.

3. **Cleanup semantics must explicitly never unload pre-existing or unrelated models.**
   - Plan lines 197–199 require `/api/ps` empty at preflight so the test never unloads an unrelated workload; lines 201–207 say teardown in `finally` unloads models and polls until empty.
   - If preflight fails because `/api/ps` is non-empty, a naive `withOllamaProfile` finally cleanup could unload the pre-existing model, directly violating AGENTS §3 and the plan's own safety rule. If an external workload loads a model during the run, blindly unloading everything in `/api/ps` has the same problem.
   - **Correction:** specify that cleanup/unload is skipped when preflight fails before IDE launch; when preflight succeeds, track only test-owned tags (or the tags the product actually used/resolved) and unload only those. If unexpected models appear in `/api/ps` at teardown, do not unload them; report/fail with their names. Make cleanup polling bounded and specify the exact product-compatible unload request (`POST /api/generate` with `{"model": tag, "keep_alive": 0}`, per `OllamaModelAvailabilityChecker.unload`, lines 182+).

### P1 — Should fix

1. **Preflight family matching is insufficient for the Settings Test translation path.**
   - `LocalizePipeSettingsConfigurable.kt:790–810` resolves `installedForTest` for feasibility but constructs `LocalAiTranslationService(tempSettings, sourceLocaleTagProvider = ...)` without `installedModelsProvider`; the service defaults to `InstalledModels.Unknown` (`LocalAiTranslationService.kt:45`). With `Unknown`, `ModelRouting.tagFor` (`ModelRouting.kt:111`) returns the catalog base tag (`family.ollamaTag`), not an installed variant. For `de`, the best family is `index-translate-9b` (`LanguageRoutingGenerated.kt:3112–3117`), so the Settings test can request `index-translate:9b` even if only `index-translate:9b-opt` is installed.
   - Onboarding Verify (`OnboardingWizard.kt:751`) and the tool window (`LocalizePipeToolWindowController.kt:69,103–114`) do pass installed models, so only Settings Test has this behavior.
   - **Correction:** state in the plan that family-only variant acceptance does not guarantee the Settings Test call tag. Either require the exact base call tag (`index-translate:9b`) to be installed as a Gate 3 prerequisite, or record it as a known product limitation and stop with a prerequisite/operator decision if only a variant is installed. Fixing it in production would exceed the "no production edits" constraint.

2. **Real and mock runs share Starter context directories and app settings.**
   - `BaseUiTest.kt:72` deletes only `options/localizepipe-onboarding.xml`. Starter contexts are keyed by test name and target token (`BaseUiTest.kt` `Starter.newContext(testName = "$testName-${TargetIdeAdapter.TARGET_TOKEN}", ...)`), not by mode. Inspector of `out/ide-tests/tests/IU-261.22158.277/...` and `IU-263.9005.84/...` confirms reusable per-scenario directories.
   - Starter 263 retains context config; if a real run or seeded timeout writes `options/localizepipe.xml` (or later phases use Apply/OK), settings such as base URL, temperature, routing mode, or timeout leak into subsequent mock/real runs. The current mock runs did not create `localizepipe.xml` only because no settings were saved; that assumption is fragile once real-mode timeout seeding or Settings Apply is added. Real runs also overwrite mock `out/ide-tests` logs/config under the same context paths, conflicting with "mock evidence is never overwritten" (line 142).
   - **Correction:** in real mode only, append a mode token to Starter context/test names (or otherwise isolate `out/ide-tests` contexts), explicitly delete/reset `options/localizepipe.xml` before each run, and snapshot each run's logs before starting the next. Keep mock output paths unchanged.

3. **Gate 3 prerequisites omit hardware feasibility required by Settings Test.**
   - `LocalizePipeSettingsConfigurable.kt:786–801` calls `ModelRouting.feasibility` with detected free disk and total RAM. Settings Test fails before translating if free disk is below ~14.5 GB (8.1 + 6.4 GB storage) or RAM is below ~8.7 GB (`ModelCatalogGenerated` storage/runtime values).
   - Plan Gate 3 lines 344–350 list only Ollama version/models/`/api/ps`.
   - **Correction:** include hardware/disk/RAM facts in real preflight or Gate 3 prerequisites, record them in evidence, and stop with an actionable prerequisite failure if feasibility is short.

4. **Preflight and cleanup HTTP behavior needs explicit bounded failure handling.**
   - Plan lines 189–204 do not specify timeouts for `/api/version`, `/api/tags`, `/api/ps`, or unload requests, nor handle malformed/non-2xx `/api/ps` responses. Treating a malformed or failed `/api/ps` as "empty" would bypass VRAM isolation; unbounded polling can hang the worker.
   - **Correction:** specify bounded connect/request timeouts (e.g. seconds for preflight, bounded deadline for cleanup polling; no `Thread.sleep` in test code), fail on non-2xx/malformed `/api/version`, `/api/tags`, and `/api/ps`, and report the raw response/status in errors.

5. **Real-mode waits should fail fast on explicit product failure sentences and capture raw diagnostics.**
   - Current waits such as `OnboardingWizardE2ETest.kt:68–75` wait only for a success sentence; `SettingsTestTranslationAndReopenSetupE2ETest.kt:52–63` waits for `Test succeeded`/`Einstellungen`; a product failure (`Not working yet:`, `Test failed:`) leaves the test waiting minutes before a generic timeout.
   - Plan §4.3 lines 253–255 promises raw answer/validator diagnostics but does not specify failure detection during waits.
   - **Correction:** in the real profile, poll for both success and explicit failure status/sentences and fail immediately with the raw status/message; include raw answer, normalized answer, source, and validator errors in all mismatch assertions. For tool-window translation, detect error rows/status where possible and include the IDE/plugin log or row message if keys never appear.

### P2 — Minor / documentation / follow-up

1. **Contradictory wording about `MockOllamaServerTest`.** Plan §1 line 23, §3 lines 110–113, and §5 lines 291–295 say mock contract content/behavior stays unchanged, while §4.5 lines 271–277 says to add/cover preflight assertions in it. Clarify that `MockOllamaServer.kt` behavior is unchanged; `MockOllamaServerTest.kt` may gain pure helper assertions folded into the existing single test method so the mock count stays 5 and no extra test class is added to `src/testUiShared`. Also note "invalid `Pe2eOllama` property" is Gradle configuration behavior (Gate 1), whereas the test helper can only test the mode parser with an invalid string.

2. **Grounding inaccuracies / baseline snapshot.** Plan §2 lines 78–80 lists `RoutingMode.kt` among uncommitted E2E production work; `git status --short` shows only `build.gradle.kts`, `LocalizePipeSettingsConfigurable.kt`, `OnboardingWizard.kt`, and `LocalizePipeSwingPanel.kt` modified. Also `src/main/resources/intentionDescriptions/` is untracked production content; include it in the baseline snapshot/diff check, not just the modified Kotlin files.

3. **Clarify real model-row states.** `SettingsModelsPanel.kt:306–310` renders `installed` or `installed · from Hugging Face` (and `not installed`). Real assertions should accept either installed state, matched per required family display name (`TranslateGemma 12B`, `Index-Translate 9B`), rather than a global `installed` count. Also name exact family IDs (`translategemma-12b`, `index-translate-9b`) rather than shorthand `translategemma`/`index-translate`.

4. **Evidence logging route.** Gradle `Test` does not print test stdout to the console by default. Specify whether `[e2e-real-ollama]` lines are captured via JUnit XML `<system-out>` (already retained in evidence snapshots) or an explicit evidence file / `testLogging.showStandardStreams` for real mode only; otherwise Gate 3's "test output records …" claim may not be visible in the Gradle log. Also ensure normalization/regex extraction handles multiline answers and typographic quotes, while preserving raw output.

5. **Phase 2–7 coverage gaps (not Phase 1 blockers).**
   - Phase 4 does not explicitly cover Settings `Ollama runtime`, `Temperature`, `Request timeout`, `Retry count`, `Remove added trailing period`, or `Allow translating below-bar or unmeasured languages` UI/effect/persistence; add these under Settings save/apply or mark unit-only.
   - `OpenLocalizePipeIntentionAction` (editor intention registered in `plugin.xml:37–41`) and the registered `LocalizePipe.FinishSetup` action (`plugin.xml:51–55`) are not covered by any later phase; current tests only use toolbar buttons.
   - `ProviderRemovalNotifier` / legacy HuggingFace migration notification is not mentioned; assign it to Phase 5 or record as explicit boundary.
   - Explicitly name `KeyTranslationsDialog` (row double-click), `LanguageEvidenceDialog` ("Why?" button), and `localeWarningButton` ("Review in Languages") in Phase 4 rather than leaving them implicit under details pane/warning panel.
   - Later failure phases appear entirely mock/stub-based; state explicitly that real-mode coverage is happy-path functional smoke only, or add a later real-mode negative boundary check if desired.

## Feasibility, safety, and phase folding

- **Gradle/IPGP feasibility:** Sound. I inspected IPGP 2.20.1 `TestIdeUiTask`: it extends `org.gradle.api.tasks.testing.Test`, sets only Starter classpath/plugin/version properties, and does not pin custom reports/output directories, so changing `reports.junitXml.outputLocation`, `reports.html.outputLocation`, `binaryResultsDirectory`, `ui.test.screenshots.path`, and applying a `filter { excludeTestsMatching(...) }` per task is feasible. Gradle 9.4 exposes `AbstractTestTask.getBinaryResultsDirectory()` and `TestTaskReports`. Java 21/25 toolchain wiring is untouched. `providers.gradleProperty` plus real runs using `--no-configuration-cache` is safe; validate the property eagerly enough for `-Pe2eOllama=bogus` to fail before any task launch.
- **Safety/constraints:** Plan correctly preserves mock exact assertions and fail-on-IDE-exception, keeps `MockOllamaServer` fail-fast on port 11434, forbids pull/delete and production edits/frozen paths, and keeps CI mock-only. The cleanup/preflight safety contract and mock/real context isolation need the corrections above. Note mock runs still require port 11434 to be free, so the operator must stop/avoid local Ollama during Gate 2 even though real runs require it.
- **Phase folding:** Broadly sensible. Phase 2 (mock progress/transient UI), Phase 3 (failure/negative/navigation), Phase 4 (actions/features/Settings), Phase 5 (project/data/persistence), Phase 6 (harness/evidence), and Phase 7 (CI/platform) cover most visible product surfaces and prior deferred items. No major phase is misplaced, but the specific gaps listed in P2-5 should be assigned or explicitly bounded. The plan correctly states later phases are not authorized here.

## Explicitly not statically verified

- No contact with real Ollama at `127.0.0.1:11434`: I could not verify the local daemon version, installed tags (`-opt` variants versus base tags), `/api/ps`, or actual model latency/timeout behavior; findings about them are grounded in product code and are conditional on the host state.
- Did not run Gradle builds/tests, configuration-cache validation, IPGP task wiring at execution time, XML guard script execution, or host/CI/Xvfb execution.
- Did not exhaustively inspect every product UI dialog/feature for later-phase completeness; phase coverage was checked by reading the current tests, product UI code, and plugin configuration.
- Did not edit any files or create commits/staged changes; this was read-only inspection.