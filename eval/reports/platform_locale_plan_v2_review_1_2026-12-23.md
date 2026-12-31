# Language steering plan review
- Observed model: deepseek-v4.1-flash (provider opencode-go)
- Observed thinking: high
- Events: 7154; tool calls: 80; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_plan_v2_review_1_2026-12-23.jsonl
---# Independent v2 Review 1 ÔÇö Exhaustive dataset and platform coverage

**Plan reviewed:** `eval/plans/2026-12-23-platform-locale-identifiers-and-android-qualifiers.md`  
**Review scope:** exhaustive 271-tag dataset and Android/platform authority coverage; read-only. No files modified.

**Verdict: revise-before-implementation (not ready for implementation authorization).**

The incident diagnosis (`values-cnr` ÔåÆ `values-b+sr+Latn+ME`) is correct, and the direction ÔÇö one central registry, separate syntax/platform/Play axes, pinned authorities, no silent rewrites ÔÇö is sound. However, the plan still **defers the exhaustive 271-tag audit**, leaves several tags/groups without any policy, and states platform-authority rules that cannot be applied reproducibly to the pinned data. The plan is not yet exhaustive enough for the scope warning it makes at the top.

---

## P0 blockers

### P0-1. The exhaustive 271-tag classification is deferred instead of being in the plan

The plan says the audit ÔÇ£will enumerate all 271 dataset tagsÔÇØ (`plan:120`), the table audit ÔÇ£will classify every dataset tagÔÇØ (`plan:137-139`), and implementation waits on ÔÇ£exact pending audit outcomes for all 271 tagsÔÇØ (`plan:378-379`). The actual table has 11 mapping rows and explicitly names only **20 of the 271 dataset tags** (`cnr`, `cnr-Latn`, `sr-ME`, `cnr-Cyrl`, `sr-Latn`, `sr-Cyrl`, `sr`, `ckb`, `ndc-ZW`, `he`, `iw`, `id`, `in`, `yi`, `ji`, `tl`, `mo`, `zh-CN`, `zh-TW`, `zh-Hant`). `zh-Hans` is named in the plan and verification (`plan:137-138`, `plan:307`) but is **not a dataset tag**; bare `zh` is a dataset tag (`routing_dataset.v3.json:58849`) and is omitted.

The remaining 251 tags have no row, status, or outcome. This is not a formatting omission: migration actions, UI hiding/blocking, and folder creation depend on these outcomes.

**Required plan change:** publish the complete 271-tag registry table as part of the plan/approval package, generated from `routing_dataset.v3.json` (271 entries, datasetVersion `dsv-95bc0487be8adf33`), with at least:

- internal row tag and dataset `aliasOf` identity;
- platform-group ID;
- canonical Android BCP 47 tag;
- canonical folder qualifier for each `ResourceKind`;
- legacy/accepted-alternate qualifiers;
- display/search aliases;
- `syntaxValid`, `platformSupported`, `playAcceptance` + reason;
- collision, migration, and effective-translation-tag preservation rule.

Remove ÔÇ£audit willÔÇØ / ÔÇ£classify before implementationÔÇØ; the static checker must fail unless every dataset tag has a complete row and no extra/orphan rows exist.

### P0-2. Platform-authority matching rules are undefined and internally inconsistent

The planÔÇÖs ÔÇ£85 of 271 dataset primary codes are absentÔÇØ (`plan:54`) is not reproducible without a stated matching rule. The AOSP snapshot contains only region/script-qualified locales (`build/tmp/aosp_locale_config.xml:24` onward; e.g. `af-NA`, not `af`). ÔÇ£AbsentÔÇØ therefore means very different things under:

- exact tag membership;
- base-language membership anywhere in the list;
- language+script membership;
- language+script+region with CLDR likely-subtag maximization.

My manual audit of all 271 tags found **83 tags whose base language never appears in the AOSP list**, plus many base-present tags whose script or region form is absent (detailed in the coverage table below). Neither 83 nor the planÔÇÖs 85 is meaningful until the matching rule is written down.

There is also a direct contradiction between canonical mapping and platform support:

- `ckb ÔåÆ b+ckb` is listed as canonical (`plan:128`), but `ckb` does not occur anywhere in `aosp_locale_config.xml`.
- `ndc-ZW ÔåÆ b+ndc+ZW` is listed as canonical (`plan:129`), but `ndc` does not occur anywhere in `aosp_locale_config.xml`.
- Yet `unsupportedForAndroid` says ÔÇ£no recognized Android mapping; creation blockedÔÇØ (`plan:147`), and the plan says unverified entries must be blocked or flagged before folder creation (`plan:56-58`, `plan:224`).

