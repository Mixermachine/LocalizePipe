---
title: "Canary Regression Remediation Plan: Native Alignment & Reinforced Compact Steering"
status: draft
created: "2026-11-12T13:03:23.946Z"
type: feature
---

# Canary Regression Remediation Plan: Native Alignment & Multi-Round Steering Optimization

## Executive Summary
This plan remediates the regressions observed during the Canary evaluation across all 16 affected languages through an autonomous **Multi-Round Iterative Optimization System**.

Analysis revealed two distinct root causes:
1. **TranslateGemma Fluency Penalty**: TranslateGemma was evaluated with a bulky, 150-word multi-paragraph English instruction block that deviated heavily from Google's pretraining format, depressing baseline fluency on major European controls (`de`, `fr`, `es`).
2. **Index-Translate Steering Stripping**: In the 12 steered targets (`zh-TW`, `as`, `cs`, `hu`, `fi`, `eu`, `nl`, `mi`, `sq`, `so`, `ms-Arab`, `pa-Arab`), aggressive pruning removed the specific orthographic and morphological enforcement levers (e.g. Traditional glyph exclusivity for `zh-TW`, character inventory `(ৰ, ৱ)` for `as`, action imperatives for `mi`, and vykanie for `cs`), causing models to default to pretraining biases.

This plan restores quality by implementing:
1. **Clean Native Prompt Alignment**: Streamlined Google pretraining format for TranslateGemma; clean ChatML with thinking suppression for Index-Translate.
2. **Flexible Steering Budget Headroom**: While initial compact prompts start at 20–28 words, the engine is authorized to expand steering instructions up to **45 words** (well within the hard ceiling of 65 words and zero lexical cheating) if additional targeted positive constraints are necessary to eliminate knockouts or guarantee tier parity.
3. **Multi-Round Iteration Loop (Up to 3 Rounds)**: Any target failing to achieve tier parity or triggering a knockout on Round 1 automatically undergoes mutation and re-evaluation until convergence or plateau.

---

## Target Scope: All 16 Affected Languages

### Group 1: High-Resource Controls (4 Targets)
Goal: Eliminate the fluency penalty on TranslateGemma and maintain the native ChatML gains on Index-Translate.
- **German (`de`)**: Restore $\ge 9.50$ on 12B; maintain $\ge 8.50$ on 9B.
- **French (`fr`)**: Restore $\ge 9.50$ on 12B; maintain $\ge 8.00$ on 9B.
- **Spanish (`es`)**: Restore $\ge 9.50$ on 12B; maintain $\ge 9.60$ on 9B.
- **Japanese (`ja`)**: Maintain $\ge 8.50$ on both models.

### Group 2: Script-Fragile Targets (4 Targets)
Goal: Eliminate script drift and glyph contamination knockouts.
- **Traditional Chinese (`zh-TW`)**: Restore $\ge 9.00$ (EXCELLENT) by reinstating Traditional character exclusivity.
- **Assamese (`as`)**: Restore $\ge 8.00$ (GOOD) by reinstating distinct Assamese character inventory `(ৰ, ৱ)`.
- **Jawi Malay (`ms-Arab`)**: Re-establish Jawi script exclusivity and right-to-left layout enforcement.
- **Shahmukhi Punjabi (`pa-Arab`)**: Re-establish Perso-Arabic/Nastaliq exclusivity to prevent Gurmukhi drift.

### Group 3: Morphology & Case Targets (4 Targets)
Goal: Restore grammatical case, agreement, and platform register.
- **Czech (`cs`)**: Restore $\ge 8.50$ (EXCELLENT) by reinstating polite vykanie (`-te`) and infinitive dialogs.
- **Hungarian (`hu`)**: Reinstate vowel-harmony case suffix binding to specifiers via hyphens (`%s-t`).
- **Finnish (`fi`)**: Reinstate partitive case government under numbers, negation, and deletion alerts.
- **Basque (`eu`)**: Restore $\ge 8.00$ (GOOD) by reinstating concise imperatives and ergative case alignment.

### Group 4: Promoted Targets (4 Targets)
Goal: Recover lightweight model parity on targets promoted from heavy models.
- **Māori (`mi`)**: Restore $\ge 8.50$ (EXCELLENT) by reinstating 2nd-person action button imperatives.
- **Albanian (`sq`)**: Restore $\ge 8.00$ (GOOD) by reinstating grammatical gender agreement and diacritics (`ë, ç`).
- **Somali (`so`)**: Restore $\ge 8.00$ (GOOD) by reinstating action imperatives and authentic UI vocabulary.
- **Dutch (`nl`)**: Maintain $\ge 8.40$ (GOOD) with respectful neuter phrasing and action button imperatives.

---

## Architecture & Prompt Refinements

### 1. Dual-Track Native Prompt Alignment

#### TranslateGemma Prompt Envelope
Adheres directly to Google's official pretraining structure, removing bulky multi-paragraph boilerplate while preserving essential formatting invariants:
```text
<start_of_turn>user
You are a professional English to {target_name} ({target_tag}) mobile application translator.
Return only the translated text with zero commentary or preamble.
Preserve all format specifiers (%s, %1$s, %d, %.2f) and HTML/XML tags exactly.
{language_steering_clause}
{context_clause}
Please translate the following English text into {target_name}:


{text}<end_of_turn>
<start_of_turn>model
```

#### Index-Translate Prompt Envelope
Uses clean Qwen 2.5 ChatML with suppressed thinking tags:
```text
<|im_start|>system
You are a professional mobile application UI localization engine.
Translate from English to {target_name} ({target_tag}).
Return only the translated text with zero commentary or preamble.
Preserve all format specifiers (%s, %1$s, %d, %.2f) and HTML/XML tags exactly.
{language_steering_clause}
{context_clause}<|im_end|>
<|im_start|>user
{text}<|im_end|>
<|im_start|>assistant
<think>
</think>
```

