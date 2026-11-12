---
title: "True Apples-to-Apples Baseline & Remediation Comparison Plan"
status: draft
created: "2026-11-12T15:04:14.803Z"
updated: "2026-11-12T15:07:39.644Z"
type: feature
---

# True Apples-to-Apples Baseline & Remediation Comparison Plan

## Executive Summary
Previous evaluations compared canary results on the expanded 44-string stress corpus (`mobile_ui_strings_44.json`) against historical baselines that were either evaluated on a simpler 25-string corpus (`mobile_ui_strings_25.json`) or scored using a different composite formula. 

This plan establishes a **true, empirical, apples-to-apples "Before vs. After" benchmark** across the 5 regressed languages (`de`, `fr`, `zh-TW`, `fi`, `nl`). Both "Before" and "After" runs will be evaluated on the **exact same 44-string stress dataset**, using the **exact same GPU host (`192.168.178.41:11434`)**, with real-time visible console progress, and audited by the **exact same reviewer (`router-group/gemini-3.8-flash-high`)** under identical scoring logic.

---

## Target Scope: The 5 Regressed Languages

| Target Tag | Language | Model Route | Prior Baseline Steering | Remediation Steering |
| :---: | :--- | :--- | :--- | :--- |
| **`de`** | German | `translategemma:12b` & `index-translate:9b` | Unsteered (`""`) | Trimmed Polished Directive (26w) |
| **`fr`** | French | `translategemma:12b` & `index-translate:9b` | Unsteered (`""`) | Concise Idiomatic Directive (24w) |
| **`zh-TW`** | Traditional Chinese | `index-translate:9b` | Original Verbose Steering (37w) | Reinforced Taiwanese Directive (23w) |
| **`fi`** | Finnish | `index-translate:9b` | Original Verbose Steering (60w) | Tailored Case & Token Directive (35w) |
| **`nl`** | Dutch | `index-translate:9b` & `translategemma:12b` | Original Verbose Steering (38w) | Action & Specifier Directive (34w) |

---

## Dual Setup Definition (Controlled Experiment)

### 1. "Before" Setup (True Production Baseline)
* **Prompt Envelope**: The original flat text prompt from `LocalAiTranslationService.kt`:
  ```text
  Translate from English to {targetName} ({targetTag}).
  Return only translated text.
  Preserve placeholders exactly (e.g. %1$s, %d, {name}).
  Preserve XML tags exactly.
  Language-specific instructions: {original_steering_instruction}
  Additional context: {context}
  Text: {text}
  ```
* **Steering Instructions**: Loaded strictly from `.pi/eval_dataset/custom_steering_instructions.json` (original 104-target registry).
* **Storage Isolation**:
  * Translations: `.pi/eval_true_baseline_translations/<model_slug>/<tag>.json`
  * Verdicts: `.pi/eval_true_baseline_verdicts/<model_slug>/<tag>.json`

### 2. "After" Setup (Native Envelope & Refined Steering)
* **Prompt Envelope**: Dual-track model-native turn envelopes:
  * **TranslateGemma 12B**: Google pretraining format (`<start_of_turn>user ... \n\n\n{text}<end_of_turn>\n<start_of_turn>model\n`) with source trailing-period alignment.
  * **Index-Translate 9B**: Qwen 2.5 ChatML format (`<|im_start|>system ... <|im_end|>\n<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`).
* **Steering Instructions**: Loaded from `.pi/eval_dataset/custom_steering_instructions_pruned.json` (refined canonical directives).
* **Storage Isolation**:
  * Translations: `.pi/eval_remediated_translations/<model_slug>/<tag>.json`
  * Verdicts: `.pi/eval_remediated_verdicts/<model_slug>/<tag>.json`

---

## Execution Phases

### Phase 1: Testbed Implementation (`eval_true_baseline.js`)

### Phase 1: Testbed Implementation (`eval_true_baseline.js`)
- Create dedicated script `.pi/scripts/eval_true_baseline.js`.
- Implements:
  - Exact Kotlin production prompt builder (`buildProductionPrompt`).
  - Target filtering (`--targets=de,fr,zh-TW,fi,nl`).
  - Windows visible console window spawning (`--window`) using `cmd.exe /c` so the console automatically closes upon completion without leaving leftover open terminal windows.
  - Sequential model unloading and loading via `/api/generate` (`keep_alive: 0`) and `/api/ps` verification.
  - Subagent review fanout using `router-group/gemini-3.8-flash-high` with concurrency 3.

### Phase 2: True Baseline Generation & Audits
- Run `node .pi/scripts/eval_true_baseline.js --targets=de,fr,zh-TW,fi,nl --force --window`.
- Output: 10 translation files and 10 verdict files into `.pi/eval_true_baseline_*`.

### Phase 3: True Apples-to-Apples Comparison & Reporting
- Generate comparative report (`.pi/eval_reports/true_baseline_vs_remediation_comparison.md`).
- Metric-by-metric comparison:
  1. **Prompt Leakage Incidence** (e.g. `hint_email`, `btn_discard`).
  2. **Token & Tag Integrity Score** (0.0 to 10.0).
  3. **Lexical Naturalness Score** (0.0 to 10.0).
  4. **Grammar & Morphology Score** (0.0 to 10.0).
  5. **Composite Score & Tier Shift** ($\Delta \text{Score}$, $\Delta \text{Tier}$).
  6. **Token Speed & Latency** (tokens/sec).

---

## Acceptance Criteria
- 100% of "Before" and "After" runs are evaluated on identical 44 strings.
- Bounded concurrency, single model in VRAM at a time.
- Both runs audited under identical formula and reviewer model.
- Visible console window active throughout execution.
- Plugin code in `src/` remains completely clean and untouched.