The plan never says whether `ckb` or `ndc-ZW` is canonical-but-unverified, supported, or unsupported, nor what ÔÇ£flagÔÇØ vs ÔÇ£blockÔÇØ means for creation. The same ambiguity applies to every tag absent from AOSP.

The canonicalization rule is also unspecified. Why does `ndc-ZW` become `b+ndc+ZW` rather than `b+ndc+Latn+ZW`, while `sr-ME` becomes `b+sr+Latn+ME` and `zh-CN` becomes `zh-rCN`? CLDR `likelySubtags.json` maps `ndc ÔåÆ ndc-Latn-MZ` (`likelySubtags.json:4314`), `ckb ÔåÆ ckb-Arab-IQ` (`:1232`), `zh ÔåÆ zh-Hans-CN` (`:7734`), `sr ÔåÆ sr-Cyrl-RS` (`:5725`), and has no direct entry for `cnr`, `zh-CN`, `zh-Hans`, `sr-Cyrl`, or `sr-Latn`. A direct map lookup is therefore insufficient; the CLDR maximize/minimize algorithm and the script/region insertion policy must be specified.

**Required plan change:** define exactly:

1. How AOSP `locale_config.xml` entries are normalized and matched (language-only, language+script, language+script+region; use of CLDR likely-subtags maximization/minimization).
2. When a canonical tag/qualifier adds script or region, with the `ckb`/`ndc-ZW`/`sr-ME`/`zh-CN` decisions as worked examples.
3. The truth table from `(syntaxValid, platformSupported, playAcceptance, status class)` to creation/migration/UI behavior.
4. The recomputed absent/unverified list and exact method, replacing the unreproducible ÔÇ£85ÔÇØ.

### P0-3. Concrete dataset tags are missed, deprecated, or mis-mapped against the pinned authorities

These are not edge cases; each has a measured dataset row and most have steering directives:

- **`bh`** ÔÇö dataset row (`routing_dataset.v3.json:5486`), measured steering directive (`SteeringGenerated.kt:22`), and IANA record shows **`Deprecated: 2026-06-14`, `Preferred-Value: bih`, `Scope: collection`** (`language-subtag-registry.txt:91-97`). The plan never mentions `bh`. Its current output `values-bh` is syntactically valid legacy syntax but has no AOSP anchor. It needs an explicit outcome; it cannot be silently mapped to `bho`, which is a different dataset-absent language.
- **`no` / `nb` / `nn`** ÔÇö dataset rows exist (`routing_dataset.v3.json:38187`, `:36301`, `:37899`). AOSP has `nb-NO` and `nn-NO` (`aosp_locale_config.xml:484,500`) but no `no` locale. The plan never mentions Norwegian. A new registry needs a rule for `no` (macrolanguage) vs `nb`/`nn`, and the matching rule for bare `nb`/`nn` folders.
- **`ji` / `yi`** ÔÇö the plan table says Yiddish ÔÇ£platform legacy `ji`ÔÇØ and canonical folder `ji` (`plan:133`). The pinned AOSP snapshot contains **no Yiddish locale at all** ÔÇö no `ji-*` and no `yi-*` entry (grep of `aosp_locale_config.xml` for `Yiddish`, `ji-`, `yi-` returns nothing; the only legacy code entries are `in-ID:400` and `iw-IL:406`). The Java `Locale` legacy alias is not the same authority as AOSP platform support. Under the planÔÇÖs own authority, Yiddish is unanchored/unsupported-for-Android until another source or Play evidence is pinned.
- **`mo` / `ro`** ÔÇö `mo` is IANA-deprecated 2008-11-22 ÔåÆ `ro` (`language-subtag-registry.txt:675-684`), has a distinct dataset row (`routing_dataset.v3.json:34731`) and directive (`SteeringGenerated.kt:80`). The plan leaves `mo` as ÔÇ£audit / classify before implementationÔÇØ (`plan:135`) and does not mention the existing `ro` row/collision.
- **`tl` / `fil`** ÔÇö `tl` is valid IANA Tagalog, not deprecated (`language-subtag-registry.txt:1038-1042`), has a steering directive (`SteeringGenerated.kt:129`), while AOSP supports `fil-PH` (`aosp_locale_config.xml:324`) and not `tl`. The plan leaves the ÔÇ£`tl` or `fil` policyÔÇØ open (`plan:134`).
- **`zh` and actual dataset forms** ÔÇö dataset has `zh`, `zh-CN`, `zh-Hant`, `zh-TW` (`routing_dataset.v3.json:58849,59035,59289,59473`); the plan covers `zh-CN`, `zh-TW`, `zh-Hant`, and the non-dataset `zh-Hans`, but never classifies bare `zh` or decides whether `zh` and `zh-CN` / `zh-Hant` and `zh-TW` are the same platform group.

