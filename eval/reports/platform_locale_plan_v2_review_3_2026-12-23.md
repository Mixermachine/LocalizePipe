# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: high
- Events: 6336; tool calls: 119; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_plan_v2_review_3_2026-12-23.jsonl
---# Reviewer 3 Review ÔÇö Product UI, Verification, and Release/Play Acceptance

**Plan reviewed:** `eval/plans/2026-12-23-platform-locale-identifiers-and-android-qualifiers.md`

**Verdict: revise-before-implementation (do not authorize implementation yet).**

The revised plan is materially stronger: it identifies the generator as the source of a general identifier flaw, separates internal/platform/effective identities, covers aliases and conflicts, and adds migration and Play-oracle language. That direction is sound. However, several P0 contract defects remain in migration behavior, all-entry identity resolution, and the Play/release gate. As written, implementation could still change existing translation steering and could still ship unsupported or unverified Android folders.

No files were modified; this was a read-only review.

---

## What the plan gets right

- It correctly distinguishes the reported `cnr` incident from a general platform-qualifier problem and treats all 271 dataset tags plus user-entered/additional locales as in scope (plan lines 16ÔÇô17).
- It correctly moves the authority out of `Locale.forLanguageTag` / `Locale.getISOLanguages()` for UI/platform generation and parsing.
- It identifies the three shipping Montenegrin tags (`cnr`, `cnr-Latn`, `sr-ME`) with distinct steering/routing behavior, and it correctly insists that migration must not silently merge or delete data.
- It specifies explicit migration preflight, conflict refusal, preserved custom text/settings, source-hash migration, per-kind Android/Compose policy, and separate syntax/platform/Play status axes.
- It correctly keeps measurement-copy cleanup parked and out of scope.

Those strengths do not resolve the blockers below.

---

## P0 blockers

### P0-1. Migration as specified changes bare `cnr` steering despite the claimed preservation test

**Plan evidence:** ┬º3.3, lines 159ÔÇô169 and 361ÔÇô362 state that an existing `cnr` row with no override migrates to the canonical key `cnr-Latn` with `translationLocaleTag = "cnr"`, and that tests must assert old `cnr`, `cnr-Latn`, and `sr-ME` steering/routing behavior is unchanged.

**Code evidence:**

- `LanguageRecommendationModels.kt:162-173` resolves a measured directive from the effective tag, then falls back to the **row tag**, then `LanguageTagResolver.displayTag(effective)`.
- `LocalAiTranslationService.kt:151` uses `translationLocaleTag ?: row.localeTag` as the effective tag.
- `LocalAiTranslationService.kt:234` and `:335` pass both the effective tag and `row.localeTag` into instruction resolution.
- `cnr` has no measured directive; `cnr-Latn` does.

Concrete before/after:

- Before migration: row `cnr`, no override ÔåÆ effective `cnr`, row `cnr` ÔåÆ `measuredDirective("cnr", "cnr")` returns null.
- After the plan's migration: row `cnr-Latn`, override `cnr` ÔåÆ effective `cnr`, row `cnr-Latn` ÔåÆ `measuredDirective("cnr", "cnr-Latn")` falls through to the row tag and finds the `cnr-Latn` directive.

So the proposed override does **not** preserve translation behavior; it introduces steering into a previously bare-`cnr` project. A test asserting unchanged behavior would fail, or would have to encode the change as acceptable, which contradicts the plan.

**Additional migration-state contradiction:**

- Plan lines 170ÔÇô177 say preflight blocks when the target canonical folder already exists, but also says a crash mid-migration must be resumable idempotently. If the folder rename succeeds and the settings/hash write fails, the next run sees the canonical folder present and the old settings key/hash still present. That is either a "target already exists" conflict or a resumable partial state; the plan does not distinguish them or define persisted state to tell them apart.
- `LocalizePipeSettingsStore.serialize` (`LocalizePipeSettingsStore.kt:53-61`) and `LocalizePipeToolWindowController.writeAllLanguageSettings` (`LocalizePipeToolWindowController.kt:1001-1005`) both drop default-valued entries. Preserving empty/default rows needed to bind a canonical folder therefore requires an explicit serializer/controller change and updated round-trip tests, not just "schema remains unchanged."

