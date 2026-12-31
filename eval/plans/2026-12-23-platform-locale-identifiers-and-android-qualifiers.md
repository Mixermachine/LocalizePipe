# Platform language identifiers and Android locale qualifiers

Date: 2026-12-23
Branch: `feature/language-steering-append-overwrite`
Status: **draft after first review round; second large three-reviewer round found blockers — NOT ready for implementation authorization**

Reviews:
- First round, two independent reviewers:
  - `eval/reports/platform_locale_plan_review_1_2026-12-23.md` — runtime/data review, verdict initially
    “request changes / not ready”.
  - `eval/reports/platform_locale_plan_review_2_2026-12-23.md` — UI/verification review, verdict initially
    “revise-before-implementation”.
- Second large round, three independent `deepseek-v4.1-flash` **thinking High** reviewers:
  - `eval/reports/platform_locale_plan_v2_review_1_2026-12-23.md` — exhaustive 271-tag/platform coverage;
    verdict **revise-before-implementation**.
  - `eval/reports/platform_locale_plan_v2_review_2_2026-12-23.md` — runtime/persistence/migration;
    verdict **revise-before-implementation**.
  - `eval/reports/platform_locale_plan_v2_review_3_2026-12-23.md` — UI/verification/release;
    verdict **revise-before-implementation**.

This draft incorporates the first-round reviews. The second large round found unresolved blockers
(recorded in §7); **do not treat this document as implementation-ready yet**. No production code,
dataset, generated routing Kotlin, or evaluation data has been changed.

**Scope warning (added after operator review):** this is not a Montenegrin-only bug fix. The platform
locale table and audit must cover all 271 dataset language tags and every user-entered/added locale.
The `cnr` rejection is one visible symptom of a general identifier-generation flaw.

## 1. Incident and facts

Publishing an app translated by LocalizePipe failed at Google Play. The app had `res/values-cnr` for
Montenegrin; Google Play rejected the bundle because it did not recognize `cnr` as an Android language
identifier.

- `cnr` is an IANA/ISO 639-3 code, but it is not a Google Play-accepted Android resource language.
- Android's own platform locale list (`AOSP core/res/res/values/locale_config.xml`, snapshot ICU 75.1 /
  CLDR 45 in `build/tmp/aosp_locale_config.xml` used for this investigation) contains
  `sr-Latn-ME` and `sr-Cyrl-ME`, not `cnr`.
- The IANA registry contains `cnr`, and the repo already pins CLDR 49 `likelySubtags` at
  `eval/dataset/cldr/likelySubtags.json` (`sr-ME` → `sr-Latn-ME`; no `cnr` entry). Android platform
  support, AAPT/BCP 47 syntax, and Google Play acceptance are three distinct authorities and must not be
  conflated.
- The correct Android BCP 47 tag for Montenegrin Latin is `sr-Latn-ME`. Its Android resource folder is
  **`values-b+sr+Latn+ME`**. `sr_Latn_ME` is Java/ICU spelling, not an Android folder name.
  `values-b+sr+Latn` omits the Montenegro region; `values-sr-rME` omits the Latin script; `values-cnr` is
  not a valid legacy Android qualifier (legacy language codes are two letters).
- The same generator flaw affects other dataset tags. A read-only audit of the current 271 dataset tags
  against Android rules found at least these classes:
  - **Invalid legacy syntax for three-letter codes:** bare three-letter codes are emitted without the
    required `b+` prefix (`cnr` → `values-cnr`, `ckb` → `values-ckb`); three-letter language + region
    without script becomes an invalid legacy qualifier (`ndc-ZW` → `values-ndc-rZW`).
  - **Android legacy-code mismatch (runtime never matches):** Android still resolves resource folders with
    the legacy Java codes `iw`, `in`, `ji` for Hebrew, Indonesian, and Yiddish; the current generator emits
    `values-he`, `values-id`, and `values-yi` for dataset tags `he`, `id`, `yi`, while the dataset also
    contains alias rows `iw`, `in`, `ji`. Android Lint explicitly warns that `values-he`/`values-id`/
    `values-yi` are not consulted (platform behavior differs from modern ISO 639-1 codes; see AOSP
    `LocaleFolderDetector` and Java `Locale` legacy mappings). These are the same class of bug: an
    internal tag is copied into a folder name instead of a platform mapping.
  - **Script/region ambiguity:** `cnr`, `cnr-Cyrl`, `cnr-Latn`, and `sr-ME` collapse to the same Android
    platform family (`sr-Latn-ME` / `sr-Cyrl-ME`) but have different internal steering rows; `values-sr-rME`
    omits the Latin script. `mo` (deprecated IANA code in the dataset) and `tl` (Android's `fil`/`tl`
    mapping) must be classified explicitly rather than mechanically copied.
  - **Coverage gap beyond syntax:** 85 of 271 dataset primary codes are absent from the pinned AOSP
    `locale_config.xml` supported-locale list (many are valid IANA/two-letter or web locales; some may be
    Play-risky). Syntax validity is not proof of platform or Play acceptance. The registry must classify
    every tag with separate syntax/platform/Play status and block or flag anything unverified before a
    folder is created.