**Required plan change:** add explicit rows/outcomes for `bh`, `no`/`nb`/`nn`, `yi`/`ji` (marking Yiddish unsupported or unverified, not automatically `ji`), `mo`/`ro`, `tl`/`fil`, and `zh`; pin the IANA registry as a checker input so deprecated/`Preferred-Value` records are mechanically detected; and never derive platform folder names from a JDK alias without a pinned Android authority.

### P0-4. Platform-equivalence/collision groups beyond `sr-Latn-ME` are not defined

The planÔÇÖs collision rules are written around `cnr`/`cnr-Latn`/`sr-ME` and say ÔÇ£collision/alias policy appliesÔÇØ for others (`plan:120-135`). But several other pairs of **distinct measured dataset rows** may collapse or overlap if the registry uses CLDR likely-subtags or platform equivalence:

- `zh` and `zh-CN` (both likely `zh-Hans-CN`); `zh-Hant` and `zh-TW` (both likely `zh-Hant-TW`).
- `sr` and `sr-Cyrl` (`sr ÔåÆ sr-Cyrl-RS` in `likelySubtags.json:5725`); `cnr-Cyrl` vs `sr-Cyrl-ME` region/script overlap.
- `sd` and `sd-Arab` (`sd ÔåÆ sd-Arab-PK`, `likelySubtags.json:5467`).
- `bm` and `bm-Latn` (`bm ÔåÆ bm-Latn-ML`, `likelySubtags.json:784`).
- `ku` and `ku-Latn` (`ku ÔåÆ ku-Latn-TR`, `likelySubtags.json:3149`).
- `tk` and `tk-Latn` (`tk ÔåÆ tk-Latn-TM`, `likelySubtags.json:6064`).
- `uz` and `uz-Latn` (`uz ÔåÆ uz-Latn-UZ`, `likelySubtags.json:6965`).
- alias pairs `he`/`iw`, `id`/`in`, `yi`/`ji` (`routing_dataset.v3.json:23954,22633,24392`), and the unresolved `tl`/`fil`, `mo`/`ro`.

These are not hypothetical duplicates: the dataset contains both rows, and steering directives differ or exist separately ÔÇö e.g. `sr-Cyrl` (`SteeringGenerated.kt:116`) vs `sr-ME` (`:117`), `zh` (`:146`) vs `zh-CN` (`:147`) vs `zh-TW` (`:148`), `tk` (`:127`) vs `tk-Latn` (`:128`), `uz` (`:134`) vs `uz-Latn` (`:136`). Existing projects can already contain both folders (e.g. `values-zh` + `values-zh-rCN`, `values-b+zh+Hant` + `values-zh-rTW`). The plan simultaneously says valid existing Chinese folders are ÔÇ£kept without forcing migrationÔÇØ and that multiple folders mapping to one platform group are conflicts (`plan:137-147`, `plan:182-194`), without defining whether these pairs are one group or role-overlapping alternates.

**Required plan change:** enumerate every platform-equivalence/overlap class across the 271 tags and define for each: canonical internal key, accepted aliases, effective-tag/override preservation, duplicate/overlap diagnostic behavior, and UI catalog grouping. Distinct measured rows must not be silently merged or have their directives dropped. Add before/after tests for each class, not only the `cnr`/`sr-ME` examples.

---

## P1 blockers

### P1-1. Verification requirement ÔÇ£every 271 tag resolves to itselfÔÇØ contradicts the dataset and existing resolver

