# Platform locale review-fix plan and end-to-end verification

Date: 2026-12-23
Status: **IMPLEMENTED (2026-12-23)** — plan finalized after reviews 1 and 2; implementation report `eval/reports/platform_locale_fix_implementation_2026-12-23.md`; independent final verification review pending
Source review: `eval/reports/platform_locale_impl_kimi_review_2026-12-23.md` (Kimi K3.1 Pro; requested `medium`, observed `high`; verdict **REVISE**, 5 P1 blockers)
Related accepted plan: `eval/plans/2026-12-23-platform-locale-research-and-migration.md`
Current implementation report: `eval/reports/platform_locale_implementation_2026-12-23.md`
Plan reviews: `eval/reports/platform_locale_fix_plan_review_1_2026-12-23.md`
and `eval/reports/platform_locale_fix_plan_review_2_2026-12-23.md`
(review 1 REVISE blockers/notes folded, then review 2 REVISE kind/profile fixture correction and notes folded into this revision)

## Goal

Close the five material gaps found by the Kimi implementation review and add
end-to-end tests proving that:

1. Detection produces the **exact right warning/code/evidence** for each folder and
   assigns it to the correct resource root, kind/profile, folder qualifier, internal
   language identity, and affected UI row — never to a same-named row in another root,
   another kind, or a different language.
2. Explicit migration moves the correct folder, preserves internal keys/settings/
   steering/source hashes, clears the warning after a rescan, and leaves the project in a
   **working state** where scanning/applying translation succeeds for the migrated folder.
3. Multi-root/kind isolation and crash-recovery still hold through the working-state flow.

No production code, registry data, or tests are changed by this plan. Implementation
requires explicit operator authorization after this plan is approved.

## Review blockers to close (all must be fixed)

| ID | P1 blocker | Required invariant |
|---|---|---|
| R1 | Registry accepts IANA-invalid or identity-losing tags (`czr`, variants such as `de-CH-1996`, arbitrary variants) and marks them canonical/release-accepted. | Complete-tag IANA validation, including variants and grandfathered tags. Any unsupported/unrepresentable construct fails closed with no canonical/release-accepted candidate; no variant is silently dropped. |
| R2 | Resolution can substitute a canonical candidate with a different qualifier for the actual folder spelling (`values-en-GB`, unregistered `values-b+en+GB`). | Evidence is keyed and resolved by the exact actual qualifier. A parsed tag's canonical candidate never authorizes a different folder spelling. |
| R3 | Unknown/absent/unsupported profiles fail open to API 21/Compose 1.10 or onboarding defaults. | Missing, ambiguous, unparseable, or out-of-range profile metadata yields `UNKNOWN_PROFILE`. Creation, migration, and release readiness fail closed; existing syntax-valid folders remain readable/translatable with a warning and no destructive change (per accepted plan truth table). |
| R4 | Cross-language bindings (`values-fr → de`) are accepted and can direct writes into the wrong language file; applier does not verify resolved identity against the row. | A binding identity must correspond to the folder candidate/group/canonical mapping (arbitrary tags only through exact derived-qualifier correspondence). Applier refuses any write whose resolved identity differs from the row's preserved identity. |
| R5 | Legacy persistence is fail-open: malformed flat source hashes are silently dropped on rewrite; legacy-root ambiguity checks only hardcoded `res`/`composeResources` siblings. | Strict no-mutation parsing for legacy settings/hash writes; deterministic eligible-sibling-root detection rejects same-kind/custom-named ambiguous legacy files before any write. |

## Global constraints

- Preserve all prior invariants: internal settings keys/steering/overrides/provenance/mode/
  disabled state and source-hash key names are never rewritten; v2 root-scoped schema and
  bindings remain; no automatic migration/rename/merge/delete.
- No product copy mentioning measured/not-measured/unmeasured status. New warnings use
  neutral locale-folder/identity wording.
- Never use JDK/ICU locale derivation as authority; registry/evidence remains pinned under
  `eval/reference/platform_locales/`.
- Do not invent runtime or Google Play evidence. Existing `documentedRule*`, `unverified`,
  and `notApplicable` statuses remain honest; no operator Play probe is added by this plan.
- Frozen paths (`eval/dataset/*`, `eval/steering/*`, `src/generated/*`) remain untouched.
- Visible-console/no-synchronous-long-task rules apply to all Gradle/model/test runs.

---

## Workstream A — Complete IANA identity validation and fail-closed generation (R1)

Files: `eval/scripts/build_platform_locale_registry.js`,
`eval/scripts/check_platform_locale_registry.js`, generated
`src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleGenerated.kt`,
`eval/reference/platform_locales/{registry.json,registry.schema.json,inventory.json,research_report.md}`,
the pinned snapshot `eval/reference/platform_locales/snapshots/language-subtag-registry.txt`
(its SHA-256 must remain unchanged), and
`src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt`.

