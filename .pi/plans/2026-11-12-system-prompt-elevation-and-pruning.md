---
title: "System Prompt Elevation & Steering Pruning: Non-Regression Quality Experiment (Cycle 2: Native Turn Tokens)"
status: done
created: "2026-11-12T11:09:24.286Z"
updated: "2026-11-12T13:40:00.000Z"
type: feature
---

# System Prompt Elevation & Steering Pruning: Non-Regression Quality Experiment (Cycle 2)

## Executive Summary
Following the empirical discovery in Canary Cycle 1 that raw completion prompts cause instruction leakage on TranslateGemma on short strings (`hint_email`), and that overly pruned prompts cause attention dilution on Index-Translate for fragile scripts (`ms-Arab`, `pa-Arab`, `as`), this updated plan implements:
1. **Model-Native Role Turn Token Templates**:
   - **TranslateGemma (12B/27B)**: Gemma-native turn delimiters (`<start_of_turn>user ... \n\n\n{text}<end_of_turn>\n<start_of_turn>model`), completely eliminating prompt leakage.
   - **Index-Translate (9B/35B)**: Native ChatML delimiters (`<|im_start|>system ... <|im_end|>\n<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`).
2. **Tail Attention Reinforcement for Fragile Targets**:
   - Retain compact, targeted positive reinforcement ($\le 25$ words) for script-vulnerable targets (`ms-Arab`, `pa-Arab`, `as`, `mi`, `eu`, `so`) positioned immediately preceding the text turn for maximum attention recency.
3. **A/B Non-Regression Re-Evaluation**:
   - Execute the 16-target Canary Cohort to verify that TranslateGemma leakage is eliminated and Index-Translate scores achieve non-inferiority across all targets.

---

## Current State & Baseline Data Availability
We possess complete, hash-verified baseline and steered datasets:
1. **Current Steered Reference Dataset**:
   - `index-translate:9b`: 104 evaluated targets in `.pi/eval_steered_verdicts/index-translate-9b/`
   - `translategemma:12b`: 84 evaluated targets in `.pi/eval_steered_verdicts/translategemma-12b/`
2. **Global Unsteered Baseline Reference**:
   - 231 evaluated targets across all 4 models in `.pi/eval_verdicts/`
3. **Interactive Fleet Baseline**:
   - `.pi/eval_reports/dashboard_data.json` and `.pi/eval_reports/refined_four_model_matrix.md`

All test runs utilize the standardized 44-string mobile UI corpus (`.pi/eval_dataset/mobile_ui_strings_44.json`), which rigorously tests format specifiers (`%s`, `%1$s`, `%.2f`), HTML markup (`<a>`, `<b>`), currency fusion (`$%s`), plurals (`#`), and disambiguation context.

---

## Technical Architecture & Prompt Redesign

### 1. Model-Native Turn Token Templates

#### A. Google TranslateGemma Native Template (12B & 27B)
TranslateGemma was trained with Gemma turn tokens and a triple-newline separator before raw text. Applying this structure provides an architectural boundary that prevents prompt leakage on short inputs:

```text
<start_of_turn>user
You are a professional mobile application UI localization engine.
Translate from English to {target_name} ({target_tag}).
Return only the translated text with zero commentary or preamble.

UI Register:
- Translate as concise, functional mobile microcopy.
- For interactive buttons, use standard concise mobile UI forms (imperative or infinitive as customary for the target platform).
- For alerts, titles, and dialogs, use standard clear UI phrasing.

Technical Invariants:
- Preserve all format specifiers and placeholders (%s, %1$s, %d, %.2f, %d%%, {name}, #{id}) as continuous, exact ASCII tokens without localized digits or inserted spaces. Keep preceding currency symbols ($%s) intact.
- Preserve all HTML/XML/XLIFF tags (<b>, </b>, <a href="...">, <xliff:g id="...">) and exact ASCII attributes around corresponding words; keep quotes inside tag attributes intact; every opened tag must be completely closed.
- In ICU message patterns, preserve syntax keywords (#, count, plural, one, other) in ASCII.
{context_clause}
{language_steering_clause}

Please translate the following English text into {target_name}:


{text}<end_of_turn>
<start_of_turn>model
```

#### B. Bilibili Index-Translate Native Template (9B & 35B)
Index-Translate utilizes ChatML delimiters with prefilled thinking suppression:

```text
<|im_start|>system
You are a professional mobile application UI localization engine.
Translate from English to {target_name} ({target_tag}).
Return only the translated text with zero commentary or preamble.

UI Register:
- Translate as concise, functional mobile microcopy.
- For interactive buttons, use standard concise mobile UI forms (imperative or infinitive as customary for the target platform).
- For alerts, titles, and dialogs, use standard clear UI phrasing.

Technical Invariants:
- Preserve all format specifiers and placeholders (%s, %1$s, %d, %.2f, %d%%, {name}, #{id}) as continuous, exact ASCII tokens without localized digits or inserted spaces. Keep preceding currency symbols ($%s) intact.
- Preserve all HTML/XML/XLIFF tags (<b>, </b>, <a href="...">, <xliff:g id="...">) and exact ASCII attributes around corresponding words; keep quotes inside tag attributes intact; every opened tag must be completely closed.
- In ICU message patterns, preserve syntax keywords (#, count, plural, one, other) in ASCII.
{context_clause}
{language_steering_clause}
<|im_end|>
<|im_start|>user
{text}<|im_end|>
<|im_start|>assistant
<think>
</think>
```

### 2. Tail-Reinforced Linguistic Steering Catalog (Cycle 2)
For high-resource controls (`de`, `fr`, `ja`, `es`), language steering remains empty (`""`).
For stubborn and script-fragile targets, instructions retain critical positive reinforcement ($\le 25$ words) positioned at the immediate tail:
- **`zh-TW`**: `Translate strictly into Traditional Chinese for Taiwan (繁體中文/正體字) with Taiwanese UI terminology.` (14 words)
- **`cs`**: `Use polite vykanie (-te) for action buttons and standard infinitive for dialogs.` (12 words)
- **`hu`**: `Attach vowel-harmony case suffixes to specifiers via a hyphen (e.g. %s-t, %.2f-tól).` (13 words)
- **`fi`**: `Apply partitive case accurately after numbers, under negation, and in deletion alerts.` (13 words)
- **`ms-Arab`**: `Write exclusively in Jawi (Arabic-based) script with standard Jawi orthography and clear right-to-left UI phrasing.` (16 words)
- **`pa-Arab`**: `Write exclusively in Shahmukhi (Perso-Arabic) script with standard Nastaliq character inventory and clear right-to-left UI phrasing.` (17 words)
- **`as`**: `Write exclusively in Assamese script using standard Assamese characters (ৰ, ৱ) and standard mobile UI terminology.` (16 words)
- **`eu`**: `Use concise imperative or infinitive forms for action buttons. Maintain accurate Basque ergative case alignment.` (15 words)
- **`cy`**: `Maintain standard Welsh VSO sentence order and apply initial consonant mutations accurately.` (12 words)
- **`nl`**: `Use standard Dutch spelling and maintain respectful neuter phrasing for dialogs.` (11 words)
- **`mi`**: `Use concise 2nd-person imperative forms for action buttons and standard infinitive for dialogs with appropriate macrons (tohutō).` (17 words)
- **`sq`**: `Use standard literary Albanian vocabulary and preserve standard diacritics (ë, ç).` (11 words)
- **`so`**: `Use concise action-oriented imperative verb forms for buttons and standard Somali Latin orthography.` (13 words)

---

## Non-Regression Gate Criteria
The elevated system prompt and pruned steering instructions must satisfy the following strict gates across the canary cohort compared to the current steered benchmark:
1. **Zero Knockout Regressions**: Zero script contamination, zero tag truncations, zero format specifier corruptions.
2. **Tier Non-Inferiority**: No target may drop from `EXCELLENT` $\rightarrow$ `GOOD`, or `GOOD` $\rightarrow$ `ACCEPTABLE`, or `ACCEPTABLE` $\rightarrow$ `NOT_RECOMMENDED`.
3. **Cohort Mean Parity**: Cohort aggregate mean delta must satisfy $\Delta \overline{\text{Score}} \ge 0.00$, with individual target regressions bounded to $\Delta \text{Score}_{\text{target}} \ge -0.20$ to account for LLM evaluator stochastic variance.
4. **Token Integrity Invariant**: Zero new token or tag defects. Targets previously at 10.0 must remain at 10.0, and any target below 10.0 must meet or exceed baseline token integrity.
5. **Control Target Invariance**: Unsteered control languages (`de`, `fr`, `ja`, `es`) must maintain $\ge 9.30$ (`EXCELLENT`) with zero syntax or format degradation.

---

## Execution Phases

### Phase 1: Canary Testbed & Pruned Registry Setup
- Create an isolated test harness in `.pi/scripts/test_elevated_system_prompt.js`.
- Construct the 16-target Canary Cohort representing all linguistic challenges:
  - **4 Unsteered Controls**: German (`de`), French (`fr`), Japanese (`ja`), Spanish (`es`).
  - **4 Script / Disambiguation Targets**: Traditional Chinese (`zh-TW`), Jawi Malay (`ms-Arab`), Shahmukhi Punjabi (`pa-Arab`), Assamese (`as`).
  - **4 Morphology & Agglutination Targets**: Czech (`cs`), Hungarian (`hu`), Finnish (`fi`), Basque (`eu`).
  - **4 High-Value Promoted Targets**: Dutch (`nl`), Māori (`mi`), Albanian (`sq`), Somali (`so`).
