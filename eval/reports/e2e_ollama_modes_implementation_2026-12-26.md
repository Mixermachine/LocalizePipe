# Phase 1 Implementation Report — Selectable Mock / Real Ollama E2E Backend

Date: 2026-12-26
Branch: `feature/e2e-ui-testing` (uncommitted working tree; no commit/push performed)
Plan: `eval/plans/2026-12-26-e2e-ollama-modes.md` (operator-approved; status updated in plan)
Predecessor: `eval/reports/e2e_ui_testing_implementation_2026-12-25.md` (historical evidence
unchanged)

## 1. Summary

Phase 1 adds an explicit, mode-selectable Ollama backend to the four real-IDE E2E scenarios:

- **Mock mode (default; property absent):** unchanged 5-testcase suite (4 Starter E2E scenarios +
  1 `MockOllamaServerTest` mock-contract testcase), exact mock assertions and request-record
  assertions preserved.
- **Real mode (`-Pe2eOllama=real`):** 4-testcase suite (mock-contract testcase excluded so the
  mock server never binds port `11434`), strict real canonical assertions plus product semantic
  validators, bounded live preflight/cleanup, isolated outputs and mode-tagged Starter contexts.
- **Authorized production fix:** Settings Test translation now resolves installed models
  (`/api/tags` + `/api/show` profiles) once and passes `installedModelsProvider =
  { installedForTest }` into `LocalAiTranslationService`, matching Onboarding Verify and the
  tool window.
- **Implementation review:** `eval/reports/e2e_ollama_modes_implementation_review_flash_2026-12-26.md`
  — **SOUND WITH MINOR NOTES** (no P0/P1; 6 minor P2 notes recorded/folded/deferred in §8–§9).
- **Verification status:** all four final gates green on frozen code:
  - full unit suite: **606 tests / 83 suites / 0 failures / 0 errors / 6 skipped** (baseline
    603/82/0/0/6 + 3 tests/1 suite new regression test);
  - final mock Gate 2: **2 consecutive runs per target**, all 5/5 testcases, XML guard
    `--mode mock`, 10 screenshots each, zero IDE `SEVERE`/`ERROR`, zero `[e2e]` activation lines;
  - final real Gate 3: **one full run per target**, all 4/4 testcases, XML guard
    `--mode real`, 10 screenshots each, zero IDE `SEVERE`/`ERROR`, zero `[e2e]` activation lines,
    `/api/ps` empty before and after, no model pull/delete, cleanup touched only test-owned tags.

## 2. Mode Design and Commands

- Central parser: `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/E2eOllamaMode.kt`
  reads `localizepipe.e2e.ollama.mode` (`MOCK` default, `REAL`, unknown throws naming valid values).
- Gradle wiring: `build.gradle.kts` reads `providers.gradleProperty("e2eOllama")`, trims/lowercases,
  defaults to `mock`, rejects anything other than `mock`/`real` at configuration time, passes the
  mode system property to `testUi`/`testUiCurrent`, excludes `MockOllamaServerTest` in real mode,
  and redirects JUnit XML/HTML/binary results and screenshots for real mode:
  - XML: `build/test-results/testUiRealOllama/`, `build/test-results/testUiCurrentRealOllama/`
  - HTML: `build/reports/tests/testUiRealOllama/`, `.../testUiCurrentRealOllama/`
  - screenshots: `build/reports/ui-test-screenshots/testUiRealOllama/`, `.../testUiCurrentRealOllama/`
- Default paths/context names are unchanged in mock mode.
- `eval/scripts/run_gradle_visible.bat` was corrected to rebuild its argument list from `%*`
  tails so `=` in `-Pe2eOllama=real` is not split by cmd batch parameter parsing (only the eval
  visible-console helper was changed; production code is untouched by this).

Commands (all via visible console runner; watcher attached immediately after each launch):

