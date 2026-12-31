# Platform locale research, evidence, and folder migration plan

Date: 2026-12-23
Branch: `feature/language-steering-append-overwrite`
Status: **IMPLEMENTED (authorized 2026-12-23); reviews: implementation review 1b REVISE blockers fixed; reviews 2 and 3 SOUND WITH MINOR NOTES; see `eval/reports/platform_locale_implementation_2026-12-23.md`**

Prior context:

- Superseded draft: `eval/plans/2026-12-23-platform-locale-identifiers-and-android-qualifiers.md`
- Earlier reviews: `eval/reports/platform_locale_plan_review_{1,2}_2026-12-23.md`,
  `eval/reports/platform_locale_plan_v2_review_{1,2,3}_2026-12-23.md`
- Reviews of the first version of this plan:
  `eval/reports/platform_locale_research_migration_review_{1,2}_2026-12-23.md`
  (both returned revise-before-implementation; their blockers are folded in below)
- First Kimi soundness review:
  `eval/reports/platform_locale_research_migration_kimi_soundness_review_2026-12-23.md`
  (observed model `kimi-k3.1-pro`; Pi exposed/clamped effort to `high`; verdict
  revise-before-freezing/implementation; its blockers were folded into this revision)
- Targeted second Kimi soundness pass:
  `eval/reports/platform_locale_research_migration_kimi_soundness_review_2_2026-12-23.md`
  (observed model `kimi-k3.1-pro`; observed effort `high`; verdict **SOUND WITH MINOR
  NOTES**; the two minor notes are folded in below)

## Implementation record (2026-12-23)

The operator accepted this plan and authorized implementation. Delivered research/evidence
artifacts under `eval/reference/platform_locales/`, registry/checker/AAPT2 scripts under
`eval/scripts/`, runtime registry/resolver/profile classes, root-scoped schema-v2 settings and
hash persistence, journaled explicit migration/recovery, per-root UI/warnings/dialogs, and
tests. Final visible test run: **470 tests, 6 skipped, 0 failures/errors**; registry checker and
generator `--check` pass. Implementation reviews 2 and 3 returned SOUND WITH MINOR NOTES after
review 1b blockers were fixed. Full report, review links, evidence limitations, and remaining
operator-run Play/runtime evidence caveats: `eval/reports/platform_locale_implementation_2026-12-23.md`.

This plan covers two things only:

1. **Researching and evidencing the correct platform locale for every language entry**
   (all 271 dataset tags, all current UI/model catalog tags, and a deterministic policy
   for arbitrary valid BCP 47 tags that can exist in a project).
2. **Warning heavily and strongly recommending migration to correct folder names**
   without changing existing internal settings/steering identity.

No production source, dataset, generated routing Kotlin, or evaluation data is changed by
this plan. Implementation requires explicit operator authorization after this plan passes
review and the research deliverables are approved.

## 0. Fixed decisions and scope

- Google Play rejected an Android bundle containing `res/values-cnr`. This is one symptom
  of a general identifier-generation problem; all languages are in scope.
- **Operator-approved mapping for the reported group:** `cnr` / `cnr-Latn` → Android tag
  `sr-Latn-ME` → folder `values-b+sr+Latn+ME`; `cnr-Cyrl` → `sr-Cyrl-ME` →
  `values-b+sr+Cyrl+ME`. Research still tests this mapping in AAPT2/runtime/Play probes;
  because it is an explicit product mapping, a different Play-accepted spelling does not
  silently replace it without operator approval.
- Internal row/settings keys (`cnr`, `cnr-Latn`, `sr-ME`, etc.) are distinct identities and
  must never be silently renamed, merged, or dropped. Steering, overrides, custom
  instructions, provenance, mode, disabled state, and source-change metadata must survive.
- Migration is never automatic. The product warns prominently, explains the specific
  problem and exact recommended path, and offers an explicit per-root migration action.
- Accepted valid alternate folder spellings (for example `values-zh-rCN` and
  `values-b+zh+Hans` where both satisfy the pinned rules) are not errors merely because a
  canonical preference exists.
- Per-`(root, kind, internal locale key)` rows/detail are the selected UI model. Current
  project-wide merge/write-back behavior must be replaced, not preserved.
- Play acceptance uses **pinned evidence + gate**: committed per-candidate evidence, a
  project locale-readiness gate, and no unverified tag reported as verified. No per-project
  silent waiver: acceptance changes only through the reviewed registry/evidence update
  workflow.
- All durable reference/evidence lives outside frozen `eval/dataset/*`, proposed at
  `eval/reference/platform_locales/`.
- Parked evaluation-copy cleanup ("not measured/unmeasured/without a measurement") is out
  of scope; new locale/migration UI copy must not introduce those phrases.

---

# Part 1 — Research, evidence, and complete all-entry classification

## 1.1 Objective and deliverables

Produce a reproducible, reviewed classification for every in-scope tag **and** a deterministic
classifier for arbitrary user/project tags, before freezing any runtime table.

Deliverables under `eval/reference/platform_locales/` and `eval/reports/`:

1. `authorities.json` + pinned source snapshots/manifests (URL, revision/version,
   retrieval date, SHA-256) for IANA, AOSP/AAPT2/docs, Android Lint/legacy mapping source,
   CLDR analysis input, Compose Multiplatform source/docs, and tool versions.
2. `inventory.json` — complete scripted inventory and per-source reconciliation (§1.3).
3. `registry.json` conforming to `registry.schema.json` (§1.4), with per-tag identity and
   per-`(qualifier, kind, API/Compose version)` candidate records.
4. `play_evidence.json` + append-only human-readable ledger — exact probe bundle hashes,
   language metadata, operator-observed Play responses, dates, versions.
5. `research_report.md` — counts, derivation rules, all exceptions/conflicts, fixture
   commands/results, incident diagnosis, and `unverified` blockers.
6. Static checker specification/script (`eval/scripts/check_platform_locale_registry.js`
   when authorized) and parity contract for generated runtime tables.
7. A frozen inventory of tool requirements; missing tools/downloads/permissions are
   recorded as explicit research blockers, not bypassed.

## 1.2 Authorities — what each one may decide

