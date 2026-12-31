# Independent Third Review — E2E Ollama Modes, Phases 2–7

- Repo: `C:\git\LocalizePipe-2026-10-29`
- Branch: `feature/e2e-ui-testing` (HEAD `ea3c73dd`, uncommitted working tree; no commit/push, no staged files)
- Review date: 2026-12-26T23:13Z (local 2026-12-27 00:13 +0100)
- Mode: read-only verification and independent gate re-execution; only this review file was created (no source/test/script/evidence edits, no staging/commit)
- Inputs: `eval/plans/2026-12-26-e2e-ollama-modes.md`, updated report `eval/reports/e2e_ollama_modes_phases2_7_implementation_2026-12-26.md`, second review `eval/reports/e2e_ollama_modes_phases2_7_implementation_rereview_flash_2026-12-26.md`, `eval/reports/e2e_xml_guard_validation.txt`, `eval/reports/e2e_clean_audit_recheck.txt`, `eval/scripts/check_ui_test_results.js`, `eval/scripts/audit_ui_ide_logs.js`, `.github/workflows/ui-tests.yml`, `src/testUiShared/kotlin/de/aarondietz/localizepipe/e2e/{WindowActivation.kt,BaseUiTest.kt}`, `build.gradle.kts`, and all six final snapshots under `eval/reports/e2e_artifacts_2026-12-26/phase2_7_clean_*` plus `unit_full_phases2_7`.

## 1. Verdict

### **SOUND WITH MINOR NOTES** — no P0, no P1, no blocking P2.

All five findings of the second review are closed in substance and independently reproduce:
the Linux CI crop-fallback gate is now explicit and scoped (activation failures still fail even
with the flag; crop fallback still fails by default/Windows); report free-disk values,
provenance, the 263 run-label inversion note, and the deferral table/wording are corrected; the
current audit recheck exists for all six snapshots and passes. All six final snapshots pass the
current guard under strict Windows defaults and the current raw-log audit; no source/test file
changed after the final runs (only scripts/workflow/report after them). Remaining notes are
documentation/nit level and pre-existing residual limits (listed in §3).

## 2. Second-review finding closure (verified independently)

### P1 — Linux CI crop-fallback XML gate contradiction — **CLOSED**
- **Guard implementation:** `eval/scripts/check_ui_test_results.js` parses
  `--allow-nonwindows-crop-fallback` (default `false`, lines 164-166). Activation lines
  (`[e2e] window activation did not confirm`) are pushed as errors **unconditionally**
  (lines 213-215), regardless of the flag. Crop-fallback lines (`[e2e] screenshot crop fallback`)
  are errors unless the flag is passed, in which case they are counted and reported
  (`allowedCropFallbacks`, lines 216-222, 321-327).
- **Workflow:** `.github/workflows/ui-tests.yml:76-81` passes the flag only in the
  "Verify JUnit XML..." step on `ubuntu-latest` (line 13). No other in-repo script/runner uses
  the flag (`grep` across `eval/scripts`, `.github`, `eval/reports` shows only the workflow,
  the guard, and the validation transcript). Local Windows commands remain strict by default.
- **YAML/folded shell:** parsed with PyYAML (`safe_load`). The folded `run: >` block resolves to
  the single valid command
  `node eval/scripts/check_ui_test_results.js "${{ matrix.results }}" --mode mock --screenshots "${{ matrix.screenshots }}" --min-screenshots 17 --since-file build/ui-e2e-start-marker --allow-nonwindows-crop-fallback`.
  `node --check` passes. Transcript line-number summary matches current workflow.
- **Premise still holds:** `WindowActivation.foregroundWindowBounds()` returns `null` on
  non-Windows (`WindowActivation.kt:26`), so `BaseUiTest.screenshot()` emits
  `[e2e] screenshot crop fallback ...` for every screenshot off Windows
  (`BaseUiTest.kt:452-460`). `WindowActivation.activate()` returns `true` immediately off
  Windows (`WindowActivation.kt:59`), so Linux does not emit the activation-failure line;
  keeping activation failures fatal therefore does not block Linux either.
- **Independent negative/positive reproduction** (temp copies of a clean mock snapshot outside
  the repo; current script):
  - crop fallback injected, strict default → `rc=1` ("contains 1 [e2e] screenshot crop fallback stderr line(s)")
  - crop fallback injected, `--allow-nonwindows-crop-fallback` → `rc=0` ("11 testcases ... 1 expected non-Windows crop fallback line(s) allowed")
  - activation injected, strict → `rc=1`; activation injected **with** the Linux flag → `rc=1` (flag does not mask activation)
  - both lines with Linux flag → `rc=1` (activation still fatal)
  - real snapshot as `--mode mock --allow-nonwindows-crop-fallback` → `rc=1` (cross-mode still fails: missing testcases + `expected 11 testcases, found 4`)
  - clean real snapshot with flag → `rc=0`
  These match the corresponding entries in `eval/reports/e2e_xml_guard_validation.txt`
  (regenerated 2026-12-26T23:09:33Z, file mtime 23:09:36Z, ~14 s after the guard edit at 23:09:22Z).

