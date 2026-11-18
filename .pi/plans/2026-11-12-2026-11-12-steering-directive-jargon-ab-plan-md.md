---
title: "Lean Steering Directive Hygiene A/B & Full Fleet Execution Review"
status: draft
created: "2026-11-12T21:34:43.189Z"
type: chore
---

# Lean Steering Directive Hygiene A/B: Printf Jargon vs Abstract Token Rule

## Objective

Decide, empirically and without risk to production or live routing, whether the live steering directives that embed literal printf specifiers (`%s`, `%d`, `%.1f`) should be updated to the abstract token rule.

No directive is updated without passing strict deterministic and linguistic non-inferiority gates.

At the conclusion of adoption, execute an exhaustive full fleet re-benchmark across all supported languages and LLMs to measure the final global state, verify zero regressions, update dashboards, and review everything.

## Constraints & Freezes

- **Historical scripts are frozen**: `seed_expanded_steering.js`, `seed_wave3_steering.js`, `debug_hebrew.js`, etc. remain untouched.
- **Production code is frozen**: `src/` remains untouched.
- **Control arm is byte-identical**: Loaded directly from a frozen snapshot of `custom_steering_instructions.json`.
- **Hardware & Console safety**: Runs on remote GPU (`192.168.178.41:11434`), single model in VRAM (`keep_alive: 0`, verify `/api/ps` empty), visible auto-closing Windows console window.
- **Corpus**: `mobile_ui_strings_44.json` (22 slot-bearing + 22 plain UI strings).
- **Subagent Reviewer**: `router-group/gemini-3.8-flash-medium` (concurrency 3) for rubric scoring to conserve quota while maintaining strict temperature 0 deterministic scoring.

---

## Canonical Token Rules

- **Live Jargon Example Clause (to be audited)**:  
  `"Keep all technical format specifiers (such as %s, %1$s, %.1f) ... in their original Latin ASCII form."`
- **Canonical Abstract Rule**:  
  `"Copy every placeholder token, format specifier, XML tag and currency symbol from the source text exactly, character for character, in its original position, without adding or removing characters."` (28 words)

---

## Target Population (Pruned to 18 Viable Targets)

We exclude the 4 known-failing targets (`la`, `ia`, `kr`, `am`) whose low scores (2.09–5.09) are due to lack of pretraining vocabulary, not prompt token syntax.

The 18 viable targets are stratified by risk:

| Stratum | Target Languages | Designated Model | Current Score | Risk Profile |
| :--- | :--- | :---: | :---: | :--- |
| **A. Flagships** (12) | `zh`, `zh-CN`, `ar`, `th`, `hi`, `ar-EG`, `ta`, `mr`, `gu`, `bn`, `jv`, `ar-MA` | Index 9B (TG12B for `ar*`, `ta`) | 8.45 – 9.69 | High score preservation; must not regress |
| **B. Mid / Borderline** (6) | `nl` (9B), `lv` (9B), `cs` (9B), `sk` (12B), `sl` (12B), `ml` (12B) | Index 9B / TG12B | 6.98 – 8.38 | Prime candidates for slot & grammar lift |

---

## Lean Experiment Design

### Arms
1. **Arm C (Control)**: Current directive loaded verbatim from frozen snapshot.
2. **Arm B (Abstract)**: Specifier clause replaced with the abstract token rule; register, script, verb forms, and tags untouched. Compound clauses (e.g. ICU keywords or specific typography) are preserved intact.
3. **Arm N (None - Pilot Only)**: Specifier clause omitted entirely. Evaluated **only in Phase 2 pilot** to determine if the clause is even necessary. If B consistently beats N on slot integrity in the pilot, N is dropped for the full sweep.

### Neutral Base Prompt Isolation (Critical Anti-Confounder)
The base system/user turn templates in `ab_steering_variants.js` must be **strictly neutral** and contain **zero placeholder or token rules**. Format instructions exist exclusively inside the injected steering directive arm being tested.

### Execution Routing
- **Primary-Model-First**: Run each language on its **designated routing model**.
- **Model Grouping**: Runs are grouped by model (`translategemma:12b` batch first, then `index-translate:9b` batch) to eliminate VRAM switching churn.
- Total generations:
  - Pilot (5 langs × 3 arms × 1 model × 44 strings): **660 generations** (~10 mins)
  - Full Sweep (13 remaining langs × 2 arms × 1 model × 44 strings): **1,144 generations** (~16 mins)
  - Total: **~1,800 generations** (down from ~5,800 in the unoptimized plan).

