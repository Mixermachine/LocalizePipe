# Language steering: explicit append vs overwrite (Smart hybrid shipping UI)

Date: 2026-12-19
Status: draft for two independent `deepseek-v4.1-flash` max-thinking reviews, then implementation.
Authorization: The operator requested this feature against `src/` production code. Scope is the language-steering
settings/UI/translation path only. No dataset, generated routing data, evaluation calls, or shipping artifacts are
changed by this plan.

## 1. Problem

The Language Settings dialog currently stores one optional text string per locale (`LanguageSettings.instructions`).
`LocalAiTranslationService.resolveInstructions` treats any non-blank explicit string as **explicit-over-measured**:
it replaces the shipped measured language steering entirely. The UI only says “Custom instructions: (Appended to
translation prompt for this language.)”, which does not tell the user that they are discarding the measured
steering text. Clicking “Apply recommendation” for a measured directive copies that directive into the custom box,
so the field can look like a harmless echo even though it represents replacement.

The measured steering text was expensive to produce and is the text the routing table was scored under. A user who
types one brand phrase should be able to **append** to it, while a user who intentionally wants a different
steering contract must explicitly choose **overwrite**. Both states must never coexist.

## 2. Desired contract

### 2.1 One mode, never both

Add one persisted enum per locale, serialized as a single JSON field alongside `instructions`:

- `APPEND` — keep the measured language steering and append the custom instructions.
- `OVERWRITE` — replace the measured language steering with the custom instructions.

There are no two booleans. The UI is a `ButtonGroup` of two radio buttons (“Append to language steering” /
“Overwrite language steering”); selecting one unselects the other. The store holds exactly one enum value and the
runtime has one `when` branch. Tests must prove that both cannot be selected or applied together.

### 2.2 Runtime semantics

Let `builtIn` = existing per-family/locale measured directive resolution (`SteeringGenerated.directive(...)`) and
`custom` = `LanguageSettings.instructions?.trim()` when non-blank.

| custom | mode | resolved steering sent to the model |
|---|---|---|
| blank/null | either | `builtIn` (no change; mode ignored) |
| present | `OVERWRITE` | `custom` |
| present | `APPEND`, `builtIn` present | `builtIn` + newline + `custom` (single deterministic join; no duplicate suppression) |
| present | `APPEND`, no `builtIn` | `custom` |

The existing prompt field continues to carry the resulting text as `Language-specific instructions: ...`. Per-model
measured directives remain resolved first when a `familyId` is provided, and the append/overwrite decision applies
to that resolved text.

### 2.3 Compatibility and persistence

- Legacy `localizepipe-settings.json` entries with `instructions` and no mode must keep their old behavior:
  default to `OVERWRITE` when parsing. Existing custom instruction text is never silently converted to append.
- Entries with no instructions need no persisted mode; serialization omits/ignores mode when instructions are
  null/blank so empty/default entries do not become non-empty settings. Default for a fresh dialog row is `APPEND`.
- New writes include the single field (e.g. `"instructionMode": "append"` / `"overwrite"`) whenever instructions
  are stored. Invalid/missing values fall back deterministically as above.
- `TranslationApplier.mergeInitialLanguageSettings` must carry the initial mode (and provenance) when it copies
  initial instructions; ordinary merge must not drop or flip an existing mode.
- `AddLanguageDialog` and the recommendation Apply path: applying recommended instructions sets `OVERWRITE` (the
  recommendation is meant to be the full effective text; appending the measured directive to itself would duplicate
  it). Applying a recommendation that only supplies an override tag leaves instruction mode untouched.

### 2.4 Visible current language steering and UI behavior

In the Language Settings dialog’s selected-language detail panel, add a read-only **Current language steering**
area that shows the shipped measured directive for the selected locale (and its provenance/version, e.g.
`SUPPLIED@dsv-...`) whenever it exists. If none exists, show an explicit “No measured language steering for this
language” message rather than an empty box. This area is visible in both modes, including when overwrite is chosen,
so the user can see what would be replaced.

Controls and labels:

- Two mutually exclusive radio buttons:
  - **Append to language steering** — keeps the current steering and adds the custom instructions after it.
    Default for a fresh/empty-language row.
  - **Overwrite language steering** — replaces the current steering with the custom instructions. Show a clear
    warning/description when a current measured steering exists (and keep the measured text visible above), so
    choosing overwrite is informed rather than implicit.
- Keep the editable **Custom instructions** area and provenance behavior (`SUPPLIED@...` / `CUSTOM`), with help
  text reflecting the selected mode rather than the old blanket “Appended...” sentence.
- Table reflects the selected mode for each language (e.g. an explicit mode column or an unambiguous prefix) so it
  is visible without opening the detail panel.
- Selection changes and dialog reloads preserve each row’s mode and instructions; switching languages must update
  the visible current steering, selected radio, warning visibility, and instruction text. Disabled/empty
  selection handling must remain safe.

## 3. Implementation map (expected files)

- `src/main/kotlin/de/aarondietz/localizepipe/scan/LocalizePipeSettingsStore.kt`
  - Add the single enum (e.g. `InstructionMode { APPEND, OVERWRITE }`) and `LanguageSettings.instructionMode`
    with backward-compatible defaults. Parse/serialize one field; add tolerant invalid-value handling.
- `src/main/kotlin/de/aarondietz/localizepipe/translation/service/LocalAiTranslationService.kt`
  - Update `resolveInstructions` to implement the table above via a small pure helper if useful for testing.
- `src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/LanguageSettingsDialog.kt`
  - Extend `LanguageSettingsRow`/helpers (`computeLanguageSettingsRows`, `buildSaveDataPerRoot`) with mode.
  - Add visible read-only current-steering text, radio group, warning, mode-aware help, and table mode display.
  - Apply-recommendation and edit listeners must keep mode/provenance coherent.
- `src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/AddLanguageDialog.kt`
  - Set `OVERWRITE` when applying recommended instructions as initial settings.
- `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt`
  - Preserve/copy mode and provenance in initial-settings merge.
- `src/main/kotlin/de/aarondietz/localizepipe/model/LanguageRecommendationModels.kt` / `LanguageRecommendationPanel.kt`
  - Only if needed to expose current supplied steering cleanly or distinguish recommendation apply behavior; no
    fabricated directive text.
- Tests (details below), plus plan/log update. No changes to `eval/dataset/*`, `src/generated/*`, or `src/main`
  routing/policy logic outside this feature.

## 4. Verification plan

### 4.1 Unit tests

- `SteeringInjectionTest`:
  - blank custom + either mode -> built-in unchanged;
  - overwrite -> exact custom;
  - append -> exact `builtIn + "\n" + custom`; no built-in -> custom;
  - per-family directive + append/overwrite;
  - legacy constructor defaults to overwrite; explicit enum cases;
  - all measured directives still reachable without custom.
- `LocalizePipeSettingsStoreTest`:
  - parse new `append`/`overwrite` values;
  - parse legacy `instructions` without mode -> overwrite; missing instructions -> default append;
  - serialization round-trip with both modes and no instructions omission rule;
  - invalid mode falls back safely; unknown fields remain ignored.
- `LanguageSettingsDialogTest`:
  - rows compute/merge mode; `buildSaveDataPerRoot` writes mode only with instructions and preserves per-root;
  - existing legacy row mode shown as overwrite;
  - pure helper for recommendation application chooses overwrite and never both modes.
- `TranslationApplierFormattingTest`: merge preserves mode/provenance and does not overwrite existing values; new
  entry carries initial mode.
- `LocalAiTranslationServiceTest`: prompt includes combined instructions with newline; blank/custom behavior.

### 4.2 UI / component tests (platform test)

Add a platform test (likely `LanguageSettingsDialogTest` extended or a new `LanguageSettingsDialogUiTest`) that
constructs the real dialog against a `BasePlatformTestCase` project/controller (or an extracted real panel seam if
dialog construction needs a clean test hook) and asserts:

- selecting a language with a measured directive renders the exact directive text in the read-only current
  steering area; selecting one with no directive renders the explicit missing message;
- the two radio buttons are in one `ButtonGroup`, exactly one selected at all times, clicking one unselects the
  other; no state allows both;
