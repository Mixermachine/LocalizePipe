**Verdict: SOUND WITH MINOR NOTES** — no P1/P2 blockers remain in the final fix delta. No files were edited and no builds/tests were run.

### Verification by item

1. **VerifyPage credential sanitization and Run restoration — sound**
   - `OnboardingWizard.kt:963-967` sanitizes `gateFailure` and `result.exceptionOrNull()?.message` (blank → `"no answer"`); `OnboardingWizard.kt:977` sanitizes the `installedTags` failure URL; `TargetPage` at `:553` already sanitized. `OllamaEndpoint.sanitizeForMessage` (`OllamaEndpoint.kt:64-96`) redacts userinfo/query/fragment and filters control chars/bounds length. No remaining credential echo path inside VerifyPage failure rendering.
   - Run-button restoration is sound: `onEnter` (`:855-867`) re-enables Run and restores `passedStatusText` when `passed=true`; `onLeave` (`:869-873`) sets `pageActive=false`, cancels `activeRun`, and increments `generation`; worker and EDT-callback guards (`:939, :943, :947`) discard stale results. Both tests (`OnboardingProcessManagementTest.kt:507-525`, `:527-562`) exercise the intended paths.

2. **P3 fixes**
   - `SettingsModelsPanel.kt:496-503`: fixed correctly — a non-null seam returning `null` flows to `isSupported(null)` (“Ollama is not answering”); `daemonVersion` is only called when the seam itself is null. **Minor:** no test pins the seam-returns-null case (`SettingsModelsProcessGateTest.kt:65,183` only throw/non-null); add one to prevent regression.
   - `doc/OLLAMA_PROCESS_MANAGEMENT.md`: non-Ollama-listener wording (`:44-46`), removed MCP claim (no MCP claim remains), and version scope (`:92-94`) are accurate. **Minor overclaim remaining:** `:68-70` says Start is shown “whenever … no supported version answers”, but `TargetPage.updateStartButton` (`OnboardingWizard.kt:534-540`) shows Start only when `version == null`; an old answering version hides Start (asserted by `OnboardingProcessManagementTest.kt:198-199`). Reword to “when the endpoint does not answer at all; an older answering daemon shows update guidance instead.”
   - Doc `:88` real-Windows verification claim is acknowledged as pending post-smoke and not counted as a finding.

3. **E2E changes**
   - `OllamaProcessManagementMockE2ETest.kt`: `activeProjectName` is correct (`BaseUiTest.kt:197,278`, project dir name); old `"LocalizePipe"` activation is gone. Fake build now fails loudly (`:500-535` throw if csc/node missing). **Minor hygiene:** KDoc `:30-33` still says “when … can be built locally”, return type stays `FakeOllama?`, and the `if (fake != null)`/`else` branches (`:220`, `:322`, `:337-342`) are now dead. Linux CI sets up Node 22 (`.github/workflows/ui-tests.yml`), so CI risk is low; other mock runners without node will fail by design.
   - `OnboardingNegativePathsMockE2ETest.kt:262-267`: Linux/other hosts still require Escape; Windows clicks `NotNow`. No Linux CI weakening; **minor** stale wait description `"Escape + Continue setup…"` at `:270` on the Windows branch.
   - `BaseUiTest.kt` diff is only `normalizedDialogText` (`:708-713`); `WindowActivation.kt` has no diff — revert confirmed.

4. **`RealOllamaProcessSmokeTest.kt`**
   - Hermetic safety: sound — env check at `:78-80` runs before any service/probe; class initialization only creates an `HttpClient` and a string.
   - **Minor cleanup/coverage:** `orphanPid` is only assigned for 11456/11457 phases (`:119,191,216`); phases on 11434/11455 rely on `stopOwned`/`dispose` for failure cleanup (`:173-175`). Set `orphanPid` immediately after first/custom starts. `customPid` (`:169`) is not asserted non-null before `waitUntil` (`:171`). Also no post-stop no-descendant check or post-stop `/api/ps` empty check (only `:145` while running), whereas plan §4.4/§5 asks for descendant/no-orphan assertions; `version == null` is the only post-stop proof (`:154,171,218`).

5. **Regressions / remaining P1-P2**
   - None found in the reviewed delta. One pre-existing, out-of-delta note: non-process failure paths still echo a credentialed configured URL (`LocalizePipeSettingsConfigurable.kt:1140`, `LocalAiTranslationService.kt:674`, and model-pull failure text via `SettingsModelsPanel.kt:531`); VerifyPage is clean, but doc `:17`’s general redaction wording is broader than the whole product if those remain.