## 2. Current behavior and failure points (verified in code)

### Generation / writing
- `scan/LocaleQualifierUtil.kt` uses `Locale.forLanguageTag` to derive tags and
  `localeTagToQualifier` to generate qualifiers. It produces `cnr`, `b+cnr+Latn`, `ckb`, `ndc-rZW`
  for the cases above and uses `Locale` for reverse parsing too.
- `apply/TranslationApplier.kt:153-154` computes one `folderName` for all targets in `addLanguage`
  before iterating, ignoring each target's `originKind`.
- `apply/TranslationApplier.kt:232-246` (`ensureLocaleFile`) returns an existing `row.localeFilePath`
  early; a legacy row keeps writing to the legacy folder. Its fallback creates `values-<localeQualifierRaw>`.
- `TranslationApplier` deletion and initial-settings paths also carry raw qualifiers/tags.

### Scanning / identity / settings
- `scan/ResourcePathClassifier.kt` exposes one `normalizedLocaleTag: String?` per folder.
  `scan/StringsXmlScanner.kt:46-50` and `:144-154` use `associateBy { normalizedLocaleTag }` and can
  silently overwrite duplicate/alias folders; `scanLanguageTargets` dedupes exact strings.
- `model/LanguageTagResolver.kt` only knows legacy aliases (`iw/in/ji`) and a small qualifier list
  (`sr-me` → `cnr-latn`); unknown `sr-Latn-ME` falls through to the base `sr`. Platform alias resolution
  must occur before that base fallback and must never collapse `sr-Latn-ME`/`sr-Cyrl-ME` to `sr`.
- Settings are keyed by exact internal locale tag (`LocalizePipeSettingsStore.languageSettingsFor`,
  `computeLanguageSettingsRows`, `buildSaveDataPerRoot`, `writeAllLanguageSettings`). Dataset/steering
  also uses internal tags. `LocalizePipeToolWindowController` and `OnboardingWizard` read/write these
  raw tags.
- `scan/SourceChangeMetadataStore.kt` stores source hashes under internal `localeTag`; any internal key
  change must migrate or preserve them or rows flip to `SOURCE_CHANGED`/`MISSING`.
- Dataset has **three distinct shipping tags** in this platform group: `cnr`, `cnr-Latn`, and `sr-ME`.
  `cnr-Latn` has a measured steering directive; `cnr` has no directive; `sr-ME` has a different
  directive. Their translation/steering behavior must not be silently merged or changed.
- Other consumers of classifier/tag identity: `FilesystemResourceLayoutScanner`, `KeyTranslationsDialog`,
  `SourceChangeMarkerManager`, deletion targets, and scan language targets.

### Display / search / copy
- `LocaleDisplayUtil` has custom names for `cnr`, `cnr-Latn`, `cnr-Cyrl`, `sr-ME`, and
  `sr-Latn-ME` (“Serbian (Latin, Montenegro)”) but does not show both internal and Android codes.
- `AddLanguageDialog` is private and duplicates suggestion/filter logic (`Locale.getISOLanguages()` plus
  Gemma/recommendation/existing tags); `LanguageSelectionDialog` duplicates it again and matches
  preselected tags only exactly (`filterList(preferredTag)`).
- `LanguageRecommendationModels.kt` contains stale copy claiming `values-b+cnr+Latn` is the Android folder
  and that `cnr` is compatible with both platforms; `sr-ME` recommendation advice is distinct.
- Parked evaluation-copy cleanup (“not measured/unmeasured/without a measurement”) is explicitly out of
  scope and must not be touched or expanded by this plan.

## 3. Target contract

### 3.1 Three separate identity concepts

1. **Internal language row tag** — the dataset/settings/steering key (`cnr`, `cnr-Latn`, `cnr-Cyrl`,
   `sr-ME`, etc.). Existing rows are never silently rewritten during scan.
