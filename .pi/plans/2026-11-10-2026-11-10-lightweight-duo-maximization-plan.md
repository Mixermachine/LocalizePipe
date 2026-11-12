---
title: "Complete 4-Model Quality & Steering Optimization Plan: 12B, 9B, 27B, and 35B"
status: draft
created: "2026-11-10T22:55:50.217Z"
type: feature
---

# Complete 4-Model Quality & Steering Optimization Plan: 12B, 9B, 27B, and 35B

## Executive Summary & Strategic Rationale
In baseline evaluations, **Index-Translate 35B** and **TranslateGemma 27B** established the production quality ceilings across 231 targets. This plan executes a comprehensive overnight evaluation across the **complete 4-model fleet**:
1. **`TranslateGemma 12B`**: Lightweight Western / Romance European and Scandinavian specialist.
2. **`Index-Translate 9B`**: Dense lightweight specialist for CJK, Cyrillic, and Eastern European scripts.
3. **`TranslateGemma 27B`**: Production heavyweight dense model for high-fidelity literary and complex European localization.
4. **`Index-Translate 35B`**: MoE flagship model for high-complexity syntax, agglutinative morphology, and low-resource edge cases.

**Primary Objectives**:
1. Measure the exact ceiling of the lightweight duo (`12B` + `9B`) under refined systemic steering against both heavy flagships (`27B` + `35B`).
2. Formulate empirical routing criteria for LocalizePipe: which languages can be safely handled by 12B/9B, and which strictly justify escalating to 27B or 35B.

---

## Technical Architecture & Prompt Invariants

### 1. Unified Prompt Sequencing & Attention Placement
Universal invariants are positioned early in the system message, and language-specific steering is placed at the prompt boundary immediately preceding `<|im_start|>user\nText: ...` to maximize autoregressive attention weight:

```
<|im_start|>system
You are a professional mobile application localization engine.
Translate from English to <LanguageName> (<LanguageTag>).
Return only translated text with zero commentary, preamble, or explanation.
Preserve all format specifiers and template variables (e.g., %s, %d, %1$s, %.1f, %.2f, %d%%, {username}, {orderId}) exactly in their original ASCII form.
Preserve all XML/HTML/XLIFF markup tags (e.g., <b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) and attributes exactly around corresponding words.
In ICU message patterns, preserve structural syntax keywords (#, count, plural, one, other) in ASCII.
Use additional context only to disambiguate the translation. Never echo it in the output.
Additional context: <Context>
Language-specific instructions: <PureSystemicSteering>
<|im_end|>
<|im_start|>user
Text: <SourceText>
<|im_end|>
<|im_start|>assistant
<think>
</think>
```

### 2. Pure Systemic Steering Guidelines ($\le 100$ Words)
- **Zero Lexical Cheating**: Strictly forbid `X for Y` vocabulary mapping (e.g., no *"translate save as 儲存"*).
- **Character Set Exclusivity**: Enforce script standards (e.g. for `zh-TW`: *"Write strictly in standard Traditional Chinese for Taiwan (繁體中文/正體字). Do not output any Simplified Chinese characters."*).
- **ASCII Exemption Clause**: For non-Latin scripts, explicitly enforce: *"Write all natural language in [Target Script]. Do not alter or transliterate ASCII format tokens (%s, %d) or code markup."*

### 3. Extended 44-String Test Corpus (Real-World SimpMusic, Element X, Thunderbird, & Long Form)
All models are evaluated on `.pi/eval_dataset/mobile_ui_strings_44.json` across 8 localization dimensions:
- Escaped literal percentages (`%d%%`).
- Named bracket template variables (`{username}`, `{orderId}`).
- Reorderable positional arguments with quotes (`%1$d of %2$d results for "%3$s"`).
- Inline HTML anchor tags with URL specifiers (`<a href="%s">...</a>`).
- Compact mobile navigation tab bar microcopy (`nav_tab_profile`).
- Discard confirmation semantics (`dialog_discard_confirm`).
- Double-precision currency filter bounds (`From $%.2f to $%.2f`).
- **SimpMusic real-world strings**:
  * Multi-line newline formatting with positional tokens (`Version %1$s available\nRelease: %2$s\n`).
  * Empty state gesture and spatial onboarding (`Tap the heart on any song to keep it here.`).
  * Parenthetical audio playback disabled states (`Add to queue (disabled while a radio or mix is playing)`).
  * Technical settings descriptions with fallback logic (`320kbps audio stream... falls back to default quality`).
  * App lifecycle restart warnings (`Changing language will close your app. Are you sure?`).
