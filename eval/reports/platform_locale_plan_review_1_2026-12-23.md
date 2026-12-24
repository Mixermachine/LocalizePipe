# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: max
- Events: 4200; tool calls: 55; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_plan_review_1_2026-12-23_events.jsonl
---## Independent Review 1 ÔÇö Runtime / model / data

**Plan reviewed:** `eval/plans/2026-12-23-platform-locale-identifiers-and-android-qualifiers.md`

**Verdict: Request changes ÔÇö not ready for implementation authorization.**  
The diagnosis of the current generator is accurate, and the plan correctly identifies that `Locale.forLanguageTag` cannot remain the platform authority. However, the target contract is still underspecified in several runtime/data areas where implementing it naively would cause silent data loss, steering/translation changes, or invalid-folder regressions.

Read-only review; no files were modified.

---

### What the plan gets right (verified in code)

- `LocaleQualifierUtil.localeTagToQualifier` uses `Locale.forLanguageTag` and currently produces:
  - `cnr` ÔåÆ `cnr`
  - `cnr-Latn` ÔåÆ `b+cnr+Latn`
  - `ckb` ÔåÆ `ckb`
  - `ndc-ZW` ÔåÆ `ndc-rZW`
- `qualifierToLocaleTag("b+sr+Latn+ME")` returns `sr-Latn-ME`, and `LanguageTagResolver.resolveKey` then falls back to the base language `sr` (`src/main/kotlin/.../model/LanguageTagResolver.kt` `resolveKey`).
- `TranslationApplier.addLanguage` computes `folderName` once from the raw tag; `ensureLocaleFile` uses `row.localeQualifierRaw` directly.
- Settings are keyed by exact internal tag (`LocalizePipeSettingsStore.languageSettingsFor`, `applyInitialSettings`, scanner lookup).
- The stale recommendation copy in `LanguageRecommendationModels.kt` does claim `values-b+cnr+Latn` is Android-only and `cnr` works for both platforms.
- The repo already contains a pinned CLDR 49 `likelySubtags.json` (`eval/dataset/cldr/likelySubtags.json`, Unicode 16.0.0 / CLDR 49). It has no `cnr` entry and maps `sr-ME` ÔåÆ `sr-Latn-ME`. That file should be cited/reused as one of the pinned references rather than introducing an unexplained CLDR version.

---

## Blocking findings

### B1. The `sr-Latn-ME` platform group has three shipping internal tags, not two, and they have different translation behavior

The plan table lists `cnr` / `cnr-Latn` and mentions `sr-ME` only as an open question, but the dataset has separate `SUPPORTED` rows for all three:

- `cnr` ÔÇö `LanguageRoutingGenerated.kt:2368`
- `cnr-Latn` ÔÇö `LanguageRoutingGenerated.kt:2492`
- `sr-ME` ÔÇö `LanguageRoutingGenerated.kt:13543`

The repo's CLDR 49 `likelySubtags.json:5726` maps `sr-ME` to `sr-Latn-ME`, while `cnr` is absent from that CLDR file. `SteeringGenerated.kt` has a directive for `cnr-Latn` (line 29) and a different one for `sr-ME` (line 117), and **no directive for bare `cnr`**. `LanguageRecommendationRegistryTest` explicitly asserts that the `sr-ME` directive differs from `cnr-Latn`.

Consequences the plan must settle before implementation:

- The mapping table is incomplete: `sr-ME` needs an explicit platform mapping (CLDR says `sr-Latn-ME`) and its legacy folder `values-sr-rME` must be included in legacy policy.
- The platform group `sr-Latn-ME` needs an explicit **platform-group ID** separate from any internal tag, plus the full set of internal tags belonging to it (`cnr`, `cnr-Latn`, `sr-ME`) and aliases.
- The plan must define which internal tag owns the single canonical folder per project, how existing folders/settings bind to it, and how collisions are reported. A project can currently contain `cnr`, `cnr-Latn`, and/or `sr-ME` settings/metadata; a silent choice loses one of them.

### B2. Canonicalizing a selection to internal `cnr` can change translation steering and override behavior

The plan recommends `cnr` as the primary product code with `cnr-Latn` as an accepted alias. But in the dataset these are distinct measured rows with different behavior:

- `cnr` has `directiveProvenance = "no-directive"` in the generated routing row and no `SteeringGenerated` directive.
- `cnr-Latn` has a measured directive.
- `LanguageRecommendationModels` only applies the `cnr` ÔåÆ `cnr-Latn` override when the user accepts the recommendation checkbox.

If selecting/searching `cnr-Latn` or `sr-Latn-ME` persists canonical internal tag `cnr` without preserving the effective translation tag or override, a user who previously had the `cnr-Latn` directive now gets the bare `cnr` behavior. That violates the plan's own ÔÇ£translation behavior stays unchangedÔÇØ requirement.

The contract must explicitly separate:

1. the project/settings row key,
2. the platform folder identity, and
3. the effective translation locale tag/override and measured steering resolution.

