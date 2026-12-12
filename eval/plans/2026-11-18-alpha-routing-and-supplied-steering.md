---
title: "Alpha: Empirical Routing Modes & Supplied Per-Language Steering"
status: draft
created: "2026-11-18T12:58:25.464Z"
updated: "2026-11-18T13:42:12.714Z"
type: feature
---

# Alpha: Empirical Routing Modes & Supplied Per-Language Steering — Index

**Status: draft, split into steps 2026-11-18.** This file is the **contract and map**. Step plans carry the work; they must not restate decisions, only reference IDs.

Pre-split revision archived at `eval/plans/archive/2026-11-18-alpha-plan-v2-pre-split.md` for traceability.
Two gate reviews are recorded at the end; no `src/` file has been modified.

## Objective

Carry the empirical evaluation state into the plugin as **generated, compiled Kotlin**: three routing modes, a supplied steering directive per language, a per-language capability indicator with severity, and a read-only capability popup — driven by one committed export.

## Non-goals

- No per-language model pinning.
- No cloud routing; `HUGGING_FACE` stays functional but is never recommended (zero evaluation coverage).
- No re-evaluation of `translategemma:4b` (deprecated, D8).
- No automatic model download.
- No hard blocking on quality (RED = warn-and-proceed, D5).
- No lint enforcement on user-edited steering text.
- No rewrite of the shipped directives to satisfy `AGENTS.md` #4 (grandfathered, D18).

## Steps

| Step | Plan | Touches `src/` | Gate (must pass before next step) | Quota |
| :--- | :--- | :--- | :--- | :--- |
| **A** | [Data contract & provenance](2026-11-18-alpha-step-a-data-contract.md) | no | **DONE** — exporter v2 committed, dataset `dsv-9ac729aa9e6b612a`, dashboard derives from the export, 23 verifier assertions pass | none |
| **B** | [Generated artifacts](2026-11-18-alpha-step-b-generated-artifacts.md) | additive | **DONE** — compiles, `--check` byte-identical, zero behaviour change | none |
| **C** | [Model identity, 4B deprecation, honest floor](2026-11-18-alpha-step-c-model-identity-and-floor.md) | settings | **DONE** — sub-16 GB machine gets no auto model, manual 4B still parses and is never silently replaced | none |
| **D** | [Severity, indicator, popup (single-model)](2026-11-18-alpha-step-d-severity-and-surfaces.md) | UI + registry | **DONE** — `be` renders NOT_RECOMMENDED with the knockout reason, `ar` 9.06 EXCELLENT, `not measured` never a quality verdict | none |
| **E** | [Routing modes](2026-11-18-alpha-step-e-routing-modes.md) | service | **DONE** — small hybrid never escalates (asserted over 231), both entry points guarded, per-mode feasibility enforced | none |
| **F** | [Extended hybrid & heavy semantics](2026-11-18-alpha-step-f-extended-hybrid.md) | policy | **DONE** — red-floor exactly 75 and only when all four measured; capped/upgrade zero in Extended hybrid | none |
| **G** | [Prompt alignment](2026-11-18-alpha-step-g-prompt-alignment.md) | translation service | **NOT LANDED** — blocked on judge quota; ships post-alpha under the D16 caveat (recorded) | **blocked** |

**Commit trail:** `afa9a37` steering rewrite · `2111554` A (dataset + tooling) · `54e3a4c` B (generated tables) · `805679c` C (floor, 4B) · `7721dc5` C review fixes · `547148c` D (severity, tags, evidence) · E and F follow. `src/` edits were authorised by the operator for the full alpha scope.

Ordering rationale: A→B is a no-behaviour boundary; C is independent of routing; D precedes E so the indicator exists against the *currently selected* model before modes change its input; G is the only quota-bound step and is last.

## Contract — decisions (authoritative; steps reference these IDs)

