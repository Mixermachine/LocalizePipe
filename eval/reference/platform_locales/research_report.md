# Platform locale research report (generated)

Generated: 2026-12-23 from pinned snapshots; dataset dsv-95bc0487be8adf33; 271 dataset tags; 298 registry tags; 1142 kind/profile platform groups; 1172 canonical candidates; 102 legacy/migration candidates.

## Authorities and limits
- IANA snapshot `snapshots/language-subtag-registry.txt` validates subtags/deprecation/fields.
- AOSP `locale_config.xml` is a device UI locale list, not an app-resource allowlist.
- CLDR 49 likelySubtags is analysis-only; no automatic script insertion is performed.
- AAPT2 36.1.0 is present locally; compile-only fixture evidence is recorded in `aapt2_fixture_evidence.json` (17 representative candidates, compile exit 0; compile acceptance is neither runtime proof nor Play proof). Play operator upload probes were not run in this implementation turn (no Play Console access/operator approval). `play_evidence.json` records that blocker explicitly.
- `playStatus=DOCUMENTED_RULE_ACCEPTED` is a pinned class rule, not a claim of per-tag observed Play upload. `OBSERVED_REJECTED` is recorded for the reported `values-cnr` incident.
- Compose Multiplatform profiles are pinned as `COMPOSE_1_9` (b+ script/region limited / `RUNTIME_UNVERIFIED`) and `COMPOSE_1_10` (verified loads under pinned parser profile); play applicability is `NOT_APPLICABLE` for Compose resources (Compose resources are not Android AAB resource qualifiers in the pinned profile).

## Complete inventory reconciliation
- Dataset tags: 271; aliases: in->id, iw->he, ji->yi
- JDK Locale.getISOLanguages(): 188 (JDK Locale.getISOLanguages())
- Mapper exact: 41; mapper aliases: 6; recommendation rows: 13; override tags: 7
- Registry tags (union): 298; dataset-only set: 39

## Explicit outcomes
- `cnr`, `cnr-Latn`, `sr-ME` (ANDROID_RES): group `sr-Latn-ME`, canonical `values-b+sr+Latn+ME`; legacy `values-cnr`/`values-b+cnr+Latn`/`values-sr-rME` require migration; preserved internal keys via bindings.
- `cnr-Cyrl` (ANDROID_RES): group `sr-Cyrl-ME`, canonical `values-b+sr+Cyrl+ME`; legacy `values-b+cnr+Cyrl`. Compose group uses `values-b+cnr+Latn` / `values-b+cnr+Cyrl` with default `cnr-Latn` / `cnr-Cyrl`.
- `ckb`: canonical `values-b+ckb`; bare `values-ckb` is syntax-invalid -> migration warning.
- `ndc-ZW`: canonical `values-b+ndc+ZW`; old `values-ndc-rZW` is syntax-invalid -> migration warning.
- Hebrew `he`/`iw`: Android canonical `values-iw`; `values-he` is legacy runtime mismatch; `values-b+he` accepted alternate. Indonesian `id`/`in`: canonical `values-in`; `values-id` runtime mismatch; `values-b+id` alternate. Yiddish `yi`/`ji`: canonical `values-ji`; `values-yi` runtime mismatch; `values-b+yi` alternate. Compose keeps modern `he`/`id`/`yi` folders.
- `mo` -> `ro-rMD` (`ro-MD`); `bh` -> `b+bih`; `jw` -> `jv`; deprecated/deprecated-adjacent rows require migration and preserve internal keys.
- `no`, `nb`, `nn`, `tl`, `fil` remain distinct identities/groups (no silent merge).
- `zh`, `zh-CN`, `zh-TW`, `zh-Hans`, `zh-Hant`: distinct internal/platform identities; Chinese legacy region forms are accepted alternates where listed; search may list both scripts with deterministic ranking.
- `sr`, `sr-Latn`, `sr-Cyrl` stay distinct (`values-sr`, `values-b+sr+Latn`, `values-b+sr+Cyrl`), except `sr-ME` follows the approved `sr-Latn-ME` group mapping.

## Remaining blockers
- Operator Play probes and incident AAB/artifact diagnosis remain outstanding; all unverified/legacy forms stay flagged and release readiness blocks them unless documented class rule applies.
- Emulator runtime probes were not run; runtime statuses use pinned platform rules with evidence refs and Compose profile versioning. Any future status change must go through registry review.