| Authority | May decide | Must not be used for |
|---|---|---|
| Pinned IANA Language Subtag Registry | Subtag validity, `Type`, `Scope`, `Macrolanguage`, `Suppress-Script`, deprecation, `Preferred-Value`, aliases, grandfathered/private-use evidence | Android folder syntax, runtime matching, Play acceptance |
| AOSP/AAPT2 + official Android qualifier rules | Legal folder syntax, `b+` requirements, parsing, API/minSdk constraints, compiled language metadata | Google Play server acceptance |
| Android framework/legacy `Locale` behavior + pinned Lint `LocaleFolderDetector` | Legacy folder/runtime mappings and matching behavior | General BCP 47 validity or Play server acceptance |
| CLDR likely-subtags | Consistency/analysis of likely script/region | Automatic script/region rewriting or platform/Play proof |
| Compose Multiplatform docs/source + pinned version range | `composeResources` qualifier syntax/matching and version limits | Android resource rules or Play acceptance |
| Google Play observed bundle upload / published docs | `playStatus` evidence for Android AAB language codes | Syntax, runtime, or IANA validity |

Corrections that must remain explicit in the report:

- AOSP `locale_config.xml` is a **device UI locale list**, not an app-resource qualifier
  allowlist. Absence from it is not proof of invalidity or unsupported app resources.
- Google Play's 86 store-listing localization languages are **store metadata**, not the
  AAB resource-qualifier allowlist.
- AOSP `locale_config` snapshot ICU/CLDR version and the repo's CLDR 49 snapshot are
  separate inputs; record both and never mix them.
- `cnr` is valid IANA (added 2018-01-23), so the Play incident cannot be explained by
  saying `cnr` is unregistered. Investigate the compiled AAB/resource metadata and exact
  Play error.
- Compose Multiplatform BCP 47 script/multi-segment support is version-dependent (upstream
  support was added in 2026; older versions rejected it). Pin each supported Compose
  version/source and test fixtures; do not assume Android behavior.
- Never derive folder names from `java.util.Locale.getLanguage()`/`toLanguageTag()` or
  JDK/ICU runtime data. JDK may be inventoried only as evidence of current legacy UI
  suggestion lists.

## 1.3 R1 — Complete scripted inventory

Unlike the first draft, the inventory includes **every source that can contribute a tag**;
no hand-counted rows.

`inventory.json` records generator script/version, source hashes, and exact sets/diffs for:

1. **Dataset rows:** all 271 `languages` entries in `routing_dataset.v3.json`; verify counts
   and record `aliasOf` exactly. Dataset aliases are `in`, `iw`, `ji`; `mo` is a distinct
   row (not an alias).
2. **JDK/UI suggestions:** exact `Locale.getISOLanguages()` set on the pinned JDK 21
   runtime, plus `common` list and any suggestion source in `AddLanguageDialog`.
3. **Model/mapper sources:** `TranslateGemmaLanguageMapper.supportedExactTags`,
   `byExactTag` keys, and its base-fallback acceptance rules.
4. **Recommendations/overrides:** all recommendation row tags and every
   `recommendedOverrideTag` value; free-text override accepted by Language Settings.
5. **Existing project/folder forms:** reverse-detected tags from current
   `LocaleQualifierUtil.qualifierToLocaleTag` (including `sr-Latn-ME`, `zh-Hans`,
   `zh-Hant-TW`, `sr-Cyrl`, `sr-Latn`, `sr-RS`, etc.), and representative ordinary project
   locales not in the dataset (`en-GB`, `de-AT`, `fr-BE`, `es-MX`, `pt-AO`, `zh-HK`,
   `zh-SG`, `fil`, `ro`, `bih`, etc.).
6. **Alias/legacy tables:** `LanguageTagResolver.LEGACY_TAGS`, `QUALIFIER_ALIASES` (including
   `sr-me → cnr-latn`), base-fallback behavior, and all distinct resolver API results.
7. **Arbitrary-tag policy inputs:** representative valid tags (2/3-letter languages,
   scripts, regions, three-digit regions, grandfathered tags), deprecated/alias tags
   (`jw → jv`, `iw → he`, `in → id`, `ji → yi`, `mo → ro`, `bh → bih`, `sh`, `cnr` vs `sh`),
   and malformed/private-use/extension tags.

Publish set differences (dataset-only, UI-only, existing-project-only, aliases/legacy) and
reconcile all counts in `research_report.md`.

The report must distinguish these identity operations and give expected outputs for every
example in the inventory (`iw`, `in`, `ji`, `sr-ME`, `cnr`, `cnr-Latn`, `zh`, `zh-Hans`,
`zh-Hant`, `zh-CN`, `zh-TW`, `he`, `id`, `yi`, `sr-Latn-ME`):

- **raw dataset-row lookup** (exact tag, including alias rows);
- **display/catalog identity** (grouping/labels while preserving the row key);
- **platform/folder identity** (registry + root binding resolution);
- **effective translation/override identity**.

No API may silently inherit base-language fallback when a platform alias/group exists
(e.g. `sr-Latn-ME` currently falls back toward `sr` in `LanguageTagResolver.resolveKey`
and must not do so in platform resolution).

## 1.4 R2 — Registry schema and classification rules

Freeze `registry.schema.json` before research output is accepted. Statuses are **per
candidate**, not per tag, because `he`/`iw`, `zh-CN`/`zh-Hans`, and legacy vs canonical
forms have different outcomes.

Top-level `registry.json`:

- `schemaVersion`, `datasetVersion`, `authorities` references, `toolBaseline`,
  `profiles[]` (declared Android API and Compose version profiles), `platformGroups[]`,
  `tags[]`.

**Profiles and kind-aware groups.** Identity and selection are keyed by
`(kind, profile)` because Compose and Android can differ, and Compose behavior is
version-dependent.

- A profile is `{id, kind, ...}`: Android profiles name the tested API baseline(s) (e.g.
  minimum supported and current); Compose profiles name exact supported Compose
  Multiplatform versions. Freeze the profile list before research output is accepted.
- `platformGroups[]` entries: `id`, `kind`, `profile`, `canonicalPlatformTag`,
  `defaultInternalTag` (for fresh rows of this kind/profile), `canonicalCandidateId`,
  `candidateIds[]`, `internalAliases[]`, and display/search aliases. A group is never
  shared blindly across Android and Compose; `cnr-Latn → sr-Latn-ME` on Android does not
  define the Compose group/default.
- `tags[]`: `internalTag`, `datasetAliasOf` (nullable), `displayName`,
  `translationIdentities` (distinct row/override meanings), and separate IANA evidence
  fields: `iana.valid`, `iana.deprecated`, `iana.preferredValue`, `iana.aliasOf`,
  `iana.scope`, `iana.macrolanguage`, `iana.suppressScript`, `iana.recordRef` (do not
  overload one status enum for overlapping valid/deprecated/alias concepts).
