# Local Ollama Process Management — Detailed Plan (2026-12-27, revision 2)

Status: **FINAL PLAN — reviewed twice (Review 1 NEEDS WORK; Review 2 SOUND WITH MINOR NOTES, folded); operator Q&A decisions incorporated; planning only until operator approves Phase 0**
Branch: `feature/local-ollama-management` from current HEAD `75362212` (operator-confirmed)
Related: `eval/plans/2026-12-27-localizepipe-mcp-tools.md` (MCP tools plan; both plans touch
controller translation preflight — coordinate Phase 1 if both are implemented)
Review 1: `eval/reports/local-ollama_process_plan_review1_flash_max_2026-12-27.md` (NEEDS WORK:
1 P0, 6 P1, 11 P2, 5 P3 — all folded below; see §8).

## 1. Objective and scope decisions

Let LocalizePipe start and control an **already-installed local Ollama daemon** so colleagues do
not have to open a terminal and run `ollama serve` manually. No Ollama bundle/installer/download
is shipped, and no remote Ollama host is started or stopped.

Confirmed product direction (operator):

- **Option 1:** manage an installed local Ollama executable; do not bundle/install Ollama, do not
  embed inference, and do not change model download/selection semantics.
- **Defaults (confirmed by operator Q&A, 2026-12-27):** auto-start **off by default** (explicit
  opt-in setting) **and the opt-in must be offered in onboarding**; explicit one-click **Start
  Ollama** buttons available in onboarding and settings even when auto-start is off. Rationale:
  never spawn a local process without a deliberate user choice, keeps existing deterministic
  E2E/CI isolation, and avoids surprising resource/GPU use. Once a colleague enables auto-start,
  they never have to start Ollama manually again.
- **Other operator decisions (2026-12-27):** no tool-window Start button in V1 (deferred to a
  follow-up); when settings change the endpoint while a process is owned, keep the owned process
  alive, show its endpoint, and keep Stop enabled (only a new local start/auto-start for another
  endpoint stops/switches the old owned daemon); manual Start in Settings uses the displayed
  URL/path values without requiring Apply first; stop-owned-on-exit defaults ON; cancelling a
  waiting caller leaves the background start running (explicit Stop cancels/kills an in-progress
  start); onboarding copy is updated to mention Start Ollama and the negative E2E assertion is
  updated with it; Models Remove/delete is an auto-start trigger (gated before deletion when
  auto-start is enabled); real-mode E2E 4/4 per target is strictly required (no waiver); plugin
  verifier scope is cached 2026.1/2026.3.2 + project-config only with remaining targets deferred;
  this branch starts from current HEAD `75362212`.
- **Ownership:** LocalizePipe starts and stops only the process/tree it spawned. It never stops
  or kills an externally running Ollama (desktop app, system service, manually started daemon).
- **Lifecycle:** an owned process stops on IDE exit by default (opt-out setting available);
  external processes are never touched. Project close does not stop the app-level daemon.
- **Remote/non-local endpoints:** never auto-start/manage; existing unreachable handling applies.
- **Explicit non-goals:** no installer/bundler, no model pull changes, no Ollama modification,
  no remote host management, no automatic process start at IDE startup, no automatic silent
  restart loop, no ownership persisted across IDE crashes/restarts (see R8), no tool-window
  toolbar button in V1 (explicit Start buttons live in onboarding and settings; auto-start
  handles tool-window translation when enabled; see §5.4).

## 2. Current grounding (verified 2026-12-27)

- `TranslationSettingsService` is application-level (`@Service(Service.Level.APP)`,
  `LocalizePipeTranslationSettings` stored in `localizepipe.xml`,
  `settings/TranslationSettingsService.kt:15-85`). Relevant existing settings:
  `ollamaBaseUrl` default `http://127.0.0.1:11434` (line 57), `timeoutSeconds` default 45,
  `ollamaRuntimeMode`, keep-alive settings; getters/setters at lines 93-97, 166-202 (keep-alive),
  221-243, 344-358.
  There is no process-management or executable-path setting today. The service is a simple
  persistent app service, not `Disposable` (`:15-20`).
- Ollama HTTP operations are centralized in `OllamaModelAvailabilityChecker`
  (`settings/OllamaModelAvailabilityChecker.kt`): `daemonVersion` hits `/api/version`
  (`:122-135`; comment starts `:117`, timeout clamped 3-30 s), `installedModelNames` hits
  `/api/tags` (`:81-94`; lines 96-101 begin `deleteModel`), `installedModelProfiles` hits
  `/api/show` up to 16 lookups
  (`:149-177`, `MAX_PROFILE_LOOKUPS=16`), pull/delete/unload also live here. `daemonVersion`
  returns only `String?`, so it cannot distinguish connection refused from a non-Ollama service
  listening on the port; a richer two-step probe is needed.
- Tool-window controller: `warmInstalledModels`/`currentInstalledModels` and translation preflight
  are at `ui/toolwindow/LocalizePipeToolWindowController.kt:93-145, 516-565`;
  `translateRowsOf` performs preflight synchronously in the caller thread before launching
  `ProgressManager.run` (action invoked from Swing action, `ui/swing/LocalizePipeSwingPanel.kt:765-768,812-817`).
  An auto-start wait must not be added directly there (would block EDT).
- `LocalizePipeSettingsConfigurable`: seams `settingsOverride`, `scanSettingsOverride`,
  `installedModelsPreview` are at `:49-53` (not 51-65); initial controls around `:110-210`;
  Advanced ▸ Connection panel at `:273-278`; `isModified/apply/reset` at `:379-474`;
  Settings Test runs on a pooled thread (`runTestTranslation` lines 592-629 ->
  `executeTestTranslation` lines 784-850 -> `resolveInstalledModelsForTestTranslation` lines
  777-782 using 5 s timeouts). No process-management seam exists yet.
- `SettingsModelsPanel`: mode action listeners around `:259-261`; `refreshInstalledModels` probes
  `/api/tags` on a pooled thread (`:402-420`); `downloadFamily` is invoked from a Swing action
  listener and **synchronously** calls `daemonVersion` before launching a background pull task
  (`:422-480`, specifically `:427-435`); delete/pull use the checker (`:487-510`). Adding a gate
  there must also move the existing version check into the background task to avoid EDT blocking.
- Onboarding: `TargetPage.probe()` calls `session.probe.daemonVersion` on a pooled thread
  (`ui/onboarding/OnboardingWizard.kt:352-363`), sets `versionOk`, and shows install guidance
  when null/old (`:371-397`). `TargetPage.onEnter() = probe()` (`:275`). `VerifyPage.runVerification`
  (`:686`) runs on `onEnter` (`:658`) and `verify()` (`:717`) calls `installedTags`, failing with
  "Nothing answers..." when null. `WizardSession` (`:75-83`) currently hardcodes
  `var baseUrl: String = OnboardingProgressDefaults.BASE_URL` (fixed default 11434), while
  `SettingsModelsPanel` reads stored `settings.ollamaBaseUrl()` — custom local ports can disagree.
  `openOnboardingWizard` (`:1292`) is the production entry that constructs/opens the wizard;
  `WizardPageRenderTest` and `PlatformLocaleMigrationWorkflowTest` construct `WizardSession`/
  `OnboardingWizard` directly.
- `OnboardingWizard.kt` render tests and `SettingsPanelRenderTest` construct configurable/session
  directly in light tests where `@Service` classes are not discovered:
  `SettingsPanelRenderTest.kt` (comment/class `:11-16`; override block `:31-39`),
  `OllamaKeepAliveSettingsTest.kt` (uses control `name`, not accessible name),
  `SourceOrderSyncSettingsTest.kt`, `TranslationPreflightSettingsTest.kt`,
  `SettingsTestTranslationModelResolutionTest.kt` (`:142,174,193,214`),
  `WizardPageRenderTest.kt` (`WizardSession` at `:50,152,172,303`; `OnboardingWizard` at `:190`),
  `PlatformLocaleMigrationWorkflowTest.kt` (`:658,687`). Production service lookup in
  constructors/`reset()`/`applyVersion()` would throw or touch the real host's Ollama;
  resolution must be explicit/null-safe in light tests. `PanelConstructPlatformTest`/
  `PanelScenarioGalleryTest` construct `LocalizePipeToolWindowController` with 4 args, so the
  controller keeps that constructor with lazy/null-safe gate resolution/injection.
- `OllamaModelDownloader` (`onboarding/ModelDownloader.kt`): class at `:115`, `download` at
  `:120`; checker call sites at `:134,189-195`.
- `MockOllamaServer` (`src/testUiShared/kotlin/.../e2e/MockOllamaServer.kt`) binds
  127.0.0.1:11434 and answers `/api/version`, `/api/tags`, `/api/generate`, `/api/pull`,
  `/api/show`, `/api/delete`; it fails loudly if 11434 is occupied. E2E contract: 11 mock / 4
  real testcases per target (`eval/scripts/check_ui_test_results.js`, `build.gradle.kts`).