- default new row is append; previously saved overwrite row reopens with overwrite selected;
- overwrite with measured steering shows the warning; switching to append hides it; switching languages updates all
  displayed state;
- editing custom instructions preserves the selected mode; clearing instructions still saves cleanly;
- recommendation Apply fills instructions and selects overwrite (no duplicate append);
- render/layout smoke test (offscreen or visible desktop per test harness) produces a non-empty image and no clipped
  current-steering/controls; save preview under `build/tmp/...` for inspection using `.pi/ui` if useful.

If the real `DialogWrapper` cannot be safely instantiated in a platform test, extract a testable panel component
from `LanguageSettingsDialog` and test that real component in `BasePlatformTestCase`, keeping the dialog as a thin
host. Do not replace UI verification with pure-helper-only tests.

### 4.3 Full verification commands

- Targeted Gradle tests (visible console, no synchronous wait):
  `gradlew test --no-build-cache --rerun-tasks --tests '*SteeringInjectionTest' --tests '*LocalizePipeSettingsStoreTest' --tests '*LanguageSettingsDialogTest' --tests '*TranslationApplierFormattingTest'`
  (plus new UI test class).
- Full Kotlin suite in visible titled console with `--no-build-cache --rerun-tasks`; parse JUnit XML totals and
  assert 0 failures/errors (expected count = 407 + new tests).
- Re-run existing non-Kotlin shipping/related gates that remain relevant (`reproduce_small_hybrid_claim.js`,
  `verify_routing_contract.js`, `generate_routing_kotlin.js --check`) to prove no drift; confirm `git diff` contains
  no dataset/generated changes.
- Write verification result and plan log entry; record test counts and any caveats.

## 5. Review protocol

Two independent reviewers, both pinned to `opencode-go/deepseek-v4.1-flash` with `--thinking max`, read-only tools
(`read,grep,find,ls`), each receives this plan plus repository task context. They review for: contract
ambiguities, backward-compatibility/data-loss traps, UI/accessibility/selection bugs, testability and missing
verification, and scope/authorization issues. Reviews are saved under `eval/reports/` (one file per reviewer);
blocking findings are fixed in this plan/code and reflected in the final verification log. No implementation begins
before both reviews are collected.

## 6. Out of scope / non-goals

- No change to the shipped Smart hybrid dataset, directives, generated Kotlin, coverage, or model routing policy.
- No new paid model/evaluation calls.
- No cross-language/global steering UI or per-family UI beyond the existing language-level dialog; no automatic
  rewriting of existing project files on disk without user Apply.
- No change to translation prompt structure beyond the text supplied to the existing language-instructions field.

## 7. Review outcome and resolved decisions

Two independent read-only reviews, both observed as `opencode-go/deepseek-v4.1-flash`, thinking `max`, were saved:
- `eval/reports/language_steering_plan_review_1_2026-12-19.md` (runtime/data), verdict: revise before implementation.
- `eval/reports/language_steering_plan_review_2_2026-12-19.md` (UI/tests), verdict: not ready; revise the plan.

Both reviews found the same data-preservation and resolver issues. The following decisions supersede any ambiguous
text above and are the implementation contract:

1. **Shared resolver (fixes `sr-ME`, overrides, provenance).** Add
   `LanguageRecommendationRegistry.measuredDirective(effectiveLocaleTag, rowLocaleTag = effectiveLocaleTag, familyId = null)`
   using the runtime order `raw effective tag -> raw row tag -> displayTag(effective)`, via
   `SteeringGenerated.directive(tag, familyId)`. `resolveInstructions` calls this helper; `suppliedDirective(tag)`
   delegates to it (`familyId = null`); provenance is `SUPPLIED@` + `SteeringGenerated.DATASET_VERSION`.
   The dialog computes effective tag from the override field (or row tag when blank), passes row tag, refreshes
   on override edits, and displays all applicable per-model overrides if `SteeringGenerated.familyDirectives` is
   nonempty in future data. No more independent lookup in the UI.

