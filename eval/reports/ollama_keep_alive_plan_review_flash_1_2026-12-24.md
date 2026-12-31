## Verdict: REVISE

### P1 blocker

**1. Onboarding verification is promised in the contract but missing from the design, workstreams, and tests**

- **Evidence:** Behavior Contract rule 6 (`eval/plans/2026-12-24-ollama-model-keep-alive.md:46-51`) states that onboarding verification must use the effective setting. The Design section (`:62-132`), Tests (`:133-168`), and Workstreams (`:169-177`) never mention `OnboardingWizard.kt`. In the current code, `OnboardingWizard.verify()` creates a fresh temporary `TranslationSettingsService()` and manually copies only timeout, retries, temperature, trailing-period, and below-bar settings (`src/main/kotlin/de/aarondietz/localizepipe/ui/onboarding/OnboardingWizard.kt:731-746`).
- **Why blocking:** The temporary service defaults to Off + 5 minutes. Even when the user enables keep-alive, onboarding verification would omit `keep_alive` and still explicitly unload the model, directly contradicting rule 6.
- **Required fix:** Add `OnboardingWizard.kt` explicitly to the design and workstreams. Copy `ollamaKeepAliveEnabled` and `ollamaKeepAliveMinutes` into its temporary settings, preferably through a shared snapshot/copy helper used by both Settings Test and onboarding. Add a deterministic regression test for onboarding verification wiring without live Ollama.

No other P0/P1 blockers found. The core payload, boundary/finally suppression, `BatchPhase.DONE` preservation, persistence defaults, and UI design match the current code.

### Non-blocking notes

1. **Rule 5 lacks a direct test.** The tests only verify that initial and CPU-retry payloads share `keep_alive` (`plan:153-154`); they would not catch an implementation that re-reads `settings.ollamaKeepAliveSeconds()` on retry or for a second row. Add a multi-row/multi-batch loopback test that changes the setting after the first request/progress callback and asserts all requests and unload decisions still use the initially captured policy.

2. **Test-translation test checks capture, not propagation.** The proposed test only verifies the snapshot contains checkbox/spinner values before Apply (`plan:163-165`). Also assert that `executeTestTranslation()` copies those values into its temporary service and therefore affects payload/unload behavior. `SettingsSnapshot` is currently `private` (`LocalizePipeSettingsConfigurable.kt:734`), so an `internal` accessor returning it would not compile unless the type is also made internal; alternatively expose a primitive pair/value.

3. **The unload recorder test bypasses the real unload path.** Injecting `modelUnloader` verifies call suppression, but it skips `unloadModel()` and `OllamaModelAvailabilityChecker.unload()`. Add at least one loopback test without an injected unloader: Off should issue the follow-up `/api/generate` unload request containing `"keep_alive": 0`; On should issue none. Keep the lambda test for boundary metadata.

4. **UI tests need to disable the live model probe.** `CreateComponent()`/`reset()` calls `SettingsModelsPanel.reload()`, which starts an asynchronous `/api/tags` probe unless `installedModelsPreview` is set (`SettingsModelsPanel.kt:390-409`). Set `installedModelsPreview = emptySet()` in `OllamaKeepAliveSettingsTest` to keep tests deterministic.

5. **Make the Gradle launch explicitly non-blocking.** `eval/scripts/run_gradle_visible.bat` blocks until Gradle exits. The verification section's `call ...` wording could lead to a synchronous agent-shell run. Specify spawning it through `Start-Process`/`start` in a titled console and observing the log asynchronously.

6. **File and function references are otherwise accurate.** All named production/test files, the existing `unload` helper, `buildOllamaPayload`, `BatchPhase.DONE`, and the preview seams exist. The only missing entry point is `OnboardingWizard.kt`.
