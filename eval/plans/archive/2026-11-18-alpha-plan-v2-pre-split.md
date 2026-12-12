---
title: "Alpha: Empirical Routing Modes & Supplied Per-Language Steering"
status: draft
created: "2026-11-18T12:58:25.464Z"
type: feature
---

# Alpha: Empirical Routing Modes & Supplied Per-Language Steering

**Status: draft, amended 2026-11-18 after gate review.**
Gate verdict on the previous revision: **reject** (reviewer `opencode-go/deepseek-v4.1-flash:max`). Findings F1–F12 are folded in below; F1, F2, F3, F5 were the blockers. Nothing in `src/` has been touched.

## Objective

Carry the empirical evaluation state into the plugin as **generated, compiled Kotlin**: three routing modes, a supplied steering directive per language, a per-language capability indicator with severity, and a read-only capability popup — all driven by one committed export.

## Non-goals

- No per-language model pinning.
- No cloud routing; `HUGGING_FACE` stays functional but is never recommended (zero evaluation coverage).
- No re-evaluation of `translategemma:4b`; deprecated per D8.
- No automatic model download.
- No hard blocking on quality (RED is warn-and-proceed, D5).
- No lint enforcement on user-edited steering text in this alpha.
- No rewrite of the 119 shipped directives to satisfy `AGENTS.md` #4 (see Open Decision O1).

---

## Locked decisions (revised)

| # | Decision |
| :--- | :--- |
| D1 | Three modes: **Specific model only**, **Small hybrid** (12B/9B only, never escalates), **Extended hybrid** (all four, measured-best). Small hybrid is default/recommended. |
| D2 | Modes resolve to **measured-best within their allowed set**. From the corrected export: of 230 non-source languages, **104** have a small model as measured best, **111** a heavy model, **15** have no measurement at all. |
| D3 | Small hybrid never escalates to a heavy model — it is a hardware promise. |
| **D4 (revised)** | Severity is keyed on **(mode, effectiveModel)** and computed post-knockout, not on the mode's best option. Six states: **none** (≥ GOOD, nothing better available), **hint** (≥ GOOD, a better option exists in this mode — reachable only where the effective model is not the mode's best, e.g. installed-model preference or Specific mode), **warn** (ACCEPTABLE), **red-upgrade** (< ACCEPTABLE but another model inside the *same* mode reaches ≥ ACCEPTABLE — e.g. not installed), **red-mode-capped** (< ACCEPTABLE in this mode, another mode reaches ≥ ACCEPTABLE — message: "Extended hybrid reaches X"), **red-floor** (no mode reaches ACCEPTABLE). Every RED carries `cause = score │ knockout` plus the knockout reason string. **Seventh state: `not measured`** — at least one family required by the decision has no shipped-configuration measurement; it must never render as a quality verdict, and `red-floor` may only fire when all four families are measured and all are < ACCEPTABLE. |
| D5 | RED is warn-and-proceed: translation runs, indicator stays visible. |
| **D6 (corrected)** | Supplied steering = the committed measured directive where one exists (119 tags). Empty where **no directive was ever measured** (112 tags). The earlier claim "empty won for `zh`, `gu`, `bn`, `mr`" was unsupported — those four were measured *with* their directives and keep them. An empty-arm comparison for them is a separate future experiment, not an alpha input. |
| D7 | Single source of truth = generated Kotlin, compiled in. No runtime JSON parsing. Dashboard derives from the same committed export. |
| D8 | `translategemma:4b` removed from selector, Ollama defaults **and** HF defaults (`google/translategemma-4b-it` → `-12b-it`); retained as legacy parse + `evaluated = false`. Auto-migration via the existing legacy sentinel; manual selections are never silently changed. |
| **D9 (revised)** | Honest floor is **per mode, not per model**: feasibility = the mode's concurrent resident footprint, which includes `index-translate-9b` (measured-best for 76 languages). A machine that can run 9B but not 12B must be able to use Specific-9B. `recommendedSize()` (single-model advice) is a separate concern from mode feasibility. |
| D10 | When the selected mode is infeasible, translation is blocked until the user explicitly chooses a model or mode. No silent fallback. |
| **D11 (revised)** | `cloud_only` = no local model reaches ACCEPTABLE **after knockout rules**. Four entries carry real scores ≥ 6.0 in the **baseline (unsteered) run only** — `ms-Arab` 8.5, `pa-Arab` 7.89, `ji` 7.12, `sd-Deva` 6.63; their steered runs are 5.98 and 5.22 respectively, so they are **not** evidence under the shipped-configuration rule and stay `UNSUPPORTED_LOCAL` with the knockout reason shown. The ten genuine 1.0 entries (`aa`, `ab`, `av`, `ch`, `grt-Latn`, `hoc-Wara`, `ii`, `kv`, `mni-Mtei`, `vo`) are real evaluations — do not "fix" them. |
| D12 | Model identity = `familyId` + `displayName` + per-provider bindings with an `evaluated` flag; scores attach to a binding/artifact, never to the family name. |
| D13 | Dataset basis = **mixed generation with per-cell stamps** and an explicit `not evaluated` state. |
| D14 | `ar` = restored 65-word control text, byte-identical to the pre-run snapshot (done). |
| **D15 (new)** | Tie-break for equal scores: **among families whose shipped-configuration measurement is ≥ ACCEPTABLE**, smaller footprint, then lexical `familyId`. Applies in one place only (the exporter). The previously cited `hi` tie (9B = 27B = 9.25) used a **27B baseline run**; `hi`/27B has no steered measurement, so the tie is not live evidence. |
| **D16 (new)** | Scores are **harness-measured**, not IDE-measured: the production prompt (`LocalAiTranslationService.kt:530-556`) differs from the harness templates. Every cell carries `promptTemplateId`; the popup states the caveat. |
| **D17 (new)** | Steering provenance is a **stored enum** (`SUPPLIED@datasetVersion` / `CUSTOM`), not string equality. |
| **D18 (new, O1)** | The four negative-priming directives (`ar`, `cnr-Cyrl`, `tk-Latn`, `crh-Latn`) are **grandfathered** via a tracked allowlist with a documented `AGENTS.md` #4 exception. The generator invariant becomes "no *new* negative priming": the assert fails for any directive outside the allowlist. No rewrite, no re-measurement. |
| **D19 (new, O2)** | The production prompt is **aligned to the harness templates now**, so measured scores describe what the plugin actually sends. Landed as a Phase 3 work item with the sample re-measurement gate before the alpha ships. |

