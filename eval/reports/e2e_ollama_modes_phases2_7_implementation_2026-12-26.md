# E2E Ollama Modes — Phases 2–7 Full Implementation (2026-12-26)

Status: **CORE PHASES 2–7 IMPLEMENTED + EXPLICIT DEFERRALS — final gates green; independent review SOUND WITH MINOR NOTES (no P0/P1); operator scope/deferral acceptance and commit/push pending**
Authorization: operator-directed full implementation of all phases in
`eval/plans/2026-12-26-e2e-ollama-modes.md` §9; Phase 1 report retained at
`eval/reports/e2e_ollama_modes_implementation_2026-12-26.md`.

## 1. Scope implemented

### Phase 2 — Mock progress simulation and transient UI states
- `MockOllamaServer` now has deterministic staged NDJSON streaming: `/api/generate`
  (default 1.5 s across four frames), `/api/pull` (default 2.5 s across manifest/layer/success
  frames), configurable durations including near-zero for contract tests, stateful tags with
  pull add and delete remove, and mutable failure controls.
- Onboarding mock starts with `translategemma:12b` only, exercises missing-model Download
  progress/disabled action/completion to `installed · from Hugging Face`, asserts the family
  `installReference` pull, Verify running/disabled state, and Settings/tool-window busy states.
- Tool-window translating/Cancel/disabled toolbar and model-plan phase text assertions added.
- Baseline final outputs remain canonical; no real pull/delete is used in real mode.

### Phase 3 — Failure, negative paths, cancellation, navigation
- New mock-only `OnboardingNegativePathsMockE2ETest`: old version blocking, update guidance,
  Copy feedback, disabled Remote option, `Check again` recovery, corrupt/partial `/api/tags`
  fail-closed/partial recognition, pull failure + retry progress + completion, Verify
  generation/malformed/sanity-rejection failures + manual Run success, invalid source note,
  zero-match search, multi-select including `sr-Latn`/`zh-CN`, Back retention, and mid-wizard
  Skip/Continue confirmations.
- New mock-only `SettingsFailureAndPersistenceMockE2ETest`: generation failure, empty output,
  missing models, unreachable daemon + recovery, plus Phase 4 coverage below.
- Targeted evidence-backed production defect fixed during Phase 4: when `RunGate` blocked a
  translation because required models were not installed, the controller cleared `isBusy` and
  wrote the explanatory message but left `statusText` at "Translating". The tool window could
  therefore stay labelled `Status: Translating` indefinitely (and keep toolbar actions stale)
  after a blocked offline-model run. The block branch now resets `statusText` to `Idle` and clears
  progress; covered by the offline-model block/recovery scenario in
  `ToolWindowActionsFailureAndCancelMockE2ETest`.
- Targeted evidence-backed production fix during Phase 4 verification: `Sync all translation files
  now` read stale VFS content when a translation file had been changed on disk outside the IDE
  editor (no refresh before planning). `runSourceOrderSync` now refreshes the project base
  directory in its background task before `SourceOrderSyncManager.syncAllTranslations`, and the
  E2E closes/asserts the resulting `LocalizePipe` summary dialog (`Updated … 0 errors`).
- Targeted evidence-backed production defect fixed during Phase 4: the explicit toolbar `Rescan`
  action did not refresh project files from disk, so a file edited externally while the project was
  open remained stale in the VFS and the rescan still reported zero rows. `rescan(refreshFromDisk =
  true)` now synchronously refreshes the project base directory for the explicit toolbar action;
  automatic post-operation rescans keep the cheaper VFS-only path. Covered by the external-edit
  -> Rescan -> extra_key scenario in `ToolWindowActionsFailureAndCancelMockE2ETest`.
- New mock-only `ToolWindowActionsFailureAndCancelMockE2ETest`: Rescan, Scope, Locale readiness,
  Languages dialog open/cancel, row selection + Translate Selected, Language Evidence dialog via
  the row `Why?` button, KeyTranslationsDialog, Delete Translation cancel/apply, busy Cancel
  with no writes, row-error failure display, recovery retry, and missing-model block + recovery.
- Minimal production test seams: `SettingsModelsPanel` model row state/action/totals/machine
  accessibility names (no behavior changes).
