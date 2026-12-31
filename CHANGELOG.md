# Changelog

All notable changes to LocalizePipe are documented in this file.

The format is based on Keep a Changelog, and this project adheres to Semantic Versioning.

## [1.0.0] - 2026-12-31

LocalizePipe 1.0.0 is the first release built around a single local-only translation path:
measured per-language model routing, a guided setup flow, platform-aware locale handling, and
opt-in integrations for file ordering, commit checks and local Ollama process management.

### Added

#### Measured model routing and quality guidance

- Per-language model routing backed by a generated routing dataset compiled into the plugin
  (`dsv-95bc0487be8adf33`). The dataset covers 271 languages (270 targets plus the `en` source
  entry), four non-deprecated model families (two measured, two currently unmeasured) plus the
  deprecated 4B family, and 124 supplied language steering directives.
- **Small hybrid** as the default routing mode: picks the better measured model of
  `translategemma:12b` and `index-translate:9b` per language, never escalates to a heavy model,
  groups a batch by concrete model tag and explicitly unloads at batch boundaries so only one
  model needs to be resident at a time.
- **Single model** routing mode (`SPECIFIC` internally) in Settings ▸ Advanced ▸ Routing as an
  explicit single-model override; a manually selected model is never silently replaced or filtered
  out.
- **Extended hybrid** routing definition for `translategemma:27b` and `index-translate:35b`.
  Because the heavy families are currently unmeasured, Extended hybrid is hidden in the wizard and
  Settings, and a stored `EXTENDED_HYBRID` resolves to Small hybrid until heavy measurements exist.
- Per-language quality evidence: severity indicator and read-only evidence dialog showing measured
  harm-rate results, derived tier, knockout reasons, provenance, supplied steering text and
  per-family measurements. Unmeasured values are shown as `not measured`, never as a quality
  verdict; the configured source language is not graded, and language-tag aliases are collapsed so
  duplicate rows do not appear.
- Quality defaults: languages whose best measured model is below the quality bar, and unmeasured
  languages, are refused by default with an actionable explanation. Settings ▸ Advanced ▸ Quality
  provides the explicit opt-in **Allow translating below-bar or unmeasured languages** override.
- Model plan presentation in the tool window: a three-level plan tree ordered cheapest model first
  shows how rows will be routed before and during translation.
- Model catalog and installed-model improvements: families carry separate display tags and
  upstream install references; installed models are detected from real Ollama tags including
  `-opt` variants and Hugging Face pull names; equal-quality ties prefer the smaller family;
  locally tuned Modelfile placement/context/thread profiles are detected and used; the evidence
  dialog exposes the machine's current tuning profile.
- Safe heavy-model fallback: when an attempted load fails with a captured GPU allocation failure
  before any streamed output, translation retries once with every layer on the CPU (unless the
  runtime mode is already CPU-only).
- Generated prompt templates and supplied language steering are delivered with the request's
  model family, including suppression of reasoning output for models that require `think: false`.

#### Guided onboarding, redesigned Settings and model management

- First-run **LocalizePipe setup** wizard with nine pages: Welcome, Prerequisites, Mode, Models,
  Verify, Languages, Files, Context and Done. It opens automatically once per IDE installation on
  first tool-window use, resumes at the next incomplete page, and can be reopened from the tool
  window. **Not now** closes it only after a confirmation that explains setup remains incomplete.
- **Prerequisites** page with Ollama detection, the enforced Ollama **0.35.0** minimum version
  check, OS-specific install instructions (Windows, Linux, macOS and other), copyable URL/command
  with confirmation, **Check again**, and a disabled Remote option marked as available in a later
  version.
- Hardware advice from actual RAM and free-disk probes: requirements are shown as advice with the
  measured numbers and consequences, never as a hard lock. Switching modes re-evaluates the
  requirement line.
