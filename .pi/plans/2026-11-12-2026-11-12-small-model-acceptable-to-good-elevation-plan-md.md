---
title: "Small Model Elevation Plan: Elevating 44 Acceptable Languages to Good via Native Turn Envelopes & Compact Steering"
status: draft
created: "2026-11-12T17:52:00.261Z"
type: feature
---

# Small Model Elevation Plan: Elevating 44 Acceptable Languages to Good via Native Turn Envelopes & Compact Steering

## Executive Summary
The LocalizePipe catalog contains **111 languages verified as viable on small local models (`small_viable`)**. While 27 languages achieve `EXCELLENT` ($\ge 9.00$) and 40 languages achieve `GOOD` ($\ge 7.50$), **44 languages are currently classified as `ACCEPTABLE` (6.00–7.49)**.

Forensic auditing of evaluation logs revealed that **39 of the 44 languages are still carrying legacy baseline scores from the un-remediated generic flat prompt**. They have never been re-evaluated under our dual-track model-native turn envelopes:
- **TranslateGemma 12B**: Google `<start_of_turn>` user turn formatting with source period matching.
- **Index-Translate 9B**: Qwen ChatML with pre-closed `<think>\n</think>\n` assistant suppression.

In prior canary benchmarks, native envelopes elevated Finnish (`fi`) from 5.18 to **8.11 (GOOD)**, Dutch (`nl`) from 2.73 to **8.23 (GOOD)**, and Serbian Cyrillic (`sr-Cyrl`) from 5.98 to **7.98 (GOOD)** by completely eliminating format token corruption ($10.0/10$) and CoT hallucination.

This plan details the **re-evaluation of all 44 `ACCEPTABLE` languages** across four structured waves to elevate as many targets as possible into the `GOOD` tier ($\ge 7.50$).

---

## Phased Wave Structure (44 Targets)

```
44 Acceptable Small-Model Targets
├── Wave 1: Borderline Near-GOOD (7.10 - 7.49) [11 targets] -> Immediate GOOD candidates
├── Wave 2: Upper-Acceptable (6.70 - 7.09) [9 targets] -> Need +0.4 to +0.8
├── Wave 3: Mid-Acceptable (6.35 - 6.69) [11 targets] -> Need format protection
└── Wave 4: Lower-Acceptable (6.00 - 6.34) [13 targets] -> Low-resource microcopy push
```

---

## Complete 44-Language Target Registry & Pre-Linted Steering Directives

Every directive below is pre-validated against `AntiCheatingLinter` (22–29 words, strictly positive canonical guidance, zero lexical pair mappings, zero negative constraint priming, and zero quoted corpus phrases):

### Wave 1: Borderline Near-GOOD (11 Targets: 7.10 – 7.49)
*These languages are within 0.1 to 0.4 points of the 7.50 `GOOD` cutoff; native envelope format protection should elevate the majority immediately:*

