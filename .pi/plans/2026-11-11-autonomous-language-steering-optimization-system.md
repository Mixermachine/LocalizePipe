---
title: "Autonomous Multi-Round Language Steering Optimization System"
status: done
created: "2026-11-11T21:49:31.874Z"
updated: "2026-11-12T02:30:00.000Z"
type: feature
---

# Autonomous Multi-Round Language Steering Optimization System

## Executive Summary
This plan defines an end-to-end empirical evaluation and optimization system for the LocalizePipe translation model fleet on AMD RX 9700 XT local GPU infrastructure. 

Before committing to multi-round steering optimization, the pipeline executes two **Pre-Phases**:
1. **Pre-Phase A**: A comprehensive 34-language evaluation of two newly added candidates: **`translate-eu22b:latest`** (EuroLLM 22B Instruct) and **`translate-hy30b:latest`** (Hunyuan MT2 30B MoE), audited by Gemini 3.8 Flash.
2. **Pre-Phase B**: A strict empirical selection gate (Keep vs. Drop) comparing candidates against existing flagships (`translategemma:27b`, `index-translate:35b`) and lightweight models (`translategemma:12b`, `index-translate:9b`).
3. **Phases 1–4**: The Autonomous Multi-Round Steering Tuning Engine executes across stubborn targets on the surviving fleet.

---

## Pre-Phase A: Full 34-Language Evaluation of New Candidates

### Scope & Execution Parameters
* **Candidate Models**:
  - `translate-hy30b:latest` (Hunyuan MT2 30B MoE, 18.2 GB, Q4_K_M)
  - `translate-eu22b:latest` (EuroLLM 22B Instruct, 13.7 GB, Q4_K_M)
* **Test Corpus**: Complete 44-string mobile UI test corpus (`.pi/eval_dataset/mobile_ui_strings_44.json`).
* **Target Scope**: All 34 steered languages in `.pi/eval_dataset/custom_steering_instructions.json` (1,496 translations per model, 2,992 total generations).
* **VRAM Invariant**: Strictly one model in VRAM at a time. The runner calls `keep_alive: 0` and verifies empty `/api/ps` before switching models.
* **Audit Pipeline**:
  - Deterministic pre-checks (multiset placeholders, tag balancing, currency fusion, spaced specifiers).
  - Linguistic audits dispatched to `router-group/gemini-3.8-flash-high` across 68 verdicts (34 targets $\times$ 2 models).
* **Artifacts Generated**:
  - `.pi/eval_steered_translations/translate-hy30b/*.json`
  - `.pi/eval_steered_translations/translate-eu22b/*.json`
  - `.pi/eval_steered_verdicts/translate-hy30b/*.json`
  - `.pi/eval_steered_verdicts/translate-eu22b/*.json`

---

## Pre-Phase B: Empirical Selection Gate (Keep vs. Drop)

Each candidate model is evaluated on efficiency and performance relative to the existing fleet. Models do not need to beat every existing flagship; achieving parity with lighter compute or higher throughput justifies inclusion:

### 1. `translate-hy30b:latest` Gate (MoE Flagship Comparison vs. 27B / 35B)
* **Architecture Advantage**: As a Mixture-of-Experts model (~3B active parameters per token), `translate-hy30b` offers lower computational overhead and higher generation throughput than dense flagships.
* **Benchmark Opponents**: `translategemma:27b` (17.4 GB, 34-language suite baseline avg: 7.74) and `index-translate:35b` (22.3 GB, baseline avg: 7.77).
* **Keep Criteria**:
  - **Parity or Superiority**: Achieves relative parity or superiority against existing flagships:
    - Overall 34-language suite average $\ge 7.75$, OR
    - $\ge 40\%$ pairwise win/tie ratio against the best flagship per language, OR
    - $\ge 8.8$ on core high-resource tiers (Germanic, Romance, CJK).
  - Faster or equivalent throughput on AMD RX 9700 XT with stable VRAM footprint.
  - Zero systematic currency symbol fusion (`$%s` $\rightarrow$ `$s`) and zero HTML/XLIFF tag stripping.
  - Contextual homograph disambiguation (`label_close_adj` = `In der Nähe` / `Blízko`).
* **Drop Criteria**:
  - Preamble/echo artifacts (`Text: `, `<｜hy-Assistant...`) or hallucination loops on low-resource pairs.
  - Significantly worse quality than both 27B and 35B across non-CJK/Latin languages.

### 2. `translate-eu22b:latest` Gate (Midweight Comparison vs. 12B / 27B)
* **Domain Partitioning**: Performance is evaluated separately on **EU In-Domain** (20 European targets) and **Non-EU Out-of-Domain** (14 targets, including Arabic, CJK, and Indic varieties).
* **Benchmark Opponents**: `translategemma:12b` (8.1 GB) and `translategemma:27b` (17.4 GB).
* **Keep Criteria**:
  - **Parity or Superiority in EU Domain**: Performs on the same level or better than 12B/27B on European languages (Romance, Germanic, Slavic, Finno-Ugric) with clean formatting.
  - Zero currency fusion and zero markup tag corruption.
* **Drop Criteria**:
  - Slower than 12B without matching quality on key European targets.
  - Systematic failure on context-dependent homograph disambiguation.

---

## Phases 1–4: Autonomous Multi-Round Steering Tuning Loop

Once the fleet is locked from Pre-Phase B, the iterative tuning engine (`.pi/scripts/iterate_language_steering.js`) tunes stubborn languages on the surviving models.

