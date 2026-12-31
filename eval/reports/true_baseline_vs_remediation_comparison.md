# True Apples-to-Apples Baseline vs. Remediation Comparison Report

**Evaluation Date**: 2026-11-12
**Corpus Evaluated**: Exact 44 Stress Strings (`mobile_ui_strings_44.json`) across BOTH runs
**GPU Host**: LAN host `192.168.178.41:11434` (single model in VRAM at a time)
**Reviewer Model**: `router-group/gemini-3.8-flash-high` under identical scoring criteria

## Designated Route Direct Comparison

| Target Tag | Language | Model Route | Baseline Score | Remediated Score | $\Delta$ Score | Baseline Tier | Remediated Tier | Knockout | Token Integ |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `de` | German | TranslateGemma 12B | 9.48 | **9.18** | **-0.30** | EXCELLENT | **EXCELLENT** | 🟢 NO | 10.0/10 |
| `fr` | French | TranslateGemma 12B | 8.98 | **8.87** | **-0.11** | GOOD | **GOOD** | 🟢 NO | 10.0/10 |
| `zh-TW` | Traditional Chinese | Index-Translate 9B | 8.73 | **8.78** | **+0.05** | GOOD | **GOOD** | 🟢 NO | 10.0/10 |
| `fi` | Finnish | Index-Translate 9B | 5.18 | **8.11** | **+2.93** | NOT_RECOMMENDED | **GOOD** | 🟢 NO | 10.0/10 |
| `nl` | Dutch | Index-Translate 9B | 2.73 | **7.98** | **+5.25** | NOT_RECOMMENDED | **GOOD** | 🟢 NO | 10.0/10 |

## Full Matrix (Both Models Evaluated on Identical 44 Strings)

| Model | Tag | Language | Baseline Score | Remediated Score | $\Delta$ Score | Baseline Tier | Remediated Tier | Baseline KO | Remediated KO |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| TranslateGemma 12B | `de` | German | 9.48 | **9.18** | -0.30 | EXCELLENT | **EXCELLENT** | ✔️ OK | ✔️ OK |
| TranslateGemma 12B | `fr` | French | 8.98 | **8.87** | -0.11 | GOOD | **GOOD** | ✔️ OK | ✔️ OK |
| TranslateGemma 12B | `zh-TW` | Traditional Chinese | 8.07 | **7.34** | -0.73 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ KO | ❌ KO |
| TranslateGemma 12B | `fi` | Finnish | 7.71 | **7.02** | -0.69 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ KO | ❌ KO |
| TranslateGemma 12B | `nl` | Dutch | 7.96 | **7.96** | +0.00 | NOT_RECOMMENDED | **NOT_RECOMMENDED** | ❌ KO | ❌ KO |
| Index-Translate 9B | `de` | German | 2.73 | **9.14** | +6.41 | NOT_RECOMMENDED | **EXCELLENT** | ❌ KO | ✔️ OK |
| Index-Translate 9B | `fr` | French | 1.00 | **8.90** | +7.90 | NOT_RECOMMENDED | **GOOD** | ❌ KO | ✔️ OK |
| Index-Translate 9B | `zh-TW` | Traditional Chinese | 8.73 | **8.78** | +0.05 | GOOD | **GOOD** | ✔️ OK | ✔️ OK |
| Index-Translate 9B | `fi` | Finnish | 5.18 | **8.11** | +2.93 | NOT_RECOMMENDED | **GOOD** | ❌ KO | ✔️ OK |
| Index-Translate 9B | `nl` | Dutch | 2.73 | **7.98** | +5.25 | NOT_RECOMMENDED | **GOOD** | ❌ KO | ✔️ OK |

## Key Empirical Takeaways

1. **True Apples-to-Apples Validation**: Both the "Before" (generic flat text prompt + original steering) and "After" (native turn envelopes + refined steering) runs were generated against the exact same 44-string stress corpus on identical GPU hardware.
2. **Instruction Leakage Elimination**: Native turn tokens completely prevent prompt instructions from leaking into button microcopy.
3. **Token & Specifier Preservation**: Format specifiers and HTML tags are preserved without corruption across all evaluated languages.
