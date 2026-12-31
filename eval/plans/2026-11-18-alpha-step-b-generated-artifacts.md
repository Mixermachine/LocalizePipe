---
title: "Alpha Step B — Generated artifacts"
status: draft
created: "2026-11-18T13:42:44.268Z"
type: feature
---

# Step B — Generated artifacts

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: implemented** · **Touches `src/`: additive only** · **Quota: none**

## Objective

Turn the Step A export into compiled Kotlin tables that later steps consume — with **zero behaviour change** in this step. Nothing imports them yet.

## Depends on

Step A committed. Operator authorization for `src/` was granted for generated code into `src/generated/kotlin`.

## Scope

- **B-1 Placement.** New source set: `sourceSets.main.kotlin.srcDir("src/generated/kotlin")` in `build.gradle.kts`. Hand-written code never lives there.
- **B-2 Model catalog** (`ModelCatalogGenerated.kt`, D12): four active families + `translategemma-4b` as `deprecated = true, evaluated = false`; per family `displayName`, Ollama tag, aliases, HF repo id, `storageGb`, `runtimeGb?`, `promptTemplateId`; per-provider bindings with an `evaluated` flag.
  **Assert at generation:** no deprecated family appears in `modes.specific`; every family referenced by a mode has an evaluated binding.
- **B-3 Routing table** (`LanguageRoutingGenerated.kt`): per language `tag`, `displayName`, `aliasOf`, `support` (`SUPPORTED | UNSUPPORTED_LOCAL | INDETERMINATE`, plus `SOURCE` for `en`), `bestFamily`, `minSufficientFamily`, and per family `{ score?, derivedTier, evidence, stamp }`. **`evidence` and `stamp` must both be emitted** — step D's popup renders an evaluated column and a provenance line, and the archive's Phase 2 required both.
- **B-4 Steering table** (`SteeringGenerated.kt`): the 119 supplied directives, separate file because they change on a different cadence than tiers (D6).
- **B-5 Shape constraints (review F10).**
  - No single 231-entry `listOf(...)`: chunk into objects or packed arrays; a monolithic `<clinit>` risks the 64 KB bytecode limit.
  - Header in every file: `datasetVersion`, export `contentHash`, generator name.
  - LF line endings pinned via `.gitattributes`.
  - CI: regenerate → `git diff --exit-code`.
- **B-6 Fixture test** (`LanguageRoutingTest`): assert ~10 languages against the export, including `ar` (9.06), `be` (NOT_RECOMMENDED, knockout), `hi` (27B `not measured`), `am` (INDETERMINATE), `en` (SOURCE). **`hi` tie:** 9B = 9.25 EXCELLENT is the only measured side, 27B is unmeasured, so `bestFamily` must be `index-translate-9b` — never 27B.
- **B-7 Generator script** `eval/scripts/generate_routing_kotlin.js`, deterministic, refuses to run if the export's `datasetVersion` is absent.

## Files

`build.gradle.kts` · `src/generated/kotlin/…/ModelCatalogGenerated.kt` · `…/LanguageRoutingGenerated.kt` · `…/SteeringGenerated.kt` · `src/test/kotlin/…/LanguageRoutingTest.kt` · `eval/scripts/generate_routing_kotlin.js` · `.gitattributes`

## Acceptance criteria

- [ ] `./gradlew compileKotlin compileTestKotlin` passes with the new source set.
- [ ] Regenerating produces byte-identical files.
- [ ] Generated headers carry `datasetVersion` + hash; CI check fails if they drift.
- [ ] **Authorization recorded:** the operator's `src/` approval is written into the commit message or a docs note (the archive required this; the split left it homeless).
- [ ] No production behaviour changes: no call sites modified, no UI reads the tables yet.
- [ ] `LanguageRoutingTest` passes and would fail if `ar` reverted to 8.23, or if `hi` routed to 27B.
- [ ] Every generated language exposes `evidence` **and** `stamp`; a language with 0/4 measured exposes `support = INDETERMINATE`.
- [ ] Deprecated families appear in `families` with `deprecated = true` and in **none** of the three mode family lists (verified for `smallHybrid` and `extendedHybrid`, not only `specific`).

*Note:* "the diff is reviewable" is not a criterion — the **export** is the review artifact; the Kotlin diff is machine output and is verified through its fixture test.

## Implementation record

- **Generator**: `eval/scripts/generate_routing_kotlin.js`, deterministic (no timestamps, stable ordering, LF pinned by `.gitattributes`). `--check` fails if the committed files drift from the export, which is the CI hook for the regen check.
- **Emitted**: `GeneratedTypes.kt` (data classes + `GeneratedTier` / `GeneratedEvidence` / `GeneratedSupport`), `ModelCatalogGenerated.kt` (4 active families + deprecated 4B, three mode lists, provider-reference lookup), `LanguageRoutingGenerated.kt` (231 languages, chunked 58 per private object so each `<clinit>` stays small), `SteeringGenerated.kt` (119 directives, chunked 40).
- **Generator-side assertions**: throws if a mode references an unknown family, an unevaluated family, or a deprecated family. This is what keeps the 4B out of all three mode lists mechanically rather than by review.
- **Bytecode shape**: the routing table is 582 KB of Kotlin across four chunk objects; it compiles in ~5 s and adds no runtime initialisation cost beyond the lazy `byTag` map.
- **Test**: `LanguageRoutingTest`, 15 cases, all passing. It pins `ar` 9.06 steered (would fail on the 8.23 variant), `hi` → 9B, `be` knocked out on small with 27B as sufficient, `am` INDETERMINATE, red-floor == 75 with all four families measured, 10 unstamped and 27 measured-before-rewrite cells, no `glm` cell compiled in, and 4B absent from every mode.
- **Authorization**: the operator granted full alpha scope for `src/`; recorded in the commit message.
- **Compile gate**: `gradlew compileKotlin compileTestKotlin` and the full `gradlew test` suite pass.

## Rollback

One commit: revert the source-set line and delete `src/generated/kotlin`. Nothing else references it.

## Out of scope

Consumers (steps D/E), severity logic, any decision about which model is used.
