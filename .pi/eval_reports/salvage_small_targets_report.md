# Complete Heavy-to-Small Salvage Evaluation Report (Tiers 1-5 & Phase 8)

**Evaluation Date**: 2026-11-12
**Corpus Evaluated**: Exact 44 Stress Strings (`mobile_ui_strings_44.json`)
**GPU Host**: LAN host `192.168.178.41:11434` (Strict VRAM single-model isolation)
**Reviewer Model**: `router-group/gemini-3.8-flash-high` under pure linguistic formula ($0.55 \text{Lex} + 0.45 \text{Gram}$)
**Envelopes**: TranslateGemma Google turn tokens (`<start_of_turn>`), Index-Translate ChatML with `<think>\n</think>\n` suppression

## Executive Summary & Fleet Metrics

- **Total Languages Evaluated Across All Tiers**: 25 languages (58 dual-model generation runs on 12B & 9B, 116 Gemini audits).
- **Phase 8 Breakthroughs**: **`sr-Cyrl`** (Serbian Cyrillic) surged to **7.98 (GOOD)** on TranslateGemma 12B with **zero knockouts** ($10.0/10$ tokens, $10.0/10$ script) after applying XML script-boundary enforcement.
- **Parity Promotion**: **`ckb`** (Central Kurdish / Sorani) reached **7.03 (ACCEPTABLE)** on Index-Translate 9B with **zero knockouts** ($10.0/10$ tokens, $9.6/10$ script), matching Index-Translate 35B (7.11) and qualifying for small viability under Small-Model-First routing.
- **Total Small-Viable Catalog**: **111 languages** (48.1% of all 231 targets).
- **Total Heavy-Required Catalog**: **22 languages** (9.5% of all 231 targets).
- **Cloud API Only Catalog**: **97 languages** (42.0% of all 231 targets).

## Phase 8 Micro-Targeted Boundary Remediation Results

| Target Tag | Language | Winning Model | Score | Tier | Knockout | Token Integ | Script Fid | Promotion Verdict |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `sr-Cyrl` | Serbian (Cyrillic) | TranslateGemma 12B | **7.98** | **GOOD** | ✔️ No | 10.0/10 | 10.0/10 | 🟢 **PROMOTED TO SMALL** |
| `ckb` | Central Kurdish (Sorani) | Index-Translate 9B | **7.03** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 9.6/10 | 🟢 **PROMOTED TO SMALL** |
| `tk-Latn` | Turkmen (Latin) | Index-Translate 9B | **6.43** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 9.0/10 | 🟡 Viable (35B preferred: 6.39) |
| `be` | Belarusian | Index-Translate 9B | **6.98** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 8.5/10 | 🔴 Remains Heavy (Russian drift) |

## Tier 1: High-Probability Quick Wins (5 Targets)

| Target Tag | Language | Best Small Model | Score | Tier | Knockout | Token Integ | Script Fid | Promotion Verdict |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `sw-TZ` | Swahili (Tanzania) | Index-Translate 9B | **6.47** | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 | 10.0/10 | 🔴 *REMAINS HEAVY* |
| `sw-KE` | Swahili (Kenya) | TranslateGemma 12B | **5.65** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 8.5/10 | 🔴 *REMAINS HEAVY* |
| `ml` | Malayalam | TranslateGemma 12B | **6.98** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 8.0/10 | 🔴 *REMAINS HEAVY* |
| `ku-Latn` | Kurdish (Kurmanji) | Index-Translate 9B | **6.47** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 8.0/10 | 🔴 *REMAINS HEAVY* |
| `ckb` | Central Kurdish (Sorani) | Index-Translate 9B | **7.03** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 9.6/10 | 🟢 **PROMOTED TO SMALL** |

## Tier 2: Script & Dialect Variants (3 Targets)

