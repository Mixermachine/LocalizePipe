# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: high
- Events: 8907; tool calls: 152; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_research_migration_review_1_2026-12-23.jsonl
---# Independent Review 1 ÔÇö Research, All-Entry Coverage, Authorities, and Verification

**Plan reviewed:** `eval/plans/2026-12-23-platform-locale-research-and-migration.md`
**Scope:** read-only inspection of the plan, dataset, pinned authorities, Kotlin runtime/UI/tests, and local tooling. No files modified.

**Verdict: revise-before-implementation (do not start fixture/probe spend or implementation yet).**

The plan is a substantial improvement on the superseded draft. The authority corrections are right: AOSP `locale_config.xml` is not an app-resource allowlist, the 86 store-listing languages are not the AAB qualifier allowlist, `cnr` is valid IANA (added 2018-01-23, `language-subtag-registry.txt:8206-8210`), and Compose `b+` support is version-dependent. The migration direction ÔÇö preserve internal settings keys, bind canonical folders per root, never auto-migrate, journal crash recovery ÔÇö also fixes the earlier steering-preservation blocker. However, the plan still leaves several P0 gaps in all-entry scope, registry/status modelling, the release gate, inventory provenance, and shared-platform identity resolution. As written, research would either leave valid existing project locales unclassified/regressed or produce a registry that cannot express the very distinctions the migration warnings depend on.

---

## What the plan gets right

- Correctly separates IANA validity, AAPT2/qualifier syntax, Android runtime/legacy matching, CLDR analysis, Compose version rules, and Play acceptance (`plan:79-87`).
- Explicitly corrects the earlier authority conflations (`plan:89-100`).
- Treats all 271 dataset tags plus current UI-reachable tags as in scope, with a documented fail-closed path for arbitrary user tags (`plan:29-31`, `114-128`).
- Records internal settings keys as immutable identities and proposes root-scoped folder bindings instead of renaming settings rows (`plan:32-35`, `263-278`, `311-340`).
- Requires durable references outside frozen `eval/dataset/*`, scripted inventory counts, no placeholders, and independent/operator approval before implementation (`plan:44-46`, `62-73`, `242-258`).
- Migration journal, explicit conflicts, accepted alternates, and no automatic migration are the right safety shape (`plan:342-394`).

The counts I independently verified match: `routing_dataset.v3.json` has 271 languages (`:126`), 3 `aliasOf` rows (`in` at `:22628`, `iw` at `:23949`, `ji` at `:24387`), and the planÔÇÖs 69 script-bearing / 12 region-without-script split is accurate. That does not resolve the blockers below.

---

# P0 blockers

## P0-1. The fail-closed scope regresses valid existing locale folders outside the 271 + UI suggestion set

**Plan evidence:**
- Scope is limited to 271 dataset tags + ÔÇ£every tag currently reachable from Add Language suggestions/overridesÔÇØ (`plan:29-31`).
- Unknown/unsupported tags: ÔÇ£no folder creation, read-only display/diagnostic for existing foldersÔÇØ (`plan:176-177`), and open approval recommends exactly that (`plan:463-464`).

**Code/data evidence:**
- `AddLanguageDialog` suggestions are `common` + `existingLocaleTags` + `Locale.getISOLanguages()` + `TranslateGemmaLanguageMapper.supportedLocaleTagsForUi()` + recommendation tags (`AddLanguageDialog.kt:461-475`), and the combo box is non-editable (`AddLanguageDialog.kt:109`). `Locale.getISOLanguages()` is two-letter codes only; override input is free text (`LanguageSettingsDialog.kt:182`, `:532`).
- Current code translates any detected locale folder, not only the 271: `StringsXmlScanner` takes every locale file whose `normalizedLocaleTag` is non-null (`StringsXmlScanner.kt:47-61`); `LocalAiTranslationService` uses `TranslateGemmaLanguageMapper.toGemmaCode(effectiveLocaleTag)` (`LocalAiTranslationService.kt:151-152`); the mapper falls back to the base language for valid region tags (`TranslateGemmaLanguageMapper.kt:79-126`), and `LanguageTagResolver` falls back to the base row (`LanguageTagResolver.kt:83-95`).
- Existing tests explicitly assert that behavior: `de-AT ÔåÆ de`, `sv-SE ÔåÆ sv` (`LanguageTagResolverTest.kt:39-44`), `pt-AO ÔåÆ pt`, `fr-FR ÔåÆ fr`, `ca-ES ÔåÆ ca` (`TranslateGemmaLanguageMapperTest.kt:43-59`).
- The dataset contains none of the common project locales `en-GB`, `de-AT`, `fr-BE`, `es-MX`, `pt-AO` (grep: no matches in `routing_dataset.v3.json`).

