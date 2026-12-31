# Platform locale review-fix implementation report

Date: 2026-12-23
Plan: `eval/plans/2026-12-23-platform-locale-review-fixes-and-end-to-end-tests.md`
Source review: `eval/reports/platform_locale_impl_kimi_review_2026-12-23.md` (R1–R5)
Branch: `feature/language-steering-append-overwrite` (workspace remains uncommitted)

## Verdict

Implemented Workstreams A–G of the approved review-fix plan, closing the five material
gaps R1–R5 at their root causes and adding detection, assignment, dialog-click, scanner,
and migration-to-working-state end-to-end tests. Full visible suite passes.

## Plan review history folded into this implementation

- Plan review 1 (`eval/reports/platform_locale_fix_plan_review_1_2026-12-23.md`): REVISE
  — fixed basename-only root identity collision and applier refusal truth table.
- Plan review 2 (`eval/reports/platform_locale_fix_plan_review_2_2026-12-23.md`): REVISE
  — fixed kind/profile fixture truth tables (Compose 1.10 `values-cnr` accepted
  alternate; Compose 1.9 runtime-unverified not a working target; Android vs Compose
  `values-en-rGB`), exact spelling/complete IANA identity checks, unsupported qualifier
  non-collision, shared ambiguity helper, and mixed-kind fixtures.

## Workstreams implemented

### A — Registry validation and fail-closed tag classification (R1/R2)

- `eval/scripts/build_platform_locale_registry.js`: full IANA complete-tag validation
  (`parseIana` extended for extlangs, lowercase script/variants, deprecated mappings;
  new `validateFullTag` returns validity, platform representability, reason, exact
  subtags, and exact record); registry records exact-record references and
  `platformRepresentable`; synthetic `unsupported:<normalized>` qualifiers prevent
  unsupported constructs from colliding with supported `values-*` identities.
- `eval/scripts/check_platform_locale_registry.js`: canonical/accepted rows require
  complete valid IANA identities without dropped variants/extensions/extlangs/script/
  region; unsupported qualifiers cannot collide; explicit regressions for `czr`,
  `de-CH-1996`, and `en-US-u-ca-gregory`.
- Regenerated artifacts/Kotlin: `298 tags, 1142 groups, 1312 candidates`, including
  `validVariantCodes`; check OK (`271 dataset tags reconciled`).

### B — Exact-spelling folder resolution, issue scoping, identity and applier checks (R2/R4)

- `model/PlatformLocaleModels.kt`: `LocaleIssue` carries mandatory normalized absolute
  `resourceRootPath` (+ computed `rootRelativePath`), `profileId`, `kind`, exact
  `qualifier`, identity fields, `canonicalQualifier`, `evidenceRefs`,
  `targetInternalTag` and per-folder `relatedQualifiers`; `LocaleIssueProjector`
  provides normalized path/profile token and deterministic issue IDs + row matching.
- `resolveFolder(folderName, kind, profileId, resourceRootPath, settings)` rewritten:
  exact `(kind, profile, qualifier)` evidence only; no canonical-candidate substitution
  for different spellings; strict folder syntax; unknown profile resolves existing
  syntax-valid folders read-only with blocking `UNKNOWN_PROFILE`; cross-group bindings
  rejected; duplicate/stale/cross-binding per-folder conflicts emitted; exact lookup
  prefers supported over unsupported candidates; dynamic `candidateForFolderQualifier`;
  `classifyArbitraryTag` requires explicit profile and rejects invalid variants/
  extensions/extlangs/`und`/`x-`.
- `apply/TranslationApplier.kt`: `ensureLocaleFile` verifies strict settings, profile,
  resolved/binding identity equals row identity (`IDENTITY_MISMATCH`), blocks on
  syntax/conflict/unknown binding blockers, refuses unsupported new targets/rewrites,
  and checks duplicate canonical target folders before creation.
- `scan/StringsXmlScanner.kt`: absolute root/profile issue attribution; conflict
  detection over all resolved files with per-folder distinct IDs and
  `relatedQualifiers`; duplicate-folder and duplicate-target issues both reported;
  blocking issues excluded from operable rows; orphan/stale/settings issues scoped.

### C — Deterministic fail-closed profile resolution (R3)

- `model/ProjectLocaleProfiles.kt` rewritten fail-closed: `forProject(project, kind,
  explicitProfileId?)`, `forBasePath` requires an existing directory with nonblank
  Gradle metadata; bounded scan depth ≤3, ≤80 files, skipping `buildSrc`/`build-logic`/
  build dirs; Android requires a single distinct `minSdk` (21..35 → profile
  `ANDROID_API_21`; 36 → `ANDROID_API_36`; otherwise null); Compose resolves direct
  plugin declarations, `[versions]` catalog aliases, and `[plugins]` `version.ref`
  aliases to a single distinct `1.9`/`1.10`; ambiguous/unparseable/out-of-range → null.
- Removed default profile fallbacks from onboarding, dialogs' save data, classifier
  default parameter; explicit `profileProvider` seams for dialogs/UI tests.
