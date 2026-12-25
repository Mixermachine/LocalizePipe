# Source-Order Sync for Translated XML Files (Opt-In, Advanced)

Status: IMPLEMENTED; plan reviews 2/2 complete; implementation review SOUND WITH MINOR NOTES
- review 1 REVISE (4 P1s, all folded)
- review 2 SOUND WITH MINOR NOTES (minor clarifications folded)
- operator authorized implementation ("Alright, please implement and review")
- full suite 582 tests / 6 skipped / 0 failures-errors / 78 suites
Date: 2026-12-24
Branch: `feature/source-order-translations`
Base: `bbf5c7ff` (`feature/ollama-model-keep-alive`)

## Goal

Add an advanced, plugin-wide opt-in setting so translated Android/Compose `strings.xml`
files keep the same `<string>` entry order as their resource root's English source
`values/strings.xml` instead of appending new translations at the bottom. Also add a
button next to the option that runs this ordering once for all translations in the
project.

The source order is business-logic order, not alphabetical. The feature is opt-in,
off by default, lives only under **Settings > LocalizePipe > Advanced**, and does not
change or appear in onboarding.

## Behavior Contract

1. **Source of truth.** For each `(resourceRootPath, originKind)` group, the source is
   that root's base `values/strings.xml` in the same root/kind (Android `res` and
   Compose `composeResources` each use their own base file). Source order is the
   document order of top-level `<string name="...">` elements with nonblank names,
   including `translatable="false"` entries so any localized copy of such a key has a
   stable position. It is never alphabetical and never inferred from the configured
   source locale tag. Names are parsed as XML attribute values (single or double
   quotes, XML entities decoded) and trimmed consistently between source and localized
   files.
2. **Default off is unchanged.** With the option disabled (default), `TranslationApplier`
   produces exactly today's output (existing keys replaced in place, new keys appended
   before `</resources>`), and no button action is automatic.
3. **Opt-in write behavior.** When enabled, every LocalizePipe translation apply/upsert
   write to a localized `strings.xml` first performs the existing read-before-write edit
   check and `upsertStringText` update/insert, then reorders the file's top-level
   `<string>` entries according to the source order, and writes the result once
   (including when the reorder reports `changed = false` because the input was already
   ordered but the value itself changed). This applies to existing-key updates, new
   keys, and newly created translation files; row/apply order never determines final
   file order. `addLanguage` only creates an empty scaffold and needs no reorder;
   deletion preserves the remaining relative order.
4. **Ordering rules.**
   - Localized `<string>` keys present in the source appear in source order.
   - Translation keys absent from the source (stale/extra translations) are preserved
     after all source-matched entries, in their existing relative order. They are never
     deleted or moved ahead of source entries.
   - Duplicate localized keys are preserved in relative order within their source slot
     (or extra group); duplicates are never merged/deleted.
   - Duplicate source keys make that root's source order ambiguous: ordering is skipped
     for that root, and the cache stores the failed/duplicate result.
   - Source base missing/empty/unparseable, duplicate source keys, or target
     XML malformed/unsupported: **automatic translation writes still perform the normal
     `upsertStringText` fallback and write that un-reordered output** (including the
     existing missing-root rewrite behavior); ordering never blocks or fails a
     translation write. The one-shot button/manager never writes malformed/unsupported
     targets and leaves skipped files byte-for-byte untouched.
5. **XML preservation and supported syntax.** Only raw top-level `<string>` elements
   and their attached leading trivia are reordered/moved; values, attributes, entity
   escaping, CDATA, inline markup inside strings (`<b>`, `<i>`, `<a>`, ...), XML
   declaration, root attributes (`xmlns`, `tools:*`), indentation/style, BOM, and
   non-string top-level resources are preserved without XML reserialization. Secure
   parsing rejects DOCTYPE/entity declarations as malformed.
   - Comments and whitespace immediately preceding a top-level `<string>` (back to the
     previous top-level element, including multiple consecutive comments) travel with
     that string so section comments stay with their first string. Comments/whitespace
     not followed by a `<string>` and all non-string top-level elements remain at their
     original relative positions.
   - Reordering into string slots keeps all non-string top-level elements in their
     original relative order; only string blocks are permuted. Blank-name `<string>`
     elements are fixed non-keyed nodes and stay in original relative position.
   - The raw-slice rewriter supports paired and self-closing `<string>` elements,
     single/double-quoted and entity-encoded names, nested inline markup/CDATA,
     processing instructions outside strings, and leading BOM; blank-name strings stay
     fixed. Existing `upsertStringText` replacement behavior remains unchanged (it
     matches paired double-quoted name tags); ordering tests do not claim update
     semantics for keys the existing upsert regex does not replace. Already
     source-ordered files are unchanged (`changed = false`) and the manager does not
     rewrite them.
