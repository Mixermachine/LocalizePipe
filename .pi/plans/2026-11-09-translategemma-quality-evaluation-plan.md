---
title: "TranslateGemma Multilingual Quality Evaluation Plan"
status: draft
created: "2026-11-09T23:20:33.755Z"
updated: "2026-11-10T00:06:43.295Z"
type: feature
---

# TranslateGemma Two-Phase Evaluation Architecture & Quality Color-Coding Plan

## Overview
A decoupled, two-phase pipeline designed for high resilience, unattended execution, exact production fidelity, and minimal orchestrator overhead:
1. **Phase A: Ollama Translation Runner Script (`.pi/scripts/run_ollama_translations.js`)**:
   - Executes all 25 mobile app test strings individually (strictly 1 string per prompt, no array batching) using LocalizePipe's exact production prompt template and post-normalization.
   - Worker pool concurrency = 3 (keeps 2 active GPU context slots saturated + 1 staged in Ollama's HTTP buffer with zero idle bubble).
   - Atomic per-language JSON output (`.pi/eval_translations/<target_tag>.json.tmp` $\to$ `.json`) with instant resume on restart.
2. **Phase B: Bounded Subagent Review Dispatcher (`.pi/scripts/run_subagent_reviews.js`)**:
   - Spawns isolated `gemini-3.8-flash-high` subagents to evaluate each completed language translation file.
   - **Strict Concurrency Limit**: Exactly 3 subagents running concurrently at a time.
   - **Autonomous Self-Writing**: Each subagent writes its own structured verdict (`.pi/eval_verdicts/<target_tag>.json`).
   - **Deterministic Gating Rubric**: Hard knock-out rules for broken placeholders and script contamination.

---

## 4 Quality Tiers & Color-Coding System

| Quality Tier | Badge Emoji (Reports) | Terminal ANSI | Dark Theme Hex | Light Theme Hex (WCAG AA) | IntelliJ UI / Semantic | Description |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`EXCELLENT`** | 🟢 | `\x1b[32m` (Bright Green) | `#57B67B` | `#369B5C` | Success Emerald | Native mobile UI quality, zero script/placeholder defects, ready for production without edits. |
| **`GOOD`** | 🔵 | `\x1b[34m` (Cyan / Blue) | `#589DF6` | `#3574F0` | Primary Info Blue | Natural and accurate, correct script, placeholders intact. Ready with optional light proofreading. |
| **`ACCEPTABLE`** | 🟡 | `\x1b[33m` (Amber / Yellow) | `#E5B842` | `#8A6600` | Warning Amber | Functional and understandable, but slightly stiff or literal. Requires human review before shipping. |
| **`NOT_RECOMMENDED`** | 🔴 | `\x1b[31m` (Ruby / Red) | `#E26D6D` | `#D63638` | Error Crimson | Severe issues: wrong script/alphabet, language drift, corrupted placeholders, or gibberish. |

*Note on Swing UI Integration*: Swing components will render custom painted vector status pills/dots using `JBColor(Color(0x<LightHex>), Color(0x<DarkHex>))` rather than Unicode emojis, which render as hollow boxes or monochrome outlines on Linux/Windows JVMs.

---

## The 25 Mobile UI Test Strings Specification (`.pi/eval_dataset/mobile_ui_strings_25.json`)

To stress-test vocabulary, inflection, placeholder fidelity, pluralization, text direction, and markup, the 25 strings cover 8 core localization dimensions:

### Dimension 1: Commands & Action Microcopy (Buttons, Chips)
1. `id: "btn_save"`
   - Text: `"Save changes"`
   - Context: `"Primary action button on user profile editing screen"`
2. `id: "btn_discard"`
   - Text: `"Discard draft"`
   - Context: `"Button inside a message compose discard alert"`
3. `id: "toggle_notif"`
   - Text: `"Turn on notifications"`
   - Context: `"Settings toggle switch description label"`

### Dimension 2: Status Badges & Adjectives (Agreement & Brevity)
4. `id: "badge_stock"`
   - Text: `"In stock"`
   - Context: `"Product availability status badge on e-commerce catalog"`
5. `id: "status_offline"`
   - Text: `"Offline"`
   - Context: `"Network status indicator chip in header bar"`
6. `id: "status_active"`
   - Text: `"Active now"`
   - Context: `"Chat avatar online status indicator"`

### Dimension 3: Context Disambiguation & Semantic Contrasts
7. `id: "nav_close_verb"`
   - Text: `"Close"`
   - Context: `"Action button on modal dialog header to dismiss the window"`
8. `id: "label_close_adj"`
   - Text: `"Close"`
   - Context: `"Proximity label indicating nearby location (e.g. 'Close to you')"`
9. `id: "search_results"`
   - Text: `"Search results"`
   - Context: `"Screen header title after submitting search query"`

### Dimension 4: Variable Placeholders & Number Formats
10. `id: "fmt_greeting_single"`
    - Text: `"Welcome back, %s!"`
    - Context: `"Greeting banner on dashboard where %s is the user's first name"`
11. `id: "fmt_multi_hetero"`
    - Text: `"Uploaded by %s • %d views"`
    - Context: `"Video metadata subtitle under video player"`
12. `id: "fmt_positional_reorder"`
    - Text: `"%1$s invited %2$s to %3$s"`
    - Context: `"Social activity feed item testing argument reordering in SOV/VSO languages"`
13. `id: "fmt_onboarding_step"`
    - Text: `"Step %1$d of %2$d: Enter your phone number"`
    - Context: `"Onboarding multi-step wizard step indicator"`
14. `id: "fmt_filesize_float"`
    - Text: `"Download complete (%.1f MB)"`
    - Context: `"Download notification completion summary"`
15. `id: "fmt_relative_time"`
    - Text: `"Last updated %s ago"`
    - Context: `"Feed refresh timestamp where %s is a time span like '5 minutes'"`

### Dimension 5: Pluralization & BiDi Boundaries
16. `id: "fmt_plural_unread"`
    - Text: `"You have %d unread messages"`
    - Context: `"Notification pill where %d is an integer count (plural agreement)"`
17. `id: "fmt_bidi_remaining"`
    - Text: `"%1$s: %2$d items remaining"`
    - Context: `"Inventory status line with mixed LTR/RTL token boundary"`
18. `id: "fmt_icu_items"`
    - Text: `"{count, plural, one{# item} other{# items}}"`
    - Context: `"ICU message format string testing that plural keywords 'one' and 'other' are preserved"`

### Dimension 6: Form Validation, Inputs & Errors
19. `id: "hint_email"`
    - Text: `"e.g. name@example.com"`
    - Context: `"Placeholder ghost text inside email text input field"`
20. `id: "err_required"`
    - Text: `"This field is required."`
    - Context: `"Form submission validation error below an empty required input"`
21. `id: "err_password_rule"`
    - Text: `"Password must be at least 8 characters and contain at least one number."`
    - Context: `"Validation error message displayed beneath password registration input"`

### Dimension 7: Destructive Modals & Critical Dialogs
22. `id: "dialog_delete_account"`
    - Text: `"Delete account? All your personal data and active subscriptions will be permanently removed. This action cannot be undone."`
    - Context: `"Confirmation dialog title and body when user requests permanent account deletion"`
23. `id: "dialog_permission_location"`
    - Text: `"Allow app to access your location while using the app?"`
    - Context: `"System runtime permission modal body for GPS access"`

### Dimension 8: E-Commerce & Rich Inline HTML Markup
24. `id: "paywall_subscription_pricing"`
    - Text: `"$%s / month, cancel anytime"`
    - Context: `"Subscription tier pricing button where %s is a localized price like 9.99"`
25. `id: "legal_terms_html"`
    - Text: `"By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>."`
    - Context: `"Legal disclaimer footer with HTML bold tags preserved strictly"`

---

## Phase A: Ollama Translation Runner Execution Details

- **Strict 1-to-1 Prompting**: Every single string is sent in its own isolated Ollama generation request.
- **Prompt Content**: Exact match of `LocalAiTranslationService.kt:buildPrompt`:
  ```text
  Translate from <sourceLangCode> to <targetLangCode>.
  Return only translated text.
  Preserve placeholders exactly (e.g. %1$s, %d, {name}).
  Preserve XML tags exactly.
  Use additional context only to disambiguate the translation. Do not mention it in the output.
  Additional context: <context>
  Text: <baseText>
  ```
- **Post-Processing**: Applies `normalizeTranslationToSource`:
  - `alignTrailingPeriodToSource`: Strips added trailing period if source has none.
  - `normalizeEdgeEllipsisToSource`: Normalizes `...` to `…` if source uses `…`.
- **Options**: `temperature: 0.0`, `num_predict: 256`, timeout: 30s.
- **Worker Pool**: Concurrency = 3 (saturates 2 GPU slots + 1 staged request).
- **Output**: Writes atomically to `.pi/eval_translations/<target_tag>.json.tmp` then renames to `.json`.

---

## Phase B: Subagent Review Dispatcher & Rubric

## Phase B: Subagent Review Dispatcher & Rubric

- **Concurrency**: Bounded queue with exactly 3 subagents running concurrently.
- **Target**: Evaluates `.pi/eval_translations/<target_tag>.json` and outputs `.pi/eval_verdicts/<target_tag>.json`.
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