- `candidates[]` on each tag: one record per exact `(qualifier, kind, profile)`, never an
  array of profiles sharing one status:
  - `id`, `qualifier` (full folder name, e.g. `values-b+sr+Latn+ME`), `kind`, `profile`,
    `bcp47Tag`;
  - `syntaxValid` boolean;
  - `runtimeStatus` enum: `verifiedLoads`, `verifiedDoesNotLoad`, `runtimeUnverified`,
    `notApplicable`;
  - `policyClass` enum: `canonical`, `acceptedAlternate`, `legacyNeedsMigration`,
    `unsupported` (project-level conflicts are computed separately);
  - `playStatus` enum: `observedAccepted`, `observedRejected`, `documentedRuleAccepted`,
    `documentedRuleRejected`, `unverified`, `notApplicable`;
  - `evidenceRefs[]`, `reason`/derivation rule id.

**Profile resolution (required input to resolver, Add Language, migration, readiness):**

- Android profile is determined from the project's configured minimum Android API
  baseline / pinned product-supported profile; Compose profile from the detected/project
  Compose Multiplatform version.
- If the project profile cannot be determined or is outside tested profiles, fail closed
  for new folder creation, migration, and readiness (`UNKNOWN_PROFILE`); existing
  syntax-valid folders remain readable/translatable with a warning and no destructive
  change. Do not guess the latest profile.
- Play status applies to Android AAB/Play targets. For `COMPOSE_RESOURCES`,
  `playStatus=notApplicable` is allowed only when research documents that the Compose
  target does not ship through Google Play or does not contribute the qualifier to AAB
  language metadata; if a Compose Android release does contribute to AAB metadata, record
  and require Play evidence. Never infer Play applicability; freeze it per kind/profile
  in the schema/report.

Selection/precedence rules recorded in schema/report:

- Each `(kind, profile, platformGroup)` has exactly one canonical candidate (or explicit
  unsupported); accepted alternates are allowed but never duplicate canonical outputs.
- `observedAccepted` means present in a clean operator Play probe bundle for that exact
  qualifier; `documentedRuleAccepted` means a pinned documented rule covering the exact
  class/qualifier with cited evidence. `documentedRuleRejected` requires a pinned rule
  showing rejection. No `accepted` catch-all.
- `legacyNeedsMigration` is assigned only from evidence (syntax-invalid, verified runtime
  mismatch, or rejected Play status).
- `playStatus=unverified` is a temporary research state; every occurrence must have a
  reason and the gate policy in §2.7. After research/probes, it should be empty for
  bounded catalog tags unless an explicit blocker is recorded.

Derivation rules to research and encode:

1. Parse IANA fields fully: `Type`, `Subtag`, `Scope`, `Macrolanguage`, `Suppress-Script`,
   `Deprecated`, `Preferred-Value`, `Comments`, grandfathered/private-use records. Record
   how each relevant field influences classification; never rely on CLDR to invent IANA
   evidence.
2. Validate folder syntax (`AAPT2` for Android; pinned Compose parser/rules for Compose).
   Legacy `values-xx`/`values-xx-rRR` only for verified two-letter language + two-letter
   region cases where runtime mapping is verified. Use `values-b+...` for scripts,
   three-letter languages, three-digit regions, or ambiguity.
3. For arbitrary valid tags, define a deterministic classifier:
   - BCP 47 syntax and IANA subtag validation (including variants/extensions/grandfathered
     rules; decide and record unsupported constructs such as private-use/extensions if
     they cannot be represented as folder qualifiers);
   - explicit legacy mapping table (research all, not only he/iw, id/in, yi/ji);
   - qualifier derivation and local syntax/runtime verification;
   - unknown-but-valid tag without approved Play evidence: derive candidate qualifier,
     syntax/runtime from the general rule, `playStatus=unverified`, no silent Play claim.
4. Never auto-add a script from CLDR. For ambiguous tags (`sr-ME`, `sr`, `sr-Cyrl/rs`,
   `zh`, `zh-Hans/Hant`, `no/nb/nn`, `tl/fil`, `mo/ro`, `sd`/`sd-Arab`, `bm`/`bm-Latn`,
   `ku`/`ku-Latn`, `tk`/`tk-Latn`, `uz`/`uz-Latn`, etc.), research dataset content/steering
   and platform evidence; record canonical/accepted/overlap status or an explicit operator
   resolution item. Do not hardcode `values-sr-rME` invariant before that research.
5. Record explicit outcomes for `cnr`/`cnr-Latn`/`cnr-Cyrl`/`sr-ME`, `ckb`, `ndc-ZW`,
   `he/iw`, `id/in`, `yi/ji`, `bh/bih`, `mo/ro`, `tl/fil`, `no/nb/nn`, `jw/jv`, `sh`,
   `zh/zh-CN/zh-TW/zh-Hant`, plus all 69 script-bearing and 12 region-only tags.
6. Freeze exact enum/schema validation and `selected candidate` resolution per kind/profile.

## 1.5 R3 — Local tooling and runtime fixtures

1. Maintain `tools.json` with exact paths/versions/SHA-256 of JDK, Android SDK/AGP/AAPT2,
   bundletool, emulator images, Compose fixture toolchain. If a required tool is missing,
   record a blocker and request operator permission rather than downloading silently.
2. For every inventory/candidate tag, generate minimal string fixtures in scratch/build
   tooling and compile with pinned AAPT2; inspect compiled resource table/language metadata.
   Capture commands, tool versions, input/output hashes. A local syntax-invalid form (e.g.
   bare three-letter `values-cnr`/`values-ckb` or invalid region syntax) is recorded as
   `syntaxValid=false` and is **not** uploaded as if Play could accept it.
3. Run pinned Android API baseline (minimum supported API + current API; operator to approve
   exact baselines) emulator/runtime tests for legacy vs `b+` qualifiers, script/region
   matching, and legacy-code behavior. Record negative results (`verifiedDoesNotLoad`).
4. Run Compose Multiplatform fixtures for each supported Compose version in the approved
   range (including BCP47 script/region qualifiers, legacy forms, and multiple-script
   fallback ambiguity). Pin the version range/source and record any version where a
   qualifier is rejected or runtime-ambiguous.
5. Scan every candidate/qualifier invariant from a derived rule, not hardcoded examples:
   no invalid legacy syntax, no duplicate canonical outputs, no unsupported characters or
   `Locale` underscore spellings, no ambiguous script where evidence requires one.

## 1.6 R4 — Incident diagnosis and Play evidence probes

1. **Incident first:** obtain the original rejected AAB (or its compiled resource/language
   metadata), exact Play error text, package/version code/upload date, and Play Console
   access. Inspect what language code the bundle carried for `values-cnr` versus
   `values-b+sr+Latn+ME`. Record if artifacts/access are unavailable as a blocker.
