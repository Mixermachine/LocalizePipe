---
title: "Multilingual LLM Quality Evaluation Plan: TranslateGemma & Index-Translate"
status: draft
created: "2026-11-10T00:14:44.935Z"
type: feature
---

# Multilingual LLM Quality Evaluation Plan: TranslateGemma & Index-Translate

## Overview
A decoupled, two-phase pipeline designed for high resilience, unattended execution, exact production fidelity, and comparative multi-model evaluation across TranslateGemma and Index-Translate models:
1. **Phase A: Ollama Translation Runner Script (`.pi/scripts/run_ollama_translations.js`)**:
   - Supports multiple models with model-namespaced artifact routing (`.pi/eval_translations/<model_slug>/<target_tag>.json`).
   - Executes all 25 mobile app test strings individually (strictly 1 string per prompt, no array batching).
   - Tailors prompt format and stop tokens to the active model family (TranslateGemma vs Index-Translate `instTrans`).
   - **Strict VRAM Single-Model Exclusivity**: Queries `/api/ps` and unloads any running model (`keep_alive: 0`) before loading the target model, and evicts it immediately after completion. Exactly one LLM in VRAM at any time.
   - Worker pool concurrency = 3 (keeps 2 active GPU context slots saturated + 1 staged in Ollama's HTTP buffer with zero idle bubble).
   - Atomic per-language JSON output with instant resume on restart.
2. **Phase B: Bounded Subagent Review Dispatcher (`.pi/scripts/run_subagent_reviews.js`)**:
   - Evaluates completed translation files for the selected model (`.pi/eval_verdicts/<model_slug>/<target_tag>.json`).
   - Spawns isolated `gemini-3.8-flash-high` subagents with strictly bounded concurrency (max 3).
   - Pre-computes deterministic placeholder and markup integrity checks.
   - Enforces hard knock-out rules (`script_fidelity < 9.0` or `tokens < 7.0` $\to$ `NOT_RECOMMENDED`).
   - Generates mandatory `low_rating_explanation` root-cause diagnostics for any low-rated language (`ACCEPTABLE` or `NOT_RECOMMENDED`).

---

## Evaluated Model Families & Specifications

| Model Identifier | Base Architecture | Param Count / Type | GGUF Quant | VRAM Footprint | Target Languages | Canonical Prompt Template |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`translategemma:27b`** | Gemma 2 (Google) | 27B Dense | Q4_K_M (17 GB) | ~18.5 GB | 185 (NLLB/BCP-47) | Direct prefix: `Translate from <src> to <tgt>.\nReturn only translated text.\n...` |
| **`translategemma:12b`** | Gemma 2 (Google) | 12B Dense | Q4_K_M (8.1 GB) | ~9.5 GB | 185 (NLLB/BCP-47) | Direct prefix: `Translate from <src> to <tgt>.\nReturn only translated text.\n...` |
| **`Index-Translate-9B`** | Qwen 3.5 (Bilibili) | 9B Dense | Q4_K_M (5.78 GB) | ~7.2 GB | 150 (ISO / Names) | `instTrans` with Hard/Soft constraints, thinking disabled |
| **`Index-Translate-35B-A3B`** | Qwen 3.5 (Bilibili) | 35B MoE (3B active) | Q4_K_M (21.71 GB) | ~23.0 GB | 150 (ISO / Names) | `instTrans` with Hard/Soft constraints, thinking disabled |

---

## Strict Ollama VRAM Unloading & Single-Model Exclusivity

Because running a 27B dense model or a 35B MoE model consumes 18–23 GB of VRAM, loading multiple models simultaneously causes immediate CUDA out-of-memory errors or severe performance degradation from CPU memory paging.

### Unloading Protocol
1. **Pre-flight Eviction**:
   Before initiating translation generation, query `GET http://localhost:11434/api/ps`. For every active model returned in `models[]`, issue:
   ```json
   POST /api/generate
   {
     "model": "<running_model_name>",
     "keep_alive": 0
   }
   ```
   Poll until `models[]` is empty (confirmed VRAM cleared).
2. **Dedicated Single Model Execution**:
   Run the test battery for the requested model with `keep_alive: "30m"`.
3. **Post-flight / Cleanup Eviction**:
   On run settlement, script cancellation, or fatal error, issue `POST /api/generate` with `keep_alive: 0` for the active model.

---

## Index-Translate Technical Calling Conventions

Index-Translate models are built on Qwen 3.5 and trained on the canonical **instTrans** format.

### 1. Ollama Model Import Options
- **Method A: Direct Hugging Face GGUF Pull**:
  ```bash
  # 9B Dense (5.78 GB):
  ollama pull hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M

  # 35B MoE (21.71 GB):
  ollama pull hf.co/IndexTeam/Index-Translate-35B-A3B-preview-GGUF:Q4_K_M
  ```
- **Method B: Custom Modelfile with ChatML & Thinking Disabled**:
  ```dockerfile
  FROM ./Index-Translate-9B.Q4_K_M.gguf
  TEMPLATE """{{ if .System }}<|im_start|>system
  {{ .System }}<|im_end|>
  {{ end }}{{ if .Prompt }}<|im_start|>user
  {{ .Prompt }}<|im_end|>
  {{ end }}<|im_start|>assistant
  {{ .Response }}<|im_end|>"""
  PARAMETER temperature 0.0
  PARAMETER stop "<|im_start|>"
  PARAMETER stop "<|im_end|>"
  ```

### 2. Prompt Construction (Canonical `instTrans`)
When the runner targets an Index-Translate model (`--model=index-translate*`):
```text
请将以下文本翻译成{target_language}，并且严格遵循所有约束要求。

【源文】
{source_text}

【约束要求】
1. 【硬性要求】保持变量占位符和 XML/HTML 标签完全不变（如 %1$s, %d, {name}, <b>, </b>）
2. 【注意】使用此语境进行消歧义，但不要在输出中提及：{context}

只输出译文，不要有任何额外说明。
```

### 3. Post-Processing & `<think>` Stripping
Because Qwen 3.5 base models can emit chain-of-thought blocks, the response handler applies:
- `strip_think()`: Drops any leading `<think>...</think>` block before returning the translation.
- `normalizeTranslationToSource()`: Strips unintended trailing period if source has none; aligns ellipses (`...` $\to$ `…`).

---

## 4 Quality Tiers & Color-Coding System

| Quality Tier | Badge Emoji (Reports) | Terminal ANSI | Dark Theme Hex | Light Theme Hex (WCAG AA) | IntelliJ UI / Semantic | Description |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`EXCELLENT`** | 🟢 | `\x1b[32m` (Bright Green) | `#57B67B` | `#369B5C` | Success Emerald | Native mobile UI quality, zero script/placeholder defects, ready for production without edits. |
| **`GOOD`** | 🔵 | `\x1b[34m` (Cyan / Blue) | `#589DF6` | `#3574F0` | Primary Info Blue | Natural and accurate, correct script, placeholders intact. Ready with optional light proofreading. |
| **`ACCEPTABLE`** | 🟡 | `\x1b[33m` (Amber / Yellow) | `#E5B842` | `#8A6600` | Warning Amber | Functional and understandable, but slightly stiff or literal. Requires human review before shipping. |
| **`NOT_RECOMMENDED`** | 🔴 | `\x1b[31m` (Ruby / Red) | `#E26D6D` | `#D63638` | Error Crimson | Severe issues: wrong script/alphabet, language drift, corrupted placeholders, or gibberish. |

---

## The 25 Mobile UI Test Strings Specification (`.pi/eval_dataset/mobile_ui_strings_25.json`)

1. `btn_save`: "Save changes" | "Primary action button on user profile editing screen"
2. `btn_discard`: "Discard draft" | "Button inside a message compose discard alert"
3. `toggle_notif`: "Turn on notifications" | "Settings toggle switch description label"
4. `badge_stock`: "In stock" | "Product availability status badge on e-commerce catalog"
5. `status_offline`: "Offline" | "Network status indicator chip in header bar"
6. `status_active`: "Active now" | "Chat avatar online status indicator"
7. `nav_close_verb`: "Close" | "Action button on modal dialog header to dismiss the window"
8. `label_close_adj`: "Close" | "Proximity label indicating nearby location (e.g. 'Close to you')"
9. `search_loading`: "Searching…" | "Search screen loading state with ellipsis indicating progress"
10. `fmt_greeting_single`: "Welcome back, %s!" | "Greeting banner on dashboard where %s is the user's first name"
11. `fmt_multi_hetero`: "Uploaded by %s • %d views" | "Video metadata subtitle under video player"
12. `fmt_positional_reorder`: "%1$s invited %2$s to %3$s" | "Social activity feed item testing argument reordering in SOV/VSO languages"
13. `fmt_onboarding_step`: "Step %1$d of %2$d: Enter your phone number" | "Onboarding multi-step wizard step indicator"
14. `fmt_filesize_float`: "Download complete (%.1f MB)" | "Download notification completion summary"
15. `fmt_relative_time`: "Last updated %s ago" | "Feed refresh timestamp where %s is a time span like '5 minutes'"
16. `fmt_plural_unread`: "You have %d unread messages" | "Notification pill where %d is an integer count (plural agreement)"
17. `fmt_bidi_remaining`: "%1$s: %2$d items remaining" | "Inventory status line with mixed LTR/RTL token boundary"
18. `fmt_icu_items`: "{count, plural, one{# item} other{# items}}" | "ICU message format string syntax preservation test"
19. `hint_email`: "e.g. name@example.com" | "Placeholder ghost text inside email text input field"
20. `err_required`: "This field is required." | "Form submission validation error below an empty required input"
21. `err_password_rule`: "Password must be at least 8 characters and contain at least one number." | "Validation error message displayed beneath password registration input"
22. `dialog_delete_account`: "Delete account? All your personal data and active subscriptions will be permanently removed. This action cannot be undone." | "Confirmation dialog title and body when user requests permanent account deletion"
23. `dialog_permission_location`: "Allow app to access your location while using the app?" | "System runtime permission modal body for GPS access"
24. `paywall_subscription_pricing`: "$%s / month, cancel anytime" | "Subscription tier pricing button where %s is a localized price like 9.99"
25. `legal_terms_html`: "By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>." | "Legal disclaimer footer with HTML bold tags preserved strictly"

---

## Phase B: Subagent Review Dispatcher & Rubric

- **Concurrency**: Bounded queue with exactly 3 subagents running concurrently.
- **Model**: `router-group/gemini-3.8-flash-high`.
- **Target**: Evaluates `.pi/eval_translations/<model_slug>/<target_tag>.json` and outputs `.pi/eval_verdicts/<model_slug>/<target_tag>.json`.
- **Instruction**:
  - Exclude valid technical tokens (`%1$s`, `<b>`, `Wi-Fi`, `PDF`, `MB`, `name@example.com`, `$`, `•`) from script contamination penalties.
  - Evaluate across:
    1. `lexical_ui_naturalness` (1.0 - 10.0)
    2. `grammar_morphology` (1.0 - 10.0)
    3. `script_fidelity` (1.0 - 10.0)
    4. `placeholder_markup_integrity` (1.0 - 10.0)
- **Deterministic Hard Knock-Out Gating**:
  - If `script_fidelity < 9.0` (script contamination/wrong alphabet): **Tier forced to `NOT_RECOMMENDED`**.
  - If `placeholder_markup_integrity < 7.0` (broken `%s`, `%d`, `<b>`): **Tier forced to `NOT_RECOMMENDED`**.
  - If `placeholder_markup_integrity < 10.0` (minor spacing anomaly): **Tier capped at `ACCEPTABLE`**.
  - When gates pass:
    $$\text{overall\_score} = 0.55 \times \text{lexical\_ui\_naturalness} + 0.45 \times \text{grammar\_morphology}$$
    - $\ge 9.0$: **`EXCELLENT`**
    - $7.5 - 8.9$: **`GOOD`**
    - $6.0 - 7.4$: **`ACCEPTABLE`**
    - $< 6.0$: **`NOT_RECOMMENDED`**
- **Low-Rating Diagnostic Field (`low_rating_explanation`)**:
  - Mandatory field whenever a target is rated `ACCEPTABLE` or `NOT_RECOMMENDED`.
  - The reviewer subagent documents the exact root cause of failure (e.g., catastrophic language drift, wrong alphabet, grammatical morphology breakdown, literal phrasing, untranslated English, or corrupted placeholders).
  - Saved in the verdict JSON and highlighted in the terminal summary report and final quality matrix.