## Assumptions

- **A1 (replaced)** — Provenance requires a stored field because `LocalizePipeSettingsStore` coerces `""` → null on parse and omits null on serialize, and because `AddLanguageDialog` copies the text into the repo (copy-on-add), after which string equality cannot distinguish supplied from edited.
- **A2** Alpha ships all 231 languages; unsupported ones are grouped/filterable, not omitted.
- **A3** The popup is read-only; "change" navigates to the global mode selector.
- **A4** Tier boundaries: `EXCELLENT ≥ 9.0`, `GOOD ≥ 7.5`, `ACCEPTABLE ≥ 6.0`; knockouts `script_fidelity < 9.0` or `placeholder_markup_integrity < 7.0` force `NOT_RECOMMENDED` — **derived by one function** (F2), never taken from the judge's stored `tier`.

---

## Phase 0 — Data contract (blocking; replaces the earlier "resolved")

Acceptance criteria are per ticket; Phase 1 may not start until P0-1…P0-5 are closed.

- **P0-1 Export stamps (F1).** Extend `eval/scripts/generate_dashboard.js` to emit, per (language, model) cell: `stamp` (run id + timestamp), `sourceRun` (`base|steered|remediated|elevated|salvage`), `evaluated`, `promptTemplateId`, `knockoutReason`, `subScores`. Plus a top-level `datasetVersion` and export SHA-256.
  *Accept:* regenerating twice is byte-identical; `datasetVersion` present; every cell has `stamp` + `evaluated`.
- **P0-2 Tier derivation (F2).** One `deriveTier(score, subScores, knockout)` in the exporter; publish `storedTier` and `derivedTier`; commit the discrepancy diff for sign-off. Current count: **27 cells**.
  *Accept:* zero cells where `derivedTier` contradicts A4 boundaries; every mismatch enumerated in the committed report.
- **P0-3 Selection precedence (F1/F4).** Mechanical rule, not timestamps: `steered` is the only eligible non-base source for directive tags; `base` is eligible only for tags that ship **no** directive; `remediated`, `salvage`, `elevation`, `elevated`, `absteer` are **variant arms, audited but never selected**.  
  *Accept:* the exporter reports **220** cells not measured under the shipped configuration and **48** cells where a discarded variant would have outranked the selected run; both lists are in the committed report.
- **P0-4 Prompt parity (F4/D16).** Record `promptTemplateId` per cell and add the caveat to the popup. Decide whether aligning the production prompt to the harness templates is a follow-up (Open Decision O2).
- **P0-5 Correct the two false claims.** The 16 "not evaluated" tags are measured GOOD languages (`fr` 8.90, `su` 8.88, …) → `evaluated = true` with their scores. `zh`/`gu`/`bn`/`mr` keep their committed directives (D6).
  *Accept:* no language marked `not evaluated` has a score.