2. Build local probe fixtures with resource shrinking/minification disabled so candidate
   folders are retained and referenced. Include known-good controls and the value classes
   to test. Record a `probe_manifest.json` mapping each tag/qualifier to fixture entries
   and AAB SHA-256. Forms that fail AAPT2 locally are excluded from upload probes and
   recorded from local syntax evidence.
3. Operator uploads probe AABs to a draft/internal test app or runs the upload validation
   path. Parse the exact reported unrecognized language codes, map them to manifest
   entries, record the response/date/app/package/version/bundle hash in
   `play_evidence.json` and the ledger. Retry/remove/replace only the rejected entries
   (with controls retained) until a clean accepted fixture is observed. Define the
   membership ledger rules so no tag is credited from a bundle in which it was not present.
4. Run one catalog probe (or a small documented set if Play/AAB limits require) containing
   all Android canonical candidates; record every accepted/rejected tag with evidence.
   `observedAccepted` requires the exact candidate qualifier to be present in a clean
   accepted probe. `documentedRuleAccepted` requires an explicit pinned rule with citation
   and must state class coverage; do not infer Play acceptance from AOSP/IANA alone.
5. Probe legacy/rejected forms only if they compile locally; record Play rejection evidence
   for migration warning text where available. If Play validation cannot be exercised,
   mark affected entries `unverified` with exact blocker and apply §2.7 gate; do not claim
   AOSP/IANA validity as Play proof.

## 1.7 R5 — Research exit gate

Research output is accepted only when:

- `inventory.json` reconciles every source set and includes all test/UI/model/folder tags;
- `registry.json` validates against the schema with complete candidate records, enums,
  evidence refs, canonical/accepted selections, and explicit outcomes for all named
  ambiguous/deprecated/macrolanguage tags;
- generic classifier tests cover arbitrary valid/invalid/edge tags and define a concrete
  fail-closed result for unknown-but-valid tags;
- local AAPT2/emulator/Compose fixture evidence and Play evidence ledger are complete, or
  every remaining gap is an explicit `unverified`/blocked entry with a gate reason;
- static checker would fail on missing/extra/duplicate rows, invalid enums, bad evidence
  refs, duplicate canonical outputs, inconsistent alternates, or disallowed policy states;
- independent review and operator approval accept the table, evidence, and policy.

Only after this gate may runtime/registry/migration implementation be implemented.

---

# Part 2 — Warning and strongly recommended folder migration

## 2.1 Core identity and persistence contract

Folders are the platform interface; internal settings keys are project identity.

- Folder migration never rewrites internal settings keys. It changes the folder path and
  adds/updates a root-scoped binding. Steering, overrides, instructions, provenance, mode,
  disabled state, and source-change metadata are preserved.
- Current `SourceChangeMetadataStore` hashes are keyed by internal `localeTag`; under this
  design there is no hash-key rewrite. Phase 4 is verification only: the preserved internal
  tag resolves in the same root scope, metadata parses, and no new conflicting entries are
  introduced. Root-scoping migration of the persistence format (§ below) is a schema
  compatibility migration, not a rename of language identity/hash keys.
- Existing `languages` entries keep their exact keys and fields. Default-valued rows may
  remain omitted; a binding may reference a valid internal tag even when no `languages`
  entry exists, in which case runtime uses default `LanguageSettings()`.
- All settings/config writers participate in the same strict parse, root-scope preserving,
  lock-protected storage API: `LocalizePipeSettingsStore.parse/serialize`,
  `LocalizePipeToolWindowController.writeAllLanguageSettings`,
  `LanguageSettingsDialog.buildSaveDataPerRoot`, `OnboardingWizard.writeTargets`,
  `TranslationApplier.applyInitialSettings`/`mergeInitialLanguageSettings`. A writer must
  preserve all untouched root scopes, `languages`, and `folderBindings`; the settings file
  is retained when only bindings remain. Unknown future schema versions fail closed.
- **Strict parsing for every write path:** malformed JSON, unreadable files, missing/invalid
  expected objects, unsupported schema versions, or ambiguous legacy-root association must
  return a typed parse error and abort without mutation. Only non-writing display paths may
  show a lenient empty/default view, explicitly marked unreadable, and that view must never
  authorize a write.

### Root-scoped persisted schema (frozen for revision v2)

A settings file lives beside the resource-root parent as before, but all stored state is
root-scoped so two roots/kinds sharing a parent never overwrite each other's languages or
bindings. Scope key = `"<KIND>:<normalizedRootRelativePath>"` (forward slashes, stable
relative to the settings-file parent, e.g. `ANDROID_RES:res`,
`COMPOSE_RESOURCES:composeResources`).

```json
{
  "description_of_file": "LocalizePipe per-language translation settings.",
  "schemaVersion": 2,
  "rootScopes": {
    "ANDROID_RES:res": {
      "kind": "ANDROID_RES",
      "rootRelativePath": "res",
      "languages": {
        "cnr": { "instructions": "...", "instructionMode": "append" }
      },
      "folderBindings": [
        {
          "schemaVersion": 1,
          "id": "sha256(scopeKey|platformTag|qualifier)[0..15]",
          "platformTag": "sr-Latn-ME",
          "qualifier": "values-b+sr+Latn+ME",
          "localeTag": "cnr",
          "originOperationId": "migration-uuid-or-null"
        }
      ]
    }
  }
}
```

- **Legacy v1 association:** existing flat `languages` files (and flat source-hash files)
  are associated with a root scope only when exactly one matching resource root exists
  under that settings parent; if multiple roots could own the flat data, return
  `AMBIGUOUS_LEGACY_SCOPE`, preserve the file untouched, and require explicit association.
  Unambiguous single-root files are upgraded atomically to v2 on the next authorized write
  (with in-memory read compatibility and tests). Never merge two roots' flat data silently.
- **Source-hash persistence:** `SourceChangeMetadataStore` uses the same v2 root-scoped
  layout (`rootScopes[scopeKey].localeHashes` or equivalent schema with explicit
  compatibility); legacy flat metadata follows the same unambiguous-association rule. All
  readers/writers use scope keys; two roots sharing a parent retain independent hashes.
- **All-writer concurrency:** every writer sharing a settings/hash parent uses one
  per-parent lock and strict read-modify-write of the whole v2 document, preserving other
  scopes and failing on malformed/fingerprint-changed input rather than dropping data.
  Migration uses this lock/fingerprint protocol too.
- **Binding validation:** `localeTag` may be any valid internal tag from the bounded
  registry/catalog **or** an arbitrary valid BCP 47 tag that passed the generic classifier
  and was explicitly selected in the source/resolution flow (if no `languages` entry
  exists, default settings apply uniformly). Missing row is never an error by itself.