- `OnboardingNegativePathsMockE2ETest` stops the mock server and asserts exact text
  `"Nothing answers at http://127.0.0.1:11434. Start Ollama, then press Check again."`
  (`LocalizePipeBundle.properties:32`) and `Next` disabled; `OnboardingWizardE2ETest` waits for
  the literal `Ollama 0.35.0 answering` (`MockOllamaProfile.kt:50`). Existing onboarding
  copy/assertions must stay valid.
- `BaseUiTest` removes/writes `options/localizepipe.xml` for fresh config/real timeout seeding
  (`src/testUiShared/.../BaseUiTest.kt:149-184,253-262`). Default-off auto-start keeps tests
  deterministic even on machines with Ollama installed.
- Local Ollama 0.40.7 is installed at
  `C:\Users\admin\AppData\Local\Programs\Ollama\ollama.exe` (`build/tmp/run_ollama_visible.bat`
  points there and was not running at review time). `InstallGuide.DOWNLOAD_URL =
  https://ollama.com/download` and `Os` enum exist (`onboarding/InstallGuide.kt`); existing
  onboarding copy says "opened once"/"Start Ollama..." etc. README still contains stale
  provider/model setup mentions (`README.md:12` mentions Hugging Face; lines 42,47,49,58,72
  also retain older provider/model wording) despite that provider's removal; docs update must
  reconcile those with the current Ollama-only setup.
- **Windows stopped-loopback observation (Review 1 measurement):** `curl` to closed
  `127.0.0.1:11434` took ~2.03–2.04 s to return connection-refused; `--connect-timeout 0.75`
  aborted at ~0.76 s with timeout instead of refusal. A short (<~2.5 s) connect timeout would
  misclassify a stopped local Ollama as timeout on Windows; the probe design in §4.3 must use a
  longer connect timeout and be validated with the real Java probe in Phase 0.
- Baseline tests (existing `build/test-results/test` artifacts): 607 tests / 83 suites / 6
  skipped; mock E2E 11/11 per target; real 4/4 per target.

## 3. Product behavior and settings

### 3.1 Settings (app-level `localizepipe.xml`, additive keys only)

Add to `TranslationSettingsService.TranslationState` (preserve all existing keys/migrations; do
not rewrite hashes/steering/dataset):

| Key (planned) | Type/default | Getter/setter | Purpose |
| --- | --- | --- | --- |
| `ollamaAutoStartEnabled` | Boolean, `false` | `autoStartLocalOllamaEnabled()`, `setAutoStartLocalOllamaEnabledFromUi(v)` | Opt-in: start installed local Ollama automatically before user-initiated Ollama operations. |
| `ollamaExecutablePath` | String, empty | `ollamaExecutablePath()`, `setOllamaExecutablePathFromUi(v)` | Optional explicit path to the `ollama` executable; blank = auto-detect. Trim on save; no shell expansion or quote stripping for configured paths (see §4.2). |
| `ollamaStopOwnedOnExit` | Boolean, `true` | `stopOwnedOllamaOnExit()`, `setStopOwnedOllamaOnExitFromUi(v)` | Stop only a LocalizePipe-owned process on IDE exit; never external. |

Old `localizepipe.xml` files without these keys load with defaults; no schema migration flag
needed. `SettingsSnapshot` gains `ollamaAutoStart`, `ollamaExecutablePath` with defaulted
parameters (avoid breaking existing constructors) so Settings Test uses displayed values for
gating/exe path. `buildTestTranslationSettings` does not need process wiring; gating receives
snapshot values directly. **Setters are pure state mutations and never resolve/invoke any app
service** (plain JUnit/light-test safe); the process service reads the stored policy directly at
dispose with a cached fallback (§4.5), so no observer/listener registration is required in the
settings service.

### 3.2 UI surfaces

**Settings → LocalizePipe → Advanced → Connection** (plugin-wide, near Ollama base URL/runtime):

- Checkbox **Start installed Ollama automatically when needed**
  (`LocalizePipe.Settings.AutoStartOllama`, default unchecked). Tooltip: applies only to a
  supported local loopback URL; never starts a remote endpoint; starts only when a
  user-initiated Ollama action needs it.
- Labeled text field **Ollama executable (optional)** (`LocalizePipe.Settings.OllamaExecutablePath`,
  blank placeholder/help: auto-detect PATH and standard install locations; explicit absolute path
  used as-is; surrounding quotes are **not accepted** for this field — remove them manually; no
  shell command).
- Checkbox **Stop LocalizePipe-started Ollama when the IDE exits**
  (`LocalizePipe.Settings.StopOwnedOllamaOnExit`, default checked).
- `Local Ollama process` row:
  - Status label (`LocalizePipe.Settings.OllamaProcessStatus`) rendering cached snapshot only
    (never filesystem/network I/O on EDT). **Status precedence is fixed:** whenever an owned
    process handle is alive, render the owned status (`Ollama running (started by LocalizePipe) at
    <ownedEndpoint>`), overriding remote/unmanaged/external/not-running status; `Remote endpoint
    — local Ollama process is not managed` appears only when no owned process exists. If owned on
    endpoint A while configured/displayed URL is remote or B, state remains owned at A, Stop stays
    enabled, and status names A. If owned on A while an external service answers on B, owned
    status/Stop still win for LocalizePipe's ownership display (external detection is not
    assumed). Other statuses when no owned process:
    - `Remote endpoint — local Ollama process is not managed` (current URL non-local/invalid)
    - `Ollama is already running (external)`
    - `Ollama is not running`
    - `Checking Ollama…` / `Starting Ollama…` / `Stopping Ollama…`
    - `Ollama executable not found` (+ install guidance/link)
    - failure text (redacted, bounded; exit code/log tail summary when start failed)
    Platform tests cover remote+owned precedence and owned-A/external-B display.
  - Buttons: **Start Ollama** (`LocalizePipe.Settings.StartOllama`), **Stop Ollama**
    (`LocalizePipe.Settings.StopOllama`), plus optional **Refresh** status if needed.
    - **Start:** enabled when not starting/stopping, current displayed base URL parses as a
      managed local endpoint, and an owned process is not already serving that displayed endpoint
      (if owned on a different endpoint, Start remains available and switches after stopping the
      old owned process per §4.5); clicking always starts even if auto-start is unchecked.
      Uses the **currently displayed** `ollamaBaseUrlField` and executable path field as an
      explicit scoped override (does not require Apply first; see override contract §3.4). It is
      disabled while an operation is in flight; when no executable snapshot is known, still
      allowed so the background action can return the actionable "not found" error (or disabled
      with actionable hint — choose enabled + background error to avoid stale locator cache).
    - **Stop:** enabled **whenever an owned process handle is alive**, regardless of current
      displayed/stored endpoint or remote selection; disabled for external/not running; never
      kills external. In-flight Stop requests cancellation/serialized stop per §4.5.
    - Both disabled while panel disposed.
  - Background status refresh on reset/open, debounced base URL/path text changes, Apply, and
    process listener updates. Locator/PATH/network checks happen off EDT; panel renders cached
    snapshot + listener updates on EDT. No process starts from refresh/reset/open.
  - Old `isModified/apply/reset` include the three new controls; accessible names and
    `ollamaProcessOverride` test seam follow existing configurable pattern.
- Advanced section is already collapsed; layout must be revalidated via
  `SettingsPanelRenderTest` screenshots (settings-ollama.png/settings-advanced.png) and ensure
  controls remain reachable via E2E scroll helpers.

**Onboarding → Prerequisites (TargetPage):**

- **Auto-start opt-in placement (operator request: include it in onboarding properly):** add a
  checkbox directly below the Local/Remote choice block (under the indented “Ollama answers on
  this machine” line, before install guidance/status), labelled **Start Ollama automatically
  when LocalizePipe needs it** (`LocalizePipe.Onboarding.AutoStartOllama`), unchecked by default
  and initialized from `settings.autoStartLocalOllamaEnabled()`. It is visible whenever the page
  is shown (also when Ollama already answers or is not installed yet, so users discover the
  option while setting up); it is disabled with a short note only when the session/base URL is
  non-local/unsupported (remote management not offered). Tooltip explains: applies only to a
  local loopback endpoint; LocalizePipe starts Ollama only when a user-initiated action needs it;
  external Ollama is never stopped; changeable later in Settings ▸ Advanced ▸ Connection. The
  checkbox controls future automatic starts only — for the current page gate the user still
  clicks **Start Ollama** (or starts externally), avoiding surprise spawning on toggle. Persist
  it on leaving the page forward via `TargetPage.commit()` calling
  `session.settings.setAutoStartLocalOllamaEnabledFromUi(...)` (explicit true/false, following
  the existing ModePage commit pattern; no new onboarding-store field/schema migration). Back/
  Not now do not commit page changes (consistent with wizard page commit semantics), and
  re-entering/creating the page seeds from the stored setting. Default stays off; existing
  onboarding copy/assertions and E2E default-off behavior remain unchanged. Render/layout check
  on the 560×360 page scroll (TargetPage already scrolls) and add the tests in §5.1.
- Add **Start Ollama** button (`LocalizePipe.Onboarding.StartOllama`) beside Check again when:
  endpoint is local and version probe is null/unreachable and the local executable is found
  (auto-detected or configured path; computed on the background probe, rendered from result).
  Visible whenever endpoint is local and version is unreachable (including when the executable
  is not found; clicking returns the actionable "executable not found" error while install
  guidance/link remains visible) and hidden when Ollama answers or is too old (existing update
  guidance remains). This keeps the new copy truthful on every host/CI environment.