**Consequence:** A normal Android project with `values-en-rGB`, `values-de-rAT`, `values-es-rMX`, etc. is translated today. Under the planÔÇÖs broad fail-closed rule it becomes an ÔÇ£unknown folderÔÇØ that is read-only/diagnostic ÔÇö a silent product regression and a direct violation of the operatorÔÇÖs ÔÇ£all language entriesÔÇØ scope. The same applies to any valid user-entered BCP 47 tag outside the 271 and the non-editable suggestion list.

**Required plan change:**
1. Define a deterministic derivation/research rule for **any valid IANA/BCP 47 tag that can already exist in a project**, not only the 271 dataset tags, or expand the catalog to the complete supported Android locale set generated from the pinned authority rules.
2. Keep existing syntactically/runtime-valid folders operable (classified/warned) unless evidence proves them unsafe; do not blanket mark every unknown-but-valid existing folder read-only.
3. Add the arbitrary-tag validation algorithm to the research deliverables: BCP 47 syntax, IANA subtag validation, normalization, grandfathered/private-use/extension/variant tags, three-digit regions, and malformed input.
4. Make the operator explicitly choose the fail-closed boundary after seeing coverage numbers for valid existing tags; the current recommended option would drop working locales.

---

## P0-2. Registry statuses are modelled per tag, not per qualifier/kind/version, and the schema/enums are not fixed

**Plan evidence:**
- Deliverable 2 is ÔÇ£one row per tagÔÇØ (`plan:65-67`), while research status axes include candidate qualifiers, Compose version-specific status, and `acceptedAlternate` (`plan:135-152`).
- `accepted` conflates ÔÇ£observed in an operator Play uploadÔÇØ and ÔÇ£explicitly covered by a documented accepted rule with citationÔÇØ (`plan:148-149`).
- `runtimeStatus` allowed values are never enumerated; `policyClass` values are listed (`plan:142-145`) but precedence when one tag has canonical + accepted alternate + legacy forms is not defined.
- The checker gate only says ÔÇ£fails on ÔÇª unapproved unverified statesÔÇØ (`plan:70-71`, `252-253`).

**Problem:** `syntaxValid`, `runtimeStatus`, `playStatus`, and `migration` classification are properties of a specific **qualifier candidate ├ù ResourceKind ├ù API/Compose version**, not of an internal tag. A tag such as `he`/`iw` or `zh-CN` has several candidate qualifiers (`values-he`, `values-iw`, `values-b+he+Hebr`, `values-zh-rCN`, `values-b+zh+Hans`, etc.) with different syntax/runtime/Play outcomes. A flat row cannot record rejected legacy evidence and accepted canonical evidence without overwriting one with the other, which undermines the exact migration warnings the plan promises.

**Required plan change:**
1. Freeze a concrete JSON schema: stable internal row key plus an array of candidate records keyed by `(qualifier, ResourceKind, composeVersion/apiBaseline)`, each with explicit enums for `syntaxValid`, `runtimeStatus`, `policyClass`, `playStatus`, evidence refs, and canonical/accepted/legacy roles.
2. Enumerate every allowed value for `runtimeStatus` and `playStatus`; separate `observedAccepted`, `observedRejected`, `documentedRuleAccepted`, `unverified` (and any blocked state) rather than one overloaded `accepted`.
3. Define precedence/selection rules and static-checker assertions for duplicate canonical outputs, missing candidates, invalid qualifiers, and accepted-alternate consistency.
4. Clarify that ÔÇ£271+ rowsÔÇØ means the exact union of dataset tags + scripted catalog tags + approved existing/legacy tags; arbitrary user-entered tags are covered by policy, not rows.