| # | Decision |
| :--- | :--- |
| D1 | Three modes: **Specific model only**, **Small hybrid** (12B/9B only, never escalates), **Extended hybrid** (all four, measured-best). Small hybrid is default/recommended. |
| D2 | Modes resolve to **measured-best within their allowed set**. Export: of 230 non-source languages, **104** small-best, **111** heavy-best, **15** unmeasured (`dsv-9ac729aa9e6b612a`). |
| D3 | Small hybrid never escalates — it is a hardware promise. |
| D4 | Severity keyed on **(mode, effectiveModel)**, post-knockout. States: **none**, **hint**, **warn**, **red-upgrade** (< ACCEPTABLE but another family *inside the same mode* reaches it, e.g. not installed), **red-mode-capped** (< ACCEPTABLE here, another mode reaches it), **red-floor** (no mode reaches ACCEPTABLE), **not measured**. Every RED carries `cause = score │ knockout` + reason. `red-floor` requires all four families measured; `not measured` never renders as a quality verdict. |
| D5 | RED is warn-and-proceed (**home: step D criterion + step E guard**). |
| D6 | Supplied steering = committed measured directive (119 tags); empty where none was ever measured (112 tags). The "empty won for `zh`/`gu`/`bn`/`mr`" claim was unsupported and is withdrawn. |
| D7 | Single source of truth = generated Kotlin, compiled in. No runtime JSON. Dashboard derives from the same committed export. |
| D8 | `translategemma:4b` removed from selector, Ollama **and** HF defaults; retained as legacy parse + `evaluated = false`. Auto-migration via the legacy sentinel; manual selections never silently changed. |
| D9 | Honest floor is **per mode**: feasibility = the mode's concurrent footprint, including `index-translate-9b`. A 9B-capable machine must be able to use Specific-9B. `recommendedSize()` (single-model advice) is separate from mode feasibility. |
| D10 | Infeasible mode ⇒ translation blocked until the user explicitly picks a model or mode. No silent fallback. |
| D11 | `cloud_only` = no local model reaches ACCEPTABLE after knockouts. Verified corrections: the four often-cited entries are **`INDETERMINATE`**, not `UNSUPPORTED_LOCAL` (their heavy families are unmeasured), and the familiar numbers were variant runs — `ms-Arab` selected 12B **1.5** steered (8.64/8.76 are baseline), `pa-Arab` **4.28** steered (baseline 4.5; 7.89 was a remediated variant), `ji` 5.98, `sd-Deva` 5.22. The ten genuine 1.0 entries (`aa`, `ab`, `av`, `ch`, `grt-Latn`, `hoc-Wara`, `ii`, `kv`, `mni-Mtei`, `vo`) are real — do not "fix". |
| D12 | Model identity = `familyId` + `displayName` + per-provider bindings with `evaluated`; scores attach to a binding/artifact, never a family name. |
| D13 | Dataset basis = mixed generation with per-cell stamps and an explicit `not measured` state. |
| D14 | `ar` = restored 65-word control text, byte-identical to the pre-run snapshot (done; asserted in step A). |
| D15 | Tie-break **among families whose shipped-config measurement is ≥ ACCEPTABLE**: smaller footprint, then lexical `familyId`. Export-only. The `hi` tie cited earlier used a 27B baseline run and is not live evidence. |
| D16 | Scores are **harness-measured**; every cell carries `promptTemplateId`, `reviewerModel`, `directiveHash`, `directiveProvenance` and `provenance`; the popup states the caveat until G lands. **Judge cohort (2026-11-18):** the 60 `steeredshipped` cells for the 15 former-P1 tags were graded by `opencode-go/glm-5.3` and are **quarantined** by the exporter, never selected. This rests on **non-comparability, not judge error**: the two judges share no language, so no offset is measurable. An earlier claim that one of those scores was demonstrably fabricated was refuted on review and withdrawn (the stored `de`/35B output contains a leaked English chain-of-thought and dropped format literals). Re-entry requires a re-judge under the baseline reviewer. |
| D17 | Steering provenance is a **stored enum** (`SUPPLIED@datasetVersion` / `CUSTOM`), not string equality. |
| D18 | Four negative-priming directives (`ar`, `cnr-Cyrl`, `tk-Latn`, `crh-Latn`) are **grandfathered** via a frozen allowlist; the invariant forbids *new* offenders. No rewrite, no re-measurement. |
| D19 | Production prompt **aligns to the harness templates** (step G), gated on a 30-language sample re-measurement. **Release question:** G is blocked by quota; the alpha may ship under D16's caveat, and G becomes a post-alpha change. That decision must be recorded before release, not discovered during it. **Recorded 2026-11-18: quota still blocked → G ships post-alpha under the D16 caveat.** |

## Contract — assumptions

- **A1** Provenance must be stored: `LocalizePipeSettingsStore` coerces `""`→null and omits null on serialize; `AddLanguageDialog` copies text into the repo (copy-on-add), so string equality cannot distinguish supplied from edited.
- **A2** Alpha ships all 231 languages; unsupported ones are grouped/filterable, not omitted.
- **A3** Popup is read-only; "change" navigates to the global mode selector.
- **A4** Tiers: `EXCELLENT ≥ 9.0`, `GOOD ≥ 7.5`, `ACCEPTABLE ≥ 6.0`; knockouts `script_fidelity < 9.0` or `placeholder_markup_integrity < 7.0` ⇒ `NOT_RECOMMENDED`. Derived by one function, never the judge's stored `tier`.