- **Element X & Thunderbird real-world strings**:
  * Accessibility & spoken TalkBack announcement (`Voice message, duration: %1$s, current position: %2$s`).
  * High-consequence E2EE cryptographic identity alerts (`%1$s's digital identity was reset. %2$s`).
  * Standard Android AOSP `<xliff:g id="...">` XML markup tags with quotes (`The account "<xliff:g id="account">%1$s</xliff:g>" will be removed from <xliff:g id="app_name">%2$s</xliff:g>`).
- **Long-Form Multi-Sentence Dialog**:
  * Multi-sentence narrative conflict resolution with embedded positional specifiers and quotation marks (`A full synchronization is required because your local database and the server at %1$s have diverged significantly. Choosing 'Upload' will overwrite your remote data with the %2$d items on this device. Choosing 'Download' will replace all local changes.`).

---

## Phased Overnight Execution Pipeline

### Stage 1: GPU Translation Execution (4 Models Sequentially)
Run on the gaming PC GPU (`192.168.178.41:11434`, `num_ctx = 2048`, safe concurrency `4` for 12B/9B, `2` for 27B/35B):
Evaluates the **34 custom-steered candidate languages** (1,496 strings/model) to establish whether 12B/9B can match 27B/35B on the previously struggling targets:
1. **TranslateGemma 12B** (`concurrency = 4`): 34 candidate targets using the 44-string corpus (~15 min).
2. **VRAM Eviction**: Strictly unload 12B via `/api/generate` (`keep_alive: 0`) and verify empty `/api/ps`.
3. **Index-Translate 9B** (`concurrency = 4`): 34 candidate targets using the 44-string corpus (~12 min).
4. **VRAM Eviction**: Strictly unload 9B via `/api/generate` (`keep_alive: 0`) and verify empty `/api/ps`.
5. **TranslateGemma 27B** (`concurrency = 2`): 34 candidate targets using the 44-string corpus (~25 min).
6. **VRAM Eviction**: Strictly unload 27B via `/api/generate` (`keep_alive: 0`) and verify empty `/api/ps`.
7. **Index-Translate 35B** (`concurrency = 2`): 34 candidate targets using the 44-string corpus (~20 min).
8. **VRAM Eviction**: Strictly unload 35B and verify empty `/api/ps`.

*Total GPU Compute Time*: **~70–75 minutes**.

### Stage 2: Parallel Subagent Review Fanout
- Concurrently audit all generated translations using `gemini-3.8-flash-high` subagents (`concurrency = 3`).
- Store outputs in isolated, versioned directories:
  * Translations: `.pi/eval_refined_translations/<model_slug>/`
  * Verdicts: `.pi/eval_refined_verdicts/<model_slug>/`

### Stage 3: Four-Way Comparative Synthesis
Generate `.pi/eval_reports/refined_four_model_matrix.md`:
1. **Head-to-Head Win Rates**: `12B` vs. `9B` vs. `27B` vs. `35B` across all evaluated candidate targets.
2. **Lightweight Duo Parity Ratio**: Percentage of languages where `max(12B, 9B)` achieves equivalent quality (`within 0.5 points`) to the heavy flagships (`27B` / `35B`).
3. **Flagship Exclusives**: Identification of the exact languages where `27B` or `35B` strictly justify their resource footprint over the lightweight duo.

### Stage 4: Targeted Steering Refinement Loop (Stubborn Languages)
1. **Gap Analysis**: Isolate any language target where neither 12B nor 9B reaches parity or an `ACCEPTABLE`/`GOOD` verdict.
2. **Failure Mode Diagnosis**: Inspect Gemini verdicts for specific root causes (e.g., script leakage, case agreement failure, or tag misalignment).
3. **Targeted Ablation**: Refine only the underperforming language's systemic steering prompt (strictly preserving $\le 100$ words and zero lexical cheating) and re-verify against the 44-string corpus.

---

## Verification & Acceptance Criteria
- [ ] Strictly single-model VRAM residency: 12B, 9B, 27B, and 35B are completely unloaded and verified via `/api/ps` before the next model loads.
- [ ] Zero lexical substitutions (`X -> Y`) across all steering prompts.
- [ ] Output sanitization strips stray `<think>` tags and outer quotes prior to Gemini audits.
- [ ] Complete comparative report saved to `.pi/eval_reports/refined_four_model_matrix.md`.
- [ ] Empirical routing thresholds clearly distinguish lightweight duo capabilities from flagship exclusives.
- [ ] Any stubborn language requiring Stage 4 iteration is tuned without lexical cheating.