- Targeted evidence-backed production defect fixed during Phase 3: the automatic post-translation
  rescan dropped a failed row's `ERROR` state after ~100 ms because the merge only preserved
  proposed rows with non-null proposed text. The merge now keeps an `ERROR` row while the scanned
  row is still `MISSING` (and still lets an external fix/correction replace it), so a failed row
  remains visible as `Error` for the user to read and retry. `LocalizePipeToolWindowController.kt`
  only; proved by the mock-only failure-then-retry scenario.

### Phase 4 — Tool-window actions, shipped features, Settings persistence
- Tool-window actions covered by the two mock-only classes above and the existing scenarios:
  Rescan, Scope toggle, Translate Selected, row selection, Language Evidence dialog, KeyTranslationsDialog, Delete
  Translation cancel/apply, Languages dialog, Locale readiness, empty-state Finish setup,
  setup-hint button, toolbar Finish setup (existing Settings test).
- Settings semantic controls covered: keep-alive enable/minutes persistence and actual
  `keep_alive` numeric request + suppressed unload, source-order enable + `Sync all translation
  files now` reordering with non-string XML/comments preserved, commit pre-flight checkbox
  persistence, Apply/Cancel discard semantics, and Models panel Remove/Download through the
  stateful mock.
- Numeric/uncovered advanced controls (runtime mode, timeout, retry, temperature, trailing
  period, below-bar) remain covered by unit tests and are recorded in boundaries below.

### Phase 5 — Project shapes, locale edges, lifecycle/persistence
- New mock-only `RichProjectLocaleMockE2ETest`: Android main + second Android module +
  Compose Multiplatform roots, plurals/string-array/entities/CDATA/comments/escaped text/
  duplicate keys, malformed XML and legacy `values-iw`/`values-in`/`values-ji` folders. Legacy
  folders keep their original translated content in place (no rename/migration) and unsupported
  rows remain visible as errors; translation writes de across roots while preserving non-string
  XML/base files/existing translations.
- Malformed-target contract (not changed): an attempted Phase 5 fail-closed guard in
  `TranslationApplier.upsertString` was reverted after the full unit suite proved it broke
  pre-existing contracts (`SourceOrderApplyTest.testMalformedTargetFallsBackToNormalUpsertWithoutBlockingTranslation`,
  new-language-file creation, and `PlatformLocaleMigrationWorkflowTest` malformed-folder
  readiness). Product intent is non-blocking translation with normal upsert fallback and no
  source-order paraphrase; malformed XML also gets a visible locale-readiness syntax error and is
  never auto-migrated. The Rich-project E2E asserts the original malformed content stays in place
  and is not renamed/deleted/source-reordered, alongside the locale-readiness run. Full unit suite
  after revert: 607 tests / 83 suites, 0 failures, 0 errors, 6 skipped.
- New mock-only `EmptyProjectLifecycleMockE2ETest`: empty project tool-window empty state,
  `EmptyStateFinishSetup` and `SetupHintButton`, durable Skip setup state in
  `localizepipe-onboarding.xml`, second launch with persisted options suppressing auto-wizard,
  and no project settings/hash debris. Restart uses `runWithIde` options capture/restore.
- Compose/migration/qualifier/XML edge units already in `src/test` remain green.

### Phase 6 — Harness and evidence hardening
- `BaseUiTest`: locale pinned to English (`user.language=en`, `user.country=US`), per-test
  watchdog (`localizepipe.e2e.watchdog.seconds`, default 900; JUnit 15 m separate-thread
  timeout), raw per-run `idea.log` retention under `screenshots/raw_logs` (direct path for
  Starter 261, bounded newest `idea.log` lookup under `testHome` for nested Starter 263 run
  folders), screenshot crop fallback logging, and marker-scoped transient balloon dismissal
  (trial promo bubble via its `Close` action; plugin-update bubble via its tooltip close action;
  never a broad visible `Close` search or the always-present title-bar `Trial` label).
- `check_ui_test_results.js`: updated manifests (11 mock / 4 real), `--screenshots`,
  `--min-screenshots` (17 mock / 10 real floor), `--since-file` freshness, PNG
  signature/IHDR/dimension checks, and JUnit XML stderr checks failing on activation lines
  and on crop-fallback lines (crop fallback is allowed only when the explicit Linux CI flag
  `--allow-nonwindows-crop-fallback` is passed; default/Windows stays strict).
- `ocr_audit_screenshots.js` and `audit_ui_ide_logs.js` added for CI OCR sanity and retained
  raw-log SEVERE/ERROR/freshness gates; CI workflow installs tesseract, writes a freshness
  marker, runs `--rerun-tasks`, and runs all gates.
