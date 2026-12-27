# E2E Gap Closure — Phase 1: Selectable Mock / Real Ollama Backend

Status: **APPROVED by operator (2026-12-26); PHASE 1 IMPLEMENTED; PHASES 2–7 CORE IMPLEMENTED + EXPLICIT DEFERRALS; HOSTED LINUX CI GREEN ON BOTH TARGETS** — final Windows evidence green on frozen source (unit 607/83; mock 11/11 twice per target; real 4/4 per target; enhanced XML/raw-log guards clean); third independent v4.1-flash-high review **SOUND WITH MINOR NOTES** (no P0/P1/blocking P2); operator-authorized commit/push and final hosted CI run 52086196987 (commit `9e404476`) green on 2026.1 and 2026.3.2 (earlier first-green milestone run 52043787095 at `0c85b8d4`). Phase 1 report: `eval/reports/e2e_ollama_modes_implementation_2026-12-26.md`; Phase 2–7 report: `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md` with explicit deferrals/limits in §3; hosted CI report: `eval/reports/e2e_ci_validation_2026-12-27.md` (review: `e2e_ci_validation_review2_flash_2026-12-27.md`, SOUND WITH MINOR NOTES); reviews: `e2e_ollama_modes_phases2_7_implementation_review_flash_2026-12-26.md`, `..._rereview_flash_2026-12-26.md`, `..._rereview2_flash_2026-12-26.md`.
Date: 2026-12-26
Branch: `feature/e2e-ui-testing` (operator-committed and pushed for hosted CI execution; commits `f7f4d267`..`9e404476`).
Predecessor: `eval/plans/2026-12-25-e2e-ui-testing.md` (implemented, four-scenario mock suite
green on 2026.1 and 2026.3.2; implementation report and review in `eval/reports/`).

This is **Phase 1 of a multi-phase E2E gap-closure programme**. It adds an explicit opt-in
real-Ollama mode to the existing suite without duplicating scenario test bodies, while keeping
the default mock suite exactly as it is for the deterministic PR/CI gate. Mock progress simulation
and transient UI-state coverage are deferred to Phase 2 (see §9) and are not part of this plan.
Later phases are outlined at the end and are not authorized by this plan.

## 1. Objective

Add a **mode-selectable Ollama backend/profile** to the four real IDE E2E scenarios. Phase 1 also
includes one operator-authorized targeted production fix: Settings Test translation currently
omits its installed-models provider and must use the installed HF/variant reference like the
normal translation paths (see §2 and §4.3).

- **Default (`mock`)** — unchanged deterministic fast suite used locally and in CI: 5 testcases
  (4 E2E scenarios + `MockOllamaServerTest`), the existing 10 screenshots, existing strict mock
  assertions, request-record checks, and paths. No mock timing/progress behavior changes in
  Phase 1.
- **Opt-in (`real`)** — same 4 E2E scenario bodies executed against an actual local Ollama at the
  product default `http://127.0.0.1:11434`, using product semantic validators plus canonical
  expectations for the simple fixture labels (with minimal whitespace/punctuation normalization),
  and without mock request-record assertions. `MockOllamaServerTest` is excluded. This is a
  functional release-check rehearsal, not a model-quality or performance evaluation.

The mode is selected only by Gradle property:

```text
-Pe2eOllama=real    # opt-in real local Ollama
-Pe2eOllama=mock    # explicit default; also used when the property is absent
```

Invalid values must fail configuration with an actionable message. There is no auto-detection,
no fallback from real to mock, and no silent mode switching.

## 2. Current Grounding (verified 2026-12-26)

- Shared E2E tests under `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/`:
  - `PluginStartupSmokeTest` — `startupOpensFirstRunOnboardingAndSkipsCleanly()`
  - `OnboardingWizardE2ETest` — `completesFirstRunSetupAndPersistsCanonicalProjectSettings()`
  - `ToolWindowTranslateE2ETest` — `scanTranslateAndWriteTranslationsFromToolWindow()`
  - `SettingsTestTranslationAndReopenSetupE2ETest` — `settingsTestTranslationAndReopenSetupSkipFlow()`
  - `MockOllamaServerTest` — single `mockContractCoversRequestClassificationPromptExtractionTranslationsAndEndpoints()`
- Each scenario currently wraps its body in `MockOllamaServer().use { ... }` and calls
  `server.start()` directly, binding `127.0.0.1:11434` and replacing the external Ollama HTTP
  service.
- Exact mock-only assertions are embedded in scenario bodies:
  - Prerequisites status text hard-codes `Ollama 0.35.0 answering` (product renders
    `Ollama <observed version> answering`);
  - onboarding model rows `TranslateGemma 12B` / `Index-Translate 9B`, `installed` rows (real
    product can render `installed` or `installed · from Hugging Face`);
  - Verify sentence regex `Into German, answered in \d+ s: Einstellungen` and failure prefix
    `Not working yet:`;
  - tool-window `values-de/strings.xml` contains `Willkommen`, `Speichern`, `Abbrechen`,
    `Einstellungen`;
  - Settings test status `Test succeeded` and result `Einstellungen`; explicit failure text
    `Test failed:` is currently not awaited;
  - mock request checks via `server.paths()`, `server.translationRequests()`, and base texts
    (`Settings`, and `Welcome`/`Save`/`Cancel` for tool-window translation).
- Product request timeout is **45 s by default** (`TranslationSettingsService.kt:82`), copied into
  onboarding Verify (`OnboardingWizard.kt:738`), Settings Test translation snapshots, and
  tool-window translation. Test-side 5-minute waits do not extend the product request timeout; a
  cold model load can exceed 45 s and fail inside the product before the test wait expires.
- **Settings Test code gap (operator-authorized Phase 1 fix):**
  `LocalizePipeSettingsConfigurable.executeTestTranslation` resolves `installedForTest` via
  `/api/tags` only for its feasibility check, then constructs `LocalAiTranslationService` without
  `installedModelsProvider` (constructor default `InstalledModels.Unknown`). `ModelRouting.tagFor`
  therefore returns the catalog base tag (for `de`, `index-translate:9b`) instead of the installed
  HF pull (`hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M`) or tuned variant. Onboarding Verify
  and the tool window do pass installed models (tool window also resolves `/api/show` profiles);
  Settings Test is the exception. This is a product bug, not a machine/model problem: the
  HF-pulled 9B is the supported catalog install and no registry tag `index-translate:9b` exists
  (see `ModelCatalogGenerated.kt`, `ModelDownloader.kt`, `RunGate.kt`). Phase 1 fixes this
  targeted path and adds a regression test.
- Settings Test translation calls `ModelRouting.feasibility` with `installedForTest` known. Once
  both required families are installed, the product helper sets `diskProblem = null` and enforces
  RAM (~8.7 GB) only; it does **not** enforce free disk in that path. Onboarding/Models hardware
  warnings use separate `HardwareRequirements` thresholds (~14 GB RAM / ~15 GB disk). For release
  safety, real preflight adds its own explicit RAM + free-disk gate (compare measured free disk
  against `feasibility.storageGb` (~14.5 GB for Small hybrid) or use `HardwareRequirements`
  thresholds, and record which rule/threshold is applied); this is an additional preflight safety
  gate, not Settings Test behavior. Measured/required values must be recorded and fail before IDE
  launch if short.
- Starter contexts are keyed by test name + target token, not mode; mock and real runs currently
  reuse per-scenario context directories (`out/ide-tests/tests/...`). `BaseUiTest.runWithIde`
  deletes only `options/localizepipe-onboarding.xml`; app-level `options/localizepipe.xml`
  (`LocalizePipeTranslationSettings`, including `timeoutSeconds`) can persist across runs unless
  explicitly reset/isolated.
- Gradle `Test` does not print test stdout to the console by default; semantic validation/diagnostic
  output must be captured via JUnit XML `<system-out>` (already included in snapshots) or an
  explicit evidence file / real-mode stream forwarding, not assumed to appear in the Gradle log.
- Default mock harness output paths:
  - XML: `build/test-results/testUi/`, `build/test-results/testUiCurrent/`
  - HTML: `build/reports/tests/testUi/`, `build/reports/tests/testUiCurrent/`
  - Screenshots: `build/reports/ui-test-screenshots/testUi/`, `.../testUiCurrent/`
- `eval/scripts/check_ui_test_results.js` currently expects exactly 5 testcases across the 5
  named suites (4 scenarios + mock contract).