### A1. Full-tag IANA validation

- Index the pinned `language-subtag-registry.txt` by:
  - exact grandfathered tags (e.g. `de-CH-1996`, `zh-min-nan`),
  - language, extlang, script, region, variant, and redundant/legacy records,
  - deprecated/preferred-value and suppress-script metadata.
- Parse and validate every candidate tag's complete subtag sequence with an internal BCP 47
  parser (not `java.util.Locale`):
  - primary language must be IANA-valid and not `und`;
  - script/region must be IANA-valid for the construct;
  - every variant subtag must be IANA-valid (no free-form 5–8 character acceptance);
  - grandfathered tags resolve through their exact IANA record;
  - extensions/private-use fail closed unless explicitly supported and representable;
  - no duplicate/redundant invalid combinations silently normalizing to a shorter identity.
- Record in every tag/candidate: `iana.valid` for the complete tag (not only the primary
  language), `iana.recordRef` pointing to the exact record (or grandfathered tag record),
  and an explicit `identityDecision`/`unsupportedReason` where not representable.

### A2. No identity-losing canonical folders

- The generator must not create a `CANONICAL`/`ACCEPTED_ALTERNATE` candidate unless the
  full identity can be represented by an exact platform folder qualifier verified against
  the pinned authority/fixture rules.
- Any tag with `iana.valid == false` (e.g. `czr`) is `UNSUPPORTED`/non-creatable and has no
  canonical or release-accepted candidate.
- Variant/grandfathered constructs (`de-CH-1996`, arbitrary variant tags):
  - first check whether the exact identity is representable by a platform qualifier under
    pinned AAPT2/Compose evidence;
  - until/unless representable, classify `UNSUPPORTED` (or explicitly documented
    non-creatable legacy mapping) with a recorded reason and **never** collapse to
    `de-CH`/`values-de-rCH` or another base tag;
  - no acceptedRelease and no silent canonical target.

### A3. Generic classifier parity

- `classifyArbitraryTag` must validate complete tag constructs using generated IANA
  language/script/region/variant tables and grandfathered rules; reject or explicitly mark
  unsupported rather than dropping variants during `deriveCanonicalQualifier`.
- A dynamic arbitrary candidate is canonical only when its derived qualifier encodes the
  complete preserved tag (or an explicit identity-preserving platform mapping) and its
  exact qualifier equals the folder being evaluated. Otherwise return no creatable
  candidate / an explicit unsupported issue.
- Dynamic arbitrary candidates remain runtime/Play unverified where evidence is absent.

### A4. Checker invariants and tests

Add `check_platform_locale_registry.js` invariants:
- no candidate with `policyClass in {CANONICAL, ACCEPTED_ALTERNATE}` may have
  `iana.valid != true`;
- no canonical/accepted candidate may be produced by silently dropping script/region/
  variant subtags (compare complete identity fields);
- every dataset tag has an explicit classification (supported canonical candidate **or**
  explicit unsupported/non-creatable record), not an invented canonical candidate;
- generated Kotlin matches registry; duplicate canonical outputs fail;
- `UNSUPPORTED` construct records must not emit a platform qualifier that collides with
  a supported identity's qualifier and shadows it (e.g. extension tag
  `en-US-u-ca-gregory` currently emits `UNSUPPORTED` with `values-en-rUS`, colliding with
  canonical `en-US`). Checker must reject such collisions; the generator must record the
  unsupported extension construct without a colliding platform qualifier (or mark it as
  identity-only/non-folder), and exact lookup must prioritize the supported candidate.
  Add an explicit regression for `en-US-u-ca-gregory` vs `values-en-rUS`.
- required regressions exist for `czr`, arbitrary valid/invalid variants,
  `en-US-u-ca-gregory` qualifier-shadowing, and `de-CH-1996` (not collapsed to `de-CH`).

Tests:
- Update `everyDatasetTagHasCanonicalCandidateForBothKinds` to assert explicit
  classification rather than requiring canonical for every tag.
- `czr`: `iana.valid=false`; no canonical candidate; add/search/readiness refuse; existing
  unsupported folder is preserved and diagnosed, never rewritten to another tag.
- Arbitrary variant (`aa-XX-...` with invalid/valid variant) and grandfathered
  `de-CH-1996`: complete-tag decisions recorded; no base collapse; no acceptedRelease
  when identity cannot be preserved.
- `en-US-u-ca-gregory`: IANA-valid extension unsupported; it must not shadow or be
  resolved as canonical `values-en-rUS` for `en-US`; add resolver/checker regression.
- Regenerate reference artifacts and Kotlin; `--check` and checker pass.

---

## Workstream B — Exact folder-qualifier evidence and strict legacy syntax (R2)