- Clicking starts via process control on a pooled thread; button/status shows `Starting Ollama…`;
  on success the page re-probes and continues normal version gating; on failure shows a red
  error status (redacted, bounded) and leaves install guidance visible. Add a page-leave hook
  (`WizardPage.onLeave()` invoked by the wizard on Back/close/page change) or equivalent
  probe-generation/visibility guard: leaving the page cancels its waiter/callback so late start
  results do not update a hidden page or trigger an extra re-probe; the app-level start job may
  still complete in background per §4.5. Test Back/close during start.
- **Auto-start on page entry vs startup auto-open:** a wizard auto-opened at IDE startup
  (`OnboardingStartupActivity` -> `openOnboardingWizard`) performs its initial page entry without
  auto-start (`allowAutoStart=false` for the auto-opened initial entry), even if it resumes at
  TARGET or VERIFY; explicit Check again/Start/Run actions and user-initiated navigation in an
  already-open wizard enable auto-start when the setting is on. A manually opened wizard from
  Finish setup is user-initiated. While auto-start runs, status shows `Starting Ollama…` (new
  message key) rather than `Checking…`. Default-off setting means ordinary onboarding/negative
  E2E never spawns. Add a resumed auto-open at TARGET/VERIFY test (`autoStart=true`, no spawn)
  and explicit Check again still starts.
- **Copy changes (operator decision):** update `onboarding.target.notAnswering` to mention the
  button, e.g. `Nothing answers at {0}. Press Start Ollama, or start it yourself, then press
  Check again.` (final wording confirmed during implementation); update
  `OnboardingNegativePathsMockE2ETest` exact assertions (`:41,53`) and affected render/snapshot
  expectations in the same change. Keep keys `onboarding.target.answering`,
  `onboarding.target.tooOld`, install guidance, and `Next` gating behavior; add new message keys
  for Start button/starting/error/failure. Start-time status uses `Starting Ollama…`; unreachable
  non-starting state uses updated not-answering copy consistently on all hosts.
- Seed `WizardSession.baseUrl` from the normalized stored `settings.ollamaBaseUrl()` (defaulting
  to `http://127.0.0.1:11434` when blank), so custom local ports are used consistently by
  TargetPage, VerifyPage, and `SettingsModelsPanel` downloads. If stored URL is non-local,
  local startup is not offered (NotManaged) and existing unreachable/remote behavior applies.
- Process control is explicitly injected from the production entry
  (`openOnboardingWizard`/`OnboardingWizard` creation path); `WizardSession` default is `null`
  (tests/direct construction) so no real service lookup or host executable detection happens in
  light tests/render tests. New onboarding tests inject fakes. Start button hidden when null.

**No tool-window toolbar button in V1.** Auto-start enabled handles Translate clicks
automatically; when auto-start is off, users use Settings/Onboarding Start or enable auto-start.
Document this; adding a contextual tool-window action is a potential follow-up.

### 3.3 Auto-start trigger matrix

Auto-start only runs when **all** apply: setting `ollamaAutoStartEnabled=true`; configured
effective endpoint is a supported local loopback endpoint; trigger is **user-initiated**
(explicit operation click or explicit wizard navigation/entry action) — never IDE startup,
panel opening, passive status/model refresh, rescan, or read-only MCP queries. It probes existing
Ollama first; if any valid Ollama version answers it does nothing. Manual **Start Ollama**
buttons bypass the auto-start setting but still require a supported local endpoint and use the
displayed/effective path and base URL.

| Trigger | Thread | Gate behavior | On start failure |
| --- | --- | --- | --- |
| Tool-window **Translate** (all/selected) preflight | Background task (§4.7) | If enabled and local, ensure running before installed-model/RunGate preflight | Idle + redacted actionable message; no file writes; existing unreachable behavior when disabled |
| Future MCP `localizepipe_translate` preflight | Background (per MCP plan) | Same gate if enabled and local; never on status/list/scan | Structured blocked status (when MCP implemented; no MCP API added here) |
| Settings **Test translation** | Pooled thread | If snapshot autoStart true and snapshot base URL local, ensure running using snapshot executable path before resolving installed models | `Test failed: Could not start Ollama…`; controls re-enabled |
| Settings **Download model** (Models panel) | Background task before version check/pull (moved off EDT) | If stored autoStart true and base URL local, ensure running | Row failure message; existing version failure behavior preserved |
| Onboarding **TargetPage probe** (page entry/Check again) if setting enabled; explicit **Start Ollama** button always when available; onboarding auto-start checkbox | Pooled thread | Auto-start on probe only if setting enabled and local (except startup auto-opened initial entry); explicit button starts on click; show Starting Ollama…; re-probe after success | Status/error row; install guidance remains; Continue stays gated |
| Onboarding **Verify** (page entry/run) / **Models download** | Pooled thread/background | Auto-start if setting enabled and local **and entry is not the startup auto-opened initial page**; explicit Run/Verify starts regardless | Existing failure messages with start error prefix |
| Settings Models **Remove/delete** | Background task (already `Task.Backgroundable`, `removeFamily :487-518`) | **Auto-start before delete** when stored autoStart true and endpoint local; gate runs inside the background task before `deleteModel` loop; passive refresh still never starts | Row failure message `failed — Could not start Ollama...`/existing removal failure preserved; no auto-start when setting off |
| Read-only/passive paths: panel warm, model list/status refresh, rescan, locale checks, MCP status/list/scan, opening settings/tool window | any | **Never start**; probe/status only | Existing unreachable/unknown reporting |

### 3.4 Manual Start override and ownership display contract

- Service methods take explicit request values:
  - `startManually(baseUrlOverride: String, executablePathOverride: String?)`
  - `ensureRunning(baseUrl: String, executablePathOverride: String?, ...)` (gate passes effective
    stored/snapshot values)
  - `stopOwned()` takes no endpoint filter and always targets whichever process LocalizePipe
    owns, regardless of current settings/display.
- Ownership is **decoupled from current endpoint/configured settings**:
  snapshot contains `configuredEndpointBaseUrl`, `ownedEndpointBaseUrl`, `state`, `ownedPid?`,
  `binaryFound/executablePath?`, `version?`, etc. If the owned process runs on endpoint A while
  configured/displayed URL is remote or endpoint B, status shows ownership at A and **Stop remains
  enabled**.
- Manual Settings Start uses currently displayed base URL/executable path override (no Apply
  required). Models panel/Settings Test/auto-start use their effective values; if those target a
  different local endpoint than the owned process, `ensureRunning`/`startManually` serializes:
  stops the old owned process first, then starts the requested endpoint (or reuses owned if the
  endpoint matches). Switching configured URL to remote does not kill an owned daemon
  automatically; it remains owned until explicit Stop or IDE exit; docs/status state this.
- Settings UI shows owned endpoint when it differs from the displayed/stored URL so users can
  see why Models/Test (stored vs snapshot) may probe another address until Apply.

## 4. Architecture

New package `de.aarondietz.localizepipe.ollama` (no new external dependencies):

### 4.1 `OllamaEndpoint.kt` (pure endpoint parsing)

```kotlin
data class LocalOllamaEndpoint(
    val baseUrl: String,     // normalized configured URL
    val scheme: String,      // "http"
    val host: String,        // configured host lowercased
    val port: Int,           // explicit 1..65535
    val bindHost: String,    // concrete host passed to spawn (host only; no port)
    val ollamaHostEnv: String, // "bindHost:port" or "[::1]:port" built here once
)
```
- `parseManaged(baseUrl: String?): ManagedEndpointResult` (Managed / NotManaged(reason)).
- Normalization: blank -> default `http://127.0.0.1:11434`; trim/strip trailing `/`; parse with
  `java.net.URI`; scheme must be `http`; reject userinfo, path beyond `/`, query, fragment,
  `https`; require explicit port 1..65535 (missing port unsupported because existing requests
  would target port 80; no silent rewrite); reject malformed URLs with sanitized reason (never
  echo userinfo).
- Managed host support (narrowed per Review 1): guaranteed `127.0.0.1`; `localhost` and `[::1]`
  supported **only if Phase 0 verifies exact `OLLAMA_HOST` bind/probe behavior**; do **not**
  accept arbitrary `127.0.0.0/8` addresses; reject `0.0.0.0`, `::`, remote hosts/IPs, arbitrary
  hostnames (no DNS resolution to loopback). Phase 0 go/no-go records supported set and
  `ollamaHostEnv` exact strings; if `localhost`/IPv6 cannot be verified consistently, parse
  returns NotManaged for them with clear message (default `127.0.0.1` URL still works).
- `ollamaHostEnv` is the single source for the env value; `SystemOllamaProcessRunner` sets
  `OLLAMA_HOST=endpoint.ollamaHostEnv` (never appends port separately). Unit tests assert exact
  values for all supported host forms; Phase 0 verifies against Ollama 0.40.7.

### 4.2 `OllamaBinaryLocator.kt` (pure discoverability)

