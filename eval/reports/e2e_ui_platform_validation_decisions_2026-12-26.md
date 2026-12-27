# E2E UI Platform Validation Decisions (2026-12-26)

Context: Phase 7 of `eval/plans/2026-12-26-e2e-ollama-modes.md`. No commit or push was
authorized by the operator, so hosted GitHub Actions execution could not be launched; the
attempt and exact output are retained at
`eval/reports/e2e_artifacts_2026-12-26/phase7_ci/hosted_validation_attempt.txt`
(`gh workflow run "UI E2E Tests" --ref feature/e2e-ui-testing` → workflow not found on remote,
remote branch absent, local commit `ea3c73dd54786e127838ce6115fc9b8d54ed6d52`).

## Decisions

1. **Supported IDE matrix:** keep the two pinned target lines (`2026.1` / `testUi`, Java 21 JBR;
   `2026.3.2` / `testUiCurrent`, Java 25 Zulu). Do not claim a future-version line without a
   measured Starter/Driver/API compatibility pass. Android Studio (`runAndroidStudio`
   2026.1.3.6) remains out of the E2E gate until a dedicated Starter/Driver/Swing accessibility
   validation is planned.
2. **Linux hosted CI:** workflow installs `xvfb openbox tesseract-ocr`, creates a run-start
   marker, runs `--rerun-tasks --no-configuration-cache`, then enforces XML manifest/count,
   freshness, screenshot PNG/dimension/count, OCR sanity, and retained raw log gates. Job
   timeout raised to 75 minutes to bound cold Gradle/IDE distribution downloads. Hosted
   execution is **not yet verified** because no push was allowed; this is an explicit boundary,
   not a claim of CI success.
3. **Windows local path:** only Windows local evidence validates real OS window activation and
   cropped screenshots; `WindowActivation` is a no-op elsewhere and screenshot crop falls back
   to the full capture with an explicit `[e2e] screenshot crop fallback` log line rather than
   silently saving an uncropped image.
4. **macOS:** untested; not claimed in CI. Starter/Driver focus, activation, and screenshot
   cropping require a separate platform validation pass.
5. **Fixture Gradle distribution / network variability:** the minimal fixture intentionally
   carries no Gradle wrapper or Android plugin so IDE import stays offline-light; the IDE still
   provisions a Gradle distribution depending on its bundled version. Pinning a wrapper/cache
   is deferred because any committed wrapper jar/distribution adds network and repository
   coupling; the CI 75-minute timeout and `--rerun-tasks` freshness marker bound the variability
   for the current mock suite.
6. **Parallelism:** mock binds the product default loopback `127.0.0.1:11434`; tests remain
   serial and fail loudly if a real Ollama occupies the port. No parallel execution is claimed.
