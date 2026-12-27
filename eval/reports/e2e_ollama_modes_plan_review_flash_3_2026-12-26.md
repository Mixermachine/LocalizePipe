## Verdict: SOUND WITH MINOR NOTES

Phase 1 (including the newly authorized §4.3 production fix) is sound and implementable. No P0/P1 blocker remains. The prior review-1 and review-2 findings are folded, the §4.3 fix matches the actual production code and is minimal, and base-tag prerequisites are removed consistently. The notes below are P2 clarifications that should be folded during implementation or before Gate 3.

### P0 — None

### P1 — None

### P2 — Minor notes / clarifications

1. **Preflight wording still says base tags are preferred, contrary to tuned-first product resolution.**
   - References: plan §4.2 line 284; `ModelRouting.kt:50-104` (`resolveReference`/`candidatesFor`), `:111` (`tagFor`), `:168-203` (`effectiveModel`).
   - `InstalledModels.resolveReference` prefers a profile-tuned candidate first, then exact tag, aliases, `-opt`, HF pulls, copies. The plan says "(base tags are preferred when installed, otherwise HF/alias/variant references accepted)", which could lead preflight to implement base-first selection and disagree with Settings Test/tool-window when a tuned variant exists.
   - Correction: state that any installed reference for the family is accepted and resolution must use product `InstalledModels.resolveReference`/`ModelRouting.effectiveModel`/`tagFor` (tuned-first, then exact/alias/`-opt`/HF/copy); verify the resolved call tag is actually in the installed set (`installed == true`).

2. **Regression-test seam and stub mechanics need to be explicit, and the test should not depend on host hardware.**
   - References: plan §4.3 lines 371-381, Gate 1 line 560, Gate 2 lines 568-570; `LocalizePipeSettingsConfigurable.kt:765` (private `executeTestTranslation`), `:962` (private `TestTranslationResult`), `:946` (internal `SettingsSnapshot`), `:794-801` (live disk/RAM detection); `LocalAiTranslationService.kt:292-299` / `:324` (post-row unload), `OllamaModelAvailabilityChecker.kt:81`, `:149`.
   - Invoking the full Settings Test path calls `ModelRouting.feasibility` with live `TranslateGemmaSizingGuide.detectAvailableStorageGb()` / `detectTotalSystemRamGb()`; on a host with < ~8.7 GB RAM or < ~14.5 GB free disk the test returns `cannot run here` instead of `Test succeeded`, making a normal unit test host-dependent. The stub also needs to serve `/api/show` POSTs and both `/api/generate` forms (prompt-bearing translation and the default keep-alive-off unload `keep_alive:0`).
   - Correction: spell out the minimal seam (e.g. make `executeTestTranslation`/result internal, or extract an internal resolution helper) and make the test hardware-independent (inject/stub feasibility inputs or test resolution/provider wiring separately from the hardware gate); have the stub handle `/api/tags`, `/api/show`, prompt-bearing `/api/generate`, and unload `/api/generate`, and assert the installed HF reference on the prompt-bearing generation request. Also note that "fails on baseline" via a newly added seam may just be a compile failure; prove red by reverting only the provider wiring or by using a seam present on both sides.

3. **Profile regression assertion is conditional although the fix mandates profile fetching.**
   - References: plan §4.3 lines 363-366 vs line 377 ("if profiles are fetched").
   - Since the required fix explicitly fetches `/api/show` profiles, the regression test should unconditionally stub `/api/show` and cover profile-aware tuned preference (e.g. tuned variant selected over base when both are installed) in addition to the HF-only/no-base case; otherwise profile handling is not actually exercised.

4. **Unreachable-`/api/tags` expectation is ambiguous.**
   - References: plan §4.3 line 379.
   - For reachable tags with only HF 9B, the request must use the HF reference. For unreachable `/api/tags`, current behavior is `InstalledModels.Unknown` and catalog base-tag fallback (`ModelRouting.kt:111-114`), with no `/api/show` lookups. The phrase "with no base-tag fallback regression" could be read to forbid that existing `Unknown` behavior.
   - Correction: state both expectations explicitly: HF-installed + reachable → HF reference; unreachable `/api/tags` → `Unknown` and unchanged existing base-tag/feasibility behavior (no `/api/show`).

5. **Preflight hardware gate should explicitly fail closed on unreadable measurements.**
   - References: plan §4.2 lines 293-300; `HardwareReport.kt:44-57` (`Requirements.evaluate` treats `null` as `Met`, advisory), `HardwareProbe.kt`/`TranslateGemmaSizingGuide.detect*` return nullable values.
   - If preflight uses `HardwareRequirements.evaluate`, a `null` RAM/disk measurement would pass by design, contradicting the fail-closed preflight contract.
   - Correction: state that null/unreadable RAM or free-disk measurements fail preflight with an actionable message and recorded unknown/required values; use `TranslateGemmaSizingGuide.detect*`/explicit checks or treat any `null` as failure.