- `BinaryLookupResult.Found(path: Path, source: CONFIGURED|PATH|STANDARD|APP_BUNDLE)` or
  `NotFound(searched: List<String>, configuredPathInvalid: Boolean, reason: String?)`.
- Injected inputs for tests: `os` (map from `SystemInfo` or reusable `Os`), `env`:
  `Map<String,String>`, configured path, filesystem/executable checks, home dir.
- Configured path (nonblank): trim whitespace only; **if wrapped in quotes (`"`), reject with
  explicit "remove surrounding quotes" reason** (do not silently strip for configured path); allow
  spaces verbatim; require absolute path, regular file, executable (`Files.isExecutable`; Windows
  require real `.exe`, reject `.cmd`/`.bat` wrappers); invalid explicit path returns NotFound and
  **does not fall back** to auto-detection.
- Auto-detect when configured blank:
  1. `PATH` entries: split OS path separator; trim whitespace and **strip matching surrounding
     quotes from PATH entries** (Windows PATH commonly quoted); skip empty entries; Windows env
     lookup case-insensitive (`PATH`/`Path`); look for executable `ollama` / `ollama.exe`; skip
     `.cmd`/`.bat` wrappers (they require a shell and complicate ownership).
  2. Standard locations (verify/correct in Phase 0):
     - Windows: `%LOCALAPPDATA%\Programs\Ollama\ollama.exe` (verified local path),
       `%ProgramFiles%\Ollama\ollama.exe` if official.
     - macOS: `/Applications/Ollama.app/Contents/Resources/ollama`,
       `/usr/local/bin/ollama`, `/opt/homebrew/bin/ollama` (confirm Phase 0/docs).
     - Linux: `/usr/local/bin/ollama`, `/usr/bin/ollama` (confirm package paths Phase 0).
     - OTHER: none.
  3. Deduplicate normalized candidates; require existing regular executable files.
- No network/download/install. Security: configured path is user-controlled executable but
  always launched with fixed arg list `[path, "serve"]`; never a shell or user-supplied args; do
  not log environment secrets. Locator runs off EDT (see §3.2/§4.7).

### 4.3 `OllamaEndpointProbe.kt` (two-step raw TCP + bounded raw HTTP/1.1)

- `OllamaEndpointProbe.probe(endpoint/baseUrl, connectTimeoutMs, httpReadTimeoutMs,
  cancellation): ProbeResult` with sealed results:
  - `OllamaVersion(version: String)`: TCP connected + HTTP GET `/api/version` 200 valid JSON
    nonblank version;
  - `ConnectionRefused`: all resolved addresses refused TCP connect (only spawn-safe result);
  - `ConnectTimeout`: TCP connect timed out (not spawn-safe);
  - `Unreachable`: DNS/unknown-host/network unreachable/other connect error (not spawn-safe);
  - `ListeningUnrecognized`: TCP connection accepted but HTTP timed out, reset/EOF, non-200,
    redirect/non-JSON, oversized headers/body (>8 KiB headers / >16 KiB body), malformed
    framing/JSON/shape, or non-version response (not spawn-safe for pre-spawn classification;
    an existing listener is on the port).
- **Phase 0-driven timeouts (P0 fix):** Windows closed-loopback refused took ~2.04 s in Review 1;
  never use sub-2.5 s connect timeout for pre-spawn classification. Default raw TCP connect
  timeout **3500 ms** (configurable/tests; Phase 0 measures Java socket behavior and confirms
  margin; if environment requires more, raise). Pre-spawn probing runs only on background
  threads; UI shows `Checking Ollama…` / `Starting Ollama…` so ~2 s refusal latency is visible,
  not a freeze.
- **Implementation (resolves R2-1 body-timeout bug): no `HttpClient` for step 2.** JDK
  `HttpClient`'s request timeout is cancelled once headers arrive; a stalled body read could
  block indefinitely. Instead:
  - Step 1: resolve host (managed loopback only; `localhost` may resolve IPv4/IPv6 — Phase 0
    determines deterministic behavior; if multiple addresses, an accepted address counts as
    listening; spawn-safe only when every resolved address is refused and none timed out/
    unreachable; ambiguous forms become NotManaged per Phase 0). Open `java.net.Socket`,
    `connect(InetSocketAddress(addr, port), 3500)`; map exceptions explicitly
    (`ConnectException` connection refused -> `ConnectionRefused`; `SocketTimeoutException` ->
    `ConnectTimeout`; `UnknownHostException`/other `IOException` -> `Unreachable`). Check
    cancellation before/after connect; cancellation hook can close the active socket.
  - Step 2: on the **same connected socket** (so a successful TCP accept does not go through
    proxies/redirects and only one connect happens), send a minimal raw HTTP/1.1 GET:
    `GET /api/version HTTP/1.1\r\nHost: <host>:<port>\r\nAccept: application/json\r\n`
    `Connection: close\r\n\r\n` (no auth headers, no userinfo, no proxy path). Set
    `soTimeout = httpReadTimeoutMs` (~2000 ms per read) **and** enforce an absolute wall-clock
    HTTP deadline (e.g. 3000 ms from accept) across all header/body reads: before each read
    compute remaining time and set `soTimeout = min(2000, remaining)`; abort/close on expiry.
    Bound headers to 8 KiB and body to 16 KiB; read until content length reached / chunked
    terminator / connection close; accept only status 200 with a valid JSON object + nonblank
    string version. Any timeout/deadline expiry/reset/EOF/non-200/redirect/oversize/malformed
    framing/JSON -> `ListeningUnrecognized`. Phase 0 verifies real Ollama 0.40.7 response
    framing (headers/content-length/chunked) and adjusts the tiny parser; socket/cancellation
    resources always closed in `finally`, and Stop/dispose closes active probe sockets to
    interrupt promptly.
- **Wait-loop behavior for an owned process during start:**
  `OllamaEndpointProbe` results while waiting: `OllamaVersion` = ready success;
  `ConnectionRefused`/`ConnectTimeout`/`ListeningUnrecognized` = not ready yet, retry until
  deadline (or process exit); `Unreachable` = retry briefly then fail/keep bounded; only process
  exit/timeout/cancel aborts. Probe deadlines ensure every wait iteration is bounded; active
  probe is closed on Stop/dispose.
- Existing `OllamaModelAvailabilityChecker.daemonVersion` stays untouched for existing version
  gates (3-30 s clamp); new probe is separate so new timeouts/classification don't alter existing
  checks. Fakes implement probe interface for deterministic tests; Phase 0 validates real
  exception mapping/refusal timing on Windows. Stub tests must include headers sent then stall,
  slow chunked body, oversized body, redirect/401/non-JSON, and assert the absolute deadline.

### 4.4 `OllamaProcessRunner.kt` (process abstraction, tree cleanup, system implementation)

```kotlin
internal interface OllamaProcessHandle {
    val pid: Long
    val isAlive: Boolean
    fun waitFor(timeoutMillis: Long): Boolean
    fun requestTerminate()
    fun forceKill()
    fun descendants(): List<OllamaProcessHandle> // or List<ProcessHandle>
    val exitCodeOrNull: Int?
}
internal interface OllamaProcessRunner {
    fun start(command: List<String>, environment: Map<String, String>,
              workingDir: Path?, onLine: (String) -> Unit): OllamaProcessHandle
}
```
- `SystemOllamaProcessRunner`:
  - `ProcessBuilder(command).redirectErrorStream(true)` with inherited environment plus
    `OLLAMA_HOST=endpoint.ollamaHostEnv` (from §4.1, single source), working dir unchanged/user
    home (test spaces); direct executable, no shell/wrapper/taskkill.
  - Reader daemon thread pumps lines (UTF-8, bounded buffer e.g. 80 lines / 8 KiB, drop oldest)
    into ring/log callback; never blocks process exit; streams closed on termination; bounded
    logger writes redacted; line reader daemon not keeping JVM alive.
  - `requestTerminate` -> `Process.destroy()` (document platform semantics: graceful on Unix,
    forceful TerminateProcess on Windows); `forceKill` -> `Process.destroyForcibly()`.
  - **Descendant tree cleanup:** expose live descendants via
    `process.toHandle().descendants().toList()` (capture before stopping parent; also re-query
    after parent termination if needed). Shared helper `terminateProcessTree(rootHandle, graceMs)`:
    request terminate root + descendants; wait bounded; force kill remaining descendants and
    root; wait bounded. Used by Stop, start timeout/failure cleanup, and dispose. On Windows
    `destroy()` is forceful, so explicitly kill descendants; on Unix terminate parent/children
    gracefully first. Real smoke must assert no descendant PIDs remain and `/api/ps` empty after
    any loaded model (AGENTS §3 VRAM isolation).
  - Verify no visible console window/flash on Windows when launched from javaw; if a console
    appears, evaluate `GeneralCommandLine`/platform hidden-process approach before adopting;
    Phase 0/3 smoke checks.
- Fake handle/runner for tests: controllable liveness/exit, recorded commands/env, child
  handles, line emission, timing hooks; tests for tree termination.
- No persistent PID files/PID adoption; ownership exists only via live `Process` handle in this
  IDE session.