---

## P0-3. Product and release-gate policy for `playStatus` / `policyClass` / `runtimeStatus` is undefined

**Plan evidence:**
- Fixed decision: ÔÇ£unknown Play acceptance is never reported as verifiedÔÇØ (`plan:41-43`).
- Unsupported behavior is only defined for unsupported/unknown tags (`plan:176-177`).
- Fallback says the release gate ÔÇ£must fail or require explicit operator override for unverified Android resource referencesÔÇØ (`plan:238-239`); verification says ÔÇ£unresolved Play blockers fail/flag according to policyÔÇØ (`plan:449-450`).
- No truth table maps status combinations to Add Language, migration, scan/apply, or release-preflight behavior; no override schema/authority is defined; release-gate semantics are not among the open approvals (`plan:453-467`).

**Problem:** The plan cannot be implemented or statically checked while ÔÇ£fail or warn or overrideÔÇØ is still a policy placeholder. The operator specifically asked how Play acceptance will be established and what happens for entries without evidence. Rejected/unverified tags must have defined consequences in every surface, otherwise either unsafe folders are created/reported as verified, or valid projects are blocked unpredictably.

**Required plan change:**
1. Provide the full truth table over `(syntaxValid, runtimeStatus, policyClass, playStatus, ResourceKind)` for:
   - Add Language creation,
   - fresh folder creation/apply,
   - existing-folder scan/translation/warning behavior,
   - migration preflight and execution,
   - static/release preflight gate.
2. Define the exact override record (who may author it, scope, field values, expiry/audit trail) and whether user/operator override lives in reference data, project settings, or release config.
3. Define who may change `playStatus` and how evidence (probe AAB hash, Play response, date) updates the registry; add this as an operator approval item.

---

## P0-4. All-entry inventory sources and identity mappings are incomplete and not committed as an artifact

**Plan evidence:**
- R1 lists only 271 dataset tags, UI-offered/derived tags, ÔÇ£representative user-entered valid tags,ÔÇØ and currently generated qualifiers (`plan:114-128`).
- Deliverables list pinned reference data, registry, report, checker spec, and Play ledger (`plan:62-73`), but no committed `inventory.json` with per-source reconciliation and hashes.
- Line 118-119 mislabels `mo` as a dataset alias; dataset `aliasOf` is only `in`, `iw`, `ji` (`routing_dataset.v3.json:22628,23949,24387`; generated `LanguageRoutingGenerated.kt:6033,6467,6591`), while `mo` is a distinct row (`:34730`).

**Code/data evidence of omitted sources:**
- Existing identity mappings in `LanguageTagResolver`: `LEGACY_TAGS` (`iw/in/ji`), `QUALIFIER_ALIASES` (`zh-hans`, `zh-hant`, `zh-hans-cn`, `zh-hant-tw`, `sr-me ÔåÆ cnr-latn`) (`LanguageTagResolver.kt:17-30`), plus base-language fallback (`:83-95`). In particular, the dataset row `sr-ME` currently resolves to `cnr-Latn` in display/UI resolution, and `sr-Latn-ME` resolves via base fallback to `sr` ÔÇö the plan never says these existing mappings are inventoried or that identity APIs must distinguish raw dataset lookup from display/platform/effective translation lookup. `LanguageTagResolverTest.everyDatasetTagResolvesToItself` tests only 8 tags (`LanguageTagResolverTest.kt:57-61`).
- `TranslateGemmaLanguageMapper.byExactTag` has special tags not in the dataset suggestion list: `zh-SG`, `zh-HK`, `zh-MO`, `zh-Hans`, `zh-Hant`, `cnr-ME` (`TranslateGemmaLanguageMapper.kt:53-61`); its base fallback accepts arbitrary valid two-letter/three-letter languages (`:79-126`).
- `AddLanguageDialog` includes project `existingLocaleTags` (`AddLanguageDialog.kt:466`), and `LanguageSettingsDialog` accepts free-text overrides (`LanguageSettingsDialog.kt:182`, `:532`). Existing folders produce reverse-detected tags through `LocaleQualifierUtil.qualifierToLocaleTag` (`FilesystemResourceLayoutScannerTest.kt:43-65`), including non-dataset tags such as `zh-Hans`, `zh-Hant-TW`, `sr-Cyrl`, `sr-Latn`, `sr-RS`, and `sr-Latn-ME`.
- Pinned JDK-21 `Locale.getISOLanguages()` and `Locale.forLanguageTag()` alias behaviour is not frozen. Concrete candidates not named anywhere in the planÔÇÖs worked examples: `jw` (IANA deprecated, Preferred-Value `jv`, `language-subtag-registry.txt:487-492`; CLDR key `jw` at `likelySubtags.json:2667`), `sh` (IANA macrolanguage, `:917-921`), `bih`, `fil`, `ro`, plus `cnr` being macrolanguage `sh` (`:8206-8210`).