- **P0-6 Commit the export.** `dashboard_data.json` and `custom_steering_instructions.json` are currently uncommitted working-tree files; the "single source of truth" must be tracked before anything reads it.
- **P0-7 Source tag.** Suppress severity for the **configured** source tag (`sourceLocaleTag`, default `en`), not the hardcoded `en`.
- **P0-8 Directive lint allowlist (D18).** Record the four grandfathered directives in a committed allowlist consumed by the generator; the invariant asserts only that no *new* directive outside the allowlist contains negative priming.
- **P0-9 Quota constraint (2026-11-18).** The judge layer has **no remaining Gemini quota**, so no further measurement is possible. Under the shipped-configuration rule **220 cells** are unmeasured, with per-family coverage `12B 196/231`, `9B 216/231`, `27B 146/231`, `35B 146/231`. Consequence: **Small hybrid is complete for 195/231 languages** (both small models measured); **Extended hybrid is complete for 145/231**. Everything else must render `not measured` — never a fabricated tier, and never `red-floor`.

## Phase 0.5 — Authorization & placement (F12)

- Operator authorization for `src/` changes is required **here**, before any Kotlin is written — not at Phase 6.
- Decide generated-source placement: a dedicated `src/generated/kotlin` source set (declared in `build.gradle.kts`, none today) vs. hand-placed files under `src/main/kotlin`.

## Phase 1 — Model catalog (generated)

`ModelCatalogGenerated.kt`: four families, `displayName`, Ollama tag, HF repo id (or null), `evaluated` per binding, footprint GB, `deprecated` flag for 4B.
*Assert at generation:* every family referenced by a mode has an evaluated binding; no 4B in any default.

## Phase 2 — Routing table (generated)

`LanguageRoutingGenerated.kt` per language: `tag`, `displayName`, per-family `derivedTier` + score, `evaluated`, `stamp`, `support` (`SUPPORTED | UPGRADE_REQUIRED | UNSUPPORTED_LOCAL`), `minSufficientFamily`, and the resolved tie-break owner (D15).

Shape constraints (F10):

- Split files by change cadence: catalog, routing/tiers, and `SteeringGenerated.kt` (119 directives, ~350 chars each) separately.
- Do not emit one 231-entry `listOf(...)` — it risks the 64 KB `<clinit>` limit. Use chunked objects or packed `DoubleArray`/`ByteArray` + index.
- Header carries `datasetVersion` + export SHA-256; file pinned to LF via `.gitattributes`; CI runs regeneration then `git diff --exit-code`.
- The **export**, not the 300 KB Kotlin diff, is the review artifact; add a small `LanguageRoutingTest` asserting a fixture set of languages against the export.

## Phase 3 — Model resolution (F5/F6) — the largest missed work item

- `routingMode` persisted in `TranslationState` + one-time migration for existing `localizepipe.xml` (including `ollamaModelManuallySelected = true` users stuck on 4B).
- `InstalledModels` provider over `/api/tags` returning the **whole** set (today `OllamaModelAvailabilityChecker` checks only the current model and `isModelAvailable` is `internal`); explicit "Ollama unreachable → unknown" state that must not degrade into "nothing installed".
- `effectiveModel(mode, tag, installed): ResolvedModel?` threaded into `requestOllama` / `translateAndValidateRow`; guards at **both** entry points (`LocalizePipeSettingsConfigurable.kt:598`, `LocalizePipeToolWindowController.kt:403`).
- `ollamaModel` stops auto-defaulting to a model: "no model selected" becomes representable.
- Residency policy (F6): within a batch, sort rows by effective model (grouping) **or** set `keep_alive` per switch. 12B + 27B resident ≈ 30 GB; the mode picker's GB figure is the concurrent footprint of the mode's set, not the largest model.
- **Prompt alignment (D19/O2).** Port the harness chat templates into `LocalAiTranslationService.buildPrompt` per model family so production sends what was measured. Gate: re-measure a fixed sample — the 20 small-hybrid RED languages plus 10 EXCELLENT — and confirm no regression before the alpha ships.

## Phase 4 — Severity & surfaces