### 4.5 `OllamaProcessService.kt` (application service, single owner)

- `@Service(Service.Level.APP) class OllamaProcessService : Disposable` implements UI-facing
  `OllamaProcessControl` interface and production wiring of parser, locator, probe, runner,
  settings service. Internal secondary constructor accepts injected dependencies for tests;
  platform instantiation uses no-arg constructor. Service creation does **not** run locator/probe
  synchronously in constructor; operations run on caller background thread/pooled task.
- **Snapshot:** `OllamaProcessSnapshot`:
  `state` (`UNMANAGED`, `UNKNOWN`/`STOPPED`, `PROBING`, `STARTING`, `RUNNING_OWNED`,
  `RUNNING_EXTERNAL`, `STOPPING`, `FAILED`), `configuredEndpointBaseUrl`,
  `ownedEndpointBaseUrl?`, `ownedPid?`, `version?`, `binaryFound`, `executablePath?`,
  `executableSource?`, `lastError?` (redacted/bounded), `logTail` (bounded/redacted), `busy`,
  `disposed`. UI exposes Stop whenever `ownedPid != null`/owned handle alive even if state/
  endpoint is remote/old.
- **Ownership independent of current endpoint:** `ownedHandle` + `ownedEndpoint` are stored
  separately from `configuredEndpointBaseUrl` (from settings) and request endpoints. Remote
  switch does not stop owned; status shows owned endpoint; Stop always enabled for owned.
  Starting/ensuring for a different local endpoint serializes: stop old owned tree first, then
  start new endpoint; owned on matching endpoint is reused (probe still confirms).
- **Probe/refresh (`refreshStatus`/`probeOnly`):** background; calls locator + probe; no spawn;
  updates `RUNNING_EXTERNAL` if valid version answers and not owned; `RUNNING_OWNED` if owned
  handle alive; `STOPPED` if no answer and no owned; `UNMANAGED` for unsupported URL; binary
  lookup result cached in snapshot; failures redacted/bounded. Passive refresh never starts.
- **Start flow (`ensureRunning(baseUrl, pathOverride, cancellation)` / `startManually(...)`):**
  - Guard: throws/returns error if called on EDT (background-only contract); all state guarded
    by single mutex + operation job state; no blocking UI.
  - If an owned process with the same endpoint is alive, probe/return available; if owned on a
    different endpoint, serialize stop old owned (tree) then continue start for requested
    endpoint.
  - If a start for another endpoint is already in flight, waiters/operations serialize: wait
    for in-flight settle, then apply desired endpoint (stop old/start if needed); no concurrent
    spawns.
  - Resolve endpoint parse (Managed required for start; NotManaged returns `NotManaged`); resolve
    binary via locator using effective path override or setting; `NotFound` -> FAILED guidance,
    no process.
  - Set state `PROBING`/`STARTING` and notify; pre-probe configured endpoint with §4.3 settings:
    - `OllamaVersion` -> `RUNNING_EXTERNAL` (never spawn);
    - `ConnectionRefused` -> proceed spawn;
    - `ConnectTimeout`/`Unreachable`/`ListeningUnrecognized` -> FAILED with actionable message
      (no spawn, nothing killed).
  - Spawn `[binary.path, "serve"]` with `OLLAMA_HOST=endpoint.ollamaHostEnv`, no shell; state
    STARTING (pid retained, log pump). Wait loop until start deadline (default 30 s, injectable):
    poll probe ~250 ms; `OllamaVersion` -> success `RUNNING_OWNED` (even if old version; product
    version gate will explain); process `!isAlive` -> capture exit code/tail; **re-probe once
    with bounded short retry**; if valid Ollama now answers (another IDE/instance won bind) adopt
    as `RUNNING_EXTERNAL` and return available success (not FAILED); else terminate tree
    (cleanup) -> FAILED with exit code/tail; timeout -> terminate process tree + FAILED timed
    out; caller cancellation semantics below.
  - Launch exceptions after spawn clean up tree; state FAILED; future requests can retry; no
    automatic loop.
- **Concurrency/cancellation semantics (explicit):**
  - Start runs as a single app-level job per current target; multiple callers await the same
    result. Each waiter has its own cancellation token; cancellation of one waiter returns
    `Cancelled` to that caller **without killing the in-flight start** (job continues in
    background; if it reaches `RUNNING_OWNED`, process remains until Stop/exit/dispose). If the
    process was started solely for auto-start and caller cancels, it still may finish starting;
    document.
  - Explicit **Stop while STARTING/PROBING** is a serialized control request: marks stop
    requested, cancels pending start (waiter gets Cancelled/Stopped), aborts before spawn if still
    pre-spawn, or terminates spawned process tree if already spawned; state STOPPED; no new
    spawn until stop completes; next Start allowed. Stop while RUNNING_OWNED stops tree.
  - **Dispose during STARTING/STOPPING:** marks disposed under lock, rejects new starts,
    marks waiters cancelled, terminates owned/spawned process tree bounded (respect stop-on-exit
    policy for already-running owned; spawned start tree is cleaned up), releases listeners;
    job threads must not deadlock waiting on disposed resources; bounded total shutdown.
  - Calling Stop while external/stopped -> false/no-op (never kills external).
- **Stop flow:** only if owned handle alive (or start job spawned one); state STOPPING; use
  `terminateProcessTree` (graceful then forceful, bounded, descendants first/also; explicit
  platform semantics); clear owned fields; optional probe; state STOPPED; idempotent; notify.
- **Dispose/lifecycle:** app-level service disposed at IDE exit. Determine stop policy by
  reading `TranslationSettingsService` directly at dispose as the **primary** source (simple
  persistent app service still readable during app dispose; wrap in `runCatching`), with a
  policy value cached when the owned process was started as fallback. Settings setters are pure
  state mutations and never look up/notify this service (no app-service resolution in plain
  JUnit/light tests). If stop policy true and owned handle alive: mark disposed, cancel
  start/probes/waiters (close active probe sockets), terminate tree bounded (target ~2 s
  graceful then force; total bounded, no indefinite wait). If policy false: release handle
  without killing. External processes always untouched. Project close does not dispose app
  service. Verify real IDE exit leaves no
  owned process/descendants; crash/force-kill residual documented (R8).
- **Listener API / threading:** `addListener(...)` returns removal callback; notify state
  changes/terminal results outside locks; UI marshals to EDT itself; service methods
  background-only with EDT guard error/log; snapshot reads thread-safe; output ring capped and
  redacted (configured URL/userinfo, bounded error text); IDE logger lifecycle messages only,
  no env/secrets. Startup/recovery never auto-probes/starts in constructor; status only when UI
  requests.

### 4.6 `OllamaOperationGate.kt` (auto-start gate for product call sites)

- Blocking helper (background threads only) with inputs: effective baseUrl, executable path
  override, autoStart flag, trigger enum, cancellation predicate:
  `ensureAvailable(...): GateResult`:
  - endpoint not managed -> `NotManaged` (caller proceeds; existing behavior);
  - autoStart false and not manual -> `Skipped` (caller proceeds; no extra start attempt);
  - manual or autoStart true -> call `service.ensureRunning(...)` / `startManually`; returns
    `Available(version?, startedByUs, external)` / `Failed(reason)` / `Cancelled` / `NotManaged`.
- Failure messages redacted/bounded; map to:
  - Settings Test: `Test failed: ...` (existing style);
  - Tool window: Idle + `lastMessage` explaining start failure (executable not found/path info,
    port conflict, timeout/log tail summary); no file writes; default-off behavior unchanged;
  - Onboarding TargetPage: new red status; updated `notAnswering` copy mentioning Start Ollama;
  - Models download/Remove: row `failed — ...` preserving existing pull/removal failure
    behavior; Remove gate runs inside its background task before delete.
- Read-only probes never call gate; manual retry after failure works (no crash-loop state).
- Locator/probe invoked only on background threads.

### 4.7 Integration changes (file-level)

- **New** `src/main/kotlin/de/aarondietz/localizepipe/ollama/`: `OllamaEndpoint.kt`,
  `OllamaBinaryLocator.kt`, `OllamaEndpointProbe.kt`, `OllamaProcessRunner.kt`,
  `OllamaProcessService.kt`, `OllamaOperationGate.kt` (interfaces testable).
- `settings/TranslationSettingsService.kt`: 3 state keys/getters/setters (pure state mutations,
  no service lookup/observer hooks); no existing migration/keys/hashes altered.
- `settings/LocalizePipeSettingsConfigurable.kt`:
  - Controls/status/actions per §3.2; `ollamaProcessOverride: OllamaProcessControl? = null`;
    helper resolves production service lazily only when no override (and only at production
    path, e.g. if `settingsOverride == null`, or explicit `ollamaProcessOverride`); light tests
    with `settingsOverride` and no override get null-safe disabled status/buttons, and all
    existing light tests are updated to provide deterministic fake/noop override per §5.
  - Status/locator/probe always background; no FS/PATH/network lookups on EDT; listener updates
    UI; disposed panel ignores callbacks; debounced refresh on URL/path text/applied changes;
    no process start on reset.
  - Start uses displayed URL/path override; Stop enabled whenever owned; status shows owned
    endpoint; buttons/disabled rules per §3.2; apply/reset/isModified for 3 settings; snapshot
    includes autoStart/path; Settings Test gate uses snapshot values on pooled thread before
    model resolution; Models panel reload on state transitions; failure handling preserves
    UI re-enable.