- **Models** page and redesigned Settings Models panel: models grouped by required for the current
  mode, optional for Extended hybrid, and other installed Ollama models; per-row states for
  installed, not installed, waiting, downloading, stalled and failed; **Download**,
  **Download all**, **Cancel**, **Try again**, **Remove** and **Download missing** actions;
  Hugging Face install references shown when the pull reference differs from the friendly tag;
  removal deletes every installed spelling of a family after confirmation; switching modes never
  starts or stops a download.
- **Verify** page that runs a real translation through the translation pipeline using the smallest
  installed model into the first chosen target language, with timeout/retry/temperature settings,
  cancellation, sanity checks that reject echoes of the source and reasoning output, and an
  explicit pass/fail result.
- **Languages** page searching the complete language catalogue; project source language and target
  selection are persisted immediately, un-ticking removes a target, and the existing saved source
  and targets are restored when moving back and forth.
- **Files** and **Context** pages documenting `localizepipe-settings.json`,
  `localizepipe-source-hashes.json` and helpful `localizePipeContext` examples.
- Redesigned Settings split into **Project-specific** and **Plugin-wide** scopes: project source
  language, languages, steering provenance and scanning settings are separate from plugin-wide
  models, machine line, test translation, routing, generation, quality and connection settings.
- Model plan/test tooling improvements: Settings Test translation resolves installed models and
  the source locale entered in the dialog; the tool window exposes an empty state when no output
  exists, **Open setup** when a required model is missing, and **Finish setup** while setup is
  incomplete.
- First-run Hugging Face removal notice: users who had `HUGGING_FACE` stored are migrated to
  `OLLAMA` once and shown an apology/notice with a link to open an issue.

#### Language setup, steering and recommendations

- **Language recommendations** panel in Add Language and Language Settings for Montenegrin (`cnr`)
  and multi-alphabet/script languages, including recommended override tags, informational notes,
  warnings, and one-click application without overwriting existing custom instructions.
- Centralized locale display names covering ISO 639-3 and other non-JDK codes (for example
  Montenegrin, Serbian/Montenegro, script variants) so searching and labels are consistent across
  dialogs and Settings.
- Explicit language steering **Append** / **Overwrite** modes:
  - read-only **Shipped language steering** area with provenance;
  - one exclusive mode choice;
  - overwrite warnings when custom text would replace shipped steering, and duplicate notes when
    appended text matches shipped steering;
  - Mode column in the language table, atomic persistence of instructions, provenance and mode
    across multi-root merge/reload/selection, and legacy custom instructions loaded as Overwrite;
  - one shared measured-directive resolver used by both translation and the dialog, including
    per-language overrides and model-specific steering when present.

#### Platform locale identity and safe migration

- Frozen platform locale registry and generated tables covering Android resource qualifiers and
  Compose Multiplatform qualifiers, with pinned evidence from IANA, AOSP, CLDR, Android and
  Compose authorities. The registry classifies canonical, legacy, alternate and arbitrary tags,
  including supported Android profiles `ANDROID_API_21`/`ANDROID_API_36` and Compose profiles
  `COMPOSE_1_9`/`COMPOSE_1_10`.
- Project locale profile resolution from Gradle metadata (single distinct Android `minSdk` or
  Compose plugin version), failing closed when the profile cannot be determined. Existing
  syntax-valid folders remain readable/translatable without destructive changes; creation,
  migration and readiness require a known profile.
- Canonical locale folder creation and bindings for newly created folders, exact-spelling folder
  resolution (no substituting a differently spelled canonical qualifier), and root/kind/profile
  scoped row identity, settings and source-change metadata.
- Root-scoped persistence schema v2 for `localizepipe-settings.json` and
  `localizepipe-source-hashes.json` with atomic temp writes, strict fail-closed legacy parsing,
  ambiguity detection across sibling resource roots, and preservation of existing internal keys,
  hashes and steering unless explicitly edited.