`plan:314` requires ÔÇ£every one of the 271 dataset tags resolves to itself for dataset lookupÔÇØ. But three dataset rows are aliases: `in ÔåÆ id` (`routing_dataset.v3.json:22633`), `iw ÔåÆ he` (`:23954`), `ji ÔåÆ yi` (`:24392`). The existing `LanguageTagResolver` maps `iw ÔåÆ he`, `in ÔåÆ id`, `ji ÔåÆ yi` (`LanguageTagResolver.kt:17-20`) and also maps `sr-me ÔåÆ cnr-latn` (`:24-29`). The plan also requires existing aliases (`iw/in/ji`) under `LanguageTagResolverTest` (`plan:318-320`). These cannot all be true under one ÔÇ£resolves to itselfÔÇØ API.

**Required plan change:** distinguish raw dataset-row lookup (exact tag), catalog/display resolution (alias collapse), platform/folder resolution, and effective translation resolution. State expected results for `iw`, `in`, `ji`, `sr-ME`, and `cnr` separately under each API; do not use a single self-resolution assertion.

### P1-2. Authority pinning is incomplete

The plan names AOSP snapshot, CLDR 49 `likelySubtags`, and IANA validity, but:

- The IANA registry is **not mentioned in the pinned-data list** or static checker requirements (`plan:226-240`), even though the file is present at `build/tmp/language-subtag-registry.txt` with `File-Date: 2026-11-30` (`:1`) and contains the `bh` deprecation and all `Preferred-Value` records. Pin URL/file date/SHA and make the checker validate it.
- The AOSP snapshot currently exists only under `build/tmp/aosp_locale_config.xml` with ICU 75.1 / CLDR 45 comments (`:18-19`) but no URL, revision, or SHA recorded; the plan says those will be recorded later (`plan:227-228`). That is acceptable only if the committed reference metadata is part of the approval artifact, not deferred past approval.
- Android legacy-code authority (`LocaleFolderDetector` / Java `Locale`) is cited qualitatively but not pinned to a source/revision/JDK version; meanwhile the plan forbids JDK/ICU runtime data (`plan:228-229`). Pin the actual source or use only AOSP-pinned mappings.
- Compose policy names no pinned Compose Multiplatform version, documentation source, or fixture project; `values-cnr` acceptance in Compose is asserted without a versioned authority (`plan:211-220`). Pin the Compose version/rules and add the fixture before freezing.

### P1-3. Static checker and future user-added locales are under-specified

The checker is described as classifying ÔÇ£all dataset tagsÔÇØ (`plan:231-236`), but the UI offers many more tags: `AddLanguageDialog` combines `Locale.getISOLanguages()`, Gemma tags, recommendation tags, and existing folder tags (`AddLanguageDialog.kt:456-475`), and the scope warning explicitly includes ÔÇ£every user-entered/added localeÔÇØ (plan top scope warning). The plan defines no:

- classification/generation path for non-dataset tags;
- behavior when IANA/CLDR/AOSP disagree;
- fail-closed rule for unknown/malformed tags;
- update procedure for adding a new locale to the checked-in Kotlin table;
- checker test for duplicate platform canonical outputs beyond the named examples.

**Required plan change:** define the registry update workflow, the exact source set for catalog suggestions, and a deterministic fail-closed path for any user-entered/added tag not in the table. The checker must fail on missing/extra/deprecated/duplicate entries and verify the generated Kotlin table matches the checked-in reference data.

### P1-4. Play acceptance policy and manual verification are not sufficient for 271 tags

The plan correctly makes Play preflight the release oracle (`plan:229-230`), but leaves `playAcceptance` values (`known/safe`, `known risk/unverified`, `unsupported`, `plan:224`) without a population rule or behavior mapping. ÔÇ£Block or flag anything unverifiedÔÇØ (`plan:56-58`) does not say which action applies when a user adds an unverified locale or when an existing folder has unknown Play status. Manual verification covers only the reported app plus a few representative fixtures (`plan:343-354`), which cannot establish a status for all 271 tags or prove that other absent-from-AOSP codes (e.g. `b+ckb`, `b+ndc+ZW`, `b+pa+Arab`, `b+bh`, `b+fil/tl`, script variants) are Play-safe.