2. **Platform locale group** — one Android resource locale identity, e.g. `sr-Latn-ME`; it has one
   canonical Android BCP 47 tag and qualifier, plus zero or more legacy/accepted-alternate qualifiers.
   It may be reached by multiple internal row aliases.
3. **Effective translation tag** — resolved from stored override or internal row tag (unchanged runtime
   rule); must remain unchanged by folder/platform migration.

A new pure `PlatformLocaleRegistry`/`LocaleCatalog` layer is the single authority for conversions between
these domains and for UI display/search metadata. `Locale.forLanguageTag`/`Locale.getISOLanguages()` must
not be used for platform qualifier generation, parsing, or tag normalization in the UI.

### 3.2 Platform mappings and canonical entries

Explicit initial mappings (audit will enumerate all 271 dataset tags):

| Platform group | Canonical Android tag | Canonical folder qualifier | Internal tags/aliases that map here |
|---|---|---|---|
| `sr-Latn-ME` | `sr-Latn-ME` | `b+sr+Latn+ME` | `cnr`, `cnr-Latn`, `sr-ME` (legacy/migration aliases; see 3.3) |
| `sr-Cyrl-ME` | `sr-Cyrl-ME` | `b+sr+Cyrl+ME` | `cnr-Cyrl` |
| `sr-Latn` | `sr-Latn` | `b+sr+Latn` | `sr-Latn` |
| `sr-Cyrl` | `sr-Cyrl` | `b+sr+Cyrl` | `sr-Cyrl` |
| `sr` | `sr` | `sr` | `sr` |
| `ckb` | `ckb` | `b+ckb` | `ckb` |
| `ndc-ZW` | `ndc-ZW` | `b+ndc+ZW` | `ndc-ZW` |
| Hebrew group | `he`/`iw` (platform legacy `iw`) | `iw` | `he`, `iw` (collision/alias policy applies) |
| Indonesian group | `id`/`in` (platform legacy `in`) | `in` | `id`, `in` (collision/alias policy applies) |
| Yiddish group | `yi`/`ji` (platform legacy `ji`) | `ji` | `yi`, `ji` (collision/alias policy applies) |
| Tagalog/Filipino | audit | `tl` or `fil` policy from platform table | `tl` (dataset row); classify before implementation |
| Moldavian/Romanian | audit | `ro-rMD` (or explicit unsupported/legacy decision) | `mo` (deprecated IANA); classify before implementation |

Explicit policy for existing valid Chinese forms: keep `zh-CN` → `zh-rCN` and `zh-Hans` →
`b+zh+Hans` as accepted valid qualifiers; do not rename valid existing folders. `zh-TW` → `zh-rTW`,
`zh-Hant` → `b+zh+Hant` adhere to the same explicit policy. The table audit will classify every
dataset tag into one of:

- **canonical** — generated for new Android resources;
- **acceptedAlternate** — syntactically/platform valid existing qualifier that is kept without forcing
  migration (e.g. `zh-rCN`);
- **legacyNeedsMigration** — invalid or platform-mismatched folder (at least `cnr`, `b+cnr+Latn`,
  `b+cnr+Cyrl`, `sr-rME`, bare `ckb`, `ndc-rZW`; full list from audit);
- **unsupportedForAndroid** — no recognized Android mapping; creation blocked, existing folders flagged.

For new `ANDROID_RES` entries, canonical internal key for the `sr-Latn-ME` group is `cnr-Latn` (the
measured-directive row); `sr-Cyrl-ME` uses `cnr-Cyrl`. `cnr` and `sr-ME` remain valid stored/legacy row
tags and are accepted aliases, never silently dropped.

### 3.3 Existing rows, migration, and translation preservation

- **No rewrite during scan/open.** Existing project folder and settings keys stay untouched until the
  operator runs an explicit migration action.
- Migration for a legacy row in a platform group:
  - folder is renamed to the canonical qualifier (e.g. `values-cnr` → `values-b+sr+Latn+ME`);
  - the internal settings row is migrated to the canonical key (`cnr-Latn`), preserving disabled,
    instructions, provenance, and instructionMode; to preserve translation behavior exactly, if the old
    effective tag (`oldOverride ?: oldInternalTag`) differs from the canonical key, store that old
    effective tag as `translationLocaleTag` override (e.g. old `cnr` with no override → new
    `cnr-Latn` row with override `cnr`; old `sr-ME` → override `sr-ME`; old `cnr` with override
    `cnr-Latn` stays override `cnr-Latn`);
  - source-change hashes move from the old internal key to the canonical key (copy before delete,
    idempotent); `SourceChangeMetadataStore` fields are preserved.
  - preferred "Use recommendation" behavior and steering resolution must remain reachable; tests must
    assert old `cnr`, `cnr-Latn`, and `sr-ME` effective tags/instructions/steering/routing decisions are
    unchanged after migration.