- Remaining documented non-resolution default-profile usages (catalog/display only):
  - `scan/LocaleQualifierUtil.kt:localeTagToQualifier` compatibility display/path helper
    (canonical/arbitrary lookup under `ANDROID_DEFAULT_PROFILE`; new folder creation
    uses profile-scoped candidates);
  - `ui/dialog/LanguageSettingsDialog.kt` override catalog/build and search display
    helpers (`buildOverrideLocaleOptions` / `filterList` under `ANDROID_DEFAULT_PROFILE`);
  - constant definitions in `PlatformLocaleModels.kt` and the explicit `minSdk` range
    mapping in `ProjectLocaleProfiles.kt` (explicit profile selection, not a fallback).

### D — Legacy persistence strictness and ambiguity detection (R5)

- `scan/SourceChangeMetadataStore.kt`: strict legacy flat-language parser
  (`parseFlatLanguagesStrict`) rejects malformed structures/blank keys/blank locale
  tags with `Failure(INVALID_STRUCTURE)` and no mutation; v2 parser also rejects blank
  tags.
- `scan/LocalizePipeSettingsStore.kt`: shared `hasAmbiguousLegacyScope` considers the
  current root plus eligible sibling roots named `res`/`composeResources` or containing
  locale markers (`values/strings.xml` or `values-*/strings.xml`); unrelated sibling
  folders are excluded; settings and source-metadata stores use this helper.

### E/F — Migration workflow, UI assignment, rendering and tests (R2–R5)

- `apply/LocaleMigrationEngine.kt`, `SourceChangeMarkerManager.kt`,
  `ui/toolwindow/LocalizePipeToolWindowController.kt`,
  `ui/dialog/KeyTranslationsDialog.kt`: absolute-root/profile-scoped diagnostics and
  migration issue clearing by root/kind/profile/qualifier.
- `ui/dialog/LanguageSettingsDialog.kt`: row/issue assignment uses
  `LocaleIssueProjector.matchesRow` and absolute root/kind/qualifier; tooltip includes
  root/kind/profile/folder; explicit migrate confirmation/executor seams; explicit
  rebind validates candidate membership/identity and exact tag correspondence; save data
  built per root without default-profile fallback; action listeners installed once.
- `ui/dialog/AddLanguageDialog.kt`: fail-closed profile seam/provider; creation refuses
  `UNKNOWN_PROFILE`.
- `ui/swing/LocalizePipeSwingPanel.kt`: issue banner dedups by distinct issue ID and
  lists absolute roots/kind/profile.
- `ui/onboarding/OnboardingWizard.kt`: preserves existing bindings when profile unknown;
  no default profile creation.
- Tests updated/added: `PlatformLocaleRegistryTest`,
  `RootScopedPersistenceTest`, `TranslationApplierLocaleBindingTest`,
  `PlatformLocaleDialogsTest`, `PerRootLanguageSettingsTest`,
  `LanguageSettingsDialogUiTest`, `PanelScenarioGalleryTest`, new
  `scan/StringsXmlScannerLocaleAssignmentTest`, new
  `apply/PlatformLocaleMigrationWorkflowTest`, new fixture helper
  `testing/LocalVfsPlatformTestCase`.
- Workflow test scope (~10 scenarios): legacy `values-cnr` → clean scan → preserved
  settings/hash → apply; same-basename multi-root isolation; Android vs Compose
  kind/profile isolation; Compose 1.10 accepted alternates; Compose 1.9
  runtime-unverified warning not a working target; conflict → explicit remove →
  migrate → apply; crash recovery; unknown profile existing folder operation + hash
  update after metadata repair; Android unverified dynamic folder operation/new-write
  refusal; malformed/unregistered folder refusal; duplicate/stale-row refusal then
  explicit rebind repair.
- Test fixture nuance (test-only): workflow tests reconcile VFS through normal
  file-level VFS create/delete/content updates rather than directory refresh sessions,
  because this IDE test sandbox's bundled Vue language-service initializer throws on
  directory refresh/delete events. Production code is unaffected; migrations/applier
  still operate on real temp files and real VFS/index-backed scans.

## Independent final review round and blocker fixes

After the first implementation report and full-suite pass, an independent read-only Kimi
K3.1 Pro final review (`eval/reports/platform_locale_fix_final_review_kimi_2026-12-23.md`)
returned **REVISE** with four P1 blockers. All four were verified and fixed:

1. **Dynamic Compose candidates were release-certified without Compose runtime evidence.**
   `classifyArbitraryTag` and `deriveFolderCandidateExact` now mark dynamic Compose
   candidates `RUNTIME_UNVERIFIED` on both `COMPOSE_1_9` and `COMPOSE_1_10` (registered
   Compose exact candidates keep their pinned evidence); `acceptedRelease`, Add Language
   refusal, and readiness all reject them. Added tests for both Compose profiles.