**Required plan change:** specify the allowed action for each `playAcceptance` state (block creation, warn, or migrate-only), who can mark an entry verified, and how the 271-tag tableÔÇÖs Play statuses are initially populated. Expand the AAB/preflight matrix to cover every failure class present in the dataset, not just the examples: bare 3-letter (`ckb`, `cnr`), 3-letter+region (`ndc-ZW`), 2-letter+script (`pa-Arab`, `ms-Arab`, `sr-Cyrl`), 3-letter+script (`ccp-Cakm`, `b+sr+Latn+ME`), legacy-code pairs (`he`/`iw`, `id`/`in`, `yi`/`ji`), deprecated (`bh`, `mo`), and alias/overlap pairs (`zh`/`zh-CN`, `zh-Hant`/`zh-TW`, `no`/`nb`/`nn`, `tl`/`fil`).

---

## P2 notes

- `build/tmp/aosp_locale_config.xml` and `build/tmp/language-subtag-registry.txt` are build-scratch paths. Commit pinned copies with metadata/hash under `eval/dataset/` (or the agreed checked-in reference location); do not leave the only authority in `build/tmp`.
- AOSP `locale_config.xml` contains pseudo-locales `en-XA` and `ar-XB`; decide explicitly that they are excluded from normal language catalog/classification.
- `zh-Hans` tests are testing a tag not in the dataset; add tests over all 271 dataset tags so coverage cannot silently miss tags like `zh` or `bh`.
- The planÔÇÖs `b+ndc+ZW` and `b+ckb` choices omit inferred script while `sr-ME` adds script; document the rule so future tags do not get arbitrary qualifiers.

---

## Exhaustive coverage audit (all 271 dataset tags)

**Method:** manual/source inspection of every `"tag"` entry in `eval/dataset/routing_dataset.v3.json` (lines 731ÔÇô59659), compared against `build/tmp/aosp_locale_config.xml`, `build/tmp/language-subtag-registry.txt`, `eval/dataset/cldr/likelySubtags.json`, `LocaleQualifierUtil.kt`, and `SteeringGenerated.kt`.

| Class | Count | Evidence / notes |
|---|---:|---|
| Dataset tags examined | **271** | Exactly 271 `"tag"` entries in `routing_dataset.v3.json`; matches plan count. |
| Alias dataset rows (`aliasOf`) | **3** | `in ÔåÆ id`, `iw ÔåÆ he`, `ji ÔåÆ yi` (`routing_dataset.v3.json:22633,23954,24392`). |
| Bare language tags (no script/region) | **190** | 271 ÔêÆ 69 script ÔêÆ 12 region. |
| Script-bearing tags | **69** | Includes `cnr-Cyrl`, `cnr-Latn`, all b+ forms. |
| Region-bearing tags without script | **12** | `ar-EG`, `ar-MA`, `fa-AF`, `fr-CA`, `pt-BR`, `pt-PT`, `sr-ME`, `sw-KE`, `sw-TZ`, `zh-CN`, `zh-TW`, plus 3-letter `ndc-ZW`. |
| Current generator invalid legacy syntax | **3** | `ckb` ÔåÆ `values-ckb`, `cnr` ÔåÆ `values-cnr`, `ndc-ZW` ÔåÆ `values-ndc-rZW`. All other generated forms are syntactically valid b+/legacy forms (platform acceptance separate). |
| Current modern-code/platform legacy mismatch (plan examples) | **3** | `he` (emits `values-he` vs AOSP legacy `iw-IL`), `id` (`values-id` vs `in-ID`), `yi` (`values-yi` vs planÔÇÖs claimed `ji`, but AOSP has no Yiddish entry). |
| Tags explicitly named with outcomes in plan | **20 of 271** | `cnr`, `cnr-Latn`, `sr-ME`, `cnr-Cyrl`, `sr-Latn`, `sr-Cyrl`, `sr`, `ckb`, `ndc-ZW`, `he`, `iw`, `id`, `in`, `yi`, `ji`, `tl`, `mo`, `zh-CN`, `zh-TW`, `zh-Hant`; `zh-Hans` is not in dataset. |
| Tags with no explicit plan row/outcome | **251** | Includes all tags below. |
| Base language absent from AOSP list (manual count) | **83** | List below. `he` and `id` have only legacy-code anchors (`iw-IL`, `in-ID`); `yi`/`ji` have none. |
| Script tags with base present but script absent from AOSP | **23** | List below. |
| Script tags relying on implicit default-script match | **5** | `bm-Latn`, `ku-Latn`, `mni-Beng`, `sat-Olck`, `tk-Latn` ÔÇö no explicit same-script AOSP entry; requires defined default-script inference. |
| Tags with no AOSP anchor at all | **104** | 81 base-absent tags excluding `he`/`id` + 23 script-absent tags. Includes `ckb`, `cnr*`, `ndc-*`, `bh`, `mo`, `tl`, `no`, all `yi`/`ji`, etc. |

