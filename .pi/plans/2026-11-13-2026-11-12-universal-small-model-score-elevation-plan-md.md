---
title: "Universal Small-Model Score Elevation & Quality Sweep Plan"
status: draft
created: "2026-11-13T02:48:15.698Z"
updated: "2026-11-13T02:56:52.569Z"
type: feature
---

# Universal Quality Elevation & Global Consistency Plan

## Objective
Systematically evaluate and maximize translation quality scores across all local models in LocalizePipe:
1. **Iterative Small-Model Optimization**: Optimize **every single entry** across all tiers (**ACCEPTABLE**, **GOOD**, **EXCELLENT**), testing subtle microcopy and format steering, looping iteratively as long as score improvements ($\ge +0.10$) are gained, and attempting at least one follow-up refinement before concluding a target has plateaued.
2. **Defect Remediation & Format Salvage**: Target residual broken slots and polysemy failures across steered languages and salvageable format-knockout candidates.
3. **Full Fleet Global Consistency Re-Benchmark**: After all small-model optimizations are frozen, conduct a complete, uniform re-benchmark across **all 231 supported languages** on **ALL models (both small and large: TranslateGemma 12B/27B, Index-Translate 9B/35B)** so the entire database and dashboard achieve 100% empirical synchronization.

---

## 1. Fleet Scope & Iterative Strategy

### A. All 111 `small_viable` Targets (Attempted Without Exception):
- **30 `ACCEPTABLE` Targets ($6.00\text{–}7.49$)**:
  - `is`, `sw`, `cv`, `mg`, `gd`, `cy`, `fy`, `si`, `ig`, `om`, `ha`, `xh`, `st`, `mn`, `ps`, `my`, `lo`, `tt`, `tk`, `ba`, `eo`, `rm`, `sl`, `ckb`, `lb`, `km`, `he`, `ur`, `iw`, `af`.
  - Goal: Resolve polysemy, eliminate token/whitespace spacing slips, test model alternatives, and elevate toward `GOOD` ($\ge 7.50$).
- **53 `GOOD` Targets ($7.50\text{–}8.99$)**:
  - 16 unsteered targets (`bs`, `fa`, `fa-AF`, `hr`, `kk`, `kn`, `lt`, `mk`, `ne`, `or`, `pa`, `sd`, `sr`, `sr-Latn`, `te`, `tr`) + 37 steered targets (`sr-ME`, `mi`, `et`, `ky`, `ug`, `sm`, `az`, `cnr-Latn`, `oc`, `sk`, `nl`, `cs`, `bn`, `gu`, `mr`, `th`, `jv`, `lv`, etc.).
  - Goal: Introduce compact anti-cheating directives for unsteered languages, fix residual `failed_string_ids` for steered languages, and elevate toward `EXCELLENT` ($\ge 9.0$).
- **28 `EXCELLENT` Targets ($9.00\text{–}9.85$)**:
  - `ro`, `ar`, `ru`, `it`, `de`, `bg`, `hi`, `pt-PT`, `el`, `uk`, `pt`, `ta`, `vi`, `tl`, `fr-CA`, `in`, `id`, `ms`, `ja`, `sv`, `pt-BR`, `zh`, `zh-CN`, `nb`, `es`, `ko`, `no`, `da`.
  - Goal: Test subtle microcopy directives (currency attachment, button conciseness, nominalized action labels, formal address consistency) with strict non-inferiority gating.

### B. Salvageable Border Candidates (Cohort 4):
- High-fluency targets with isolated format/script knockouts: `ml` (7.26), `sw-TZ` (6.34), `cnr-Cyrl` (6.89), `ms-Arab` (8.50), `pa-Arab` (7.89).

### C. The Iterative Improvement Loop:
- For each active target:
  - If a candidate yields an improvement $\Delta \ge +0.10$, adopt the candidate and **try again with a follow-up refinement**.
  - Continue iterating as long as improvements continue to be gained.
  - If a candidate yields $< +0.10$ or fails gates, attempt **at least one alternative refinement hypothesis** (e.g. testing the alternative small model or tweaking the specific prompt clause) before concluding the language has reached its empirical plateau.

---

## 2. Strict Elevation & Non-Inferiority Gates (E1–E5)