- Preflight migration:
  - if the target canonical folder already exists, or a root contains multiple alias rows/folders for
    one platform group, block with a conflict showing all paths/keys and touching nothing;
  - never merge or delete translations/settings automatically;
  - settings JSON schema remains unchanged;
  - all mutations run in one `WriteCommandAction`; validation/read all inputs before writing; if a
    failure/crash occurs mid-migration, the next scan/migration sees an incomplete/conflicting state and
    can resume idempotently without data loss.
- If a legacy folder has no settings entry/source metadata, migration uses the canonical key; if
  metadata/settings keys disagree, that is a conflict, not a silent choice.
- Settings save paths (`computeLanguageSettingsRows`, `buildSaveDataPerRoot`,
  `writeAllLanguageSettings`) must preserve alias/canonical rows per root and not drop empty/default
  entries that are needed to bind a canonical folder; no existing non-default fields are lost.
- `writeAllLanguageSettings` and ToolWindow controller scan/rescan plumbing are in scope.

### 3.4 Scanner and duplicate handling

- `ResourcePathClassifier` must return the raw folder/qualifier plus parsed platform resolution/status
  instead of a single `normalizedLocaleTag`.
- Scanner resolution is **project/root-scoped**: after reading root settings and source metadata, map a
  platform qualifier to the existing internal key (canonical or alias) for that root:
  - one matching settings/metadata key → use it;
  - none → canonical internal key for the platform group;
  - multiple conflicting keys or multiple folders mapping to the same platform group in one root →
    emit a conflict diagnostic and do not silently choose/overwrite; preserve all raw paths for repair.
- Do not filter legacy/unmapped/malformed folders out of scan/delete/key-translation paths as `null`;
  surface them as legacy/unsupported/conflict entries so they can be migrated or reported.
- All consumers are covered: `StringsXmlScanner` (`scan`, `scanDeletionTargets`, `scanLanguageTargets`),
  `FilesystemResourceLayoutScanner`, `KeyTranslationsDialog`, `SourceChangeMetadataStore`,
  `SourceChangeMarkerManager`, `LocalizePipeToolWindowController`, `OnboardingWizard`.

### 3.5 Write paths and per-kind policy

- `TranslationApplier.addLanguage` resolves the qualifier inside the target loop from
  `target.originKind`; a single call may mix Android and Compose targets. Preflight every selected target
  before the first VFS write; if any target is unsupported or has a platform conflict, create nothing
  and return a typed error.
- `addLanguage` checks platform-equivalent existing locales (not exact string equality) before creating
  a folder; Add Language UI also reports alias conflicts before OK.
- `ensureLocaleFile`:
  - if `row.localeFilePath` points to a legacy/mismatched folder, block apply with a “migrate locale
    folder first” result; do not create a second canonical folder;
  - otherwise resolve the canonical qualifier from registry using `row.originKind`.
- Deletion paths resolve through the same registry; conflicts/legacy handling is explicit.
- **Compose policy (resolved scope):** `ANDROID_RES` uses the Android platform mapping above and is the
  incident scope. `COMPOSE_RESOURCES` retains Compose-valid qualifiers (Compose supports 2/3-letter
  language codes; `values-cnr` remains accepted there; script/region forms follow Compose's documented
  BCP 47 `b+` rules). The registry is keyed by `ResourceKind`, tests a Compose fixture, and an AAB/Play
  preflight must confirm Compose packaging does not introduce an Android `values-*` folder that Play
  rejects. If it does, extending canonical Android mapping to Compose is a separately reviewed follow-up.

### 3.6 Authorities and versioned data

Keep three status axes separate on every registry entry: `syntaxValid`, `platformSupported`,
`playAcceptance` (known/safe, known risk/unverified, unsupported).

- **AAPT/BCP 47 syntax**: legacy form only for 2-letter ISO 639-1 language + optional `rREGION`;
  `b+` form for 3-letter language, script, numeric region, or extra subtags; scripts 4 letters title-case,
  region 2 letters uppercase or 3 digits. Validate in table checker.
