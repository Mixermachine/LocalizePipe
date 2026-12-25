# Ollama Model Keep-Alive Setting (Opt-In)

Status: APPROVED FOR IMPLEMENTATION (plan review 3 with v4.1 flash high:
`eval/reports/ollama_keep_alive_plan_review_flash_3_2026-12-24.md` returned
SOUND WITH MINOR NOTES. Scope per operator ruling: advanced Settings option only;
no onboarding presentation or onboarding changes. Earlier reviews: 1 REVISE,
2 SOUND WITH MINOR NOTES before the onboarding scope was removed.)
Date: 2026-12-24
Branch: `feature/ollama-model-keep-alive`
Base: `0668cce7` (`feature/language-steering-append-overwrite`)

## Goal

Add an opt-in, plugin-wide Ollama setting that lets the user choose how long Ollama
should keep a model loaded after it is used, instead of LocalizePipe always asking
Ollama to unload the model immediately after a batch.

The feature is strictly opt-in. When disabled (the default), generation payloads and
explicit unload behavior stay exactly as they are today.

## Behavior Contract

| Setting | Generation payload | Batch-boundary unload | Cancellation/error unload |
| --- | --- | --- | --- |
| Off (default) | No `keep_alive` field (server default as today) | Explicit `keep_alive: 0` unload as today | Explicit unload in `finally` as today |
| On | Top-level `"keep_alive": <seconds>` in every `/api/generate` request | No explicit unload; only Ollama's keep-alive timer applies | No explicit unload; only Ollama's keep-alive timer applies |

Rules:

1. **Opt-in duration.** The option is a boolean plus a duration in whole minutes,
   default **5 minutes**, valid range **1..1440 minutes** (1 minute to 24 hours).
   `keep_alive` is sent as a top-level JSON number of seconds
   (`minutes * 60L`, e.g. 5 minutes -> `300`). It is not placed under `options`.
2. **Off is behavior-compatible.** With the option off, generated requests must not
   contain `keep_alive`, and explicit unload calls (`keep_alive: 0`) must still happen
   at every batch boundary and in the `finally` cancellation path.
3. **On suppresses LocalizePipe's explicit unload.** With the option on, LocalizePipe
   does not call `OllamaModelAvailabilityChecker.unload` at batch boundaries or in the
   `finally` path. Ollama owns the unload after the configured duration from the last
   request. The UI tooltip states that in a hybrid run more than one model may remain
   resident in VRAM until the duration expires.
4. **Batch lifecycle remains truthful.** Even when explicit unload is skipped, the
   batch-boundary code must still publish the `BatchPhase.DONE` state for that batch.
   Only the network unload call is suppressed.
5. **Policy is captured once per run.** `LocalAiTranslationService.translateRows`
   reads the effective keep-alive policy (enabled + seconds) once at the start of the
   run and threads it through payload construction and unload decisions, so a settings
   edit racing with an in-flight run cannot produce mixed payload/unload behavior.
   Both the initial request and the CPU spill-over retry payload use the same value.
6. **Effective setting applies to Settings "Test translation" and normal translation.**
   The Settings snapshot used for "Test translation" must carry the checkbox/spinner
   values currently shown in the UI (before Apply) so the test button reflects the new
   setting. Test translation with the option on follows rule 3 as well.
   **Onboarding is intentionally out of scope:** this is an advanced Settings option,
   not presented in onboarding, and the onboarding page/flow and its temporary
   verification settings stay unchanged (default Off behavior).
7. **No daemon probing or timer process.** LocalizePipe does not read Ollama env vars or
   schedule its own unload timer. It only sends the request-level `keep_alive` when
   opted in, or the existing explicit `keep_alive: 0` unload when not opted in. Toggling
   the setting does not issue an immediate Ollama request; it affects subsequent
   requests.
8. **Persisted defaults and validation.** Existing `localizepipe.xml` files without the
   new fields read as Off + 5 minutes. Stored minutes outside 1..1440 fall back to the
   default 5 on read and UI reset; values written from the UI are clamped to 1..1440.
   No migration flag or schema bump is needed.

## Design

### 1. Persistent application settings + shared generation-settings snapshot

File: `src/main/kotlin/de/aarondietz/localizepipe/settings/TranslationSettingsService.kt`

Add to `TranslationState`:

- `var ollamaKeepAliveEnabled by property(false)`
- `var ollamaKeepAliveMinutes by property(5)`

Add service API (exact names used by service/UI/tests):

- `fun ollamaKeepAliveEnabled(): Boolean`
- `fun setOllamaKeepAliveEnabledFromUi(value: Boolean)`
- `fun ollamaKeepAliveMinutes(): Int` - returns stored minutes if in `1..1440`,
  otherwise the default `5` (does not mutate persisted state on read)
- `fun setOllamaKeepAliveMinutesFromUi(value: Int)` - stores `value.coerceIn(1, 1440)`
- `fun ollamaKeepAliveSeconds(): Long?` - returns `null` when disabled, otherwise
  `ollamaKeepAliveMinutes() * 60L`