- `settings/SettingsModelsPanel.kt`: move **both** auto-start gate and existing `daemonVersion`
  check into background `Task.Backgroundable` before pull (no synchronous checker calls in the
  Swing listener); setRunning/indicator/progress before task; add auto-start gate inside the
  background `removeFamily` task before the `deleteModel` loop when autoStart is enabled and
  endpoint local (Remove becomes a gated user action; failure maps to row failure); preserve
  version/removal failure text, cancellation, pull behavior; passive refresh never starts;
  optional reload on process state change.
- `ui/toolwindow/LocalizePipeToolWindowController.kt`: move translation preflight into the
  existing background task (or new bounded background pre-step) so gate/auto-start never blocks
  EDT; gate before installed-model/RunGate check when autoStart enabled/local; preserve
  busy/status/progress/messages/cancel and write-only behavior; failure resets idle with
  redacted message; coordinate/reuse MCP plan Phase 1 background preflight if it lands first.
- `ui/onboarding/OnboardingWizard.kt` + `WizardSession` + `messages/LocalizePipeBundle.properties`:
  baseUrl seeded from stored settings; process control explicitly injected from production
  entry (`openOnboardingWizard`/production construction), default null in direct test
  construction; TargetPage auto-start checkbox placed under the Local choice and committed in
  `TargetPage.commit()`; Start button visibility from background locator+probe result;
  page-entry/check/verify auto-start when setting enabled (except startup auto-opened initial
  entry) with `Starting Ollama…` status; Verify/Models gate when enabled; update
  `onboarding.target.notAnswering` copy to mention Start Ollama and update negative E2E
  assertions/render snapshots with it; preserve other existing keys/text/assertions
  (`answering`, `tooOld`, install guidance); new keys for checkbox/start/starting/error.
- Docs: `README.md` Ollama Setup/Troubleshooting + correct stale provider mentions (Ollama-only)
  as part of docs update; new `doc/OLLAMA_PROCESS_MANAGEMENT.md` covering behavior, ownership,
  Stop-on-exit setting, remote endpoints, multi-IDE/crash residuals, supported hosts/paths,
  executable path override, security; `changeNotes` wording only after operator approval.

## 5. Verification plan

### 5.1 Automated tests (hermetic; no real process/port 11434 in unit/UI tests)

- Pure JUnit:
  - `OllamaEndpointTest`: default/blank, `127.0.0.1`, Phase-0-approved host set, missing port,
    explicit port, trailing slash, remote hosts, `0.0.0.0`/`::`/other `127.x` rejected, https,
    userinfo sanitized, path/query/fragment, malformed, exact `ollamaHostEnv` strings (no double
    port).
  - `OllamaBinaryLocatorTest` (fake OS/env/fs): configured absolute valid/invalid/relative/
    quoted rejection/space path, no fallback on explicit invalid, PATH order, quoted PATH
    entries stripped, empty PATH segments skipped, Windows env key case-insensitivity, `.exe`
    vs `.cmd`/`.bat` wrappers rejected, standard OS paths, non-executable/directory rejected,
    dedupe, not-found summary, OTHER OS. No locator/probe on EDT test (fake records thread).
  - `OllamaEndpointProbeTest` (real local stubs + pure parser): refusal vs connect timeout vs
    unknown host vs accepted-then-valid version vs accepted-invalid/401/redirect/oversize/
    malformed/timeout -> results; **headers-then-stall and slow chunked body must terminate within
    the absolute deadline and classify `ListeningUnrecognized`**; raw HTTP/1.1 framing
    Content-Length/chunked/connection-close; mapping for `ConnectException`,
    `SocketTimeoutException`, `UnknownHostException`; cancellation closes socket; no proxy/auth
    headers.
  - `OllamaProcessServiceTest` (fake runner/probe/locator/clock/settings): probe-first external
    no spawn; refused + start success -> owned+version; early exit timeout tree cleanup/FAILED/
    redacted tail; early exit bind failure + winner now answers -> adopt external success;
    `ListeningUnrecognized`/`ConnectTimeout`/`Unreachable` no spawn; concurrent single-flight
    one spawn; second endpoint waits/switch stops old owned; caller cancellation continues job;
    Stop during probing/starting cancels/terminates; Stop external no-op/no kill; Stop owned
    graceful/force + descendant tree; dispose during start/owned with stop policy true/false
    (toggle off after process started then dispose with direct settings read and no prior
    service query; setter never resolves app service; plain-JUnit setter test); crash
    detection; bounded timing; listener cleanup/notifications outside lock; ring buffer cap/
    redaction; EDT guard; failed->retry success; ownership survives remote switch with Stop
    enabled/owned endpoint reported; display precedence remote+owned/owned-A+external-B.
  - `OllamaOperationGateTest`: off/remote/manual/auto/override/failure/cancel mapping; no gate on
    passive paths; Models Remove/delete gate covered as a trigger when enabled (and skipped when
    autoStart off); snapshot URL/path overrides.
  - Settings service tests (plain JUnit): new defaults, roundtrip, old XML load, pure setters
    without app container; existing migrations unchanged.
  - Settings UI platform tests (`OllamaProcessSettingsTest` like keep-alive test using control
    names/accessibility): reset/apply/isModified/persistence for 3 controls; status/button rules
    across UNMANAGED/STOPPED/EXTERNAL/OWNED (+ old endpoint)/STARTING/FAILED/NOT_FOUND via fake
    override; Start/Stop actions invoke fake off EDT; manual Start override uses displayed URL/
    path; Stop enabled when owned even if displayed URL remote; snapshot captures unsaved
    autoStart/path; Settings Test gate invoked with snapshot values off EDT, and when snapshot
    autoStart=false it skips gate without resolving app service; no real service lookup in light
    tests. Update existing light tests to supply fake/noop process override where needed:
    `SettingsPanelRenderTest`, `OllamaKeepAliveSettingsTest`, `SourceOrderSyncSettingsTest`,
    `TranslationPreflightSettingsTest`, `SettingsTestTranslationModelResolutionTest`
    (`:142,174,193,214`); verify rendered screenshots/layout include new controls without
    clipping.
  - Onboarding tests: `WizardSession` baseUrl seeded from stored URL incl custom local port;
    Start button visibility via fake process/probe/locator results (unreachable+found / not
    found / answering / too old / remote) — visible for unreachable local even when binary not
    found, clicking NotFound shows actionable error; click starts via fake, success re-probes,
    failure shows error; updated `onboarding.target.notAnswering` copy rendered/tested;
    TargetPage auto-start checkbox defaults unchecked, seeds from stored setting, persists
    true/false only on Continue (`TargetPage.commit()`), does not persist on Back/Not now, is
    disabled for non-local URL, and fits the rendered page; TargetPage/Verify auto-start only
    when setting enabled and not on initial auto-opened startup entry, with `Starting…` state
    not `Checking…`; Back/close during start cancels page waiter/callback but leaves app job
    semantics per §4.5; existing render tests/direct wizard tests have null process control (no
    real service/host binary lookup, Start hidden); update/verify `WizardPageRenderTest`
    (sites `:50,152,172,190,303`), `OnboardingNegativePathsMockE2ETest` exact copy assertions
    (`:41,53`), and `PlatformLocaleMigrationWorkflowTest` (`:658,687`) with no host-dependent
    screenshots.
  - Controller/preflight: keep 4-arg `LocalizePipeToolWindowController` constructor and lazy/
    optional injectable gate resolution (no app-service lookup in constructor/init; skip gate
    when autoStart disabled/app service absent in light tests); add unit test for extracted
    background preflight/gate helper if feasible; settings test ensures Models download no EDT
    block (fake checker thread recorder) and Models Remove gate runs off EDT/before delete when
    autoStart enabled (never when disabled); existing mock/real E2E cover tool-window behavior.
    If no extracted helper, add a platform/focused test for gate invocation before checker and
    failure Idle/redacted message.
- Regression gates:
  - `compileKotlin compileTestKotlin compileTestUiKotlin compileTestUiCurrentKotlin`; unit suite
    (record updated vs baseline 607 tests / 83 suites / 6 skipped); `testUi`/`testUiCurrent`
    mock E2E 11/11 each; real E2E `-Pe2eOllama=real` 4/4 per target is **strictly required**
    after the tool-window preflight change and at final gates (operator decision; no waiver —
    if local Ollama/models are unavailable, pause and report as a blocker); existing guard/audit
    scripts unchanged; no new E2E class planned (update counts/config/workflow together if
    added).
  - Plugin verifier (operator-approved scope): `verifyPluginProjectConfiguration` + cached
    2026.1/2026.3.2 verifier only; 2025.3.2, 2026.2, 2026.3 final if distinct, Android Studio
    2026.2.2.1, recommended are explicitly **deferred/unrun** with recorded residual risk (no
    matrix downloads).
  - Hermetic check: run unit/no-mock runs with real local Ollama stopped and verify no process
    spawned/port bound; for mock E2E (where `MockOllamaServer` itself binds 127.0.0.1:11434)
    assert no spawned `ollama` process/descendant exists and the mock still owns the port;
    existing tests unchanged/default off.