1. **Gate E1 (Slot Integrity)**:
   - Validated via `lib/token_slots.js` (`verifySlots`) AND `runDeterministicPreCheck`.
   - Broken slot count must be $\le \text{Baseline broken slots}$ (and must be strictly $0$ for promotion into `GOOD` or `EXCELLENT`).
   - Zero newly broken string IDs ($\text{BrokenIDs}_{\text{new}} \subseteq \text{BrokenIDs}_{\text{base}}$).
2. **Gate E2 (Knockout & Sub-Score Floors)**:
   - Zero hard knockouts (`knockout_triggered == false`).
   - `script_fidelity >= 9.0`.
   - `placeholder_markup_integrity == 10.0` for `GOOD`/`EXCELLENT` (minimum $8.5$ for `ACCEPTABLE`).
3. **Gate E3 (Pure Linguistic Elevation)**:
   - Measured by canonical pure linguistic score: $0.55 \times \text{lexical} + 0.45 \times \text{grammar}$.
   - Must satisfy: $\text{PureLing}_{\text{new}} \ge \text{PureLing}_{\text{base}} + 0.10$.
   - Neither lexical nor grammatical sub-scores may drop by $> 0.25$.
4. **Gate E4 (Directive Hygiene & Word Budget)**:
   - Candidate directives must pass `lintDirectives`: 15–35 words, positive imperative phrasing, abstract token preservation rule, zero corpus n-gram leakage, and no SOV-penalizing clauses.
5. **Gate E5 (Immediate Rollback Guarantee)**:
   - If any gate fails, live instructions remain untouched and baseline records are preserved.

---

## 3. End-to-End Execution Phases

### Phase 0: Baseline State & Snapshot Freeze
- Freeze immutable snapshot: `custom_steering_instructions.pre_universal_elevation.json`.
- Compile diagnostic inventory of `failed_string_ids` and slot errors across all 111 `small_viable` targets.

### Phase 1: High-ROI Elevation (Cohort 1 — Unsteered GOOD & Near-Threshold ACCEPTABLE)
- Formulate and test candidate directives for the 16 unsteered `GOOD` languages and 10 near-threshold `ACCEPTABLE` languages.
- Run iterative loop: as long as $\Delta \ge +0.10$ is gained, iterate once more; try at least one alternative before concluding plateau.

### Phase 2: Microcopy Sweep on EXCELLENT Tier (28 Languages)
- Formulate and evaluate subtle microcopy directives targeting documented edge cases in `EXCELLENT` languages.
- Strictly enforce Gates E1–E5; adopt only if $\Delta \ge +0.10$ and slots remain 0.

### Phase 3: Exhaustive Sweep on Remaining ACCEPTABLE & Steered GOOD Languages
- Complete iterative optimization across the remaining 20 `ACCEPTABLE` targets and 37 steered `GOOD` targets.
- Test format salvage candidates (`ml`, `sw-TZ`, `cnr-Cyrl`, `ms-Arab`, `pa-Arab`).

### Phase 4: Adoption Lock & Final Small-Model Verification
- Lock all adopted steering instructions into `custom_steering_instructions.json` with `previous_instruction` audit field.
- Verify that small-model baseline contains zero regressions against the 111 count.

### Phase 5: Complete Fleet Global Consistency Re-Benchmark (ALL 231 Languages × ALL Models)
- Execute a uniform full-fleet re-benchmark across **all 231 supported languages**:
  - **Small Fleet**: `translategemma:12b`, `index-translate:9b`
  - **Large Fleet**: `translategemma:27b`, `index-translate:35b`
- Model-grouped execution on GPU host (`192.168.178.41:11434`) with strict single-model VRAM isolation.
- Evaluate with `router-group/gemini-3.8-flash-high:medium` (concurrency 3) for complete data consistency.

### Phase 6: Final Dashboard Rebuild & Global Reporting
- Rebuild `dashboard_data.json` and `dashboard.html` from the fully synchronized verdicts.
- Publish `universal_elevation_and_global_benchmark_report.md` documenting all attempted optimizations, iteration histories, score gains, and the final 231-language multi-model matrix.

---

## 4. Verification Checklist
- [ ] Production code in `src/` strictly frozen.
- [ ] Single model in VRAM at all times (`192.168.178.41:11434`), verified via `/api/ps`.
- [ ] Every single language in `small_viable` (ACCEPTABLE, GOOD, EXCELLENT) attempted.
- [ ] Iterative loop tested until gains plateau with at least one follow-up retry.
- [ ] Full 231-language re-benchmark conducted on both small and large models for global consistency.
- [ ] Zero regressions against the 111 `small_viable` baseline.