- **Android platform**: pinned AOSP `locale_config.xml` snapshot (URL + revision + SHA recorded in the
  reference file) and the repo's existing CLDR 49 `likelySubtags.json` for script/regional inference.
  Do not rely on JDK/ICU runtime locale data.
- **Google Play**: IANA registry validity plus a Play preflight/manual AAB upload as the release oracle;
  do not claim Play acceptance from AOSP alone. Record which entries are verified versus inferred/risk.
- Production runtime uses a checked-in Kotlin registry/generated table under `src` (or adjacent main
  resource); `eval/` holds the pinned snapshot and validator, not a runtime dependency.
- A static checker validates the table against the pinned snapshot and classifies all dataset tags,
  failing on: unmapped/unsupported tags without reasons, 3-letter legacy qualifiers, duplicate platform
  canonical outputs without explicit collision policy, or stale `values-cnr`/`values-b+cnr+Latn`
  references in recommendation copy.

### 3.7 Display, catalog, and search

Create one shared internal catalog/search API (used by `LocaleDisplayUtil`, `AddLanguageDialog`,
`LanguageSelectionDialog`, settings rows, tooltips, and tests). `AddLanguageDialog` gets an internal
preview/test seam analogous to `LanguageSettingsDialogEx`'s test seam; logic is not private-only.

- Each platform-group entry displays human name, internal/platform codes, and where relevant the folder
  qualifier. Example target (exact punctuation tuned by render review):
  `Montenegrin (Latin) — cnr-Latn · Android sr-Latn-ME · folder values-b+sr+Latn+ME`
  with aliases `cnr`, `sr-ME` shown/tooltipped as legacy aliases. Existing legacy row details may show
  its preserved overlay/effective tag so migration is understandable.
- Language Settings table shows a readable Locale label plus the Android/folder annotation via a wider
  column or selected-language detail/tooltip (must remain readable/clipped-free at 125%); the selected
  language details show both codes and any legacy/conflict/migration action.
- Search normalizes case, whitespace, `-`/`_` equivalence and matches display name, internal code,
  canonical code, legacy aliases, Android tag, and folder qualifier. Explicit expected results:
  - query `cnr`, `cnr-Latn`, `cnr_latn`, `Montenegrin`, `Montenegrin (Latin)` → one Montenegrin Latin
    platform entry (canonical `cnr-Latn`, Android `sr-Latn-ME`, aliases scan `cnr`/`sr-ME`);
  - query `sr-Latn-ME`, `sr_Latn_ME`, `Serbian (Latin, Montenegro)` → the same entry;
  - query `cnr-Cyrl` or `sr-Cyrl-ME` → the distinct Montenegrin Cyrillic entry (`cnr-Cyrl`);
  - searching `cnr` also lists Cyrillic if its display name contains Montenegrin (expected list stated
    explicitly in tests; no duplicate entries for one platform group).
- Override picker uses the same catalog and matches preselected tag by alias identity (never exact-only);
  no duplicate rows for one platform locale. Recommendation resolution for a grouped entry is
  deterministic (canonical row recommendation is primary; legacy row/override keeps its own advice when
  selected explicitly); tests cover `cnr`, `cnr-Latn`, `sr-ME` advice distinctness.
- `LocaleDisplayUtil` and all settings/onboarding/tool-window labels use the catalog; replace
  `AddLanguageDialog.normalizeLocaleTag` and `Locale.forLanguageTag` qualifier parsing/construction in UI.
- Update recommendation copy that names `values-b+cnr+Latn` or says bare `cnr` works on Android; do not
  alter unrelated measurement/evaluation copy. Parked measurement-copy issue remains untouched.

## 4. Implementation map (for a later authorized pass)

Production paths expected:
- new platform locale registry/catalog (under `model/` or `scan/`, pure Kotlin + generated/checked-in
  data)
- `scan/LocaleQualifierUtil.kt` (compatibility facade delegating to registry)
- `scan/ResourcePathClassifier.kt`
- `scan/StringsXmlScanner.kt`
- `scan/FilesystemResourceLayoutScanner.kt`
- `model/LanguageTagResolver.kt`
- `model/LocaleDisplayUtil.kt`
- `apply/TranslationApplier.kt`
- `scan/LocalizePipeSettingsStore.kt` (alias-aware lookup/save and migration metadata)
- `scan/SourceChangeMetadataStore.kt` (hash key migration)
- `apply/SourceChangeMarkerManager.kt` / any source-marker path resolution
- `ui/dialog/KeyTranslationsDialog.kt`
- `ui/dialog/AddLanguageDialog.kt`
- `ui/dialog/LanguageSettingsDialog.kt` (including `LanguageSelectionDialog`, row model, save/load,
  migration action)