**Required plan change:**
1. Add committed `inventory.json` deliverables (with generator script, source hashes, pinned JDK/build) containing per-source sets: dataset 271, exact JDK `getISOLanguages()` set, mapper `supportedExactTags` + `byExactTag` keys, recommendation tags and `recommendedOverrideTag` values, `common` list, existing/residual folder/qualifier tags, and representative arbitrary valid tags.
2. Publish the set differences (dataset-only / UI-catalog-only / existing-folder-only / legacy-alias-only) and reconcile counts in the report.
3. Inventory all existing code identity mappings (`LEGACY_TAGS`, `QUALIFIER_ALIASES`, base fallback, mapper aliases) and state expected results for each API layer for `iw`, `in`, `ji`, `sr-ME`, `cnr`, `cnr-Latn`, `zh`, `zh-Hans`, `zh-Hant`, `zh-CN`, `zh-TW`.
4. Fix the `mo` wording and add explicit research outcomes for `jwÔåÆjv`, `sh`, `bhÔåÆbih`, `moÔåÆro`, `no/nb/nn`, `ckb` (macrolanguage `ku`), `tl/fil`.

---

## P0-5. Shared-platform-group unbound resolution and Add Language conflict behavior are undefined, and can silently change steering

**Plan evidence:**
- Internal rows `cnr`, `cnr-Latn`, `sr-ME` are distinct identities sharing platform group `sr-Latn-ME` (`plan:32-35`, `263-278`).
- Binding contract says: ÔÇ£If no binding exists, fresh canonical folders resolve to the registryÔÇÖs canonical internal tag as beforeÔÇØ (`plan:334`).
- Conflicts block migration, but ÔÇ£user must resolve which row/folder survivesÔÇØ without defining the resolution action (`plan:342-360`); new Add Language creation for competing rows targeting the same canonical qualifier is not specified.

**Code/data evidence:**
- For the shared group there is no unique canonical internal tag: dataset has separate rows `cnr`, `cnr-Latn`, `sr-ME` (`routing_dataset.v3.json:9545,9915,48620`) and distinct steering behavior ÔÇö `cnr` has no measured directive, `cnr-Latn` has its own directive, `sr-ME` has a different directive (`SteeringGenerated.kt:28-29,116-117`).
- Without a binding, the current resolver maps `sr-Latn-ME` by base fallback to `sr` (`LanguageTagResolver.kt:83-95`). A canonical folder `values-b+sr+Latn+ME` created or copied without a binding can therefore bind to `sr` (wrong steering), or the implementation must guess among three rows ÔÇö both violate the planÔÇÖs no-guess/no-silent-change rules.
- `TranslationApplier.addLanguage` currently computes one folder for all targets and ignores `ResourceKind` (`TranslationApplier.kt:145-154`); `ensureLocaleFile` reuses raw `localeQualifierRaw` (`:232-239`). Per-kind/per-group conflict behavior for new creation is not yet defined.

**Required plan change:**
1. Define registry group identity: canonical platform tag/qualifier plus the set of internal rows that map to it; define explicit unbound-folder resolution as unresolved/diagnostic or explicit selection ÔÇö never base fallback and never a guessed ÔÇ£canonical internal tag.ÔÇØ
2. Define Add Language duplicate-destination preflight and typed failure/conflict result before any VFS write, per `ResourceKind`.
3. Define conflict resolution actions (how a user chooses the surviving row/folder and what happens to the other rowÔÇÖs settings/hashes) without silent merge/delete.
4. Add verification for unbound canonical folders, shared groups (`cnr`/`cnr-Latn`/`sr-ME`), alias groups (`he/iw`, `id/in`, `yi/ji`), and before/after effective-tag/steering preservation.