Files: `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt`,
`src/main/kotlin/de/aarondietz/localizepipe/scan/LocaleQualifierUtil.kt`,
`src/main/kotlin/de/aarondietz/localizepipe/scan/StringsXmlScanner.kt`,
`src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt`,
registry artifacts/tests.

### B1. Exact-qualifier resolution

- `resolveFolder(folderName, ...)` first looks up the exact `(kind, profile, qualifier)`
  candidate. Only candidate records whose `qualifier == folderName` may supply accepted
  syntax/runtime/Play evidence. Exact lookup must prefer canonical/accepted/legacy
  supported candidates over `UNSUPPORTED` construct records: an `UNSUPPORTED` tag that
  generates a colliding qualifier (e.g. `en-US-u-ca-gregory` → `values-en-rUS`) must
  never shadow the supported `en-US` candidate; it is reported only as an unsupported
  tag construct when the tag itself is evaluated.
- If no exact candidate exists, parse/classify the **actual spelling independently**:
  - derive a candidate whose `qualifier` is the actual folder spelling (or reject as
    syntax-invalid/unsupported);
  - never return a registry canonical candidate whose qualifier differs from
    `folderName`;
  - include a blocking/unverified issue (`SYNTAX_INVALID`, `UNKNOWN_TAG`, or
    `PLAY_UNVERIFIED`/`RUNTIME_UNVERIFIED` as appropriate) for unregistered spellings;
  - `ResolvedLocaleFolder.acceptedRelease` must require exact qualifier/candidate identity
    (or an explicit registry accepted alternate at that exact qualifier with evidence).
- Fix legacy syntax parser:
  - reject `values-en-GB` (bare region without `r` or `b+`);
  - accept only documented Android legacy forms (`values-xx`, `values-xx-rRR`) and
    `b+` forms whose complete subtags are valid and representable;
  - reject malformed/unsupported `b+` forms rather than normalizing to a different folder.
- Ensure canonical target is reported only as a recommendation/diagnostic; it never
  substitutes for evidence about the existing spelling.

### B2. Tests

- Exact canonical `values-en-rGB` resolves as accepted; malformed `values-en-GB` reports
  `SYNTAX_INVALID` (not canonical/readiness-accepted) and is refused by the applier for
  new writes (existing malformed files untouched).
- Scope `values-b+en+GB` assertions explicitly by `(kind, profile)`: on **Android** it
  is BCP47-syntax-valid but unregistered relative to canonical `values-en-rGB`; it
  resolves with its own exact Android spelling candidate and unverified statuses and
  must never inherit `values-en-rGB`'s Android canonical acceptance. On **Compose
  (1.10)** registry `values-b+en+GB` is the registered canonical (`VERIFIED_LOADS`,
  `NOT_APPLICABLE`) and resolves as accepted; do not assert it unregistered/unverified
  there. Per the Android truth table, an existing syntax-valid unverified folder remains
  visible/translatable with a warning (readiness and new-folder creation remain
  blocking/refused); applier refusal applies only to syntax-invalid/wrong-spelling
  folders, not all unverified-but-valid dynamic spellings. Add Android regression
  proving existing `values-b+en+GB` can still apply translations while warning and
  cannot be reported as release-accepted/new-creation refused, plus Compose canonical
  accepted regression.
- A known tag resolved from an unregistered alternate spelling never inherits the
  canonical candidate's runtime/Play status.
- Existing accepted alternate with explicit registry evidence at the exact qualifier
  still resolves/operates correctly.
- Test `acceptedRelease` for wrong spelling is false; translation applier refuses
  creation/writes for syntax-invalid spelling and for any candidate-substitution/
  identity mismatch, while preserving existing unverified dynamic folder operability.

---

## Workstream C — Profile resolution fails closed while existing folders stay operable (R3)

Files: `src/main/kotlin/de/aarondietz/localizepipe/model/ProjectLocaleProfiles.kt`,
`ui/toolwindow/LocalizePipeToolWindowController.kt`, `ui/onboarding/OnboardingWizard.kt`,
`ui/dialog/AddLanguageDialog.kt`, `ui/dialog/LanguageSettingsDialog.kt`,
`scan/StringsXmlScanner.kt`, `apply/TranslationApplier.kt`,
`apply/LocaleMigrationEngine.kt`, relevant tests/fixtures.

### C1. Deterministic profile detection; no production defaults

- `resolveAndroid`/`resolveCompose` and `forBasePath` return `null` when:
  - no configured version/baseline metadata is present,
  - metadata is unparseable/ambiguous,
  - version is outside supported profiles (Android `<21` or unknown; Compose not
    `1.9.x`/`1.10.x` as pinned).