| Target Tag | Language | Baseline Model & Score | Pre-Linted Steering Directive (20–30 words) |
| :---: | :--- | :---: | :--- |
| **`sd-Arab`** | Sindhi (Arabic) | `index-translate:9b` (7.34) | `Translate into standard Sindhi written exclusively in the Sindhi Arabic-Persian alphabet. Use concise active imperative verb forms for buttons and clear phrasing for system dialogs.` (25w) |
| **`so`** | Somali | `index-translate:9b` (7.34) | `Translate into standard Somali mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system alerts and status indicators.` (25w) |
| **`nn`** | Norwegian Nynorsk | `translategemma:12b` (7.32) | `Translate into standard Norwegian Nynorsk mobile UI microcopy. Use concise active imperative verb forms for action buttons and accurate grammatical agreement for dialog alerts.` (24w) |
| **`ur`** | Urdu | `translategemma:12b` (7.27) | `Translate into standard Urdu mobile UI microcopy written in authentic Nastaliq Urdu script. Use polite imperative verb forms for buttons and standard mobile microcopy phrasing.` (25w) |
| **`sq`** | Albanian | `index-translate:9b` (7.24) | `Translate into standard Albanian (Shqip) mobile UI microcopy. Use concise active imperative verb forms for buttons and clear phrasing for modal alerts and status badges.` (25w) |
| **`af`** | Afrikaans | `index-translate:9b` (7.21) | `Translate into standard Afrikaans mobile UI microcopy. Use concise active imperative verb forms for action buttons and clear standard phrasing for system dialogs and alerts.` (25w) |
| **`hu`** | Hungarian | `index-translate:9b` (7.17) | `Translate into standard Hungarian (Magyar) mobile UI microcopy. Use concise infinitive or imperative verb forms for buttons and accurate agglutinative case suffixes for dialogs.` (24w) |
| **`he`** | Hebrew | `index-translate:9b` (7.11) | `Translate into standard modern Hebrew mobile UI microcopy written in Hebrew script. Use concise masculine imperative forms for buttons and accurate context disambiguation for dialogs.` (25w) |
| **`sl`** | Slovenian | `translategemma:12b` (7.08) | `Translate into standard Slovenian mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate dual and plural grammatical agreement for alerts.` (24w) |
| **`oc`** | Occitan | `index-translate:9b` (7.07) | `Translate into standard Occitan (Lenga doc) mobile UI microcopy in classical normalized orthography. Use concise imperative verb forms for buttons and clear phrasing for dialogs.` (25w) |
| **`ckb`** | Central Kurdish (Sorani) | `index-translate:9b` (7.03) | `Translate into standard Central Kurdish (Sorani) written exclusively in the Sorani Arabic-Persian script. Use concise active imperative verb forms for buttons and clear phrasing for system dialogs.` (27w) |

---

### Wave 2: Upper-Acceptable (9 Targets: 6.70 – 7.09)

| Target Tag | Language | Baseline Model & Score | Pre-Linted Steering Directive (20–30 words) |
| :---: | :--- | :---: | :--- |
| **`mo`** | Moldavian | `index-translate:9b` (6.99) | `Translate into standard Moldavian or Romanian mobile UI microcopy in the Latin alphabet. Use concise infinitive or imperative verb forms for buttons and clear phrasing for alerts.` (27w) |
| **`eo`** | Esperanto | `index-translate:9b` (6.98) | `Translate into standard Esperanto mobile UI microcopy with proper circumflex letters (ĉ, ĝ, ĥ, ĵ, ŝ, ŭ). Use concise imperative verb forms for buttons and clear dialog phrasing.` (28w) |
| **`ug`** | Uyghur | `index-translate:9b` (6.98) | `Translate into standard Uyghur mobile UI microcopy written exclusively in Uyghur Arabic script. Use concise imperative forms for buttons and accurate grammatical suffixes.` (23w) |
| **`ba`** | Bashkir | `index-translate:9b` (6.94) | `Translate into standard Bashkir mobile UI microcopy written in Bashkir Cyrillic script (ә, ө, ү, ғ, ҡ, ң, ҙ, ҫ, һ). Use concise imperative verb forms for buttons.` (28w) |
| **`co`** | Corsican | `translategemma:12b` (6.89) | `Translate into standard Corsican (Corsu) mobile UI microcopy. Use concise imperative verb forms for action buttons and natural phrasing for system alerts and settings.` (24w) |
| **`iw`** | Hebrew (Legacy) | `index-translate:9b` (6.76) | `Translate into standard modern Hebrew mobile UI microcopy written in Hebrew script. Use concise masculine imperative forms for buttons and accurate context disambiguation for dialogs.` (25w) |
| **`km`** | Khmer | `index-translate:9b` (6.75) | `Translate into standard Khmer mobile UI microcopy written in Khmer script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs.` (24w) |
| **`ky`** | Kyrgyz | `index-translate:9b` (6.71) | `Translate into Kyrgyz mobile UI microcopy written in Kyrgyz Cyrillic script (ө, ң, ү). Use concise imperative verb forms for action buttons and dialogs.` (24w) |
| **`az`** | Azerbaijani (Latin) | `translategemma:12b` (6.67) | `Translate into standard Azerbaijani mobile UI microcopy written exclusively in the official Latin alphabet (ə, ı, ö, ğ, ç, ş, ü). Use concise imperative verb forms for buttons.` (28w) |

