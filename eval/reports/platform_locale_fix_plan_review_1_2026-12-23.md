# Verdict: REVISE

Two material P1 blockers. The plan is otherwise well-targeted: R1ÔÇôR5 are addressed at their stated root causes with real file targets that exist, seams are plausible (`ProjectLocaleProfiles`, `StringsXmlScanner`, `LocaleMigrationEngine.preview/migrate/recover`, `SourceChangeMetadataStore`, `LanguageSettingsDialog`), and the baseline truth table is respected in Workstreams C and D.

---

## P1 blockers

### P1-A ÔÇö Root identity in issues/UI is basename-only; F1 leaves absolute root path "optional", so cross-root leakage remains and is not tested

**Plan evidence:** `eval/plans/...review-fixes...md:329` (`rootRelativePath`, `kind`, plus **optional** resource-root path/scope key), `:338` (projector matching "only same root + kind + row identity/qualifier"), `:359` / `:433` (fixtures: two custom sibling roots `res-a`/`res-b`, Android vs Compose).

**Code reality:** `LocalizePipeSettingsStore.rootRelativePath` returns only the last path segment (`LocalizePipeSettingsStore.kt:212-215`: `substringAfterLast('/')`). `LocaleIssue` has no absolute/project-relative root field (`PlatformLocaleModels.kt:99-112`). Issue IDs are built from that basename (`StringsXmlScanner.kt:102`, `:298`), and the UI row matcher uses the same basename (`LanguageSettingsDialog.kt:951-959`, `:842-844`) even though rows already carry the absolute `rootResourceRootPath` (`LanguageSettingsDialog.kt:300-306`).

Consequences for the common multi-module layout `app/src/main/res` + `feature/src/main/res`:
- both roots produce identical `rootRelativePath="res"`, same `kind`, same issue `id`, so the planned "deduped root-scoped" warning count collapses one root's legacy warning;
- the planned projector (same root + kind + identity) matches both modules' rows to the first issue; migrate/rebind enablement and detail text can point at the other root's folder (`resolveIssueRootPath` then targets the row's root with the other root's qualifier ÔåÆ `SOURCE_MISSING`/wrong diagnostic);
- every planned F2/G2 multi-root fixture uses distinct basenames (`res-a`/`res-b`, `res` vs `composeResources`), so the tests pass while the leak persists.

**Required fix:** make the absolute (or project-relative) resource-root path mandatory on `LocaleIssue`, include it in the stable issue ID, and require the shared projector to match on it (basename never sufficient); enumerate every consumer that matches by `rootRelativePath` (e.g. `LocalizePipeToolWindowController.kt:1120`, `LanguageSettingsDialog.kt:585,844,1006`). Add a F2/G2 fixture with two **same-basename** roots in different modules (`app/src/main/res` + `feature/src/main/res`) that both carry `values-cnr`, asserting distinct issue IDs, distinct assignment, independent migration, and no cross-root row action.

### P1-B ÔÇö B2 demands applier refusal for `values-b+en+GB`, contradicting the accepted truth table and regressing all dynamic arbitrary-tag folders

**Plan evidence:** `:164` ("both in resolver and scanner/readiness/applier refusal tests" for `values-en-GB` and `values-b+en+GB`), `:169-170` ("translation applier refuses to create/apply to an invalid/unverified spelling").

**Baseline conflict:** accepted plan `eval/plans/2026-12-23-platform-locale-research-and-migration.md:681` ÔÇö `verifiedLoads + playStatus=unverified` ÔåÆ Existing folder: "Keep fully operable/translated; warning; never report verified". `values-b+en+GB` is BCP47-valid b+ syntax, not a malformed spelling; only its acceptance/evidence is unverified. Every dynamic arbitrary-tag candidate is generated with `playStatus=UNVERIFIED` by construction (`PlatformLocaleModels.kt:678-696`), and `TranslationApplier.ensureLocaleFile` deliberately allows `PLAY_UNVERIFIED`/`RUNTIME_UNVERIFIED` (`TranslationApplier.kt:348-360`). Implementing B2 literally (adding unverified statuses to the applier's blocking set) makes every existing arbitrary-valid-tag folder (`values-b+aa`, `values-b+en+GB`, ÔÇª) non-translatable ÔÇö a regression the Kimi review never asked for and the baseline forbids.

**Required fix:** split the statements. Applier refusal applies only to identity/syntax-invalid or wrong-spelling folders (`values-en-GB` ÔåÆ `SYNTAX_INVALID`; canonical target substitution never accepted). For syntax-valid but unverified dynamic spellings (`values-b+en+GB`), keep existing-folder translation operable with a warning (readiness/new-creation may remain blocking), exactly as C2/G2.6 already specify for other unverified-but-valid cases. Add the corresponding "existing unverified dynamic folder still applies" regression.

---

## Non-blocking notes

1. **A1 pinned file path:** the plan's file list (`eval/reference/platform_locales/{registry.json,...}`) omits `snapshots/language-subtag-registry.txt`, which is where the IANA file actually lives (`build_platform_locale_registry.js:250`). Add the snapshot path and require its hash to remain unchanged.
2. **D1 alias strictness:** `internalAliases` is an array and does contain `cnr-Latn`, so the stated examples hold ÔÇö but D1/D3/G2.3 should include a regression pass over existing binding fixtures to prove no previously valid preserved key becomes `BINDING_INVALID`, and should state how keys outside the alias set are handled (explicit rebind only, not silent block of an operable row).
3. **C2/G2.6 UI apply state:** the plan specifies applier behavior for unknown-profile existing rows, but not the Language Settings/Tool Window apply button state and hash update under tracking. Specify that apply remains enabled and source-hash update uses the file's root/identity while profile is unresolved.
4. **G coverage gaps:** duplicate-folders conflict and stale-row-after-rebind are only unit-tested (F2.6, D3); consider one working-state scenario each in G (resolve duplicate ÔåÆ migrate ÔåÆ translate; scan rows before rebind ÔåÆ apply refused ÔåÆ correct rebind ÔåÆ apply succeeds).
5. **C1 known limitation:** `collectGradleText` (depth Ôëñ 3, no `buildSrc`/`build-logic`) will make fail-closed profiles resolve `null` on many convention-plugin projects. That is consistent with the baseline, but the implementation report should record it explicitly as an accepted detection limitation rather than a defect.
6. **Verification gate addition:** after adding the root path to `LocaleIssue`, require a grep check that no UI/presenter still matches issues by `rootRelativePath` alone.
