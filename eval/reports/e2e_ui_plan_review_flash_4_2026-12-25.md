## Verdict: REVISE

Scope note: review only; no repository files were modified. I checked the amendment against the repo, IPGP 2.20.1 task/extension bytecode and docs, and Starter artifacts `261.22158.277` / `263.9005.84` (including `ide-starter-product-idea-ultimate:263.9005.84`).

### P0
None.

### P1 — required fixes

1. **Custom `testUiCurrent` wiring and “compile once / share test classes” are wrong for IPGP 2.20.1 and the two Starter versions.**
   - **Plan references:** `eval/plans/2026-12-25-e2e-ui-testing.md:91-115`, `:138-139`, `:158-171`, `:555-557`, `:633-635`, `:675-679`; repo `build.gradle.kts:3-7,22-26`.
   - **Verified behavior:** IPGP 2.20.1 `TestIdeUiTask.Companion.register()` creates/uses a source set named after the custom task (`testUiCurrent`), calls `configureUiSourceSet` (which automatically adds `TestFrameworkType.Starter` resolved closest to the entry’s target platform), sets `testClassesDirs` to that source set’s output, and sets `classpath = files(sourceSet.runtimeClasspath, task.intellijPlatformClasspathConfiguration)` with `useJUnitPlatform()`. The docs state custom `extraUi` uses `src/extraUi`, not `src/testUi`. The custom entry also automatically gets `archiveFile = buildPlugin.archiveFile`, `prepareSandbox_testUiCurrent`, and result dir `build/test-results/testUiCurrent`.
   - The plan’s `task { testClassesDirs = testUiSourceSet...; classpath = testUiSourceSet.runtimeClasspath }` action overrides IPGP’s `configureEach` configuration (Gradle registration actions run after `configureEach`), dropping the custom entry’s 2026.3.2 platform classpath and target-resolved Starter/product dependencies; it also leaves the auto-created `testUiCurrent` source set compiled but unused. Gate 1 only checks `compileTestUiKotlin`, not `compileTestUiCurrentKotlin`.
   - **Binary incompatibility:** the plan’s “same compiled test classes” approach cannot work across Starter versions. `TestCase`’s constructor descriptor changed with the added `SdkObject` parameter between 261 and 263 (`(IdeInfo, ProjectInfoSpec, Iterable, boolean, int, DefaultConstructorMarker)` vs `(..., SdkObject, int, DefaultConstructorMarker)`), and `CIServer.reportTestFailure` changed from 4 parameters to 7. Classes compiled against 261 Starter cannot run on 263 Starter (and vice versa).
   - **Required fix:** remove the manual `testClassesDirs` / `classpath` override and rely on IPGP’s automatic custom-entry wiring. Configure the auto-created `testUiCurrent` source set to include the shared test sources/resources plus target-specific adapter source directories; ensure the source set is created/configured before `compileTestUiCurrentKotlin` is invoked; update Gate 1 to verify both `compileTestUiKotlin` and `compileTestUiCurrentKotlin`. Remove “tests compile once / both tasks run same compiled test classes” wording and update §8/§11/§12 accordingly. Do not use `testUi`’s runtime classpath for `testUiCurrent`. Also remove the speculative “explicit `testFramework(Starter)` / custom-entry classpath may be needed” premise: Starter wiring is automatic for these entries; verify it rather than replacing it.

2. **The dynamic Starter selector and `CIServer` override cannot be statically shared across 2026.1 and 2026.3.2; target-specific compilation/adapters or deliberate reflection/proxy are required.**
   - **Plan references:** `eval/plans/2026-12-25-e2e-ui-testing.md:62`, `:151-171`, `:620-625`, `:678-679`.
   - **Verified Starter facts:**
     - `261.22158.277` contains `com.intellij.ide.starter.ide.IdeProductProvider` (`IU`), but lacks the 262+ product artifacts, so `IdeInfo.IdeaUltimate` is not available on the base `testUi` classpath.
     - `263.9005.84` no longer contains `IdeProductProvider`; `IdeInfo.IdeaUltimate` is a Kotlin extension property only in `com.jetbrains.intellij.tools:ide-starter-product-idea-ultimate:263.9005.84` (Kotlin import `com.intellij.tools.ide.starter.product.idea.ultimate.IdeaUltimate`). IPGP’s `TestFrameworkType.Starter` includes product artifacts only for target builds >=262, so a custom task using `testUi.runtimeClasspath` never sees it.
     - `CIServer` in 261 has `reportTestFailure(String, String, String, String)`; in 263 it is `reportTestFailure(String, String, String, String, SyntheticTestKind, boolean, List<TestMetadata>)`. The plan’s 4-argument override cannot compile against 263, and a 261-compiled anonymous implementation fails on 263.
   - Therefore shared source cannot statically reference both `IdeProductProvider.IU` and `IdeInfo.IdeaUltimate` in one compilation; compiling once against 261 and running with 263 is also broken by the `TestCase`/`CIServer` signatures.
   - **Required fix:** compile shared tests separately in `testUi` and `testUiCurrent`, with small per-target adapter source files: 2026.1 adapter using `IdeProductProvider.IU` and the 4-argument `CIServer` override; 2026.3.2 adapter using the product-artifact `IdeInfo.IdeaUltimate` import and the 7-argument `CIServer` override. Both adapters must keep fail-on-IDE-exception behavior. If reflection/dynamic proxy is chosen instead of adapters, explicitly document why and still account for the `TestCase` constructor descriptor change; do not assume one compiled class set is compatible. Update §2, §4.1, §10, and §12 to state the exact target-specific imports and Starter artifact/classpath dependency.