### P2-1 — Stale `freeDiskGb=83` quote — **CLOSED**
Report §2.3 now states `freeDiskGb=77/66/66/73` (2026.1 final runs) and `77/77/76/76` (2026.3.2
final runs). Extracted directly from the clean real snapshots' `system_out_diagnostics.txt`:
- `phase2_7_clean_real_261_run1`: preflight lines record `freeDiskGb=77`, `66`, `66`, `73`
  (`ramGb=31`, `requiredRamGb=8.7`, `requiredDiskGb=14.5`, `productTimeoutSeconds=300`,
  `retryCount=1`, `settingsTestTag=index-translate:9b-opt`, `psBefore=[]` each).
- `phase2_7_clean_real_263_run1`: `freeDiskGb=77`, `77`, `76`, `76` (same other fields).
No `freeDiskGb=83` remains anywhere in the report.

### P2-2 — Source/edit provenance and audit recheck — **CLOSED**
- Report §2 provenance paragraph now states production frozen 21:12:25, `src/testUiShared`
  21:40:52, first final run 21:43:24; unit archive 21:20:30 predates the last testUiShared edit
  (unit source set does not compile `src/testUiShared`: `build.gradle.kts:225-233` adds
  `src/testUiShared` only to `testUi`/`testUiCurrent`, and every production file predates
  21:20:30); `audit_ui_ide_logs.js` updated 22:42:37 and re-run on all six snapshots in
  `eval/reports/e2e_clean_audit_recheck.txt`; guard edit is script-only and re-run in
  `e2e_xml_guard_validation.txt`. The prior blanket "executed after the final source edit"
  sentence is gone.
- `eval/reports/e2e_clean_audit_recheck.txt` exists and contains all six final snapshots
  (6 headers, 6 "IDE log audit passed" lines, each `rc=0`). Its content matches my independent
  rerun of the current audit script on all six.
- File-mtime freeze: full recursive scan of `src` and `build.gradle.kts` shows the last change
  at 21:40:52 (`ToolWindowActionsFailureAndCancelMockE2ETest.kt`), before the first final run
  (21:43:24); zero files under `src`/`build.gradle.kts` are newer than the last final run start
  (23:34:50). Post-run changes are only `eval/scripts/audit_ui_ide_logs.js` (22:42:37),
  `eval/scripts/check_ui_test_results.js` (23:09:22Z), `.github/workflows/ui-tests.yml`
  (23:09:22Z), and report/transcript files.

### P2-3 — Chronologically inverted 263 run labels — **CLOSED**
Report §2.2 adds the provenance note: `run2` started 22:41:40, finished 23:03:58 (22m17s);
`run1` started 23:04:21, finished 23:24:53 (20m31s). Verified against `run.start` mtimes/epochs
(263_run2 = 22:41:40, 263_run1 = 23:04:21) and `gradle.log` mtimes (23:04:05 / 23:25:00; the
~7 s offset matches all runs). Table durations map correctly to each directory.

### P2-4 — Deferral table omissions and "every" wording — **CLOSED**
All five previously uncited sub-bullets now have explicit rows in report §3:
Phase 3 Settings Test validation-error status; Phase 3 Finish failure edge; Phase 4
`KeyTranslationsDialog` key editing; Phase 5 startup smoke no-settings/hash-debris assertion;
Phase 6 partial/multi-chunk NDJSON framing. The overstatement is fixed: §3 now says the
deliverable is "not overstated as every bullet of §9", and no "covers every"/"every outstanding"
claim remains.

## 3. Independent verification performed (read-only except creating this report)

### 3.1 Current guard, strict defaults, all six final snapshots — all pass
- Command (mock x4): `node eval/scripts/check_ui_test_results.js eval/reports/e2e_artifacts_2026-12-26/<snap>/results --mode mock --screenshots <snap>/screenshots --min-screenshots 17 --since-file <snap>/run.start`
  for `phase2_7_clean_mock_261_run1`, `mock_261_run2`, `mock_263_run2`, `mock_263_run1`.
  Result: **rc=0** each; 11 testcases / 11 suites, zero skipped/failed/errored, zero activation/crop lines.
- Command (real x2): same with `--mode real --min-screenshots 10` for `phase2_7_clean_real_261_run1`
  and `real_263_run1`. Result: **rc=0** each; 4 testcases / 4 suites, zero skipped/failed/errored,
  zero activation/crop lines.