At minimum it needs a deterministic rule for selecting an alias and a regression test that `cnr`, `cnr-Latn`, and `sr-ME` directives/overrides remain reachable and unchanged.

### B3. `ResourcePathClassifier` / scanner cannot keep a single `normalizedLocaleTag`; duplicate-folder handling is currently silent

Because one platform qualifier now maps to multiple internal tags, `ClassifiedResourcePath.normalizedLocaleTag: String?` is not a sufficient scan result. The classifier needs to return the platform locale descriptor/qualifier plus legacy/unsupported status, and **project-scoped resolution** must happen after settings are read. The plan's implementation map is incomplete here:

- `StringsXmlScanner` currently builds `localeLookup = localeFiles.associateBy { it.normalizedLocaleTag ?: "" }` (`StringsXmlScanner.kt:50`). If a project has both `values-cnr` and `values-b+sr+Latn+ME` (or two legacy aliases for the same platform locale), one file is silently overwritten in the map.
- `scanLanguageTargets` and `scanDeletionTargets` never read settings, yet they also need alias-aware resolution.
- `KeyTranslationsDialog.resolveAllVariantsForKey` dedupes by `normalizedLocaleTag` and will drop one of two equivalent folders.
- `SourceChangeMarkerManager.findLocalizedFiles` uses `normalizedLocaleTag` as the locale identity.
- `FilesystemResourceLayoutScanner` consumes the classifier directly.
- `LocalizePipeToolWindowController` and `OnboardingWizard` also read/write settings by raw tag and are not in the implementation map.

Required plan additions:

- Define the new classifier/data-model contract and which call sites resolve project context.
- Explicitly detect duplicate platform-equivalent folders and surface a locale-health/conflict issue; never let `associateBy` silently discard one.
- Ensure unsupported/unmapped legacy folders are retained as raw/unmapped entries with diagnostics, not filtered out because `normalizedLocaleTag == null` (`StringsXmlScanner.kt:46` / `:144`).
- Include all classifier/config consumers in the implementation map, or state how their behavior is preserved.

### B4. Settings, migration, and source-change metadata preservation are underspecified

ÔÇ£Prefer the existing settings key; otherwise canonical keyÔÇØ is ambiguous when more than one alias key exists (`cnr`, `cnr-Latn`, `sr-ME`, or settings under `sr-Latn-ME`). Required behavior:

- Define deterministic resolution when multiple alias keys exist, and a visible conflict instead of silently merging differing `disabled`, `translationLocaleTag`, `instructions`, `provenance`, or `instructionMode` values.
- Prefer **not rewriting settings keys** on folder migration: keep existing keys and resolve aliases through the registry. If keys are rewritten, preserve every field and make the operation explicit and crash-recoverable.
- `applyInitialSettings`, `LocalizePipeSettingsStore.languageSettingsFor`, `computeLanguageSettingsRows`, `buildSaveDataPerRoot`, and `LocalizePipeToolWindowController.writeAllLanguageSettings` all assume exact raw tags. In particular, `writeAllLanguageSettings` drops default entries and deletes the file when none remain; an alias/canonicalization refactor must not drop settings rows during a UI save.
- Source-change metadata (`SourceChangeMetadataStore`) and source markers are keyed by internal `localeTag`. If folder canonicalization changes the internal tag, existing hashes become unreachable and rows can flip to `SOURCE_CHANGED`/`MISSING`. The plan must either preserve the internal key across migration or migrate metadata hashes explicitly.
- `LocalizePipeSettingsStore.SETTINGS_FILE_NAME` remains unchanged; no schema change is needed only if alias resolution is done in code and rewrites are avoided. State that explicitly.
- Folder rename plus settings update is not transactional through VFS. Specify idempotent migration behavior for a crash between rename and settings/metadata update, and conflict behavior when two legacy folders map to one canonical target.

### B5. Existing write paths still bypass canonical resolution or can create duplicate folders

The plan says `ensureLocaleFile` must always resolve the canonical qualifier, but the current implementation returns early when `row.localeFilePath != null` (`TranslationApplier.kt:232-235`). Merely changing the `else` branch does not fix writes from scanned rows pointing at legacy folders.

Required decisions:

- For a row pointing at a legacy folder, either block apply with a visible ÔÇ£migrate firstÔÇØ result or migrate before writing. Do **not** silently create a second canonical folder beside the legacy folder.
- `addLanguage` computes one `folderName` before iterating targets (`TranslationApplier.kt:153-154`), so it cannot honor per-resource-kind policy if targets include both `ANDROID_RES` and `COMPOSE_RESOURCES`. Resolution must be per target kind, and creation must fail before any VFS write when the mapping is unsupported.
- `scanDeletionTargets` and deletion paths also carry `localeQualifierRaw`; define whether deletion targets resolve through the same registry.
- The scanner fallback `localeFile?.qualifierRaw ?: LocaleQualifierUtil.localeTagToQualifier(targetLocale)` (`StringsXmlScanner.kt:61`) must use the typed per-kind resolver and handle `Unsupported`.

### B6. Platform authorities are conflated, and the reverse parser is still JDK-based

The plan currently merges three distinct questions:

1. **AAPT2/resource qualifier syntax** ÔÇö is `values-...` syntactically valid and accepted by the build tool?
2. **Android platform locale matching** ÔÇö does the AOSP/ICU locale table recognize it?
3. **Google Play bundle/listing acceptance** ÔÇö does Play accept the language code in the bundle?

AOSP `locale_config.xml` / ICU 75.1 / CLDR 45, CLDR 49 `likelySubtags`, IANA, and the Play accepted-language list are not interchangeable. The plan's evidence supports that `values-cnr` failed on Play, but it does not yet establish that `values-b+cnr+Latn` itself is rejected by Play rather than merely non-matching. Open decision 4 leaves the actual source for Play acceptance unresolved.

Required plan changes:

- Pin separate source/revision/hash data for each authority actually used, including an explicit Play accepted-language source or a clearly scoped statement of what is being asserted from AOSP alone.
- Represent syntax validity, platform support, and Play acceptance as separate statuses/reasons; ÔÇ£unsupportedÔÇØ must not be a single boolean that could block languages merely absent from one snapshot.
- Reuse/document the existing pinned CLDR 49 file where applicable and state why any other CLDR/ICU version is used.
- Keep the production runtime table packaged with `src` (or an adjacent Kotlin object), with the `eval/` snapshot as validation input and a test that they match; do not make runtime depend on reading `eval/`.
- Ban `Locale.forLanguageTag` not only for generating qualifiers but also for parsing/reversing qualifiers (`LocaleQualifierUtil.qualifierToLocaleTag` currently uses it). Parsing must go through the explicit registry so legacy aliases and case normalization are deterministic.
- Define `LanguageTagResolver` resolution order carefully: platform aliases must be checked before the generic base-language fallback. Otherwise `sr-Latn-ME` and `sr-Cyrl-ME` can fall through to `sr` (or `sr-Latn` / `sr-Cyrl`), while the existing intended `de-AT` ÔåÆ `de` fallback must still pass.

### B7. Canonical vs accepted-alternate mapping and scope of migration are not complete

ÔÇ£Existing valid folders are not renamed gratuitouslyÔÇØ needs an explicit representation, otherwise a canonical-only table will treat every noncanonical-but-valid folder as legacy. The plan currently only enumerates `values-cnr`, `values-b+cnr+Latn`, and `values-b+cnr+Cyrl`.

Define three classes per platform mapping:

1. canonical qualifier generated for new projects,
2. accepted valid alternate qualifiers kept without forced migration,
3. legacy/invalid or platform-mismatching qualifiers that produce a health issue and explicit repair action.

At minimum classify all 271 dataset tags and alias rows. Concrete cases already present in the generator scope include `values-ckb`, `values-ndc-rZW`, `values-sr-rME`, legacy code aliases such as `values-in` / `values-iw` / `values-ji` / `values-mo`, and the `b+cnr+*` folders. For `zh-Hans`/`zh-CN`/`zh-Hant`/`zh-TW`, specify exact mappings rather than ÔÇ£platform canonicalÔÇØ.

Compose behavior remains an open decision and blocks finalizing the per-kind table. Regardless of that outcome, the registry API must be keyed by `ResourceKind`; no kind may silently emit a Play-invalid Android folder, and the implementation map must include the packaging/runtime check for how Compose resources are distributed.

---

## Non-blocking / implementation notes

- `LocaleQualifierUtil` currently returns an empty string for blank input and callers append `removeSuffix("-")`; the new registry should return a typed result and all callers should distinguish ÔÇ£blankÔÇØ, ÔÇ£unsupportedÔÇØ, and ÔÇ£mappedÔÇØ.
- Add tests beyond the examples in the plan:
  - all 271 generated dataset tags still resolve to their exact dataset rows (extend the small `everyDatasetTagResolvesToItself` test);
  - `sr-Latn-ME` and `sr-Cyrl-ME` never resolve to `sr`/`sr-Latn`/`sr-Cyrl`;
  - `sr-ME` mapping from CLDR and its distinct directive remain intact;
  - duplicate folder detection (`values-cnr` + `values-b+sr+Latn+ME`), legacy multi-folder conflict, and settings conflict;
  - migration preserves all `LanguageSettings` fields, `SourceChangeMetadata` behavior, and is idempotent after partial failure;
  - `ensureLocaleFile` legacy-path behavior and `addLanguage` mixed Android/Compose target behavior;
  - `KeyTranslationsDialog` and deletion paths with alias/legacy folders.
- The recommendation copy fix is correctly limited to stale folder guidance; keep it out of unrelated measurement-wording cleanup as the plan says.

---

### Gate conclusion

The plan should not receive implementation authorization until **B1ÔÇôB7** are resolved in the plan text, especially:

1. explicit `sr-ME` and full platform-group/alias contract,
2. scanner/classifier project-scoped resolution and collision handling,
3. settings + source-change-metadata preservation rules,
4. legacy write-path and per-kind behavior,
5. separate pinned authorities for AAPT2 / Android / Play, and
6. the Compose per-resource-kind decision.