---

# P1 blockers

## P1-1. Authority pinning and research tooling preflight are incomplete

- **IANA fields:** Plan rule 1 only requires deprecation/Preferred-Value (`plan:155-158`). Script/macrolanguage derivation also needs `Suppress-Script`, `Scope`, `Macrolanguage`, and `Comments` ÔÇö for example `he` Suppress-Script Hebr (`language-subtag-registry.txt:342-345`), `yi` Hebr (`:1141-1145`), `id` Latn + macrolanguage `ms` (`:398-402`), `nb`/`nn` Latn + macrolanguage `no` (`:717-521`, `:749-753`), `no` scope macrolanguage (`:756-760`), `sd` has no Suppress-Script (`:901-904`), `ckb` macrolanguage `ku` (`:7919-7923`), `cnr`/`sr` relation to `sh` (`:8206-8210`, `:967-971`). Required: parse/record all relevant IANA fields and state how each is used; do not rely on CLDR likely-subtags to substitute for IANA fields.
- **Tool digests and availability:** Plan says record exact SDK/AAPT2/bundletool/AGP/JDK/Compose versions before research (`plan:102-112`), but the deliverables do not require a pinned tool manifest with SHA-256/path. Local state: Android SDK has build-tools 29ÔÇô37 with `aapt2.exe` in 37.0.0, but only `system-images/android-37.0/google_apis_playstore_ps16k` is present and no `bundletool` was found. R3 requires a minimum-supported-API + current-API emulator matrix and Compose version fixtures (`plan:201-207`) but no min-API image, Compose build fixture project, or acquisition/fallback plan exists.
- **API baseline:** ÔÇ£the productÔÇÖs minimum supported APIÔÇØ is undefined for an IntelliJ plugin writing arbitrary Android projects; define the exact minimum/current Android API and AGP/AAPT2 baseline from operator decision, or explicit supported range.
- **Version mismatch:** Pinned AOSP snapshot is ICU 75.1 / CLDR 45 (`build/tmp/aosp_locale_config.xml:18-19`), while the repo CLDR file is version 49 (`eval/dataset/cldr/likelySubtags.json:4-5`). Record both and state they are not mixed for platform derivation. Copy `build/tmp` authorities into durable committed reference storage with URL/revision/retrieval date/SHA before research.

## P1-2. Play probe plan has feasibility and evidence-quality gaps

- **Non-compiling forms in the probe matrix:** R4 step 5 requires probe evidence for `values-cnr`, `values-ckb`, `values-ndc-rZW`, `values-he`, `values-id`, `values-yi` (`plan:234-236`), while `values-cnr`/`values-ckb`/`values-ndc-rZW` are invalid legacy qualifier forms that fail AAPT2 syntax (the plan itself says generated qualifiers must reject bare three-letter legacy forms, `plan:208-210`). Record those as local `syntaxValid=false` AAPT2 results and only upload locally compiling forms; otherwise the probe fixture cannot build or evidence is misattributed between local syntax failure and Play rejection.
- **Multi-tag AAB attribution algorithm:** One catalog AAB containing all canonical candidates is plausible, but the plan does not define membership ledger semantics (which tags were present in each AAB hash), how rejected-code error lists are parsed/mapped to tags, bisection/retry when Play reports only partial errors or the upload fails structurally, or known-good/known-bad controls. Define the exact deterministic algorithm and evidence schema.
- **Concrete probe tooling:** No committed fixture Android project/Gradle/AGP versions, build commands, `aapt2`/`bundletool` dump commands, or language-metadata extraction schema are specified; `bundletool` is not currently present. Incident diagnosis step 1 requires original rejected AAB/error metadata ÔÇö add operator confirmation that these artifacts/Play Console test-app access exist or record the blocker.
- **`accepted` rule loophole:** Separate observed upload acceptance from documented-rule acceptance; require probe coverage for at least every distinct failure/rule class and state when rule-based acceptance may substitute.