**Required plan change:**

1. Prefer **not rewriting existing internal settings keys or source-change metadata keys during folder migration**. Rename the folder to the canonical qualifier and let project/root-scoped scan resolution bind that canonical folder to the existing internal key. That preserves `row.localeTag`, effective tag, steering, routing, and hashes without override tricks.
2. If rewriting the settings key is retained for some reason, define the exact migration-time preservation mechanism for the old row identity and prove, with before/after `resolveInstructions` and severity/routing tests, that no row-tag fallback can introduce or remove steering.
3. Define the partial-failure state machine explicitly: canonical folder present + legacy folder absent + old settings/hash key present is a **resume** state; canonical folder present + legacy folder present is a **conflict**. Specify which writes can be replayed idempotently and what the UI shows in each state.
4. Explicitly decide whether default/empty settings rows must be serialized or whether preserving internal keys makes that unnecessary; update the serializer/controller tests accordingly.

---

### P0-2. Canonical identity is still undefined for most alias groups, Compose, and user-entered locales

**Plan evidence:**

- The mapping table (lines 120ÔÇô150) defines canonical internal keys only for `sr-Latn-ME` / `sr-Cyrl-ME` (lines 149ÔÇô150).
- Hebrew/Indonesian/Yiddish rows list `he`/`iw`, `id`/`in`, `yi`/`ji` with no canonical internal row key.
- Tagalog/Filipino and Moldavian/Romanian are explicitly still "audit / classify before implementation" (lines 141ÔÇô142), and the plan itself lists the audit outcome as an operator approval still pending (line 378).
- The plan lists `ckb` and `ndc-ZW` as canonical mappings, yet the plan also says 85 dataset tags are absent from the pinned AOSP supported-locale list. `ckb` and `ndc` are in fact absent from `build/tmp/aosp_locale_config.xml` (only `sr-Latn-ME`/`sr-Cyrl-ME` appear at lines 582ÔÇô589; no `ckb`/`ndc` items exist). The plan never says whether AOSP-list absence means `platformSupported = false`, unknown, or still canonical-but-risky.
- The plan requires Compose per-kind behavior but does not define the canonical internal key or folder qualifier for a **new Compose** `sr-Latn-ME` entry (only `ANDROID_RES` canonical keys are stated). `TranslationApplier.addLanguage` currently computes one folder for the whole call (`TranslationApplier.kt:154`) and `ensureLocaleFile` uses `row.localeQualifierRaw` (`:232-239`), so per-kind resolution is not implementable without this contract.
- Scope warning lines 16ÔÇô17 includes "every user-entered/added locale," but ┬º3.2/┬º3.6 only classify the 271 dataset tags. Current UI suggestion sources rely on `Locale.getISOLanguages()` (`AddLanguageDialog.kt:461-474`, `LanguageSettingsDialog.kt:795`), which the plan bans without naming the replacement source for arbitrary tags such as `pt-BR`, `fr-CA`, `de-AT`, or an override typed by a user.

**Required plan change:**

- Provide the complete per-group table for **all** groups, with explicit canonical internal row key, canonical Android tag, canonical folder qualifier, aliases, and accepted alternates for each of `sr-Latn-ME`, `sr-Cyrl-ME`, `he/iw`, `id/in`, `yi/ji`, `tl/fil`, `mo/ro`, and every other collision group.
- Resolve the 85 absent tags into explicit status values and policy before freezing implementation; do not call a tag canonical while its platform-support status is undefined. State precisely what `platformSupported` means from the pinned AOSP list versus BCP 47/runtime acceptance.
- Define Compose canonical keys/qualifiers per group and mixed-kind behavior, including what happens when one `addLanguage` call contains Android and Compose targets.
- Define the catalog source and behavior for user-entered/added tags outside the 271 (full pinned language set generated into `src`, or a deliberate restricted catalog). Existing `AddLanguageDialog` suggestions (`Locale.getISOLanguages()` plus common/Gemma/recommendation tags) cannot simply be removed without losing current add-language coverage.
- Clarify the identity-layer test: `LanguageTagResolver.resolveKey` currently maps `iwÔåÆhe`, `inÔåÆid`, `jiÔåÆyi`, `sr-MEÔåÆcnr-Latn`, and `sr-Latn-ME`/`sr-Cyrl-ME` fall back to base `sr` via lines 83ÔÇô93. "Every one of 271 tags resolves to itself" must specify whether that is raw dataset/catalog lookup or the translation resolver; do not accidentally break existing directive resolution while fixing platform resolution.