Add a small shared snapshot/copy helper in the same file used by the Settings
"Test translation" path (and unit-tested directly), so its temporary
`TranslationSettingsService` receives the same generation fields:

```kotlin
internal data class GenerationSettingsSnapshot(
    val timeoutSeconds: Long,
    val retryCount: Int,
    val temperature: Float,
    val removeAddedTrailingPeriod: Boolean,
    val allowBelowBarTranslations: Boolean,
    val ollamaKeepAliveEnabled: Boolean,
    val ollamaKeepAliveMinutes: Int,
)

internal fun TranslationSettingsService.captureGenerationSettings(): GenerationSettingsSnapshot
internal fun TranslationSettingsService.applyGenerationSettings(snapshot: GenerationSettingsSnapshot)
```

`captureGenerationSettings()` reads current effective service values; the Settings UI
builds the snapshot from its controls (not only stored service fields) and Settings
test translation calls `applyGenerationSettings(...)` when building its temporary
service.

No change to `unload()` in `OllamaModelAvailabilityChecker.kt`; it stays the explicit
`keep_alive: 0` helper.

### 2. Settings UI (Advanced > Connection)

File: `src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`

Add in the Connection panel, immediately after the Ollama runtime selector:

- Checkbox: `"Keep model loaded after translation"` with stable component name
  `"ollamaKeepAliveCheckBox"`.
- Spinner label/row: `"Keep loaded for (minutes)"` with `SpinnerNumberModel(5, 1, 1440, 1)`
  and stable component name `"ollamaKeepAliveMinutesSpinner"`.
- Tooltip on both controls explains: Off (default) asks Ollama to unload after each
  batch; On sends the selected keep-alive duration with requests and skips the
  immediate unload; hybrid runs may keep more than one model resident in VRAM;
  Ollama unloads after the duration expires; applies to the configured Ollama endpoint.
- Checkbox toggles spinner enabled state (`isEnabled = checkbox.isSelected`) and reruns
  on reset; the spinner still displays its value while disabled.

Wire-up:

- `reset()`: set checkbox from `ollamaKeepAliveEnabled()`, spinner from
  `ollamaKeepAliveMinutes()`, update spinner enabled state.
- `isModified()`: compare checkbox to `ollamaKeepAliveEnabled()` and spinner value to
  `ollamaKeepAliveMinutes()`.
- `apply()`: persist both via the UI setters (minutes clamped 1..1440; store both even
  when disabled so toggling later preserves the chosen duration).
- `SettingsSnapshot` (make it `internal`, along with an internal
  `settingsSnapshotFromUi()` accessor or equivalent primitive accessor for tests):
  add `ollamaKeepAliveEnabled` and `ollamaKeepAliveMinutes`; populate in
  `settingsSnapshotFromUi()` from the controls directly (before Apply).
- `executeTestTranslation()`: build its temporary `TranslationSettingsService` via a
  small internal helper `buildTestTranslationSettings(snapshot: SettingsSnapshot)`
  that preserves the existing base URL, model, routing mode, runtime mode and
  source-locale handling and applies
  `applyGenerationSettings(GenerationSettingsSnapshot(...))` (including the two
  keep-alive fields) so test translation obeys the current UI controls.
- `SettingsModelsPanel` and other settings sections are not changed.

### 3. Request payload and unload policy

File: `src/main/kotlin/de/aarondietz/localizepipe/translation/service/LocalAiTranslationService.kt`

- Extend internal helper
  `buildOllamaPayload(model, prompt, temperature, runtimeMode, suppressThinking, keepAliveSeconds: Long? = null)`.
  When `keepAliveSeconds != null`, add top-level `"keep_alive": JsonPrimitive(keepAliveSeconds)`;
  when null, emit the current payload unchanged. Keep default `null` so existing
  direct tests/callers compile unchanged.
- In `translateRows`, capture `val keepAliveSeconds = settings.ollamaKeepAliveSeconds()`
  once before processing; pass it through the row/retry/request path and into both
  the initial and CPU-retry payload builders.
- At a batch boundary: always update the batch state to `BatchPhase.DONE` and record
  boundary completion; call `unload(tag)` only when `keepAliveSeconds == null`.
- In `finally`: when `keepAliveSeconds != null`, do not call `unload(...)` for an
  unfinished batch; when null, keep the existing behavior exactly.

## Tests

1. **Settings service unit tests** (`TranslationSettingsServiceTest.kt`):
   - defaults are disabled, 5 minutes, `ollamaKeepAliveSeconds() == null`;
   - enabling with 10 minutes yields `600L`; disabling yields `null`;
   - round-trip via `loadState` preserves enabled + minutes; missing fields default to
     Off + 5;
   - invalid stored minutes (`0`, `-3`, `1441`) read as 5 without mutating the stored
     value; UI setter clamps low/high;
   - `captureGenerationSettings()` / `applyGenerationSettings(...)` round-trip all
     shared fields including keep-alive.