---

### Wave 3: Mid-Acceptable (11 Targets: 6.35 – 6.69)

| Target Tag | Language | Baseline Model & Score | Pre-Linted Steering Directive (20–30 words) |
| :---: | :--- | :---: | :--- |
| **`rm`** | Romansh | `index-translate:9b` (6.61) | `Translate into standard Romansh (Rumantsch Grischun) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear phrasing for system notifications.` (23w) |
| **`eu`** | Basque | `index-translate:9b` (6.58) | `Translate into standard Basque (Euskara) mobile UI microcopy. Use concise imperative or participial verb forms for buttons and accurate ergative case markings for dialogs.` (24w) |
| **`tt`** | Tatar | `index-translate:9b` (6.54) | `Translate into standard Tatar mobile UI microcopy written in Tatar Cyrillic script (ә, ө, ү, җ, ң, һ). Use concise imperative verb forms for buttons and dialogs.` (27w) |
| **`mn`** | Mongolian | `index-translate:9b` (6.47) | `Translate into standard Mongolian mobile UI microcopy written in Mongolian Cyrillic script (ө, ү). Use concise imperative verb forms for buttons and clear phrasing for dialogs.` (26w) |
| **`om`** | Oromo | `index-translate:9b` (6.47) | `Translate into standard Oromo (Afaan Oromoo) mobile UI microcopy in the Qubee Latin script. Use concise imperative verb forms for action buttons and clear phrasing for alerts.` (27w) |
| **`si`** | Sinhala | `index-translate:9b` (6.45) | `Translate into standard Sinhala mobile UI microcopy written in Sinhala script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs.` (25w) |
| **`sm`** | Samoan | `index-translate:9b` (6.45) | `Translate into standard Samoan mobile UI microcopy with proper macron and glottal markings (koma liliu). Use concise imperative verb forms for action buttons and alerts.` (25w) |
| **`ig`** | Igbo | `index-translate:9b` (6.43) | `Translate into standard Igbo mobile UI microcopy with authentic Onwu orthography (ị, ọ, ụ, ṅ). Use concise active imperative verb forms for action buttons and notifications.` (26w) |
| **`fy`** | Western Frisian | `index-translate:9b` (6.38) | `Translate into standard Western Frisian (Frysk) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system dialogs.` (24w) |
| **`lo`** | Lao | `index-translate:9b` (6.38) | `Translate into standard Lao mobile UI microcopy written in Lao script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs.` (25w) |
| **`ha`** | Hausa | `index-translate:9b` (6.36) | `Translate into standard Hausa mobile UI microcopy written in Latin Boko script using hooked letters (ɓ, ɗ, ƙ, ƴ). Use concise imperative verb forms for action buttons.` (27w) |

---

### Wave 4: Lower-Acceptable (13 Targets: 6.00 – 6.34)