- `eval/scripts/snapshot_ui_run.sh` retained in-repo and copies run markers, script provenance,
  results, screenshots, raw logs and harness audits with preserved timestamps.
- `MockOllamaServerTest` extended for `/api/show`, stateful pull/delete, pull HTTP/stream
  failures, malformed tags/generation, method/path errors, timeout, and cancellation.
- `IdeFailureReportingProofTest` proves each target's `CIServer.reportTestFailure` override
  routes to JUnit failure.
- 2026.3.2 toolbar refresh hardening: one full mock run observed the translation file written and
  `Strings: 0 | Locale rows: 0` / `Status: Idle` settled while the ActionToolbar accessibility
  state for `Rescan` stayed stale-disabled for 90 s until the IDE window was activated (a
  post-timeout screenshot showed the enabled state only after activation). `performActionButton`
  and the post-translation rescan wait now periodically raise the IDE frame while waiting for
  lifecycle-settled enabled actions; the Tool-window test then passed cleanly (1m40s targeted and
  full-run verification).

### Phase 7 — CI and platform validation
- CI workflow updated for markers, screenshots/OCR/logs, and 75 m job timeout.
- Hosted validation could not be triggered because the workflow/feature branch is not on
  `origin` and no commit/push was authorized: see
  `eval/reports/e2e_artifacts_2026-12-26/phase7_ci/hosted_validation_attempt.txt`.
- Platform decisions: 2026.1 and 2026.3.2 remain pinned supported targets; Android Studio and
  macOS are documented as out-of-scope future coverage; Windows local evidence is the only
  validated crop/activation platform; fixture network/Gradle distribution remains a CI
  cold-start variable with bounded 75 m timeout.

## 2. Verification and evidence (frozen source, post-review fixes)

Source provenance: production files were frozen by 21:12:25 and `src/testUiShared` by 21:40:52
(before the first final snapshot run at 21:43:24); no test/production source changed afterward.
The unit archive (`unit_full_phases2_7`, 21:20:30) predates the last `src/testUiShared` edit, but
the unit source set does not compile `src/testUiShared` and every production file predates it.
`audit_ui_ide_logs.js` was subsequently updated at 22:42:37; its current revision was re-run on
all six final snapshots and recorded in `eval/reports/e2e_clean_audit_recheck.txt` (all pass).
The last guard script edit (platform-aware crop flag) is script-only and was re-run in
`e2e_xml_guard_validation.txt`. No commit or push was performed. Evidence roots:
`eval/reports/e2e_artifacts_2026-12-26/phase2_7_clean_*` (final runs) and
`eval/reports/e2e_artifacts_2026-12-26/unit_full_phases2_7/` (unit archive). Earlier iteration
snapshots and guard samples are retained separately and never merged into final counts.

### 2.1 Unit suite

- Command: `gradlew test --rerun-tasks --no-configuration-cache --console=plain` (visible console).
- Result: **BUILD SUCCESSFUL in 57s**, **607 tests / 83 suites, 0 failures, 0 errors, 6 skipped**.
- Archive: `unit_full_phases2_7/gradle.log`, `gradle_utf16.log`, `summary.txt`,
  `results/TEST-*.xml`, `run.start`.

### 2.2 Mock Gate 2 — two consecutive full runs per target (frozen source)

Each run used `--rerun-tasks --no-configuration-cache --console=plain` in a visible console,
started from cleaned task result/screenshot dirs with a run-start marker, and ran all **11 mock
testcases** (4 shared scenarios + `MockOllamaServerTest` + 6 mock-only classes).

| Snapshot | Task | Gradle result | XML guard | Screenshots | Raw logs | Harness/IDE audit |
| --- | --- | --- | --- | --- | --- | --- |
| `phase2_7_clean_mock_261_run1` | `testUi` (2026.1) | 18m 19s | 11/11, 0 failed/errored/skipped, `--mode mock`, 17-shot floor pass | 17 | 10 | crop fallbacks 0, XML activation lines 0, raw IDE audit clean |
| `phase2_7_clean_mock_261_run2` | `testUi` (2026.1) | 17m 48s | 11/11, 0 failed/errored/skipped, `--mode mock`, 17-shot floor pass | 17 | 10 | crop fallbacks 0, XML activation lines 0, raw IDE audit clean |
| `phase2_7_clean_mock_263_run1` | `testUiCurrent` (2026.3.2) | 20m 31s | 11/11, 0 failed/errored/skipped, `--mode mock`, 17-shot floor pass | 17 | 10 | crop fallbacks 0, XML activation lines 0, raw IDE audit clean |
| `phase2_7_clean_mock_263_run2` | `testUiCurrent` (2026.3.2) | 22m 17s | 11/11, 0 failed/errored/skipped, `--mode mock`, 17-shot floor pass | 17 | 10 | crop fallbacks 0, XML activation lines 0, raw IDE audit clean |