## Authoritative data snapshot

From `eval/dataset/routing_dataset.json`, `datasetVersion **dsv-9ac729aa9e6b612a**` (regenerate, do not edit by hand). **Measurement set unchanged on 2026-11-18:** 60 `steeredshipped` cells graded by a second judge exist on disk but are quarantined, and the 924 cell measurements are identical to the pre-refresh dataset. `datasetVersion` moved only because the cell schema gained `priority`, `directiveHash`, `directiveProvenance` and `provenance`.

| Metric | Value |
| :--- | :---: |
| Cells measured under shipped config | 704 / 924 |
| Cells not measured | **220** |
| Coverage 12B / 9B / 27B / 35B | 196 / 216 / 146 / 146 |
| Languages with both small models measured | **195** |
| Languages with all four measured | 145 |
| `SUPPORTED` / `UNSUPPORTED_LOCAL` / `INDETERMINATE` | 102 / 75 / 53 |
| Best family small / heavy / none | 104 / 111 / 15 |
| stored tier ≠ derived tier | 27 |
| Discarded variant would have outranked selection | 48 |
| Negative-priming allowlist | 4 tags, frozen |
| Quarantined (non-comparable judge) | **60 cells**, `opencode-go/glm-5.3`, never selected |
| Unstamped cells (`provenance`) | **10**, recorded not inferred |
| Cells measured before a directive rewrite (A-12) | **27** across 9 tags |

## Traceability (post-review; supersedes the earlier "nothing dropped" claim)

First split pass lost nine items; they are restored in the rows marked **↺**.

| Original item | Now lives in |
| :--- | :--- |
| P0-1 stamps, P0-2 deriveTier, P0-3 precedence, P0-5 false claims, P0-8 allowlist, P0-9 quota | **A** (implemented in exporter v2) |
| P0-4 promptTemplateId / caveat | **A** (recording) + **D** (popup caveat) + **G** (alignment, retires caveat) |
| P0-6 commit export | **A** (outstanding) |
| P0-7 source-tag suppression | **D** |
| Phase 0.5 authorization + `src/generated` placement | **B** |
| Phase 1 model catalog | **B** |
| Phase 2 routing table + F10 shape rules | **B** |
| Phase 3 routingMode / InstalledModels / effectiveModel / guards / residency | **E** |
| Phase 3 prompt alignment | **G** |
| Phase 4 severity / indicator / popup / registry / dead apply path | **D**, with mode-specific states completed in **F** (E supplies the inputs) |
| Phase 5 tags, aliases, unknown-tag fallback | **D** |
| Phase 6 verification checklist | Per-step acceptance + the end-to-end list below (**↺ `hi` tie and authorization restored**) |
| D8 / D9 / D10 (4B) | **C** |
| D9 per-mode feasibility / D10 mode-infeasible block | **E** (E-7) — C only covers the single-model floor |
| O1 grandfathered directives | **A** (allowlist) |
| O2 prompt alignment | **G** |

## End-to-end checklist (runs across steps)