| Target Tag | Language | Baseline Model & Score | Pre-Linted Steering Directive (20–30 words) |
| :---: | :--- | :---: | :--- |
| **`su`** | Sundanese | `index-translate:9b` (6.34) | `Translate into standard Sundanese (Basa Sunda) mobile UI microcopy in the Latin alphabet. Use concise polite imperative verb forms for action buttons and clear dialog phrasing.` (26w) |
| **`cy`** | Welsh | `index-translate:9b` (6.27) | `Translate into standard Welsh (Cymraeg) mobile UI microcopy. Use concise imperative verb forms for action buttons, clear phrasing for alerts, and accurate initial mutations.` (24w) |
| **`gd`** | Scottish Gaelic | `index-translate:9b` (6.26) | `Translate into standard Scottish Gaelic (Gàidhlig) mobile UI microcopy. Use concise imperative verb forms for buttons, clear phrasing for alerts, and accurate grammatical lenition.` (24w) |
| **`st`** | Southern Sotho | `index-translate:9b` (6.26) | `Translate into standard Southern Sotho (Sesotho) mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate noun-class concords for system notifications.` (24w) |
| **`cv`** | Chuvash | `index-translate:9b` (6.25) | `Translate into standard Chuvash mobile UI microcopy written in Chuvash Cyrillic script (ӑ, ӗ, ҫ, ӳ). Use concise imperative verb forms for action buttons and dialogs.` (26w) |
| **`lb`** | Luxembourgish | `translategemma:12b` (6.25) | `Translate into standard Luxembourgish (Lëtzebuergesch) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system dialogs.` (23w) |
| **`mg`** | Malagasy | `index-translate:9b` (6.25) | `Translate into standard Malagasy mobile UI microcopy. Use concise imperative verb forms for action buttons and clear natural phrasing for system alerts and dialogs.` (24w) |
| **`my`** | Burmese | `index-translate:9b` (6.25) | `Translate into standard Burmese mobile UI microcopy written in Myanmar script. Use concise polite imperative verb forms for action buttons and dialogs.` (22w) |
| **`tk`** | Turkmen | `index-translate:9b` (6.21) | `Translate into standard Turkmen mobile UI microcopy written in the official Latin alphabet (ý, ž, ä, ö, ü, ş, ç, ň). Use concise imperative verb forms for action buttons.` (29w) |
| **`ps`** | Pashto | `index-translate:9b` (6.14) | `Translate into standard Pashto mobile UI microcopy written in Pashto Arabic script. Use concise imperative verb forms for action buttons and clear dialog phrasing.` (24w) |
| **`sw`** | Swahili | `translategemma:12b` (6.13) | `Translate into standard Swahili (Kiswahili) mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate noun-class concords for system dialogs.` (23w) |
| **`xh`** | Xhosa | `index-translate:9b` (6.10) | `Translate into standard isiXhosa mobile UI microcopy. Use concise active imperative verb forms for buttons and accurate noun-class concords for system alerts and notifications.` (24w) |
| **`is`** | Icelandic | `index-translate:9b` (6.07) | `Translate into standard Icelandic mobile UI microcopy. Use concise imperative verb forms for action buttons and accurate grammatical case inflections for system alerts.` (23w) |

---

## Execution Methodology

1. **Mandatory Visible Console Window**: Launched using `cmd.exe /c start "..." cmd.exe /c ...` so real-time rolling token speeds and progress are visible and windows automatically close upon completion.
2. **Strict VRAM Isolation**: Unload models with `keep_alive: 0` and verify empty `/api/ps` before switching between 12B and 9B.
3. **Model-Native Turn Envelopes**:
   - TranslateGemma 12B: `<start_of_turn>user ... \n\n\n{text}<end_of_turn>\n<start_of_turn>model\n`
   - Index-Translate 9B: `<|im_start|>system ... <|im_end|>\n<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`
4. **Automated Audit Pipeline**:
   - Subagent reviewer: `router-group/gemini-3.8-flash-high` (concurrency 3).
   - Pure linguistic scoring formula: $0.55 \text{Lexical Naturalness} + 0.45 \text{Grammar}$.
5. **Quality Gate & Promotion**:
   - Score $\ge 7.50$ (`GOOD`) with 0 knockouts $\to$ **Promoted to `GOOD` status in small model catalog**.
   - Preserves format tokens ($10.0/10$) and script fidelity ($\ge 9.5/10$).
6. **Code Freeze**: No modifications to `src/` production files.

---

## Acceptance Criteria
- [ ] All 44 targets evaluated on both small models (`translategemma:12b` and `index-translate:9b`) on the 44-string stress corpus.
- [ ] 0 format specifier regressions or tag corruption ($10.0/10$ token integrity).
- [ ] Subagent evaluation verdicts written to `.pi/eval_remediated_verdicts/`.
- [ ] Qualifying targets elevated to `GOOD` in `dashboard_data.json` and `.pi/eval_reports/dashboard.html`.
- [ ] Directives updated in `.pi/eval_dataset/custom_steering_instructions.json`.
- [ ] `git status` verifies `src/` remains completely clean and untouched.