- `Severity.evaluate(mode, tag, effectiveModel)` implementing D4's six states from `derivedTier` only, with `cause` and knockout reason.
- Merge rule with the existing `RecommendationSeverity` (INFO/RECOMMENDATION/WARNING) — `cnr-Cyrl` can be both mode-capped RED and WARNING today.
- Indicator: six states; `UNSUPPORTED_LOCAL` grouped/filterable; precomputed map keyed by normalized tag, memoized per (mode, effective model), no allocation in the row renderer.
- Popup: four-model table with score, **derived** tier, footprint, `evaluated`, `promptTemplateId` caveat, knockout reason where present, and the supplied directive with its stored provenance.
- `LanguageRecommendationRegistry.recommendedInstructions` populated; **fix the dead apply path**: `LanguageSettingsDialog.kt:307-312` nests the instructions assignment inside the `recommendedOverrideTag != null` branch, so no instruction-only language can apply today.

## Phase 5 — Tags & resolution (F11)

Public `normalizeTag`, the alias map (`zh-Hans→zh-CN`, `zh-Hant→zh-TW`, `sr-ME`), a defined fallback for unknown tags (`ak`, `an`, `ay`), and severity lookup that works for Android/Compose qualifiers without a per-row scan.

## Phase 6 — Verification

- [ ] Regeneration byte-identical; CI `git diff --exit-code` passes; header carries version + SHA.
- [ ] No cell where `derivedTier` contradicts A4; the 24 historical mismatches are documented.
- [ ] Failable invariants (F12): every RED carries a cause; `red-floor` reachable only when no mode reaches ACCEPTABLE; `red-upgrade` never fires in Extended hybrid; `be` and `kr` render mode-appropriate text.
- [ ] `hi` tie resolves to 9B (smaller footprint), not 27B.
- [ ] Sub-minimum machine: no auto model, both entry points guarded, callout shows the mode footprint.
- [ ] `4B` absent from both provider defaults; a persisted manual 4B still parses and renders `not evaluated`.
- [ ] Configured source tag (`de`) shows no severity.
- [ ] Tests updated: `LanguageRecommendationRegistryTest`, `TranslateGemmaSizingGuideTest`, **`TranslationSettingsServiceTest`** (missed previously), plus new `LanguageRoutingTest` and a mode-policy test over the 20 RED small-hybrid languages.
- [ ] `src/` authorization recorded at Phase 0.5.

---

## Coverage and severity distribution — regenerate from the export

The earlier severity table (81/32/20 etc.) was computed from base-inclusive data and is **withdrawn**. Authoritative figures from `routing_dataset.json` (`dsv-2d67b1bce5280ea0`):

| Metric | Value |
| :--- | :---: |
| Cells measured under shipped config | 704 / 924 |
| Cells not measured | **220** |
| 12B / 9B / 27B / 35B coverage | 196 / 216 / 146 / 146 |
| Languages with both small models measured | **195** |
| Languages with all four measured | 145 |
| `SUPPORTED` / `UNSUPPORTED_LOCAL` / `INDETERMINATE` | 102 / 75 / 53 |
| Best family: small / heavy / none | 104 / 111 / 15 |
| stored tier ≠ derived tier | 27 |
| Discarded variant would have outranked selection | 48 |
| Negative-priming allowlist | 4 tags, frozen |

Per-mode severity counts are produced in Phase 4 by `Severity.evaluate` over this export; they are not hand-computed in the plan.

## Open decisions — resolved 2026-11-18

- **O1 — `AGENTS.md` #4 → GRANDFATHERED (D18).** The four negative-priming directives stay exactly as measured; a committed allowlist plus a "no *new* negative priming" invariant replaces the unconditional assert. `ar` (9.06) is not rewritten.
- **O2 — Prompt parity → ALIGN NOW (D19).** Production prompt moves to the harness templates in Phase 3, with a 30-language sample re-measurement as the ship gate. No permanent "harness-measured only" caveat is needed once this lands.

## Risks

| Risk | Mitigation |
| :--- | :--- |
| Codegen from inconsistent data | Phase 0 acceptance criteria gate Phase 1 |
| `derivedTier` vs stored tier drift | Single `deriveTier`; 24-cell diff signed off |
| Score shown ≠ run that measured the shipped directive | P0-3 precedence rule |
| RED misleads in Small hybrid | Six-state model with `red-mode-capped` message |
| VRAM thrash / OOM with mixed models | Phase 3 residency policy + mode footprint |
| Generated file unreviewable / stale | Export as review artifact; CI regen + `git diff --exit-code` |
| Users lose supplied directives after dataset changes | D17 stored provenance enum |
| `ar` shipped on a knockout-associated directive | **Fixed in exporter v2** — `ar/12b` now selects the steered 9.06 EXCELLENT run, not the 8.23 Arm-B variant. Residual risk: the 8.23 run stays in the audit trail as a variant. |