- `.github/workflows/ui-tests.yml` runs only the default mock tasks; it must remain mock-only.
- Product default Ollama base URL is `http://127.0.0.1:11434` (asserted in Settings Advanced).
- Relevant product validation helpers usable by tests on the classpath:
  - `de.aarondietz.localizepipe.onboarding.TranslationSanity.verifies(source, answer)`
  - `de.aarondietz.localizepipe.translation.TranslationOutputValidator.validate(source, answer)`
  - `de.aarondietz.localizepipe.settings.OllamaVersionRequirement.isSupported(version)`
  - installed-family resolution used by the product (`ModelRouting`, `ModelCatalogGenerated`).
- Product temperature default is `0.1f` (`TranslationSettingsService.kt`), passed through to Ollama
  options (`LocalAiTranslationService.buildOllamaOptions`), not literal 0. Operator guidance:
  simple label translations are still expected to be consistent (for example `Welcome` ->
  `Willkommen`), so real mode asserts the canonical simple-label map with minimal normalization
  instead of dropping exact output checks entirely.
- Existing uncommitted E2E work baseline (verify with `git status` at implementation start):
  modified tracked files `build.gradle.kts`, `LocalizePipeSettingsConfigurable.kt`,
  `OnboardingWizard.kt`, `LocalizePipeSwingPanel.kt`; untracked production content
  `src/main/resources/intentionDescriptions/` (including
  `OpenLocalizePipeIntentionAction/description.html`). `RoutingMode.kt` is not currently modified.
- **Authorized production scope for Phase 1:** exactly one targeted fix in
  `LocalizePipeSettingsConfigurable.kt` (Settings Test installed-model provider/profile
  resolution, plus the minimal internal testability seam only if needed) and its regression
  unit test. Capture a baseline snapshot (including existing uncommitted edits and untracked
  `intentionDescriptions`) before editing; verify the final production diff is only the intended
  Settings-Test change on top of that baseline. No other `src/main/**` edits or frozen-path
  changes are permitted.
- Planning-time read-only local prerequisite probe: Ollama client `0.40.7` is installed under
  `%LOCALAPPDATA%\Programs\Ollama` (daemon not running at probe time, port closed); local model
  manifests include `translategemma:12b` and `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M`
  (no `index-translate:9b` base tag), plus 27B/35B extras; RAM ~30.6 GB and free disk ~78.9 GB.
  Thus a valid supported machine state currently trips the Settings-Test code gap; no base-tag
  alias should be required after the fix.

## 3. Scope

### In scope

1. Mode selection + profile/backend abstraction shared by all four E2E scenarios.
2. Refactor scenario bodies to use profile-supplied lifecycle, timeouts, assertions, and
   provider-traffic checks; no duplicated scenario classes/methods.
3. Real local Ollama preflight and teardown:
   - version, model-family/installed-reference resolution (HF/alias/variant accepted), and
     hardware/disk feasibility checks;
   - bounded HTTP calls with fail-closed parsing and cleanup;
   - only test-owned model tags unloaded, never pre-existing/unrelated models;
   - real-mode product request timeout seeded (`timeoutSeconds=300`) and context isolation;
   - actionable fail-fast before launching the IDE on missing prerequisites.
4. Authorized targeted production fix for Settings Test installed-model resolution (pass resolved
   installed tags + profiles into `LocalAiTranslationService`), plus focused regression unit test.
5. Real-mode validators plus canonical simple-label assertions; mock exact assertions and request
   checks remain unchanged.
6. Gradle property wiring, mode-specific output/evidence paths, mock-contract exclusion in real
   mode, and mode-aware XML guard.
7. Automated preflight/mode-helper negative checks without requiring a real Ollama (ephemeral stub
   or pure helper tests); existing mock-contract assertions remain intact.
8. Mock regression gate, real-mode verification on this machine, evidence snapshots, and a
   Phase 1 implementation report.
9. Independent implementation review (one reviewer, existing project review protocol), including
   plan re-review after folding review 1 findings.

### Out of scope (later phases or intentional boundaries)

- Production code changes under `src/main/` **other than** the single authorized Settings-Test
  installed-model fix (+ minimal internal test seam if required); frozen evaluation/dataset/
  generated paths are untouched.
- Real mode in GitHub Actions/CI or on hosts without a configured local Ollama.
- Real Ollama pull/download/delete actions, changing installed real model tags, or automatic
  remediation of real Ollama prerequisites; tests must never invoke real `/api/pull` or
  `/api/delete`.
- **Mock progress simulation and transient UI-state coverage** (staged translation streaming,
  stateful pull progress, busy/disabled/download states) — deferred to **Phase 2** (§9), not
  authorized here. Phase 1 keeps `MockOllamaServer.kt` behavior and existing
  `MockOllamaServerTest` assertions unchanged; helper assertions for preflight/mode helpers may
  be folded into the same single existing test method without adding a testcase or changing mock
  behavior.