---

### P0-3. The Play/release gate is not defined for unverified or Play-risk tags

**Plan evidence:**

- ┬º3.6 (lines 224ÔÇô229) declares `playAcceptance` as an axis with `known/safe`, `known risk/unverified`, and `unsupported`.
- The static checker is said to fail only on unmapped/unsupported tags without reasons, invalid syntax, duplicate canonical outputs, or stale copy.
- The release oracle is a manual check of the reported app plus representative fixtures (lines 349ÔÇô350).

**Problem:**

There is no rule for what the product or checker does when `playAcceptance` is `unverified` or `known risk`:

- Does `AddLanguageDialog` block, warn, or confirm such a language?
- Does `TranslationApplier` refuse folder creation/application?
- Does the static/release gate fail a project containing such a folder?
- How is `playAcceptance` populated/updated for each tag, and where is the evidence recorded?
- A manual Play upload of one app cannot establish Play acceptance for all 271 tags, the 85 AOSP-absent tags, or Compose packaging artifacts.

The plan therefore cannot satisfy "the release gate would stop a build with any unverified tag"; it currently stops only certain registry-table validation failures, not unverified tags in a user's project or bundle.

**Required plan change:**

1. Define the per-tag policy for `playAcceptance` values in every surface: Add Language, Language Settings/migration, scan/apply, and the static checker.
2. Add a committed per-tag evidence/status artifact with explicit `verified` entries and counter-evidence; default all unknown tags to an explicit blocked/warned state rather than silently treating AOSP presence as Play-safe.
3. Add a release-gate check that inspects the fixture/project folders or generated AAB metadata and fails on any tag without the required acceptance evidence for the configured release policy.
4. Record exact Play Console/AAB evidence per fixture, not just one reported app. At minimum cover: migrated `cnr`, fresh canonical `cnr-Latn`, `ckb`, `ndc-ZW`, `sr-Cyrl-ME`, `he/iw`, `id/in`, `yi/ji`, `tl/fil`, `mo/ro`, a Compose fixture, and a conflict-refusal fixture.
5. Specify exact AAB metadata assertions and tool versions; there is currently no release/Play/AAB tooling in `eval/scripts/` to point to.

---

## P1 blockers

### P1-1. Search expectations and override-picker behavior remain contradictory or undefined

**Search contradiction.** Plan lines 257ÔÇô261 say:

- `cnr`, `cnr-Latn`, `cnr_latn`, `Montenegrin`, `Montenegrin (Latin)` ÔåÆ one Montenegrin Latin entry;
- then say searching `cnr` also lists Cyrillic if its display name contains Montenegrin.

Under the stated matching rule (display name, internal code, aliases, Android tag, folder qualifier), `Montenegrin` also matches `Montenegrin (Cyrillic)`, and `cnr` as a substring matches `cnr-Cyrl` unless matching is token/alias-exact. The plan must state the matching algorithm (substring vs token vs exact field) and give authoritative expected result sets for `cnr`, `Montenegrin`, `cnr-Cyrl`, `sr`, `sr-ME`, `sr-Latn-ME`, `sr-Cyrl-ME`, `Serbian (Latin, Montenegro)`, `Serbian (Montenegro)`, folder queries such as `b+sr+Latn+ME` and `values-b+sr+Latn+ME`, and legacy aliases for all groups. Also specify deterministic sort/rank order and `Locale.ROOT` case folding; current code uses multiple ad hoc label/format paths (`LocaleDisplayUtil.kt:38-69`, `KeyTranslationsDialog.kt:194-199`, `LocalizePipeSettingsConfigurable.kt:731-736`).