2. **Malformed empty subtags were normalized into valid tags/folders.** `normalizeTag`
   now rejects leading/trailing/consecutive separators; `parseFolderQualifierInternal`
   rejects blank `b+`/legacy segments instead of filtering them. Added classifier,
   resolver, readiness, and applier regressions for `values-b+en++US`, `values-en--US`,
   and related forms.
3. **Blocking duplicate-folder conflicts still emitted writable rows.** `StringsXmlScanner.scan`
   now computes duplicate identity and duplicate canonical-target conflict folders and
   excludes all conflicted folders from operable rows/detected locales, emitting
   per-folder conflict issues. `TranslationApplier.ensureLocaleFile` now revalidates
   sibling folders for identity/target conflicts (and new-folder sibling identity), so a
   stale pre-duplicate row is refused with `CONFLICT` and zero file/hash mutation. Added
   pre-repair scanner/applier regression with byte and hash assertions.
4. **Strict settings parsing silently dropped malformed fields/invalid modes.** Writer
   parsing (`parseDocumentStrict` → strict languages/bindings parsers) now validates
   every present field type, rejects null/blank/unknown fields, rejects invalid
   `instructionMode`, and rejects provenance/mode without instructions as
   `INVALID_STRUCTURE`; lenient display parsing (`parse`) remains forward-compatible and
   non-writing. Added legacy and v2 byte-identical no-mutation writer tests covering all
   malformed field forms.

A second final review was requested with DeepSeek v4.1 flash high (after the operator
instructed that Kimi no longer be used for reviews; the in-progress second Kimi run was
stopped and its partial artifacts removed). It returned **REVISE** with two P1 blockers
(`eval/reports/platform_locale_fix_final_review_flash_2_2026-12-23.md`), both fixed:

5. **Compose profile detection misread `kotlin.plugin.compose`/dependency catalog lines.**
   `ProjectLocaleProfiles.resolveCompose` direct patterns now require the exact
   `org.jetbrains.compose` plugin coordinate boundary or `compose[-_]?multiplatform`,
   excluding `org.jetbrains.kotlin.plugin.compose`, `org.jetbrains.compose:...` module
   coordinates, and generic `compose-ui` catalog entries; catalog `[plugins]` matching
   also requires the exact plugin id. Added regressions for Kotlin Compose plugin 2.0.x
   + Compose Multiplatform 1.9/1.10, catalog + direct plugin combinations, and
   dependency-catalog negative cases.
6. **Wrong-typed strict settings/metadata fields could throw or be dropped.** Safe
   `JsonPrimitive`/`JsonArray`/`JsonObject` validation now rejects object/array/null/
   string `schemaVersion`, wrong-typed `kind`/`rootRelativePath`/
   `description_of_file`, non-array/object/null `folderBindings`, unknown fields,
   wrong-typed `languages`/`localeHashes`/hash values, and malformed scope objects as
   typed `INVALID_STRUCTURE` in both settings and source-hash strict parsers (display
   parse remains lenient). Added legacy/v2 settings and metadata byte-identical
   no-mutation regressions plus scanner persistence-issue regression asserting no
   exception escapes.

Non-blocking review notes were also addressed: approved legacy migration mappings no
longer emit a spurious `SYNTAX_INVALID` blocker in addition to
`LEGACY_NEEDS_MIGRATION` (existing legacy folders remain operable as migration
sources), and `addRefusal` reports `UNKNOWN_PROFILE` before `UNKNOWN_TAG` when the
profile is unknown. The third final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_3_2026-12-23.md`) returned
**REVISE** with two P1 row-projection defects, both fixed:

7. **Preserved platform-group alias keys did not attach issues to their UI rows.**
   Candidate issues now carry the resolved preserved identity (`addCandidateIssues`
   takes `preservedIdentity`, and post-resolution conflict issues preserve the resolved
   identity); `LocaleIssueProjector.matchesRow` additionally accepts platform-group alias
   equivalence within the same root/kind guard, while `LanguageSettingsDialog` prefers
   exact-identity issues on ties. Added scanner identity/projector regressions for
   `values-cnr` with `cnr-Latn`/`sr-ME`, `values-b+cnr+Latn` with `cnr-Latn`, and
   `values-he` with `iw`; dialog Migrate-enabled regressions for all four; and a
   migration-to-working-state workflow test preserving alias key `cnr-Latn` through
   settings/binding/hash/scan/apply.
8. **Duplicate-target `CONFLICT` issues were unattachable to rows.** Scanner
   `scan` and `scanLocaleReadiness` duplicate-target issues now carry per-folder
   effective resolved/binding identity (`internalLocaleTag`/`targetInternalTag`),
   platform tag, and canonical target; added scanner projector regressions for two
   folders sharing a canonical target with distinct preserved identities (`cnr` and
   `cnr-Latn`) and a dialog regression asserting the duplicate-target `CONFLICT` is the
   selected row issue with root/kind/profile/qualifier detail and Migrate disabled.

The fourth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_4_2026-12-23.md`) returned
**REVISE** with one remaining P1 cross-group row-projection defect, fixed:

9. **Cross-group `BINDING_INVALID` still projected onto the foreign language row.
   `BINDING_INVALID` now sets `internalLocaleTag`/`targetInternalTag` to the folder's
   own identity (`fr` for `values-fr`, never foreign `de`) while preserving the
   mis-bound identity in the message; `LocaleIssueProjector.matchesRow` now validates
   that a folder-specific issue identity belongs to the qualifier's platform-group
   aliases (owner scope) in addition to the existing absolute-root/kind guard, so a
   `values-fr` issue cannot match row `de`. Added scanner/projector regressions and a
   dialog regression asserting row `de` shows no `BINDING_INVALID` warning with
   Rebind/Remove disabled, row `fr` shows the issue with repairs enabled, and explicit
   removal from row `fr` preserves the valid `values-de -> de` binding.

The fifth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_5_2026-12-23.md`) returned
**REVISE** with three P1 gaps, all fixed:

10. **Folder syntax parser normalized malformed `b+`/legacy spellings.** Raw `b+`
    subtags are validated before normalization (each part must be one raw subtag;
    embedded `-`/`_` rejected); lowercase legacy `r` regions are rejected and no longer
    normalized (`normalizeTag` only maps uppercase `rRR`); malformed `b+`/separator
    forms emit blocking `SYNTAX_INVALID` instead of collapsing to valid identities.
    Added resolver/readiness/applier regressions for `values-b+en-rUS`,
    `values-b+zh-Hant`, `values-b+en_US`, `values-en-rgb` with byte/hash-unchanged and
    syntax-invalid assertions.
11. **Profile resolution guessed from unparseable metadata.** `resolveAndroid` now
    requires complete literal numeric `minSdk` tokens (rejecting `21.5`, `21foo`,
    `21-22`, `30 + 10`); direct Compose declarations capture the full version token and
    go through anchored `parseMajorMinor` (rejecting prerelease/suffixed tokens).
    Added malformed-metadata regressions.
12. **New-file applier wrote files before binding checks and ignored divergent
    `row.internalLocaleTag`.** Both branches now validate `row.localeTag` equals the
    preserved `internalLocaleTag` before any work; the null-file branch preflights
    conflicting language rows, qualifier bindings, identity bindings and sibling
    duplicates before creating VFS files, verifies the deterministic binding inside the
    same settings transaction, rolls back newly created files/folders on any failure,
    preserves existing language settings instead of overwriting them, and only creates
    files once safe. Added regressions for conflicting qualifier/identity bindings with
    null `localeFilePath` (no folder/files created, settings/hashes unchanged) and
    divergent `localeTag`/`internalLocaleTag` in both new-file and existing-file
    branches (bytes/hash unchanged).

The sixth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_6_2026-12-23.md`) returned
**REVISE** with two P1 blockers, both fixed:

13. **Compose profile resolution still guessed from unrelated catalog entries.**
    `ProjectLocaleProfiles.resolveCompose` now resolves catalog versions only from:
    direct `org.jetbrains.compose` declarations (numeric literals or explicit
    `libs.versions.<alias>` refs) and `[plugins]` `org.jetbrains.compose` entries whose
    alias is referenced by a build script (including hyphen/dot-normalized dotted
    accessors); arbitrary `libs.versions.*` references and unattached `[versions]`
    names no longer contribute. Added regressions for unrelated `ktor`/`coroutines`
    refs, unattached `composeMultiplatform` versions, genuine catalog alias + unrelated
    refs, dotted accessors, and conflicting catalog+direct versions.
14. **`scan()` and `scanLocaleReadiness()` emitted different IDs for duplicate-folder and
    orphan issues.** Both producers now share the same duplicate-folder suffix/identity
    and effective-resolution identity helper for orphan IDs; added merge regression
    (`scan().localeIssues + scanLocaleReadiness()` distinct by ID) proving one issue per
    conflicted folder (2 not 4) and one orphan warning (1 not 2), including duplicate
    target dedup.

Non-blocking review notes were also addressed: migration preview sibling conflict
detection now uses `resolveFolder` plus sibling identity/target alias checks (catching
dynamic/malformed siblings); `TranslationApplier.addLanguage` now passes the absolute
resource root to `resolveFolder`.

The seventh final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_7_2026-12-23.md`) returned
**REVISE** with one P1 blocker, fixed:

15. **Compose literal plugin declarations with idiomatic trailing/function forms yielded
    `UNKNOWN_PROFILE`.** `ProjectLocaleProfiles.resolveCompose` now accepts `version(...)`
    and `.version(...)` separators as well as `version`/`version =`, and validates the
    version token tail for standard end-of-expression/delimiter contexts plus Gradle
    `apply false` / `apply(false)` (and true variants), while still rejecting anchored
    malformed tokens (`1.10.0-beta`, `1.10 + suffix`). Added regressions for all five
    reviewer fixtures (`version "1.10.0"`, trailing `apply false`, trailing `apply(false)`,
    `.version("1.10.0")`, `version("1.10.0")`, 1.9 variant) and malformed rejections.

The eighth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_8_2026-12-23.md`) returned
**REVISE** with two P1 blockers, both fixed:

16. **Android arbitrary-tag `values-b+lang+region` alternates became unrepairable with a
    settings row.** For candidates without a generated platform group,
    `bindingMatchesFolderIdentity` now validates against the exact resolved folder
    candidate's identity (`candidateForFolderQualifier` / `deriveFolderCandidateExact`)
    instead of re-deriving Android canonical `values-<lang>-r<REGION>`. Arbitrary
    `values-b+aa+ET` now resolves with setting row + manual binding, explicit rebind
    accepts `aa-ET -> values-b+aa+ET`, cross-identity mappings stay refused, and
    scan/apply/rescan work.
17. **Unknown-profile resolution discarded bindings.** The unknown-profile branch now
    matches exact-qualifier bindings (duplicate bindings are blocking `CONFLICT`),
    surfaces the unique binding in `ResolvedLocaleFolder`, requires binding platform tag
    agreement with parsed folder tag and identity compatibility with its platform group
    aliases, prefers the compatible binding's `localeTag` as preserved identity, and
    emits blocking `BINDING_INVALID` on cross-identity/platform mismatch. The applier's
    unknown-profile branch refuses `BINDING_INVALID`/`CONFLICT` resolutions and binding
    platform/identity mismatches before writing. Regressions verify binding-only identity
    preserves the `cnr` hash key (not parsed `sr-Latn-ME`), cross-identity/stale-row
    refusal leaves file+hash untouched, and duplicate-binding conflicts fail closed.

The ninth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_9_2026-12-23.md`) returned
**REVISE** with two P1 blockers, both fixed:

18. **Unknown-profile deprecated literal folder bindings were falsely `BINDING_INVALID`.**
    Added registry-aware unknown-profile platform identity resolution
    (`unknownProfileFolderPlatformIdentities` / `unknownProfileBindingPlatformMatches`)
    that compares binding `platformTag` against the folder platform group's
    `platformTag` / canonical candidate `bcp47Tag` across same-kind profiles plus the
    literal parsed tag (so product bindings `he`/`id`/`yi` for `values-iw`/`values-in`/
    `values-ji` and `sr-Latn-ME` for `values-b+cnr+Latn` resolve). Both the resolver and
    applier parity check use it; identity compatibility also resolves groups by parsed
    alias. Regressions cover unknown-profile product `ensureCanonicalBindings` bindings
    for `values-iw`/`values-in`/`values-ji` (preserved hash keys `he`/`id`/`yi`, no
    literal keys) and cross-platform binding `fr` refusal without mutation.
19. **Unknown-profile resolution invented the parsed tag identity for zero/multiple
    matching settings rows.** The unknown-profile branch no longer falls back to
    `normalizeTag(parsedTag)` for platform-group folders: multiple matching rows emit
    blocking `UNBOUND_FOLDER` and `resolvedInternalTag = null`; zero matching rows and
    no binding also emit blocking `UNBOUND_FOLDER` / null. A single matching row
    establishes its preserved identity; arbitrary tags with no platform group use one
    matching row or the parsed tag as sole identity (multiple matching arbitrary rows
    block). The applier's unknown-profile blocking set now includes `UNBOUND_FOLDER`.
    Regression covers unknown-profile single-row establishment, two-alias-row ambiguity
    (blocking issue, no row, stale-row apply refused, file/hash unchanged) and zero-row
    direct resolution.

Recorded grep verification for plan G (no UI/presenter/scanner issue matcher or dedupe
key relies on `rootRelativePath` alone):
`grep -rnE "(issue\.rootRelativePath[[:space:]]*==|\.rootRelativePath[[:space:]]*==|rootRelativePath[[:space:]]+in[[:space:]]+setOf|matching.*rootRelativePath|dedupe.*rootRelativePath)" src/main/kotlin`
-> no matches (exit 1); remaining `rootRelativePath` uses in `src/main/kotlin` are
display metadata, persistence scope keys (which also include kind and are relative-only
by design), or RootScopeSettings construction fields, never issue identity/matching.

The tenth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_10_2026-12-23.md`) returned
**REVISE** with three P1 blockers, all fixed:

20. **Profile resolution guessed from version-catalog text.** `ProjectLocaleProfiles`
    now collects Gradle scripts and `gradle/libs.versions.toml` separately
    (`GradleTextSources`): `resolveAndroid` and direct `resolveCompose` declaration
    patterns run only on script text; catalog versions/plugins resolve only through
    explicit build-script references (`libs.versions`, `libs.plugins`, exact
    `org.jetbrains.compose` direct declarations); unreferenced/conflicting catalog
    entries fail closed. `resolveAndroid` also ignores matches inside string/triple-quoted
    literals. Regressions cover unreferenced catalog `minSdk`/Compose plugin entries,
    string-literal `minSdk`, referenced catalog resolution, and duplicate conflicting
    catalog aliases.