## P1-3. Verification plan overclaims and lacks executable mechanisms

- **125% render checks:** ┬º2.8 requires ÔÇ£125% render checks for new text/rowsÔÇØ (`plan:445-446`), but the preview harness explicitly documents ÔÇ£No HiDPI. Scale factor is 1.0ÔÇØ (`.pi/ui/README.md:96`), and `LanguageSettingsDialogUiTest.renderAndCheck` reads ambient `graphicsConfiguration.defaultTransform.scaleX` (`LanguageSettingsDialogUiTest.kt:372`), normally 1.0. Specify a separate test JVM with `-Dsun.java2d.uiScale=1.25` (and assert the actual scale), or drop the claim.
- **All-entry sweep:** Add a table-driven test over the complete committed inventory (all 271 dataset tags + catalog + existing-legacy tags) asserting every row has a display name, identity, status, qualifier or typed blocked result, and search/alias behavior. Do not rely on representative examples.
- **Existing tests to update:** Explicitly include `LocaleDisplayUtilTest`, `LanguageRecommendationRegistryTest`, `LanguageSettingsDialogTest`, `LanguageSettingsDialogUiTest`, `FilesystemResourceLayoutScannerTest`, `LanguageTagResolverTest`, `TranslateGemmaLanguageMapperTest`, and render expectations; current scanner tests assert old qualifier forms (`FilesystemResourceLayoutScannerTest.kt:49-65`).
- **Dual implementation parity:** Add parity tests between the JS static checker/registry and generated Kotlin registry (plan ┬º2.7 mentions parity but ┬º2.8 has no explicit cross-check).
- **Committed research artifacts:** Require research/checker/fixture scripts and manifests under `eval/scripts/` (per AGENTS), not hand-entered report evidence.

## P1-4. Source-hash/metadata key namespace and binding round-trip verification are missing

- Settings are per-root-parent files keyed by internal `localeTag` (`LocalizePipeSettingsStore.kt:6-15`, `:54-73`), and `SourceChangeMetadataStore` stores hashes under internal `localeTag` (`localizepipe-source-hashes.json`, `SourceChangeMetadataStore.kt:11-34`, `:72`). The plan preserves internal settings keys, yet ┬º2.5 phase `HASHES_MIGRATED` and ┬º2.4 item 6 refer to ÔÇ£old/target keysÔÇØ without saying which key can differ or move (`plan:350-353`, `380-388`).
- Current scanning derives `localeTag` from the folder qualifier (`StringsXmlScanner.kt:47-61`; `LocaleQualifierUtil.kt:6-40`), so legacy folders (`values-he`, `values-iw`, `values-b+zh+Hans`, `values-b+sr+Latn+ME`) can currently yield detected tags that differ from a stored settings row key. With bindings, the resolver must run before hash lookup; define the exact key mapping table and state that hashes keyed by preserved internal rows are never rewritten.
- Adding a top-level `folderBindings` field to the settings file also requires updating `LocalizePipeSettingsStore.parse` (`LocalizePipeSettingsStore.kt:22-23` returns default if `languages` is missing) and `serialize` (`:54-73` drops default-valued rows) with round-trip tests. The plan says ÔÇ£schema remains unchanged / additiveÔÇØ but does not call out these parser/serializer changes (`plan:315-333`).
- Add verification for before/after source-change status (`UP_TO_DATE` vs `SOURCE_CHANGED`) for legacy folders/detected aliases, not only happy-path hash migration.

## P1-5. `values-sr-rME` invariant contradicts the planÔÇÖs own ambiguity policy

Plan rule 4 says do not infer/add a script from CLDR and flag ambiguous script cases such as `sr-ME` for operator resolution (`plan:159-171`, `461-462`), but R3 step 5 hardcodes rejection of ÔÇ£`values-sr-rME`-style ambiguous fallback where script is requiredÔÇØ (`plan:208-210`). `values-sr-rME` is legal AAPT2 legacy language+region syntax; whether a script is required for `sr-ME` is explicitly not yet decided. Make R3 invariants derived from the approved registry/evidence, not hardcoded before research.