- Explicit locale migration preview and journaled execution
  (`WRITE_BINDING` → `RENAME_FOLDER` → `VERIFY` → `DONE`) with crash recovery, source/preserved
  binding guards, group identity checks and fingerprint verification. Migrations never rename,
  merge or delete folders automatically; conflicts expose explicit rebind/remove repair actions.
- Locale readiness/conflict banner and per-row diagnostics scoped to the actual
  root/kind/profile/qualifier, including warnings for runtime-unverified/Play-unverified
  qualifiers and blocking issues for malformed, unbound, duplicate or conflicting folders.

#### Translation file workflows and integrations

- **Source-order sync for translated XML** (opt-in, default off, Settings ▸ Advanced ▸ Translation
  files): keeps localized top-level `<string>` blocks in the same order as the base
  `values/strings.xml` while preserving XML declaration, BOM, root attributes, indentation,
  entities, CDATA, inline markup, comments/trivia and non-string resources. Extra localized keys
  remain after source-ordered keys; malformed sources or duplicate keys return explicit failures
  and the normal upsert result is written as fallback.
- **Sync all translation files now**: one-shot pass over Android and Compose resources with
  progress, summary, cancellation and per-file errors; malformed or duplicate sources are skipped
  with an error and those targets are left untouched.
- **Commit translation pre-flight** (opt-in, default off, Settings ▸ Advanced ▸ Translation files
  and a native VCS check-in panel): per-commit checkbox **Run LocalizePipe translation pre-flight**
  (initially unchecked and reset after every commit attempt), whole-project scan for missing,
  source-changed, identical-to-base or blocking locale issues, disabled-language filtering and
  ignored non-blocking warnings, indexing/dumb-mode guard, and a review dialog listing findings
  with **Commit Anyway** and **Cancel**.
- **Ollama model keep-alive** (opt-in, default off, Settings ▸ Advanced ▸ Connection): checkbox
  **Keep model loaded after translation** and minutes spinner (1–1440, default 5, disabled while
  off). When enabled, requests carry `keep_alive` seconds and automatic batch-boundary/cancellation
  unloads are skipped; when disabled, existing explicit unloads remain unchanged.
- **Local Ollama process management**:
  - managed endpoints are literal loopback HTTP endpoints with an explicit port
    (`http://127.0.0.1:<port>` or `http://[::1]:<port>`); remote hosts, HTTPS, hostnames and
    endpoints with credentials/query/fragment are not process-managed;
  - opt-in auto-start (default off): Settings checkbox **Start installed Ollama automatically when
    needed**, onboarding checkbox **Start Ollama automatically when LocalizePipe needs it**; applies
    to user-initiated operations: tool-window translation, Settings Test, model Download/Remove,
    and onboarding target check/verify/download; passive refreshes never start it;
  - optional **Ollama executable** absolute path (blank auto-detects PATH and standard install
    locations; quoted paths and Windows `.cmd`/`.bat` wrappers are rejected with actionable text);
  - **Stop LocalizePipe-started Ollama when the IDE exits** (default on) applies only to a live
    process owned by the current IDE session;
  - **Start Ollama** / **Stop Ollama** buttons act using the displayed URL and path without Apply;
    Start is available for local endpoints when no process answers (including a missing
    executable), with status for stopped/checking/starting/external/owned/stopping/error states;
  - probe-first ownership: an already-answering daemon is always treated as external and is never
    spawned over, stopped or signalled; starts are single-flight per endpoint and executable
    override, run in the background independent of caller cancellation, and Stop terminates an
    owned process and descendant tree (graceful then bounded force-kill);
  - onboarding Prerequisites offers the same opt-in auto-start checkbox (committed on Continue),
    shows **Start Ollama** when the local endpoint does not answer, keeps install guidance visible
    on failure, and suppresses auto-start during startup auto-open first entry;
  - process-management errors and status messages redact credentials/query/fragment values, and
    missing-executable failures retain install guidance.