21. **Malformed/unsupported folders still exposed identity and poisoned valid siblings.**
    For `UNSUPPORTED`/syntax-invalid non-approved-legacy candidates, `resolveFolder`
    now skips binding/stale logic and returns `resolvedInternalTag = null`; malformed
    `SYNTAX_INVALID` carries no migration target (`migratable = false`), the blocking
    `LEGACY_NEEDS_MIGRATION` UNSUPPORTED issue is dropped, and scanner duplicate
    aggregation, sibling conflict checks, new-file duplicate preflight and
    `existingLocaleTags` exclude malformed/unsupported folders. Regressions cover
    malformed `values-en-GB` next to valid `values-en-rGB` and next to valid
    `values-b+en+GB` (one blocking `SYNTAX_INVALID`, no `CONFLICT`, non-migratable,
    Migrate disabled via UI test, valid folder translates/applies, malformed bytes
    untouched), new-file creation of legitimate canonical folder alongside malformed
    sibling, and scanner language targets excluding malformed identities.
22. **Unknown-profile applier skipped sibling duplicate/conflict checks.**
    `findSiblingLocaleConflict` accepts nullable profile and is invoked in the
    unknown-profile branch before any write; malformed/unsupported siblings are skipped.
    Regression covers unknown profile with `values-en-rGB` + `values-b+en+GB` both
    resolving `en-GB`: duplicate conflicts surface, stale row apply refuses with
    `CONFLICT`, file/sibling bytes and hash unchanged.

The eleventh final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_11_2026-12-23.md`) returned
**REVISE** with four P1 blockers, all fixed:

23. **Malformed `values-en-GB` issue projected onto the valid `en-GB` row.**
    `LocaleIssueProjector.matchesRow` now refuses to project malformed/unsupported
    issues (`SYNTAX_INVALID`/`UNKNOWN_TAG`, candidate policy `UNSUPPORTED` or invalid
    syntax non-legacy) onto any language row, so a valid sibling row never shows or
    migrates from the malformed folder's issue. Real-scanner dialog regression
    (`testMalformedSyntaxIssueDoesNotProjectOntoValidSiblingDialogRow`) asserts the
    valid `en-GB` row exists, Migrate stays disabled, and no `SYNTAX_INVALID` detail
    label is selected.
24. **Compose `values-cnr` blocked under unknown profile.** Added kind-aware
    `qualifierValidForKind(folderName, kind)` (supported-profile exact candidate with
    `syntaxValid`) and used it in unknown-profile syntax validation. Compose
    `values-cnr` now resolves through single-row/binding paths with `UNKNOWN_PROFILE`
    warning and no canonical/release status; Android `values-cnr` stays invalid.
    Regression covers single settings row (`cnr-Latn`) and binding-only (`cnr-Latn`
    platform tag → preserved `cnr`) scanner/apply/hash flows.
25. **Existing-file apply accepted `localeFilePath` outside `resourceRootPath`.**
    `TranslationApplier.ensureLocaleFile` now validates normalized
    path containment, direct locale-folder child layout, `strings.xml` filename,
    row qualifier agreement, and classifier kind/root agreement when applicable,
    refusing cross-root/kind mismatches with `IDENTITY_MISMATCH` before any write.
    Regression covers rootA row pointing at rootB `values-de/strings.xml`, asserting
    both files and both roots' hashes remain unchanged.
26. **Marker populate and deletion targets guessed identities from `parsedBcp47Tag`.**
    Added shared `PlatformLocaleRegistry.establishedInternalIdentity(resolution)`
    (malformed/unsupported and blocking/unestablished folders return null), used by
    scanner duplicate/effective identity, `scanDeletionTargets`, and
    `SourceChangeMarkerManager.buildPopulatePlan`. Regressions cover marker populate
    and deletion targets excluding malformed `values-en-GB`, unsupported
    `values-de-rCH-1996`, and unknown-profile zero-row unbound folders while valid
    canonical markers/deletion targets remain.

The twelfth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_12_2026-12-23.md`) returned
**REVISE** with two P1 blockers, both fixed:

27. **`KeyTranslationsDialog` bypassed the established-identity gate.** Variant
    discovery now resolves all sibling folders first, excludes duplicate-conflict
    folders via the shared duplicate helper, and uses
    `PlatformLocaleRegistry.establishedInternalIdentity(resolution)` (now strict about
    identity-blocking issues including `STALE_BINDING`/`CONFLICT`). Added real-scanner
    dialog regression with valid `values-de`, malformed `values-en-GB`, unsupported
    `values-de-rCH-1996`, unknown-profile unbound `values-b+sr+Latn+ME`, and duplicate
    fixture case, asserting only established valid variants appear/navigate.
