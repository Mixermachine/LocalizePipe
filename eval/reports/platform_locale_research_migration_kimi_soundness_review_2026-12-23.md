# Language steering plan review
- Observed model: kimi-k3.1-pro (provider opencode-go)
- Observed thinking: high
- Events: 1630; tool calls: 24; event types: agent_end, agent_settled, agent_start, message_end, message_start, message_update, session, tool_execution_end, tool_execution_start, turn_end, turn_start
- Raw JSONL: C:\git\LocalizePipe-2026-10-29\eval\reports\platform_locale_research_migration_kimi_soundness_review_2026-12-23.jsonl
---# Independent soundness review

**Plan:** `eval/plans/2026-12-23-platform-locale-research-and-migration.md`  
**Verdict:** **REVISE BEFORE FREEZING OR IMPLEMENTATION**

The revision resolves most earlier findings: internal identities are preserved, arbitrary existing valid locales remain operable, statuses are candidate-oriented, settings writers are enumerated, migration has one-step-ahead recovery, and the release truth table is substantially clearer.

However, several remaining contradictions prevent the registry, persistence, and migration contracts from being implemented safely. This review was read-only; no files were changed.

## P0 blockers

### 1. Registry identity and status selection are not executable across kind/profile

Sections ┬º1.4, ┬º2.2, and ┬º2.7 do not share a workable identity model:

- Each tag has one `platformGroup` and one `defaultInternalTag`, but candidates vary by Android/Compose kind and profile.
- ┬º2.6 requires canonical initial settings **per kind**, which the single default cannot represent.
- The fixed Android mapping `cnr-Latn ÔåÆ sr-Latn-ME` does not establish the Compose group or canonical identity. Compose behavior is explicitly version-dependent.
- A candidate contains an **array of profiles** but only one `syntaxValid`, `runtimeStatus`, `policyClass`, and `playStatus`. It therefore cannot represent ÔÇ£rejected by old Compose, loads in new Compose.ÔÇØ
- `ProjectLocaleResolver` receives no Android API/minSdk or Compose version, although canonical selection is specified per `(kind, profile)`. Add Language and readiness have the same missing input.
- `acceptedRelease` unconditionally requires Play acceptance. Play evidence is defined for Android AAB metadata, while Compose resources may target non-Android platforms. There is no `notApplicable` Play state or target-specific gate.

**Required correction:**

- Introduce stable platform-group identities keyed at least by kind, with explicit internal-tag mappings and defaults per kind.
- Make candidate statuses exact per profile, or store per-profile status records.
- Pass the applicable Android/Compose profile into resolution, Add Language, migration, and readiness. Define fail-closed behavior when the project profile cannot be determined or lies outside tested profiles.
- Make the truth table kind/target/profile-aware. Separate Android-AAB Play readiness from Compose runtime readiness and non-Android releases.

### 2. Per-root settings and hashes still cannot be persisted for roots sharing a parent

The plan explicitly supports multiple resource roots sharing one settings parent, but only bindings receive a `rootRelativePath`.

Current storage remains flat:

- `LocalizePipeSettingsStore.settingsFilePath()` places one settings file in the resource rootÔÇÖs parent.
- `LocalizePipeSettings.languages` is keyed only by `localeTag`.
- `SourceChangeMetadataStore` uses the same parent convention, and `SourceChangeMetadata.localeHashes` is also keyed only by `localeTag`.

Consequently, two roots sharing a parent cannot retain different settings or source hashes for the same internal locale. Updates/removals in one root can affect the other. This contradicts the required `(rootRelativePath, kind, internalLocaleTag)` identity and the mixed-root preservation tests.

**Required correction:** freeze a root-scoped persisted representation for both language settings and source hashes, or use genuinely root-specific files. Include legacy-file association, ambiguity/conflict handling, round-trip behavior, and concurrent read-modify-write locking across **all** settings writersÔÇönot only migration operations.