---

## Evaluation Metrics & Strict Adoption Gates

Every candidate directive must pass all 4 gates to replace the live directive:

| Gate | Criterion | Threshold | Measurement |
| :---: | :--- | :---: | :--- |
| **G1** | **Slot Integrity** | $\text{BrokenSlots}(\text{Candidate}) \le \text{BrokenSlots}(\text{Control})$ | Deterministic `token_slots.js` verifier |
| **G2** | **Zero Knockouts** | 0 new KOs | Script fidelity $\ge 9.0$, placeholder integrity $\ge 7.0$ |
| **G3** | **Non-Inferiority** | $\ge \text{Control} - 0.15$ | Subagent pure linguistic rubric ($0.55\text{Lex} + 0.45\text{Gram}$) via `gemini-3.8-flash-medium` |
| **G4** | **Word Budget** | $\le \text{length}(\text{Control}) + 3\text{ words}$ | Relative length control |

If any gate fails, the language **retains its control directive**.

---

## Phased Execution Roadmap

### Phase 0: Freeze & Minimal-Diff Generation
1. Snapshot `custom_steering_instructions.json` $\to$ `.pi/eval_dataset/custom_steering_instructions.control_snapshot.json`.
2. Generate `steering_variants.json` with mechanical minimal-diff rewrites for Arms B & N.
3. Lint all variants against `AntiCheatingLinter` and verify Gate G4 relative word budget.
4. Output diff table for human inspection.

### Phase 1: Lean Evaluation Harness
- Script `.pi/scripts/ab_steering_variants.js` supporting:
  - `--arms=C,B,N`, `--tags=...`, `--phase=pilot|full`, `--host=...`, `--window --wait`.
  - Storage isolation: Writes to `.pi/eval_absteer_translations/` and `.pi/eval_absteer_verdicts/` (never polluting baseline dirs).
  - Checkpoint resume via `.pi/eval_reports/ab_steering.partial.jsonl`.
  - Window spawner with proper parent bail-out (preventing double execution).

### Phase 2: Pilot Study (5 Languages)
- Run `sk`, `sl`, `ar` (TG12B batch) then `nl`, `cs` (Index 9B batch) across Arms C, B, N.
- Run single-pass Gemini Flash medium evaluation ($0.55\text{Lex} + 0.45\text{Gram}$).
- Compare Arm B vs Arm N:
  - If B beats N on slot integrity on $\ge 3/5$ targets $\to$ **Permanently drop Arm N** for the full sweep.
  - If N matches or beats B $\to$ Evaluate Arm N as a candidate to eliminate prompt overhead.

### Phase 3: Full Sweep (Remaining 13 Languages)
- Run Arms C vs B on designated routing models grouped by model.
- Immediate deterministic slot verification + judge scoring (`gemini-3.8-flash-medium`).

### Phase 4: Gated Adoption & Safety Rollback
- Compile decision matrix: Gate pass/fail per language.
- Update `custom_steering_instructions.json` **only for languages passing all 4 gates**.
- Prior instructions archived under `previous_instruction` field.
- Copy winning candidate verdicts into `.pi/eval_remediated_verdicts/`.
- Save rollback snapshot: `custom_steering_instructions.backup_pre_hygiene.json`.
- Script `revert_steering_variants.js` available for instant rollback.

### Phase 5: Dashboard Verification & Hygiene Reporting
- Re-run dashboard generator (`generate_dashboard.js`) to verify zero regressions in `dashboard_data.json`.
- Publish `.pi/eval_reports/ab_steering_hygiene_report.md`.

### Phase 6: Full Fleet Re-Benchmark & Global State Review
- Execute an exhaustive re-benchmark of all supported target languages across small and medium fleet models (`translategemma:12b`, `index-translate:9b`, and designated routing targets).
- Full subagent evaluation using `gemini-3.8-flash-medium`.
- Regenerate complete suite of reports:
  - Global language matrix & tier distribution (`GOOD` vs `ACCEPTABLE` vs `UNACCEPTABLE`).
  - Small vs medium vs large model routing recommendations.
  - Slot integrity stats across the full fleet.
- Comprehensive end-to-end report summarizing every phase, before/after comparisons, and final production recommendations.