28. **`establishedInternalIdentity` returned resolved identity before checking blocking
    conflicts.** The strict gate now checks blocking identity issue codes
    (`UNBOUND_FOLDER`, `CONFLICT`, `BINDING_INVALID`, `SYNTAX_INVALID`, `UNKNOWN_TAG`,
    `STALE_BINDING`) before returning `resolvedInternalTag`. Duplicate reporting uses a
    separate `duplicateReportingIdentity` / `duplicateConflictFolderNames` helper so
    scanner duplicate aggregation still sees conflicted folders; marker populate and
    deletion targets gate on both established identity and duplicate-conflict folder
    sets. Added duplicate fixture regression (`values-cnr` + `values-b+sr+Latn+ME`
    binding `cnr`) asserting no marker hashes or deletion targets until explicit
    removal of the conflicting folder, then both resume.

The thirteenth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_13_2026-12-23.md`) returned
**REVISE** with two P1 blockers, both fixed:

29. **`TranslationApplier.addLanguage` preflight treated malformed siblings as owning a
    canonical target.** The duplicate scan now skips malformed/unsupported sibling
    resolutions (`UNSUPPORTED`, or `!syntaxValid && !approvedLegacyMapping`) before
    canonical/duplicate/conflict checks. Regression
    `testAddLanguageIgnoresMalformedSiblingAndLeavesBytesUntouched` proves Add Language
    `en-GB` creates `values-en-rGB`, leaves malformed `values-en-GB` bytes untouched, and
    rescans with only the malformed folder's `SYNTAX_INVALID`.
30. **`LocaleMigrationEngine.preview` reported `TARGET_CONFLICT` from a malformed
    sibling.** Preview now skips malformed/unsupported sibling resolutions before
    building sibling identities/target matching. Regression
    `testComposeMigrationIgnoresMalformedSiblingAndKeepsBytesUntouched` (Compose 1.10)
    proves preview is `Valid`, migration completes, malformed bytes remain unchanged, and
    post-migration apply works.

The fourteenth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_14_2026-12-23.md`) returned
**REVISE** with one P1 blocker, fixed:

31. **Raw `rXX` subtags inside `b+` spellings normalized into valid identities.**
    `parseFolderQualifierInternal` now validates raw `b+` subtags positionally before
    normalization: language `[a-z]{2,3}`, optional script `[A-Za-z]{4}`, optional region
    `[A-Za-z]{2}|[0-9]{3}`. `normalizeTag` no longer applies the legacy `rRR` collapse
    generally (legacy dash form is handled explicitly in
    `parseFolderQualifierInternal`), so `en-rUS` bindings also fail closed. Added
    registry regressions for `values-b+en+rUS`, `values-b+de+rCH`,
    `values-b+en+Latn+rUS` across Android/Compose plus negative binding checks, and a
    workflow regression proving malformed bytes/hashes stay untouched while scanner
    rows, rebind, migration preview, apply, and Add Language creation all reject/ignore
    the malformed folders.

The fifteenth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_2026-12-23_flash_15` i.e.
`eval/reports/platform_locale_fix_final_review_flash_15_2026-12-23.md`) returned
**REVISE** with one P1 regression, fixed:

32. **Onboarding `writeTargets` silently retained explicitly unticked saved targets.**
    Restored explicit-selection retention in `OnboardingWizard.LanguagesPage.writeTargets`
    (`merged.keys.retainAll { tag in session.targets || instructions != null || disabled }`)
    before adding targets, preserving steering/disabled rows and existing bindings, and
    leaving the unknown-profile no-binding branch unchanged. Also removed the unneeded
    `VirtualFileManager.syncRefresh()` from the pooled-thread settings write (it violated
    platform write-intent rules; settings are read directly from disk). Added resumed-project
    regressions: unticking saved `fr` removes the row while preserving steering/disabled
    rows and a `values-de` binding, and under an unresolved profile removes the row without
    creating bindings.

The sixteenth final review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_16_2026-12-23.md`) returned
**REVISE** with one P1 blocker, fixed:

33. **Uppercase legacy language folder spellings were case-folded into valid identities.**
    `parseFolderQualifierInternal` non-`b+` branch now requires the raw language subtag to
    match `^[a-z]{2,3}$` before validation, never folding `values-EN`/`values-En` to
    `en`. `unresolvedIssue` classifies uppercase-language malformed spellings as
    blocking `SYNTAX_INVALID`. Added registry regressions for `values-EN`, `values-EN-rGB`,
    `values-En-rUS` across Android/Compose plus cross-kind workflow regressions proving no
    rows, blocking `SYNTAX_INVALID`, applier refusal with bytes/hashes unchanged, and
    migration preview blocked for both Android and Compose.