- Remove production fallbacks to `ANDROID_API_21`/`COMPOSE_1_10` in profile resolver,
  onboarding (`?: defaultProfile`), dialog `buildSaveDataPerRoot`
  (`LanguageSettingsDialog.kt` fallback at the current `:227`) and classifier default
  parameter (`PlatformLocaleModels.kt` `classifyArbitraryTag` must require an explicit
  profile). Keep documented default usage only for non-resolution catalog/display helpers;
  list them explicitly in the implementation report.
- Improve bounded metadata parsing to cover literal `minSdk` declarations and Compose
  plugin/version catalog indirection (resolve `libs.versions.toml` aliases referenced from
  project/module build files); unresolved/ambiguous catalog values return `null`, never a
  guessed profile.
- Add explicit test seams (`profileProvider`/constructor parameter or pure helper) so UI
  unit tests can supply a frozen profile; production constructors use only the real
  resolver. Do not introduce a user-visible project override/waiver.
- Test fixtures that currently depend on implicit default profiles must declare a
  temporary `build.gradle.kts`/version catalog or inject an explicit test profile.

### C2. Truth-table behavior

- Profile `null`:
  - Add Language/catalog creation refuses with `UNKNOWN_PROFILE`;
  - migration preview/migrate refuses;

  - release readiness reports blocking `UNKNOWN_PROFILE`;
  - existing syntax-valid folder remains visible and translatable with a warning and no
    destructive change (do not block `TranslationApplier.ensureLocaleFile` on unknown
    profile for an existing syntax-valid file; validate syntax/identity conservatively
    without accepting canonical/rewrite targets), no binding creation/renaming.
- Existing folders must still preserve rows/steering/hashes.
- UI/apply state under unresolved profile: existing syntax-valid rows keep Apply/translation
  actions enabled with the `UNKNOWN_PROFILE` warning (no new folder/binding/migration
  actions); when source-change tracking is enabled, applying updates the hash under the
  file's real root/identity scope, not a guessed/default profile. Add a test for this UI
  and hash-update path.
- Known detection limitation to record in the implementation report (consistent with
  fail-closed semantics): bounded Gradle scanning (depth <= 3, no `buildSrc`/`build-logic`)
  can yield `UNKNOWN_PROFILE` on convention-plugin projects; it must never guess a profile.

### C3. Tests

- Pure profile resolver: absent metadata → null; commented/blank/invalid `minSdk` → null;
  minSdk 19 → null; 21/36 supported; Compose 1.9/1.10 supported; 1.8/unknown → null;
  version-catalog alias resolved to 1.9/1.10 or null when unresolved.
- Onboarding with unresolved profile does not create default bindings and shows/blocks
  profile-dependent actions; settings preserve existing rows.
- Add Language, migration, readiness refuse `UNKNOWN_PROFILE`; existing syntax-valid
  folder scans/applies translations with a warning and no folder changes.
- Regression test that no production path calls `defaultProfile()` as a fallback.

---

## Workstream D — Binding identity correspondence and applier row-identity check (R4)

Files: `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt`,
`apply/TranslationApplier.kt`, `ui/dialog/LanguageSettingsDialog.kt`,
binding/migration/applier tests.

### D1. Binding validation

- For a known candidate, validate `binding.localeTag` belongs to the candidate's platform
  group/aliases (or matches the exact arbitrary-tag mapping for that folder qualifier).
  - `values-fr` bound to `de` ⇒ blocking `BINDING_INVALID`/`CONFLICT`; do not resolve a
    translatable row.
  - Known aliases for the same group remain valid (e.g. `cnr`, `cnr-Latn`, `sr-ME` for
    `values-b+sr+Latn+ME`).
  - Arbitrary valid tags remain valid only when the classifier maps that identity to the
    exact folder qualifier; cross-group arbitrary identity is invalid.
- Duplicate/stale binding rules remain: duplicates invalid/conflict; changed qualifier
  stale/unbound until explicit rebind.
- Explicit rebind UI/helper (`explicitRebindFolderBindings`) must also reject cross-group
  identity/qualifier pairs and preserve existing stale/same identity behavior.
- Run a regression pass over existing valid preserved keys/bindings (including `cnr`,
  `cnr-Latn`, `sr-ME`, `he`/`iw`, arbitrary exact mappings) to prove no previously valid
  preserved key becomes `BINDING_INVALID`; keys outside the candidate/group mapping are
  blocking conflicts requiring explicit user rebind (never silently reassigned or
  silently blocking an otherwise operable existing row without a clear repair action).
- Conflict messages identify the exact folder, bound identity, candidate group, and
  suggested explicit rebind/remove action; no silent reassignment.

### D2. Applier identity check

- `ensureLocaleFile` must assert `resolution.resolvedInternalTag` (and binding identity
  where present) matches the row's preserved internal identity (`row.internalLocaleTag`
  / established row identity) before any write; mismatch raises `IDENTITY_MISMATCH` and
  leaves the file untouched.