**Override picker actually changes the override when the user simply confirms.** Current `LanguageSelectionDialog.filterList` matches only exact `it.tag.equals(targetTag, ignoreCase = true)` (`LanguageSettingsDialog.kt:844-867`), and `doOKAction` returns `selected.tag` (`:887`). The caller writes that directly into `overrideTagField.text` (`:433-438`). If the new catalog exposes one platform-group entry whose representative tag is canonical `cnr-Latn`, opening the picker for an existing override `sr-ME` or `cnr` and clicking Select will replace the preserved alias with `cnr-Latn`, changing effective steering even though the user did not choose a different language.

Required: define alias-aware preselection that **returns the existing alias tag unchanged when the user confirms the preselected entry**, or explicitly shows/previews the effective-tag change and requires confirmation. Add tests for opening the picker on `cnr`, `cnr-Latn`, and `sr-ME`, confirming unchanged, searching/selecting the platform entry, and ensuring `LanguageRecommendationRegistry` advice for `sr-ME` remains distinct (current exact-key lookup and distinct directive are visible at `LanguageRecommendationModels.kt:46-152`).

**Override catalog versus folder catalog.** `LanguageSelectionDialog` is a translation-override picker, not resource-folder creation. It must still expose distinct translation tags/directives (`sr-ME`, `cnr`, `cnr-Latn`, etc.) even if the Language Settings table groups them under one platform entry. The plan's "one shared catalog" wording conflates these domains. Define both views explicitly and test that selecting a grouped platform entry does not erase distinct override choices.

**Mixed roots and different alias keys.** `computeLanguageSettingsRows` and `buildSaveDataPerRoot` (`LanguageSettingsDialog.kt:44-137`) currently key rows by exact `localeTag`. Two roots can legitimately contain the same platform group under different internal keys (for example one root `cnr`, another `sr-ME`, or Android and Compose roots with different kinds). A single grouped table row cannot safely merge different per-root fields, and saving one row will overwrite/drop per-root values. Define the row-identity model (platform group + root + internal key, or per-root expansion) and test mixed-root/mixed-kind alias saves with differing instructions, overrides, disabled states, provenance, and modes.

### P1-2. Migration UX and live-state contract are not concrete enough to implement or test

- Final migration UX placement is still an unresolved operator decision (plan line 377). The plan recommends "Language Settings detail + tool-window banner" but does not pin one; tests cannot be authored for both alternatives.
- The migration preview contract is not specified: exact old/new folder paths, module/root, affected keys, settings fields (disabled/override/instructions/provenance/mode), source hashes, and conflict/partial-state messages. The prompt's safety-messaging requirement is not met by "preview/action fixture" alone.
- UI data models still lack the fields needed for the promised display: `LanguageSettingsRow` (`LanguageSettingsDialog.kt:141-153`) has only `localeTag`/`displayName`/settings fields; `LanguageAddTarget` (`AddLanguageModels.kt:3-9`) has only `existingLocaleTags`; `ToolWindowUiState` has no migration/conflict/status fields. Specify the model additions and their per-root/kind semantics.
- The implementation map omits UI consumers that currently build locale labels directly: `LocalizePipeSwingPanel.kt` (detected-locale summary, per-locale labels at lines 412/470/504) and `LocalizePipeSettingsConfigurable.kt` (its own `localeDisplayLabel` at lines 731-736). `OnboardingWizard.languageName` also still calls `Locale.forLanguageTag` (line 180) despite the UI authority ban.
- Live editing during migration is underspecified: `LanguageSettingsDialog.loadData` keys unsaved edits by raw `row.localeTag` (`LanguageSettingsDialog.kt:272-312`) and selected row by raw tag/index (`:323`). A rename from `cnr` to `cnr-Latn` will lose edits/selection unless remapped by platform identity. Define whether migration applies pending unsaved edits, blocks while dirty, or migrates only saved disk state, and test each.
- The serializer default-row issue (P0-1) also affects saving unchanged UI rows; `LanguageSettingsDialog.buildSaveDataPerRoot` constructs rows for every present root, but `serialize` drops all-default entries. Specify how canonical-folder binding survives an Apply with no custom fields.

### P1-3. Verification plan cannot yet prove the claimed UI and all-entry guarantees

