## Verdict: SOUND WITH MINOR NOTES

Read-only review of `eval/plans/2026-12-24-source-order-translated-xml.md` at `bbf5c7ff` (`feature/source-order-translations`). Working tree contains only the untracked plan/review artifacts; no files modified.

### P0/P1 blockers
None.

All four P1 blockers from review 1 are resolved against the current codebase:

1. **Shared editability gate — resolved.** Rule 8 and Design §3 now define one shared folder-editability predicate used by both `TranslationApplier.ensureLocaleFile` and `SourceOrderSyncManager`, matching the existing applier rules in `TranslationApplier.kt:362-497`: known-profile blocking code set, `UNSUPPORTED`, syntax-valid/approved-legacy with exact qualifier, resolved identity, binding identity agreement, unknown-profile `parsedSyntaxValid` plus binding platform/identity parity, and sibling/duplicate conflict exclusions. Tests cover `UNKNOWN_PROFILE`, `PLAY_UNVERIFIED`/`RUNTIME_UNVERIFIED`, and approved-legacy eligibility. This directly addresses review 1 blocker 1.
2. **Source-order cache lifetime — resolved.** Design §3 specifies a cache owned by `TranslationApplier`, keyed by `(resourceRootPath, kind)`, storing the base `values/strings.xml` signature (`exists`, size, last-modified timestamp) plus success/failure/duplicate/missing results, re-statting on lookup and reparsing only on signature change. Rules and tests cover failure caching, no per-row source reread for streaming apply (`LocalizePipeToolWindowController.kt:119`, `:610-616`), and pickup of base-source edits on the same applier instance. This addresses review 1 blocker 2.
3. **Resource root and injectable setting seam — resolved.** Design §3 passes `resourceRootPath` from the verified `row` into `upsertString` (current signature at `TranslationApplier.kt:592-598` lacks it) and adds an injectable `sourceOrderEnabled: () -> Boolean` constructor seam with production default and light-test fallback. Tests verify both new-file and existing-file rows with explicit predicate injection. This addresses review 1 blocker 3.
4. **Malformed localized-file contract — resolved.** Rule 4 and Design §3 now separate auto-apply fallback behavior (write normal `upsertStringText` output un-reordered, including missing-root rewrite behavior) from one-shot manager behavior (skip malformed/unsupported targets byte-for-byte untouched). Tests #2 and #3 cover both paths explicitly. This addresses review 1 blocker 4.

Folded non-blocking notes from review 1 are also addressed:

- `changed=false` semantics for value-only updates are explicit in rule 3/Design §3 and tested.
- XML edge cases (self-closing strings, inline markup/CDATA, BOM, PIs, blank names, comments/trivia, name decoding) are specified in rule 5/Design §2 and pinned by tests.
- Manager result/progress/write semantics are defined (Design §4), including settings-load failure (`SourceChangeMarkerManager.kt:102` precedent) and independence from scan include toggles.
- Manager write resilience and read/write phase separation are specified; per-file `try/catch` and concurrent-edit guard are tested.
- Headless UI seams are specified: runner/task-launcher override and summary presenter override, with disabled-state and summary assertions (Design §5).
- Implementation report path and operator implementation authorization are now explicit in Tests #5.

### Non-blocking notes

1. **Severity wording for the known-profile blocker set.** `TranslationApplier.ensureLocaleFile` filters by `it.code in setOf(...)` without checking severity (`TranslationApplier.kt:450-458`), while `StringsXmlScanner` filters `severity == BLOCKING && code in blockerCodes` (`StringsXmlScanner.kt:95-105`). Rule 8 says “no blocking issue code”; clarify that the shared predicate matches the applier’s code-only check (notably a `STALE_BINDING` warning is currently refused by the applier). Also note the applier’s explicit code set does not include `RUNTIME_MISMATCH`/`PLAY_REJECTED`; keeping the shared predicate authoritative preserves exact applier behavior.
2. **Cache parse-count test seam.** Design §3 names only the boolean predicate seam; Tests #2 requires a parse counter. Consider naming an injectable source loader/parse-count seam (or testing an internal cache class directly). Also note that `exists + size + timestamp` invalidation can theoretically miss a same-size same-timestamp edit on coarse filesystems; using VFS refresh/`modificationStamp`-aware re-stat or documenting the tradeoff would make the cache test and behavior more robust.
3. **Scope of “every LocalizePipe write”.** Rule 3 says “every LocalizePipe write to a localized `strings.xml`”, but rule 10 excludes deletion logic and `addLanguage` only creates an empty scaffold. Wording should explicitly scope ordering-on-write to translation apply/upsert writes, while deletion preserves remaining relative order and `addLanguage` needs no reorder.
4. **Manager read-phase document handling and conflict counts.** Design §4 specifies the applier’s write pattern; explicitly state the read phase also prefers open-document text (`FileDocumentManager.getDocument(...).text`) over disk text so unsaved editor contents are respected and the concurrent-edit check is meaningful. Also state whether a concurrent-edit mismatch increments `skippedFiles` or only `errors`.
5. **Headless UI task lifecycle.** If `ProgressManager` executes `Task.Backgroundable` synchronously in a light test, a latch-based runner override can deadlock; asserting the disabled state from inside the runner override (or using an explicit task-launcher seam) would make the test deterministic regardless of platform test mode. Mirror `runSourceChangeMarkerMaintenance`’s `onCancel`/`onThrowable` re-enable and error-dialog paths.
6. **XML edge-case choice pinning.** Rule 5 allows each edge construct to be “supported ... or cause an explicit unsupported/no-write result”; tests should pin a single concrete choice per construct. Note that existing `upsertStringText` matches only paired double-quoted `name` attributes (`TranslationApplier.kt:741-745`), so self-closing or single-quoted localized keys remain an existing upsert limitation; the helper should treat them consistently and tests should avoid claiming replacement semantics for them.
7. **Default predicate lookup safety.** Design §3 says service lookup “when available, else false in light tests”; specify a null-safe lookup (`runCatching { app.getService(TranslationSettingsService::class.java)?.sourceOrderSyncEnabled() }.getOrDefault(false)`) because platform tests do not discover `@Service` classes (`SettingsPanelRenderTest.kt:22-36`), or pass the controller’s existing `settings` instance explicitly in production (`LocalizePipeToolWindowController.kt:51`).

### Checks that passed

- Setting placement in `TranslationSettingsService.translationState` and `LocalizePipeSettingsConfigurable` Advanced body after Quality (`LocalizePipeSettingsConfigurable.kt:247-253`) is compatible; no onboarding changes are requested.
- Base `values/strings.xml` source-order scope, extras-after-source, duplicate preservation, `translatable="false"` inclusion, and duplicate-source failure semantics are internally consistent with `StringsXmlValueExtractor` / scanner behavior.
- Discovery/manager structure aligns with `FilenameIndex`-based `SourceChangeMarkerManager` and scanner leveraging the same `ResourcePathClassifier`.
- Verification plan matches `eval/scripts/run_gradle_visible.bat` usage and AGENTS visible-console/frozen-path requirements; report path and authorization recording are explicit.