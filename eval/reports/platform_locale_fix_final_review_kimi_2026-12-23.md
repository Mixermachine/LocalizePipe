## Verdict: REVISE

### 1. P1 ÔÇö Dynamic Compose candidates are release-certified without Compose evidence

`PlatformLocaleModels.kt:849-950` assigns dynamic Compose candidates `CANONICAL`/`ACCEPTED_ALTERNATE` and usually `VERIFIED_LOADS`, supported only by `general:bcp47-classifier,aapt2:qualifier-rule`. `acceptedRelease()` at `:314-326` then accepts them because Compose Play status is `NOT_APPLICABLE`.

Thus an unregistered valid tag can pass creation/readiness without pinned Compose runtime evidence. The implementation report explicitly says no Compose runtime fixture execution was performed. AAPT2 cannot supply that evidence.

**Plan evidence:** Workstream A3 requires dynamic arbitrary candidates to remain runtime/Play-unverified where evidence is absent.

**Required fix:** Mark dynamic Compose candidates runtime-unverified unless exact pinned Compose evidence exists; ensure `acceptedRelease`, Add Language, and readiness refuse them. Add arbitrary-tag tests for both Compose profiles.

### 2. P1 ÔÇö Malformed empty subtags are normalized into valid tags/folders

`PlatformLocaleModels.kt:817`, `:824`, `:982`, and `:1021-1039` discard blank components.

Examples:

- `en--US` normalizes to `en-US`, potentially inheriting its canonical/release-accepted candidate.
- `values-b+en++US` becomes syntax-valid `en-US` rather than `SYNTAX_INVALID`.

This violates complete-tag validation and the requirement to reject malformed `b+` forms rather than normalize them.

**Plan evidence:** Workstream A1 forbids invalid combinations silently normalizing to a shorter identity; B1 requires strict actual-spelling parsing.

**Required fix:** Reject leading, trailing, and consecutive separators before normalization. Add classifier, resolver, readiness, and applier regressions for empty-subtag forms.

### 3. P1 ÔÇö Blocking duplicate-folder conflicts still produce writable rows

`StringsXmlScanner.kt:105-140` computes `resolvedLocaleFiles` before adding duplicate-folder `CONFLICT` issues, then builds `operableByTag` from that unchanged list. Both conflicting folders can therefore produce translation rows.

`TranslationApplier.kt:330-391` revalidates only the selected folder and has no sibling duplicate-identity check, so it does not see the scannerÔÇÖs project-wide conflict. The workflow test at `PlatformLocaleMigrationWorkflowTest.kt:607-634` deletes the duplicate before attempting Apply, leaving the unsafe pre-repair path untested.

**Plan evidence:** Workstream F/G requires duplicate conflicts to be blocking and blocking issues to be excluded from operable rows; the implementation report explicitly claims that behavior.

**Required fix:** Recompute operable rows after duplicate identity/target detection and add applier-side sibling revalidation. Test that pre-repair Apply returns errors with zero file/hash mutations.

### 4. P1 ÔÇö ÔÇ£StrictÔÇØ settings parsing can silently drop malformed persisted data

`LocalizePipeSettingsStore.kt:363-382` converts malformed `instructions`, `instructionsProvenance`, and `instructionMode` values into absent/default values; invalid modes deliberately fall back to `OVERWRITE`. Serialization at `:183-200` then writes only the normalized representation.

For example, an object-valued `instructions` field parses as `null`; a subsequent `updateRootScope()` can rewrite the file without that data instead of failing with unchanged bytes.

**Plan evidence:** R5 and Workstream E require strict no-mutation parsing for legacy settings/hash writes.

**Required fix:** Validate every present fieldÔÇÖs JSON type and reject invalid enum values with `INVALID_STRUCTURE`. Add legacy and v2 tests proving malformed settings remain byte-identical after every writer attempt.