---

# P2 notes

- `plan:118-119` calls `mo` a dataset alias; it is a distinct row with IANA Preferred-Value `ro` (`routing_dataset.v3.json:34730`; `language-subtag-registry.txt:677-684`).
- ┬º0 fixes `cnr`/`cnr-Latn ÔåÆ sr-Latn-ME` before research (`plan:26-28`) while the probe fallback says rejected candidates are not canonical without operator decision (`plan:238-239`). Mark the mapping explicitly provisional pending R3/R4 evidence (or record it as an operator-approved product decision that overrides probe alternatives such as `b+cnr+Latn`).
- ÔÇ£Per-root rows/detail are the selected UI modelÔÇØ (`plan:40`) is not current behavior: `computeLanguageSettingsRows`/`buildSaveDataPerRoot` merge rows project-wide by raw `localeTag` (`LanguageSettingsDialog.kt:44-137`), and the override picker matches only exact tags (`LanguageSettingsDialog.kt:844-867`). Add this as an explicit scope/operator decision and UI test contract rather than an assumed existing foundation.
- Binding field name/shape/companion location and migration journal filename are deferred ÔÇ£until implementationÔÇØ (`plan:315-333`, `365-369`); freeze them before implementation authorization because tests and crash-recovery contracts depend on them.
- R5 count reconciliation lumps ÔÇ£user-entered fail-closed policyÔÇØ into row counts (`plan:248-249`); user-entered tags are a policy, not registry rows. State the exact row-set assertion.
- Existing `LanguageTagResolverTest.everyDatasetTagResolvesToItself` checks only 8 tags (`LanguageTagResolverTest.kt:57-61`); replace with a full 271-row sweep.
- Stale product copy in `LanguageRecommendationModels.kt:51-57` (ÔÇ£folder `values-b+cnr+Latn` is Android-only ÔÇª use `cnr` with override `cnr-Latn`ÔÇØ) must be in the implementation map/copy-fix list; plan mentions recommendations in the integration map but does not call out this stale copy.

---

# Explicit all-entry completeness check

**What the plan correctly covers:** 271 dataset tags (verified count, `routing_dataset.v3.json:126`), 3 alias rows, script/region categories, the major known groups (`cnr*`, `sr*`, `ckb`, `ndc-ZW`, `he/iw`, `id/in`, `yi/ji`, `bh`, `mo`, `tl`, `no/nb/nn`, `zh*`), current generated qualifiers, and a fail-closed policy concept.

**Actual source set the registry must reconcile (plan currently names only part of it):**
1. 271 dataset rows, including 3 `aliasOf` rows and distinct rows `mo`, `bh`, `tl`, `no`, `nb`, `nn`, `sr-ME`, `zh`, `zh-Hans`-adjacent forms.
2. Exact `Locale.getISOLanguages()` list on pinned JDK 21, including any legacy/withdrawn codes (`jw`, `sh`, `bh`, `mo` candidates) ÔÇö must be scripted, not assumed.
3. `TranslateGemmaLanguageMapper.supportedExactTags` (41 entries) + `byExactTag` special keys (`zh-SG`, `zh-HK`, `zh-MO`, `zh-Hans`, `zh-Hant`, `cnr-ME`) + base fallback behavior (`TranslateGemmaLanguageMapper.kt:9-126`).
4. `LanguageRecommendationRegistry` row tags and every `recommendedOverrideTag` value (`LanguageRecommendationModels.kt:40-135`), plus dynamic script-variant recommendations.
5. `AddLanguageDialog` common list, existing-project `existingLocaleTags`, and override-picker list (`AddLanguageDialog.kt:461-475`; `LanguageSettingsDialog.kt:790-799`).
6. Free-text override tags accepted by `LanguageSettingsDialog` (`:182`, `:532`).
7. Reverse-detected tags from existing folder qualifiers (`LocaleQualifierUtil.qualifierToLocaleTag`; `FilesystemResourceLayoutScannerTest.kt:43-65`), including `sr-Latn-ME`, `zh-Hans`, `zh-Hant-TW`, `sr-Cyrl`, `sr-Latn`, `sr-RS`.
8. Existing code alias tables and fallback: `LanguageTagResolver.LEGACY_TAGS`, `QUALIFIER_ALIASES` (`sr-me ÔåÆ cnr-latn`), base fallback.
9. Any project locale tag not in the dataset/UI catalog (e.g., `en-GB`, `de-AT`, `fr-BE`, `es-MX`, `pt-AO`, `zh-HK`, `zh-SG`, `fil`, `ro`, `bih`).