- Scanner/projector rows must carry the preserved identity consistently so a stale row
  cannot apply to a newly rebound/renamed folder.
- Check both existing-file and new-file branches; errors are collected in `ApplyResult`
  and no hash update occurs on refused rows.

### D3. Tests

- Resolver rejects `values-fr` binding to `de`; accepted group aliases pass; arbitrary
  tag exact mapping passes only with exact qualifier.
- Explicit rebind helper/UI cannot bind `values-fr` to `de`; remove/rebind of stale
  binding still works.
- Applier refuses a stale row whose resolved identity differs from row internal identity;
  row content/hash unchanged; after correct rebind, apply succeeds and updates hash under
  the preserved key.

---

## Workstream E — Strict legacy persistence and complete root ambiguity (R5)

Files: `src/main/kotlin/de/aarondietz/localizepipe/scan/SourceChangeMetadataStore.kt`,
`src/main/kotlin/de/aarondietz/localizepipe/scan/LocalizePipeSettingsStore.kt`,
`apply/SourceChangeMarkerManager.kt`, persistence/scanner tests.

### E1. Strict legacy flat source-hash parsing

- `SourceChangeMetadataStore.parseForRoot` for non-v2 flat files must validate:
  - top-level object; only the exact legacy metadata key `description_of_file` or
    locale tag objects allowed (any `schemaVersion`/`rootScopes`/other field stays on
    the failing v2/hybrid path as `INVALID_STRUCTURE`);
  - every locale key nonblank and every value an object;
  - every key nonblank, every hash a nonblank string (reject blank/array/number/nested
    object/null);
  - malformed content returns typed `Failure(INVALID_STRUCTURE)` (or
    `AMBIGUOUS_LEGACY_SCOPE` first) and never an `Ok` sanitized snapshot.
- All writers (`updateForRoot`, marker populate/remove/update paths) must use strict load
  and abort without mutation on failure. Keep lenient parse only for non-writing display
  helpers, clearly documented, never write-authorizing.
- Add malformed-v1-hash tests for blank/non-string/invalid locale entries asserting file
  bytes unchanged after every writer attempt and scanner emits metadata persistence issue.

### E2. Complete eligible sibling root detection

- Extend the existing `LocalizePipeSettingsStore.hasAmbiguousLegacyScope` in that file
  as the single shared helper replacing the hardcoded implementation; both
  `LocalizePipeSettingsStore` and `SourceChangeMetadataStore` call this one function (no
  new duplicate heuristic).
- Define deterministic eligible sibling resource roots under the settings/legacy parent:
  - the current root, plus direct sibling directories that are known resource roots
    (`res`, `composeResources`) or contain a `values/`/`values-*/strings.xml` marker;
  - exclude unrelated directories such as `java`, `kotlin`, `assets`;
  - if more than one eligible root exists (including same-kind or custom-named roots),
    return `AMBIGUOUS_LEGACY_SCOPE` for legacy flat files without modification;
  - if exactly one (current root), existing single-root atomic upgrade to v2 proceeds.
- Document/test same-kind/custom parent fixtures (`res-a` + `res-b` each containing
  `values/strings.xml`, plus `res` + `composeResources`, and unrelated-sibling negative
  case).

### E3. Tests

- Malformed legacy source-hash file bytes unchanged after update/remove/populate; scanner
  surfaces failure.
- Ambiguous same-parent custom roots reject both settings and metadata legacy flat files
  with `AMBIGUOUS_LEGACY_SCOPE` and no write; unrelated siblings do not falsely trigger
  ambiguity; unambiguous single-root legacy upgrade still works/preserves data.
- Existing v2 sibling scope preservation and fingerprint lock tests remain green.

---

## Workstream F — Correct issue detection and assignment (user-required test focus)

Files: `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt`,
`scan/StringsXmlScanner.kt`, `ui/dialog/LanguageSettingsDialog.kt`,
`ui/swing/LocalizePipeSwingPanel.kt`, UI/scanner tests.

### F1. Explicit issue shape and row assignment

- Normalize `LocaleIssue` so every issue is assigned to exactly one root/scope with a
  **mandatory normalized absolute resource-root path** (`resourceRootPath`, plus
  `rootRelativePath` and `kind` as display metadata), one primary `qualifier` when
  folder-specific, and a known `internalLocaleTag`/`targetInternalTag` only when evidence
  identifies it. `rootRelativePath` is basename-only and is never sufficient for identity
  (e.g. `app/src/main/res` and `feature/src/main/res` both have basename `res`).
- Remove comma-joined folder lists from `qualifier` (which currently breaks
  remove/rebind matching):
  - duplicate folders/targets emit one issue per affected folder with a shared stable
    conflict/group id and related folder list field, or an explicit `relatedQualifiers`
    field while keeping the primary folder unambiguous;
  - each issue's stable ID includes normalized absolute resource root path + kind +
    qualifier + internal identity + code (basename never part of the unique key).