- `ui/toolwindow/LocalizePipeToolWindowController.kt`
- `ui/onboarding/OnboardingWizard.kt`
- `model/LanguageRecommendationModels.kt` (stale folder guidance only)
- possibly `model/LanguageRecommendationModels` / panel labels for grouped aliases.

Data/checker artifacts (later; not now): pinned AOSP locale reference file + metadata/hash,
`eval/scripts/check_platform_locale_registry.js` (name provisional), table-generation/checker tests.
No changes to `eval/dataset/*`, `src/generated/*` routing/steering, or steering/translation evaluation
data. Any final production paths require explicit authorization and updating
`verify_steering_gap_result.js` allowed-path list; none is edited in this planning pass.

## 5. Verification plan (after approval; not run in this pass)

### Unit / data
- Registry/table tests for all incident cases and round-trips:
  - `cnr`/`cnr-Latn`/`sr-ME` → platform `sr-Latn-ME` → `b+sr+Latn+ME`; `cnr-Cyrl` →
    `sr-Cyrl-ME` → `b+sr+Cyrl+ME`; `sr-Latn` → `b+sr+Latn`; `sr-Cyrl` → `b+sr+Cyrl`;
  - `ckb` → `b+ckb`; `ndc-ZW` → `b+ndc+ZW`; `zh-CN` → `zh-rCN` (accepted alternate), `zh-Hans`
    → `b+zh+Hans`, `zh-TW`/`zh-Hant` similarly;
  - Android legacy-code groups: `he`/`iw` → folder `values-iw`, `id`/`in` → `values-in`,
    `yi`/`ji` → `values-ji`; collision/alias rules prevent dual rows in one root; audit records
    `tl`/`fil`, `mo`/`ro`, and all remaining dataset tags;
  - `b+sr+Latn+ME`/`b+sr+Cyrl+ME` reverse resolution never returns `sr`/`sr-Latn`/`sr-Cyrl`;
  - every one of the 271 dataset tags resolves to itself for dataset lookup and has explicit platform
    classification/reason; syntax/platform/Play status axes tested separately;
  - unsupported tag returns typed unsupported result (never empty folder name or raw tag).
- `LanguageTagResolverTest`: existing aliases (`iw/in/ji`), script/regional fallback (`de-AT` → `de`),
  new aliases checked before base fallback; `cnr-Latn`/`sr-ME` steering and effective-tag resolution
  unchanged.
- Migration/settings/hash tests: existing `cnr`, `cnr-Latn`, `sr-ME` rows; preserves all
  `LanguageSettings` fields; effective translation tag preservation via override; source hashes moved
  and retained; idempotent resume after partial failure; target/collision preflight; mixed-root and
  multi-alias conflicts; settings JSON unchanged schema; `writeAllLanguageSettings` no dropped rows.
- Applier tests: Android `addLanguage` creates `values-b+sr+Latn+ME`; platform-aware duplicate check;
  mixed Android/Compose target preflight; `ensureLocaleFile` refuses legacy path and resolves canonical
  kind-specific path; Compose fixture behavior explicit; delete/scanDeletionTargets alias handling.
- Scanner/classifier tests: canonical + legacy folders; duplicate folders produce conflicts and preserve
  both paths; settings/source metadata root-scoped resolution; unknown/legacy rows not silently
  filtered; `KeyTranslationsDialog` variant dedupe respects platform identity.

### UI / platform / render
- Shared catalog/search tests: queries `cnr`, `cnr-Latn`, `cnr_latn`, `sr-Latn-ME`, `sr_Latn_ME`,
  `Montenegrin`, `Montenegrin (Latin)`, `Serbian (Latin, Montenegro)`, `cnr-Cyrl`, `sr-Cyrl-ME`;
  expected result sets, no duplicate platform entries; override picker alias preselection; settings row
  display includes internal + Android + folder codes; legacy/conflict state shown.
- `AddLanguageDialog` platform UI test (new test seam): search/results, already-detected alias check,
  unsupported-for-Android row blocked before folder creation; recommendation copy accuracy for
  `cnr`/`cnr-Latn`/`sr-ME` without measurement/other unrelated copy changes.
- `LanguageSettingsDialogUiTest` extension: migration preview/action fixture in temp VFS; conflict
  refusal; selected row and unsaved edits preserved across rescan/rename; all fields retained.