2. **Canonical single-enum persistence.** `InstructionMode { APPEND, OVERWRITE }`; `LanguageSettings` constructor
   default is `OVERWRITE` (preserves programmatic/legacy explicit-over-measured callers and existing equality tests).
   Parsing: when `instructions` is blank/null the canonical stored mode is `OVERWRITE` (any JSON mode value is
   ignored); when instructions are non-blank, parse `"append"`/`"overwrite"`, and any missing/invalid value falls
   back to `OVERWRITE`. Serialization writes `"instructionMode"` only when instructions are non-blank; blank
   instructions are omitted entirely, mode included. The dialog row default for a fresh/blank row is visual
   `APPEND`; a winning stored instruction pair always supplies its own mode/provenance. `buildSaveDataPerRoot`
   canonicalizes blank rows to no instructions/provenance and default mode, so no mode is persisted without text.

3. **Atomic row/reload/edit preservation.** Replace `Triple` edit snapshots with a row-edit snapshot carrying
   `(disabled, translationLocaleTag, instructions, instructionsProvenance, instructionMode)`. `computeLanguageSettingsRows`
   picks the winning stored `(instructions, instructionMode, instructionsProvenance)` atomically from the root with
   instructions (later contributing root wins as before; instructionless roots never reset the pair; disabled/tag
   merge stays as before). `loadData`, pending initial settings, `buildSaveDataPerRoot`, and state-listener reloads
   preserve all five fields. `onSelectionChanged` refreshes the detail panel even when the index is unchanged after a
   reload. Apply-recommendation processing is atomic under `isUpdatingUi` (no global provenance variable); edits marked
   `CUSTOM` only when text actually changes, and supplied provenance is retained across open/Apply/save.

4. **Initial settings and Apply recommendation.** Recommended instructions apply only when the custom box is blank;
   in that same guarded branch set `instructions`, `instructionsProvenance`, and `instructionMode = OVERWRITE`
   together. A non-blank custom box makes instruction Apply a no-op (no text, provenance, or mode change); an
   override-only recommendation changes only `translationLocaleTag`. `LanguageRecommendationPanel.setRecommendation`
   receives current instructions and computes Applied/action visibility from the actual applied dimension (override
   match and/or instruction match), not `currentOverride` for instruction-only recommendations.
   `AddLanguageDialog` initial settings set `OVERWRITE` and the recommendation provenance together.
   `TranslationApplier.mergeInitialLanguageSettings` replaces instructions+provenance+mode only when initial
   instructions are non-blank; blank initial instructions leave the existing triple untouched.

5. **UI wording/layout and mutual exclusion.** The read-only area is labelled **"Shipped language steering:"** (not
   falsely "current" under overwrite) with a provenance line and explicit "No measured language steering for this
   language." when absent. Two `JBRadioButton`s in one `ButtonGroup` are labelled exactly **"Append to language
   steering"** and **"Overwrite language steering"**, with one-line descriptions; the dialog stores/saves one enum
   only. The overwrite warning appears only when overwrite is selected, a shipped directive exists, and custom text
   is non-blank; typing/clearing or switching mode updates it. If append mode has custom text identical to the
   shipped directive, show a note that appending duplicates it and Overwrite replaces it once. Override edits update
   the shipped area and warning live. Table columns are exactly `Locale`, `Disabled`, `Override Tag`, `Mode`,
   `Instructions`; `Mode` shows `Append`/`Overwrite` only when custom instructions are present, else blank.
   Dialog panel gets a bounded, scrollable/lined layout sized to fit all controls (no clipped fields); null selection
   disables radios/fields and shows no stale steering/warning.

6. **Executable platform UI test seam.** `LanguageSettingsDialog` gets an internal preview constructor accepting
   `stateProvider`, `settingsProvider`, and save consumer (production constructor keeps `Project, controller`).
   Add a new JUnit3 `BasePlatformTestCase` class `LanguageSettingsDialogUiTest` (do not mix into the plain JUnit4
   dialog helper test) that drives the real dialog panel: shipped steering text/absence, override refresh, radio
   mutual exclusion and default/legacy selection, warning/duplicate-note visibility, apply recommendation atomicity,
   override-only no-op on mode, row switching/same-index reload, table Mode values, save map, null-selection safety,
   and a painted render/bounds smoke check. Targeted Gradle command includes `*LocalAiTranslationServiceTest`,
   `*LanguageRecommendationPanelTest`, and the new UI test. Final full suite asserts tests count >407, skipped = 6,
   failures = 0, errors = 0.