2. **Payload + unload behavior tests** (`LocalAiTranslationServiceTest.kt` or a new
   focused test class in the same package):
   - `buildOllamaPayload` with `keepAliveSeconds = null` has no `keep_alive` key;
     with `300L` has top-level numeric `keep_alive == 300` and does not put it inside
     `options`.
   - Loopback fake HTTP server (`com.sun.net.httpserver.HttpServer`, ephemeral port,
     NDJSON response) captures `/api/generate` request JSON and a recording
     `modelUnloader` lambda:
     - Off: request JSON has no `keep_alive`; unloader is called at batch completion.
     - On: request JSON has `keep_alive` equal to configured seconds; unloader is not
       called at completion even though batch state reaches `DONE`.
     - Cancellation/early-exit path: On performs no unload call; Off still unloads.
     - CPU spill-over path: both initial and retry payloads carry the captured
       `keep_alive` when enabled.
     - Policy capture: a multi-row/multi-batch loopback run changes the settings
       (`ollamaKeepAliveEnabled`/minutes) after the first request or progress callback
       and asserts all subsequent requests and unload decisions still use the value
       captured at `translateRows` start.
   - Real unload-path test without an injected `modelUnloader` (all neighbor requests
     captured by the same loopback server):
     - Off issues the follow-up `/api/generate` unload request containing
       `"keep_alive": 0` and does not put keep-alive in generation requests.
     - On issues no follow-up unload request and generation requests contain the
       configured positive `keep_alive`.
3. **Settings UI tests** (new `OllamaKeepAliveSettingsTest.kt` using
   `BasePlatformTestCase` and the existing `settingsOverride`/`scanSettingsOverride`
   preview seam; set `installedModelsPreview = emptySet()` so no live `/api/tags`
   probe is started):
   - default renders checkbox unchecked, spinner value 5, spinner disabled;
   - checking enables spinner; changing checkbox/spinner makes `isModified()` true;
   - `apply()` persists enabled + minutes into the override service; `reset()` after
     external state change reflects stored values and spinner enabled state;
   - toggling off leaves minutes stored (re-enabling remembers them);
   - `settingsSnapshotFromUi()` captures checkbox/spinner values before Apply;
   - `buildTestTranslationSettings(snapshot)` returns a temporary service carrying
     enabled + minutes (and other shared generation fields), proving test translation
     propagation into the same `LocalAiTranslationService` path.
4. **Render regression**: existing `SettingsPanelRenderTest` still passes and renders
   the added Connection controls. Existing onboarding tests remain unchanged (no new
   keep-alive control or wiring in onboarding).

## Implementation Workstreams

- **A. Settings state + API + shared snapshot:** `TranslationSettingsService` fields,
  getters/setters, normalization, `ollamaKeepAliveSeconds()`, and
  `GenerationSettingsSnapshot` capture/apply helpers.
- **B. Service request/unload wiring:** `LocalAiTranslationService` policy capture,
  payload field, boundary/finally suppression without losing `DONE`/batch lifecycle.
- **C. Settings UI + test-translation propagation:** Connection controls, reset/apply/
  modified wiring, internal snapshot/builder helper propagation.
- **D. Tests + verification:** all tests above, full visible Gradle suite, report.

## Verification

- Launch Gradle build/test runs only asynchronously in a visible titled console using
  `powershell Start-Process -PassThru` spawning `cmd.exe /c "call
  eval\scripts\run_gradle_visible.bat <logname> ..."` (the batch file blocks until
  Gradle exits; never invoke it synchronously in the agent shell). Observe completion
  with an asynchronous watcher/log; never sleep/poll in a tool call.
- Run targeted tests visibly and then the full suite visibly (`call
  eval\scripts\run_gradle_visible.bat ollama_keep_alive_full test --console=plain`),
  copy the log into a report artifact, and record exact test counts, skipped,
  failures/errors, and latest XML timestamp.
- Confirm default-off payload/unload parity with the existing behavior tests and a
  clean diff of frozen paths:
  `git diff --name-only -- eval/dataset eval/steering src/generated` (empty).
- No live Ollama/remote GPU calls are required: all behavior is covered against a
  loopback fake server and unit-level settings/UI tests.
- Implementation report: `eval/reports/ollama_keep_alive_implementation_2026-12-24.md`.

## Review Gate

- This plan must be reviewed with `opencode-go/deepseek-v4.1-flash` thinking `high`
  before implementation (Kimi reviews are banned by operator instruction).
- After implementation, run a final implementation review with the same model/thinking
  setting and fix any P0/P1 blockers before reporting completion.

## Out of Scope

- Per-project keep-alive overrides.
- Per-model or per-provider keep-alive maps.
- Automatic scheduling/cleanup timers in LocalizePipe.
- Changing Ollama daemon environment variables or server defaults.
- Monitoring `/api/ps` or auto-unloading previously kept models on setting changes.
- Any change to model routing, language policy, or evaluation scripts/datasets.
- Presenting or configuring the option in onboarding; onboarding page/flow and
  onboarding verification settings remain unchanged.
