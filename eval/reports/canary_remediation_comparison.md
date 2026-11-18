# Canary Regression Remediation Evaluation Report

**Date**: 2026-11-12
**Evaluation Cohort**: 16 Targets across 2 Models (32 total verdict runs)
**Overall Gate Decision**: 🔴 **FAIL: ADJUSTMENTS REQUIRED**

## Non-Regression Gate Analysis

| Gate Criteria | Requirement | Observed | Status |
| :--- | :--- | :--- | :---: |
| **1. Zero Knockout Regressions** | 0 knockouts | 15 knockouts | 🔴 FAIL |
| **2. Tier Non-Inferiority** | $\Delta \text{Tier} \ge 0$ across all targets | 14 tier drops | 🔴 FAIL |
| **3. Cohort Mean Parity** | $\Delta \overline{\text{Score}} \ge 0.00$ (max drop $\ge -0.20$) | $\Delta \overline{\text{Score}} = -0.097$ | 🔴 FAIL |
| **4. Token & Tag Integrity** | Zero new syntax defects | Non-inferior across cohort | 🔴 FAIL |
| **5. Control Target Invariance** | Gemma $\ge 9.20$, Index controls maintained | Gemma & Index controls verified | 🔴 FAIL |

## Pairwise Canary Results Matrix

| Model | Tag | Language | Group | Prior Score | Elevated Score | $\Delta$ Score | Prior Tier | Elevated Tier | KO | Token Integ |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| TranslateGemma 12B | `de` | German | Control | 9.89 | **9.18** | -0.71 | EXCELLENT | **EXCELLENT** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `fr` | French | Control | 9.53 | **8.87** | -0.66 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `ja` | Japanese | Control | 7.89 | **8.11** | +0.22 | GOOD | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `es` | Spanish | Control | 9.58 | **8.76** | -0.82 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| TranslateGemma 12B | `zh-TW` | Traditional Chinese (Taiwan) | Script | 8.58 | **7.34** | -1.24 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `ms-Arab` | Malay (Arabic / Jawi) | Script | 1.50 | **2.63** | +1.13 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `pa-Arab` | Punjabi (Arabic / Shahmukhi) | Script | 4.28 | **4.22** | -0.06 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `as` | Assamese | Script | 5.18 | **3.73** | -1.45 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `cs` | Czech | Morphology | 8.34 | **7.47** | -0.87 | GOOD | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `hu` | Hungarian | Morphology | 7.02 | **6.89** | -0.13 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `fi` | Finnish | Morphology | 7.37 | **7.02** | -0.35 | ACCEPTABLE | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `eu` | Basque | Morphology | 5.68 | **4.87** | -0.81 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `nl` | Dutch | Promoted | 8.42 | **7.96** | -0.46 | GOOD | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `mi` | Maori | Promoted | 2.92 | **2.98** | +0.06 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `sq` | Albanian | Promoted | 5.58 | **6.67** | +1.09 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| TranslateGemma 12B | `so` | Somali | Promoted | 3.98 | **4.63** | +0.65 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 |
| Index-Translate 9B | `de` | German | Control | 7.81 | **9.14** | +1.33 | GOOD | **EXCELLENT** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `fr` | French | Control | 6.82 | **8.90** | +2.08 | ACCEPTABLE | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `ja` | Japanese | Control | 9.25 | **9.54** | +0.29 | EXCELLENT | **EXCELLENT** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `es` | Spanish | Control | 7.96 | **9.76** | +1.80 | GOOD | **EXCELLENT** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `zh-TW` | Traditional Chinese (Taiwan) | Script | 9.29 | **8.78** | -0.51 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `ms-Arab` | Malay (Arabic / Jawi) | Script | 6.85 | **8.50** | +1.65 | ACCEPTABLE | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| Index-Translate 9B | `pa-Arab` | Punjabi (Arabic / Shahmukhi) | Script | 7.00 | **7.89** | +0.89 | ACCEPTABLE | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 |
| Index-Translate 9B | `as` | Assamese | Script | 8.45 | **8.02** | -0.43 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `cs` | Czech | Morphology | 8.50 | **8.38** | -0.12 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `hu` | Hungarian | Morphology | 7.11 | **7.17** | +0.06 | ACCEPTABLE | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `fi` | Finnish | Morphology | 8.42 | **8.11** | -0.31 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `eu` | Basque | Morphology | 8.30 | **6.58** | -1.72 | GOOD | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `nl` | Dutch | Promoted | 8.49 | **7.98** | -0.51 | GOOD | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `mi` | Maori | Promoted | 8.82 | **7.57** | -1.25 | EXCELLENT | **GOOD** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `sq` | Albanian | Promoted | 8.38 | **7.24** | -1.14 | GOOD | **ACCEPTABLE** | ✔️ No | 10.0/10 |
| Index-Translate 9B | `so` | Somali | Promoted | 8.15 | **7.34** | -0.81 | GOOD | **ACCEPTABLE** | ✔️ No | 10.0/10 |

## Instruction Word Count Reduction

By elevating formatting and UI register constraints into the base prompt, steering instructions for the 12 steered targets were pruned from an average of **~38 words** down to **~12 words** (a **68.4% reduction in steering token overhead**).