- **Binding identity and rename policy:** lookup is exact by `(scopeKey, qualifier)`; the
  binding's `qualifier` is authoritative, `platformTag` is metadata. A manual rename to a
  different accepted-alternate qualifier therefore does **not** match: report the binding
  as stale and the folder as unbound and require explicit rebind. The binding deliberately
  stores no folder fingerprint/provenance claim; stale bindings never auto-delete a row or
  auto-bind a new/replaced folder. Duplicate bindings for the same scope+qualifier are
  validation errors. Binding removal/rebind requires explicit user action.

## 2.2 Shared project/root resolver and data model (implementation contract)

Add a shared `ProjectLocaleResolver`/equivalent pure component used by every consumer:

- Input: `(resourceRootPath, kind, profile, rawQualifier/folder path, root-scope settings,
  bindings, registry)`. The profile is required; unknown/unsupported profiles return
  `UNKNOWN_PROFILE` as specified in §1.4.
- Output: resolved folder record with `platformTag`, policy class, profile-specific
  statuses, binding, resolved internal `localeTag` (or `UNRESOLVED`), issues/conflicts, and
  canonical target.
- Root identity is `scopeKey = "<KIND>:<rootRelativePath>"`; settings/hash lookup is by
  `(scopeKey, internalLocaleTag)` and never a project-wide `Map<localeTag, …>` flattened
  with `putIfAbsent`.
- Binding lookup requires an exact `qualifier` match in the root scope; a changed qualifier
  is an unbound/stale-binding diagnostic, never an implicit rebind.
- If a canonical folder has no binding:
  - fresh creation uses the `(kind, profile)` platform group's frozen `defaultInternalTag`
    and creates its canonical internal key directly;
  - an existing folder is auto-resolved only when the group has no conflicting rows; if
    one or more candidate rows/legacy keys exist for that group, return
    `UNBOUND_FOLDER` conflict with explicit bind/selection actions. Never guess or fall
    back to a base language.
- Discovery/readiness enumerates locale-qualified `values-*` folders independently of
  whether a base `values/strings.xml` exists, so orphan/unbased locale folders still
  receive diagnostics/warnings. Scanners may separately report the missing base/default
  resource; neither hides the other.
- Data model changes required (later authorized pass):
  - `ScanModels.kt`: `LocaleIssue`, per-root scan results/issues, resolved folder metadata;
  - `RowModels.kt` / `DeleteTranslationModels.kt`: root/kind/qualifier/internal tag fields;
  - `AddLanguageModels.kt`: per-target kind/resolved platform group/conflicts;
  - `LanguageAddResult`/equivalent typed refusal result;
  - `ToolWindowUiState`: locale issues/warnings/conflicts/migration entries;
  - `LanguageSettingsRow`: identity `(rootRelativePath, kind, internalLocaleTag)` plus
    platform/qualifier/status fields; no merged cross-root value object.

All consumers must call the shared resolver: `LocaleQualifierUtil`, classifier,
`StringsXmlScanner` (including `scanDeletionTargets`/`scanLanguageTargets`),
`SourceChangeMarkerManager`, `KeyTranslationsDialog`, `LocalAiTranslationService`,
`TranslationApplier`, `LocalizePipeToolWindowController`, Language Settings/Add Language/
selection dialogs, onboarding, and display/search utilities.

## 2.3 Warning and recommendation UX

Per root and language candidate, issues are generated from registry evidence:

- **Play-invalid/rejected** (`playStatus` in `{observedRejected, documentedRuleRejected}`):
  prominent warning that Google Play can reject/does reject this folder; show exact path
  and recommended destination; offer Migrate folder….
- **Runtime mismatch / legacy** (`runtimeStatus=verifiedDoesNotLoad` or
  `policyClass=legacyNeedsMigration`): prominent warning with the verified consequence and
  exact recommended path. Never label something "will not load" unless its evidence says
  so on the applicable profile.
- **Play/runtime unverified**: warning that release acceptance is not established; existing
  valid working folder remains visible and translated (no regression); release gate fails
  unless evidence is added to the registry. No unverified copy may claim "safe".
- **Unknown/untested profile:** warning `UNKNOWN_PROFILE`; existing syntax-valid folders
  remain readable/translatable with no destructive change; new creation, migration, and
  readiness are refused. The message names the detected/unresolved profile and supported
  profile range.
- **Unbased/orphan locale folder:** discovery/readiness reports locale-qualified folders even
  when no base `values/strings.xml` exists; scanner may also report the missing default
  resource, without hiding the locale warning.
- **Conflicts** (duplicate source/destination, unbound canonical folder, stale/multiple
  bindings): explicit conflict diagnostic with actions to inspect/bind/choose; no automatic
  rename/merge/delete.
- **Accepted alternates**: no warning when the alternate satisfies the §2.7 release
  requirements for its kind/profile; an alternate with unverified runtime/Play evidence
  still receives the applicable warning. Optional informational canonical preference only.
- **Unsupported/syntax-invalid existing folder**: diagnostic row; no silent deletion;
  translation/apply only where syntax is valid; migration only when a verified target
  exists.

Warnings are non-dismissible until resolved, appear in the tool window and per-root
Language Settings detail, and remain in the project preflight result. Primary action is
**Migrate folder…** with a preview; secondary is defer. Wording must be neutral locale
copy and must not introduce measurement/unmeasured phrases. No global auto-migration.

## 2.4 Migration preflight, execution, and conflict actions

For one explicitly selected folder/root/kind:

1. Confirm source folder still matches previewed fingerprint; no unsaved editor documents
   under it; Language Settings has no unsaved edits (block with clear prompt if dirty).
2. Resolve the project/root profile and confirm the target qualifier is the selected
   canonical/accepted candidate for that `(kind, profile)` with `syntaxValid`,
   `runtimeStatus=verifiedLoads`, accepted Play evidence where the target kind/profile
   requires Play (§2.7), and not `unsupported`. Unknown/untested profile or ambiguous
   Compose version blocks migration (`UNKNOWN_PROFILE`).
3. Confirm no target folder exists (except journaled one-step-ahead recovery state); no
   other source folder in the root maps to the same target; no binding conflict; binding
   target unambiguous (exactly one explicit internal row or explicit operator selection;
   never guess by display name). If multiple rows/folders compete, show conflict with
   candidate list; no merge/delete. User may choose which single folder migrates; the
   remaining unresolved folder stays flagged.
4. Validate settings/metadata: existing row and internal-tag source hashes parse; no
   duplicate/conflicting bindings; no hash rewrite is planned. If any validation fails,
   abort before journal creation with no changes.