| Target Tag | Language | Best Small Model | Score | Tier | Knockout | Token Integ | Script Fid | Promotion Verdict |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | TranslateGemma 12B | **6.13** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 9.2/10 | 🔴 *REMAINS HEAVY* |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | TranslateGemma 12B | **7.51** | **GOOD** | ✔️ No | 10.0/10 | 10.0/10 | 🟢 **PROMOTED TO SMALL** |
| `uz` | Uzbek | TranslateGemma 12B | **6.48** | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 | 9.7/10 | 🔴 *REMAINS HEAVY* |

## Tier 3: Borderline Viable Polish (5 Targets)

| Target Tag | Language | Best Small Model | Score | Tier | Knockout | Token Integ | Script Fid | Promotion Verdict |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `sr-Cyrl` | Serbian (Cyrillic) | TranslateGemma 12B | **7.98** | **GOOD** | ✔️ No | 10.0/10 | 10.0/10 | 🟢 **PROMOTED TO SMALL** |
| `ht` | Haitian Creole | Index-Translate 9B | **6.87** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 9.0/10 | 🔴 *REMAINS HEAVY* |
| `be` | Belarusian | Index-Translate 9B | **6.98** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 8.5/10 | 🔴 *REMAINS HEAVY* |
| `hy` | Armenian | Index-Translate 9B | **6.71** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 9.8/10 | 🔴 *REMAINS HEAVY* |
| `uz-Latn` | Uzbek (Latin) | Index-Translate 9B | **6.47** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 6.5/10 | 🔴 *REMAINS HEAVY* |

## Tier 4: Challenging Low-Resource Exploration (9 Targets)

| Target Tag | Language | Best Small Model | Score | Tier | Knockout | Token Integ | Script Fid | Promotion Verdict |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `ga` | Irish | Index-Translate 9B | **6.27** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 10.0/10 | 🔴 *REMAINS HEAVY* |
| `fo` | Faroese | Index-Translate 9B | **6.11** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 10.0/10 | 🔴 *REMAINS HEAVY* |
| `ka` | Georgian | Index-Translate 9B | **5.63** | **NOT_RECOMMENDED** | ✔️ No | 10.0/10 | 10.0/10 | 🔴 *REMAINS HEAVY* |
| `mt` | Maltese | Index-Translate 9B | **5.98** | **NOT_RECOMMENDED** | ✔️ No | 10.0/10 | 9.4/10 | 🔴 *REMAINS HEAVY* |
| `tg` | Tajik | Index-Translate 9B | **5.47** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 7.5/10 | 🔴 *REMAINS HEAVY* |
| `tk-Latn` | Turkmen (Latin) | Index-Translate 9B | **6.43** | **ACCEPTABLE** | ✔️ No | 10.0/10 | 9.0/10 | 🔴 *REMAINS HEAVY* |
| `sn` | Shona | Index-Translate 9B | **5.25** | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 | 9.5/10 | 🔴 *REMAINS HEAVY* |
| `yo` | Yoruba | Index-Translate 9B | **5.56** | **NOT_RECOMMENDED** | ❌ YES | 10.0/10 | 8.0/10 | 🔴 *REMAINS HEAVY* |
| `zu` | Zulu | TranslateGemma 12B | **4.98** | **NOT_RECOMMENDED** | ✔️ No | 10.0/10 | 10.0/10 | 🔴 *REMAINS HEAVY* |

## Tier 5: Hard Capacity Limit Verification (3 Targets)

| Target Tag | Language | Best Small Model | Score | Tier | Knockout | Token Integ | Script Fid | Promotion Verdict |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `kr` | Kanuri | TranslateGemma 12B | **2.33** | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 | 4.5/10 | 🔴 *REMAINS HEAVY* |
| `la` | Latin | TranslateGemma 12B | **5.11** | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 | 6.5/10 | 🔴 *REMAINS HEAVY* |
| `ia` | Interlingua | TranslateGemma 12B | **4.47** | **NOT_RECOMMENDED** | ❌ YES | 5.0/10 | 5.5/10 | 🔴 *REMAINS HEAVY* |

