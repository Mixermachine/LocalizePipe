## Verdict: REVISE

### P1-1 ÔÇö Android arbitrary-tag exact alternate folders (`values-b+lang+region`) become permanently unrepairable once a settings row exists
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:803-816` (`bindingMatchesFolderIdentity`), `:832-841` (`bindingIdentityMatchesQualifier`), `:521-549` (`ACCEPTED_ALTERNATE` branch); `src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/LanguageSettingsDialog.kt:258` (`explicitRebindFolderBindings`), `:901` (`requestExplicitRebind`).
For a non-registry arbitrary tag with `group == null`, the binding check requires the candidate qualifier to equal `"values-" + deriveCanonicalQualifier(...)`. For existing `values-b+aa+ET` (`aa-ET`), the exact candidate has `qualifier = values-b+aa+ET` and `internalTag = aa-ET`, while Android `deriveCanonicalQualifier("aa-ET")` returns `aa-rET` (`values-aa-rET`), so the check is always false:
- with settings key `aa-ET`, resolve takes the `ACCEPTED_ALTERNATE` branch, emits blocking `UNBOUND_FOLDER`, returns `resolved = null` ÔåÆ no row/apply refused;
- manual binding `values-b+aa+ET ÔåÆ aa-ET` is rejected as `BINDING_INVALID`;
- explicit rebind rejects the same pair ÔåÆ no repair action;
- migration cannot fix it (`canonicalCandidate("aa-ET", ÔÇª)` only searches generated registry candidates ÔåÆ `NO_TARGET`).
This violates plan D1/B2/G ("existing syntax-valid dynamic spelling stays translatable; no blocking without a clear repair action; arbitrary exact mapping valid"). No test covers arbitrary Android `b+lang+region` alternates.

**Required fix:** for `group == null`, validate against the exact folder candidate resolved by `candidateForFolderQualifier`/`deriveFolderCandidateExact` (exact spelling identity correspondence), not the canonical-derived qualifier; add regressions for `values-b+aa+ET` with a settings row and with a manual binding (resolve, rebind, apply, rescan).

---

### P1-2 ÔÇö Unknown-profile resolution discards folder bindings, losing preserved identity and writing hashes under a guessed key
**Evidence:** `src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleModels.kt:407-434` (unknown-profile branch returns `binding = null`), `:661-675` (`resolveUnscopedInternal` consults only `settings.languages`); `src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt:381-393` (binding check is dead because `resolution.binding` is always null).
A binding may be the only identity record (`LocalizePipeSettings.folderBindings`: allowed without a language row). For existing `values-b+sr+Latn+ME` bound to `cnr` with no `languages["cnr"]` row under an unresolved profile:
- `resolveUnscopedInternal` returns parsed tag `sr-Latn-ME` instead of the bound preserved identity `cnr`;
- scanner emits a row whose `localeTag` is `sr-Latn-ME`;
- `TranslationApplier.apply` updates source-hash metadata under `sr-Latn-ME` (`TranslationApplier.kt:82-99`), not the preserved `cnr` scope;
- a conflicting binding (e.g. `ÔåÆ de`) is ignored entirely because the applier binding check never triggers.
This violates plan C2/G2.6 ("source-hash update uses the file's real root/identity scope, not a guessed/default profile") and D2/R4 ("binding identity where present"). The unknown-profile test (`PlatformLocaleMigrationWorkflowTest.kt:554-593`) only covers a folder that also has a `languages["cnr"]` row.

**Required fix:** in the unknown-profile branch, match exact-qualifier bindings (including duplicate-binding conflicts), surface the binding in `ResolvedLocaleFolder`, prefer a unique matching binding's `localeTag` as preserved identity when its platform tag agrees with the parsed folder tag, and refuse binding/identity conflicts in the applier; add unknown-profile regressions for binding-only identity and cross-identity binding asserting the preserved hash key and refusal.