6. **Avoid assuming `internal` product helpers are visible from `src/testUiShared`.**
   - References: plan §4.2 lines 285, 293 ("fixed Settings-Test resolution path", "product probes/helpers"); `OllamaModelAvailabilityChecker.kt:12` (internal object), `HardwareProbe.kt:30` (`internal object SystemHardwareProbe`); `build.gradle.kts:185-190` (adds main output to compile classpath, no explicit Kotlin friend-path/`associateWith`).
   - Preflight in `testUiShared` can use public APIs (`ModelRouting`, `InstalledModels`, `OllamaModelProfile.from`, `ModelCatalogGenerated`, `TranslateGemmaSizingGuide`, `HardwareRequirements`). Calling internal helpers such as `OllamaModelAvailabilityChecker` or `SystemHardwareProbe` may not compile unless friend-path visibility is configured.
   - Correction: state that test-side preflight uses public product APIs (or verify/explicitly configure Kotlin friend-path access); do not rely on internal helpers being accessible from `testUiShared`.

### Prior findings resolution and authorized production-fix feasibility

- **Review-1 and review-2 findings are correctly folded.**
  - Hardware/disk wording now explicitly distinguishes `ModelRouting.feasibility` (RAM only once required families are installed; `ModelRouting.kt:283-300`) from the separate fail-closed free-disk preflight gate (`plan :84-92, :293-300, :590-594, :690`).
  - Tool-window fail-fast on visible `Errors`/row `Error`, collection of row/log diagnostics, and the statement that 630 s is a single-row formula rather than a four-row guarantee are present (`:335-341, :429-434, :687`).
  - All Settings Test failure statuses are enumerated (`Test failed:…`, `"<mode> cannot run here: …"`, `"Test completed, but no translation text was returned."`, other error/status text) and post-run `/api/ps` is fail-closed (`:274-275, :321-323, :437-442`).
  - Test-owned tag set covers required small-hybrid families across base/`-opt`/alias/HF spellings with profile resolution and concrete tag recording (`:307-313`); unexpected models are never unloaded.
  - Version precision and malformed `/tags`/`/ps` fail-closed rules are folded (`:272-280, :405-409, :468-472`).
- **§4.3 bug and fix match actual code.**
  - `executeTestTranslation` (`LocalizePipeSettingsConfigurable.kt:765-838`) resolves `installedForTest` with `/api/tags` only for feasibility (`:790-793`) and constructs `LocalAiTranslationService(tempSettings, sourceLocaleTagProvider = …)` without `installedModelsProvider` (`:808`), so it defaults to `InstalledModels.Unknown` (`LocalAiTranslationService.kt:45`) and `tagFor` returns the catalog base tag (`ModelRouting.kt:111-114`).
  - Resolving `/api/tags` once and `/api/show` profiles via `OllamaModelAvailabilityChecker.installedModelNames`/`installedModelProfiles`, constructing `InstalledModels.Known(names, profiles)`, and passing `installedModelsProvider = { installedForTest }` is correct and minimal. It mirrors the tool-window path (`LocalizePipeToolWindowController.kt:103-115`), keeps feasibility and translation consistent (including tuned preference / CPU-pinned detection in `feasibility`), and does not alter model routing, prompts, or UI behavior beyond consistent installed-set use.
  - Ripple checks: prompt template resolution for HF references works via `ModelRouting.familyForTag`'s `hf.co/` branch (`ModelRouting.kt:360-366`); the post-row unload now targets the real HF/variant tag; `SeverityEvaluator` sees the same installed set as normal paths; existing mock `/api/show` handler (`MockOllamaServer.kt`) returns empty profiles so mock Settings Test still resolves the base tag and existing mock assertions remain valid.
- **Exact-base-tag prerequisite removal is consistent.**
  - No section requires `index-translate:9b` as an installed alias. Mentions at `:77` (bug context), `:134` (local probe), `:288` (explicitly not required), `:360` (bug description), `:375` (regression test excludes it), `:437`/`:623` (failure diagnosis), and mock-only expectations are appropriate.
- **Rest of Phase 1 and §9 remain coherent.**
  - Mode property, profile seam, context/config reset and timeout seeding, cleanup safety, XML guard, evidence routes, gates, and authorized-scope language are consistent; baseline snapshot requirement correctly includes the existing `LocalizePipeSettingsConfigurable.kt` accessibility-only diff and untracked `intentionDescriptions`.
  - §9 phases remain aligned: Phase 3 keeps Settings Test negative paths; Phase 4 keeps Settings apply/persistence and routing/model controls; Phase 6 keeps `/api/show` contract expansion; no phase still assumes a base-tag prerequisite or contradicts the §4.3 fix.

### Checks not statically verified

- No Gradle/tests were run (per instructions): property wiring, output/binary-result directory isolation, XML guard execution, and Kotlin friend-path visibility for `testUi`/`testUiCurrent` were not executed.
- No real Ollama/GPU contact: daemon version, `/api/ps`, cold-load latency, GPU fallback, and real model outputs (`Einstellungen`, etc.) were not verified. I only confirmed local manifests read-only (`translategemma/12b`, `translategemma/27b`, `hf.co/IndexTeam/Index-Translate-9B-GGUF/Q4_K_M`, HF 35B; no base `index-translate:9b`) and that nothing is listening on `11434`.
- Host RAM/disk figures (~30.6 GB / ~78.9 GB) were taken from the plan and not re-measured.
- The proposed regression test seam and test UI source-set compilation were not compiled; P2-2/P2-6 address the connected risks.
- No files were modified, staged, or committed.