- Provenance note: the 2026.3.2 labels are chronologically inverted — `run2` started at
  22:41:40 and finished at 23:03:58 (22m17s); `run1` started at 23:04:21 and finished at
  23:24:53 (20m31s). They are two consecutive full runs; durations above map to each directory.

- Each snapshot includes `snapshot_ui_run.sh`, copied `run.start` marker (timestamps preserved
  with `cp -p`), results XML, screenshots, raw logs, `gradle.log`, `harness_audit.txt`,
  `screenshot_audit.txt`, and `system_out_diagnostics.txt`.
- Guard command (also embedded in regenerated `eval/reports/e2e_xml_guard_validation.txt`):
  `node eval/scripts/check_ui_test_results.js <snapshot>/results --mode mock --screenshots
  <snapshot>/screenshots --min-screenshots 17 --since-file <snapshot>/run.start`.
- The guard now independently fails on non-zero/missing counts, skipped/failed/error XML,
  cross-mode manifests, runs shorter than the 17-shot mock/10-shot real floor, stale markers,
  any `[e2e] window activation did not confirm` line inside JUnit XML, and by default any
  `[e2e] screenshot crop fallback` line (allowed only with the explicit Linux CI flag
  `--allow-nonwindows-crop-fallback`, which never allows activation failures). Negative
  fixtures for each are recorded in `e2e_xml_guard_validation.txt`.
- Fresh per-run config proof: `[e2e-mock-ollama] fresh config appSettingsPresent=false
  onboardingPresent=false productDefaultTimeoutSeconds=45` appears for every mock context;
  mock-only server binds loopback:11434 (Ollama stopped; no real daemon during mocks).
- Raw `idea.log` retention: 10 logs per mock suite (one per IDE context; failure-proof test does
  not start an IDE). `audit_ui_ide_logs.js` fails on unexpected `SEVERE`/`ERROR`; its narrow
  benign classification covers only IntelliJ platform disposal/registry teardown lines
  (`SyncViewManager ... already disposed`, `MapReduceIndex - java.io.IOException`,
  `RegistryUpdater - Could not apply registry value` + platform metadata). Final logs pass with
  zero unexpected SEVERE/ERROR; any benign lines are counted in `harness_audit.txt`.
- Mock transient assertions verified: staged `/api/generate`/`/api/pull` progress, missing-model
  onboarding Download/pull/recovery, tool-window busy/Cancel/disabled actions, model-plan phase
  text, Settings Test busy/disables; real-mode transient waits are gated to mock only.

### 2.3 Real Gate 3 — local Ollama functional smoke (frozen source)

- Environment: local Ollama **0.40.7** at `http://127.0.0.1:11434`; `/api/ps` empty before and
  after each test; tags include `index-translate:9b-opt`, `index-translate:9b`,
  `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M`, `translategemma:12b-opt`,
  `translategemma:12b` plus untouched 27B/35B variants.
- Final preflight lines: resolved families
  `{translategemma-12b=translategemma:12b-opt, index-translate-9b=index-translate:9b-opt}`,
  `settingsTestTag=index-translate:9b-opt`, `psBefore=[]`, `ramGb=31`,
  `freeDiskGb=77/66/66/73` (2026.1 final runs) and `77/77/76/76` (2026.3.2 final runs),
  `requiredRamGb=8.7`, `requiredDiskGb=14.5`, `productTimeoutSeconds=300`, `retryCount=1`;
  observed prerequisite sentence logged as `prerequisitesObserved='Ollama 0.40.7 answering'`.
- Timeout seeding: every real test writes `options/localizepipe.xml` with `timeoutSeconds=300`
  before launch and deletes it in `finally`; 4 seeded lines per snapshot; no real settings files
  remain under `*RealOllama*` contexts. Cleanup ownership lines show test-owned tags only and
  `loadedBefore=[] unloaded=[] loadedAfter=[] failures=[]` (product self-unloads; no pull/delete).