- Render harness explicitly forces/asserts 1.25 scale (not ambient 1.0), renders Add Language, override
  picker, Language Settings table/detail, migration dialog; assert component bounds and text fits or
  is exposed via tooltip/detail, with no clipped codes.
- Full Kotlin suite (`--no-build-cache --rerun-tasks`) in visible titled console; all static gates
  (`reproduce_small_hybrid_claim`, routing contract 16/16, generated Kotlin check, steering-gap
  verifier, promotions, ledger 9474, red set, coverage, hold, operator decisions, etc).

### Release / manual oracle
- On the reported app after approval/implementation: use the migration action on `values-cnr` →
  `values-b+sr+Latn+ME`, build an AAB, inspect bundle language metadata and Play Console preflight/upload;
  record result.
- Also verify a fresh Add Language fixture (`cnr`), representative three-letter/script fixtures (`ckb`,
  `ndc-ZW`, `sr-Cyrl-ME`), Compose fixture, and conflict refusal in a real AAB build or equivalent
  AAPT2/bundletool check. Play preflight is the release oracle for acceptance.

## 6. First-round decisions (superseded where noted in §7)

First-round decisions; the second review round found several under-specified or unsafe (see §7):
- Separate internal row tag, platform locale group, and effective translation tag; never silently rewrite
  existing internal rows during scan.
- Preserve translation behavior during migration via effective-tag override (`cnr`/`sr-ME` legacy →
  canonical `cnr-Latn` with override retaining old effective tag); source hashes migrated.
- One canonical platform entry per platform group in UI; aliases searchable; explicit cnr/Cyrillic
  result expectations; override preselection alias-aware.
- Scanner/classifier project-scoped resolution and explicit duplicate/conflict handling; all consumers
  included; no silent data loss.
- Android vs Compose per-kind policy: Android canonicalized; Compose retains Compose-valid qualifiers
  with fixture/AAB verification.
- Migration UX: explicit per-root preview/action with old/new paths, conflict refusal, no automatic
  rename/delete/merge; idempotent implementation requirements.
- Separate authority axes (syntax / Android platform / Play), pinned AOSP + existing CLDR 49 data, and
  Play preflight as release oracle; no JDK platform authority.
- Test and render scope expanded for unsupported flow, migration, collisions, and forced 125% checks.

Still requiring operator approval after this plan review:
1. authorization to touch the listed `src/main` paths (production code is frozen by default);
2. final migration UX placement (Language Settings detail + tool-window banner recommended);
3. exact pending audit outcomes for all 271 tags (accepted alternates vs legacy vs unsupported) before
   implementation is frozen;
4. any Play-acceptance claims not directly proven by the AAB/Play preflight; implementation should
   record unknown/risk statuses rather than guessing.

No implementation has been performed.


## 7. Second large review round (three High reviewers): NOT READY

All three independent reviewers returned **revise-before-implementation**. Their reports are listed at
the top. The following blockers supersede any contradictory first-round statements in §3–§6:

### P0 blockers identified

1. **Exhaustive 271-tag registry is still absent.** Only ~20 dataset tags are named in this plan; 251
   have no explicit outcome; bare `zh` is omitted and `zh-Hans` tests a non-dataset tag. The approval
   package must include the complete checked-in 271-row table with internal identity, platform group,
   canonical Android/Compose qualifier, legacy/accepted alternates, display/search aliases,
   syntax/platform/Play status with reasons, and migration/effective-tag policy. Static checker must
   fail on missing/extra/deprecated/duplicate rows.

2. **Authority matching and canonicalization rules are undefined/inconsistent.** The “85 absent from
   AOSP” count is not reproducible (reviewer 1 computed 83 under base-language matching). `ckb` and
   `ndc-ZW` are called canonical but have no AOSP anchor; it is unclear whether they are supported,
   unverified, or blocked. The plan must state AOSP matching/normalization rules, when CLDR
   maximize/minimize adds script/region, and the exact truth table from syntax/platform/Play statuses
   to creation/migration/UI behavior.

3. **Additional tags/groups are missed or unclassified.** `bh` (IANA-deprecated 2026-06-14, preferred
   `bih`), `no`/`nb`/`nn`, `yi`/`ji` (no Yiddish AOSP anchor), `mo`/`ro`, `tl`/`fil`, and bare `zh` need
   explicit outcomes. Platform-overlap groups beyond `cnr` include `zh`/`zh-CN`, `zh-Hant`/`zh-TW`,
   `sr`/`sr-Cyrl`, `sd`/`sd-Arab`, `bm`/`bm-Latn`, `ku`/`ku-Latn`, `tk`/`tk-Latn`, `uz`/`uz-Latn`,
   and `he`/`iw`, `id`/`in`, `yi`/`ji`; distinct measured rows and steering cannot be silently merged.

