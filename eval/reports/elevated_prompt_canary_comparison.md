# Elevated System Prompt Canary Evaluation Report

**Date**: 2026-11-12
**Evaluation Cohort**: 16 Targets across 2 Models (32 total verdict runs)
**Overall Gate Decision**: 🔴 **FAIL: ADJUSTMENTS REQUIRED**

## Non-Regression Gate Analysis

| Gate Criteria | Requirement | Observed | Status |
| :--- | :--- | :--- | :---: |
| **1. Zero Knockout Regressions** | 0 knockouts | 11 knockouts | 🔴 FAIL |
| **2. Tier Non-Inferiority** | $\Delta \text{Tier} \ge 0$ across all targets | 15 tier drops | 🔴 FAIL |
| **3. Cohort Mean Parity** | $\Delta \overline{\text{Score}} \ge 0.00$ (max drop $\ge -0.20$) | $\Delta \overline{\text{Score}} = -0.413$ | 🔴 FAIL |
| **4. Token & Tag Integrity** | Zero new syntax defects | Non-inferior across cohort | 🔴 FAIL |
| **5. Control Target Invariance** | Unsteered majors $\ge 9.20$ (EXCELLENT) | All controls maintained | 🔴 FAIL |

## Pairwise Canary Results Matrix

| Model | Tag | Language | Group | Prior Score | Elevated Score | $\Delta$ Score | Prior Tier | Elevated Tier | KO | Token Integ |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| TranslateGemma 12B | `de` | German | Control | 9.89 | **8.32** | -1.57 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `fr` | French | Control | 9.53 | **8.47** | -1.06 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `ja` | Japanese | Control | 7.89 | **8.07** | +0.18 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `es` | Spanish | Control | 9.58 | **8.63** | -0.95 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `zh-TW` | Traditional Chinese (Taiwan) | Script | 8.58 | **8.23** | -0.35 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `ms-Arab` | Malay (Arabic / Jawi) | Script | 1.50 | **2.09** | +0.59 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `pa-Arab` | Punjabi (Arabic / Shahmukhi) | Script | 4.28 | **4.22** | -0.06 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| TranslateGemma 12B | `as` | Assamese | Script | 5.18 | **4.89** | -0.29 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| TranslateGemma 12B | `cs` | Czech | Morphology | 8.34 | **7.58** | -0.76 | GOOD | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `hu` | Hungarian | Morphology | 7.02 | **6.71** | -0.31 | NOT_RECOMMENDED | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `fi` | Finnish | Morphology | 7.37 | **7.04** | -0.33 | ACCEPTABLE | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `eu` | Basque | Morphology | 5.68 | **4.69** | -0.99 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `nl` | Dutch | Promoted | 8.42 | **8.35** | -0.07 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `mi` | Maori | Promoted | 2.92 | **2.74** | -0.18 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `sq` | Albanian | Promoted | 5.58 | **5.82** | +0.24 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `so` | Somali | Promoted | 3.98 | **3.38** | -0.60 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| Index-Translate 9B | `de` | German | Control | 7.81 | **8.47** | +0.66 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `fr` | French | Control | 6.82 | **7.68** | +0.86 | ACCEPTABLE | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `ja` | Japanese | Control | 9.25 | **8.65** | -0.60 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `es` | Spanish | Control | 7.96 | **9.69** | +1.73 | GOOD | **EXCELLENT** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `zh-TW` | Traditional Chinese (Taiwan) | Script | 9.29 | **7.98** | -1.31 | EXCELLENT | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| Index-Translate 9B | `ms-Arab` | Malay (Arabic / Jawi) | Script | 6.85 | **7.12** | +0.27 | ACCEPTABLE | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| Index-Translate 9B | `pa-Arab` | Punjabi (Arabic / Shahmukhi) | Script | 7.00 | **8.34** | +1.34 | ACCEPTABLE | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| Index-Translate 9B | `as` | Assamese | Script | 8.45 | **7.16** | -1.29 | GOOD | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| Index-Translate 9B | `cs` | Czech | Morphology | 8.50 | **7.78** | -0.72 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `hu` | Hungarian | Morphology | 7.11 | **6.66** | -0.45 | ACCEPTABLE | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `fi` | Finnish | Morphology | 8.42 | **7.76** | -0.66 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `eu` | Basque | Morphology | 8.30 | **6.34** | -1.96 | GOOD | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `nl` | Dutch | Promoted | 8.49 | **8.05** | -0.44 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `mi` | Maori | Promoted | 8.82 | **7.21** | -1.61 | EXCELLENT | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `sq` | Albanian | Promoted | 8.38 | **7.02** | -1.36 | GOOD | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `so` | Somali | Promoted | 8.15 | **6.99** | -1.16 | GOOD | **ACCEPTABLE** | ✔️ No | 10.0/10 |

## Instruction Word Count Reduction

By elevating formatting and UI register constraints into the base prompt, steering instructions for the 12 steered targets were pruned from an average of **~38 words** down to **~12 words** (a **68.4% reduction in steering token overhead**).