```text
# unit suite
powershell -NoProfile -ExecutionPolicy Bypass -File build/tmp/launch_visible_gradle.ps1 \
  e2e_unit_full test --rerun-tasks --console=plain --no-configuration-cache

# final mock runs (default; property absent)
powershell -NoProfile -ExecutionPolicy Bypass -File build/tmp/launch_visible_gradle.ps1 \
  <log> testUi --rerun-tasks --console=plain --no-configuration-cache
powershell -NoProfile -ExecutionPolicy Bypass -File build/tmp/launch_visible_gradle.ps1 \
  <log> testUiCurrent --rerun-tasks --console=plain --no-configuration-cache

# final real runs
powershell -NoProfile -ExecutionPolicy Bypass -File build/tmp/launch_visible_gradle.ps1 \
  e2e_real_261_full3 testUi -Pe2eOllama=real --rerun-tasks --console=plain --no-configuration-cache
powershell -NoProfile -ExecutionPolicy Bypass -File build/tmp/launch_visible_gradle.ps1 \
  e2e_real_263_full3 testUiCurrent -Pe2eOllama=real --rerun-tasks --console=plain --no-configuration-cache

# invalid mode
powershell -NoProfile -ExecutionPolicy Bypass -File build/tmp/launch_visible_gradle.ps1 \
  e2e_invalid_mode2 help -Pe2eOllama=bogus --console=plain --no-configuration-cache
```

Observed invalid-mode failure (log `build/tmp/e2e_invalid_mode2.log`):

```text
Invalid -Pe2eOllama='bogus'; expected 'mock' or 'real'.
BUILD FAILED
```

## 3. Harness, Profile, and Assertion Design

- `E2eOllamaProfile` (`E2eOllamaProfile.kt`) is the shared seam: `MockOllamaProfile` owns
  `MockOllamaServer` and existing exact mock waits/traffic assertions; `RealOllamaProfile` owns
  preflight, canonical+validator assertions, failure-status polling, and cleanup.
- `RealOllamaPreflight.kt` performs bounded HTTP (`HttpClient`, 5 s connect, 10 s request, 30 s
  overall deadline): `/api/version` (parse + `OllamaVersionRequirement.isSupported`),
  `/api/tags` (strict `models` array/name parsing), `/api/ps` (strict empty-loaded check),
  relevant `/api/show` profiles, required family resolution with product matchers
  (`resolveReference`/`effectiveModel`/`tagFor`; HF/alias/`-opt` accepted), hardware gate and
  test-owned tag set. It fails closed on non-2xx/malformed JSON/missing or non-array `models`.
- Hardware gate: `TranslateGemmaSizingGuide.detectTotalSystemRamGb()` and
  `detectAvailableStorageGb()`; RAM gate uses `ModelRouting.feasibility(SMALL_HYBRID, ...)`
  (~8.7 GB), plus explicit free-disk gate against `feasibility.storageGb` (~14.5 GB). Null
  measurements fail closed.
- Real generated-output assertion: canonical map `Settings -> Einstellungen`,
  `Welcome -> Willkommen`, `Save -> Speichern`, `Cancel -> Abbrechen` with minimal normalization
  (trim/collapse whitespace/matching surrounding quotes/one trailing `.`/`!`) plus
  `TranslationSanity.verifies` and `TranslationOutputValidator.validate`; raw, normalized,
  expected, validator results are emitted in `[e2e-real-ollama]` lines. No synonyms are accepted.
- Real failure polling: Prerequisites asserts literal `Ollama <preflight version> answering`
  (never hard-coded 0.35.0); Verify and Settings Test fail fast on failure sentences/statuses;
  ToolWindow polls for visible `Errors`/row `Error` state and includes row/text diagnostics plus
  IDE log tail, and validates all four written XML values.
- Mock contract/helper coverage: `MockOllamaServerTest` remains one `@Test` (5 mock testcases
  total); helper assertions for mode parsing/version/tag/ps parsing/hardware gates/HF-only and
  tuned model resolution/show parsing/cleanup ownership/closed-port preflight are folded into it.
  `MockOllamaServer.kt` behavior was not changed.
- Shared scenario bodies remain shared; only profile lifecycle/assertions/timeouts differ.
- Starter real contexts use the mode token (`...-RealOllama-<target>`), separate from mock
  contexts; mock contexts keep original names.