1. **125% rendering is not forceable by the current harness as described.** `.pi/ui/README.md:96` explicitly says "No HiDPI. Scale factor is 1.0." `LanguageSettingsDialogUiTest.renderAndCheck` reads ambient `graphicsConfiguration.defaultTransform.scaleX` (`:372`), which is normally 1.0. The plan says "explicitly forces/asserts 1.25 scale" but names no mechanism. Specify a separate test JVM/Gradle invocation with `-Dsun.java2d.uiScale=1.25` (and enabled flag) or an explicit scaleable layout helper, assert the actual scale, and verify layout at that scale rather than only painting an image scaled by `Graphics2D.scale`.

2. **Text-fit assertions are not defined.** Current `renderAndCheck` only checks positive sizes, outer bounds, and painted-pixel count (`LanguageSettingsDialogUiTest.kt:331-390`); it does not detect clipped table cells or combo renderer text. The plan says "text fits or is exposed via tooltip/detail" while also leaving "wider column or selected-language detail/tooltip" undecided (plan lines 252ÔÇô254). Pick a concrete layout contract, assert with `FontMetrics`/cell renderer bounds and tooltip/accessible-name coverage, and render the long first-column labels at 125% for all codes, including `values-b+sr+Latn+ME`.

3. **The referenced test seam does not exist.** Plan line 245 cites `LanguageSettingsDialogEx`; the actual seam in this repo is `LanguageSettingsDialog.buildCenterPanelForTest()` (`LanguageSettingsDialog.kt:730`). Correct the reference and specify an equivalent constructible seam for the private `AddLanguageDialog` (currently private at `AddLanguageDialog.kt:71`, helpers private at `:404,461`) plus a test for `LanguageSelectionDialog`.

4. **All-entry catalog/UI invariants are missing.** The plan tests representative search queries and dataset lookup, but not a table-driven sweep over all 271 tags asserting each has a non-empty display name, internal code, canonical/platform status, folder qualifier (or typed unsupported/blocked result), search hits for each alias/form, no duplicate platform entries, and deterministic ambiguity listing. Add this sweep plus tests for `he/iw`, `id/in`, `yi/ji`, `tl/fil`, `mo/ro`, and representative user-entered tags outside the 271.

5. **Missing negative/status tests:** no rendered/tested UI for `unsupportedForAndroid` / `playAcceptance=unknown` / `known risk` labels, no Add Language test for switching AndroidÔåöCompose on a tag blocked only for Android, no test that a conflict in one selected root blocks before any VFS write (including settings files), no test for mixed-root alias save, and no test for copy guard against prohibited "not measured"/"unmeasured"/"without a measurement" wording in new migration/status strings. The parked measurement copy remains untouched, but new strings must not introduce those phrases.

6. **Dual implementation risk:** `eval/scripts/check_platform_locale_registry.js` (provisional) and the checked-in Kotlin registry can diverge. Plan should either generate one from the other or add a parity test that every 271-tag classification and generated qualifier matches between JS checker and Kotlin runtime.

7. **Existing tests will change, not just new ones.** Plan should explicitly include updating `LocaleDisplayUtilTest`, `LanguageRecommendationRegistryTest`, `LanguageSettingsDialogTest`, `LanguageSettingsDialogUiTest`, and `FilesystemResourceLayoutScannerTest` (the latter currently asserts `b+sr+Cyrl` ÔåÆ `sr-Cyrl`, `values-tr` ÔåÆ `tr`, etc.) and any render expectations. Add assertions that stale `values-b+cnr+Latn` and `cnr`-works-on-Android copy are gone.

---

## P2 additional recommendations

- **Resolve the reference-data path conflict.** Plan line 298 says no changes to `eval/dataset/*`, while ┬º3.6/┬º4 require a pinned AOSP snapshot in `eval/`. `build/tmp/aosp_locale_config.xml` and `build/tmp/language-subtag-registry.txt` are scratch/untracked and the AOSP file lacks source URL/revision metadata (only ICU 75.1/CLDR 45 comments; the IANA file has a `File-Date` header). Specify a committed durable path outside the frozen dataset or obtain explicit approval for an exception, and record source URL, revision, SHA-256, and retrieval date. Add the exact checker command to the verification/static-gate list.

