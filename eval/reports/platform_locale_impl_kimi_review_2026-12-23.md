## Verdict: REVISE

1. **P1 ÔÇö The registry certifies invalid or identity-losing tags as canonical/release-accepted.**
   - `eval/scripts/build_platform_locale_registry.js:466-483` omits `ianaObj.valid` from `invalidForPlatform`. Consequently, `eval/reference/platform_locales/registry.json:23791-23829` records `czr` as `"valid": false` while emitting `values-b+czr` as `CANONICAL`, `VERIFIED_LOADS`, and `DOCUMENTED_RULE_ACCEPTED`.
   - The generic classifier also accepts arbitrary variant text without IANA-variant validation (`PlatformLocaleModels.kt:710-728`) and then drops variants during qualifier derivation (`:770-780`). The checked-in `de-CH-1996` record likewise collapses to `values-de-rCH`/`de-CH` (`registry.json:24251-24283`) without a recorded unsupported/identity-mapping decision.
   - This violates plan ┬º1.4ÔÇÖs IANA/variant rules and ┬º2.7ÔÇÖs honest release gate.
   - **Required fix:** validate the complete tag, including variants/grandfathered constructs; fail closed where the folder cannot preserve the required identity. Regenerate artifacts, add checker invariants preventing canonical candidates for IANA-invalid/unfaithfully represented tags, and add `czr`, arbitrary-variant, and `de-CH-1996` regressions.

2. **P1 ÔÇö Folder resolution can inherit canonical syntax/runtime/Play status for a different actual folder spelling.**
   - `PlatformLocaleModels.kt:655-658` accepts malformed legacy region syntax such as `values-en-GB`.
   - More generally, `deriveCandidate()` returns the canonical candidate solely from the parsed tag (`:663-668`) without requiring its qualifier to equal the folder being resolved. Thus an unreviewed form such as Android `values-b+en+GB` can inherit `values-en-rGB`ÔÇÖs accepted status. `ResolvedLocaleFolder.acceptedRelease` then examines only that candidate (`:141-143`), so readiness can pass without a folder-specific diagnostic.
   - **Required fix:** resolve evidence for the exact folder qualifier. A parsed tagÔÇÖs canonical candidate must not be substituted for a different spelling; derive and classify the actual spelling independently, with unverified evidence remaining blocking. Add negative readiness/applier tests for `values-en-GB` and unregistered alternate `b+` spellings.

3. **P1 ÔÇö Unknown profiles fail open to guessed defaults, contrary to the accepted plan.**
   - Missing/unparseable Android metadata defaults to API 21 (`ProjectLocaleProfiles.kt:31-35`); missing/unparseable Compose metadata defaults to 1.10 (`:38-47`).
   - Onboarding additionally replaces even a detected unsupported profile with the default (`OnboardingWizard.kt:945-946`).
   - Plan ┬º1.4 explicitly requires `UNKNOWN_PROFILE` when the profile cannot be determined and says ÔÇ£Do not guess the latest profile.ÔÇØ
   - **Required fix:** return `null` for absent or unresolved metadata and remove production fallback-to-default paths. Cover empty metadata, version-catalog indirection, and unsupported Compose versions.

4. **P1 ÔÇö Cross-language bindings are accepted, enabling wrong-language translation writes.**
   - Binding validation checks only whether `localeTag` is independently valid (`PlatformLocaleModels.kt:353-372`). The subsequent platform-group mismatch branch is empty (`:443-446`). A binding such as `values-fr ÔåÆ de` therefore resolves French files as German without a blocking issue.
   - `TranslationApplier.ensureLocaleFile()` verifies syntax/issues but never checks `resolution.resolvedInternalTag` against the rowÔÇÖs preserved identity (`TranslationApplier.kt:330-362`), so stale or malicious bindings can direct translated text into the wrong language file.
   - **Required fix:** reject bindings whose identity is outside the candidateÔÇÖs platform group as `BINDING_INVALID`/`CONFLICT`, and require resolved identity to match the row before every write. Add cross-group binding and stale-row regression tests.

5. **P1 ÔÇö Legacy persistence does not consistently fail closed or associate roots unambiguously.**
   - Legacy source-hash parsing silently skips malformed locale objects and invalid hashes (`SourceChangeMetadataStore.kt:148-160`), then returns a successful v2-ready snapshot (`:99-108`). The next `updateForRoot` can therefore overwrite the file after dropping malformed/unread entries, contrary to plan ┬º2.1ÔÇÖs strict all-writer contract.
   - Legacy ambiguity detection considers only siblings named `res` and `composeResources` (`LocalizePipeSettingsStore.kt:430-435`). Two same-kind/custom-named roots sharing a parent can therefore both claim one flat v1 settings/hash file, despite the planÔÇÖs explicit same-kind isolation requirement.
   - **Required fix:** use strict legacy hash parsing with typed no-mutation failures, and associate legacy files using the complete set of eligible sibling resource roots rather than two hardcoded names. Add malformed-v1-hash and same-kind ambiguous-root no-write tests.