## 4. Authorized Production Fix (Settings Test Installed-Model Resolution)

File: `src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`
(additional lines on top of the pre-existing uncommitted E2E accessible-name edits):

- Added `internal fun resolveInstalledModelsForTestTranslation(baseUrl)`:
  `OllamaModelAvailabilityChecker.installedModelNames(baseUrl, timeoutSeconds = 5)` +
  `installedModelProfiles(...)` -> `InstalledModels.Known(names, profiles)` (or `Unknown` when
  unreachable).
- `executeTestTranslation` visibility `private -> internal`, optional hardware overrides
  (`freeDiskGbOverride: Long?`, `totalRamGbOverride: Long?`), uses the single resolved
  `installedForTest` for feasibility **and** passes
  `installedModelsProvider = { installedForTest }` into `LocalAiTranslationService`.
- `TestTranslationResult` remains internal for unit assertion access.

Regression test: `src/test/kotlin/de/aarondietz/localizepipe/settings/SettingsTestTranslationModelResolutionTest.kt`
(`BasePlatformTestCase`, ephemeral `HttpServer` on port 0, no port 11434, hardware overrides):

- `testHfPulledModelResolvesToInstalledReferenceWithoutBaseAlias` — stub tags contain
  `translategemma:12b` + `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M` only; asserts one
  prompt `/api/generate` and one unload use exactly the HF reference, profiles requested via
  `/api/show`.
- `testTunedVariantWinsWhenProfilesMarkItTuned` — base + `index-translate:9b-opt` tuned profile;
  asserts generation uses `index-translate:9b-opt`.
- `testUnreachableTagsResolvesUnknownWithoutShowLookup` — closed port returns `Unknown`.

Red/green proof (artifacts under `eval/reports/e2e_artifacts_2026-12-26/unit_red_proof/` and
`unit_green_proof/`): temporarily replacing the provider with `InstalledModels.Unknown` produced
2 failures (`expected index-translate:9b-opt but was index-translate:9b`, `expected HF pull tag
but was index-translate:9b`); restoring the fix produced 3/3 pass. Full unit suite then passed
606/83/0/0/6 (`unit_full/gradle.log`, `unit_full/summary.txt`, regression XML).

## 5. Gate Results

