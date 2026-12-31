## Verdict: REVISE

Independent read-only re-verification of the implementation against `eval/plans/2026-12-23-platform-locale-review-fixes-and-end-to-end-tests.md` and R1ÔÇôR5. Verified the earlier four Kimi blockers are substantively fixed (dynamic Compose candidates runtime-unverified; empty-subtag normalization rejected; duplicate conflicts excluded from operable rows with applier sibling revalidation; language-field strict parsing), R1 registry truth table is correct (`czr` iana-invalid, `de-CH-1996` valid/unrepresentable, `en-US-u-ca-gregory` valid/unsupported, zero unsupported/supported qualifier collisions, zero invalid canonical/accepted rows; 298 tags / 1142 groups / 1312 candidates), R2/R4 resolution and binding checks hold, R5 legacy-hash/settings strictness and shared sibling ambiguity helper are present, and the recorded suite matches (72 suites, 502 tests, 6 skipped, 0 failures/errors; frozen paths unchanged). Two material P1 defects remain.

### P1 ÔÇö Compose profile resolution misclassifies standard Kotlin Compose compiler plugin declarations as `UNKNOWN_PROFILE`

`src/main/kotlin/de/aarondietz/localizepipe/model/ProjectLocaleProfiles.kt:50`

```kotlin
Regex("""compose(?:[-_]?multiplatform)?[^\n\r]*?version\s*=?\s*["']?(\d+)\.(\d+)""")
```

The pattern matches `compose` as a substring on any line with a lowercase `version` token. A standard Compose Multiplatform build script:

```kotlin
id("org.jetbrains.kotlin.plugin.compose") version "2.0.21"
id("org.jetbrains.compose") version "1.10.0"
```

adds candidates `2.0` and `1.10`; `distinct.size != 1` makes `resolveCompose` return `null` ÔåÆ `UNKNOWN_PROFILE` for a valid supported `COMPOSE_1_10` project (also triggered by catalog Compose + direct `kotlin.plugin.compose` version or a catalog entry like `compose-ui = { module = "...", version = "1.7.0" }`). This violates plan Workstream C1 ("cover literal minSdk declarations and Compose plugin/version catalog indirection ÔÇª unresolved/ambiguous catalog values return null, never a guessed profile") by rejecting an unambiguous supported project; it blocks Add Language, migration and readiness. The existing test (`PlatformLocaleRegistryTest.kt:58-75`) only exercises bare one-line snippets and misses this.

**Required fix:** anchor the direct patterns to the actual Compose Multiplatform plugin/module identity (`org.jetbrains.compose` as a complete coordinate, or `compose[-_]?multiplatform`), excluding `kotlin.plugin.compose` and arbitrary dependency lines; add regressions for `kotlin.plugin.compose` 2.0.x + `org.jetbrains.compose` 1.10.x/1.9.x and for the catalog + direct Kotlin-compose-plugin combination.

### P1 ÔÇö Strict settings/metadata parsing still throws on wrong-typed fields and silently drops malformed `folderBindings`

- `src/main/kotlin/de/aarondietz/localizepipe/scan/LocalizePipeSettingsStore.kt:226` ÔÇö `root["schemaVersion"]?.jsonPrimitive?.intOrNull`
- `LocalizePipeSettingsStore.kt:234` ÔÇö `obj["kind"]?.jsonPrimitive?.contentOrNull`
- `LocalizePipeSettingsStore.kt:237` ÔÇö `obj["rootRelativePath"]?.jsonPrimitive?.contentOrNull`
- `LocalizePipeSettingsStore.kt:243`, `:258` ÔÇö `...["folderBindings"] as? JsonArray ?: JsonArray(emptyList())`
- `src/main/kotlin/de/aarondietz/localizepipe/scan/SourceChangeMetadataStore.kt:115` ÔÇö `rawJson_context["schemaVersion"]?.jsonPrimitive?.intOrNull`

`JsonElement.jsonPrimitive` throws (`IllegalStateException`) for a `JsonObject`/`JsonArray` (confirmed in the shipped `kotlinx-serialization-json-jvm-1.11.0` bytecode). `parseDocumentStrict`/`parseForRoot` are called from `loadForRoot` with no surrounding catch, so malformed persisted data such as `{"schemaVersion":{},"rootScopes":{}}`, or a v2 scope with `"kind":[]` / `"rootRelativePath":{}`, crashes `StringsXmlScanner.scan` / `readScopeLenient` / rescan instead of returning typed `Failure(INVALID_STRUCTURE)`. Independently, a present but wrong-typed `folderBindings` (string/object) is treated as an empty list and then dropped by `serializeDocument` on the next write. Both violate R5/Workstream E ("malformed content returns typed Failure(INVALID_STRUCTURE) ÔÇª never an Ok sanitized snapshot"; strict no-mutation parsing for legacy settings/hash writes), and the wrong-typed `folderBindings` reproduces the exact silent-drop failure mode of the prior Kimi blocker. `RootScopedPersistenceTest` covers malformed language-entry fields and corrupt/unsupported-schema JSON, but not wrong-typed discriminator/collection fields.

**Required fix:** in both strict parsers, validate every present field with safe casts (`as? JsonPrimitive`, `as? JsonArray`) and return `Failure(INVALID_STRUCTURE)` whenever a present field has the wrong type (missing `folderBindings` may default empty, but a present non-array must fail); do not drop unknown fields silently. Add byte-identical no-mutation regressions for object/array/null/string `schemaVersion`/`kind`/`rootRelativePath` and non-array `folderBindings` in legacy and v2 settings plus source-hash files, asserting no exception escapes and the scanner surfaces the persistence issue.

### Non-blocking notes

- Legacy 3-letter folders (`values-cnr`, `values-fil`, `values-ckb`, `values-bih`, `values-ndc-rZW`, `values-cnr-rME`) currently emit both blocking `SYNTAX_INVALID` (`PlatformLocaleModels.kt:669-673`) and warning `LEGACY_NEEDS_MIGRATION` (`:702-708`), so the UI's blocking-first row selector displays `SYNTAX_INVALID` as the primary code. Plan F2 #1 expects `LEGACY_NEEDS_MIGRATION` as the classification; the spurious blocker should be suppressed when an approved legacy migration mapping exists.
- `PlatformLocaleModels.kt:328-331`: `addRefusal` checks `candidate == null` before `profile(profileId) == null`, so Add Language preflight under an unknown profile returns `UNKNOWN_TAG` rather than `UNKNOWN_PROFILE` (plan C2). The direct applier path already reports `UNKNOWN_PROFILE`.
- The `refreshRoot` VFS reconciliation workaround in `PlatformLocaleMigrationWorkflowTest` is documented as an IDE test-sandbox issue (bundled Vue language-service initializer on directory events) and does not mask a production write bug in the migration/applier stack, though it bypasses the production directory-refresh path.
- Documented remaining `ANDROID_DEFAULT_PROFILE` usages (`LocaleQualifierUtil` display/path helper, `LanguageSettingsDialog` override catalog/search display helpers) are non-resolution; no default-profile fallback remains in creation/migration/apply/onboarding paths.

No files were modified by this review.