- Extract a shared pure issue-to-row projector (used by `LanguageSettingsDialog` and any
  row warning presenter) matching only same normalized absolute resource-root path +
  kind + row identity/qualifier; no cross-root matching by basename or tag alone.
- Audit every existing consumer that matches issues by `rootRelativePath` and migrate it
  to the mandatory unique root path: `LanguageSettingsDialog` (root resolution, row
  matcher, title/tooltip), `LocalizePipeToolWindowController` (migration state clearing),
  `StringsXmlScanner` sorting/IDs, banners/dialogs, and any other presenter.
- Warnings/banners:
  - show correct root/kind folder old→new target and preserved identity;
  - warning count aggregates deduped root-scoped issues;
  - row detail/selected title shows the exact issue for that row only; migrate button
    enabled only for migratable issue on that row;
  - no measurement-copy wording.
- Ensure explicit rebind/remove actions match only the selected primary folder/identity
  (never comma-split guesses).

### F2. Detection/assignment test matrix

Create `StringsXmlScannerLocaleAssignmentTest` (platform fixture) and extend UI tests:

1. **Single-root legacy:**
   - `res/values-cnr` + base + settings `cnr` steering: readiness issue is
     `LEGACY_NEEDS_MIGRATION` with root `res`, kind `ANDROID_RES`, qualifier `values-cnr`,
     `internalLocaleTag=cnr`, `targetInternalTag=cnr`, canonical
     `values-b+sr+Latn+ME`, correct code/message; no wrong-root/wrong-tag issue.
2. **Two-root/same-tag isolation, explicitly scoped by `(kind, profile)`:**
   - **Android-only same-basename modules:** `app/src/main/res` +
     `feature/src/main/res` (and equivalent same-parent/custom cases), both with legacy
     `values-cnr` under `ANDROID_API_21/36`; both emit `LEGACY_NEEDS_MIGRATION` warnings
     with distinct mandatory absolute root paths/profile tokens, canonical
     `values-b+sr+Latn+ME`, and own settings identity. Assert distinct issue IDs, distinct
     UI assignment/warnings, independent migrate/rebind actions, no dedup collapse
     despite basename `res`; migration preview rooted at selected path must not report
     `SOURCE_MISSING`.
   - **Android + Compose same qualifier is kind/profile-specific:** fixture pair with
     `values-en-rGB` in both Android and Compose 1.10 roots: Android `values-en-rGB` is
     registered `CANONICAL`/`VERIFIED_LOADS`/`DOCUMENTED_RULE_ACCEPTED` (no legacy or
     migration warning), while Compose 1.10 `values-en-rGB` is
     `LEGACY_NEEDS_MIGRATION` → target `values-b+en+GB` (`VERIFIED_LOADS`,
     `NOT_APPLICABLE` accepted). Assert only the Compose root emits the legacy warning
     with kind/profile `COMPOSE_RESOURCES/COMPOSE_1_10` and Compose canonical target;
     the Android row has no migration warning; each row uses its own scope/identity.
   - **Compose 1.10 `values-cnr`:** recorded as `ACCEPTED_ALTERNATE`,
     `VERIFIED_LOADS`, `NOT_APPLICABLE`; it is **not** a legacy warning case. Keep it
     explicitly as the G2.5 accepted-alternate/no-warning/operable case. Compose 1.9
     `values-cnr` is `RUNTIME_UNVERIFIED` (not a working migration target); do not use
     it for a "migration to working state" assertion.
   - UI row selection for Android root A shows only root A's warning and enabled
     migration; root B row shows only its own warning/clean state; banner lists distinct
     root/path/kind labels; no cross-root or cross-kind transfer.
3. **Right row assignment in Language Settings:**
   - same tag in two roots with one legacy and one accepted canonical/bound folder:
     warning badge/detail/migration action appears on legacy row only; applying selection
     doesn't move values across rows; row detail shows exact root/kind/canonical folder.
4. **Malformed/unregistered spelling (kind/profile scoped):**
   - `values-en-GB` => `SYNTAX_INVALID` (both kinds; never canonical);
   - Android `values-b+en+GB` => syntax-valid unverified exact-spelling issue (not
     accepted alternate, not inheriting `values-en-rGB`); existing Android folder stays
     translatable with warning;
   - Compose 1.10 `values-b+en+GB` => registered canonical accepted (distinct expected
     status); Compose 1.9 uses its recorded runtime-unverified truth-table behavior;
   - issues assigned to the exact folder/root/kind/profile, not `values-en-rGB` or the
     other kind.