6. **Retroactivity boundary.** Enabling the option is not an immediate mass rewrite. It
   takes effect on the next LocalizePipe write to each translation file. The button is
   the explicit one-shot pass over all existing translations and works whether the
   checkbox is currently off or on; it never toggles/persists the setting.
7. **One-shot button behavior.** The button scans all discovered Android and Compose
   `strings.xml` files in the current project, excluding base `values` files,
   independent of project scan include toggles. For each group with a valid source
   order, it rewrites each eligible localized file only if its text changes; base
   source files are never modified. It does not modify settings, source-change
   metadata/hashes, or translation marker entries (order changes do not change values).
8. **Shared folder editability gate.** Define one shared editability predicate used by
   both `TranslationApplier.ensureLocaleFile` and `SourceOrderSyncManager`, matching the
   applier's existing rules exactly:
   - known profile: candidate non-null, supported policy (not `UNSUPPORTED`),
     syntax-valid or approved-legacy (`LEGACY_NEEDS_MIGRATION` with matching exact
     qualifier), no issue whose **code** is in the applier's exact set
     `{SYNTAX_INVALID, UNKNOWN_TAG, UNBOUND_FOLDER, CONFLICT, BINDING_INVALID,
     STALE_BINDING}` (code-only check, matching current `ensureLocaleFile`, not a
     severity filter), resolved identity present, and binding locale tag agrees with
     resolved identity when present;
   - unknown profile: `parsedSyntaxValid`, no `BINDING_INVALID`/`CONFLICT`/
     `UNBOUND_FOLDER`, resolved identity present, and binding platform/identity parity
     (`unknownProfileBindingPlatformMatches` + binding locale tag equals resolved tag)
     when bound;
   - duplicate folder identity and duplicate canonical-target/sibling conflicts
     excluded using the shared duplicate-conflict helpers/scanner gates.
   Runtime/Play warnings (`PLAY_UNVERIFIED`, `RUNTIME_UNVERIFIED`), syntax-valid
   `UNKNOWN_PROFILE` folders, and approved-legacy folders remain eligible as they are
   for translation writes. If `LocalizePipeSettingsStore.loadForRoot` fails for a group,
   the manager skips that group with a recorded error and does not write files.
9. **UI placement and copy.** A new `Translation files` panel in the Advanced body
   (alongside Routing, Connection, Generation, Quality), containing one horizontal row:
   - checkbox: `Keep translated XML in source order` (`name = "sourceOrderSyncCheckBox"`);
   - button beside it: `Sync all translation files now` (`name = "syncTranslationOrderButton"`).
   Tooltip states the source is each root's base `values/strings.xml`, extras stay
   after source-ordered keys, non-string resources are untouched, enabling affects
   future writes only, and the button runs once for all translations. The button stays
   enabled while the checkbox is off and is disabled only while its background task
   runs. No onboarding UI, workstream, or wiring is changed.
10. **No unrelated writes.** Reordering does not change string values or source hashes,
    does not alter locale resolution/migration, and does not change deletion logic
    beyond preserving the current relative order of remaining entries.

## Design

### 1. Persistent setting

File: `src/main/kotlin/de/aarondietz/localizepipe/settings/TranslationSettingsService.kt`

- Add `var sourceOrderSyncEnabled by property(false)` to `TranslationState` (existing
  XML without the field reads Off; no migration needed).
- Add service API:
  - `fun sourceOrderSyncEnabled(): Boolean`
  - `fun setSourceOrderSyncEnabledFromUi(value: Boolean)`

The setting is plugin-wide and is not part of per-project scopes or onboarding.

### 2. Pure XML source-order helper