5. Preview lists old→new folder path, preserved internal key, binding record, affected
   row/settings summary, verification-only metadata checks, and any blockers. Require
   confirmation.

Folder rename preserves all files and contents. No merge of folders, no settings key
rewrite, no hash key rewrite.

## 2.5 Durable migration journal and crash recovery

- **Journal path (frozen):** in the settings file's parent directory,
  `localizepipe-locale-migration-<kind>-<sha256(normalizedRootRelativePath)[0..11]>.json`.
  One journal per resource root; roots sharing a parent serialize settings/journal updates
  through one lock. If the derived path collides, block with diagnostic.
- **Atomic writes:** journal, settings file (including bindings), and hash/metadata file
  writes use temp-file + same-directory atomic replace/fsync semantics (or equivalent
  verified VFS operation); never in-place truncation. Leftover temp files are ignored and
  cleaned only after verifying their sibling target. Corrupt/unparseable journal/settings
  files fail closed and are never replaced by empty defaults during migration.
- **Journal fields:** `schemaVersion`, `operationId`, `scopeKey`, `rootRelativePath`,
  `kind`, `profile`, `sourceQualifier`, `targetQualifier`, `platformTag`,
  `preservedLocaleTag`, `sourceFingerprint`, `targetFingerprint`, `bindingFingerprint`,
  `settingsFingerprint`, `metadataFingerprint`, `nextStep` and `precondition` snapshots.
  Fingerprints are SHA-256 over canonical JSON/contents: folder manifest (relative file
  list + per-file content hashes), relevant settings/binding slice, and relevant
  source-hash slice.
- **Phase model (`nextStep`, next uncompleted action):**
  1. `WRITE_BINDING` — journal created; write/verify binding atomically;
  2. `RENAME_FOLDER` — binding verified; rename source folder to target via VFS write;
  3. `VERIFY` — folder renamed; verify folder contents/fingerprint, binding, preserved
     internal tag resolution, settings row/default, and existing source-hash entries
     (unchanged keys);
  4. verify and remove journal (`DONE`), then refresh VFS for the parent/root, trigger a
     rescan of affected roots, and refresh open tool-window/Language Settings rows. The
     same refresh/rescan runs after journal recovery completes.

**Recovery acceptance matrix** (journal already exists; inspect actual disk state):

- Journal missing: normal scan; both source+target present is a conflict; target present
  with no binding and legacy rows is `UNBOUND_FOLDER` diagnostic with explicit bind repair;
  source present with no target is normal warning state.
- Journal corrupt/unparseable, root/kind no longer matches, or expected root missing:
  do not mutate; surface diagnostic; retain journal for operator inspection; never apply it
  to another root.
- `nextStep=WRITE_BINDING`: accept (a) source exists, target absent, expected binding
  absent → write binding; (b) source exists, target absent, binding matches expected
  id/fields → advance/continue; (c) target exists, source absent, matching binding and
  target fingerprint matches expected source contents → treat as one step ahead, update
  step and verify. Both/neither folders or mismatched fingerprints/bindings → conflict.
- `nextStep=RENAME_FOLDER`: binding must match; accept (a) source exists, target absent →
  rename; (b) target exists, source absent, target fingerprint matches source → advance to
  verify. Otherwise conflict.
- `nextStep=VERIFY`: target exists, source absent, binding matches, target fingerprint
  matches, metadata resolves → remove journal. Any mismatch → conflict.
- Missing target and source, both folders present, external edit after journal creation, or
  a state more than one step ahead → stop and show conflict; no overwrite/delete.
- After journal creation, failure/cancel never rolls back blindly; leave journal and resume
  forward on next scan/action. Rollback is not offered after mutation begins.
- Unsaved editor documents inside source folder block journal creation until saved/closed;
  unsaved Language Settings edits block migration with a prompt (migration reads persisted
  disk state only).

## 2.6 Per-root UI, dialogs, and write paths

- **Language Settings:** rows keyed by `(rootRelativePath, kind, internalLocaleTag)`, with
  root/kind/internal/platform/folder/status labels. A visual platform-group grouping may
  exist, but values are never merged or written across roots. Load/save/select/refresh use
  the composite key; after migration the same internal key row is selected again.
- **Tool window:** non-dismissible `LocaleIssue` summary/banner opening a per-root issue
  list; migration preview/action; conflict diagnostics. Add a platform-test gallery
  scenario for warnings/conflicts/migration states.
- **Add Language:** uses the shared `PlatformLocaleCatalog` for display/search/suggestions
  and the root-scoped resolver for duplicate detection. Before OK and before any VFS or
  settings write, validate **all** selected target/kind combinations:
  - refuse unsupported/syntax-invalid/unverified/rejected targets with typed errors;
  - detect platform-equivalent existing folders, including legacy/unbound/conflicting
    folders, not just exact `existingLocaleTags`;
  - compute per-kind qualifier inside the target loop; preflight all targets before
    creating any folder/settings;
  - initial settings use the canonical internal key per kind and preserve existing
    bindings.
- **Override picker:** lists distinct translation override tags/aliases, not only one
  collapsed platform entry. Search/display may show platform labels/aliases; confirming
  without changing selection returns the existing override tag unchanged. Preselection is
  alias-aware; selecting a different tag shows the resulting effective tag before apply.
- **Deterministic search/display contract:** normalize query with `Locale.ROOT`
  trim/case-fold, treat `_` as `-`, and allow an optional leading `values-` to be stripped;
  match codes/aliases/display-name tokens/names with exact alias/code matches ranked before
  exact display/token matches, then prefix/substring matches, ties ordered by internal
  tag/platform tag. Table-driven expectations include:
  - `cnr`, `cnr-Latn`, `cnr_latn`, `Montenegrin`, `Montenegrin (Latin)`, `sr-Latn-ME`,
    `sr_Latn_ME`, `values-b+sr+Latn+ME` → Montenegrin Latin entry present and ranked first
    for exact-code queries; `cnr`/`Montenegrin` may also list the Cyrillic entry
    (`cnr-Cyrl`/`sr-Cyrl-ME`) with deterministic order and never substitute it silently;
  - `cnr-Cyrl`, `sr-Cyrl-ME`, `Montenegrin (Cyrillic)` → Cyrillic entry ranked first;
  - Chinese group expectations must be table-driven from the approved registry:
    `zh`, `zh-CN`, `zh-TW`, `zh-Hans`, `zh-Hant` each resolve to the correct
    Simplified/Traditional (and region/script) entries with deterministic ranking;
    searching `zh` may list both script variants but must never silently substitute one.