3. **CI diagnostic upload paths are hardcoded to the baseline `testUi` task and omit the 2026.3.2 target’s results/reports.**
   - **Plan references:** matrix fields at `eval/plans/2026-12-25-e2e-ui-testing.md:502-505` vs unupload step at `:536-541`.
   - The matrix correctly uses `build/test-results/testUiCurrent`, but the unconditional upload step uploads only `build/reports/tests/testUi/` and `build/test-results/testUi/`. With `if-no-files-found: ignore`, the 2026.3.2 job silently uploads no test results/reports HTML.
   - **Required fix:** add/derive matrix report and result paths (e.g. `reports: build/reports/tests/testUi` / `testUiCurrent`, `results: build/test-results/testUi` / `testUiCurrent`) and upload `${{ matrix.reports }}` and `${{ matrix.results }}`; keep per-IDE artifact names. Update screenshot upload paths consistently with the target-specific screenshot fix below. Also make the cache claim concrete: Starter IDE installers are under `out/ide-tests/installers` rather than Gradle’s dependency cache, so do not assume matrix-separated Gradle caches are necessary or configured unless specified.

### P2 — minor accuracy/robustness fixes

1. **Contradictory single-target wording remains in §6.2 and §10.**
   - `eval/plans/2026-12-25-e2e-ui-testing.md:368` says all tests launch “a real IntelliJ 2026.1 process”; change to the target IDE process (2026.1 for `testUi`, 2026.3.2 for `testUiCurrent`).
   - `:609` says the first run downloads “IntelliJ IDEA 2026.1/JBR”; update to include both target IDEs and their download/cache expectations.

2. **Screenshot directory collides across targets and repeated local runs.**
   - The default `ui.test.screenshots.path` at `eval/plans/2026-12-25-e2e-ui-testing.md:180-182` is `build/reports/ui-test-screenshots`, and Gate 3/§6.3 (`:309`, `:491`) inspect screenshots for every target. Both targets and both consecutive anti-flake runs use the same test/milestone filenames, so `testUiCurrent` overwrites baseline screenshots (and run 2 overwrites run 1).
   - Fix by setting a target-specific `ui.test.screenshots.path` in the custom task (or target/version subdirectory) and/or including the target version token in screenshot names; clean or separate runs; update CI upload path accordingly.

3. **JUnit 4 runtime configuration name should be explicit for the custom source set.**
   - `eval/plans/2026-12-25-e2e-ui-testing.md:116-118` refers only to `testUiRuntimeOnly` and “corresponding custom entry runtime if needed”. For an auto-created custom source set the configuration is `testUiCurrentRuntimeOnly`; add both explicit names conditionally if Starter’s Vintage engine/runtime error appears, and do not add speculatively.

4. **Clarify `ide.test.version` value parsing and selector boundary.**
   - `eval/plans/2026-12-25-e2e-ui-testing.md:164-171` mixes build numbers `261`/`263` with `ide.test.version`. IPGP sets `ide.test.version` from `ProductInfo.getVersion()` (the product version, e.g. `2026.1`/`2026.3.2` unless overridden); do not assume it is a build number. Either map the exact marketing versions explicitly or have Gradle set an explicit product selector property, and fail loudly on unknown values. Verify the actual resolved property values in Phase 1 for both tasks.

5. **Refresh stale amendment-log and fallback language.**
   - `eval/plans/2026-12-25-e2e-ui-testing.md:110-112`, `:555-557`, `:633-635`, `:675-681` still describe shared compiled classes/“sharing src/testUi” and “resolved Starter 2.20.1 API verified” without the target-specific compilation/adapters. Update these after applying the fixes above; if the parameterized fallback is retained, specify that it must also select target-specific adapter source dirs/Starter selector, not merely change the Gradle version property.

### Verified items (no change required)

- `type = IntelliJPlatformType.IntellijIdea` for `2026.3.2` is correct for IPGP 2.20.1: `IntellijIdea` is the unified IU type for build 253+, while `IntellijIdeaUltimate` is legacy for pre-253.
- IPGP 2.20.1 automatically wires `archiveFile` from `buildPlugin`, sets `path.to.build.plugin` to that archive, sets `ide.test.version` from `ProductInfo.version` when not overridden, creates `prepareSandbox_testUiCurrent`, and defaults results/reports to `build/test-results/testUiCurrent` / `build/reports/tests/testUiCurrent`.
- Unique Starter context names using `${baseName}-${versionToken}` are valid; Starter’s `ReportingPathUtils.testDirectoryName` replaces `/` and hashes overlong names, and IDE artifact directories already include product/build identity.
- `--rerun-tasks` with per-target XML directories and distinct fresh timestamps is sound, and the XML guard argument `${{ matrix.results }}` is aligned with the matrix fields.