- Real local integration smoke (Windows dev machine; visible titled console/IDE per AGENTS §1;
  launch via visible `Start-Process`/script, never sync long block; local Ollama 0.40.7
  executable; no paid calls):
  1. **Stopped-port probe measurement first:** use actual raw-socket probe implementation
     against closed 11434; record raw TCP/raw HTTP latency and result classification; confirm
     `ConnectionRefused` (not timeout) with 3500 ms connect timeout; tune if needed.
  2. Real service/process smoke: start from stopped state, verify owned process + `/api/version`;
     second ensure reuses; Stop terminates owned tree/port free; external `ollama serve` via
     visible runner is detected external and never killed by Stop/exit; close service (dispose)
     kills owned tree/no descendants; `ollamaStopOwnedOnExit=false` attribute leaves external-
     detectable process alive on dispose (then manually stop it); custom port/env test; verify
     no visible console window flash and bounded logs.
  3. Visible IDE/RunIDE smoke: Settings and Onboarding Start buttons; auto-start off → passive
     open/refresh/Test? (Test with autoStart off should not spawn and fail unreachable as before);
     auto-start on → Translation/Settings Test starts daemon in background with progress/status,
     no EDT freeze; Stop only owned; close IDE stops owned, external unaffected; custom local
     port; Models download after auto-start; if any real model pull/load is used, obey AGENTS §3
     (one model in VRAM at a time, unload `keep_alive: 0`, verify `/api/ps` empty afterward).
  4. Cross-platform: locator/probe pure tests; Linux process-runner smoke in Docker (`lp-xtest2`)
     with stub executable if available; macOS remains untested (record residual risk; paths/docs
     verified only from docs/Phase 0 assumptions).

## 6. Phases, estimates, and pauses

**⏸️ Pause 0 — operator approval.** Plan only; no code edits until operator approves Phase 0.
All planning questions are resolved by operator Q&A: autoStart off by default + included in
onboarding (checkbox under Local on Prerequisites, committed on Continue); no Start button in
tool window V1; owned process kept on endpoint change with Stop visible; manual Start uses
displayed URL/path without Apply; stop-owned-on-exit ON default; cancellation leaves background
start running while explicit Stop cancels/kills; onboarding `notAnswering` copy updated with
exact E2E assertion/snapshot updates; Models Remove auto-starts before delete when enabled;
real E2E 4/4 per target strictly required (pause/report blocker if environment unavailable, no
waiver); verifier scope cached 2026.1/2026.3.2 + project-config only with other targets deferred;
branch `feature/local-ollama-management` from current HEAD `75362212`. Remaining gate is only
the operator's go-ahead to start Phase 0.

### Phase 0 — Compatibility, probe timing, and behavior spike (1–1.5 days) ⏸️
1. Build a small real raw-socket probe spike and measure closed-loopback behavior on Windows
   (raw TCP + raw HTTP GET on same socket): confirm refusal ~2 s is classified
   `ConnectionRefused` with connect timeout >= 3.5 s, and headers-then-stall/slow chunked/
   oversized/non-200 classify `ListeningUnrecognized` within absolute deadline; record exact
   exception mapping/latency and update constants if needed. (Do not leave probe code except as
   planned core; no changes outside feature branch.)
2. Real Ollama 0.40.7 visible-console spike: verify `ollama.exe serve` direct spawn,
   `OLLAMA_HOST` exact syntax/binding/probe for `127.0.0.1`, `localhost`, optional `[::1]`,
   custom port; decide supported host set (fallback: only `127.0.0.1` managed; others NotManaged
   with docs/tests); verify early exit/bind collision, process tree/descendants, stop/force
   cleanup, output behavior, no console flash, `/api/ps`; confirm Windows standard binary paths
   only (macOS/Linux paths remain docs/Docker-stub assumptions recorded as unverified). Stop
   Ollama and verify port free afterward.
3. Verify app dispose/settings-read behavior with a tiny platform/service test if feasible;
   confirm light-test construction pitfalls and test seam list; verify settings/TargetPage copy
   assertions and baseline tests; record spike note (`eval/reports` or plan addendum).
4. ⏸️ Go/no-go to operator if probe timing/loopback formats/process tree behavior require scope
   or default changes.

### Phase 1 — Core classes, process service, settings storage (2.5–3.5 days)
- Implement endpoint parser/host verification per Phase 0, binary locator, raw-socket two-step
  probe, runner/tree cleanup, process service/state machine/concurrency/cancellation/disposal/
  listener/log ring, operation gate; add 3 settings keys/getters/setters (pure state only);
  settings snapshot plumbing.
- Unit tests for all core/service/gate/settings cases in §5.1; run unit suite + compile; fix
  failures. No UI integration yet; real process tests only via explicit smoke/fakes.

### Phase 2 — UI controls and product integration (2–3 days)
- Settings Connection UI/status/buttons/listeners/probe/debounce/no-EDT-IO/seams; Settings Test
  gate; update existing light tests with fake overrides; render/layout screenshots.
- Models panel background version-check/gate refactor (no EDT blocking) and reload on state.
- Onboarding baseUrl seeding, injected process control, TargetPage Start button/auto-start/
  checkbox/starting status, Verify/Models gates, updated `notAnswering` copy + negative E2E
  assertions/snapshots, new bundle keys; tests/render updates.
- Tool-window preflight background refactor + gate; failure messages; coordinate with MCP plan.
- Both-target compile + unit tests + targeted UI tests; no real process launched in tests.

### Phase 3 — Verification, real smoke, docs, review (2–3 days)
- Full gates per §5: unit suite, both-target compile, mock E2E 11/11 per target + real 4/4 per
  target **strictly required** (pause/report blocker if local Ollama/models unavailable; no
  waiver), cached-verifier scope per operator decision; visible-console real Windows smoke with
  Ollama stopped then started/stopped/ownership/dispose/no-descendants/IDE exit; editions where
  feasible; verify default-off no-spawn.
- Write report `eval/reports/local_ollama_process_management_YYYY-MM-DD.md` with commands,
  measurements, evidence, limits/residual risks (macOS untested, crash orphan behavior).
- Docs README/doc/changeNotes (approved wording); independent implementation review (non-Kimi);
  fold findings; rerun affected gates.
- ⏸️ Merge/push gate: present evidence; no commit/push beyond feature branch unless authorized;
  if pushed, hosted `UI E2E Tests` must be green on both targets; update CI report if facts
  change.

**Total estimate: ~7.5–11 working days (~2 weeks).** Minimal slice (core service + Settings
start/stop + auto-start on tool-window translate, without onboarding button, models/download
integration, or full Windows tree/stopped-port validation) ≈ 4–6 days, but would omit key
first-run/Models paths and the review-required robustness.

## 7. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Windows stopped-port refusal latency misclassified as timeout (Review 1 P0) | Stopped Ollama never starts | Two-step raw TCP connect with >= 3.5 s timeout (measured ~2.04 s); explicit exception mapping; await-loop handles not-ready; Phase 0 real measurement first; visible Checking/Starting status; tests/smoke. |
| Spawning/killing wrong process or external Ollama | User daemon killed/port conflict | Probe-first; only all-refused spawns; ownership solely live handle; Stop/exit only owned tree; ownership decoupled from endpoint with Stop always visible; never PID lookup/kill; tests fakes + real smoke. |
| Descendant runners/orphans survive stop/dispose | VRAM held/leftover processes | Capture/kill descendants via `ProcessHandle.descendants()` in bounded tree termination; real smoke asserts no descendants and `/api/ps` empty; no wrapper shells; no persistent PID adoption. |
| EDT blocking in Settings Models/Start/status/Onboarding | Frozen UI | Background-only service/locator/probe/version checks; refactor `downloadFamily` version check + gate into task; add Remove gate inside existing background `removeFamily` task; tool-window preflight moved to background; UI renders cached snapshot; no sync FS/network on EDT; cancellation/bounds. |
| Default auto-start surprises/tests spawn real Ollama | Resource use/nondeterministic E2E | Default off; explicit buttons; E2E mocks answer/when stopped default off; hermetic no-spawn check with Ollama stopped; light tests fake/null-safe no service resolution. |
| Endpoint/OS bind differences (`localhost`/IPv6/127.x, env syntax) | Start appears to fail/wrong interface | Whitelist verified hosts only (guaranteed `127.0.0.1`; localhost/::1 only after Phase 0); single `ollamaHostEnv` source; reject `0.0.0.0`/arbitrary hosts; explicit creation of supported set/fallback; unit tests. |
| Unrecognized/other service on port | Spawn conflict or bad assumptions | Two-step probe: any TCP accept without valid Ollama version is `ListeningUnrecognized`, not spawn-safe; actionable failure; no kill. |
| In-flight concurrency races (double start/stop/dispose/cancel/multi-IDE) | Duplicate daemons, stuck UI, orphan | Single mutex/job, serialized endpoint switches, waiter-independent cancellation, Stop cancels pending start, disposed guards/cleanup, early-exit re-probe adopts winner external; tests all races. |
| Settings/UI layout/test resolution regressions | Light tests throw/host-dependent screenshots | Null-safe overrides/fakes in all existing light tests; production service resolved only at production entry points; update render tests/screenshots; preserve copy/keys; E2E mock/real. |
| Stop-on-exit policy ignored/reads fail | Unexpected kill or orphan | Direct settings read at dispose primary, cached-at-launch fallback; setters never resolve app services; tests toggle-off without query/plain JUnit; bounded shutdown; crash residual documented. |
| Manual Start unsaved URL confusion | Owned daemon on endpoint other panels don't probe | Explicit override contract; snapshot reports owned endpoint; Stop always enabled; Start switches old owned; docs/UI show owned endpoint; tests. |
| Preflight background refactor changes UI timing | Existing translation tests fail | Preserve messages/cancel/progress/write-only; run unit + mock 11/11 + real 4/4; coordinate MCP plan; fix without weakening gates. |
| Path security/Windows quotes | Arbitrary execution or confusing failures | Direct executable with fixed `serve` arg; absolute regular executable; reject configured quotes/relative; strip quotes only for PATH entries; no shell; redact errors/logs. |
| Verifier matrix downloads/macOS untested | Incomplete evidence | Operator-approved scope: cached 2026.1/2026.3.2 + project-config only; other configured targets (2025.3.2, 2026.2, 2026.3 final if distinct, Android Studio 2026.2.2.1, recommended) explicitly deferred/unrun with residual risk recorded; no claims for unrun targets. |
| IDE crash/force-kill leaves owned Ollama running (R8) | Next session treats it external and won't stop | Explicit documented residual; no persistent PID adoption; next session stop only via user/Ollama/OS; risk docs/troubleshooting. |
| Stale README/provider/copy claims | Confusing docs/E2E mismatch | Update `notAnswering` copy to mention Start Ollama **and** update negative E2E assertions/render snapshots in the same change; fix README stale provider/model setup lines (`:12,42,47,49,58,72`) and add process management docs; changeNotes approval. |