- **Test seams/catalog:** give `AddLanguageDialog` and `LanguageSelectionDialog`
  constructible panel/test seams (analogous to `LanguageSettingsDialog.buildCenterPanelForTest`)
  and test search, duplicate/conflict refusal, and override confirmation with existing
  `cnr`/`cnr-Latn`/`sr-ME`: confirming an existing alias must return that exact raw tag,
  not silently switch translation identity; selecting a different platform group entry
  previews/requires confirmation when it changes the returned tag.
- **`LocalizePipeSettingsConfigurable`:** model-choice language lists remain
  model/translation-option lists (not folder-creation catalogs) but use shared display
  labels; explicitly documented as scoped out of folder creation.
- **`TranslationApplier.addLanguage` / `ensureLocaleFile`:** per-kind canonical resolution;
  all-target preflight and typed refusal before VFS/settings mutation; preserve bindings;
  `ensureLocaleFile` never reuses a mismatched legacy path and refuses to create a folder
  whose qualifier conflicts with the resolved canonical target/binding.
- **Onboarding:** uses per-root catalog/resolver; `writeTargets` preserves untouched
  existing rows/bindings and does not delete alias rows; add regression tests.
- **Source metadata/markers:** all populate/remove/resolution paths use the shared
  resolver; preserved internal tag keys keep hash resolution unchanged; tests for legacy
  and bound canonical folders.

## 2.7 Release readiness gate (explicit deliverable)

Two separate mechanisms, both required:

1. **Registry static checker** (`eval/scripts/check_platform_locale_registry.js`):
   validates the committed registry schema/enums/evidence refs/authority hashes, exact
   inventory reconciliation, duplicate canonical outputs, accepted alternate invariants,
   policy-state validity, and JS/Kotlin generated-table parity. It fails the research/
   implementation gate; scope excludes historical eval/plan text.
2. **In-product project locale readiness check** (tool-window action/banner, invoked on
   demand and summarized after scans): reads project roots via `ProjectLocaleResolver`,
   checks every detected folder and target against the registry, reports blocking issues
   vs warnings with evidence refs. It does not rewrite files. AAB/bundle metadata checking
   remains the external operator probe/fixture verification step (`bundletool`/Play
   evidence); the product gate inspects project folders, not arbitrary build outputs.
   No Gradle hook is added unless the operator later requests it.

### Status truth table

`acceptedRelease(kind, profile) = syntaxValid && runtimeStatus == verifiedLoads && policyClass in {canonical, acceptedAlternate} && playRequirement(kind, profile)`, where:

- For `ANDROID_RES`/Android Play targets, `playRequirement` requires `playStatus` in
  `{observedAccepted, documentedRuleAccepted}`.
- For `COMPOSE_RESOURCES`, the profile's runtime must be `verifiedLoads`; if research records
  that the Compose target ships on Google Play and contributes the qualifier to AAB
  language metadata, Play evidence is required as above; otherwise the profile's frozen
  applicability must record `playStatus=notApplicable`. Unresolved applicability falls back
  to requiring Play acceptance (blocking).

| Status/condition | Add Language / new folder | Existing folder scan/edit/translate | Migration source | Migration target | Release preflight |
|---|---|---|---|---|---|
| `syntaxValid=false` or `policyClass=unsupported` | Refuse `UNSUPPORTED_SYNTAX/UNSUPPORTED` before VFS | Diagnostic row only; no new writes claimed; existing files untouched | Allowed only if verified destination mapping exists | Refuse | Blocking |
| `verifiedLoads` + accepted Play + canonical | Allow (subject to duplicate preflight) | Normal | N/A (no migration warning) | Allow if target preflight passes | Pass |
| `acceptedAlternate` with `verifiedLoads` + accepted Play | Allow unless duplicate/conflict | Normal; no migration warning | Optional explicit canonicalization only if user requests and target accepted | Allow if no conflict | Pass (informational alternate) |
| `verifiedLoads` + `playStatus=unverified` | Refuse `PLAY_UNVERIFIED` | Keep fully operable/translated; warning; never report verified | Allowed to migrate away from a rejected/broken source; source remains warning | Refuse unless target has accepted evidence | Blocking |
| `runtimeStatus=runtimeUnverified` + syntax valid | Refuse `RUNTIME_UNVERIFIED` | Keep visible/translated if syntax valid, warning; no regression | Allowed if target verified | Refuse | Blocking |
| `verifiedDoesNotLoad` | Refuse `RUNTIME_BROKEN` | Visible/editable; strong warning + migrate recommended | Allowed if verified target exists | Refuse (source-side migration only) | Blocking |
| `playStatus=observedRejected` or `documentedRuleRejected` | Refuse `PLAY_REJECTED` | Visible/editable; strong warning + migrate recommended | Allowed if verified target exists | Refuse | Blocking |
| `policyClass=legacyNeedsMigration` (with verified target) | Refuse | Visible/editable; strong warning + migrate recommended | Allowed | N/A as target | Blocking until resolved |
| `UNKNOWN_PROFILE` (profile undetermined/outside tested range) | Refuse `UNKNOWN_PROFILE` | Visible/translatable if syntax valid; warning; no destructive change | Block | Refuse | Blocking |
| Existing accepted canonical folder but binding conflict/unbound/multiple candidates | Refuse duplicate/conflict | Visible; conflict diagnostic; no automatic bind/merge | Block for that target | Refuse | Blocking |
| `documentedRuleAccepted` with verifiedLoads | Same as observed-accepted under pinned rule | Normal | N/A | Allow | Pass if rule evidence covers candidate |
| Compose profile with Play `notApplicable` (documented) | Apply runtime/syntax rules for that Compose profile | Visible/translatable if verified loads; warning if runtime unverified | Per runtime/syntax | Allow if runtime/profile checks pass | Pass for non-Play/Applicable-scope release; Android Play metadata still checks Play scope |

All rows are evaluated per candidate `(kind, profile)`. For Compose targets whose
applicability is not documented as non-Play, Play evidence is required rather than
assuming `notApplicable`.

No per-project waiver or end-user override exists in this plan. Changing a status requires
a reviewed registry/evidence update (`observedAccepted` requires probe evidence;
`documentedRuleAccepted` requires a pinned documented rule) by the operator/maintainer
workflow; the checker records evidence refs and rejects unsupported status changes.
Existing valid unverified folders remain operable as above, preserving no-regression while
the release gate stays honest.

## 2.8 Testing and verification requirements (after authorization)

