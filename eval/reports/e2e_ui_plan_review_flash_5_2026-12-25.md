## Verdict: SOUND

Read-only focused re-review of `eval/plans/2026-12-25-e2e-ui-testing.md` against `eval/reports/e2e_ui_plan_review_flash_4_2026-12-25.md`. No repository files were modified.

### Review 4 P1/P2 fold-in verification

**P1.1 — Custom `testUiCurrent` wiring / separate compilation: correctly folded.**
- `eval/plans/2026-12-25-e2e-ui-testing.md:91-121`: task registration sets only `type`/`version`; explicitly relies on IPGP 2.20.1 auto-created `testUiCurrent` source set, automatic Starter/product classpath, sandbox/results wiring, and explicitly forbids overriding `testClassesDirs`/`classpath`. Removes the speculative manual `testFramework(Starter)` premise.
- Shared/per-target layout is consistent: `src/testUiShared/{kotlin,resources}` plus same-FQN `TargetIdeAdapter.kt` in `src/testUi` and `src/testUiCurrent`, with both IPGP-created source sets configured to include shared dirs before compile (`:112-121`, `:139-142`).
- Gate 1 verifies `compileTestUiKotlin` **and** `compileTestUiCurrentKotlin`, separate target outputs, shared dirs, and resolved Starter 261/263 product artifacts (`:145-162`); Gate 2 repeats both compile checks (`:318-320`).
- “Compile once/share classes” language is gone except as an explicit invalidation warning (`:112`); §8/§11/§12 are updated (`:612-615`, `:701-705`, `:741-764`).

**P1.2 — Target-specific Starter adapters: correctly folded.**
- `:63` and `:172-205`: 2026.1 adapter uses `IdeProductProvider.IU` + 4-arg `CIServer.reportTestFailure`; 2026.3.2 adapter uses product-artifact `com.jetbrains.intellij.tools:ide-starter-product-idea-ultimate:263.9005.84` `IdeaUltimate` + 7-arg `reportTestFailure`; both retain fail-on-IDE-exception behavior. Shared `BaseUiTest` does not statically reference either selector/CIServer signature.
- Exact artifact/import and `TestCase`/`CIServer` incompatibility rationale are recorded in §2, §4.1, §10 (`:685-692`) and §12; compile-time verification is required in Gates 1/2.

**P1.3 — CI per-target diagnostics/cache wording: correctly folded.**
- `:549-556` matrix defines per-target `results`, `reports`, and `screenshots`; step 6 passes `${{ matrix.results }}` to the XML guard (`:586-591`); step 7 uploads `${{ matrix.reports }}/`, `${{ matrix.results }}/`, `${{ matrix.screenshots }}/` with per-IDE artifact names (`:592-597`).
- Cache claim is concrete: Starter installers under `out/ide-tests/installers` are not Gradle dependency cache; no unverified matrix-separated Gradle cache assumption (`:558-561`, `:672-674`).

**P2.1-P2.5 — correctly folded.**
- Dual-target wording fixed in §6.2 (`:411-413`) and §10 (`:672`).
- Screenshot collisions addressed via per-task `ui.test.screenshots.path`, target-token filenames, Gate 3 target dirs, CI matrix paths, and run-specific evidence snapshots (`:125-128`, `:219-222`, `:351-352`, `:535-538`, `:549-556`).
- Explicit configuration names `testUiRuntimeOnly` / `testUiCurrentRuntimeOnly` conditional on the documented Vintage/runtime error (`:122-124`, `:614-615`).
- `ide.test.version` clarified as product marketing version, not build number, verified in Gate 1 and validated/fail-loud in adapters (`:160-162`, `:199-203`).
- Fallback and review-log language refreshed; fallback explicitly retains per-target adapters rather than only changing a Gradle version property (`:132-135`, `:557-558`, `:741-764`).

### Design coherence and Gate 1-4 / CI consistency
- The per-target source-set/adapter design is internally coherent: one shared source tree, one adapter per source set with no duplicate class in a single compilation, auto-wired `testUi`/`testUiCurrent` tasks, no manual classpath/testClassesDirs overrides, and separate compilation against Starter 261 vs 263 product artifact.
- Gate 1-4 task names, XML result dirs (`testUi` / `testUiCurrent`), screenshot dirs, and target matrix names match the CI matrix and XML guard. Gate 4’s 5 expected testcases per target (4 scenarios + mock-contract test) agree with §4.2 and Gate 5. No remaining contradictions found.

### Findings
- P0: None.
- P1: None.
- P2: None requiring edits.