New file: `src/main/kotlin/de/aarondietz/localizepipe/apply/StringsXmlSourceOrder.kt`

No PSI or DOM reserialization for writes. Provide pure, unit-testable functions:

- Secure validation/order extraction from a base XML text: returns success with ordered
  top-level nonblank `<string>` names (entity-decoded/trimmed), or explicit
  missing/empty/malformed/duplicate-source result.
- Rewrite function `reorderStringsXml(xmlText, sourceKeys): RewriteResult` using a
  depth/quote/comment/CDATA-aware scanner for top-level nodes. Captures raw `<string>`
  element spans (including self-closing and nested inline markup) and leading trivia
  blocks as defined in rule 5; preserves XML declaration/root/prefix/BOM/non-string
  nodes; handles blank-name strings as fixed nodes. Returns unchanged +
  `changed = false` when already ordered; returns error/no-write without touching input
  for malformed/unsupported XML, DOCTYPE/entities, missing `<resources>`, or ambiguous
  structure.
- Names are parsed with XML attribute semantics (single/double quotes, entities
  decoded, trimmed) matching `StringsXmlValueExtractor` key semantics.

### 3. Automatic ordering on translation writes

File: `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt`

- Add an injectable constructor seam with safe production default:
  `private val sourceOrderEnabled: () -> Boolean` defaulting to a null-safe app-service
  lookup (`runCatching { app.getService(TranslationSettingsService::class.java)
  ?.sourceOrderSyncEnabled() }.getOrDefault(false)`), with an optional explicit service/
  provider parameter for production callers such as the controller. Existing
  `TranslationApplier(project)` call sites remain unchanged; tests inject an explicit
  predicate and may inject a counting source reader/cache to prove parse reuse. Cache
  signatures include VFS `modificationStamp` when available plus exists/size/mtime;
  tests mutate via VFS write/refresh.
- Pass `resourceRootPath` into `upsertString(localeFile, resourceRootPath, key,
  translatedText, kind, initialLocalizedText)` from the verified `row` in `apply()`.
- Source-order cache owned by `TranslationApplier` and safe for its long-lived
  streaming-row use: keyed by `(resourceRootPath, kind)`, entries store the base
  source file's cheap signature (`exists`, size, last-modified timestamp) plus the
  parsed success or failure/duplicate/missing result. On lookup, re-stat the base
  `values/strings.xml`; only read/reparse when the signature changes. Failure results
  are cached too. Unit tests inject/count source parses to prove unchanged source is
  not re-read per row, and a second `apply()` on the same applier after editing the
  base file picks up the new order.
- In `upsertString`, after the existing user-edit check and `upsertStringText`, when
  the predicate is true:
  - resolve/cached source order for `(resourceRootPath, kind)`;
  - if source order succeeds, run `reorderStringsXml` on the post-upsert text;
  - if source order or reorder fails, log a warning and write the post-upsert
    un-reordered text (rule 4 fallback);
  - when reorder succeeds, write its returned text even if `changed = false` (the
    value update may be the only change).
- Existing `upsertString` edit-conflict behavior remains first and unchanged. New-file
  creation flows through the same `upsertString`; deletion removes key and preserves
  remaining relative order.

### 4. One-shot all-translations manager

New file: `src/main/kotlin/de/aarondietz/localizepipe/apply/SourceOrderSyncManager.kt`

Follow `SourceChangeMarkerManager` structure, with explicit read/write phases and
per-file resilience:

- `fun syncAllTranslations(onProgress: (processed: Int, total: Int, updated: Int) ->
  Unit, shouldCancel: () -> Boolean): SourceOrderSyncResult`
- Result fields: `processedFiles`, `updatedFiles`, `unchangedFiles`, `skippedFiles`,
  `errors`. `processedFiles` counts every discovered localized file examined
  (excluding base files), including skipped/unchanged; `updatedFiles` counts files
  actually changed and written; `unchangedFiles` counts eligible files already in
  source order; `skippedFiles` counts ineligible folders/malformed targets; missing or
  malformed/duplicate source group adds its localized files to skipped and one
  contextual error; settings load failure adds all group localized files to skipped
  and one error. Progress increments per localized file; cancellation checked in read
  and write phases.
