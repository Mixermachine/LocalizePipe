# Ollama Model Keep-Alive Opt-In Implementation Report

Date: 2026-12-24
Branch: `feature/ollama-model-keep-alive`
Base: `0668cce7`
Plan: `eval/plans/2026-12-24-ollama-model-keep-alive.md`
Plan review: `eval/reports/ollama_keep_alive_plan_review_flash_3_2026-12-24.md`
(SOUND WITH MINOR NOTES; earlier review 1 REVISE and review 2 SOUND WITH MINOR NOTES
before the operator ruling removed onboarding scope).

## Implemented behavior

- Added opt-in plugin-wide settings in `TranslationSettingsService`:
  - `ollamaKeepAliveEnabled` default `false`
  - `ollamaKeepAliveMinutes` default `5`, valid range `1..1440`
  - getters/setters `ollamaKeepAliveEnabled()`,
    `setOllamaKeepAliveEnabledFromUi(...)`, `ollamaKeepAliveMinutes()` (invalid stored
    values fall back to 5 without mutating state),
    `setOllamaKeepAliveMinutesFromUi(...)` (clamps 1..1440), and
    `ollamaKeepAliveSeconds()` (`null` when off; minutes * 60 seconds when on).
- Added shared `GenerationSettingsSnapshot`,
  `TranslationSettingsService.captureGenerationSettings()`, and
  `applyGenerationSettings(...)` used by the Settings test-translation snapshot builder.
- Settings UI (Settings > LocalizePipe > Advanced > Connection):
  - checkbox `Keep model loaded after translation` (`ollamaKeepAliveCheckBox`);
  - spinner `Keep loaded for (minutes)` (`ollamaKeepAliveMinutesSpinner`), disabled
    while unchecked;
  - reset/apply/isModified wiring persists both values including storing minutes while
    off; tooltip documents default-off immediate unload, opt-in Ollama TTL behavior,
    hybrid multi-model residency, and configured endpoint scope.
- Request/unload behavior in `LocalAiTranslationService`:
  - captures `ollamaKeepAliveSeconds()` once per `translateRows` run and threads it
    through initial and CPU spill-over retry payloads;
  - `buildOllamaPayload` overload with default-compatible 5-argument bridge for binary
    compatibility; adds top-level `"keep_alive": <seconds>` only when opted in;
  - on opt-in, skips explicit batch-boundary unload and `finally` cancellation unload
    while still publishing `BatchPhase.DONE`;
  - default off keeps payloads without `keep_alive` and existing explicit
    `keep_alive: 0` unload behavior unchanged.
- Settings test translation builds its temporary service through
  `buildTestTranslationSettings(snapshot)` and carries both keep-alive fields.
- Onboarding is unchanged per operator ruling: no onboarding UI, wiring, or tests were
  touched.

## Tests added/updated

- `TranslationSettingsServiceTest`: +5 tests (defaults, seconds conversion, state
  roundtrip/missing fields, invalid fallback without mutation + UI clamping, shared
  snapshot roundtrip).
- `LocalAiTranslationServiceTest`: +2 tests (payload omits keep_alive when disabled;
  top-level numeric keep_alive seconds when enabled, not under options).
- New `OllamaKeepAliveServiceTest` (6 tests) using a loopback `HttpServer`:
  off payload/no keep_alive + boundary unload; on payload keep_alive + suppressed
  unload with DONE; real unload path without injected lambda (off posts keep_alive 0,
  on posts none); policy captured once across two-row runs while settings mutate;
  cancellation/early-exit unload suppression; CPU spill-over retry carries same
  keep_alive.
- New `OllamaKeepAliveSettingsTest` (4 tests): default UI state/spinner disabled;
  check enables + apply persists; reset/toggle-off preserves minutes; pre-Apply
  snapshot captures controls and propagates into temporary test service.
- New total: 17 tests; suite now **555 tests, 6 skipped, 0 failures, 0 errors**, 74 XML
  suites, latest test timestamp `2026-12-24T11:18:29.662Z`.

## Verification

- Visible focused run: `keep_alive_target2` (settings, payload/service, loopback service,
  UI tests): all passed.
- Visible full run: `ollama_keep_alive_full2` (log copied to
  `eval/reports/ollama_keep_alive_tests_2026-12-24.log`): **BUILD SUCCESSFUL**,
  555 tests, 6 skipped, 0 failures/errors, 74 suites.
- Frozen paths check `git diff --name-only -- eval/dataset eval/steering src/generated`:
  empty.
- No live Ollama or remote GPU calls used; all behavior tested against loopback fake
  server and unit/UI seams.

## Notes / limitations

- No onboarding presentation or wiring per operator ruling; onboarding verification
  continues to use default-off temporary settings.
- Plan review minor notes addressed in implementation where relevant: explicit
  overload keeps compiled five-argument callers binary compatible; capture/apply helper
  exercised by unit test; UI tests set `installedModelsPreview = emptySet()` to avoid
  live `/api/tags`.
- Final implementation review with v4.1 flash high completed:
  `eval/reports/ollama_keep_alive_impl_review_flash_1_2026-12-24.md` returned
  **SOUND WITH MINOR NOTES** — no P0/P1 blockers. Verified all four operator
  requirements and re-derived the 74-suite / 555-test / 6-skipped / 0-failure evidence.
  Non-blocking notes recorded there: duplicated KDoc around the 5-arg compatibility
  bridge; `captureGenerationSettings()` currently test-only; object-level rather than
  XML-level legacy persistence coverage; existing spinner commitEdit pattern; onboarding
  intentionally Off per operator ruling; `HardwareReport` single-residency comment;
  toggling Off does not evict already-resident models (out of scope).
