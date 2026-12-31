## Verdict: SOUND WITH MINOR NOTES

The revised Phase 1 plan resolves the substantive review-1 findings. No P0 or P1 blocker remains. The remaining notes are P2 clarifications/alignment issues that should be folded during implementation or before Gate 3.

### P0 — None

### P1 — None

### P2 — Minor notes / clarifications

1. **Hardware/disk feasibility wording does not match `ModelRouting.feasibility` behavior.**
   - References: `eval/plans/2026-12-26-e2e-ollama-modes.md:77-79`, `:261-265`, `:478-479`, `:504-506`; `src/main/kotlin/de/aarondietz/localizepipe/translation/ModelRouting.kt:283-299`; `LocalizePipeSettingsConfigurable.kt:790-808`.
   - `ModelRouting.feasibility` sets `diskProblem = null` whenever `missing.isEmpty()`. The real Settings Test passes `installedForTest = Known(tags)`, so once both required families are installed the product does **not** enforce free disk; it enforces RAM (`8.7 GB`) only. Onboarding/Models hardware warnings use `HardwareRequirements` (`14 GB` RAM / `15 GB` disk), a different threshold.
   - Correction: state explicitly that preflight must compare measured free disk against `feasibility.storageGb` itself (or call the helper with missing families / use `HardwareRequirements`), and align the threshold/report wording. Do not claim “same product rules” for free disk when the product helper ignores it for installed families. The stricter preflight is safe, but it is an additional gate, not Settings Test behavior.

2. **Real tool-window wait/fail-fast derivation needs a sharper bound.**
   - References: plan `:289-293`, `:341-349`; `LocalAiTranslationService.kt:458-475` (retry attempts), `:274-283` and `:679-688` (`shouldAbortRemainingRows` only aborts on “Run `ollama pull`”), `:535-552` (GPU→CPU fallback adds an extra attempt), `LocalizePipeToolWindowController.kt:635-666`.
   - The 630 s derivation covers one row's `300 s × (retryCount+1)`. In the tool-window scenario there are four rows; if row 1 times out, the product continues to rows 2–4 rather than aborting. A GPU allocation failure can also add another `/api/generate` attempt within one provider call. The plan's tool-window text says to poll error rows/status but does not explicitly say to abort immediately when `Errors`/row `Error` becomes visible.
   - Correction: make real tool-window polling fail immediately on visible `Errors`/row `Error` state/messages (while still including row message and IDE/plugin log tail), and state that 630 s is a deadline tied to the single-row formula / fail-fast path rather than a guarantee covering four sequential timeouts or the GPU fallback retry.

3. **Enumerate all Settings Test failure statuses and keep cleanup `/api/ps` fail-closed.**
   - References: plan `:350-353`, `:283-284`; `LocalizePipeSettingsConfigurable.kt:804-805`, `:818`, `:827`.
   - Besides `Test failed:`, Settings Test can fail with `"<mode> cannot run here: ..."` (feasibility) and `"Test completed, but no translation text was returned."`. The plan's “error text” is directionally correct but implementation may otherwise wait the full deadline on the feasibility failure path. Also, the preflight fail-closed rule for malformed/non-2xx `/api/ps` should explicitly cover the post-run cleanup query.
   - Correction: list/treat all non-running, non-success status labels as immediate failures with raw status/result; make any post-run `/api/ps` non-2xx/malformed response fail cleanup rather than being treated as empty.

4. **Define the test-owned tag set across variants/Hugging Face spellings.**
   - References: plan `:250-256`, `:272-278`; `ModelRouting.kt:50-104`; `LocalizePipeToolWindowController.kt:103-114`; `OnboardingWizard.kt:720-727`.
   - Product paths resolve models differently: onboarding uses `Known(tags)` without profiles, while the tool window fetches `/api/show` profiles and may prefer a tuned `-opt` variant. “Resolved scenario call tags from preflight” is ambiguous if preflight only inspects `/api/tags` without profiles.
   - Correction: define the test-owned set as the exact Settings base tag (`index-translate:9b`) plus every installed reference whose `ModelRouting` family match is one of the required small-hybrid families (including `-opt`, aliases, and `hf.co/...` pulls), optionally resolving `/api/show` profiles to mirror product preference; record the concrete tags so a product-used variant is not misclassified as unexpected at teardown.