### Residual unanchored/unsafe tags (manual audit)

**83 tags whose base language is absent from the AOSP snapshot:**
`aa, ab, ae, an, av, ay, ba, ber-Latn, ber-Tfng, bh, bi, bjn-Arab, bjn-Latn, ccp-Cakm, ccp-Latn, ch, ckb, cnr, cnr-Cyrl, cnr-Latn, co, cr, crh-Cyrl, crh-Latn, cu, dv, fj, gn, grt-Beng, grt-Latn, he, ho, hoc-Deva, hoc-Wara, ht, hz, id, ik, io, iu, iu-Cans, iu-Latn, ji, kg, kj, kr, kv, la, li, lif-Deva, lif-Limb, mh, mo, na, ndc-Latn, ndc-ZW, ng, no, nr, nv, ny, oj, pi, pi-Deva, pi-Mymr, pi-Sinh, pi-Thai, rhg-Latn, rhg-Rohg, sm, tl, tn, ts, tw, ty, unr-Beng, unr-Deva, ve, vo, wa, xsr-Deva, xsr-Tibt, yi`.
*(Of these, `he` and `id` have legacy-code anchors `iw-IL`/`in-ID`; all others have no same-language anchor, including `yi` and `ji`.)*

**23 script tags whose base language exists in AOSP but whose script does not occur for that language:**
`az-Arab, bm-Nkoo, ff-Arab, ha-Arab, kk-Arab, ku-Arab, ku-Cyrl, ku-Yezi, ky-Arab, ky-Latn, mg-Arab, mn-Mong, ms-Arab, mni-Mtei, sat-Latn, sd-Khoj, sd-Sind, so-Arab, tg-Arab, tk-Cyrl, tt-Latn, ug-Cyrl, wo-Arab`.

**5 default-script-only ambiguous tags:**
`bm-Latn, ku-Latn, mni-Beng, sat-Olck, tk-Latn`.

**Additional policy gaps among anchored tags:**
- `nb` and `nn` occur in AOSP as `nb-NO`/`nn-NO` (`:484,500`), but bare-language folder matching and their relation to `no` are not defined.
- `ro` exists alongside `mo` (`ro-MD`/`ro-RO` in AOSP `:542-543`), but the `mo`/`ro` policy is left to ÔÇ£auditÔÇØ.
- `zh`, `zh-CN`, `zh-TW`, `zh-Hant` are anchored through `zh-Hans-*`/`zh-Hant-*` entries (`aosp_locale_config.xml:648-654`), but bare `zh` and the overlap/duplicate policy for these measured rows are undefined.
- `tl` is deliberately left as `tl` or `fil` audit; `tl` has a directive (`SteeringGenerated.kt:129`) while only `fil-PH` is in AOSP (`:324`).

---

## Operator questions required before implementation freeze

1. For tags with no AOSP anchor (the 104 above) and no Play verification, should new folder creation be **blocked**, **warned/flagged**, or **allowed with risk**? The plan currently says both ÔÇ£block or flagÔÇØ (`plan:56-58`) and ÔÇ£unsupported creation blockedÔÇØ (`plan:147`) without a decision rule.
2. What is the canonical internal key for new rows in each multi-row group: `he`/`iw`, `id`/`in`, `yi`/`ji`, `zh`/`zh-CN`, `zh-Hant`/`zh-TW`, `tl`/`fil`, `mo`/`ro`, `sd`/`sd-Arab`, `bm`/`bm-Latn`, `ku`/`ku-Latn`, `tk`/`tk-Latn`, `uz`/`uz-Latn`, `sr`/`sr-Cyrl`, and `no`/`nb`/`nn`?
3. Should the catalog accept derived tags not present in the 271 dataset tags (e.g. `zh-Hans`, `fil`, arbitrary user-entered ISO codes), and if so what classification/Play policy applies to them?
4. Is there an authoritative Google Play accepted-language list, or is operator-approved AAB upload the only oracle for `playAcceptance`? How will all 271 entries be populated without 271 manual uploads?
5. Which Compose Multiplatform version/docs/fixture is authoritative for the Compose per-kind policy, and is `values-cnr` actually allowed there without Play risk?