### Anti-Cheating Invariants & Automated Linter
Before candidate prompts are dispatched to the GPU, `AntiCheatingLinter` enforces:
1. **Word Count Budget**: Hard limit $\le 65$ words (`\s+` tokens).
2. **Zero Lexical Cheating**: No `->` arrows, no term-substitution pairs (`"X" as/to "Y"`), no quotes of corpus phrases $\ge 8$ characters.
3. **Zero Negative Constraint Priming**: No negative prohibitions (`avoid`, `never use`, `do not write`, `rather than`, `instead of`, `no Spanish/Russian/etc.`).
4. **Pure Systemic Guidance Only**: Grammatical mood (vykanie with `-te`), morphological case government (partitive, genitive under negation), official alphabet inventories, and hyphenated clitic binding rules.

### Iterative Tuning State Machine (Per Language, up to 5 Rounds)
```
[Prior Round Failure Diagnostics]
             │
             ▼
     ┌───────────────┐
     │ Worker Engine │ ──> Accumulates active directives across Categories 1-5 (<= 65 words)
     └───────────────┘
             │
             ▼
 ┌───────────────────────┐
 │ Anti-Cheating Linter  │ ──(FAIL)──> Emergency sanitize & re-lint
 └───────────────────────┘
             │ (PASS)
             ▼
 ┌───────────────────────┐
 │ Remote GPU (Ollama)   │ ──> Translates 44 strings with keep_alive: 0 between models
 └───────────────────────┘
             │
             ▼
 ┌───────────────────────┐
 │ Gemini 3.8 Flash      │ ──> Multiset token pre-checks + linguistic rubric audit
 └───────────────────────┘
             │
             ▼
  ┌─────────────────────┐
  │ Convergence Gate    │
  └─────────────────────┘
     ├─ [Score >= 8.5, Tier in (GOOD, EXCELLENT), Integrity 10.0, 0 KOs] ──> SUCCESS: Early exit
     ├─ [Plateau: delta < +0.20 for 2 consecutive rounds]                 ──> HALT: Keep best round
     └─ [Defects persist && Round < 5]                                   ──> NEXT ROUND: Mutate prompt
```

### Persistence & Registry Updates
* Every round logs immutably to `.pi/eval_iterations/<target_tag>_<model_slug>/`:
  - `round_0_baseline.json`, `round_<N>_prompt.txt`, `round_<N>_translations.json`, `round_<N>_verdict.json`, `iteration_summary.json`.
* Winning prompts that beat baseline automatically update `.pi/eval_dataset/custom_steering_instructions.json` with a timestamped `.bak` backup via atomic rename.

---

## Required Script Updates for Pre-Phase A Execution (When Approved)
When Pre-Phase A execution is greenlit, the following adjustments will be applied:
1. Add `translate-hy30b:latest` (concurrency: 2) and `translate-eu22b:latest` (concurrency: 2) to `MODELS` in `.pi/scripts/run_steered_benchmark.js`.
2. Add output template handling for EuroLLM ChatML and Hunyuan prompt wrappers.
3. Update `run_subagent_reviews.js` to dispatch audits for the two new model slugs.

---

## Execution Outcome (Completed: 2026-11-12)

### 1. Pre-Phase A & B: Candidate Evaluation & Selection Gates
- **`translate-hy30b:latest`**: Evaluated across 34 languages (1,496 strings). Suite average score 6.50 (vs TG 27B: 7.74 | Index 35B: 7.77); pairwise parity ratio 5.9% (2/34 targets); 0 wins. **Verdict: 🔴 DROP**.
- **`translate-eu22b:latest`**: Evaluated across 34 languages (1,496 strings). EU In-domain average 5.18 (vs TG 12B: 7.17 | TG 27B: 8.13); 0 wins. **Verdict: 🔴 DROP**.
- **Fleet Decision**: Candidate models dropped. Production fleet locked to the established 4 models: Lightweight Duo (`translategemma:12b`, `index-translate:9b`) and Flagships (`translategemma:27b`, `index-translate:35b`).

### 2. Phases 1–4: Multi-Round Autonomous Steering Optimization
- Ran iterative tuning loop with `AntiCheatingLinter`, deterministic multiset pre-checks, and Gemini 3.8 Flash audits across stubborn targets.
- **Key Improvements**:
  - `fi` (Finnish): Score elevated to **8.42** (**GOOD**) on `index-translate:9b` (and 7.77 on 12B, up from 7.21).
  - `hu` (Hungarian): Score elevated to **8.25** (**GOOD**) on `index-translate:9b`, up from baseline 7.39.
  - `cnr-Latn` (Montenegrin Latin): Score elevated to **8.05** (**GOOD**) on `translategemma:12b`, up from 7.61.
  - `sk` (Slovak): Score elevated to **8.47** (**GOOD**) on `translategemma:12b`, up from 8.23.
  - `et` (Estonian): Score elevated to **7.90** (**GOOD**) on `translategemma:12b`, and **7.70** (**GOOD**) on `index-translate:9b`.
  - `lv` (Latvian): Score elevated to **7.82** (**GOOD**) on `index-translate:9b` (and 7.63 on 12B, up from 7.21).
  - `uz-Latn` (Uzbek Latin): Score elevated to **7.40** (**ACCEPTABLE**) on `index-translate:9b`, up from 6.36.
- **Registry & Safety**: Winning prompts updated in `.pi/eval_dataset/custom_steering_instructions.json` with backups (`.bak`). Regression guards prevented downgrades on unaffected languages.
- **Global Coverage**: 231 languages mapped in `.pi/eval_reports/dashboard.html`: 75 `small_viable`, 50 `heavy_required`, 1 `source_language` (`en`), and 105 `cloud_only`.
- **Plugin Code Integrity**: `src/` remains completely clean and untouched.