5. **Binding conflicts:**
   - `values-fr → de` => `BINDING_INVALID` on `values-fr` with binding identity/group
     detail; no translatable row under French/German; `values-de`/other root unaffected.
   - duplicate/late binding issues assign to the exact root/qualifier per folder; explicit
     remove/rebind targets only selected folder.
6. **Orphan/duplicate/conflict:**
   - orphan folder warning attaches correct root/folder even without base `values`;
   - duplicate-target folders each get a visible blocking warning on their associated
     row/folder; no comma-qualifier ambiguity; no cross-root duplicate warning.
7. **Stale binding/external rename:**
   - renamed folder produces `STALE_BINDING`/`UNBOUND_FOLDER` assigned old binding identity
     + current folder; migrate/rebind/remove button availability matches;
     unrelated canonical binding stays valid.
8. **UI rendering/copy:**
   - extend `PanelScenarioGalleryTest` warning scenario to multi-root/detail and assert
     no clipped warning/action text at ≥125%; assert new warning strings avoid
     measured/unmeasured wording.
   - Add constructor-injected confirmation/executor test seams to
     `LanguageSettingsDialog` (production defaults keep existing dialog/controller
     behavior); click tests use those seams to verify exact request fields (absolute
     root, kind, profile, source folder, target folder, preserved internal key), correct
     row/issue assignment, and post-action refresh; button disabled for
     non-migratable/wrong-row issues.

---

## Workstream G — End-to-end migration to working state (user-required test focus)

Add `PlatformLocaleMigrationWorkflowTest : BasePlatformTestCase` (real temp project/VFS,
real scanner, real stores, real `TranslationApplier`, real `LocaleMigrationEngine`) plus
the dialog click seam from F2.

### G1. Fixture helper

- Temporary project with explicit Gradle metadata selecting supported
  `ANDROID_API_21`/`COMPOSE_1_10` (or test-injected profile), base
  `values/strings.xml`, source locale folders, v2 root-scoped settings with non-default
  steering/overrides/provenance/mode/disabled flags, source-hash metadata with
  pre-existing key `cnr` hashes, and bindings where applicable.
- Existing-file hashes/contents are snapshotted for exact preservation assertions.

### G2. Mandatory workflow scenarios

1. **Legacy migration → clean scan → translation applies:**
   - Start with `values-cnr` + base strings + `languages["cnr"]` steering/override/
     provenance/mode + source hash under `"cnr"`.
   - Assert detection/readiness warning is correctly assigned (root/folder/cnr/canonical
     target), and migration preview is valid.
   - Run explicit migration (`LocaleMigrationEngine.migrate` via controller/UI seam).
   - Assert old folder gone, new `values-b+sr+Latn+ME` exists with byte-identical
     contents, journal gone, deterministic binding present, settings key `"cnr"` and all
     steering fields unchanged, source-hash key `"cnr"` unchanged.
   - Re-run `StringsXmlScanner.scan`/`scanLocaleReadiness`: no legacy/unbound/conflict/
     binding warnings for migrated folder; locator resolves preserved identity `cnr` to
     canonical folder; readiness passes (assuming valid profile/evidence); row uses
     canonical file path and identity cnr.
   - Apply a translation via `TranslationApplier.apply` to row from new scan (or create
     proposed translation for an untranslated key): assert `errors` empty, applied count
     incremented, canonical XML updated, source hash updated under preserved key `cnr`,
     status on rescan is `UP_TO_DATE`/expected working state.
   - Dialog/UI state after workflow: no warning/migrate disabled; row exists once for
     canonical folder; save preserves binding/key.
2. **Multi-root migration isolation (kind/profile scoped, including same-basename modules):**
   - Android-only fixture: two custom-named sibling roots and a separate fixture with
     `app/src/main/res` + `feature/src/main/res` (same basename), both legacy
     `values-cnr` under supported Android profile with distinct settings/steering/hashes.
     Warning assignment targets each absolute root independently (distinct issue IDs
     even with same basename); migrate root A only; root A clean/working/translation
     applies, root B still legacy warning/old folder/settings/hash untouched; migrate
     root B afterward; both clean with independent scope bindings/translations.
   - Android+Compose kind/profile fixture: Android `values-en-rGB` is canonical/clean
     (accepted, no warning) while Compose 1.10 `values-en-rGB` is legacy/migratable to
     `values-b+en+GB`; assert Compose warning is assigned to the Compose root/kind only,
     migrate Compose explicitly to working state while Android remains clean and
     unaffected, with independent scopes/bindings/rows.
   - Compose 1.10 `values-cnr` accepted-alternate fixture: `values-cnr` is
     `ACCEPTED_ALTERNATE`/`VERIFIED_LOADS`/`NOT_APPLICABLE` (no warning throughout,
     operable); it is kept separate from legacy/migration assertions and remains clean
     while Android root migrates.
   - Compose 1.9 `values-cnr`/`values-b+en+GB` runtime-unverified fixtures: assert
     warning/blocked readiness/refused new target, not a working migration target; can
     still read existing syntax-valid rows with warning per truth table, but do not use
     them in "clean migration to working state" assertions.