| Snapshot | Task | Gradle result | XML guard | Screenshots | Raw logs | Harness/IDE audit |
| --- | --- | --- | --- | --- | --- | --- |
| `phase2_7_clean_real_261_run1` | `testUi -Pe2eOllama=real` | 9m 4s | 4/4, 0 failed/errored/skipped, `--mode real`, 10-shot floor pass | 10 | 4 | crop fallbacks 0, XML activation lines 0, raw IDE audit clean |
| `phase2_7_clean_real_263_run1` | `testUiCurrent -Pe2eOllama=real` | 9m 16s | 4/4, 0 failed/errored/skipped, `--mode real`, 10-shot floor pass | 10 | 4 | crop fallbacks 0, XML activation lines 0, raw IDE audit clean |

- Diagnostics route: extracted JUnit XML `<system-out>` in
  `<snapshot>/system_out_diagnostics.txt`; every real snapshot includes preflight, seeded
  timeout lines, observed prerequisite sentence, canonical validator lines and cleanup lines.
- Dialog-aware screenshot raise removed the pre-existing Starter-2026.1 onboarding activation
  stderr lines (final snapshots show 0 activation/crop lines in both gradle log and XML).
- Preflight parsing now converts nested non-primitive `/api/version`/`/api/tags` JSON shapes to
  `PreflightFailure` and budgets per-request timeout from the 30 s remaining deadline. Real
  cleanup unload branch remains structurally unexercised (`loaded=[]`) and is listed below.

### 2.4 Review closure and automation

- P1-1 completeness: explicit deferral table in §3 covers the outstanding Phase 3–6 bullets with
  reason/unit coverage; new E2E additions in this pass cover onboarding unreachable/timeout/Check
  again recovery, Escape + Continue setup, rescan-after-cancel, Error-row persistence across the
  scheduled rescan, RunGate `Status: Idle`, duplicate-key post-translation preservation, and
  real prerequisite observation logging.
- P1-2/P1-3 evidence gates: `e2e_xml_guard_validation.txt` regenerated for 11/4 manifests and
  current workflow; `eval/scripts/snapshot_ui_run.sh` retained with marker/provenance archival;
  workflow min-screenshots 17; XML guard scans test stderr activation/crop lines; raw-log audit
  no longer reports a misleading activation count; `eval/scripts/audit_ui_ide_logs.js` only
  tolerates narrowly documented platform teardown lines.
- P2 fixes: watchdog cancelled in an outer finally even on setup failure; transient real waits
  gated to mock; toolbar Rescan performs VFS refresh inside `Task.Backgroundable` rather than
  EDT; unit 607 run archived; markers/run script copied into snapshots; report wording nits
  folded. Residual P2 items (real cleanup unload branch not exercised, no injected platform
  SEVERE proof, OCR local tesseract unavailable, hosted CI unexecuted, snapshot copy mtimes now
  preserved via `cp -p`) are recorded in §3.

### 2.5 Independent review

- First review (2026-12-26, `opencode-go/deepseek-v4.1-flash:high`, saved at
  `eval/reports/e2e_ollama_modes_phases2_7_implementation_review_flash_2026-12-26.md`):
  **NOT SOUND** — no P0; P1 manifest/evidence/guard completeness and un-disclosed plan deferrals;
  P2 minor items. Findings were folded into this revision (see §2.4 and §3).
- Second re-review (2026-12-26, `opencode-go/deepseek-v4.1-flash:high`, saved at
  `eval/reports/e2e_ollama_modes_phases2_7_implementation_rereview_flash_2026-12-26.md`):
  **NOT SOUND** — no P0; one P1 (`ui-tests.yml` runs on Linux where every screenshot emits the
  expected crop-fallback stderr line, while the XML guard failed unconditionally on that line);
  P2 report/provenance notes. Fix: `check_ui_test_results.js` gained the explicit
  `--allow-nonwindows-crop-fallback` flag used only by the Linux CI step (activation failures
  still fail; Windows/default remains strict), with fixtures in `e2e_xml_guard_validation.txt`.
  Report values/provenance/deferrals corrected.