4. **Proposed migration changes existing steering.** Migrating bare `cnr` to row key `cnr-Latn` with
   override `cnr` makes `measuredDirective` fall back to the `cnr-Latn` row directive, introducing
   steering that bare `cnr` did not have; UI recommendations likewise become wrong. Reviews recommend
   keeping existing internal settings keys and binding canonical folders via project/root-scoped scan
   resolution, rather than rewriting keys/overrides.

5. **Per-root settings are flattened.** Runtime and UI fold roots by locale tag
   (`putIfAbsent(localeTag)` / exact `row.localeTag` merge and write-back). Canonicalizing aliases makes
   this lossy. Runtime and UI need per-root identity/resolution and a defined representation when roots
   differ in override, instructions, mode, or disabled state.

6. **Crash-recovery and default-row contracts conflict.** “Block if target exists” contradicts
   “resume idempotently” after a partial rename/settings/hash write. Define durable migration state or
   unambiguous partial-state detection, ordering, hash merge/conflict rules, and idempotent retry.
   Also resolve that `serialize`/`writeAllLanguageSettings` drop all-default rows while the plan assumes
   they can persist.

7. **Runtime/UI model and consumer coverage is incomplete.** Missing/underspecified: `ScanModels`,
   `AddLanguageModels`, `DeleteTranslationModels`, `RowModels`, `ToolWindowUiState`,
   `SourceChangeMarkerManager`, `LocalizePipeSwingPanel`, `LocalizePipeSettingsConfigurable`,
   `OnboardingWizard` language selection/write retention, mixed Android/Compose `addLanguage` initial
   settings keys, and `applyInitialSettings` canonical-key behavior.

8. **UI/search/verification contracts are not frozen.** Search rules conflict (`cnr` substring matches
   Cyrillic unless token/alias semantics are defined); override picker returns canonical tag on simple
   confirmation and can change an existing `sr-ME`/`cnr` override; override picker and folder catalog
   are different domains. Mixed-root UI rows, unsaved edits during migration, 125% scale forcing
   (current test harness says scale 1.0), text-fit assertions, the non-existent `LanguageSettingsDialogEx`
   seam, all-entry UI sweeps, and negative/status tests are missing.

9. **Play/release gate is undefined for unverified/risky tags.** `playAcceptance` statuses have no
   population source, per-surface action, evidence artifact, or checker rule. One manual AAB/Play
   upload cannot establish acceptance for 271 tags; Play preflight/upload evidence must be recorded per
   representative class and unknown states must be explicit. Compose version/fixture is unnamed.

10. **Pinned authorities are incomplete and live in scratch.** IANA registry is not listed as a pinned
    checker source; AOSP snapshot lacks URL/revision/SHA; Android legacy-code and Compose authorities
    are not pinned; scratch paths are under `build/tmp/`. Specify durable committed reference paths
    outside frozen `eval/dataset/*` (or obtain authorization) with source metadata and hashes.

### Operator decisions required before the plan can be frozen

1. **Preserve existing internal settings keys** during folder migration (all three reviewers recommend
   this) versus canonicalizing keys with a new steering/override contract. If preserving keys, define
   how canonical folders bind to legacy keys in scanner/UI/add-language flows.
2. **Per-root UI/runtime settings model:** per-root rows/detail editor vs explicit merge rules that
   never write one root's values into another.
3. **Durable crash-recovery strategy:** marker/journal vs inferable partial-state machine, including
   hash conflict rules.
4. **Compose policy/version/fixture** and canonical internal keys/qualifiers for new Compose entries
   and mixed Android/Compose targets.
5. **Catalog policy for non-dataset/user-entered tags**, including the replacement for
   `Locale.getISOLanguages()` suggestions and fail-closed classification behavior.
6. **Play acceptance policy:** allowed behavior per status (block/warn/migrate-only), who may mark an
   entry verified, evidence storage, and release-gate mechanics.
7. **Final migration UX placement** (Language Settings detail vs tool-window banner vs both) and
   exact preview/conflict/partial-state copy.
8. **Authorization for production `src/main` paths and durable reference-data paths**, plus the
   `verify_steering_gap_result.js` allowed-path update, only after the revised plan passes review.

No implementation has been performed.