#### Evaluation, testing and CI

- Committed evaluation infrastructure and evidence under `eval/`: v3 harm-rate dataset and
  steering data, generator/checker scripts, routing contract and coverage gates, reproduce script,
  small-hybrid resettlement evidence, platform locale reference artifacts (`eval/reference/`),
  plans and implementation reports.
- Dual-IDE UI end-to-end suite:
  - IDEA **2026.1** (`testUi`, Java 21) and **2026.3.2** (`testUiCurrent`, Java 25) targets with a
    shared harness in `src/testUiShared` and per-target `TargetIdeAdapter`s;
  - selectable **mock** (default, deterministic loopback `MockOllamaServer` with staged NDJSON
    streaming and failure controls) and **real** (`-Pe2eOllama=real`, real Ollama daemon, no mock
    contract testcase) modes;
  - mock suite covers onboarding, negative paths, Settings persistence/failure, tool-window
    actions/cancellation and local Ollama process lifecycle (12 testcases including mock
    contract); real mode runs the four shared scenarios (onboarding, Settings test/reopen,
    tool-window translation and plugin startup smoke);
  - screenshot evidence, OCR audit, XML/freshness/screenshot guards and raw IDE-log audits.
- Hosted GitHub Actions workflows:
  - `ui-tests.yml` running both dual-IDE E2E targets on `ubuntu-latest` with Linux display tooling;
  - `ollama-cross-platform.yml` running Ollama unit/settings/onboarding suites plus
    `OllamaPlatformProcessSmokeTest` on `ubuntu-latest`, `windows-latest` and `macos-26` Arm64;
  - `ollama-real-binary.yml` (PR-to-`main` and manual dispatch only) installing the pinned
    official Ollama 0.40.7 binary with SHA-256 verification and running the real owned-process
    smoke test without downloading models;
  - job-level concurrency serializes the shared `macos-26` Arm64 jobs; push-triggered CI runs only
    on `main`, while PRs run each workflow once.
- Documentation: updated `README.md` for local-only Ollama setup and process management; added
  `doc/OLLAMA_PROCESS_MANAGEMENT.md` and `doc/OLLAMA_35B_PROFILE.md`.

### Changed

- **Local-only provider model:** Hugging Face is removed as a translation provider. The provider
  selector, Hugging Face base URL, model and token fields are gone; LocalizePipe translates with
  Ollama only. Existing stored `HUGGING_FACE` settings migrate to `OLLAMA` once with a user notice.
- **Default routing mode** is Small hybrid (`translategemma:12b` + `index-translate:9b`); the
  previous single-model setup becomes the Single model override in Advanced ▸ Routing. Existing
  manually selected models migrate to `SPECIFIC` without changing the selection.
- **Model catalog:** `translategemma:4b` is deprecated (`evaluated = false`) and removed from the
  model selector and default recommendations; a legacy stored 4B selection remains parseable and
  is not silently replaced. Index-Translate installs via its Hugging Face pull reference
  (`hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M` for 9B), not a non-existent registry tag.
- **Quality scale:** routing and severity use the lower-is-better `harmRate` contract with
  language-failure/script/placeholder knockouts and the v3 shipping dataset (`dsv-95bc0487be8adf33`)
  instead of the earlier 0–10 score table. The shipping settlement includes the `sc` directive and
  has 514 measured small-family cells; heavy families remain unmeasured by decision.
- **Platform locale resolution:** locale qualifiers are canonicalized against the frozen platform
  registry rather than guessed from Java locale tags; project-specific settings and source hashes
  are root-scoped v2 with strict legacy handling.
- **Settings surfaces:** provider and raw model-selection combo boxes are replaced by the grouped
  model inventory/routing choices; machine requirements are advice in the wizard and shown as a
  neutral machine line in Settings; advanced options are grouped under Connection, Generation,
  Quality, Routing and Translation files.