- Discovery in `ApplicationManager.runReadAction`: `FilenameIndex`-based classification
  (Android + Compose all roots, independent of project scan include toggles), grouped
  by `(resourceRootPath, kind, moduleName)`. Locate each group's base
  `values/strings.xml`; load root settings; resolve each localized folder with
  `PlatformLocaleRegistry.resolveFolder`; exclude files failing the shared editability
  gate (rule 8) and duplicate conflicts. Source order computed once per group with the
  pure helper.
- Plan rewrites in read phase, preferring open-document text
  (`FileDocumentManager.getDocument(file)?.text`) over disk text so unsaved editor
  contents are respected; store old text hash/text + new text. In a single
  `WriteCommandAction`, process each changed plan inside its own `try/catch` so one
  failure records an error and the pass continues. Before writing, verify current file
  text (document/disk as appropriate) still equals the planned old text; a concurrent
  edit increments `skippedFiles` and adds an error entry instead of overwriting. Write
  via the applier's document/VFS pattern; use unchanged/no-write for already ordered
  files. No metadata/settings writes.
- Do not depend on `LanguageSettings.disabled`; button covers all eligible localized
  files.

### 5. Settings UI wiring

File: `src/main/kotlin/de/aarondietz/localizepipe/settings/LocalizePipeSettingsConfigurable.kt`

- Add the `Translation files` titled panel to `advancedBody` after Quality with the
  named checkbox/button row (button beside option).
- `reset()`/`isModified()`/`apply()` wire the checkbox to the service setting.
- Button action launches a `ProgressManager` background task with titled progress
  indicator (`LocalizePipe: Sync Translation XML Order`), disables the sync button
  while running, calls `SourceOrderSyncManager(project).syncAllTranslations(...)`, and
  presents a summary dialog (`Updated X of Y translation files (Z skipped, E errors)`)
  without changing the setting. Errors listed in dialog/details.
- Add internal seams for deterministic headless tests:
  - explicit task-launcher seam/override plus
    `sourceOrderSyncRunnerOverride: ((onProgress, shouldCancel) ->
    SourceOrderSyncResult)?` so tests avoid EDT/latch deadlocks, can assert the button
    is disabled from inside a controlled runner invocation, and mirror
    `runSourceChangeMarkerMaintenance`'s `onCancel`/`onThrowable` re-enable and error
    dialog paths;
  - `sourceOrderSummaryPresenter: ((SourceOrderSyncResult) -> Unit)?` (production uses
    `Messages.showInfoMessage`/error dialog; tests capture summaries without a modal
    dialog).
  These seams keep production behavior unchanged and let tests assert button disabled
  while a task is running and summary delivery without opening dialogs.
- No onboarding changes.

## Tests

1. **Pure helper tests** (new `StringsXmlSourceOrderTest.kt`):
   - extracts source order including `translatable="false"`, single/double-quoted and
     entity-encoded/trimmed name attributes, comments/non-string siblings; duplicate
     source keys and missing/empty/malformed sources return explicit results;
   - reorders simple out-of-order output while preserving values/attributes/entities/
     CDATA/inline markup/XML declaration/root attrs/indentation/BOM/non-string nodes;
   - self-closing `<string/>`, nested inline markup, processing instructions, blank-name
     strings (fixed) and multiple comments before a string behave as specified;
   - multiple comments/trivia move with following string; comments before non-string/
     trailing remain in place; extras and duplicate localized keys ordering;
   - already ordered -> `changed=false`; malformed/DOCTYPE/missing root/duplicate source
     returns no-write/error with input unchanged; idempotent.
2. **Applier integration tests** (extend formatting/locale tests or new
   `SourceOrderApplyTest.kt`):
   - default-off append/replace behavior unchanged; injected off predicate keeps old
     output;
   - opt-in existing file update (including an already source-ordered file with
     value-only update where reorder `changed=false` still writes); new key inserted in
     source position; previously out-of-order file sorted; new language file sorted
     regardless of row order; extras after source; passing `resourceRootPath` verified
     for both new-file and existing-file rows;
   - source missing/malformed/duplicate keys/target malformed with valid root and target
     missing `</resources>`: auto apply writes normal `upsertStringText` fallback
     un-reordered and translation does not fail; manager byte-preservation tested
     separately;
   - cache tests with parse counter: streaming multi-row apply does not reread
     unchanged source per row; same applier across two `apply()` calls picks up an
     edited source order; failed source result cached until signature changes;
   - user-edit skip still prevents overwrite; string source hashes/metadata unchanged;
     delete preserves remaining order.
