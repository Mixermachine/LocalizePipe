# Language steering: append vs overwrite — implementation and verification

Date: 2026-12-23
Branch: `feature/language-steering-append-overwrite`
Plan: `eval/plans/2026-12-19-language-steering-append-overwrite.md`

## Contract delivered

- `LanguageSettings.instructions` now carries a single persisted `InstructionMode`:
  - `APPEND`: `shipped measured steering + "\n" + custom instructions` (custom alone when no shipped steering).
  - `OVERWRITE`: custom instructions replace the shipped measured steering.
  - No custom instructions (blank/null): shipped steering is unchanged in both modes.
  - One enum value only (`"append"` / `"overwrite"` JSON field, written only with non-blank instructions); no
    both-flags representation exists. Legacy stored custom instructions without a mode stay `OVERWRITE`.
- Shared `LanguageRecommendationRegistry.measuredDirective(effectiveTag, rowTag, familyId)` is used by both
  `LocalAiTranslationService.resolveInstructions` and the dialog. It follows runtime resolution (effective tag →
  row tag → display-tag fallback, per-family override first) and records `SUPPLIED@<SteeringGenerated version>`.
- Language Settings dialog:
  - Read-only **Shipped language steering** area with provenance; explicit “No measured language steering for this
    language.” when absent; refreshes live when the translation override changes; lists per-model overrides when
    future generated data has them.
  - One `ButtonGroup` with **Append to language steering** and **Overwrite language steering**; exactly one
    selected. Fresh/blank rows display Append; stored legacy custom text displays Overwrite.
  - Overwrite warning appears when overwrite is selected, custom text is non-blank, and shipped steering exists.
    Append with text identical to shipped steering shows a duplication note pointing to Overwrite.
  - Table shows `Locale | Disabled | Override Tag | Mode | Instructions`; Mode shows `Append`/`Overwrite` only
    when custom instructions exist.
  - Row snapshots preserve `(disabled, override, instructions, instructionsProvenance, instructionMode)` atomically
    across multi-root merge, reload/state refresh, selection changes, edit and save; null selection disables and
    clears controls. Recommendation Apply fills instructions + SUPPLIED provenance + Overwrite together only when
    the custom box is blank; existing custom text is not changed.
- `AddLanguageDialog` recommendation initial settings carry `OVERWRITE` + provenance; `TranslationApplier`
  replaces instructions/provenance/mode together only when incoming instructions are non-blank.

## Independent plan review

Two read-only reviewers ran on `opencode-go/deepseek-v4.1-flash` with thinking `max` (observed in report headers):
- `eval/reports/language_steering_plan_review_1_2026-12-19.md` — verdict: revise before implementation.
- `eval/reports/language_steering_plan_review_2_2026-12-19.md` — verdict: not ready; revise plan.

Resolved findings: shared resolver/order/provenance, canonical enum defaults with no contradictory round-trip,
atomic provenance/mode preservation, recommendation apply ordering/no-op, AddLanguage initial settings, Applier
merge, truthful shipped-steering label, warning condition, explicit table columns, layout bounds, and an executable
real-component platform UI test seam.

## Tests and gates

Full fresh Kotlin suite (visible console, `--no-build-cache --rerun-tasks`):
- **BUILD SUCCESSFUL — 438 tests, 6 skipped (opt-in live), 0 failed, 0 errors**
- latest JUnit timestamp `2026-12-23T10:27:30.638Z`
- log `eval/reports/gradle_tests_language_steering_2026-12-23.log`

New platform UI test `LanguageSettingsDialogUiTest` (8 tests): shipped steering/absence and override refresh;
radio exclusivity/table mode/save JSON; append duplicate warning; recommendation apply atomicity + existing-custom
no-op + override-only no-change; reload same selection; null selection; rendered PNG and in-bounds controls for
base, overwrite-warning and append-duplicate states.

Visual UI review at native Windows 125% display scale (1.25×, 1075×1000 physical for an 860×800 logical dialog):
fixed explicit table column widths, no-horizontal-scroll text areas, label wording/provenance, duplicate-append
"Applied:" leak, high-DPI clipping of the override helper (split over two lines), and compacted the dialog from
860×880 to 860×800 logical so it fits a 1080p/125% desktop. The render helper now applies the screen HiDPI scale
so preview PNGs use native 15px device font metrics. Renders:
`build/tmp/language-settings-preview/language-settings.png`,
`language-settings-overwrite-warning.png`, `language-settings-append-duplicate.png`.

Unit coverage added/updated: `SteeringInjectionTest`, `LanguageRecommendationRegistryTest`,
`LocalizePipeSettingsStoreTest`, `LocalizePipeSettingsStoreTargetsTest`, `TranslationApplierFormattingTest`,
`LanguageRecommendationPanelTest`, `LanguageSettingsDialogTest`.

Other gates (all exit 0): `reproduce_small_hybrid_claim.js` (10/10, `claim reproduces: ok`), routing contract 16/16,
generated Kotlin `--check`, v3 source, rating rule, judge effort, operator decisions, unmeasured targets, red set,
coverage sweep-1, shipping hold, `verify_steering_gap_result.js` 65/0 (+ self-test), promotions 8/0, attempt ledger
9,474/0. `verify_steering_gap_result.js` allowed the seven authorized `src/main` feature paths and no others.

No `eval/dataset/*` or `src/generated/*` files were modified by this feature. Changes remain uncommitted on the
feature branch.