### 3. Fail-closed parsing is limited to migration, so ordinary writers can still destroy bindings

┬º2.1 requires every writer to preserve bindings, but malformed settings are fail-closed only ÔÇ£for migration.ÔÇØ

Currently `LocalizePipeSettingsStore.parse()` returns empty settings for malformed JSON or a missing/invalid `languages` object. Onboarding, Language Settings, or initial-settings writes can therefore turn an unreadable file into empty settings and overwrite it, losing bindings and rows outside the migration path.

**Required correction:** introduce a strict parse/read result for every write path. Any writer must abort without mutation on malformed, unreadable, unsupported-version, or ambiguous settings. Lenient empty-default parsing may remain only for non-writing display paths where it cannot subsequently authorize a write.

### 4. Binding validation excludes the arbitrary-tag policy

The binding rule permits `localeTag` only when it belongs to the bounded registry/catalog or already has a `languages` entry.

An arbitrary valid project tag handled by the generic classifier may have default settings and therefore no persisted row. Once research supplies an accepted migration target for that tag, its required binding is still invalid.

**Required correction:** allow bindings to reference internal tags validated through the generic classifier and selected explicitly from the source/resolution flow. Default settings absence must be permitted uniformly for bounded and arbitrary valid identities.

### 5. Accepted-alternate rebinding requires data that the binding does not contain

┬º2.1 permits a manual rename between accepted alternates to resolve by `platformTag` when the binding matches the ÔÇ£expected folder fingerprint/provenance.ÔÇØ

The frozen binding contains no folder fingerprint or durable provenance payload. `originOperationId` cannot supply it after the migration journal is removed. The stored `qualifier` also describes the old folder, not the renamed one.

**Required correction:** either:

- store and validate a durable folder fingerprint/provenance record and define its update rules; or
- treat qualifier-changing manual renames as stale/unbound and require explicit rebinding.

Also add the missing binding/settings schema version: the text refers to version-dependent unknown-field handling, but the frozen binding schema has no version field.

## P1 issues to fold into the same revision

1. **Incomplete status vocabulary and cross-reference**
   - `bcp47Status` combines overlapping concepts: a tag can be valid, deprecated, and an alias simultaneously. Define precedence or separate axes.
   - Warning UX mentions ÔÇ£documented invalid policy,ÔÇØ but `playStatus` has no documented-rejected value or corresponding evidence field.
   - ┬º1.4 refers to the unverified policy in ÔÇ£┬º1.10,ÔÇØ which does not exist; presumably ┬º2.7 is intended.

2. **Discovery remains under-specified**
   Current scanning ignores locale groups without a base `values/strings.xml`, and discovery is based only on files named `strings.xml`. The readiness contract must either discover and diagnose such locale folders independently or explicitly record this limitation. Otherwise some broken folders never receive the promised warning.

3. **Stale recommendation copy needs an explicit requirement**
   `LanguageRecommendationModels.kt` still says `cnr` is compatible with both platforms and recommends `values-b+cnr+Latn`. Naming the file in the integration map is insufficient. Require removal/replacement of platform guidance contradicted by the approved registry, with regression tests.

4. **Catalog/UI verification was excessively condensed**
   Restore concrete display/search expectations for the Montenegrin and Chinese alias groups, an executable Add Language UI seam, and tests proving search/confirmation cannot silently select a different internal translation identity. Add refusal-before-write tests at the actual UI entry point, not only the applier.

5. **Post-mutation integration**
   Specify VFS refresh/rescan behavior after journal recovery and completed migration, and require all writers sharing a settings parent to participate in the same concurrency/optimistic-fingerprint protocol.

## Approval condition

Do not authorize production implementation or freeze `registry.schema.json`/the binding schema yet. Revise the five P0 contracts first, then conduct a targeted soundness pass over those changes. Research implementation and production implementation must remain separately gated on the approved evidence artifacts and explicit operator authorization.