- Custom Ollama endpoint configuration in product or test (real mode targets the product default
  `http://127.0.0.1:11434`; if a remote host is used manually, a local tunnel to that port is the
  operator's responsibility and must obey AGENTS §3 VRAM isolation).
- Real LLM translation quality, latency, GPU/VRAM benchmarking, or steering evaluation claims.
- Request-body recording/proxying in real mode; request recording remains mock-specific.
- New E2E scenarios for failure paths, extra toolbar actions, persistence, richer fixtures, or
  CI hardening (outlined in §9, not authorized here).
- Mock contract expansion for `/api/show`, `/api/pull`, `/api/delete`, error injection, or
  concurrent server behavior (deferred to later phases; progress/pull/delete in Phase 2, error
  injection in Phase 3).

## 4. Design

### 4.1 Mode and configuration

- Add one central mode enum/parser in `src/testUiShared` (e.g. `E2eOllamaMode { MOCK, REAL }`) that
  reads the Gradle-injected system property (e.g. `localizepipe.e2e.ollama.mode`). Absence means
  `MOCK`; unknown values fail with a clear message naming valid values.
- `build.gradle.kts` reads `providers.gradleProperty("e2eOllama")`, trims/lowercases, validates
  `mock`/`real`, defaults to `mock`. The property affects only the `testUi` and `testUiCurrent`
  tasks. Unit tests and CI commands do not pass it and stay on default mock.
- For both UI tasks:
  - Default mock mode keeps **all existing output paths unchanged** and sets the mode system
    property to `mock` (no behavior change).
  - Real mode:
    - passes `localizepipe.e2e.ollama.mode=real` to the test worker;
    - excludes `de.aarondietz.localizepipe.e2e.MockOllamaServerTest` via a test filter so the
      mock server never tries to bind `11434`;
    - writes isolated outputs so mock evidence is never overwritten:
      - XML: `build/test-results/testUiRealOllama/`, `build/test-results/testUiCurrentRealOllama/`
      - HTML: `build/reports/tests/testUiRealOllama/`, `.../testUiCurrentRealOllama/`
      - Screenshots: `build/reports/ui-test-screenshots/testUiRealOllama/`, `.../testUiCurrentRealOllama/`
    - also isolates Gradle's binary results directory for these task runs so `testUi`/`testUiCurrent`
      default outputs remain untouched.
  - Keep the existing per-target Java toolchain wiring (Java 21 for `testUi`, Java 25 for
    `testUiCurrent`), source-set wiring, Starter 261/263 pins, and screenshot path handling.
- Real verification commands (visible console per AGENTS §1b):
  - `call eval\scripts\run_gradle_visible.bat <log> testUi -Pe2eOllama=real --rerun-tasks --no-configuration-cache --console=plain`
  - `call eval\scripts\run_gradle_visible.bat <log> testUiCurrent -Pe2eOllama=real --rerun-tasks --no-configuration-cache --console=plain`

### 4.2 Shared scenario layer + profiles

Introduce a small test-only abstraction, e.g.:

```text
E2eOllamaProfile : AutoCloseable
  mode
  timeouts / productTimeout
  start()
  assertPrerequisitesPage(...)
  assertModelsPage(...)
  assertOnboardingVerifyPassed(...)
  assertToolWindowTranslated(...)
  assertSettingsTestResult(...)
  assertProviderTraffic(...)
  preflightEvidence / cleanup
```

Actual method names are an implementation detail; the contract is:

- **Lifecycle:** `withOllamaProfile { profile -> ... }` starts the backend before IDE launch and
  closes it in `finally` even on failure. Scenario methods never reference `MockOllamaServer`
  directly. If real preflight fails before IDE launch, `close()` skips all cleanup/unload HTTP
  calls (see Teardown below).
- **Scenario bodies stay single-copy:** `PluginStartupSmokeTest`, `OnboardingWizardE2ETest`,
  `ToolWindowTranslateE2ETest`, and `SettingsTestTranslationAndReopenSetupE2ETest` keep their
  existing test method names and UI flow. Only lifecycle calls, the Prerequisites version
  assertion, generation timeouts, and mode-variable assertions move behind the profile.
- **Shared invariants stay unconditional in both modes:** fixture byte preservation, sentinel
  preservation, schema/scope/binding assertions, source hashes, wizard summary, rescan settling,
  toolbar visibility, dialog close behavior, logs fail-on-IDE-exception.
- **Mock profile:** wraps the existing `MockOllamaServer`, preserves every existing exact
  assertion and request-record check unchanged, and remains the exact 5-testcase suite including
  `MockOllamaServerTest`. `MockOllamaServer.kt` behavior (including immediate responses and
  static tags) is unchanged in Phase 1. `MockOllamaServerTest` may gain folded helper assertions
  (see §4.6) inside the same single test method; no additional test class/testcase is added.
  `MockOllamaServer` remains fail-fast if `127.0.0.1:11434` is occupied.
- **Real profile:**
  - Target: `http://127.0.0.1:11434` only.
  - **Context/config isolation:** real-mode Starter test/context names include a mode token (for
    example `RealOllama`) so real `out/ide-tests` contexts/logs never overwrite mock contexts;
    mock keeps existing context names and output paths. Before every run in **both** modes,
    explicitly delete/reset per-run plugin config files: `options/localizepipe-onboarding.xml`
    (existing) and `options/localizepipe.xml` (app-level `LocalizePipeTranslationSettings`, which
    can otherwise carry timeout/routing/settings across runs). Real mode then seeds
    `options/localizepipe.xml` with `timeoutSeconds=300` before launch and resets/deletes it in
    teardown; mock mode leaves it absent so product defaults (45 s) apply. Never assume an old
    settings file can be reused across modes.
  - **Preflight before any IDE launch (bounded, fail-closed):**
    - Use one test-side HTTP helper with explicit bounded timeouts (connect timeout 5 s, request
      read timeout 10 s; overall preflight deadline 30 s), not unbounded calls.
    - Test-side preflight/helper code shared in `testUiShared` must use public product APIs
      visible from that source set (`ModelRouting`, `InstalledModels`, `OllamaModelProfile.from`,
      `ModelCatalogGenerated`, `TranslateGemmaSizingGuide`, `HardwareRequirements`, etc.) or
      explicitly configure Kotlin friend-path access; do not assume internal helpers
      (`OllamaModelAvailabilityChecker`, `SystemHardwareProbe`, etc.) are accessible from
      `testUiShared`.
    - Treat any non-2xx status or malformed JSON for `/api/version`, `/api/tags`, or `/api/ps` as
      a preflight failure; include HTTP status and raw response body in the error. A missing or
      non-array `models` field in `/api/tags` or `/api/ps` is malformed and fails closed. A failed
      or malformed `/api/ps` must never be treated as an empty loaded-model list. The same
      fail-closed rule applies to the post-run cleanup `/api/ps` query.
    - 1. `GET /api/version`: require a non-empty valid version accepted by
         `OllamaVersionRequirement.isSupported`; otherwise fail with observed version and minimum
         `0.35.0`. Record the trimmed raw JSON version matching the product's trimmed daemon
         version behavior; the Prerequisites page validates against this same literal value.
    - 2. `GET /api/tags`: resolve installed families using product family matching (`ModelRouting`
      / `ModelCatalogGenerated`), accepting any installed reference for the family (base tag,
      aliases, `-opt`, HF pull, copies). Resolution must follow product tuned-first order via
      `InstalledModels.resolveReference` / `ModelRouting.effectiveModel` / `tagFor` (profile-tuned
      candidate first, then exact, aliases, `-opt`, HF pulls, copies) — do not implement a
      base-tag-first preference. Query `/api/show` and construct `InstalledModels.Known(names,
      profiles)` via public product APIs to mirror profile-aware preference; verify the concrete
      resolved Settings-Test call tag (for `de` -> best family `index-translate-9b`) is non-null
      and actually present in the installed set (`installed == true`). Require both required
      Small-hybrid families installed: `translategemma-12b` and `index-translate-9b`. Do not
      require the base catalog tag `index-translate:9b`; if a family has no usable installed
      reference, fail preflight and stop; do not auto-pull.
    - 3. `GET /api/ps`: require an empty loaded-model list before the run; if non-empty, fail with
      the loaded model names and instruction to unload them. Skip cleanup entirely on failure so
      pre-existing/unrelated models are never unloaded.
    - 4. Hardware/disk feasibility: measure actual system RAM and free storage using product
      probes (`TranslateGemmaSizingGuide.detect*` / public hardware helpers), then apply both
      required gates: RAM per `ModelRouting.feasibility` (~8.7 GB for Small hybrid; if using
      `HardwareRequirements`, use its ~14 GB RAM / ~15 GB disk tier and state the choice) and free
      disk separately against `feasibility.storageGb` (~14.5 GB) or `HardwareRequirements`
      (~15 GB), because `ModelRouting.feasibility` ignores disk when required families are
      installed. **Null/unreadable RAM or free-disk measurements fail closed** with an actionable
      message and recorded unknown/required values; do not use `HardwareRequirements.evaluate`
      null-as-Met advisory behavior for preflight. This is an explicit preflight safety gate, not
      an assertion that Settings Test enforces disk. Fail before IDE launch with measured and
      required values and record the exact rule/threshold applied.
    - 5. Record preflight facts: version, installed tags, family matches/variants, resolved
      Settings Test reference (e.g. HF pull), `/api/ps` (empty), measured/required RAM and disk,
      seeded `timeoutSeconds=300` and current `retryCount` (default 1).
  - **Teardown in `finally` (never unload unrelated models):**
    - If preflight failed before IDE launch, set `preflightPassed=false` and skip all unload /
      cleanup HTTP calls.
    - If preflight passed, track only test-owned model tags: include every installed reference
      whose `ModelRouting` family match is one of the required Small-hybrid families
      (`translategemma-12b`, `index-translate-9b`), including base tags, `-opt` variants, aliases,
      and `hf.co/...` pull spellings; resolve `/api/show` profiles where available to mirror product
      preference, and include the concrete resolved Settings-Test reference. Record the concrete
      tag set so a product-used variant is not misclassified as unexpected. Never unload tags
      outside this tracked test-owned set.
    - Unload only currently loaded test-owned tags using the native Ollama unload request
      `POST /api/generate` with body `{"model":"<tag>","keep_alive":0}` (matching
      `OllamaModelAvailabilityChecker.unload`), with bounded request timeout (e.g. 10 s) and an
      overall cleanup deadline (e.g. 60 s) using bounded polling — no unbounded loops.
    - If unexpected model tags appear in `/api/ps` at teardown, do not unload them; record and
      fail/report with their names (if the test already failed, attach the cleanup finding as a
      suppressed exception preserving the original failure). If test-owned tags remain after
      the cleanup deadline, fail/report with names and raw `/api/ps` response. Any cleanup
      `/api/ps` non-2xx or malformed/missing/non-array `models` response fails cleanup (never
      treated as empty).
    - Record post-run `/api/ps` and cleanup result; never pull/delete models or modify Ollama
      configuration. A cleanup failure must fail a passing test.
  - **Timeouts and effective product timeout:** mock waits unchanged. Real-mode test waits alone
    are insufficient because the product has its own 45 s request timeout:
    - real mode seeds `options/localizepipe.xml` (`timeoutSeconds=300`, verified present before
      launch; record effective seeded timeout and default `retryCount=1`);
    - real profile generation waits for single-row checkpoints (Verify, Settings Test) are
      derived to exceed product timeout × (retryCount + 1) plus grace (e.g. 300 s × 2 + 30 s =
      630 s with default retry count), while polling also fails fast on explicit product failure
      statuses so failure returns as soon as the product reports it; values are profile
      constants/derived settings, not duplicated literals and not `sleep`;
    - the 630 s single-row formula is **not** a guarantee for the four-row tool-window scenario:
      product translation continues to remaining rows after a timeout unless the error aborts
      remaining rows (e.g. missing-model pull message), and GPU→CPU fallback can add another
      provider attempt. Real tool-window polling must fail immediately when visible `Errors` /
      row `Error` state/messages appear (still collecting row message + IDE/plugin log tail), and
      its overall deadline must account for rows × retry/fallback attempts or rely on that
      fail-fast error state; do not treat 630 s as a full tool-window bound;
    - Gate 3 records the effective seeded product timeout/retry and verifies it was applied (for
      example via the seeded XML/config check and Settings UI value where observable); if the
      product still times out at 45 s, stop with a prerequisite/setup failure rather than
      silently waiting.
  - **Provider traffic and evidence route:** real mode does not assert mock request
    paths/payloads. It records preflight/cleanup facts and emits `[e2e-real-ollama]` lines
    containing raw and normalized answers, validator results, statuses, model tags, and effective
    timeout/retry. Because Gradle `Test` does not print stdout to the console by default, those
    lines are captured in retained JUnit XML `<system-out>` (and/or an explicit evidence file);
    optionally enable stream forwarding for real tasks only for console readability. Gate 3/
    report must inspect the actual chosen evidence route, not assume console output. Mock mode
    keeps all existing request-record assertions.

### 4.3 Authorized targeted production fix — Settings Test installed-model resolution

- **Bug:** `LocalizePipeSettingsConfigurable.executeTestTranslation` uses `installedForTest` only
  for `ModelRouting.feasibility`, then constructs `LocalAiTranslationService` without
  `installedModelsProvider`. It therefore defaults to `InstalledModels.Unknown`, and `tagFor`
  falls back to the catalog base tag (`index-translate:9b` for `de`) rather than the installed
  Hugging Face pull or tuned variant. This is a supported-install failure, not a machine fault.
- **Required production change (only approved production edit):** resolve installed models once
  in `executeTestTranslation` using `/api/tags` and (matching the tool-window controller's
  profile-aware path) `/api/show` profiles via product helpers:
  `InstalledModels.Known(names, profiles)` when tags are readable, else `InstalledModels.Unknown`
  as today. Use that same `installedForTest` for the feasibility check and pass
  `installedModelsProvider = { installedForTest }` into `LocalAiTranslationService`. Do not
  change model routing, feasibility, prompt, or UI behavior beyond using the resolved installed
  set consistently. A minimal internal build/test seam may be added only if required for the
  regression test; no other `src/main/**` edits.
- **Regression unit test:** add a focused settings unit test (under
  `src/test/kotlin/de/aarondietz/localizepipe/settings/`, or an existing settings test class)
  that is independent of host hardware capacity. The ephemeral HTTP stub (never port `11434`)
  must serve `/api/tags`, `/api/show` POSTs, prompt-bearing `/api/generate`, and unload
  `/api/generate` (`keep_alive: 0`). Inject/stub feasibility inputs (or exercise resolution and
  provider wiring separately from the live RAM/disk gate through a minimal seam) so the test
  does not depend on host RAM/free disk. The minimal test seam may make
  `executeTestTranslation`/result internal or extract an internal resolution/service helper; it
  must exist on both baseline and fixed code so the failure proof is a runtime assertion rather
  than a compile error. Cover:
  1. **HF-only/no base tag:** installed tags contain only `translategemma:12b` and
     `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M` (no `index-translate:9b`). Stub `/api/show`
     unconditionally; assert the prompt-bearing `/api/generate` request model equals the installed
     HF reference, `Test succeeded` with valid output, and the post-row unload request targets
     the same installed reference.
  2. **Profile-aware tuned preference:** with base plus a tuned/variant candidate installed and
     `/api/show` marking the tuned profile, assert the prompt-bearing request uses the tuned
     reference (matching tool-window/product tuned-first resolution). This is unconditional
     because the fix fetches profiles.
  3. **Unreachable `/api/tags`:** assert resolution remains `InstalledModels.Unknown` and the
     pre-existing base-tag fallback / feasibility behavior is unchanged, with no `/api/show`
     lookup performed. State this is intentional existing behavior, distinct from the reachable
     HF-only case.
  4. **Red/green proof:** after implementation, prove the regression red by temporarily reverting
     only the provider wiring while keeping the seam; show the test fails with the base catalog
     tag instead of the installed HF reference, then restore and show green. Record this evidence.
  Record the new unit test count (previous baseline: 603 tests / 82 suites; new tests add to it).
- **Real-mode consequence:** with this fix, a valid machine with only the HF-pulled 9B model (and
  `translategemma:12b`) must pass Settings Test without an `index-translate:9b` alias; preflight
  no longer requires the base catalog tag.

### 4.4 Real-mode assertions (canonical simple labels + semantic invariants)

All shared state assertions remain. Real mode keeps canonical expectations for the simple
fixture labels, normalizing only non-semantic presentation: trim outer whitespace, normalize line
endings, collapse internal whitespace runs including line breaks to one space for comparison,
strip matching surrounding straight or typographic quotes, and strip one optional trailing `.` or
`!` (for comparison only; raw output is always logged). Case and spelling are not discarded; no
fuzzy synonym matching. Multiline answers are compared after whitespace collapsing, and raw
multiline output is preserved in diagnostics.

Canonical expected map (derived from the mock fixture and product labels):

| Source | Expected canonical translation |
| --- | --- |
| `Settings` | `Einstellungen` |
| `Welcome` | `Willkommen` |
| `Save` | `Speichern` |
| `Cancel` | `Abbrechen` |

- **Prerequisites page:** mock keeps exact `Ollama 0.35.0 answering`. Real profile asserts
  the literal/escaped string `Ollama <observed version> answering` using the trimmed version
  obtained and validated from preflight `/api/version` (matching product `daemonVersion` + probe
  rendering); do not treat the version as a regex and do not hard-code `0.35.0`. Record observed
  version.
- **Onboarding models page:** assert the two required families using product display names
  (`TranslateGemma 12B`, `Index-Translate 9B`; family IDs `translategemma-12b`,
  `index-translate-9b`). Real profile accepts either installed state rendered by
  `SettingsModelsPanel`: `installed` or `installed · from Hugging Face` (not a global `installed`
  count); mock keeps exact expectations. Do not require exact model tag spellings: HF pull
  spellings, aliases, and `-opt` variants are accepted; after the §4.3 fix Settings Test resolves
  the installed reference through the same rule instead of requiring a base tag.
- **Onboarding Verify page:** wait for either the success sentence template
  `Into German, answered in <n> s: <answer>` or an explicit failure sentence
  `Not working yet: <message>`; fail immediately with raw message on failure. On success extract
  `<answer>`, require `TranslationSanity.verifies("Settings", answer)` and
  `TranslationOutputValidator.validate("Settings", answer).isValid`, and assert normalized
  `<answer>` equals `Einstellungen`. Elapsed seconds need not be 0.
- **Tool-window translation:** wait until `values-de/strings.xml` parses as valid XML and contains
  entries for the four missing keys; for each source/translation pair require
  `TranslationSanity.verifies` and `TranslationOutputValidator.validate`, and assert the
  normalized value matches the canonical map above for `welcome_message` (`Welcome` ->
  `Willkommen`), `action_save` (`Save` -> `Speichern`), `action_cancel` (`Cancel` ->
  `Abbrechen`), and `dialog_title` (`Settings` -> `Einstellungen`). Preserve exact sentinel
  `Lokalisierung`, source bytes, post-rescan settled state, schema, and source hashes. Poll also
  for visible `Errors` / row `Error` state/messages while waiting and fail immediately when they
  appear (or if keys never appear), including row error/message and relevant IDE/plugin log tail
  rather than waiting out a long timeout. Note: 630 s is the single-row timeout formula; four-row
  tool-window behavior continues after row timeout and GPU fallback adds an attempt, so this
  fail-fast error polling is required.
- **Settings Test translation:** after the §4.3 production fix, Settings Test must resolve and
  call the installed HF/variant reference for `index-translate-9b` (e.g. HF pull on this machine)
  instead of falling back to base `index-translate:9b`. Wait for success (`Test succeeded` plus
  `LocalizePipe.Settings.TestResult` passing sanity/validator and normalized result equal to
  `Einstellungen`) or any non-running, non-success state; enumerate and fail immediately on
  `Test failed:...`, `"<mode> cannot run here: ..."`, `"Test completed, but no translation text
  was returned."`, or any other error/status text, with raw status/result output. Do not wait only
  for success.
- **Failure diagnostics:** on any canonical mismatch, validator failure, or product failure
  status, include raw answer/status sentence, normalized answer, source text, and validator
  errors in the assertion/log output so a real release-check failure is actionable; do not
  silently accept synonyms or looser matches. Include row errors and relevant plugin/IDE log tail
  for tool-window failures.
- **Mock-only assertions:** exact mocked responses, exact `Ollama 0.35.0 answering`, elapsed
  `0 s` format, exact installed row text, `/api/version`, `/api/tags`, `/api/generate` paths and
  recorded `baseText` checks live only in the mock profile.

### 4.5 XML guard

- Update `eval/scripts/check_ui_test_results.js` to accept an explicit mode, defaulting to
  `mock` so existing CI invocation is unchanged:
  - `--mode mock` (default): exactly 5 testcases — 4 scenarios + `MockOllamaServerTest`.
  - `--mode real`: exactly 4 testcases — the 4 scenarios; presence of `MockOllamaServerTest` or
    missing scenario must fail; skipped/failed/errored/duplicates/unexpected cases still fail.
- Update validation transcript with positive real/mock fixtures and negative cases (invalid mode,
  mock run with missing mock contract, real run with unexpected mock contract, injected failure).

### 4.6 Preflight/unit coverage (no real Ollama needed)

- Add test-side helper functions for preflight parsing/validation (version requirement, tags
  family/HF/variant resolution including resolved Settings-Test reference, `/api/ps` emptiness,
  hardware/disk feasibility, bounded HTTP errors, raw diagnostics) parameterized by endpoint so
  they can run against a closed port and a tiny ephemeral HTTP stub in tests (never port `11434`).
- Cover: unreachable endpoint, non-2xx status, malformed JSON, missing/non-array `models`
  fields, malformed/failed `/api/ps` fails closed (never treated as empty), unsupported version,
  missing required family, HF-only/variant-only installed family resolving successfully with no
  base tag, tuned-first profile resolution, null/unreadable hardware measurements fail closed,
  hardware/disk short, non-empty `/api/ps`, valid response, cleanup ownership filtering
  (preflight failure skips unload; test-owned variant/HF set excludes unrelated tags; unexpected
  tags are not unloaded; cleanup `/api/ps` malformed fails). Invalid `Pe2eOllama` is Gradle
  configuration behavior verified at Gate 1; mode-parser helper tests separately reject an
  invalid mode string.
- Production regression coverage: the Settings unit test in §4.3 must prove the actual request
  uses the HF/variant reference when the base tag is absent; keep it in the normal JUnit suite
  and report the new total.
- Fold helper assertions into the existing single `MockOllamaServerTest` test method so mock mode
  remains exactly 5 testcases and no extra test class is added to `src/testUiShared`. Existing
  mock-contract assertions stay unchanged; `MockOllamaServer.kt` behavior is unchanged in Phase 1.
- Verify no test in mock mode contacts the real Ollama: `MockOllamaServer` fail-fast bind remains,
  and mock mode never calls real preflight/cleanup. Helper tests use ephemeral/closed loopback
  endpoints only.

## 5. Planned File Changes

Expected implementation footprint (build/test/docs + one authorized production fix):

- `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/`:
  - add mode/profile/preflight files (e.g. `E2eOllamaMode.kt`, `E2eOllamaProfile.kt`,
    `RealOllamaProfile.kt`, `RealOllamaPreflight.kt`, bounded HTTP/cleanup helpers);
  - refactor `PluginStartupSmokeTest.kt`, `OnboardingWizardE2ETest.kt`,
    `ToolWindowTranslateE2ETest.kt`, `SettingsTestTranslationAndReopenSetupE2ETest.kt` to use the
    shared profile (no new duplicate scenarios); Prerequisites version assertion moves behind the
    profile seam;
  - update `BaseUiTest.kt`: per-run delete/reset of `options/localizepipe.xml` (and existing
    onboarding XML), real-mode Starter context/test-name mode token, real-mode seeded
    `timeoutSeconds=300` config/reset, mode-aware helper hooks (no production behavior changes);
  - extend `MockOllamaServerTest.kt` only with helper assertions folded into its existing single
    `@Test` method (default 5 testcases); existing mock-contract assertions stay unchanged;
  - do not add progress simulation/transient-state assertions or modify `MockOllamaServer.kt`
    behavior in Phase 1.
- **Authorized production change (only `src/main/**` edit):**
  - `src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`:
    implement §4.3 Settings Test installed-model resolution/provider fix (+ minimal internal
    testability seam only if required).
- **New unit test (ordinary `src/test`):** focused Settings Test model-resolution regression test
  under `src/test/kotlin/de/aarondietz/localizepipe/settings/` (or existing settings test class)
  using an ephemeral HTTP stub and HF-only installed set; report updated test/suite counts.
- `build.gradle.kts`: `-Pe2eOllama` parsing/validation (fail at configuration for invalid values),
  system property, mock-contract exclusion in real mode, mode-specific
  output/screenshot/binary-result paths; optionally real-only stdout forwarding for evidence
  visibility. No production dependency changes.
- `eval/scripts/check_ui_test_results.js`: mode-aware expected manifest (default mock unchanged).
- New implementation report + evidence under `eval/reports/` (see §7).
- No changes intended to any other `src/main/**` file, `.github/workflows/ui-tests.yml` behavior,
  `eval/dataset/**`, `eval/steering/**`, `src/generated/**`, or the packaged plugin contents except
  the resulting plugin archive containing the authorized fix. Baseline check must include existing
  tracked modifications and untracked production content
  (`src/main/resources/intentionDescriptions/`); record `git status`/diff at implementation start
  and verify only the authorized Settings-Test delta is added on top of baseline.

## 6. Verification Gates

### Gate 0 — Plan review / approval

- Plan review 1 (v4.1 Flash-high, read-only) verdict **REVISE**;
  `eval/reports/e2e_ollama_modes_plan_review_flash_2026-12-26.md`. Its P0/P1/P2 findings were
  folded.
- Plan review 2 (v4.1 Flash-high, read-only) verdict **SOUND WITH MINOR NOTES**;
  `eval/reports/e2e_ollama_modes_plan_review_flash_2_2026-12-26.md`. Its P2 clarifications were
  folded.
- Operator then authorized adding the targeted production fix for the Settings Test
  installed-model code gap discovered during prerequisite checks. Plan review 3 (v4.1
  Flash-high, read-only) verdict **SOUND WITH MINOR NOTES**;
  `eval/reports/e2e_ollama_modes_plan_review_flash_3_2026-12-26.md`. Its P2 clarifications
  (tuned-first preflight resolution, hardware-independent explicit regression seam/stub,
  unconditional profile-preference case, Unknown fallback clarification, null hardware
  fail-closed, public-API visibility from `testUiShared`) are folded into this revision. No further
  plan review is required unless the operator requests one.
- Operator approval of the plan and of the real-run prerequisites on this machine.

⏸️ **Pause:** do not start implementation until operator approval is given.

### Gate 1 — Implementation build + static checks

- Compile both UI test targets via default mock tasks:
  `testUi` (2026.1, Java 21) and `testUiCurrent` (2026.3.2, Java 25). No compile errors.
- Verify invalid mode fails promptly at Gradle configuration:
  `-Pe2eOllama=bogus` exits non-zero before IDE launch with a clear message; mode-parser helper
  rejects an invalid string.
- Verify default mock mode paths/system property/expected 5 testcases remain unchanged.
- Verify preflight/helper negative checks pass: unreachable, non-2xx, malformed JSON, malformed
  `/api/ps` fail-closed, unsupported version, missing required family, HF-only/variant-only
  installed family resolving successfully without base tag, hardware/disk short, non-empty
  `/api/ps`, cleanup ownership filtering, bounded HTTP timeout/error reporting.
- Verify context/config reset logic and real timeout-seed helper static behavior (file location,
  XML component/`timeoutSeconds=300`, cleanup/reset, real Starter mode token); no real Ollama
  contacted in mock mode.
- Verify Phase 1 leaves `MockOllamaServer.kt` behavior and existing mock-contract assertions
  unchanged; helper assertions are folded into the same single testcase (5 total).
- Verify the §4.3 hardware-independent regression test passes with the fix (HF-only, tuned-first
  profile case, unload tag) and prove red by temporarily reverting only provider wiring (seam
  present on both sides) to show it requests base `index-translate:9b`; verify unreachable
  `/api/tags` remains `Unknown` with existing fallback and no `/api/show` call.
- Verify production delta is exactly the authorized Settings-Test change plus its regression test:
  baseline snapshot (tracked modifications + untracked `intentionDescriptions`) is preserved and
  no other `src/main/**` files changed; frozen paths clean (`RoutingMode.kt` unchanged).

### Gate 2 — Mock regression (default gate)

- Full unit suite green: previous baseline 603 tests / 82 suites, 0 failures / 0 errors / 6
  skipped; the new §4.3 regression test adds to the count. Record actual total/suite count and
  require 0 failures/errors, unchanged skipped count.
- Two consecutive full mock runs per target using visible-console launcher and `--rerun-tasks`:
  - `testUi` (2026.1): 5 testcases, 0 failed/errors/skipped, 10 screenshots, zero IDE
    `SEVERE`/`ERROR` log entries, zero `[e2e]` activation failures.
  - `testUiCurrent` (2026.3.2): same expectations.
- Verify each mock run starts from clean per-run plugin config (`options/localizepipe.xml` absent/
  reset, default product timeout remains 45 s) and does not see real-mode context/config state.
- `node eval/scripts/check_ui_test_results.js build/test-results/testUi` and `.../testUiCurrent`
  (default mock mode) pass; screenshots compare to expected baseline; no mock assertions weakened.
- Mock runs must stop/avoid real Ollama or fail clearly if port `11434` is occupied.

### Gate 3 — Real-mode verification on this machine

Prerequisites (manual, explicit):
- Local Ollama listening at `http://127.0.0.1:11434`, version >= `0.35.0`.
- Required Small-hybrid families installed (`translategemma-12b`, `index-translate-9b`), accepting
  base, `-opt`, alias, or Hugging Face pull references. No exact base tag `index-translate:9b` is
  required after the §4.3 fix; the installed reference resolving through the fixed Settings Test
  path (for `de`, e.g. HF pull on this machine) is recorded. If a required family has no usable
  installed reference, stop with actionable prerequisite failure; do not auto-pull.
- `/api/ps` empty before run; no concurrent benchmark/evaluation; hardware feasibility measured
  using product probes and the explicit preflight gates (RAM per `ModelRouting.feasibility`
  ~8.7 GB for Settings path; explicit free-disk gate against `feasibility.storageGb` ~14.5 GB or
  `HardwareRequirements` ~14 GB RAM / ~15 GB disk — record chosen rule and measured/required
  values); visible console execution per AGENTS §1/§1b/§3. Local planning-time probe had Ollama
  0.40.7, `translategemma:12b` + HF 9B, 30.6 GB RAM, 78.9 GB free disk; daemon must be started
  for Gate 3.
- If actual version/models/hardware cannot satisfy prerequisites, stop with a recorded
  prerequisite failure; do not pull/download/delete models automatically or fabricate evidence.

Run:
- Full real `testUi` and `testUiCurrent` runs with
  `-Pe2eOllama=real --rerun-tasks --no-configuration-cache --console=plain` (visible console).
- Real-mode Starter context includes mode token; seeded `options/localizepipe.xml` contains
  `timeoutSeconds=300` before launch; effective product timeout/retry recorded (verify seeded
  config/effective value and reset after run) — 5-minute test waits alone are not accepted.
- Each run must produce 4 testcases, 0 failed/errors/skipped, 10 screenshots, and pass
  `node eval/scripts/check_ui_test_results.js build/test-results/<task>RealOllama --mode real`.
- Verify screenshots are cropped/real-UI clean; logs have zero IDE `SEVERE`/`ERROR` and zero
  `[e2e]` activation failures; retained JUnit XML `<system-out>` or explicit evidence file
  (chosen route stated in report, not assumed console output) records actual translation strings,
  canonical-map comparison, validator results, raw status diagnostics, and Prerequisites
  observed version for all checkpoints (Prerequisites, onboarding Verify, tool-window file,
  Settings test).
- Verify Prerequisites page matched `Ollama <preflight observed version> answering`, not
  hard-coded `0.35.0`.
- Verify canonical simple-label expectations pass for `Settings` -> `Einstellungen`,
  `Welcome` -> `Willkommen`, `Save` -> `Speichern`, `Cancel` -> `Abbrechen` in their applicable
  checkpoints; if the local model returns a valid but different synonym/format, stop and record
  the mismatch for operator decision rather than weakening the assertion silently.
- Verify real preflight facts recorded: version, installed tags/family resolution, resolved
  Settings-Test reference (e.g. HF pull), `/api/ps` before, measured/required RAM+disk, seeded
  timeout/retry; post-run `/api/ps` recorded. Verify Settings Test succeeds on the installed
  HF/variant reference without any base-tag alias; if it still calls base `index-translate:9b`,
  stop and report the regression test/fix failure.
- Verify cleanup safety: only test-owned tags were unloaded; no pre-existing/unrelated models
  were touched; post-run `/api/ps` empty; any unexpected model names reported without unloading
  them; cleanup failure/timeout/malformed post-run `/api/ps` fails a passing test or attaches
  suppressed failure.
- Verify raw IDE/plugin logs and XML/system-out are snapshotted per run **before** starting the
  next run; mock outputs untouched (`build/test-results/testUi*` default paths still contain Gate
  2 evidence; real outputs exist only under `*RealOllama`; real `out/ide-tests` contexts/logs are
  mode-token separated from mock).

### Gate 4 — Evidence, report, review

- Snapshot runs under `eval/reports/e2e_artifacts_2026-12-26/` with clear mode/target/run names;
  keep mock and real evidence separate and never merge their testcase counts into one claim.
- Write `eval/reports/e2e_ollama_modes_implementation_2026-12-26.md` with:
  - mode design/commands;
  - before/after testcase counts (mock 5 / real 4);
  - effective product timeout/retry seed verification and derived real-wait values;
  - per-run commands, timestamps, durations, XML/guard results, screenshot/log/OCR checks;
  - evidence route used for diagnostics (`system-out` / explicit file);
  - production fix summary + regression test evidence (red/green, HF-only, tuned-first profile,
    unload tag, hardware-independent stub), with production delta isolated from baseline;
  - real preflight facts + actual model tags/version + resolved Settings-Test reference + hardware
    feasibility measured/required values + chosen threshold rule + `/api/ps` before/after +
    cleanup ownership/result;
  - actual translation outputs/validation results and Prerequisites observed-version
    assertion for real runs;
  - confirmation that only the authorized Settings-Test production fix + regression test was
    added; baseline tracked/untracked production edits preserved; frozen paths clean;
  - explicit limitations: real mode is local functional smoke, no CI real mode, no request
    recording, no model-quality claims.
- Update XML guard validation transcript for mode-aware positive/negative fixtures.
- Independent implementation review (existing reviewer protocol, one at a time); fold notes or
  record deferrals. Await operator commit instruction.

⏸️ **Pause:** real run is operator-visible and requires the local Ollama/GPU host to be idle and
clean; confirm readiness before Gate 3, and pause before any commit/push.

## 7. Evidence and Reporting Layout

- New report: `eval/reports/e2e_ollama_modes_implementation_2026-12-26.md`
- New evidence root: `eval/reports/e2e_artifacts_2026-12-26/`
  - `mock_261_run1`, `mock_261_run2`, `mock_263_run1`, `mock_263_run2`
  - `real_261_run1`, `real_263_run1`
  - each includes XML (including `<system-out>` diagnostics), screenshots, Gradle log, IDE log
    audit, and real metadata/output capture as applicable;
  - raw IDE/plugin logs are copied into each snapshot immediately after its run and before
    starting the next run (avoid Starter context reuse overwriting run 1);
  - real snapshots include preflight facts (version/tags/family matches/resolved Settings-Test
    reference, RAM/disk measured/required, `/api/ps` before), seeded `options/localizepipe.xml` /
    effective timeout+retry proof, actual outputs/canonical/validator diagnostics, Settings-Test
    resolution evidence, and post-run cleanup ownership/result + `/api/ps`;
  - real `out/ide-tests` context/log paths use the real mode token and remain distinct from mock
    contexts; if an explicit evidence file is used, copy it into the snapshot too.
- Guard validation: `eval/reports/e2e_xml_guard_validation.txt` updated with both modes.
- Cross-reference from prior report `eval/reports/e2e_ui_testing_implementation_2026-12-25.md`
  without altering its historical evidence.

## 8. Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Real model wording differs slightly (`Willkommen!`, extra quotes) | Real profile requires canonical simple-label map after whitespace/multiline/typographic-quote/punctuation normalization plus validators; mismatches fail with raw output for inspection rather than being silently relaxed. |
| Real model cold load exceeds product 45 s timeout; test waits timeout first | Real mode seeds app-level `options/localizepipe.xml` `timeoutSeconds=300` verified before launch and resets it after; single-row waits derive from timeout × (retryCount+1) + grace (630 s default) and fail fast on explicit product failure; tool-window polling fails immediately on visible `Errors`/row `Error` and uses row/fallback-aware bound, not 630 s as a four-row guarantee; Gate 3 records effective timeout and stops if seeding is ignored. |
| Real test leaves model loaded or cleanup touches unrelated/preexisting model | Preflight failure skips cleanup; only test-owned tracked tags are unloaded via exact `{"model":tag,"keep_alive":0}` request with bounded timeout/deadline; unexpected models are never unloaded and fail/report; post-run `/api/ps` recorded; no auto-pull/delete. |
| Settings Test falls back to catalog base tag instead of installed HF/variant model | Phase 1 §4.3 fix resolves `/api/tags` + `/api/show` profiles once and passes `installedModelsProvider = { installedForTest }` into `LocalAiTranslationService`; regression unit test asserts request uses HF reference when base absent; real preflight records resolved reference and Settings Test must succeed without base alias. |
| Host hardware/disk low | Preflight requires RAM per `ModelRouting.feasibility` (~8.7 GB for Settings path) and explicit free-disk gate against `feasibility.storageGb` (~14.5 GB) or `HardwareRequirements` (~14 GB RAM / ~15 GB disk), recorded with chosen rule; built-in explicit safety gate (not Settings Test behavior); if short, stop with actionable prerequisite failure; no auto-pulls. |
| Accidentally mixing mock and real or clobbering evidence | Explicit property only, no fallback; real excludes mock contract; real Starter context mode token; per-run reset/delete `options/localizepipe.xml`; separate XML/HTML/screenshot/binary outputs; mode-aware guard; raw logs snapshotted per run before next; evidence never merged. |
| Mock run collides with local Ollama port or real run hits mock/stale process | Mock fail-fast bind; real preflight verifies actual server version/tags/`/api/ps`; run modes sequentially and never in parallel; mock still requires port 11434 free. |
| Model tag variants (`-opt`/HF spellings) break exact row expectations | Real profile resolves families with product matchers and accepts `installed` / `installed · from Hugging Face` per family; exact base label only in mock; fixed Settings Test resolves installed HF/variant reference; regression test guards. |
| Prerequisites version mismatch on real Ollama | Profile seam: mock asserts exact `Ollama 0.35.0 answering`; real asserts `Ollama <preflight observed version> answering` from `/api/version`; observed version recorded. |
| Malformed/failing `/api/ps` or unbounded HTTP polling hides risk/hangs | Preflight HTTP calls have connect/request timeouts and overall deadline; non-2xx/malformed responses fail closed (never treat malformed `/api/ps` as empty); bounded cleanup polling and exact error reporting. |
| Real-mode diagnostics not visible in Gradle console | Retain JUnit XML `<system-out>` and/or explicit evidence file, with optional real-only stream forwarding; report states actual capture route and checks it. |
| Test code duplicates scenarios and drifts | Shared scenario bodies call profile seams; only profile classes contain differing lifecycle/assertions/timeouts. |
| Gradle/configuration-cache property changes alter default outputs | Default paths/context names unchanged when property absent/mock; validate default and real runs; real invocations use `--no-configuration-cache --rerun-tasks`. |
| Production/frozen scope creep | Only authorized `LocalizePipeSettingsConfigurable.kt` Settings-Test fix (+ minimal seam) and its regression test; no other `src/main/**` or frozen dirs; baseline snapshot includes tracked modifications + untracked `intentionDescriptions`; verify final delta is exactly the authorized change. |
| Real run adverse to shared GPU host | Operator confirms idle host and `/api/ps` empty; obey AGENTS §3 one-model-in-VRAM rule; local endpoint only; tests never call real pull/delete. |

## 9. Later Phases of the E2E Gap-Closure Programme (Operator-authorized 2026-12-26)

Outlined for context after the gaps review. Operator instruction on 2026-12-26 directed that Phases
2–7 be implemented in full, not stopping at Phase 1; each phase is tracked below and verified in
the Phase 2–7 implementation report with the daily hourly stall-nudge active.

### Phase 2 — Mock progress simulation and transient UI states

- Add small deterministic delays and progress frames to `MockOllamaServer` (~1.5 s staged
  `/api/generate` NDJSON streaming per translation; ~2.5 s `/api/pull` progress frames with
  `status`/`completed`/`total`; stateful `/api/tags`/`/api/delete`; configurable durations with
  near-zero delay for contract tests).
- Onboarding mock configured with one required model missing to exercise Download progress and
  completion; assert transient UI states for onboarding Verify running/disabled, tool-window
  translating/progress/Cancel/disabled actions, Settings Test busy/disabled, and model download
  progress. Keep canonical final outputs and 10 baseline screenshots; mock-only transient
  assertions; no real `/api/pull` or `/api/delete`.
- Once delayed NDJSON exists, evaluate adding an assertion for the model-plan tree during
  in-flight translation (currently unasserted because an instant mock makes it disappear); treat
  as a candidate extension, not baseline acceptance.

### Phase 3 — Failure, negative paths, cancellation, and navigation semantics

- **Onboarding prerequisites:** Ollama unreachable/connection refused, timeout, version too old,
  `Check again` retry, install/update guidance, Copy URL/command button, and recovery after
  starting Ollama; include the disabled remote option on the Target page.
- **Onboarding Models page:** missing models, Pull/download failure (`/api/pull`), partial or
  corrupt `/api/tags` response, model-list refresh, disk/VRAM warnings. Successful progress and
  download completion are Phase 2; pull failure/cancel injection is Phase 3.
- **Onboarding Verify page:** failed verification sentence, malformed/fallback output rejection,
  manual `Run` button path, cancellation.
- **Onboarding Languages page:** invalid source locale, search with zero matches, multiple
  targets selected, Back/forward state retention across committed pages, unicode/special locale
  forms (current happy path only selects `de` and checks `(1 selected)`).
- **Settings test translation failure:** unreachable Ollama, timeout, missing model, unsupported
  target, validation error status (current test only asserts success).
- **Tool-window failure states:** Ollama offline/model missing during translate, scan errors,
  malformed XML, source-changed/identical/error row statuses, partial write failure/read-only
  files, translate failure display.
- **Cancellation and busy edge paths:** Cancel toolbar action during translation, rescan/cancel
  interactions, in-flight pull cancellation/abort, and mock error/timeout/cancellation injection
  (busy/progress presentation itself is Phase 2).
- **Dialog/lifecycle close and cancel semantics:** window-close/X vs `Not now`, Escape behavior,
  Back across committed pages, Finish failure edge; `Continue setup`/`Skip setup` are already
  covered. Persistence across IDE restarts is Phase 5.

### Phase 4 — Tool-window actions, shipped-feature behavior, and Settings persistence

- **Tool-window actions to click and validate beyond presence/labels:**
  - `Rescan` button (currently only checked for enabled state after auto-rescan);
  - scope toggle (Project/File/etc.);
  - `Translate Selected` plus row selection/details pane;
  - `KeyTranslationsDialog` opened by row double-click (key translation editing);
  - `LanguageEvidenceDialog` opened by the row "Why?" button;
  - `Delete translation` dialog (preselection/apply/cancel);
  - `Languages` dialog (add/remove/edit target languages);
  - locale readiness action/dialog and the `localeWarningButton` ("Review in Languages") warning
    panel;
  - setup hint and empty-state `Finish setup` buttons (only the toolbar Finish setup is clicked
    today);
  - `OpenLocalizePipeIntentionAction` editor intention and the registered
    `LocalizePipe.FinishSetup` action path (current tests click only toolbar accessible buttons).
- **Recently shipped features beyond label checks:**
  - Ollama keep-alive: toggle/minutes enablement, persistence, and actual `keep_alive` request
    behavior on translate/test;
  - source-order XML sync: enablement, `Sync all translation files now`, verification of
    preserved source order and non-string XML preservation;
  - commit translation pre-flight: checkbox persistence and actual commit-dialog/pre-flight flow;
  - language steering append/overwrite and locale folder migration/readiness UI flows;
  - routing-mode changes on Mode page/Settings (heavy/specific-model paths) and their persisted
    effects.
- **Settings save/apply/reset and advanced controls:** edit, save/apply/reset and reload settings
  through OK/Apply/Cancel (currently the test opens Settings, asserts labels/Test translation, then
  cancels); verify Cancel truly discards edits and edited values survive a fresh Settings opening.
  Cover UI/effect/persistence (or explicitly mark unit-only where not planned) for Ollama runtime,
  Temperature, Request timeout, Retry count, Remove added trailing period, and Allow translating
  below-bar or unmeasured languages.
- **Full model download/remove interactions outside onboarding:** Settings Models panel Download,
  Remove, refresh, and resulting tag updates using the Phase 2 mock/state simulation.

### Phase 5 — Project/data coverage, locale edge cases, and lifecycle/persistence/multi-project

- **Project shapes and richer fixtures (beyond the minimal one-root/four-string/one-locale
  fixture):**
  - Compose Multiplatform resources (`composeResources/values*`);
  - multiple resource roots/flavors/build types/non-default roots, nested root depth, Gradle root
    discovery edge cases;
  - multiple locales, existing translations across many files, source-locale changes, source-order
    preservation;
  - plural strings, string arrays, XML entities, CDATA, comments, escaped text, duplicate keys,
    malformed XML, unusual whitespace/formatting;
  - locale-folder edge cases currently only unit-tested: legacy qualifiers (`iw`, `in`, `ji`),
    `sr_Latn_ME`/`cnr` mappings, malformed/unknown locale folders, migration decisions — proven
    through the real UI/plugin pipeline rather than only unit tests;
  - read-only/unwritable project files, external edits during translation, concurrent edits,
    rollback/integrity behavior.
- **Persistence, restart, and lifecycle:**
  - skipping setup writes durable state (`localizepipe-onboarding.xml` contents/progress after
    Finish/Skip/failure) and a second IDE launch keeps onboarding suppressed;
  - first-incomplete-page resume, completed-run Finish setup restart, Finish persistence reload;
  - reopening a previously configured project from scratch does not auto-open onboarding and
    retains bindings/locales/features;
  - multi-project and simultaneous-project behavior; empty-project/no-strings tool-window state;
  - stale setup-hint check after onboarding completes or model availability changes;
  - smoke skip path explicitly asserts no project settings/hash files were created;
  - legacy provider-removal / Hugging Face migration notification (`ProviderRemovalNotifier`)
    startup path and one-time behavior (or explicit boundary if kept out of scope).

### Phase 6 — Harness and evidence hardening

- **Fail-on-IDE-exception negative proof:** add a test that intentionally produces a platform
  `SEVERE`/IDE error on both targets and proves `CIServer.reportTestFailure` fails the test
  (currently overrides are verified only by bytecode inspection).
- **Screenshot/evidence automation:** automate screenshot existence/non-empty, expected count,
  crop/window sanity and OCR/log checks in CI rather than manual audits; address Windows
  activation failure silently falling back to an uncropped full-screen image.
- **Notification/UI robustness:** make `dismissTransientNotifications` less broad than
  `byVisibleText("Close")` and account for trial promo/private update balloons possibly remaining
  visible in screenshots.
- **Locale determinism:** explicitly pin test UI/JVM language to English so selectors such as
  `Cancel`, `Close`, `Welcome`, `de (German)`, `installed`, and `Test succeeded` do not break on
  non-English hosts.
- **Hang/watchdog protection:** add per-test hard timeout/watchdog to kill a hung IDE/test worker
  and bound teardown (Driver waits can be 120 s and one pre-final 2026.3.2 run took ~11 minutes).
- **Parallel safety note:** mock binds fixed `127.0.0.1:11434`; tests remain serial and fail if a
  local Ollama occupies the port. Parallel execution would require product/test endpoint
  configurability and is not assumed.
- **Mock contract completeness:** extend coverage for `/api/show`, `/api/pull`, `/api/delete`,
  malformed JSON, HTTP 404/405, partial/multi-chunk NDJSON edge cases, server errors/timeouts,
  and request-body validation (Phase 2 covers progress/pull/delete basics only).
- **Raw evidence retention:** fix Starter context-reuse overwriting raw `idea.log` (run 1 lost
  when run 2 reuses context), retain per-run raw logs, and regenerate/verify OCR audit via CI.
- **XML guard scope:** verify fresh timestamps, expected screenshots, and proof that the task
  actually reran (beyond current name/count/status checks and workflow `--rerun-tasks`).

### Phase 7 — CI and platform validation

- **Hosted GitHub Actions validation:** run the workflow for real; verify openbox under Xvfb,
  Swing focus/click behavior, Linux Starter downloads, Linux Java 25 test-worker provisioning,
  Ultimate trial/license startup, RAM threshold, and 45-minute cold-download timing.
  **Validated 2026-12-27 (final):** GitHub Actions run [52086196987](https://github.com/Mixermachine/LocalizePipe/actions/runs/52086196987)
  at commit `9e404476` succeeded for both 2026.1 (Java 21, 22m 05s) and 2026.3.2 (Java 25,
  26m 10s): 11/11 tests each, fresh markers, 17 screenshots, 10 raw logs, XML/OCR/log gates pass.
  Earlier first-green milestone: run [52043787095](https://github.com/Mixermachine/LocalizePipe/actions/runs/52043787095)
  at `0c85b8d4`. Details: `eval/reports/e2e_ci_validation_2026-12-27.md`.
- **Platform coverage:** current CI is Linux-only; Windows `WindowActivation` and screenshot-crop
  path have only local evidence and macOS is untested — decide/validate Windows/macOS coverage.
- **Network/fixture reproducibility:** fixture has no local Gradle wrapper and IDE import can
  fetch a Gradle distribution depending on the IDE build; pin/mirror or cache Gradle distribution
  to reduce network/time variability.
- **Version matrix:** only current IDE versions 2026.1 and 2026.3.2 are pinned; decide whether to
  add future-version and Android Studio coverage (`runAndroidStudio` exists but is not in E2E).
- **Reviewer deferred/minor items:** close out openbox/WM focus verification, Windows crop
  fallback documentation, mock endpoint assertions, and raw run-1 log retention from the prior
  implementation review.

### Boundary notes (intentional limits, not defects)

- The suite covers four happy-path/lifecycle scenarios plus skip-confirmation paths, not the full
  product surface; translation quality and steering decisions remain in the separate
  evaluation/pilot programs.
- Real mode is a local functional smoke against installed models, not a model-quality,
  performance, VRAM-benchmark, or steering evaluation.
- Phase 3 failure/negative work is mock/stub-driven; real mode remains happy-path functional smoke
  only unless a separate phase explicitly adds a real-mode negative boundary check.
- Mock Ollama remains fixed to the product default loopback port and tests stay serial; no
  parallel or custom-endpoint execution is claimed.
- Each later phase is covered in the Phase 2–7 implementation report and supporting evidence;
  the outline above was explicitly authorized for full implementation by the operator on
  2026-12-26.

## 10. Definition of Done (Phase 1)

- [ ] Plan reviewed (review 3 complete with all findings folded) and operator-approved.
- [ ] Mode parsing, shared profile seams (including Prerequisites version), mock/real lifecycle,
      bounded fail-closed preflight, model-family/reference resolution, hardware checks, real
      timeout seeding, and safe test-owned cleanup implemented.
- [ ] Authorized Settings-Test installed-model fix implemented (§4.3); regression test proves
      HF-only/variant-only installs resolve to the installed reference and no base-tag fallback
      occurs; unit suite green with updated test count.
- [ ] Mock/real Starter contexts and config files are isolated/reset; seeded `options/localizepipe.xml`
      applies `timeoutSeconds=300` in real mode and resets/none leaks; mock works from clean config
      and keeps `MockOllamaServer.kt`/existing exact assertions unchanged.
- [ ] All four scenario bodies remain single-copy; existing mock assertions unchanged; helper
      assertions folded in same single mock testcase; real assertions use product
      validators/canonical labels with Prerequisites observed version.
- [ ] Default mock suite still 5 testcases per target; real suite 4 testcases per target; both
      mode-aware XML guard validations pass.
- [ ] Two consecutive mock full runs per target green with unchanged evidence quality.
- [ ] One real full run per target green against local Ollama on this machine, with recorded
      preflight (version, families, resolved Settings-Test reference, RAM/disk), effective seeded
      timeout, translations/validation, raw diagnostics evidence route, cleanup ownership and
      post-run `/api/ps` empty, and separated mode-token context/evidence (or documented
      prerequisite failure without fabricated results). Settings Test passes on the installed
      HF/variant reference without any base-tag alias.
- [ ] Only the authorized production change (+ minimal test seam) and regression test were added;
      all other `src/main/**` baseline diffs including untracked content preserved; frozen paths
      unchanged.
- [ ] Phase 1 report and evidence written; independent implementation review recorded; no commit
      or push without operator instruction.
