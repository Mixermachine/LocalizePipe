## Verdict: REVISE

R1ÔÇôR5 are each traced to their real root cause, and both review-1 P1s are structurally fixed (mandatory normalized absolute `resourceRootPath` in `LocaleIssue` + IDs + shared projector + consumer audit at plan:354-381; the split of syntax-invalid refusal vs. syntax-valid-unverified operability at plan:143-181 and C2, matching the baseline truth table). The same-basename multi-module fixtures (plan:396-405, 474-483) are the right test and are feasible (`StringsXmlScanner.kt` already has `groupKey.resourceRootPath` at every issue site). One material test-matrix defect contradicts the pinned registry.

---

## P1 blocker

### P1 ÔÇö Multi-kind/profile fixtures in F2.2 and G2.2 assert statuses that the pinned registry does not produce for Compose; B2/F2.4 `values-b+en+GB` is equally kind-unspecific

**Plan evidence:**
- `eval/plans/2026-12-23-platform-locale-review-fixes-and-end-to-end-tests.md:393-395` (F2.2): both roots "have `values-cnr`; each warning has ... canonical target (Android `values-b+sr+Latn+ME`, Compose `values-b+cnr+Latn` when profile Compose 1.9/1.10)". Also `:397-398` (same-basename fixture "both with `values-cnr`") and `:476-481` (G2.2 "Android/Compose variant as another case", "root B still legacy warning").
- `:168-176` (B2) and `:411-413` (F2.4): `values-b+en+GB` called "unregistered"/"syntax-valid unverified ... never inherit `values-en-rGB`'s canonical acceptance", with no kind stated.

**Registry reality (`eval/reference/platform_locales/registry.json`):**
- Tag `cnr`, `COMPOSE_RESOURCES/COMPOSE_1_10`: `values-cnr` = `ACCEPTED_ALTERNATE`, `VERIFIED_LOADS`, `NOT_APPLICABLE` ÔåÆ `acceptedRelease == true` (`PlatformLocaleModels.kt:247-259`), and `addCandidateIssues` emits **no issue at all** (plan:537-580 of source). So F2.2's "each warning" and G2.2's "root B still legacy warning" are false for Compose 1.10; `values-cnr` is the G2.5 accepted-alternate clean case, not a legacy case.
- Tag `cnr`, `COMPOSE_RESOURCES/COMPOSE_1_9`: `values-cnr` = `ACCEPTED_ALTERNATE`, `RUNTIME_UNVERIFIED`; its canonical target `values-b+cnr+Latn` is also `RUNTIME_UNVERIFIED`, so a Compose-1.9 `values-cnr` migration is not "migratable to working state" either (`addRefusal` blocks on `RUNTIME_UNVERIFIED`).
- Tag `en-GB`: on `COMPOSE_RESOURCES` the registered **canonical** is literally `values-b+en+GB` (`VERIFIED_LOADS`, `NOT_APPLICABLE` on 1.10 ÔåÆ `acceptedRelease == true`; the repo test at `PlatformLocaleRegistryTest.kt:40` already asserts `values-b+en+GB` for Compose). It is unregistered/unverified only for `ANDROID_RES` (where canonical is `values-en-rGB`).

**Why it is material:** these are mandatory operator-requested tests for "correct assignment across kind/profile" and "migration to working state". Implemented literally they either fail, or push the implementer to add an unverified/warning/refusal rule that the baseline forbids and that regresses Compose `values-b+en+GB` / `values-cnr`.

**Required fix (plan text):**
1. Scope every F2.2/G2.2/B2/F2.4 fixture and expectation by explicit `(kind, profile)`.
2. For the Compose multi-root legacy/migration case use a tag that is actually `LEGACY_NEEDS_MIGRATION` with an accepted target on Compose (e.g. Compose 1.10 `values-en-rGB` ÔåÆ target `values-b+en+GB`, both `VERIFIED_LOADS`/`NOT_APPLICABLE`). Keep Compose 1.10 `values-cnr` explicitly as the G2.5 "accepted alternate, no warning, operable" case; do not assert a warning for it.
3. State that `values-b+en+GB`'s "unregistered/unverified, must not inherit `values-en-rGB`" assertion is `ANDROID_RES`-only (`values-b+en+GB` must not inherit `values-en-rGB`'s *Android* evidence), and add the Compose assertion that `values-b+en+GB` is the registered canonical and resolves as such.
4. Same-basename fixtures (`app/src/main/res` + `feature/src/main/res`) are fine as Android-only; drop the "Android/Compose variant" claim from G2.2 or give it its own explicit tag/profile pair.

---

## Non-blocking notes

1. **Profile in issue identity (operator requirement wording).** F2.2:394 asserts each warning has its own "kind/profile", but F1's normalized `LocaleIssue` shape (plan:354-361) carries no `profileId` and does not include one in the stable ID. Profile is currently per `(project, kind)` (`ProjectLocaleProfiles.forProject(project, kind)`), so it is derivable, but if profile assignment is to be asserted, add mandatory `profileId` to `LocaleIssue` + ID + projector, or state explicitly that profile is asserted from the fixture's `(root, kind)` and the resulting status/warning.
2. **R1 residual the A4 invariants miss.** Registry tag `en-US-u-ca-gregory` (IANA-valid, extension unsupported) stores candidate qualifier `values-en-rUS` with `UNSUPPORTED`. With B1's exact-qualifier lookup first, folder `values-en-rUS` will resolve to that `UNSUPPORTED` row forever, and A4's "duplicate canonical outputs fail" does not catch it. Add an A4 invariant that `UNSUPPORTED` records do not claim a platform qualifier that is a valid spelling for another identity (or make exact lookup prefer canonical/accepted/legacy over `UNSUPPORTED`).
3. **C1/VG scope of default-profile removal.** C1:202 names the resolver and onboarding, but `LanguageSettingsDialog.kt:227` also has `?: defaultProfile(target.originKind)`, and `PlatformLocaleModels.kt:700` defaults `classifyArbitraryTag(profileId = ANDROID_DEFAULT_PROFILE)`. Conversely the verification gate "no remaining production default-profile fallback" is overbroad: `LanguageSettingsDialog.kt:1249,1297` and `LocaleQualifierUtil.kt:71` use `ANDROID_DEFAULT_PROFILE` for catalog/display paths. Name the dialog fallback explicitly and scope the grep to resolution/creation/migration/apply paths.
4. **F2.8 test seams do not exist yet.** `LanguageSettingsDialog(322,616)` calls `controller?.migrateLocaleFolder(...)` directly with an in-UI confirm; there is no confirmer/executor seam. State that F/G will add constructor-injected confirm/executor parameters (production code change) so the "click test" scope is authorized, and keep production default to the existing dialog/controller.
5. **E1 legacy whitelist.** Current legacy flat writer emits only `description_of_file` (`SourceChangeMetadataStore.kt:27,50,62`). "only description metadata or locale tag objects" is correct; enumerate the accepted metadata key(s) and keep `schemaVersion`/`rootScopes` on the failing v2 path so malformed hybrid files stay `INVALID_STRUCTURE` with no mutation.
6. **E2 helper placement.** `SourceChangeMetadataStore` already delegates to `LocalizePipeSettingsStore.hasAmbiguousLegacyScope` (source:281,428-436); say explicitly the shared helper lives in `LocalizePipeSettingsStore` (or a new shared file listed in Workstream E) and is called by both stores, so the file list is complete.