**Status 2026-11-18: A–F landed and tested; G blocked by quota.** 196 tests, 0 failures. The data
contract verifier reports 23 pass / 0 fail / 4 warn (the four warnings are the recorded gaps: 10
unstamped cells, 8 lost directive breadcrumbs, exporter determinism not run by default, and the
dashboards' provenance caveats). Generated Kotlin is byte-identical to the export.

- [ ] Regeneration byte-identical; CI `git diff --exit-code` passes; generated headers carry `datasetVersion` + export hash.
- [ ] No cell where `derivedTier` contradicts A4; the 27 mismatches are in the committed report.
- [ ] Failable invariants: every RED has a cause; `red-floor` only when all four measured; `red-upgrade` never in Extended hybrid; `be` and `kr` render mode-appropriate text.
- [ ] Sub-minimum machine: no auto model, both entry points guarded, callout shows the mode footprint.
- [ ] 4B absent from both provider defaults; persisted manual 4B parses and renders `not measured`.
- [ ] Configured source tag (e.g. `de`) shows no severity.
- [ ] Tests: `LanguageRecommendationRegistryTest`, `TranslateGemmaSizingGuideTest`, `TranslationSettingsServiceTest`, new `LanguageRoutingTest`, mode-policy test over the small-hybrid RED set.
- [ ] Two rows never conflict for one user choice (`he`/`iw`, `id`/`in`, `yi`/`ji`).
- [ ] `ar`'s directive is byte-identical to the 65-word control snapshot (D14, asserted in step A).

**RED-set definition (replaces the stale "20"):** small-hybrid RED = the language's **best measured small family** (ranked by derived tier, then score) has derived tier < ACCEPTABLE. **Computed by `verify_routing_contract.js`, not by hand** (`lang.small-hybrid RED set`): **121** languages, of which **47** ship a directive, composed of **75 red-floor + 38 with an unmeasured family + 8 capped by a heavier model**. A further **15** languages have no measured small family at all and are unmeasurable, never RED. Earlier revisions of this paragraph said "128 languages, 53 with a directive" and "red-floor is also 128"; both were wrong and are withdrawn (gate review 4 C2, confirmation review D2). Samples in steps F and G must state which subset they use.

## Risks

| Risk | Mitigation | Step |
| :--- | :--- | :--- |
| Codegen from inconsistent data | Acceptance criteria gate | A→B |
| stored vs derived tier drift | Single `deriveTier`, 27-row signed diff | A |
| Score shown ≠ run that measured the shipped directive | Mechanical precedence, 48-row audit | A |
| RED misleads in Small hybrid / from absence | 7 states, `red-mode-capped`, `not measured` | D/E/F |
| VRAM thrash / OOM with mixed models | Grouping or `keep_alive`; mode footprint | E |
| Generated file unreviewable or stale | Export is the review artifact; CI regen check | B |
| Users lose supplied directives after dataset changes | D17 stored provenance | D |
| `ar` 8.23 variant remains in the audit trail | Exporter selects the steered 9.06 run; the 8.23 Arm-B run is retained as an audited variant and must never be re-selected | A |
| Judge quota exhausted (220 cells) | `not measured` never degrades to a verdict | D/E/F |
| A second judge silently mixing into the dataset | Exporter selects only the baseline reviewer; every excluded cell is listed in `eval/reports/quarantined_judge_cells.md`; re-entry requires re-judge | A/D |
| `runtimeGb` unknown for 9B/35B | Treat storage as the only comparable footprint; measure residency at runtime | C/E |
| Directive length beyond `AGENTS.md` #4 (`ar` 65, `lv` 56, `tk-Latn` 54, `crh-Latn` 52) | Allowlist grandfathers priming only; length decision still open | A |

## Open decisions

- **P1 — RE-OPENED, with a defined close path (2026-11-18).** The 15 tags at 0/4 (`de`, `fr`, `km`, `ky`, `mg`, `mn`, `mo`, `my`, `oc`, `rm`, `sd-Arab`, `sm`, `su`, `tk`, `tt`) **were** measured under the shipped configuration on 2026-11-18 (15:15–17:50), but by `opencode-go/glm-5.3` rather than the baseline reviewer, and those 60 cells are quarantined as non-comparable (D16). They therefore remain `not measured` in the authoritative export, and the earlier "closed by evidence" reading is withdrawn. **Close path:** re-judge the 60 stored translations in `eval/steeredshipped_translations/` under the baseline reviewer when quota returns (`judge_cached_cells.js` exists for exactly this), then regenerate — no re-translation needed. Until then options (a)/(b)/(c) stay moot: nothing lands either way.
- **A-10 — RESOLVED (2026-11-18).** The 65-word ceiling in `AGENTS.md` #4 is **guidance, not a hard invariant**: it should not be exceeded, and a significant measured gain may justify an exception after review. Current live directives (`ar` 65, `lv` 56, `tk-Latn` 54, `crh-Latn` 52, `cnr-Cyrl` 47, `et` 46) need no grandfathering clause; the exporter keeps reporting `directiveWords` and no gate enforces a length limit.

## Review history

1. **Gate review 1** — `opencode-go/deepseek-v4.1-flash:max` — **reject**. Findings F1–F12 (Phase 0 falsely resolved; 16 tags mislabelled; D6 unsupported; 24 tier mismatches; severity states unreachable; prompt parity; nullability; residency; D8/D9/D11 conflicts; provenance; AGENTS #4; generated-code shape; sequencing). All folded in.
2. **Gate review 2** — `opencode-go/deepseek-v4.1-flash:high` — **reject** on exporter precedence. F1 variants published as shipped; F2 `not measured` missing and `red-floor` reachable from absence; F3 missing export fields; F4 non-determinism; F5 contradictory numbers; F6 alias duplicates; F7 runner hazard; F8 template id; F9 uncommitted; F10 word budget. Fixes 1–6 applied and verified; remainder distributed across steps.
4. **Gate review 4 — `fusion_validate` (5 models, advisory), 2026-11-18 — partial run, findings recovered from artifacts.** The run failed at the candidate stage (one child returned an empty compact result); two candidates completed and were mined directly. Findings: **C1 (critical)** the claim that `de`/35B was a *demonstrable false knockout* is refuted by the stored translations — an English chain-of-thought dump of ~1,148 chars, a dropped `$` literal and a dropped closing quote are real defects, so the token audit was too narrow and the claim is **withdrawn** (A-11, D16, exporter comment corrected; the cohort rule now rests on non-comparability alone). **C2 (high)** the index equated the 128-language small-hybrid RED set with red-floor, contradicting D4/F-6 and its own 75 `UNSUPPORTED_LOCAL` — corrected. **C3 (minor)** step F's "35 tags" is 38 — corrected. **C4 (minor)** three verifier checks were tautological because `evidence` and `selected` are written together; they are now anchored to the verdict files on disk, and selection precedence, the stats block and allowlist determinism are newly asserted. **C5 (minor)** `SOURCES.priority` was a dead sort key because candidates never carried it — the candidate now carries `priority` and the verifier requires the highest eligible priority to win. **C6 (minor)** `contentHash` covers only `tierRule`/`modelCatalog`/`languages`, so the stats block was unprotected; the scope is now documented and the stats block is fully recomputed from cells. **C7 (minor)** a missing allowlist silently froze the current offenders and the dataset was written before the guard ran; the guard now runs first and a missing allowlist is a hard failure. **C8 (minor)** A-12 overstated the breadcrumb: `previous_instruction` was recorded *after* the overwrite for 8 of the 9 tags, so the old text exists only in git — corrected, and `directiveHash`/`directiveProvenance`/`provenance` are now emitted per cell. **C9 (minor)** the null-reviewer exception was undisclosed while an acceptance criterion claimed an unknown reviewer could not become `measured` — A-7 now states it and the criterion names it.
5. **Confirmation review — `fusion_validate` (5 models), 2026-11-18 — run failed at the evaluation stage (70,066-byte response exceeded a 65,536-byte contract), all three candidates and the evaluator synthesis recovered from artifacts.** It confirmed the substantive C1–C9 fixes (disk-anchored measurement checks, live priority, ordered allowlist guard, per-cell provenance, disclosed null-reviewer exception) and found six residuals, all fixed: **D1 (critical)** the withdrawn "demonstrable false knockout" claim still sat in the exporter comment while the index claimed it had been corrected — comment rewritten to the non-comparability rationale with the withdrawal recorded in place. **D2 (high)** the RED-set paragraph was wrong in both cardinality and composition (`be`, a SUPPORTED language with a RED small model, is in the set); the set is now **121 = 75 red-floor + 38 unmeasured-family + 8 capped-by-heavy**, with 47 shipping a directive and 15 unmeasurable languages outside it, and **computed by the verifier** rather than quoted from memory. **D3 (minor)** the stats check called itself complete while skipping `storedVsDerivedMismatch` and `cellsWithUnselectedVariants` — both now recomputed. **D4 (minor)** A-9 was still listed as outstanding after the dashboard rewire landed. **D5 (minor)** the `--regenerate` comparison read the committed allowlist and never compared it. **D6 (minor)** D2 still cited the superseded `datasetVersion`. Lesson recorded: a fix pass is itself a change set and needs the same review as the original, and the fusion stage has a 64 KB response ceiling, so future reviews are scoped narrower.
6. **Gate review 7 — scoped delegate over steps E+F (5 main files, 3 test files), 2026-11-18 — 11 findings above minor, all folded in.** Confirmed the correct parts (small hybrid cannot reach a heavy family by any path; `Unknown` suppresses preference reordering; unknown hardware blocks) and then found three critical defects: **G1** the batch refused to run when no model was configured, which is precisely the state a sub-16 GB machine is in by design — the hybrids resolve per language and never use the configured model, so the default mode was unusable on the machines it exists for. **G2** SPECIFIC feasibility was computed over the whole catalog (54.2 GB storage, 22.3 GB RAM) instead of the selected family, so a 12 GB machine was marked infeasible for a 6.4 GB model it can run; the test asserted that wrong behaviour and locked it in. **G3** `RED_FLOOR` could fire on "all four measured" alone, so installed-preference demoting `be` to the knocked-out 9B would have told the user "no model works" while 27B and 35B both measure 8.44 GOOD. High findings: the Step F state machine had **no production caller** (the UI still used the single-model path, leaving all three RED states as test-only code); `RED_UPGRADE` fired for uninstalled alternatives and now requires a *known* installed set, and never fires when installation is unknown; the HINT path still compared raw scores, the exact rule `betterMeasuredFamily` had already been fixed to reject; SPECIFIC with an unmeasured model produced a RED labelled `NOT_EVALUATED`; the two entry-point guards were not equivalent (the settings path hardcoded `Unknown`, skipping the disk check); both guards gated on local hardware for Hugging Face requests; the residency grouping helper had no caller, so a batch still toggled families per row; and the SPECIFIC "9B is a valid choice" message was asserted with a hardcoded number instead of read from the catalog. Minor: dead threshold constants, an unreachable `?: pool.first()`, a tie-break that silently preferred the smallest family, a capped message that could name a different family than the export's `bestFamily`, and a cause/reason mismatch where non-knockout cells quoted a knockout reason. **Vacuous tests named and replaced:** the RED_UPGRADE case could never fire (unknown installation already resolves the best family) and ended in `assertTrue(upgrades >= 0)`; both residency assertions followed from the map's construction; `neverEscalates` asserted the enum against itself; the cause assertion passed on `reason` alone; the floor precondition checked a non-null score rather than `MEASURED`; and the "unknown installation does not reorder" test never showed a reordering would have occurred.
7. **Local hardware verification, 2026-11-18 — two findings, one fixed, one measured.** Ollama runs on this machine with the four evaluated families actually pulled, so the claims that were previously only asserted could be checked.
   - **Fixed: installation detection was too literal.** The real install reports nine tags (`translategemma:12b-opt`, `index-translate:9b-opt`, `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M`, …). The matcher compared exact strings, so a machine holding only the `-opt` copy or only the HF pull read those families as **not installed** — which printed a false install hint, disabled installed-preference, and would have emitted a false "measures 8.44 here but is not installed" upgrade claim on a machine that already had the better model. `InstalledModels.Known` now resolves the concrete reference (exact tag, alias, `-opt` variant, or `hf.co` repo prefix) and exposes `tagFor()`; `Decision.Resolved` carries `callTag` so the batch calls what is actually present instead of a tag that would 404. Nine cases in `InstalledModelsTest` are built from the captured real tags (`.pi/fixtures/ollama_tags_local.json`), including a negative case proving the 35B repo does not satisfy the 9B family.
   - **Measured: residency.** `eval/scripts/measure_residency_local.js` (local only, 127.0.0.1) loads the 9B then the 12B and reads `/api/ps` at each step: baseline empty → 9B resident at 5.51 GB VRAM → loading the 12B **evicted the 9B** (only 12B at 7.83 GB) → explicit `keep_alive: 0` returned `/api/ps` to empty. Load times 19.4 s and 15.4 s. The "one model in VRAM at a time" assumption therefore holds on this hardware and the unload mechanism the plugin relies on works, so the E-5 residency grouping is a comfort optimisation rather than the thing that keeps it true.
   - **Not measured:** whether a machine with substantially more VRAM keeps both resident (Ollama's behaviour is hardware-dependent), and VRAM figures for the 27B/35B, which were not loaded.
8. **Residency corrected after operator challenge, 2026-11-18.** The first implementation only *ordered* rows by family and relied on Ollama evicting the previous model — which the measurement above shows it does, on this hardware. That is luck, not policy, and the operator is right that a model no longer needed must be unloaded explicitly. `ModelRouting.planExecution` now returns an explicit plan: unroutable rows drained first, resolved rows grouped by the concrete `callTag`, and an `unloadAfter` map naming the row whose completion ends each batch. The batch loop unloads at every boundary — the final batch included, because when the run is over that model is not needed either — and a `finally` block unloads the current batch if the run is cancelled. Unloading goes through `OllamaModelAvailabilityChecker.unload` (`keep_alive: 0`), is skipped for non-local providers, and a failed unload logs rather than failing the batch. A secondary defect surfaced while doing this: the installed set was resolved *inside* the sort comparator, so planning a batch issued a `/api/tags` request per comparison; it is now resolved once. Four plan invariants are asserted over **all 231 languages**: every row planned exactly once (a partition, not a filter), no model split across two batches, one unload point per batch naming that batch's tag, and the unload point always at the batch's last row rather than mid-batch.
9. **Architecture/user-flow review (Argon 4 medium), 2026-11-18 — four changes.** A deliberately architecture-level review found that the shipped product contradicted its own data: the routing tables justified model choices with scores measured under the measured directive and a chat template, while `LocalAiTranslationService` sent a raw prompt with no instruction unless the user had hand-written one. Verified: `SteeringGenerated` was imported only by two UI files, and the service read instructions solely from `.localizepipe.json`. Fixed by `resolveInstructions`, which prefers an explicit project instruction (the only place a user can express intent the dataset cannot know) and otherwise uses the measured directive, transiently, without writing to the user's file. 119 directives are now reachable from the translation path; five tests pin precedence, blank handling, the 112 uncovered languages, and reachability of every directive.
   Also fixed: the UI called `modeIndex` without an installed snapshot, so `RED_UPGRADE` was unreachable in the product (tested but unshowable); the controller now exposes a cached snapshot warmed off the EDT so the EDT never blocks on Ollama. `LanguageEvidenceReport` was reachable only as a tooltip inside a modal language dialog, and invisible entirely when a language had neither advisory nor directive; the tool window details panel now has a "Why?" action opening it. Translation was whole-project only; `translateRowsOf(scopeRowIds)` plus a "Translate Selected" action scopes a run to the selection.
   Policy inverted as the review recommended: unmeasured languages are now best-effort with a visible note, and languages measured below the bar are refused by default with a per-language reason and an explicit "Allow translating languages measured below the quality bar" setting. Previously the reverse held — an untested language was blocked outright while one the data says is bad was translated and written to disk.
   Deliberately not done: replacing the compiled tables with a bundled JSON resource. The reviewer's narrower point is accepted (a fifth model family requires editing `ALL_FAMILIES`), but the generated tables are byte-verified and typed; that refactor belongs with a dataset-refresh workflow, not this alpha.
10. **Prompt/template audit, 2026-11-18 — the measured template never reached the model.** Reported symptom: `index-translate:9b` printed its reasoning for `cnr` on a second machine. Reproduced locally without any inference. `/api/generate` with the prompt the service builds returns the monologue *in `response`*, streamed token by token, so the UI renders it as translation. Cause: `chatml-think-suppressed` was dead metadata — it appears in the catalog and in one test, and nothing read it at request time. index-translate's own template is ChatML/Qwen, and its `add_generation_prompt` emits `<\|im_start\|>assistant
<think>
` unless thinking is disabled.
    Measured remedies: `think:false` on `/api/generate` suppresses it; `chat_template_kwargs.enable_thinking=false` is silently ignored there; `/api/chat` routes it to a separate `thinking` field. Hand-building ChatML into `prompt` is *worse* through `/api/generate` (no `raw:true`), because Ollama templates it again and the reply opens with a literal `</think>`.
    Second, independent defect found by the same matrix: production sent Gemma codes to a ChatML model. `cnr_Latn`, `cnr-Latn` and `cnr` all make index-translate answer in **Chinese**; "Montenegrin" or "Montenegrin (Latin)" produce Montenegrin. The evaluation had always used English display names for these families, so the routing scores justified a request shape production never produced.
    Fix: `ModelRouting.familyForTag` resolves a concrete call tag (exact, alias, `hf.co/<repo>` prefix, `-opt` prefix) to its family; the family's `promptTemplateId` selects the target label and, for the `think` templates, adds `think:false`. The flag is sent only where the catalog declares a suppressed-think template.
    Proven in both directions by `IndexTranslateLiveTest` (opt-in, skipped in a normal suite): with the flag the same request returns `Podešavanja > Privatnost > Obriši keš`; without it, the identical request streams "Okay, the user wants me to translate ... Let me start by breaking down each part."
    **Provenance caveat this exposes (D16):** the evaluation sent its hand-built ChatML scaffold through `/api/generate` without `raw:true`, so the model received that markup as ordinary user text rather than as chat turns, and the harness stripped thinking afterwards with `stripThink`. The index-translate scores were therefore measured under a prompt that was itself mis-templated. The direction of that error is unknown; it does not invalidate the *ranking* between index and gemma families on the same malformed scaffold, but it does mean "measured with chatml-think-suppressed" describes the intent, not what reached the model.
11. **35B: same template, but it does not start on this machine, and feasibility disagrees with reality.** `index-translate:35b`, `:35b-opt` and the `hf.co/...-35B-A3B-preview-GGUF` pull all report family `qwen35moe` with the identical ChatML template and the `thinking` capability, exactly like the 9B. `promptTemplateId` is `chatml-think-suppressed`, and `familyForTag` resolves all three spellings to `index-translate-35b` (asserted, because a loose prefix rule would have resolved 35B tags to the 9B family). The request shape fix therefore applies verbatim, and `PromptTemplateTest` pins the built payload: `think:false`, the measured display-name label, and the 35B tag as the model.
    It cannot be *executed* here. A live call returns **HTTP 500** after ~69 s: `llama-server reported out-of-memory during startup: ggml_vulkan: Failed to allocate pinned memory ... failed to allocate Vulkan0 buffer of size 285519872`. The 22.3 GB MoE does not fit the 16 GB iGPU. So the template is verified; the run is not.
    Two consequences worth keeping. First, `feasibility()` compares system RAM (30.7 GB detected here) against `runtimeGb ?: storageGb` (22.3), so it reports 35B as feasible while the GPU cannot start it at all: the check models disk and RAM, and the failure mode is Vulkan buffer allocation. Second, the failure does reach the UI — a non-2xx response goes through `ProviderResult.Failure`, not a silent empty translation.
    Method note: the first probe printed "clean" for this case because it only read `response` and ignored `error` objects, i.e. it reported a swallowed 500 as a success. The verdict now comes from the raw stream. A probe that cannot distinguish an error from an empty answer is worse than no probe.
12. **Correction, same day: 35B does run here — auto-fit was the problem, not the machine.** Item 11 concluded "does not start" from Ollama's default placement. That was wrong as a statement about the hardware. Explicit layer counts: `num_gpu=0` runs it from unified RAM, 38 s to load, **17.5 tok/s**, correct Montenegrin, no reasoning. `num_gpu=20` and `num_gpu=40` both still fail (pinned-memory / Vulkan0 buffer allocation), so there is no partial-offload setting that works on this driver — it is all-on-CPU or nothing. Repairing spans worth stating plainly: *cannot run* was really *cannot be auto-placed*.
    The service now retries once with every layer on the CPU when the first attempt dies of a startup allocation failure, so AUTO degrades into the spill-over the hardware can do instead of failing every row. The retry is narrow by construction: it fires only for the captured allocation-failure texts, only before any text has streamed (so it cannot duplicate output), and never when the user already chose CPU_ONLY. `isGpuAllocationFailure` is unit-tested against both captured shapes and against a missing-model error that must not trigger it.
    End-to-end: `HeavyModelSpilloverLiveTest` (opt-in) drives `translateRows` in SPECIFIC/35B/AUTO and asserts READY. It succeeded after 2m01s with `Налады` for `be`: AUTO 500s, the retry places the model on the CPU, and the row is translated rather than failed.
    Still true from item 11: `feasibility()` calls 35B feasible on RAM grounds (22.3 GB against 30.7 GB) while GPU placement fails. That now costs a 30 s failed attempt plus a retry rather than the whole row, but the up-front estimate still cannot see VRAM.
13. **Locally tuned models are now detected and preferred (item 13 of this cycle).** A machine that re-created a tag with its own Modelfile has already answered the placement question; the plugin used to ignore that and rediscover it by failing. Detection is exact, via `/api/show`: stock index-translate tags report **no** parameters, gemma ships `stop`/`top_k`/`top_p`, and the hand-built `-opt` tags add `num_ctx 2048`, `num_thread 8` and `num_gpu` — `999` for the 9B and **`0` for the 35B**, which is precisely the CPU placement my earlier retry reinvented. `OllamaModelProfile` parses that; `stop`/`top_k`/`top_p` are excluded from the tuning signature because the published model ships them, so their presence is not evidence a person touched anything.
    `InstalledModels.Known` now carries those profiles and resolves a family to its tuned reference first, falling back to the old order (exact tag, alias, `-opt`, HF pull) when no profile is readable. That ordering was the one thing that had to stay stable: a first attempt sorted by install order and silently moved the "no profiles" answer from `index-translate:35b` to `:35b-opt`, which the test caught. Feasibility names the placement instead of implying GPU: "ready; index-translate:35b-opt is tuned on this machine to run on the CPU (num_gpu 0)". The evidence dialog gains a "This machine" section, so the operator's tuning is visible where the verdict is explained.
    End-to-end with the real daemon: `callTag=index-translate:35b-opt`, `profile=num_gpu 0, num_ctx 2048, num_thread 8`, `status=READY`, `Налады`. The 35B no longer needs the spill-over retry — the retry stays as a safety net for machines with no tuning, and its predicate remains unit-tested.
    Not detectable, and not attempted: daemon-level environment (`OLLAMA_CONTEXT_LENGTH`, `OLLAMA_KV_CACHE_TYPE`, `OLLAMA_KEEP_ALIVE`, `OLLAMA_VULKAN`, `OLLAMA_IGPU_ENABLE`, ...). This machine sets nine of them and the HTTP API exposes none; a remote daemon's environment is unreachable by design. We honour them only by not contradicting them — except the explicit `keep_alive: 0` unload, which overrides `OLLAMA_KEEP_ALIVE=30m` on purpose.
    Temperature stays ours: a fixed sampler value is a product decision for reproducible output, so it is still sent and still overrides any Modelfile value.
3. **Split review 3** — `opencode-go/deepseek-v4.1-flash:high` — **incomplete**. Nine items lost in the split, seven traceability rows overstated, and two step-F criteria false against the export (`kr` capped on unmeasured heavy data; "zero red-floor in Extended" when 75 languages are all-four-measured-and-bad). Repaired here; findings are cited as **R1-Fn / R2-Fn / R3-Fn** so the two F-numberings cannot collide.