- Counts confirmed: mock 17 PNGs / 10 raw logs / 11 XML each; real 10 PNGs / 4 raw logs / 4 XML each.
- `run.start` epoch equals preserved mtime for all six (diff 0 s), consistent with `cp -p`
  snapshot archival; snapshot `snapshot_ui_run.sh` is identical to the repo copy.

### 3.2 Current audit script, all six final snapshots — all pass
- `node eval/scripts/audit_ui_ide_logs.js <snap>/raw_logs --since-file <snap>/run.start` for all six:
  **rc=0** each; 10 raw logs per mock snapshot, 4 per real; zero unexpected SEVERE/ERROR.
  Only the 5 classified platform `SyncViewManager ... already disposed` lines in each
  `OnboardingNegativePaths` mock log (261 and 263), matching `e2e_clean_audit_recheck.txt`.

### 3.3 Unit archive — intact and consistent with report
- Independent parse of `unit_full_phases2_7/results/TEST-*.xml`: **83 suites, 607 tests,
  0 failures, 0 errors, 6 skipped**; matches `summary.txt`; `gradle.log` ends
  `BUILD SUCCESSFUL in 57s`; `run.start` 21:20:30; all production files predate it.
- `SettingsTestTranslationModelResolutionTest` and `SourceOrderApplyTest` XMLs present.

### 3.4 Workflow static validation
- PyYAML `safe_load` succeeds; job `ui-tests`, 2 matrix legs (2026.1/testUi, 2026.3.2/testUiCurrent),
  `runs-on: ubuntu-latest`, timeout 75, marker creation before test run, guard step folded
  command parsed exactly as above and passing `--allow-nonwindows-crop-fallback`, OCR and raw-log
  steps unchanged. Transcript's static line-number summary matches current file lines 13, 14,
  67, 74, 80, 81, 85, 90, 91.

### 3.5 Hygiene / scope / evidence markers
- `git status`: HEAD `ea3c73dd`, branch `feature/e2e-ui-testing`, no upstream, zero staged files
  (`git diff --cached --name-only` empty); frozen paths (`RoutingMode.kt`, `src/generated`,
  `eval/dataset`, `eval/steering`) have zero status entries.
- Real diagnostics: 4 preflight lines per real snapshot with `version=0.40.7`,
  `resolvedByFamily={translategemma-12b=translategemma:12b-opt, index-translate-9b=index-translate:9b-opt}`,
  `settingsTestTag=index-translate:9b-opt`, `psBefore=[]`, `freeDiskGb` values above; 4 seeded
  `timeoutSeconds=300` lines; `prerequisitesObserved='Ollama 0.40.7 answering'`; zero
  `[e2e-mock-ollama]` markers in real diagnostics and zero `[e2e-real-ollama]` markers in mock
  diagnostics. Mock snapshots each contain 10 fresh-config lines.

## 4. Minor notes / residual risks (non-blocking, no new regressions)

- **P2-minor (doc precision):** report §1 Phase 6 bullet (`check_ui_test_results.js`: "...JUnit XML
  stderr checks failing on activation/crop fallback lines", lines 106-107) and §2.2 (guard "fails
  on ... any `[e2e] screenshot crop fallback` line", lines 180-182) do not mention the explicit
  Linux CI exception. §2.5 documents the flag correctly, so this is wording precision only;
  suggest adding "(crop fallback is allowed only when the Linux CI flag is passed)".
- **P2-minor (pre-existing, unchanged):** `e2e_xml_guard_validation.txt` still abridges the
  cross-mode negative output (shows 3 bullets, omits the 7-bullet/`expected N testcases, found M`
  lines; I reproduced the full behavior) and the last negative fixture state lives in gitignored
  `build/tmp/guard_final_fail` (currently crop-injected, `failures=0`). Not a closure item for
  this round, but it limits standalone auditability of the transcript.
- **Residual risks unchanged and disclosed:** hosted GitHub Actions/openbox/Xvfb, Linux Starter/
  Java 25 provisioning, real OCR with tesseract, and Linux IDE log formats remain unexecuted;
  real cleanup unload branch is structurally unexercised; real platform SEVERE propagation is
  wiring-only; real mode remains four happy-path functional smokes with no request recording.
  These match the report's §3 boundaries.
- No new unsound claims, no test weakening, no fabricated evidence, no source/test/baseline
  changes after the final runs beyond script/workflow/report edits.

## 5. Limits of this review

- I did not run any Gradle `test`/`testUi`/`testUiCurrent` task, any IDE, or the hosted GitHub
  Actions workflow (read-only review scope; no commit/push authorization). Verification is
  file/artifact inspection plus independent Node/Python/shell re-execution of the guards and
  audits.
- Hosted Linux behavior is established from source + guard + workflow + fixtures, not from a
  hosted CI run.