**Residual unclassified/unsafe paths:**
- Existing valid folders outside 271/catalog currently translated ÔåÆ would become read-only (P0-1).
- Shared platform group unbound canonical folder (`values-b+sr+Latn+ME`) has no unique internal row; base fallback can attach `sr` steering (P0-5).
- Play `rejected`/`unverified` and documented-rule acceptance have no product/gate truth table or override authority (P0-3).
- Per-qualifier status/evidence cannot be represented in a one-row-per-tag flat schema (P0-2).
- Legacy/deprecated/macrolanguage tags `jwÔåÆjv`, `sh`, `cnr`Ôåö`sh`, `bhÔåÆbih`, `moÔåÆro`, `no/nb/nn`, `ckb`Ôåö`ku`, `tl/fil` have no explicit researched outcomes in the plan (P1-2).
- Arbitrary user-entered tags have no concrete BCP 47/IANA validation/normalization algorithm (P0-1).
- Existing resolver/mapper alias mappings and reverse-detected folder tags are not in a committed inventory (P0-4).
- Source-hash key namespace and settings `folderBindings` parser/serializer round-trip are unverified (P1-4).
- Compose mixed-kind targets and version-gated qualifiers depend on an unresolved Compose version range (`plan:459-460`).

---

# Questions/decisions operator must answer before freezing

1. **Existing locales outside the 271/catalog:** Must projects with `values-en-rGB`, `values-de-rAT`, `values-es-rMX`, `values-pt-rAO`, etc. remain translated? Should the registry include a deterministic derivation rule for all valid BCP 47 tags, or block new creation while keeping existing validated folders operable? The current recommended fail-closed option would regress them.
2. **Release gate policy:** Should unverified/rejected Play tags fail, warn, or be explicitly overridable? Who may override (operator vs end user), where is the override recorded, and do they block Add Language creation, translation, migration, or only release preflight?
3. **Play probe authority:** Confirm Play Console draft/internal test app/package access and permission to upload probe AABs; confirm whether observed upload is required for every tag or documented rules may cover groups with probe coverage of every failure/rule class.
4. **`cnr`/`sr-ME` canonical mapping:** Confirm `cnr`/`cnr-Latn ÔåÆ sr-Latn-ME` is a fixed product decision even if `b+cnr+Latn` proves syntax/runtime/Play-accepted; decide the `sr-ME` and `sr` script/region outcomes.
5. **Deprecated/macrolanguage policy:** Decide substitution vs retained-identity policy for `bh`/`bih`, `mo`/`ro`, `jw`/`jv`, `sh`, and alias rows `iw`/`in`/`ji`; confirm internal row keys are never rewritten during folder migration.
6. **Tooling/API baseline:** Approve the exact minimum/current Android API, AAPT2/AGP/Android SDK baseline, Compose Multiplatform supported version range, and required downloads (min-API emulator image, bundletool, Compose fixture project/toolchain, network/install permissions).
7. **Migration storage & UI model:** Approve per-root Language Settings rows/detail (currently project-wide merged), binding storage location/shape (`folderBindings` in settings file vs companion), journal filename/location, and whether source-hash keys ever move.
8. **Incident evidence:** Provide or confirm availability of the original rejected AAB and exact Play error text; define the Play evidence ledger schema (app/package, version code, bundle hash, Play Console/date, policy snapshot) and the process for updating registry statuses.
9. **Reference approvals:** Approve committed `eval/reference/platform_locales/` with pinned IANA/AOSP/CLDR/Lint/Compose source URLs, dates, and SHA-256s, and confirm `eval/dataset/*`, `src/main/**`, and generated Kotlin remain untouched until explicit implementation authorization.