- **Registry/inventory:** schema validation, all 271 dataset tags + scripted inventory sets
  (UI/model/existing/reverse-detected/aliases/arbitrary-edge tags), exact counts,
  duplicate canonical detection, arbitrary-tag classifier edge cases, JS/Kotlin parity.
- **Binding/persistence round-trip:** binding with default (unpersisted) row survives
  `LocalizePipeSettingsStore`, `writeAllLanguageSettings`, `buildSaveDataPerRoot`,
  onboarding `writeTargets`, `addLanguage`/`applyInitialSettings`/merge, and default-row
  omission behavior; file retained when only binding exists; arbitrary-valid-tag binding
  accepted through generic classifier; bindings with a qualifier changed to an accepted
  alternate become stale/unbound until explicit rebind; malformed/unsupported schema
  aborts **every** writer without mutation.
- **Root-scoped v2 persistence/shared parent:** two roots of the same/different kind sharing
  one settings parent retain independent languages, bindings, and source hashes; legacy
  flat files associate only when unambiguous and otherwise raise `AMBIGUOUS_LEGACY_SCOPE`
  without overwrite; concurrent writers/read-modify-write locking and optimistic mismatch
  behavior tested across all writers.
- **Per-root resolver/runtime/profiles:** kind/profile-aware canonical selection; mixed
  roots/kinds/profiles with differing overrides, instructions, modes, disabled states;
  `cnr`/`cnr-Latn`/`sr-ME` and `he/iw`, `id/in`, `yi/ji` collision cases; before/after
  steering, routing, recommendation, and source-change status; no base-language fallback
  misbinding; bound canonical folder resolves to preserved key; unknown/out-of-range
  profiles fail closed; Compose version-specific fixtures and Play applicability; orphan
  locale folders without base `values/strings.xml` are discovered/diagnosed.
- **Scanner/marker/dialog consumers:** resolver use in classifier, scanner, deletion/key
  translation, `SourceChangeMarkerManager`, `KeyTranslationsDialog`, `LocalAiTranslationService`,
  tool window/onboarding; bound folders do not duplicate rows or move hashes.
- **Migration state machine:** inject crash after each atomic write/phase; verify resume in
  each accepted state; conflict on both/neither folders, fingerprint mismatch, corrupt
  journal, stale root, external edits; unsaved-document/dirty-dialog blocks; no journal on
  preflight failure; concurrent-root locking.
- **Warning/UI:** non-dismissible warnings per root, status-specific copy/evidence, accepted
  alternate no-warning, conflict actions, migration preview exact paths, Add Language
  refusal-before-VFS and duplicate detection, override picker preserves existing alias,
  per-root row save isolation, gallery scenario.
- **Render/125%:** dedicated test JVM invocation with forced Java2D scale
  `-Dsun.java2d.uiScale=1.25` (and assert observed scale; current harness is 1.0 only) or
  an equivalent explicit forced-scale helper; test long labels/tooltip/text-fit for
  `values-b+sr+Latn+ME` and new warning rows. Explicitly update existing tests/expectations
  (`LocaleDisplayUtilTest`, `LanguageRecommendationRegistryTest`,
  `LanguageSettingsDialogTest`, `LanguageSettingsDialogUiTest`,
  `FilesystemResourceLayoutScannerTest`, `LanguageTagResolverTest`,
  `TranslateGemmaLanguageMapperTest`, settings/serializer tests); add copy guard forbidding
  new measurement-status wording. Add regression tests removing/replacing stale
  `LanguageRecommendationModels` platform guidance (`values-b+cnr+Latn` / `cnr` compatible
  with both platforms) and asserting the new display/search/Add Language/override-picker
  expectations and seams, including table-driven Chinese
  `zh`/`zh-CN`/`zh-TW`/`zh-Hans`/`zh-Hant` search/display cases.
- **Release checks:** truth-table tests for every status combination on Add Language,
  existing scan, migration target, and readiness check; static checker failure cases.

## 2.9 Implementation integration map (later authorized pass only)

New/changed production areas: shared `PlatformLocaleRegistry`/catalog/resolver and
generated tables/checker parity; `LocaleQualifierUtil`, `ResourcePathClassifier`,
`StringsXmlScanner`, `LanguageTagResolver`, `LanguageRecommendationModels`;
`LocalizePipeSettingsStore` (v2 root scopes/bindings/strict parse/atomic writes),
`SourceChangeMetadataStore` (v2 root-scoped hashes/legacy association),
`SourceChangeMarkerManager`, shared per-parent lock/fingerprint storage API;
`LanguageRecommendationModels` (remove/replace stale platform guidance);
`LocalAiTranslationService`, `TranslationApplier`
(`addLanguage`/`ensureLocaleFile`/initial settings), deletion/key-translation flows;
`LocalizePipeToolWindowController`, `LanguageSettingsDialog`, `AddLanguageDialog`,
`LanguageSelectionDialog`, `OnboardingWizard`, `LocalizePipeSwingPanel`,
`LocalizePipeSettingsConfigurable` (display labels/scope), `KeyTranslationsDialog`; ui
models (`ScanModels`, `AddLanguageModels`, `DeleteTranslationModels`, `RowModels`,
`ToolWindowUiState`); tool-window warnings/migration/readiness action and gallery scenes;
VFS refresh/rescan after migration/recovery; AddLanguage/selection test seams and shared
catalog search; new pure unit/integration/platform tests; static gates and allowed-path
updates only in the authorized pass. Frozen `eval/dataset/*`, `src/generated/*`, steering/evaluation data are
untouched.

## 2.10 Open operator approvals before implementation

1. Approve `eval/reference/platform_locales/` as durable committed reference/evidence
   location and the exact authority/tool pinning manifest.
2. Confirm access/artifacts for incident diagnosis and approve operator-run Play probe
   uploads in a draft/internal test app (name package/app and workflow).
3. Confirm exact minimum/current Android API baseline, AAPT2/AGP/JDK/bundletool versions,
   and Compose Multiplatform supported version range (including `b+` script support);
   approve required emulator/tool/fixture downloads.
4. Approve the complete registry table and per-`(kind, profile)` schema, project profile
   detection/fallbacks, arbitrary-tag classifier/fail-closed policy, ambiguous-script
   decisions (e.g. `sr-ME`), Compose Play applicability, and deprecated/macrolanguage
   handling after the research report is delivered.
5. Approve the v2 root-scoped settings/hash schema, binding/journal names/schema in
   §2.1/§2.5, legacy-file association rules, per-root UI/readiness gate behavior, and
   product copy review for warnings and stale-recommendation replacement.
6. Authorize production `src/main` paths and static-gate allowed-path changes only after
   this plan passes review and implementation is explicitly authorized.

No implementation has been performed.