- **Default behavior of new optional features:** source-order sync, commit pre-flight, model
  keep-alive and automatic Ollama start are off by default; stop-owned-on-exit is on by default.

### Fixed

#### Routing and translation

- Fixed the default hybrid translation path being blocked when no single model was configured, and
  fixed Specific-mode feasibility being calculated for the whole catalog instead of the selected
  family.
- Fixed `RED_FLOOR` being reported when a heavier family still reached the quality bar; a floor
  now requires all evaluated families to be measured and none to reach the bar.
- Fixed severity states not reaching production UI paths, installed-preference hiding viable
  models, raw score comparisons overriding knockout/tier rules, and unmeasured single-model
  selections being mislabeled instead of `NOT_MEASURED`.
- Fixed blocked translations reporting no per-row progress and leaving the tool window status at
  `Translating`/busy after a model-gate failure; blocked rows now report progress and reset status.
- Fixed installed-model detection requiring an exact tag, which misreported `-opt` and Hugging Face
  pull tags as not installed and could request a non-existent tag; concrete call tags and
  authoritative install references are used.
- Fixed reliance on Ollama evicting the previous model: explicit `keep_alive: 0` unloads now run
  at every batch boundary and on cancellation, with a single installed-model lookup per plan.
- Fixed prompt delivery so the measured prompt template and display-name labels reach the model,
  and suppressed leaking reasoning output for ChatML models using `think: false`.
- Fixed heavy-model GPU allocation failures failing every row by retrying once on CPU before
  output streaming; locally tuned Modelfile profiles are detected and used first.
- Fixed equal-quality tie-breaking inconsistency between routing and the evidence/exporter path
  (now consistently prefers the smaller family), and derived severity scope from the evaluated,
  non-deprecated catalog.
- Fixed model downloads pulling catalog-only tags for Index-Translate that do not exist upstream;
  pulls now use generated `installReference` values.
- Fixed source-language propagation: a misplaced constructor lambda installed a model unloader
  instead of the source-language provider, causing the tool window, wizard Verify and Settings
  Test to use the wrong source language; parameter order is pinned by tests.
- Fixed Settings Test translation not resolving installed models or the dialog's source locale;
  it now mirrors the wizard/tool-window pipeline.
- Fixed automatic post-translation rescans dropping a failed row's `ERROR` state while the source
  was still missing; failed rows remain visible for retry.
- Fixed explicit toolbar **Rescan** and **Sync all translation files now** reading stale VFS
  content after external edits by refreshing the project base directory before scanning/syncing.

#### Onboarding and Settings

- Fixed the empty state never rendering (table host hid its child and required a blank message),
  and fixed empty-state/Finish setup navigation landing on the wrong page.
- Fixed the Languages page serializing an empty map for selected targets (which dropped new
  languages), failing to remove un-ticked targets, falling back to writing settings beside the
  repository root, using non-atomic moves on Windows, swallowing failed writes, and resetting the
  source/target selections when navigating back.
- Fixed UI pages after render review: missing Models reload leaving empty boxes, machine line
  measuring the wrong volume, mode radios reappearing on the Models page, duplicate disk messages,
  dead layout space, clipped/wrapped labels and install commands, misplaced Target status/button,
  and unrendered verification states.
- Fixed wizard transition/gate defects: ModePage downgrading stored Extended, Verify using a raw
  hand-built request instead of the translation pipeline, Continue gate callbacks not wired,
  failed pull/delete being silent, closing Settings while a download kept writing to a discarded
  page, base-URL field reloading per keystroke, and release-candidate versions passing the Ollama
  floor check.
- Fixed Verify accepting an echo of the source text as a successful translation and ignoring the
  dialog's configured timeout/retries/temperature; Verify now runs the real pipeline, checks
  source echoes, selects the smallest installed model, targets the chosen language, and cancels
  cleanly.