3. **Manager tests** (new `SourceOrderSyncManagerTest.kt` using
   `LocalVfsPlatformTestCase` real temp files):
   - Android and Compose roots each use their own base source; reorders valid files,
     extras preserved, base files untouched, already-sorted files `unchangedFiles` not
     written; discovery works when project scan include toggles are off;
   - eligibility gate tests: `UNKNOWN_PROFILE` syntax-valid folder eligible;
     `PLAY_UNVERIFIED`/`RUNTIME_UNVERIFIED` folder eligible; approved-legacy folder
     eligible; malformed/unsupported/conflict/duplicate-target folders skipped and
     untouched; settings load failure skips group with error;
   - malformed target XML, missing/duplicate/malformed source, corrupt target root:
     skipped/untouched with errors; counts/progress semantics asserted;
   - concurrent edit detection skips overwrite; per-file write error does not abort
     other files; cancellation stops safely; second run idempotent; no settings/
     metadata changes.
4. **Settings UI tests** (new `SourceOrderSyncSettingsTest.kt` + existing render
   regression):
   - default checkbox unchecked, button present/enabled next to it; checking makes
     `isModified()` true; apply persists; reset reflects stored;
   - button invokes runner seam once while checkbox is off, does not flip setting;
     button disabled during a latched running task and re-enabled on completion;
     summary presenter receives counts without modal dialog; no onboarding files
     changed;
   - existing `SettingsPanelRenderTest` renders new panel.
5. **Verification**:
   - targeted test run then full visible Gradle suite via
     `Start-Process` spawning `cmd.exe /c "call eval\scripts\run_gradle_visible.bat
     source_order_full test --console=plain"`; copy log to
     `eval/reports/source_order_sync_tests_2026-12-24.log`;
   - frozen paths check `git diff --name-only -- eval/dataset eval/steering
     src/generated` empty;
   - implementation report path: `eval/reports/source_order_sync_implementation_2026-12-24.md`
     (record exact test counts/timestamp and operator implementation authorization).

## Implementation Workstreams

- **A. Persistence + helper:** setting API plus `StringsXmlSourceOrder` extraction/
  rewrite/unsupported handling.
- **B. Shared editability + applier:** shared folder-editability gate used by applier
  and manager; injectable setting predicate; root-scoped source cache with signature
  invalidation; post-upsert reorder/fallback; guaranteed write on value change.
- **C. One-shot manager:** discovery/eligibility/source loading/read+write phases,
  per-file errors, concurrency guard, progress/result.
- **D. Advanced Settings UI:** Translation files panel, checkbox/button wiring,
  background task, test seams; no onboarding changes.
- **E. Tests + verification + report:** all tests above, full visible suite, report.

## Review Gate

- Operator requires **two sequential independent plan reviews** with
  `opencode-go/deepseek-v4.1-flash` thinking `high` before implementation. Kimi reviews
  are banned. Each review is read-only; fix P0/P1 findings and have the next independent
  review verify the revised plan. Review artifacts:
  `eval/reports/source_order_plan_review_flash_<n>_2026-12-24.md`.
- Both required plan reviews are complete (review 1 REVISE → revised; review 2
  SOUND WITH MINOR NOTES → minor clarifications folded). Implementation starts only
  after operator authorization following these two plan reviews; after implementation,
  run a final implementation review with the same model/thinking setting and fix any
  P0/P1 blockers before completion.

## Out of Scope

- Onboarding presentation, wiring, or tests.
- Alphabetical sorting or sorting source `values/strings.xml` itself.
- Deleting/merging stale translations or deduplicating localized keys.
- Reordering non-string XML resources or reserializing XML formatting.
- Per-project opt-in overrides.
- Automatic background watching of source changes outside LocalizePipe writes and the
  explicit button.
- Immediate mass rewrite merely on toggling the option.
- Any change to model routing, language policy, evaluation datasets/steering, or
  translation values/source hashes.