- Seed pruned pure-linguistic instructions ($\le 15$ words) for the 12 steered canary targets into `.pi/eval_dataset/custom_steering_instructions_pruned.json`.

### Phase 2: Canary GPU Generation (16 Targets $\times$ 2 Models)
- Run translations across `index-translate:9b` and `translategemma:12b` (32 runs, 1,408 strings) using the elevated system prompt and pruned instructions.
- Execute in titled desktop console window (`--window`) with live rolling status.
- Isolate outputs in `.pi/eval_elevated_translations/<model_slug>/<tag>.json`.

### Phase 3: Canary Audits & Pairwise Statistical Comparison
- Run deterministic pre-checks (multiset placeholders, HTML tag closure, currency preservation).
- Dispatch Gemini 3.8 Flash review fanout (concurrency 3) across all 32 verdict files in `.pi/eval_elevated_verdicts/`.
- Compile automated A/B pairwise comparative report (`.pi/eval_reports/elevated_prompt_canary_comparison.md`) measuring:
  - Pairwise $\Delta \text{Score}$ and $\Delta \text{Tier}$ vs. current state.
  - Word count reduction and token savings per call.
  - Pre-check invariant pass rate.

### Phase 4: Canary Selection Gate Decision
- Evaluate results against Non-Regression Gate Criteria:
  - **PASS**: Proceed to full fleet pruning and production recommendation.
  - **FAIL**: If any target regresses, identify the exact missing clause, reinforce the elevated prompt, and re-test.

### Phase 5: Full Fleet Migration & Integration (When Approved)
- If Phase 4 passes, prune instructions across all remaining 92 steered languages in `custom_steering_instructions.json`.
- Re-run full fleet dashboard synthesis (`generate_dashboard.js`) and report matrix (`refined_four_model_matrix.md`).
- Formulate production updates for `LocalAiTranslationService.kt`:
  - Update `buildPrompt` with the elevated system prompt.
  - Implement model-specific ChatML prompt wrapping and `<think>` token filtering for Index-Translate.
  - Supply human-readable display names alongside BCP-47 tags in the prompt header.
- Verify plugin code compiles and all Gradle tests pass.

---

## Acceptance Criteria
- 100% of canary targets meet or exceed baseline/current tiers.
- Format specifier and HTML tag integrity is 100% (10.0/10.0).
- Average steering instruction length is reduced by $> 65\%$ (from ~42 words down to ~12 words).
- Zero modifications to production `src/` files until Phase 5 is explicitly greenlit.

---

## Experimental Findings & Gate Outcome (2026-11-12)

**Gate Verdict: 🔴 FAIL — REJECT FULL FLEET MIGRATION**

The canary experiment successfully protected the production registry from a major regression. The empirical results revealed two critical architectural insights:

1. **TranslateGemma 12B System Prompt Leakage**:
   - Because TranslateGemma is a raw text completion model without native ChatML `<|im_start|>system` delimiters, passing a long, multi-line bulleted system prompt causes prompt instruction leakage on short inputs (e.g. `hint_email: e.g. name@example.com`).
   - The model translated the entire English system prompt into French, Spanish, etc., leaking `%s`, `%1$s`, `%.2f` tokens and triggering 5.0/10 token integrity knockouts across 10 of 16 targets.
2. **Attention Dilution on Stubborn Targets in Index-Translate 9B**:
   - ChatML successfully protected Index-Translate from prompt leakage and produced massive gains on major unsteered European controls (Spanish `es` jumped +1.93 to **9.89**, French `fr` jumped +2.09 to **8.91**, German `de` jumped +0.92 to **8.73**).
   - However, for fragile/script-ambiguous targets (`ms-Arab`, `pa-Arab`, `as`, `mi`, `eu`, `so`), moving specific invariants into a long global prompt diluted attention recency. Without tightly coupled tail instructions, `ms-Arab` and `pa-Arab` regressed back to script knockouts (Latin and Gurmukhi drift).
3. **Architecture Decision**:
   - **Do NOT migrate to a unified long system prompt with pruned instructions**.
   - Keep `custom_steering_instructions.json` in its verified, self-contained 104-target form where instructions stay tightly focused at the prompt tail.
   - For Index-Translate 9B, ChatML system prompts can be used for unsteered major languages, but steered languages must retain their full self-contained instructions.
   - The 104-target winning registry remains completely safe and untouched.