No paid model or evaluation runs are involved; all final test commands run in visible titled consoles per AGENTS.md.

## 8. Implementation and verification outcome (2026-12-23)

- Plan review: two independent reviews executed with `opencode-go/deepseek-v4.1-flash` thinking `max`, observed
  model/thinking recorded in each report header; both requested plan revision. All blockers were resolved in
  section 7 before implementation:
  - `eval/reports/language_steering_plan_review_1_2026-12-19.md`
  - `eval/reports/language_steering_plan_review_2_2026-12-19.md` (+ raw event JSONL and status logs beside them).
- Implemented on branch `feature/language-steering-append-overwrite`:
  - `InstructionMode` single enum persisted as `instructionMode` only with non-blank instructions; legacy
    no-mode instructions remain OVERWRITE; blank statements hot path ignores mode; append joins with `\n`.
  - Shared `LanguageRecommendationRegistry.measuredDirective(effective, row, familyId)` used by runtime and UI;
    fixes `sr-ME`/override lookup and uses `SteeringGenerated.DATASET_VERSION` for provenance.
  - Language Settings dialog: read-only "Shipped language steering" area with provenance (and per-model entries if
    present), two `ButtonGroup` radios, dynamic overwrite warning and duplicate-append note, Mode table column,
    atomic mode/provenance snapshots across load/reload/roots and recommendation apply, override-aware refresh.
  - `LanguageRecommendationPanel` applied-state looks at instructions (not override) and stable action text;
    `AddLanguageDialog` initial recommendation carries OVERWRITE + provenance; `TranslationApplier` merge replaces
    instructions/provenance/mode only when new instructions are non-blank.
- Tests added/updated: runtime, store (legacy/round-trip/invalid/blank), registry resolver, recommendation panel,
  AddLanguage helper, Applier merge, settings dialog helpers, and 8 real-Swing platform UI tests
  (`LanguageSettingsDialogUiTest`) covering visibility, override refresh, mutual exclusion, warning/duplicate note,
  atomic apply/no-op, reload preservation, null selection, and rendered bounds/PNG for base, overwrite-warning and
  append-duplicate states.
- Visual UI review (native Windows 125% display scale): verified the three rendered states at native
  `graphicsConfiguration.defaultTransform` (1.25×, 1075×1000 physical for an 860×800 logical dialog). Fixed table
  column squeezing/output clipping, scroll-pane horizontal clipping, duplicate-append "Applied:" leak, the verbose
  override helper label clipping at high DPI (split onto two lines), and oversized 860×880 logical height (compacted
  to 860×800 so the dialog fits a 1080p/125% desktop). Text wrap, labels, warnings and bounds are clean in all
  states. The UI render helper now applies the screen's HiDPI scale so preview PNGs match native font metrics.
- Verification: full Kotlin suite `BUILD SUCCESSFUL`, **438 tests, 6 skipped (opt-in live), 0 failed, 0 errors**
  (latest JUnit `2026-12-23T10:27:30.638Z`; log `eval/reports/gradle_tests_language_steering_2026-12-23.log`).
  UI renders: `build/tmp/language-settings-preview/language-settings.png`,
  `language-settings-overwrite-warning.png`, `language-settings-append-duplicate.png`.
  All existing gates re-run green: claim reproduces (`dsv-95bc0487be8adf33`), routing contract 16/16, generated
  Kotlin check, v3 source, rating rule, judge effort, operator decisions, unmeasured, red set, coverage, hold,
  gap verifier 65/0, promotions 8/0, ledger 9,474/0. `verify_steering_gap_result.js` allowed-path set extended with
  the seven operator-authorized language-steering production paths and no others; self-test passes.
- No `eval/dataset/*` or `src/generated/*` changes were made by this feature. Worktree changes remain uncommitted.
