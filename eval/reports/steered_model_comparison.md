# LocalizePipe: Small-Model Custom Steering Optimization Report

**Evaluation Objective**: Empirically assess whether compact ($le 100$ words) systemic language steering instructions elevate TranslateGemma 12B and Index-Translate 9B into production-grade tiers for previously struggling languages.

**Date**: 10/11/2026, 22:27:27
**Evaluated Targets**: 35 candidate languages

## 1. TranslateGemma 12B: Baseline vs Steered

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `cnr-Latn` | Montenegrin (Latin) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 6.98 | +5.98 | 🟢 **IMPROVED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | NOT_RECOMMENDED | 1.73 | NOT_RECOMMENDED | 6.50 | +4.77 | 🟢 **IMPROVED** |
| `uz-Latn` | Uzbek (Latin) | NOT_RECOMMENDED | 3.50 | ACCEPTABLE | 7.23 | +3.73 | 🟢 **IMPROVED** |
| `sr-Cyrl` | Serbian (Cyrillic) | NOT_RECOMMENDED | 6.07 | NOT_RECOMMENDED | 7.72 | +1.65 | 🟢 **IMPROVED** |
| `sr-Latn` | Serbian (Latin) | GOOD | 8.63 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `tk-Latn` | Turkmen (Latin) | NOT_RECOMMENDED | 1.16 | NOT_RECOMMENDED | 3.73 | +2.57 | 🟢 **IMPROVED** |
| `ku-Latn` | Kurdish (Latin) | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 3.09 | +0.86 | ⚪ **UNCHANGED** |
| `crh-Latn` | Crimean Tatar (Latin) | NOT_RECOMMENDED | 3.23 | NOT_RECOMMENDED | 3.98 | +0.75 | ⚪ **UNCHANGED** |
| `zh-TW` | Traditional Chinese (Taiwan) | NOT_RECOMMENDED | 7.95 | NOT_RECOMMENDED | 8.47 | +0.52 | ⚪ **UNCHANGED** |
| `zh-CN` | Simplified Chinese | NOT_RECOMMENDED | 9.03 | NOT_RECOMMENDED | 7.16 | -1.87 | 🔴 **REGRESSED** |
| `ar` | Arabic | NOT_RECOMMENDED | 9.05 | NOT_RECOMMENDED | 9.11 | +0.06 | ⚪ **UNCHANGED** |
| `ar-EG` | Arabic (Egypt) | NOT_RECOMMENDED | 8.91 | NOT_RECOMMENDED | 6.09 | -2.82 | 🔴 **REGRESSED** |
| `ar-MA` | Arabic (Morocco) | GOOD | 8.41 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `bjn-Latn` | Banjar (Latin) | NOT_RECOMMENDED | 2.73 | NOT_RECOMMENDED | 4.37 | +1.64 | 🟢 **IMPROVED** |
| `bjn-Arab` | Banjar (Arabic/Jawi) | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 3.00 | +0.77 | ⚪ **UNCHANGED** |
| `bm-Latn` | Bambara (Latin) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 2.09 | +1.09 | 🟢 **IMPROVED** |
| `bm-Nkoo` | Bambara (N'Ko) | NOT_RECOMMENDED | 2.00 | NOT_RECOMMENDED | 1.00 | -1.00 | ⚪ **UNCHANGED** |
| `sd-Arab` | Sindhi (Arabic) | NOT_RECOMMENDED | 2.33 | NOT_RECOMMENDED | 4.36 | +2.03 | 🟢 **IMPROVED** |
| `sd-Deva` | Sindhi (Devanagari) | NOT_RECOMMENDED | 2.00 | NOT_RECOMMENDED | 3.73 | +1.73 | 🟢 **IMPROVED** |
| `iu-Latn` | Inuktitut (Latin) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 1.73 | +0.73 | ⚪ **UNCHANGED** |
| `iu-Cans` | Inuktitut (Syllabics) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 1.00 | 0.00 | ⚪ **UNCHANGED** |
| `be` | Belarusian | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 7.47 | +6.47 | 🟢 **IMPROVED** |
| `bg` | Bulgarian | GOOD | 8.29 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `bn` | Bengali | NOT_RECOMMENDED | 7.72 | GOOD | 8.02 | +0.30 | ⚪ **UNCHANGED** |
| `eo` | Esperanto | NOT_RECOMMENDED | 5.16 | NOT_RECOMMENDED | 5.82 | +0.66 | ⚪ **UNCHANGED** |
| `et` | Estonian | NOT_RECOMMENDED | 5.53 | NOT_RECOMMENDED | 6.19 | +0.66 | ⚪ **UNCHANGED** |
| `af` | Afrikaans | NOT_RECOMMENDED | 6.47 | ACCEPTABLE | 7.18 | +0.71 | ⚪ **UNCHANGED** |
| `az` | Azerbaijani (Latin) | ACCEPTABLE | 6.98 | NOT_RECOMMENDED | 6.76 | -0.22 | ⚪ **UNCHANGED** |
| `ba` | Bashkir | NOT_RECOMMENDED | 2.00 | NOT_RECOMMENDED | 2.98 | +0.98 | ⚪ **UNCHANGED** |
| `ckb` | Central Kurdish (Sorani) | NOT_RECOMMENDED | 3.23 | NOT_RECOMMENDED | 2.89 | -0.34 | ⚪ **UNCHANGED** |
| `co` | Corsican | NOT_RECOMMENDED | 1.00 | GOOD | 7.72 | +6.72 | 🟢 **IMPROVED** |
| `cv` | Chuvash | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 1.73 | +0.73 | ⚪ **UNCHANGED** |
| `dv` | Dhivehi (Maldivian) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 3.33 | +2.33 | 🟢 **IMPROVED** |
| `dz` | Dzongkha | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 2.29 | +1.29 | 🟢 **IMPROVED** |
| `en` | English (Fidelity Baseline) | NOT_RECOMMENDED | 10.00 | EXCELLENT | 10.00 | 0.00 | ⚪ **UNCHANGED** |

## 2. Index-Translate 9B: Baseline vs Steered

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `cnr-Latn` | Montenegrin (Latin) | GOOD | 7.76 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | ACCEPTABLE | 6.29 | ACCEPTABLE | 7.22 | +0.93 | ⚪ **UNCHANGED** |
| `uz-Latn` | Uzbek (Latin) | NOT_RECOMMENDED | 7.27 | NOT_RECOMMENDED | 6.79 | -0.48 | ⚪ **UNCHANGED** |
| `sr-Cyrl` | Serbian (Cyrillic) | ACCEPTABLE | 6.82 | GOOD | 8.09 | +1.27 | 🟢 **IMPROVED** |
| `sr-Latn` | Serbian (Latin) | GOOD | 8.89 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `tk-Latn` | Turkmen (Latin) | NOT_RECOMMENDED | 5.89 | ACCEPTABLE | 6.62 | +0.73 | ⚪ **UNCHANGED** |
| `ku-Latn` | Kurdish (Latin) | NOT_RECOMMENDED | 3.45 | ACCEPTABLE | 6.62 | +3.17 | 🟢 **IMPROVED** |
| `crh-Latn` | Crimean Tatar (Latin) | NOT_RECOMMENDED | 2.33 | NOT_RECOMMENDED | 2.73 | +0.40 | ⚪ **UNCHANGED** |
| `zh-TW` | Traditional Chinese (Taiwan) | NOT_RECOMMENDED | 8.56 | NOT_RECOMMENDED | 9.05 | +0.49 | ⚪ **UNCHANGED** |
| `zh-CN` | Simplified Chinese | GOOD | 8.61 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `ar` | Arabic | NOT_RECOMMENDED | 5.13 | NOT_RECOMMENDED | 7.98 | +2.85 | 🟢 **IMPROVED** |
| `ar-EG` | Arabic (Egypt) | NOT_RECOMMENDED | 6.40 | NOT_RECOMMENDED | 7.80 | +1.40 | 🟢 **IMPROVED** |
| `ar-MA` | Arabic (Morocco) | NOT_RECOMMENDED | 6.56 | NOT_RECOMMENDED | 7.34 | +0.78 | ⚪ **UNCHANGED** |
| `bjn-Latn` | Banjar (Latin) | NOT_RECOMMENDED | 1.50 | NOT_RECOMMENDED | 2.23 | +0.73 | ⚪ **UNCHANGED** |
| `bjn-Arab` | Banjar (Arabic/Jawi) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 1.73 | +0.73 | ⚪ **UNCHANGED** |
| `bm-Latn` | Bambara (Latin) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 1.50 | +0.50 | ⚪ **UNCHANGED** |
| `bm-Nkoo` | Bambara (N'Ko) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 1.00 | 0.00 | ⚪ **UNCHANGED** |
| `sd-Arab` | Sindhi (Arabic) | ACCEPTABLE | 7.34 | NOT_RECOMMENDED | 7.09 | -0.25 | ⚪ **UNCHANGED** |
| `sd-Deva` | Sindhi (Devanagari) | NOT_RECOMMENDED | 6.47 | NOT_RECOMMENDED | 3.45 | -3.02 | 🔴 **REGRESSED** |
| `iu-Latn` | Inuktitut (Latin) | NOT_RECOMMENDED | 2.33 | NOT_RECOMMENDED | 2.23 | -0.10 | ⚪ **UNCHANGED** |
| `iu-Cans` | Inuktitut (Syllabics) | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 2.23 | 0.00 | ⚪ **UNCHANGED** |
| `be` | Belarusian | GOOD | 8.85 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `bg` | Bulgarian | NOT_RECOMMENDED | 7.56 | NOT_RECOMMENDED | 8.11 | +0.55 | ⚪ **UNCHANGED** |
| `bn` | Bengali | GOOD | 8.49 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
| `eo` | Esperanto | ACCEPTABLE | 7.07 | ACCEPTABLE | 6.94 | -0.13 | ⚪ **UNCHANGED** |
| `et` | Estonian | ACCEPTABLE | 6.52 | GOOD | 8.34 | +1.82 | 🟢 **IMPROVED** |
| `af` | Afrikaans | ACCEPTABLE | 6.23 | ACCEPTABLE | 7.17 | +0.94 | ⚪ **UNCHANGED** |
| `az` | Azerbaijani (Latin) | ACCEPTABLE | 6.47 | GOOD | 7.69 | +1.22 | 🟢 **IMPROVED** |
| `ba` | Bashkir | ACCEPTABLE | 6.43 | GOOD | 7.67 | +1.24 | 🟢 **IMPROVED** |
| `ckb` | Central Kurdish (Sorani) | ACCEPTABLE | 6.05 | ACCEPTABLE | 7.29 | +1.24 | 🟢 **IMPROVED** |
| `co` | Corsican | NOT_RECOMMENDED | 5.88 | GOOD | 8.66 | +2.78 | 🟢 **IMPROVED** |
| `cv` | Chuvash | NOT_RECOMMENDED | 5.18 | ACCEPTABLE | 6.08 | +0.90 | ⚪ **UNCHANGED** |
| `dv` | Dhivehi (Maldivian) | NOT_RECOMMENDED | 5.54 | NOT_RECOMMENDED | 5.45 | -0.09 | ⚪ **UNCHANGED** |
| `dz` | Dzongkha | NOT_RECOMMENDED | 5.18 | NOT_RECOMMENDED | 3.16 | -2.02 | 🔴 **REGRESSED** |
| `en` | English (Fidelity Baseline) | GOOD | 8.17 | PENDING | - | - | 🟢 **BYPASSED** (Baseline already good) |