- Third review (2026-12-26, `opencode-go/deepseek-v4.1-flash:high`, saved at
  `eval/reports/e2e_ollama_modes_phases2_7_implementation_rereview2_flash_2026-12-26.md`):
  **SOUND WITH MINOR NOTES** — no P0, no P1, no blocking P2; all second-review findings verified
  closed by independent guard/audit reruns and source-freeze checks. Non-blocking notes: wording
  precision about the Linux crop-fallback exception in §1/§2.2 (updated here), abridged
  cross-mode output in the validation transcript, and the disclosed residual limits
  (hosted CI/OCR, real unload branch, wiring-only SEVERE proof). No commit or push was made.

## 3. Boundaries, explicit deferrals, and intentional limits

The Phase 2–7 work implements the full harness/mock/real-mode infrastructure and the core
failure, progress, tool-window, Settings persistence, richer-project, and lifecycle scenarios
listed in the review-covered subset. The following plan §9 bullets are **explicit deferrals**
(no E2E scenario added in this pass); their existing unit coverage or product/harness reason is
recorded here so the deliverable is not overstated as every bullet of §9:

| Plan phase / bullet | Status / reason / existing coverage |
| --- | --- |
| Phase 3 — Onboarding prerequisites unreachable/timeout | **Implemented** in `OnboardingNegativePathsMockE2ETest` (connection refused, probe timeout >5 s, Check again recovery, old-version flow). |
| Phase 3 — Onboarding Verify cancellation | Deferred: Verify has no separate Cancel control; closing/finishing disposes the page and sets its cancellation flag. Bounded to existing Verify failure/manual-Run E2E coverage. |
| Phase 3 — `/api/pull` cancellation/abort | Deferred: UI disables model actions during pull and exposes no cancel control; mock contract covers pull failures/stateful completion, not an abort control that does not exist. |
| Phase 3 — Settings Test timeout and unsupported target | Deferred to unit tests (`SettingsTestTranslationModelResolutionTest`, `TranslationPreflight*`/service tests); E2E covers Settings success, generation failure, empty output, missing model and unreachable daemon. |
| Phase 3 — Settings Test validation-error status | Deferred to unit validation tests; E2E covers the listed failure statuses, not invalid input field validation. |
| Phase 3 — Finish failure edge | Deferred to unit tests around `FinishSetupAction`; E2E covers the successful Finish path and persistence. |
| Phase 3 — Tool-window scan errors/source-changed/identical/partial write/read-only | Partial: malformed XML and legacy folder error rows (Rich test), generation failure/retry and offline block (ToolWindowActions), external edit + Rescan; read-only/partial write/concurrent/rollback and identical/source-changed statuses remain unit-covered (`SourceOrder*`, applier deletion/scan tests) rather than E2E. |
| Phase 3 — Window-close X vs Not now; Escape | Escape + Continue setup, Not now + Continue/Skip and durable Skip are E2E-tested; OS title-bar X click is not synthesized (same dialog cancel path as Escape/Not now). |
| Phase 3 — Model-page disk/VRAM warning states | Machine RAM/disk summary text asserted; insufficient disk/VRAM warning injection deferred because `SystemHardwareProbe` reports real host capacity (unit coverage for hardware requirement boundaries). |
| Phase 4 — Commit-dialog/pre-flight flow | Checkbox persistence is E2E-asserted; actual VCS commit dialog flow is deferred to unit tests (`TranslationPreflight*Test`) because the Starter fixture is not a Git repository. |
| Phase 4 — Language steering append/overwrite & migration/readiness UI dialogs | Locale readiness action and legacy/malformed folder handling are E2E-covered; add/overwrite steering dialog, `sr_Latn_ME`/`cnr` migration UI and detailed `Languages` add/remove/edit flows remain unit/panel-gallery covered. |
| Phase 4 — Routing-mode changes on Mode/Settings (heavy/specific-model) | Small-hybrid selection and Settings runtime label are covered; heavy/specific routing transitions are unit-tested (`RoutingMode`, `ModelRouting*`) and not exercised as new wizard E2E paths. |
| Phase 4 — `localeWarningButton` / "Review in Languages" warning panel | Locale readiness action clicked and malformed/legacy rows visible as errors; the warning-panel button path is deferred (no matching productive repair state in fixture). |
| Phase 4 — `OpenLocalizePipeIntentionAction` / registered `LocalizePipe.FinishSetup` action | Registered/toolbar action path is exercised through accessible toolbar Finish setup; editor intention popup is deferred to unit/action entry-point coverage. |
| Phase 4 — Delete preselection / Languages add-remove-edit / Models refresh | Delete cancel/apply and Models Remove/Download/stateful tags are E2E-covered; detailed preselection, add/remove/edit target dialogs and explicit Models refresh button defer to unit/dialog coverage. |
| Phase 4 — `KeyTranslationsDialog` key editing | Dialog open/close is exercised; editing key translations is deferred to dialog/unit coverage. |
| Phase 4 — Advanced numeric Settings controls | E2E covers keep-alive/minutes, source-order sync, commit pre-flight, Apply/Cancel discard, Models actions; runtime/temperature/timeout/retry/trailing-period/below-bar remain unit-only (explicit boundary retained). |
| Phase 5 — Multiple target locales / existing many-file translations / source-locale changes | Rich fixture covers Android+Compose+second module, de, malformed and legacy folders; multi-target translation across locales and source-locale changes remain unit-covered, not added to avoid changing the shared fixture contract counts. |
| Phase 5 — Duplicate keys | **Implemented**: base duplicate preservation and target duplicate string preserved assertions added to Rich E2E. |
| Phase 5 — Read-only/unwritable files, concurrent edits during translation, rollback | Deferred to unit tests; E2E covers external edit + explicit disk refresh + Rescan and skipped user-edited values in applier unit tests. |
| Phase 5 — First-incomplete-page resume, completed-run Finish restart, Finish persistence reload | Partial: EmptyProject covers durable Skip + second launch suppression; Onboarding covers Finish persistence; mid-wizard page-resume and Finish-reopen are deferred (wizard state machine unit tests cover resume/commit). |
| Phase 5 — Configured project no auto-onboarding from scratch | Product first-run contract auto-opens onboarding when no completed onboarding state exists; reopening suppression is tested after durable Skip, and seeded settings persistence is asserted. |
| Phase 5 — Startup smoke no-settings/hash-debris assertion | Empty-project lifecycle asserts no stray project settings/hash files; `PluginStartupSmokeTest` covers onboarding open + durable skip only and does not separately assert absence of settings/hash files. |
| Phase 5 — Multi-project / simultaneous projects | Deferred: Starter harness drives one project context per scenario; no multi-project E2E in this pass. |
| Phase 5 — Stale setup-hint after completion/model changes | Partial: setup hint visible in empty/unconfigured states; toggle-after-completion E2E deferred. |
| Phase 5 — `ProviderRemovalNotifier` startup path | **Explicit boundary** per plan wording ("or explicit boundary if kept out of scope"): not exercised in Starter E2E; notification logic remains unit-covered. |
| Phase 5 — Gradle root discovery/flavors/build types/nested root edge cases | Rich fixture covers multiple roots (Android main, second module, Compose); flavor/buildType/nested optional roots deferred to scanner/root-discovery unit tests. |
| Phase 6 — Real platform SEVERE injection proof | `IdeFailureReportingProofTest` proves the DI `CIServer` override routes `reportTestFailure` to a JUnit failure on both targets; injecting a synthetic production `SEVERE` is bounded to existing unit/Starter fail-on-IDE checks rather than adding a production-only test hook. |
| Phase 6 — Partial/multi-chunk NDJSON framing | Mock contract covers staged streaming, malformed JSON, timeout and cancellation, not explicit arbitrary partial-chunk splitting; framing parser is unit-covered. |
| Phase 6 — Real cleanup unload branch | Selection/ownership helpers are unit-tested; final real runs observed product self-unload (`loadedBefore=[]/unloaded=[]/loadedAfter=[]`). A forced preloaded-tag unload E2E is not run because it would require leaving a real model loaded or altering product behavior; recorded residual risk. |
| Phase 7 — Hosted CI/openbox/Xvfb | Blocked by no commit/push authorization; attempted `gh workflow run` recorded in `phase7_ci/hosted_validation_attempt.txt`; Linux Java 25/Starter/trial/openbox remain unvalidated in practice. |
| Phase 7 — macOS/Windows crop coverage | Windows-only local evidence; macOS untested; documented in platform decisions. |

Other boundaries: local `tesseract` unavailable so local OCR gate used `--allow-missing-tesseract`; real mode remains four happy-path functional smoke tests per target with no request recording/quality/performance claims; tests remain serial on fixed port 11434.