The seventeenth independent final verification review (v4.1 flash high,
`eval/reports/platform_locale_fix_final_review_flash_17_2026-12-23.md`) returned
**SOUND WITH MINOR NOTES** with no P0/P1 blockers. Verified items: R1/R2 registry and
exact-spelling evidence, R3 fail-closed profile resolution, R4 binding/identity and
applier, R5 strict persistence and ambiguity, issue assignment/UI/workflows, test-only
VFS fixture workaround, and fix 33 regressions. Non-blocking notes recorded for follow-up:
`build_platform_locale_registry.js --check` writes the aapt2 tool manifest before the
check early return (read-only check can rewrite snapshot if aapt2 path/hash changes); a
few malformed spellings (`values-B+en+US`, `values-EN_rGB`) classify as blocking
`UNKNOWN_TAG` rather than `SYNTAX_INVALID`; uppercase-legacy applier/readiness coverage
could be mirrored symmetrically for Compose `values-En-rUS`.

## Verification

- Visible Gradle full suite (`locale_fix_full21`, log copied to
  `eval/reports/platform_locale_fix_tests_2026-12-23.log`):
  **538 tests, 6 skipped, 0 failures, 0 errors**, 72 XML suites, `BUILD SUCCESSFUL`;
  latest test timestamp `2026-12-24T00:35:45.919Z`.
- `node eval/scripts/check_platform_locale_registry.js`:
  `platform locale registry check OK: 298 tags, 1142 groups, 1312 candidates, 271 dataset tags reconciled`.
- `node eval/scripts/build_platform_locale_registry.js --check`: passed.
- `git diff --name-only -- eval/dataset eval/steering src/generated`: empty.
- Targeted workflow/scanner/dialog UI test run (`locale_fix_targeted12`): all passed
  before the full suite.
- No production `defaultProfile()` fallback remains in resolution paths; remaining
  default-profile constants are the documented catalog/display helpers and explicit
  `minSdk` threshold mapping listed above.

## Explicit limitations / excluded evidence

- No new Google Play upload probe, Android emulator, Compose runtime, or AAPT2 fixture
  execution was performed in this fix pass; existing research evidence limitations
  remain as recorded in `eval/reports/platform_locale_implementation_2026-12-23.md`
  (Play/runtime statuses pinned rule-based or UNVERIFIED; AAPT2 compile-only evidence).
- Bounded Gradle profile scanning (depth ≤3, no `buildSrc`/`build-logic`) can yield
  `UNKNOWN_PROFILE` on convention-plugin projects; it never guesses a profile.
- Dialog profile reads remain on the UI thread as previously noted; non-blocking.
- Workspace remains uncommitted; no commit/push performed.
- First independent final implementation review (Kimi) returned REVISE (four P1
  blockers above, all fixed and re-verified). Second independent final review (v4.1
  flash high) returned REVISE (two P1 blockers above, both fixed and re-verified); third
  independent final review (v4.1 flash high) returned REVISE (two P1 row-projection
  blockers above, both fixed and re-verified); fourth independent final review (v4.1
  flash high) returned REVISE (one P1 cross-group BINDING_INVALID row-projection blocker,
  fixed and re-verified); fifth independent final review (v4.1 flash high) returned
  REVISE (three P1s: malformed b+/legacy folder normalization, profile parsing guesses,
  new-file binding/identity preflight; fixed and re-verified); sixth independent final
  review (v4.1 flash high) returned REVISE (two P1s: Compose profile catalog resolution
  guessing; scanner duplicate/orphan issue ID mismatch; fixed and re-verified); seventh
  independent final review (v4.1 flash high) returned REVISE (Compose literal declaration
  forms with trailing `apply`/function syntax; fixed and re-verified); eighth independent
  final review (v4.1 flash high) returned REVISE (arbitrary Android b+ alternate
  rebind/binding validation; unknown-profile binding identity lost/ignored; fixed and
  re-verified); ninth independent final review (v4.1 flash high) returned REVISE
  (deprecated literal folder bindings falsely invalid under unknown profile; invented
  parsed identity for zero/multiple settings rows; fixed and re-verified); tenth
  independent final review (v4.1 flash high) returned REVISE (catalog text leaked into
  profile resolution/string literals; malformed folders exposed identity/conflicts and
  poisoned valid siblings; unknown-profile applier skipped sibling conflict preflight;
  fixed and re-verified); eleventh independent final review (v4.1 flash high) returned
  REVISE (malformed issue projected onto valid row; Compose values-cnr blocked under
  unknown profile; existing-file apply accepted outside-root localeFilePath; marker
  populate/deletion guessed identity from parsedBcp47Tag; fixed and re-verified);
  twelfth independent final review (v4.1 flash high) returned REVISE
  (KeyTranslationsDialog bypassed established identity; strict identity gate ordered
  after resolved identity and missed duplicate-conflict folders in marker/delete;
  fixed and re-verified); thirteenth final review (malformed sibling poisoned Add
  Language preflight and migration preview; fixed and re-verified); fourteenth final
  review (raw rXX subtags inside b+ normalized into valid identities; fixed and
  re-verified); fifteenth final review (onboarding silently ignored explicit language
  de-selection; fixed and re-verified); sixteenth final review (uppercase legacy
  language spellings case-folded into valid identities; fixed and re-verified);
  seventeenth final review returned **SOUND WITH MINOR NOTES** (no P0/P1 blockers).