### 2. Flexible Steering Budget & Reinforced Catalog
* **Budget Policy**: Initial candidate instructions target 20–28 words. For stubborn targets where script or morphological compliance requires additional reinforcement, the optimizer is authorized to expand up to **45 words** (strictly $\le 65$ words hard ceiling, zero lexical cheating, zero negative priming).
* **Initial Seed Profiles**:
- **`zh-TW`**: `Translate strictly into standard Traditional Chinese for Taiwan (繁體中文/正體字). All characters must be Traditional Chinese; never use Simplified Chinese characters. Maintain Taiwanese mobile UI terminology.` *(25 words)*
- **`as`**: `Write exclusively in Assamese script using authentic Assamese characters (ৰ, ৱ). Maintain standard Assamese mobile UI terminology and standard noun case markings.` *(22 words)*
- **`mi`**: `Use concise 2nd-person imperative forms for action buttons and standard infinitive for dialogs. Preserve standard Māori tohutō macrons (ā, ē, ī, ō, ū).` *(23 words)*
- **`cs`**: `Use concise polite imperative verb forms (vykání with -te) for action buttons and standard infinitive for dialogs. Maintain natural Czech mobile phrasing.` *(22 words)*
- **`eu`**: `Use concise imperative or standard infinitive forms for action buttons. Maintain accurate Basque ergative case alignment and authentic mobile UI vocabulary.` *(21 words)*
- **`sq`**: `Use concise action-oriented imperative verb forms for buttons and clear phrasing for alerts. Preserve standard Albanian grammatical gender and diacritics (ë, ç).` *(22 words)*
- **`so`**: `Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Preserve authentic standard Somali mobile UI vocabulary.` *(20 words)*
- **`ms-Arab`**: `Translate strictly into standard Malay written exclusively in Jawi (Arabic-based) script right-to-left. All output must be in standard Jawi characters; do not write in Latin.` *(25 words)*
- **`pa-Arab`**: `Translate strictly into standard Western Punjabi written exclusively in Shahmukhi (Perso-Arabic) script right-to-left. All output must be in Perso-Arabic script; do not write in Gurmukhi.` *(25 words)*
- **`hu`**: `Attach Hungarian vowel-harmony case suffixes to specifiers via a hyphen (e.g. %s-t, %.2f-tól) without altering specifier tokens. Use concise action buttons.` *(22 words)*
- **`fi`**: `Apply partitive case accurately after numbers, under negation, and in deletion alerts. Use concise 2nd-person imperative forms for action buttons.` *(21 words)*
- **`nl`**: `Use concise action-oriented imperative verb forms for buttons and clear standard infinitive for dialogs. Maintain standard Dutch mobile microcopy conventions.` *(20 words)*

---

## Execution Phases

### Phase 1: Testbed & Native Envelope Synchronization
- Update `.pi/eval_dataset/custom_steering_instructions_pruned.json` with the 12 reinforced candidate instructions (all linter-clean positive canonical forms).
- Synchronize prompt builders across test scripts:
  - Update `.pi/scripts/test_elevated_system_prompt.js` with Google's streamlined TranslateGemma envelope and clean Index-Translate ChatML envelope.
  - Update `buildSteeredPrompt` in `.pi/scripts/iterate_language_steering.js` to use identical dual-track native envelopes for Phase 4 iterations.

### Phase 2: Canary GPU Generation (Round 1: 16 Targets $\times$ 2 Models)
- Run translations across `translategemma:12b` and `index-translate:9b` (32 runs, 1,408 strings) in the visible desktop console window (`--window`).
- Save outputs to `.pi/eval_remediated_translations/<model_slug>/<tag>.json`.

### Phase 3: Automated Audits & Gap Analysis (Round 1)
- Run deterministic pre-checks and Gemini 3.8 Flash audits across all 32 runs into `.pi/eval_remediated_verdicts/`.
- Identify any targets with residual regressions, knockouts, or missing score parity.
- Exempt controls: High-resource controls (`de`, `fr`, `es`, `ja`) remain unsteered (`""`) and are never fed into `PromptMutationEngine`.

### Phase 4: Autonomous Multi-Round Iterative Tuning (Rounds 2–3)
- For any of the 12 steered targets that fail non-regression criteria on its viable model in Round 1:
  - Feed failure diagnostics into `PromptMutationEngine`.
  - Expand steering instruction using authorized budget headroom (up to 45 words) to supply the specific missing constraint.
  - Re-generate and re-audit via subagents (up to 3 rounds max).
  - Explicit rollback: If a mutation round regresses score or tier, revert to `bestRound.prompt`.
  - Plateau stop: halt if $\Delta < +0.20$ for two consecutive rounds.
  - Winning prompts persist with `.bak` safety backups.

### Phase 5: Final Non-Regression Gate Analysis & Report Synthesis
- Generate full comparative matrix (`.pi/eval_reports/canary_remediation_comparison.md`) comparing best rounds against original baselines.
- Verify all 5 Non-Regression Gates:
  1. Controls on TranslateGemma restored ($\ge 9.30$).
  2. Controls on Index-Translate maintain elevated scores (`de >= 8.40`, `fr >= 7.60`, `ja >= 8.60`, `es >= 9.60`).
  3. Zero knockouts across all 16 languages.
  4. 100% token integrity (10.0 / 10.0).
  5. Tier non-inferiority across all 12 steered targets on their viable model routes.

---

## Acceptance Criteria
- 100% of canary targets meet or exceed original baseline tiers.
- Zero prompt leakage on TranslateGemma (`hint_email` clean).
- Zero script drift knockouts.
- Plugin code in `src/` remains completely clean and untouched.