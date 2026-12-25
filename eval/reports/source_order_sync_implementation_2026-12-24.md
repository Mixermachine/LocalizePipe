# Source-Order Sync for Translated XML — Implementation Report

Date: 2026-12-24 (test runs on 2026-12-25 UTC)
Branch: `feature/source-order-translations`
Base: `bbf5c7ff`
Plan: `eval/plans/2026-12-24-source-order-translated-xml.md`
Plan reviews:
- `eval/reports/source_order_plan_review_flash_1_2026-12-24.md` — REVISE (4 P1s, all fixed in plan)
- `eval/reports/source_order_plan_review_flash_2_2026-12-24.md` — SOUND WITH MINOR NOTES (notes folded)

Operator authorization: "Alright, please implement and review" after both required plan
reviews were complete.

## Implemented Behavior

- Plugin-wide, opt-in, default-off `TranslationSettingsService.sourceOrderSyncEnabled` setting
  (`TranslationSettingsService.TranslationState.sourceOrderSyncEnabled by property(false)`),
  exposed through `sourceOrderSyncEnabled()` / `setSourceOrderSyncEnabledFromUi(Boolean)`.
  No onboarding changes.
- Pure raw-slice XML helper (`StringsXmlSourceOrder`) extracts top-level `<string>` source order
  from the resource root's base `values/strings.xml` and reorders localized top-level string
  blocks while preserving XML declaration, BOM, root attributes, indentation, entities, CDATA,
  inline markup, comments/trivia travelling with following strings, non-string resources, extra
  keys (after source-ordered keys, relative order kept), and duplicate localized keys. Malformed
  XML, DOCTYPE, wrong root, duplicate source keys and unsupported top-level content return
  explicit failures/no-write.
- `TranslationApplier` accepts an injectable `sourceOrderEnabled: () -> Boolean` predicate
  (null-safe production default false when service absent) with `@JvmOverloads` so existing
  `TranslationApplier(project)` callers retain binary compatibility. `resourceRootPath` is passed
  into upsert; after the existing read-before-write check and `upsertStringText`, opt-in writes
  apply source-order reorder and write the result once (including value-only updates where
  reorder reports `changed=false`). Source-order failure logs a warning and writes normal
  post-upsert fallback text; translation writes never fail because ordering did.
- Per-applier `SourceOrderCache` keyed by `(resourceRootPath, kind)` stores exists/size/timestamp
  signature (NIO + VFS stamp) plus success/failure extraction; unchanged source is not reread per
  streaming row, failure is cached, and base-source edits trigger re-read/reparse.
- Shared `LocaleFolderEditability` predicate used by both `TranslationApplier.ensureLocaleFile`
  and `SourceOrderSyncManager`: mirrors the applier's exact code-only blocking set, supports
  syntax-valid UNKNOWN_PROFILE folders, PLAY_UNVERIFIED/RUNTIME_UNVERIFIED warnings and approved
  legacy mappings, and excludes unsupported/malformed/binding-invalid/duplicate-sibling folders.
- `SourceOrderSyncManager` performs the one-shot all-translations pass over Android and Compose
  `strings.xml` files independent of project scan include toggles and language disabled flags.
  Read phase uses open-document text (falling back to VFS), excerpts source order per group,
  skips missing/malformed/duplicate sources with one contextual error per group, skips ineligible
  folders/malformed targets byte-for-byte untouched, and plans only changed files. Write phase
  uses `WriteCommandAction`, rejects concurrent edits (skipped + error) and per-file errors
  without aborting other files; writes never alter settings, source-change metadata, or base
  files. Result reports `processedFiles`, `updatedFiles`, `unchangedFiles`, `skippedFiles`,
  `errors`; cancellation checks in read/write phases.
- Advanced Settings UI: new `Translation files` titled panel after Quality with checkbox
  `Keep translated XML in source order` (`sourceOrderSyncCheckBox`) and adjacent button
  `Sync all translation files now` (`syncTranslationOrderButton`). Checkbox participates in
  reset/apply/isModified. Button runs a background `Task.Backgroundable` with progress,
  disables only while running, presents summary details, works regardless of checkbox state,
  never changes the setting, and re-enables on completion/cancel/error. Internal runner and
  summary presenter seams are test-only; production behavior unchanged.
- No onboarding, evaluation dataset/steering, generated registry, or production routing changes.

## Files

Modified:
- `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/settings/TranslationSettingsService.kt`

Added:
- `src/main/kotlin/de/aarondietz/localizepipe/apply/StringsXmlSourceOrder.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/apply/SourceOrderCache.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/apply/LocaleFolderEditability.kt`
- `src/main/kotlin/de/aarondietz/localizepipe/apply/SourceOrderSyncManager.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/apply/StringsXmlSourceOrderTest.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/apply/SourceOrderApplyTest.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/apply/SourceOrderSyncManagerTest.kt`
- `src/test/kotlin/de/aarondietz/localizepipe/settings/SourceOrderSyncSettingsTest.kt`

## Verification

- Targeted new tests: 27 tests, 0 failures/errors (7 helper + 7 applier + 8 manager + 5 settings).
- Full visible Gradle suite (`source_order_full2` via `run_gradle_visible.bat`):
  **582 tests, 6 skipped, 0 failures/errors, 78 suites**.
  Latest test XML timestamp: `2026-12-25T17:20:42.539Z`.
  Log copied to `eval/reports/source_order_sync_tests_2026-12-24.log`.
- Frozen-path check:
  `git diff --name-only -- eval/dataset eval/steering src/generated` is empty.
- Full run initially exposed 27 `NoSuchMethodError` failures from pre-existing compiled tests
  calling `TranslationApplier(Project)` after adding constructor defaults; fixed with
  `@JvmOverloads` binary-compatible overloads, then full suite passed as above.

## Review

Independent v4.1 Flash-high implementation review:
`eval/reports/source_order_sync_impl_review_flash_1_2026-12-24.md`

Verdict: **SOUND WITH MINOR NOTES** (P0/P1 blockers: none).

Non-blocking P2 notes recorded for follow-up:
1. One-shot summary currently counts non-locale resource folders reused by `strings.xml`
   (`values-night`, `values-v21`, `values-sw600dp`, etc.) as skipped/error entries because
   `ResourcePathClassifier` accepts every `values-*` folder. Files are untouched; summary wording
   could filter or label them as non-locale overrides.
2. Opt-in applier reorder DOM-parses the target on each row (O(rows × file size)) and logs a
   warn per row on unresolvable source; acceptable functionally, possible optimization/log-noise
   follow-up for large files.
3. `SourceOrderCache` reads disk/VFS source rather than open-document text and may call
   `refreshAndFindFileByPath` when base source is missing; unsaved base edits reorder via button
   but not automatic apply until saved. Same-size/same-mtime invalidation is mitigated by VFS
   stamp/nanosecond mtime.
4. Additional tests could cover missing-base fallback, missing `</resources>` auto fallback,
   deletion order/metadata preservation, manager canonical-duplicate exclusion, and the real
   `Task.Backgroundable` UI branch (outside the synchronous test seam).
5. Parser divergence: `StringsXmlSourceOrder` is namespace-aware while `StringsXmlValueExtractor`
   is not, so undeclared namespace prefixes fall back/skip in reorder; self-closing `<resources/>`
   is no-op in helper vs skip-with-error in manager.

No code changes were made in response to these P2 notes.