3. **Conflict → explicit repair → working migration:**
   - Set a cross-group binding or stale/source binding conflict on the legacy folder.
   - Assert migration blocked with typed conflict and issue assigned to correct row;
     explicit remove/rebind action (helper/UI seam) resolves/fixes it only for selected
     identity/folder; migrate then succeeds and post-migration translation works.
4. **Crash recovery → working state:**
   - Fault-inject at least one post-journal or rename step; assert blocked/diagnostic
     journal retained; recover forward; assert warning clears, identity/settings/hash
     preserved, canonical resolution works, and translation applies; journal removed.
   - Reuse engine recovery coverage but assert end-to-end scanner/applier after recovery.
5. **Accepted alternate / no over-warning:**
   - Compose 1.10 `values-cnr` (and any other pinned accepted alternate) at exact
     qualifier with valid evidence remains operable, is not warned as needing migration,
     canonical target remains clearly shown as informational, and applier works.
6. **Unknown profile existing-folder operability:**
   - Existing syntax-valid canonical folder with missing Gradle profile: readiness emits
     `UNKNOWN_PROFILE`; Add Language/migration blocked; existing row remains readable,
     Apply action enabled, and translation applies without folder/binding mutation;
     source-hash update (when tracking enabled) uses the file's real root/identity; then
     supply supported Gradle profile and migration/readiness works if legacy.
7. **Duplicate/conflict and stale-row workflows:**
   - Duplicate-folder conflict fixture: detection assigns blocking issues per folder;
     explicit resolution (rebind/remove + migrate if needed) reaches clean scan and
     successful apply; no silent merge/delete.
   - Scan a row before an external/binding change (stale row identity), attempt apply →
     refused `IDENTITY_MISMATCH` with file/hash unchanged; perform explicit rebind →
     re-scan produces working row → apply succeeds and rescan is stable.

### G3. Assertions for "working state"

- No blocking locale issue for migrated folder; no stale/duplicate binding; journal
  absent; settings/source-hash keys and steering unchanged; canonical folder resolves to
  preserved internal identity.
- Scanner produces rows with correct canonical path/identity and no error status.
- Applying translation succeeds and writes only canonical folder, updates only the
  correct root-scoped source-hash entry, and remains stable across an immediate rescan.
- UI selection/dialog/banner shows warning cleared and preserves settings on save.

---

## Implementation order

1. **A** — registry/full-tag IANA + fail-closed generator/classifier + artifact
   regeneration; establish exact expected classification for `czr`, variants,
   `de-CH-1996`, dataset tags.
2. **B** — exact-qualifier resolver/parser and wrong-spelling rejection.
3. **C** — fail-closed profile resolver, consumer behavior, and test profile seams.
4. **D** — binding cross-group validation and applier row identity check.
5. **E** — strict legacy settings/hash parsers and shared eligible-sibling ambiguity.
6. **F** — issue shape/projector/UI assignment fixes and detection/assignment tests.
7. **G** — end-to-end migration/working-state tests and any small workflow seams they
   require.
8. Regenerate artifacts/Kotlin, run full visible verification, write implementation
   report; no unrelated measurement-copy cleanup.

## Verification gate

- Visible Gradle full suite via `eval/scripts/run_gradle_visible.bat`
  (`--console=plain`), background watcher, 0 failures/errors; parse XML totals.
- `node eval/scripts/build_platform_locale_registry.js --check` exit 0; regenerate only
  after approval and verify no unintended diffs.
- `node eval/scripts/check_platform_locale_registry.js` passes with new R1/R2 invariants.
- New tests in F/G pass, including 125% UI render check (if UI warning labels change).
- `git diff --name-only -- eval/dataset eval/steering src/generated` remains empty.
- Confirm no remaining production default-profile fallback in resolution/creation/
  migration/apply paths (catalog/display-only defaults are explicitly listed), and no
  comma-joined issue qualifier. `LanguageSettingsDialog.buildSaveDataPerRoot` and
  `classifyArbitraryTag` defaults must be removed/required explicitly.
- Grep verification: no UI/presenter/scanner issue matcher or dedupe key relies on
  `rootRelativePath` alone; all matching/ID construction uses the mandatory normalized
  absolute resource-root path plus kind/qualifier/identity. Record the grep command and
  result in the implementation report.
- Report exact test count, registry counts, review status, and any remaining external
  Play/runtime evidence caveats; workspace commit only if explicitly requested.

## Pause/approval point

⏸️ **Stop before any code edit.** Operator approval is required for this fix plan and
its test scope. After approval, implement Workstreams A–G, then run the verification gate
and an independent review before shipping.