- **Pin release-evidence environment.** Record Android Gradle Plugin/AAPT2/bundletool versions, fixture project and bundle path, expected language metadata, Play Console preflight/upload result, and which fixture produced each result. Distinguish verified tags from inferred/unknown ones; a single manual Play upload must not be reported as coverage for all 271 tags.

- **Implementation-map completeness.** Add `ui/swing/LocalizePipeSwingPanel.kt`, `settings/LocalizePipeSettingsConfigurable.kt`, and the `OnboardingWizard.languageName` call site (and any other `localeDisplay*`/`Locale.forLanguageTag` UI consumers) to ┬º4, or explicitly justify why they need no change. Mark whether each expected production path is covered by the planned `verify_steering_gap_result.js` allowed-path update.

- **UI naming freeze.** The plan's example label (`Montenegrin (Latin) ÔÇö cnr-Latn ┬À Android sr-Latn-ME ┬À folder values-b+sr+Latn+ME`) conflicts with existing `LocaleDisplayUtil` names/tests (`cnr-Latn ÔÇö Montenegrin (Latin)`, `sr-Latn-ME ÔåÆ Serbian (Latin, Montenegro)`). Choose exact display strings and tooltip/detail formats before implementation so tests are stable.

---

## All-entry coverage risks and untested/ambiguous cases

- **Unresolved canonical rows:** Hebrew/Indonesian/Yiddish alias groups, Tagalog/Filipino, Moldavian/Romanian, and every group without an explicit canonical internal key.
- **Unresolved status semantics:** 85 tags absent from the pinned AOSP supported-locale list, including `ckb` and `ndc-ZW` that the plan calls canonical; the plan must state whether these are platform-supported, unknown, or blocked, and how Play acceptance is recorded for them.
- **User-entered/additional locales:** the 271-tag audit does not cover arbitrary tags currently reachable through `Locale.getISOLanguages()`/typed overrides; there is no replacement catalog source yet.
- **Compose:** no named Compose Multiplatform version/matrix/fixture and no canonical internal key/folder policy for new Compose rows; mixed Android/Compose target lists are not fully specified.
- **UI grouping vs per-root identity:** mixed roots with different alias keys, conflict rows, and migration renames are not modeled in the UI row/save contract.
- **Play/status UI:** no tests or copy contract for `unsupportedForAndroid`, `playAcceptance=known risk/unverified`, conflict refusal, or partial migration resume.
- **Search ambiguity:** exact expected sets for `Montenegrin`, `cnr`, `Serbian`, alias groups, and folder qualifiers are not frozen, and override-picker preselection currently risks changing an existing override tag.
- **Existing copy rule:** new migration/status copy must avoid "not measured"/"unmeasured"/"without a measurement"; the parked evaluation copy is intentionally out of scope, but a copy guard for new strings is missing.

---

## Operator decisions and release evidence required before implementation

1. **Authorization for production `src/` paths** (and any `eval/` reference paths) remains explicitly pending; no implementation is authorized by this review.
2. **Final migration UX placement** (Language Settings detail vs tool-window banner vs both) must be chosen before UI contracts and tests can be finalized.
3. **Complete 271-tag audit outcomes** must be frozen: canonical vs accepted alternate vs legacy migration vs unsupported, including `ckb`, `ndc-ZW`, `he/iw`, `id/in`, `yi/ji`, `tl/fil`, `mo/ro`, and all 85 AOSP-absent tags.
4. **Per-tag Play acceptance policy** must define what `unverified` means in the product and release gate, and how verified status is stored/updated.
5. **Release evidence** must include the exact AOSP/IANA/CLDR source hashes, AAPT2/bundletool/AGP versions, fixture AABs, expected language metadata, and actual Play Console preflight/upload outcomes for the fixture matrixÔÇönot just one app migration. Do not claim Play acceptance from AOSP alone; record unknown/risk statuses honestly.
6. **Decision on preserving internal settings keys** during migration (recommended) versus implementing a more complex override/identity mechanism; this must be settled before implementation begins.