5. **Small precision notes.**
   - Plan `:248`: “raw observed version” should match the product's trimmed `daemonVersion` value (`OllamaModelAvailabilityChecker.kt:122-134`; `HardwareProbe.kt:50-53`), and the Prerequisites match should be literal/escaped rather than treating the version as regex.
   - Plan `:243-245`: explicitly treat a missing or non-array `models` field in `/api/tags` or `/api/ps` as malformed fail-closed, not merely invalid JSON syntax.

## Review-1 findings resolution check

All review-1 P0/P1 findings are substantively resolved in the revised plan:

- **Timeout seeding / effective timeout:** `timeoutSeconds=300` seeding in `options/localizepipe.xml`, reset/delete, derived wait, fail-fast failure sentences, and Gate 3 verification are present (`:231-239`, `:285-297`, `:487-489`).
- **Prerequisites observed version:** profile seam now asserts `Ollama <observed version> answering` using `/api/version` instead of hard-coded `0.35.0` (`:326-328`, `:498-499`).
- **Cleanup safety:** preflight failure skips cleanup; only test-owned currently loaded tags unloaded via exact `POST /api/generate` body; bounded deadlines; unexpected models never unloaded and reported; cleanup failure attaches/fails test (`:269-284`, `:507-509`).
- **Settings Test base tag:** exact `index-translate:9b` prerequisite plus operator decision for variant-only hosts is explicit (`:253-257`, `:474-477`).
- **Context/config isolation:** real-only mode token in Starter context/test names, per-run reset of both config XML files, real seed/reset, mock absence/default 45 s (`:231-239`).
- **Hardware/disk feasibility:** preflight and Gate 3 now require measured hardware facts; only the P2-1 wording/helper nuance remains.
- **Bounded fail-closed HTTP:** connect/read/overall deadlines, non-2xx/malformed failure, fail-closed `/api/ps` addressed (`:240-245`, `:275-284`).
- **Fail-fast failure statuses/raw diagnostics:** success/failure polling and raw diagnostics are specified for onboarding and Settings; tool-window and status-enumeration nuances remain P2-2/P2-3.
- **Review-1 P2 clarifications:** MockOllamaServerTest folding vs unchanged mock behavior is now clear; baseline tracked/untracked accuracy is correct (`git status --short` matches §2); installed/from-Hugging-Face row states and family IDs are specified; evidence route is explicit; Phase 4 additions, `ProviderRemovalNotifier`, dialog/menu items, model-plan-tree candidate, and real-mode boundary notes are present in §9.

### Phase 2–7 outline check

The §9 outline covers the gap register sensibly: Phase 2 mock progress/transient states; Phase 3 failure/negative/navigation/cancellation; Phase 4 toolbar actions, shipped features, Settings persistence and advanced controls; Phase 5 project/data/locale/persistence/multi-project and provider-removal boundary; Phase 6 harness/evidence hardening, Windows crop fallback, Xvfb/focus, notification robustness, locale determinism, watchdog, mock contract completeness, raw log retention; Phase 7 hosted CI/platform matrix/network reproducibility. No blocking phase misplacement found. Boundary notes correctly state real mode is happy-path functional smoke, not a measurement or quality evaluation.

## Residual risks / not statically verified

- **No real Ollama/GPU contact:** Host version, installed tags (base `index-translate:9b` versus `-opt`/HF variants), `/api/ps`, cold-load latency, and GPU fallback behavior are unverified; real-mode feasibility is conditional on host prerequisites.
- **No Gradle/test execution:** Gradle property validation, real-mode output/filter wiring, `--rerun-tasks` behavior, and the mode-aware XML guard were reviewed statically against `build.gradle.kts`, IPGP notes, and `check_ui_test_results.js`, not executed.
- **Real-model outputs:** The canonical German labels (`Einstellungen`, `Willkommen`, `Speichern`, `Abbrechen`) were not observed; Gate 3 correctly requires stopping for operator decision on a valid but different output rather than weakening assertions.
- **Static inspection only:** No file edits, commits, staging, or binding of port 11434 were performed; no test suite files were added or updated.