Chronology note (review P2 #2): final source was frozen at 07:58:54 local; final Gate 3 real runs
were executed first (`real_263_run1`, `real_261_run1`), followed by the final Gate 2 mock runs
(`mock_261_run1`/`2`, `mock_263_run1`/`2`), all on the same frozen source. Sections below keep
the plan's gate numbering (Gate 1, 2, 3, 4), not execution chronology; both final snapshot sets
were copied immediately after their runs.

### Gate 1 — Build, static checks, helper/guard checks

- Both target source sets compile (`compileTestUiKotlin compileTestUiCurrentKotlin`: BUILD
  SUCCESSFUL).
- Invalid `-Pe2eOllama=bogus` fails configuration with the clear message above.
- XML guard validation transcript updated with mode-aware positives/negatives:
  `eval/reports/e2e_xml_guard_validation.txt` — mock 5/5 pass (`--mode mock` and default),
  real 4/4 pass (`--mode real`); mock XML fails as real (unexpected mock testcase, found 5 vs 4),
  real XML fails as mock (missing mock testcase, found 4 vs 5), invalid mode, missing directory,
  injected `<failure>`, and missing real testcase all return rc=1.
- Regression red/green proof and full unit suite as in §4.

### Gate 2 — Final mock regression (frozen code; port `11434` free)

| Snapshot | Task | Gradle result | XML / guard | Screenshots | IDE audit |
| --- | --- | --- | --- | --- | --- |
| `mock_261_run1` | `testUi` (2026.1) | 7m 33s | 5 tests, guard `--mode mock` pass | 10 | SEVERE=0, ERROR=0, `[e2e]`=0; benign `click_unsuccessful=1` per context (known 261 WARN) |
| `mock_261_run2` | `testUi` (2026.1) | 7m 12s | 5 tests, guard `--mode mock` pass | 10 | same |
| `mock_263_run1` | `testUiCurrent` (2026.3.2) | 6m 59s | 5 tests, guard `--mode mock` pass | 10 | SEVERE=0, ERROR=0, `[e2e]`=0, `click_unsuccessful=0` |
| `mock_263_run2` | `testUiCurrent` (2026.3.2) | 6m 41s | 5 tests, guard `--mode mock` pass | 10 | same |

Mock fresh-config evidence: every mock testcase emits
`[e2e-mock-ollama] fresh config appSettingsPresent=false onboardingPresent=false productDefaultTimeoutSeconds=45 ...`
(4 occurrences per run in suite-level `<system-out>`; retained in each snapshot's
`system_out_diagnostics.txt`). No real preflight/cleanup runs in mock mode; mock starts only if
port `11434` is free (BIND fail-fast). Mock assertions were not weakened.

### Gate 3 — Final real-mode verification (local Ollama, visible console, isolated)

Environment: local Ollama `0.40.7` at `http://127.0.0.1:11434`; hardware probe printed RAM=31 GB
(manual OS probe ~30.6 GB), free disk 85 GB at preflight (manual ~82.4–86 GB); required RAM~8.7 GB,
required disk~14.5 GB (chosen rule: RAM per `ModelRouting.feasibility` + explicit free-disk gate
against `feasibility.storageGb`). Tags available: `translategemma:12b`, `translategemma:12b-opt`,
`translategemma:27b`, `index-translate:9b`, `index-translate:9b-opt`, `index-translate:35b`,
`index-translate:35b-opt`, HF 9B, HF 35B. Required families resolved to installed tuned variants:
`translategemma-12b -> translategemma:12b-opt`, `index-translate-9b -> index-translate:9b-opt`;
Settings-Test reference `settingsTestTag=index-translate:9b-opt`.

| Snapshot | Task | Gradle result | XML / guard | Screenshots | IDE audit |
| --- | --- | --- | --- | --- | --- |
| `real_261_run1` | `testUi -Pe2eOllama=real` | 8m 34s | 4 tests, guard `--mode real` pass | 10 | SEVERE=0, ERROR=0, `[e2e]`=0; benign `click_unsuccessful=1`; `/api/ps` before/after empty |
| `real_263_run1` | `testUiCurrent -Pe2eOllama=real` | 8m 4s | 4 tests, guard `--mode real` pass | 10 | SEVERE=0, ERROR=0, `[e2e]`=0, `click_unsuccessful=0`; `/api/ps` before/after empty |

Per-test real facts (both targets):

- **Prerequisites:** wait matched literal `Ollama 0.40.7 answering` from preflight version
  `0.40.7`; no hard-coded 0.35.0 in real mode.
- **Onboarding Verify:** raw/normalized `Einstellungen`, expected `Einstellungen`, sanity=true,
  validatorValid=true. OCR of `verify-passed.png` shows
  `Into German, answered in 16 s: Einstellungen`.
- **Models page:** observed states `[installed · from Hugging Face, installed]` (two required
  families, no required family missing).
- **Settings Test:** raw/normalized `Einstellungen`, expected `Einstellungen`, sanity=true,
  validatorValid=true; resolved `settingsTestTag=index-translate:9b-opt`; no base alias required.
  Screenshot OCR confirms `Test translation Test succeeded` on both targets.
- **Tool window:** XML values for all four keys validated:
  `Welcome -> Willkommen`, `Save -> Speichern`, `Cancel -> Abbrechen`,
  `Settings -> Einstellungen` (raw = normalized = expected, sanity=true, validatorValid=true on
  both targets). Post-translation rescan settled (`Strings: 0 | Locale rows: 0`, Status Idle);
  screenshot OCR shows `index-translate:9b-opt - Done 4 row(s)` and no untranslated strings.
  Sentinel `Lokalisierung`, source bytes, settings schema, and source hashes assertions remain in
  the shared scenario.
- **Cleanup:** each real test recorded `psBefore=[]`, `loadedBefore=[]`, `unloaded=[]`,
  `loadedAfter=[]`, `failures=[]`; test-owned set =
  `[hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M, index-translate:9b, index-translate:9b-opt,
  translategemma:12b, translategemma:12b-opt]`; 27B/35B and other models excluded and untouched;
  no pull/delete calls.
- **Timeout seeding:** every real test wrote `options/localizepipe.xml` with
  `timeoutSeconds=300` before IDE launch (4 seeded lines per snapshot) and deleted it in
  `finally`; after runs no `localizepipe*.xml` remains under any `*RealOllama*` context.
  Retry count default `1`; derived waits: single-row `630 s`, tool-window row `930 s` ×4 =
  `3720 s`; post-rescan settle `90 s`. See `seed_timeout_proof.txt` in each real snapshot.
  No timeout occurred.

### Evidence route

- Real tasks set `testLogging.showStandardStreams = true`, so `[e2e-real-ollama]` lines are
  present both in the visible Gradle console log and in retained suite-level JUnit `<system-out>`;
  snapshots retain the raw XML plus an extracted `system_out_diagnostics.txt` and decoded
  `gradle.log`.
- Mock tasks keep existing output paths; suite-level `<system-out>` retains mock markers and
  fresh-config lines; `check_ui_test_results.js` validates `<failure>/<error>/<skipped>` and
  exact testcase manifests.
- Screenshot audit: `eval/reports/e2e_ollama_modes_screenshot_audit.txt` records 10 cropped PNGs
  per final snapshot (60 total; dialog crops 618×555 / 996×741 etc., full-frame 1534×910 or
  1536×912), plus OCR spot checks for real verify/settings/post-translation screens.
- IDE log audit: `ide_log_audit.txt` in every snapshot (raw `idea.log` copied into `ide_logs/`).
- `eval/reports/e2e_xml_guard_validation.txt` updated with mode-aware positives/negatives and
  final static checks.

## 6. Harness Fixes Found During Gate 3 (Test-Only)

Preserved iteration evidence: `attempt1_failed_mock_261`, `attempt1_failed_real_261`,
`attempt2_failed_real_261`, `attempt1_failed_real_263`, `attempt2_failed_real_263` (not merged
into final verdicts). The following test-harness issues were found and fixed without changing
production behavior:

1. **Mock helper fixture:** base stub profile was marked tuned; corrected base profile to
   untuned (tuned-first now selects `-opt`).
2. **Settings Cancel lookup:** global `byVisibleText("Cancel")` could pick the background
   tool-window table cell, and 2026.3 titles the dialog `Settings - basic-android-project`.
   Added `clickSettingsCancel`, which starts from `LocalizePipe.Settings.TestTranslation` and
   climbs ancestor subtrees to the enabled Cancel control inside the dialog.
3. **Notification balloons:** platform update/trial notification balloons are counted by
   Driver's `waitForNoOpenedDialogs`; removed that generic wait from onboarding/skip dismissal
   (explicit onboarding/skip dialog closure waits remain).
4. **Stale toolbar actions:** IntelliJ `ActionToolbar` can leave custom BGT actions stale-disabled
   after scan state changes until pointer activity. `performActionButton` now selects any enabled
   accessible match and performs harmless mouse moves (never clicks) to nudge the toolbar; the
   post-translation rescan wait does the same for the Rescan action. Product code is unchanged.
5. **Snapshot extraction:** suite-level JUnit `<system-out>` (where Gradle writes test stdout) is
   now extracted into `system_out_diagnostics.txt`; real screenshot/results dirs are cleaned
   before each final run so snapshots contain exactly that run's 10 screenshots.

## 7. Scope / Frozen-Path Audit

- Production working-tree delta: only the authorized Settings-Test fix lines in
  `LocalizePipeSettingsConfigurable.kt` added on top of the pre-existing uncommitted E2E
  accessible-name edits (`OnboardingWizard.kt`, `LocalizePipeSwingPanel.kt`, Settings accessible
  names, untracked `intentionDescriptions/`). No other `src/main/**` files were changed in Phase 1.
- New unit test: `SettingsTestTranslationModelResolutionTest.kt` (only new `src/test/**` file).
- Test/E2E changes: `src/testUiShared/**` (new mode/profile/preflight/harness fixes), existing
  `src/testUi`/`src/testUiCurrent` adapters untouched, `build.gradle.kts`, `.github/workflows/ui-tests.yml`
  (`--mode mock`), `eval/scripts/check_ui_test_results.js`, `eval/scripts/run_gradle_visible.bat`
  (argument-preservation helper fix), plan/report/evidence under `eval/`.
- Frozen paths (`src/generated`, `eval/dataset`, `eval/steering`) clean; `RoutingMode.kt` unchanged.
- No commit or push was performed (awaiting operator instruction per plan).

## 8. Explicit Limitations

- Real mode is a local functional smoke on this machine only; it is not in GitHub Actions CI and
  makes no model-quality or performance claims.
- Real mode does not proxy/record request bodies; exact request model assertions live in the
  Settings-Test regression unit test (HF-only/tuned), while real tool-window/verify/settings
  outputs are validated from the actual generated UI/filesystem results and OCR confirms the
  tool-window plan tree names `index-translate:9b-opt`.
- The Settings timeout spinner has no accessible name, so the effective 300 s value was verified
  by pre-launch seeded XML presence and post-run deletion rather than a Settings-UI read-back.
- Platform trial/notification balloons may remain visible inside cropped screenshots on 2026.x
  fresh profiles; they are real IDE UI, not desktop contamination (all captures cropped to the
  IDE foreground window), and tests dismiss them best-effort.
- One benign 2026.1 `SmoothRobot Click was unsuccessful` WARN per context remains (pre-existing,
  non-failing; 2026.3.2 has zero).

## 9. Implementation Review

Independent implementation review (one reviewer, `opencode-go/deepseek-v4.1-flash:high`,
read-only) is retained at
`eval/reports/e2e_ollama_modes_implementation_review_flash_2026-12-26.md`.

Verdict: **SOUND WITH MINOR NOTES** — no P0, no P1. The reviewer verified scope/diff, the
authorized Settings-Test fix red/green evidence, full unit counts (606/83/0/0/6), mode wiring,
preflight/cleanup, final snapshots, XML guard cross-mode failures, screenshot/OCR integrity, and
found no false evidence claims or unauthorized scope deviations.

P2 handling (no code edits after final evidence freeze; future polish deferred):

1. **Timeout seed not runtime-read back** — already disclosed in §8; option name matches
   `TranslationSettingsService.timeoutSeconds`, seed is verified before launch and reset after,
   and all real requests completed well within the default. Deferred: UI read-back would need an
   accessible hook or new production seam, outside Phase 1's single authorized production edit.
2. **Report mock/real ordering vs chronology** — folded into the chronology note at the top of §5
   (results/evidence validity unaffected; snapshots were taken per run on frozen code).
3. **Preflight 30 s deadline can overshoot by one in-flight request; some structurally malformed
   nested JSON paths throw a serialization exception instead of `PreflightFailure`** — both still
   fail closed before IDE launch and do not affect any final real run; deferred to Phase 6
   harness/evidence hardening (would require rerunning real gates if changed now).
4. **Narrower stub-backed negative coverage than plan §4.6 wording** (non-empty `/api/ps`,
   missing family, cleanup-failure/skip integration, direct HF-only `resolveSettingsTestTag`
   assertion) — branches verified correctly by inspection and helper/real tests; deferred to
   Phase 6 stub-backed preflight integration tests.
5. **Real Models-page check counts global installed states rather than binding per row** — panel
   renders exactly the two required Small-hybrid rows on this page; observed states are correct;
   binding per family is a future panel-shape hardening polish (Phase 6).
6. **Seed cleanup `finally` only wraps after `runIdeWithDriver` starts** — pre-run deletion at the
   start of every `runWithIde` prevents cross-run leakage; moving teardown earlier is deferred
   polish (Phase 6).

No further code changes were made after the final Gate 2/3 evidence runs; awaiting operator commit
instruction (no commit or push performed).
