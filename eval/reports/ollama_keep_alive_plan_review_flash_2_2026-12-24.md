## Verdict: SOUND WITH MINOR NOTES

No P0/P1 blockers found. The prior P1 blocker and all prior non-blocking notes are resolved; the revised plan matches the current code and is implementable.

### Prior blocker verification

- **Onboarding verification**: `OnboardingWizard.verify()` currently builds `TranslationSettingsService()` and manually copies only timeout/retry/temperature/trailing-period/below-bar (`src/main/kotlin/de/aarondietz/localizepipe/ui/onboarding/OnboardingWizard.kt:731-746`). The revised plan now explicitly adds `OnboardingWizard.kt` in Design ┬º3, Workstream D, and Tests #4, funnelling the copy through `captureGenerationSettings()` / `applyGenerationSettings()`, which includes keep-alive. `WizardSession` is `internal` and already constructed in `WizardPageRenderTest`, so the proposed helper test is accessible and needs no live Ollama call. Resolved.

### Prior non-blocking notes verification

1. **Policy capture test**: Added multi-row/multi-batch loopback test mutating settings after first request/progress and asserting later requests/unload decisions use the captured policy. Matches rule 5 and the single capture point in `translateRows`.
2. **Test-translation propagation**: Plan now makes `SettingsSnapshot` and `settingsSnapshotFromUi()` internal, adds keep-alive fields, and introduces `buildTestTranslationSettings(snapshot)` with a propagation test. `SettingsSnapshot` is currently private at `LocalizePipeSettingsConfigurable.kt:734`; making it internal is compile-feasible under Kotlin test friendship.
3. **Real unload path**: Added loopback tests without an injected `modelUnloader`. Verified `unloadModel()` calls `OllamaModelAvailabilityChecker.unload`, which posts `/api/generate` with `{"model":...,"keep_alive":0}` (`OllamaModelAvailabilityChecker.kt:182-194`).
4. **UI probe suppression**: `installedModelsPreview = emptySet()` is non-null, and `SettingsModelsPanel.refreshInstalledModels()` returns early whenever `installedTagsOverride != null`, so no `/api/tags` probe runs. Verified against `SettingsModelsPanel.kt` and `LocalizePipeSettingsConfigurable.kt:191-192`.
5. **Async Gradle wording**: Verification now explicitly requires `powershell Start-Process -PassThru` spawning `cmd.exe /c "call eval\scripts\run_gradle_visible.bat ..."` and forbids synchronous invocation. `eval/scripts/run_gradle_visible.bat` exists, blocks until Gradle exits, and tees to `build\tmp\<log>.log` (note it adds `timeout /t 20` only on failure, harmless).

### Core design checks against code

- `TranslationState` uses `BaseState.property(...)`; adding `property(false)` / `property(5)` yields absent-field defaults and automatic persistence, so "Off + 5 min" for existing XML is valid.
- `buildOllamaPayload` exists at `LocalAiTranslationService.kt:723-736`; adding `keepAliveSeconds: Long? = null` is source-compatible. CPU retry payload is at `:527-533`, so threading the captured value covers both requests.
- Batch boundary code (`:286-294`) currently performs unload before setting `BatchPhase.DONE`; the plan correctly requires DONE/completed tracking to remain unconditional while only `unload(tag)` is skipped. `finally` suppression (`:296-303`) also matches rule 3.
- All temporary `TranslationSettingsService()` generation entry points are only Settings test translation (`:548`) and onboarding `verify()` (`:731`); both are now covered. Normal translation uses the real service in `LocalizePipeToolWindowController`.
- Loopback tests are feasible: `HttpServer` is available in the JDK, generation responses can drive a `READY` row, and CPU spill-over can be triggered via an allocation-failure HTTP error matching `isGpuAllocationFailure`.

### Minor notes (non-blocking)

1. `verificationTempSettings(session, installed, tag)` does not need `installed` for temp-settings construction (the installed set is only used for the service's `installedModelsProvider` in `verify()`). Dropping that parameter or documenting it would avoid a misleading signature.
2. Clarify that `buildTestTranslationSettings` takes `SettingsSnapshot` and preserves base URL, model, routing mode, runtime mode and source-locale handling while delegating generation fields to `applyGenerationSettings(GenerationSettingsSnapshot)`. The current wording ("applies `GenerationSettingsSnapshot`") is ambiguous about the parameter type and could tempt dropping the existing temp-settings assignments.
3. Test #3 verifies `buildTestTranslationSettings(snapshot)` carries keep-alive, not `executeTestTranslation()` itself. Since the helper is the sole temp-service builder for the test button, that is acceptable; optionally add a check that `executeTestTranslation` delegates to the helper.
4. Optional: add an assertion that `ollamaKeepAliveMinutes()` returns 5 for invalid stored minutes **without mutating** `state.ollamaKeepAliveMinutes`, matching the design promise.
5. The onboarding wiring test should stay as a top-level `internal` helper in the `ui.onboarding` package (or equally accessible) so `WizardPageRenderTest` can call it directly.