- Fixed onboarding decisions promised by the UI not being persisted immediately, the **Not now**
  flow lacking confirmation and leaving setup incorrectly marked done, and downloads printing a
  measured zero instead of `stalled` when no progress arrives.
- Fixed first-run copy/layout issues: **Open setup** now appears only when a required model is
  missing, setup is represented by one row, wrapped status/button rows are not clipped, and the
  Prerequisites page shows the right OS-specific install line with a working Copy action and
  install guidance retained in failure states.
- Fixed wizard styling/control cleanup: **Not now** button and Skip confirmation replace a stray
  OK, wrapped wizard text, humanized status text, severity shown in the details card, and routing/
  test translation settings corrections.

#### Language steering, locale handling and file workflows

- Fixed recommendation application for instruction-only languages (previously nested under the
  override-tag branch so none could be applied), preserved existing custom instructions, and
  persisted recommended settings atomically when adding a language.
- Fixed language steering round-trip/persistence bugs by using one shared measured-directive
  resolver and storing mode/provenance atomically across multi-root merge, reload, selection and
  edit; blank instructions no longer write a mode, and legacy custom text loads as Overwrite.
- Fixed platform locale defects found in implementation review: newly created canonical folders
  are bound and confirmed before writes; migration preview rejects cross-language renames and
  source/preserved binding conflicts; duplicate/stale/cross-binding and alias collisions are
  refused or scoped to the exact root/kind/profile; strict complete-tag classification prevents
  unsupported qualifiers from colliding; unknown profiles fail closed for creation/migration;
  legacy ambiguous settings and malformed hash files fail closed without mutation.
- Fixed source-order sync edge cases: stale VFS reads before the one-shot sync, malformed/
  duplicate source handling (explicit error with normal upsert fallback), preservation of XML
  formatting/entities/comments/non-string resources, and per-file failure isolation.
- Fixed commit pre-flight checkbox lifecycle: reset in every path (setting off, unchecked, dumb
  mode, cancel/error/commit-anyway), initial unchecked on reused commit dialogs, no panel when
  disabled, and indexing-mode refusal without scanning.

#### Local Ollama process management

- Fixed listener ordering so start-completion listeners are notified before waiting callers are
  released, eliminating a Windows CI listener race.
- Fixed probe-before-locator order so an external daemon that is already answering is reused even
  when no executable is configured/found; Stop still terminates an owned process after a
  cancelled/reused start job.
- Fixed single-flight keying to include the executable override, early-exit/timeout cleanup
  mapping, Start availability after missing-executable errors, and onboarding Start visibility
  for non-answering local endpoints.
- Fixed credential/query/fragment redaction in process-management status/error messages and in
  Verify failure text; fixed Verify Run restoring after a cancelled re-run.

#### Tests, E2E and CI

- Fixed Linux E2E input focus/activation and physical-click races (X11 window focus cycling,
  EWMH/wmctrl activation, posted clicks on newer driver SDK, toolbar layout stabilization, and
  Settings open retry while the modal is still closed).
- Fixed E2E timing and evidence-gate reliability: table double-click retry after layout settle,
  advanced scroll guard, mock stream pacing for cancellation, transient blocked-message race with
  the debounced VFS rescan, and screenshot/log audit scoping with exact platform diagnostic
  tolerances only.
- Fixed build/test infrastructure defects: Starter profiler/Linux `sun.nio.fs` export, raw log
  retention/audit gates, absolute-path registration in the Linux/macOS Ollama installer, and
  workflow duplication by limiting push-triggered CI to `main`.

### Removed

- Hugging Face provider support (request path, provider/base-URL/model/token settings UI and
  fields) — existing stored `HUGGING_FACE` settings are migrated to local Ollama once with a
  notice.
- `translategemma:4b` from selectors, defaults and installation guidance (deprecated and
  unmeasured; legacy stored values remain readable).
- The top-level provider selector and flat model list in Settings, replaced by the Ollama model
  inventory and routing controls.