## 8. Review log

- **Review 1** — model `opencode-go/deepseek-v4.1-flash:max`; report:
  `eval/reports/local-ollama_process_plan_review1_flash_max_2026-12-27.md`; verdict: **NEEDS
  WORK** (1 P0, 6 P1, 11 P2, 5 P3). Folded into this revision:
  - F1 P0 stopped-loopback Windows latency: two-step raw TCP probe with >= 3.5 s connect timeout,
    explicit exception mapping, Phase 0 real measurement, visible Checking/Starting states.
  - F2 P1 `spawnHost`/`OLLAMA_HOST` duplication: single `bindHost` + `ollamaHostEnv` built in
    endpoint; tests.
  - F3 P1 ownership when endpoint changes/remote: ownership decoupled, `ownedEndpointBaseUrl`
    in snapshot, Stop enabled whenever owned, UI shows old endpoint, tests remote/A→B.
  - F4 P1 descendant cleanup: ProcessHandle descendants tree termination in stop/dispose/timeout;
    fake/real smoke `/api/ps`/no orphans; platform destroy semantics documented.
  - F5 P1 light-test service resolution: production injection only, null-safe overrides,
    explicit fake overrides enumerated for all existing light tests, WizardSession default null.
  - F6 P1 Models `downloadFamily` sync EDT version check/gate: move both into background task;
    tests/no EDT blocking.
  - F7 P1 probe classification open decision: two-step raw TCP + HTTP results/mapping finalized.
  - F8 P2 onboarding page-entry ambiguity: explicitly allowed user navigation triggers; show
    Starting Ollama…; tests.
  - F9 P2 stop-policy cache: direct settings read at dispose primary, cached fallback/setter
    update; toggle-off test.
  - F10 P2 concurrency races: single-job/waiter cancellation continues, Stop cancels pending
    start, dispose during start, endpoint-switch serialization; tests.
  - F11 P2 manual Start override: explicit contract, owned endpoint display, switching rule,
    tests.
  - F12 P2 probe security: NO_PROXY, Redirect.NEVER, HTTP/1.1, 16 KiB body cap, timeouts, no
    auth headers; tests.
  - F13 P2 WizardSession baseUrl: seeded from stored settings; custom port tests.
  - F14 P2 binary lookup on EDT: background locator cached in snapshot; tests.
  - F15 P2 multi-IDE race: re-probe after early exit/bind fail and adopt external winner;
    tests.
  - F16 P2 loopback host whitelist: only verified hosts; 127.0.0.0/8 removed; fallback rule.
  - F17 P2 Windows quotes: reject quoted configured path with clear message; strip quotes for
    PATH entries; tests.
  - F18 P2 verification gaps: added stopped-port real probe, tree cleanup, dispose/cancel/stop
    races, policy toggle, manual override, cross-instance, light-test resolution, no-EDT checks.
  - F19 P3 line refs corrected (seams 49-53, checker line ranges, ModelDownloader 115/120/189,
    VerifyPage 686/717, render test 15, control-name seam note).
  - F20 P3 baseline recorded as 607 tests / 83 suites / 6 skipped.
  - F21 P3 AGENTS §1/§3: explicit visible-console staging for builds/E2E/smoke and VRAM unload/
    `/api/ps` for any local model smoke.
  - F22 P3 crash residual documented in risks/docs.
  - F23 P3 onboarding copy kept for E2E stability; stale README provider text corrected in docs
    scope.
- **Review 2** — model `opencode-go/deepseek-v4.1-flash:max`; report:
  `eval/reports/local-ollama_process_plan_review2_flash_max_2026-12-27.md`; verdict: **SOUND WITH
  MINOR NOTES** (no P0/P1; 3 P2 + 6 P3). Folded into this final revision:
  - R2-1 body-read timeout: step 2 replaced with raw Socket HTTP/1.1 GET on the same connected
    socket, SO_TIMEOUT + absolute wall-clock HTTP deadline, bounded headers/body, raw framing
    parser (Content-Length/chunked/close), cancellation closes socket; stall/slow-chunk tests.
  - R2-2 setter/policy cache: settings setters are pure state mutations with no service lookup;
    dispose reads settings directly primary with cached-at-launch fallback; plain JUnit/light
    test coverage.
  - R2-3 status precedence: owned process status always wins (including owned endpoint/both URLs);
    Remote endpoint message only when no owned process; remote+owned/owned-A+external-B tests.
  - R2-4 startup auto-open: initial page entry of startup auto-opened wizard disables auto-start
    (`allowAutoStart=false`); explicit navigation/actions still allow; resumed TARGET/VERIFY
    test.
  - R2-5 light-test/seam inventory: added `SettingsTestTranslationModelResolutionTest` and
    additional `WizardPageRenderTest` sites; skipped gate when autoStart false without app
    service; controller keeps 4-arg constructor with lazy/optional injection; Remove gate test.
  - R2-6 Models Remove/delete: Review 2 folded as non-trigger; **superseded by operator decision
    (2026-12-27):** Remove/delete now auto-starts before delete when auto-start is enabled and
    endpoint local, gated inside the existing background `removeFamily` task before the
    `deleteModel` loop; tests cover enabled/disabled/failure paths.
  - R2-7 verification overreach: port-unbound check scoped to unit/no-mock with Ollama stopped;
    mock E2E checks no spawned `ollama` process/descendant; Phase 0 binary paths scoped to
    Windows with macOS/Linux recorded unverified.
  - R2-8 page-leave guard: `WizardPage.onLeave()`/generation guard cancels page waiter/callback
    on Back/close; Back/close during start test.
  - R2-9 UI quote wording corrected to "surrounding quotes are not accepted; remove manually".
  - Minor factual fixes: README stale lines list, installedModelNames range, keep-alive accessor
    lines, render test ranges, WizardPageRenderTest sites, literal `Ollama 0.35.0 answering`.
- Final plan status: reviewed twice; Review 2 minor notes folded; implementation authorization
  pending operator approval and Phase 0 confirmations in §6.
- **Post-review operator Q&A decisions (2026-12-27, incorporated in §1/§3.2/§6):**
  - auto-start off by default but included in onboarding (checkbox under Local on Prerequisites,
    committed on Continue); no tool-window Start button in V1; owned process kept with displayed
    endpoint/Stop on endpoint change; manual Settings Start uses displayed URL/path without Apply.
  - Branch `feature/local-ollama-management` from current HEAD `75362212`.
  - Real E2E 4/4 per target strictly required after preflight change and final (no waiver).
  - Verifier scope: cached 2026.1/2026.3.2 + project-config only; other targets deferred/unrun.
  - Stop-owned-on-exit default ON; cancellation leaves background start running (explicit Stop
    cancels/kills start).
  - Onboarding `notAnswering` copy updated to mention Start Ollama + negative E2E assertion and
    render snapshots updated; Start button shown for unreachable local even if binary missing
    (click yields actionable error) so copy is consistent across hosts/CI.
  - Models Remove/delete is an auto-start trigger (gated before deletion when enabled).
  - Reviews remain substantively valid; changes are product choices on previously reviewed
    points (copy/Start visibility/Remove trigger), not architecture changes.
