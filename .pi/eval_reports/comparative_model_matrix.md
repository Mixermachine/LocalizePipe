# LocalizePipe Multi-Model Comparative Evaluation Matrix

Generated: 2026-11-12T01:49:29.501Z
Evaluated Models:
- **TranslateGemma 12B** (`translategemma:12b`)
- **Index-Translate 9B** (`index-translate:9b`)
- **TranslateGemma 27B** (`translategemma:27b`)
- **Index-Translate 35B** (`index-translate:35b`)
Auditor Model: **gemini-3.8-flash-high**

## Win / Recommendation Summary
- **TranslateGemma 12B**: 13 targets won
- **Index-Translate 9B**: 27 targets won
- **EuroLLM 22B**: 0 targets won
- **TranslateGemma 27B**: 57 targets won
- **Hunyuan MT2 30B**: 0 targets won
- **Index-Translate 35B**: 99 targets won
- **Tie**: 35 targets won

## Lightweight Duo Synergy Analysis (12B + 9B)
- **Lightweight Pair Usability (EXCELLENT or GOOD in 12B or 9B)**: **55 / 231 (23.8%)**
- **Total Usable Across Full Fleet**: **85 / 231**

### Languages Requiring 27B or 35B Heavyweight Models:
- **`af`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B
- **`ar`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`ar-EG`**: best lightweight was NOT_RECOMMENDED, won by Tie
- **`az`**: best lightweight was ACCEPTABLE, won by TranslateGemma 27B
- **`co`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B
- **`eo`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B
- **`et`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B
- **`fi`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`gl`**: best lightweight was ACCEPTABLE, won by TranslateGemma 27B
- **`he`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`ht`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`hu`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B
- **`hy`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`ia`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`iw`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`kr`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`lv`**: best lightweight was ACCEPTABLE, won by TranslateGemma 27B
- **`ml`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`nn`**: best lightweight was ACCEPTABLE, won by Index-Translate 35B
- **`sk`**: best lightweight was ACCEPTABLE, won by TranslateGemma 27B
- **`sl`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`sr-Cyrl`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`sw-KE`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`sw-TZ`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`ta`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B
- **`ug`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B
- **`ur`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`uz`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`uz-Latn`**: best lightweight was NOT_RECOMMENDED, won by TranslateGemma 27B
- **`zh-TW`**: best lightweight was NOT_RECOMMENDED, won by Index-Translate 35B

## Comprehensive Side-by-Side Target Matrix

| Target Tag | TranslateGemma 12B | Index-Translate 9B | TranslateGemma 27B | Index-Translate 35B | Recommended Winner |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `aa` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `ab` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `ae` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.33) | **Index-Translate 35B** |
| `af` | 🔴 **NOT_RECOMMENDED** (6.47) | 🟡 **ACCEPTABLE** (6.23) | 🔵 **GOOD** (7.98) | 🟢 **EXCELLENT** (9.64) | **Index-Translate 35B** |
| `ak` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.35) | 🔴 **NOT_RECOMMENDED** (2.33) | 🔴 **NOT_RECOMMENDED** (1.80) | **TranslateGemma 27B** |
| `am` | 🔴 **NOT_RECOMMENDED** (2.98) | 🔴 **NOT_RECOMMENDED** (4.98) | 🔴 **NOT_RECOMMENDED** (5.09) | 🔴 **NOT_RECOMMENDED** (5.54) | **Index-Translate 35B** |
| `an` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.73) | 🔴 **NOT_RECOMMENDED** (5.02) | 🔴 **NOT_RECOMMENDED** (3.73) | **TranslateGemma 27B** |
| `ar` | 🔴 **NOT_RECOMMENDED** (9.05) | 🔴 **NOT_RECOMMENDED** (5.13) | 🟢 **EXCELLENT** (9.64) | 🟢 **EXCELLENT** (9.19) | **TranslateGemma 27B** |
| `ar-EG` | 🔴 **NOT_RECOMMENDED** (8.91) | 🔴 **NOT_RECOMMENDED** (6.40) | 🔵 **GOOD** (8.93) | 🔵 **GOOD** (8.84) | **Tie** |
| `ar-MA` | 🔵 **GOOD** (8.41) | 🔴 **NOT_RECOMMENDED** (6.56) | 🟢 **EXCELLENT** (9.39) | 🔵 **GOOD** (8.11) | **TranslateGemma 27B** |
| `as` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (6.09) | 🔴 **NOT_RECOMMENDED** (5.89) | 🔴 **NOT_RECOMMENDED** (6.47) | **Index-Translate 35B** |
| `av` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `ay` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (2.09) | 🔴 **NOT_RECOMMENDED** (2.00) | **Tie** |
| `az` | 🟡 **ACCEPTABLE** (6.98) | 🟡 **ACCEPTABLE** (6.47) | 🔵 **GOOD** (7.78) | 🔴 **NOT_RECOMMENDED** (8.09) | **TranslateGemma 27B** |
| `ba` | 🔴 **NOT_RECOMMENDED** (2.00) | 🟡 **ACCEPTABLE** (6.43) | 🔴 **NOT_RECOMMENDED** (4.63) | 🔴 **NOT_RECOMMENDED** (6.12) | **Index-Translate 9B** |
| `be` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔵 **GOOD** (8.85) | 🔵 **GOOD** (7.76) | 🟢 **EXCELLENT** (9.03) | **Index-Translate 35B** |
| `ber-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.20) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Index-Translate 9B** |
| `bg` | 🔵 **GOOD** (8.29) | 🔴 **NOT_RECOMMENDED** (7.56) | 🟢 **EXCELLENT** (9.44) | 🔵 **GOOD** (8.25) | **TranslateGemma 27B** |
| `bh` | 🔴 **NOT_RECOMMENDED** (3.00) | 🔴 **NOT_RECOMMENDED** (4.67) | 🔴 **NOT_RECOMMENDED** (3.55) | 🔴 **NOT_RECOMMENDED** (4.78) | **Index-Translate 35B** |
| `bi` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.64) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.98) | **Index-Translate 35B** |
| `bjn-Arab` | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.50) | **Index-Translate 35B** |
| `bjn-Latn` | 🔴 **NOT_RECOMMENDED** (2.73) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (2.73) | 🔴 **NOT_RECOMMENDED** (2.95) | **Index-Translate 35B** |
| `bm` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.25) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **Index-Translate 35B** |
| `bm-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **Index-Translate 35B** |
| `bm-Nkoo` | 🔴 **NOT_RECOMMENDED** (2.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.25) | 🔴 **NOT_RECOMMENDED** (1.00) | **TranslateGemma 12B** |
| `bn` | 🔴 **NOT_RECOMMENDED** (7.72) | 🔵 **GOOD** (8.49) | 🟢 **EXCELLENT** (9.14) | 🟢 **EXCELLENT** (9.64) | **Index-Translate 35B** |
| `bo` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (4.36) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (5.18) | **Index-Translate 35B** |
| `br` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.29) | 🔴 **NOT_RECOMMENDED** (2.38) | 🔴 **NOT_RECOMMENDED** (2.89) | **Index-Translate 35B** |
| `bs` | 🔵 **GOOD** (7.89) | 🟡 **ACCEPTABLE** (7.27) | 🔵 **GOOD** (8.84) | 🔵 **GOOD** (8.18) | **TranslateGemma 27B** |
| `ca` | 🔵 **GOOD** (7.62) | 🟡 **ACCEPTABLE** (7.40) | 🟢 **EXCELLENT** (9.36) | 🟢 **EXCELLENT** (9.19) | **TranslateGemma 27B** |
| `ccp-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.09) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.73) | **Index-Translate 35B** |
| `ce` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **Index-Translate 35B** |
| `ch` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `ckb` | 🔴 **NOT_RECOMMENDED** (3.23) | 🟡 **ACCEPTABLE** (6.05) | 🔴 **NOT_RECOMMENDED** (4.98) | 🟡 **ACCEPTABLE** (6.31) | **Index-Translate 35B** |
| `cnr` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.47) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.55) | **Tie** |
| `cnr-Cyrl` | 🔴 **NOT_RECOMMENDED** (1.73) | 🟡 **ACCEPTABLE** (6.29) | 🔴 **NOT_RECOMMENDED** (3.23) | 🟡 **ACCEPTABLE** (6.48) | **Index-Translate 35B** |
| `cnr-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔵 **GOOD** (7.76) | 🔴 **NOT_RECOMMENDED** (2.09) | 🔵 **GOOD** (8.56) | **Index-Translate 35B** |
| `co` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.88) | 🔴 **NOT_RECOMMENDED** (5.73) | 🔵 **GOOD** (8.00) | **Index-Translate 35B** |
| `cr` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.10) | **Index-Translate 35B** |
| `crh-Latn` | 🔴 **NOT_RECOMMENDED** (3.23) | 🔴 **NOT_RECOMMENDED** (2.33) | 🔴 **NOT_RECOMMENDED** (4.34) | 🔴 **NOT_RECOMMENDED** (2.23) | **TranslateGemma 27B** |
| `cs` | 🔵 **GOOD** (8.75) | 🔵 **GOOD** (8.03) | 🟢 **EXCELLENT** (9.26) | 🔵 **GOOD** (7.81) | **TranslateGemma 27B** |
| `cu` | 🔴 **NOT_RECOMMENDED** (2.73) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.89) | **TranslateGemma 12B** |
| `cv` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.18) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (6.25) | **Index-Translate 35B** |
| `cy` | 🔴 **NOT_RECOMMENDED** (2.56) | 🔴 **NOT_RECOMMENDED** (4.81) | 🔴 **NOT_RECOMMENDED** (5.78) | 🟡 **ACCEPTABLE** (6.66) | **Index-Translate 35B** |
| `da` | 🟢 **EXCELLENT** (9.85) | 🔵 **GOOD** (7.88) | 🟢 **EXCELLENT** (9.89) | 🟢 **EXCELLENT** (9.89) | **Tie** |
| `de` | 🟢 **EXCELLENT** (9.89) | 🔵 **GOOD** (7.81) | 🟢 **EXCELLENT** (9.75) | 🟢 **EXCELLENT** (9.69) | **TranslateGemma 12B** |
| `dv` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.54) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.85) | **Index-Translate 35B** |
| `dz` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.18) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (4.34) | **Index-Translate 9B** |
| `ee` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.20) | **Index-Translate 35B** |
| `el` | 🟢 **EXCELLENT** (9.28) | 🟡 **ACCEPTABLE** (6.65) | 🔵 **GOOD** (8.54) | 🔵 **GOOD** (7.64) | **TranslateGemma 12B** |
| `en` | 🔴 **NOT_RECOMMENDED** (10.00) | 🔵 **GOOD** (8.17) | 🔴 **NOT_RECOMMENDED** (10.00) | 🔴 **NOT_RECOMMENDED** (4.58) | **Index-Translate 9B** |
| `eo` | 🔴 **NOT_RECOMMENDED** (5.16) | 🟡 **ACCEPTABLE** (7.07) | 🔵 **GOOD** (7.97) | 🔵 **GOOD** (8.18) | **Index-Translate 35B** |
| `es` | 🟢 **EXCELLENT** (9.58) | 🔵 **GOOD** (7.96) | 🟢 **EXCELLENT** (9.60) | 🟡 **ACCEPTABLE** (7.27) | **Tie** |
| `et` | 🔴 **NOT_RECOMMENDED** (5.53) | 🟡 **ACCEPTABLE** (6.52) | 🔴 **NOT_RECOMMENDED** (6.02) | 🔵 **GOOD** (7.76) | **Index-Translate 35B** |
| `eu` | 🔴 **NOT_RECOMMENDED** (5.02) | 🔴 **NOT_RECOMMENDED** (5.75) | 🟡 **ACCEPTABLE** (6.18) | 🔴 **NOT_RECOMMENDED** (6.98) | **TranslateGemma 27B** |
| `fa` | 🔵 **GOOD** (7.60) | 🔴 **NOT_RECOMMENDED** (5.40) | 🔵 **GOOD** (8.81) | 🔴 **NOT_RECOMMENDED** (8.14) | **TranslateGemma 27B** |
| `fa-AF` | 🔵 **GOOD** (7.78) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔵 **GOOD** (8.81) | 🔴 **NOT_RECOMMENDED** (2.73) | **TranslateGemma 27B** |
| `ff` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (2.09) | **Index-Translate 35B** |
| `fi` | 🔴 **NOT_RECOMMENDED** (7.02) | 🔴 **NOT_RECOMMENDED** (7.79) | 🔵 **GOOD** (7.85) | 🔴 **NOT_RECOMMENDED** (8.28) | **TranslateGemma 27B** |
| `fj` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (2.09) | **TranslateGemma 27B** |
| `fo` | 🔴 **NOT_RECOMMENDED** (3.23) | 🔴 **NOT_RECOMMENDED** (5.78) | 🔴 **NOT_RECOMMENDED** (3.98) | 🟡 **ACCEPTABLE** (6.62) | **Index-Translate 35B** |
| `fr` | 🟢 **EXCELLENT** (9.53) | 🟡 **ACCEPTABLE** (6.82) | 🟢 **EXCELLENT** (9.69) | 🟢 **EXCELLENT** (9.64) | **Tie** |
| `fr-CA` | 🟢 **EXCELLENT** (9.47) | 🟡 **ACCEPTABLE** (6.73) | 🟢 **EXCELLENT** (9.54) | 🔴 **NOT_RECOMMENDED** (9.09) | **Tie** |
| `fy` | 🔴 **NOT_RECOMMENDED** (4.36) | 🔴 **NOT_RECOMMENDED** (5.47) | 🟡 **ACCEPTABLE** (6.31) | 🟡 **ACCEPTABLE** (6.91) | **Index-Translate 35B** |
| `ga` | 🔴 **NOT_RECOMMENDED** (3.67) | 🔴 **NOT_RECOMMENDED** (4.68) | 🔴 **NOT_RECOMMENDED** (2.23) | 🟡 **ACCEPTABLE** (6.62) | **Index-Translate 35B** |
| `gd` | 🔴 **NOT_RECOMMENDED** (2.98) | 🔴 **NOT_RECOMMENDED** (5.36) | 🔴 **NOT_RECOMMENDED** (3.82) | 🟡 **ACCEPTABLE** (6.75) | **Index-Translate 35B** |
| `gl` | 🟡 **ACCEPTABLE** (7.22) | 🟡 **ACCEPTABLE** (7.25) | 🔵 **GOOD** (8.18) | 🟡 **ACCEPTABLE** (7.11) | **TranslateGemma 27B** |
| `gn` | 🔴 **NOT_RECOMMENDED** (1.94) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.16) | 🔴 **NOT_RECOMMENDED** (2.00) | **Tie** |
| `grt-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `gu` | 🔴 **NOT_RECOMMENDED** (8.89) | 🔵 **GOOD** (7.99) | 🟢 **EXCELLENT** (9.35) | 🔴 **NOT_RECOMMENDED** (6.67) | **TranslateGemma 27B** |
| `gv` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (2.09) | **Index-Translate 35B** |
| `ha` | 🔴 **NOT_RECOMMENDED** (3.23) | 🔴 **NOT_RECOMMENDED** (5.81) | 🔴 **NOT_RECOMMENDED** (1.00) | 🟡 **ACCEPTABLE** (7.29) | **Index-Translate 35B** |
| `he` | 🔴 **NOT_RECOMMENDED** (8.09) | 🟡 **ACCEPTABLE** (6.65) | 🔵 **GOOD** (8.91) | 🔵 **GOOD** (8.27) | **TranslateGemma 27B** |
| `hi` | 🔵 **GOOD** (7.93) | 🟡 **ACCEPTABLE** (7.25) | 🟢 **EXCELLENT** (9.25) | 🔵 **GOOD** (8.62) | **TranslateGemma 27B** |
| `ho` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.89) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | **Index-Translate 35B** |
| `hoc-Wara` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `hr` | 🔵 **GOOD** (7.89) | 🔴 **NOT_RECOMMENDED** (8.43) | 🔵 **GOOD** (8.64) | 🔴 **NOT_RECOMMENDED** (8.45) | **TranslateGemma 27B** |
| `ht` | 🔴 **NOT_RECOMMENDED** (4.38) | 🟡 **ACCEPTABLE** (6.34) | 🔵 **GOOD** (7.84) | 🟡 **ACCEPTABLE** (6.54) | **TranslateGemma 27B** |
| `hu` | 🔴 **NOT_RECOMMENDED** (7.93) | 🟡 **ACCEPTABLE** (6.94) | 🔵 **GOOD** (8.51) | 🔵 **GOOD** (8.77) | **Index-Translate 35B** |
| `hy` | 🔴 **NOT_RECOMMENDED** (5.18) | 🟡 **ACCEPTABLE** (6.52) | 🔵 **GOOD** (8.42) | 🔴 **NOT_RECOMMENDED** (5.92) | **TranslateGemma 27B** |
| `hz` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.55) | **Tie** |
| `ia` | 🔴 **NOT_RECOMMENDED** (5.02) | 🔴 **NOT_RECOMMENDED** (2.95) | 🔵 **GOOD** (7.89) | 🔴 **NOT_RECOMMENDED** (3.98) | **TranslateGemma 27B** |
| `id` | 🟢 **EXCELLENT** (9.49) | 🔵 **GOOD** (8.74) | 🟢 **EXCELLENT** (9.95) | 🟢 **EXCELLENT** (9.69) | **TranslateGemma 27B** |
| `ie` | 🔴 **NOT_RECOMMENDED** (1.23) | 🔴 **NOT_RECOMMENDED** (3.45) | 🔴 **NOT_RECOMMENDED** (2.50) | 🔴 **NOT_RECOMMENDED** (2.95) | **Index-Translate 9B** |
| `ig` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.25) | 🔴 **NOT_RECOMMENDED** (3.67) | 🔴 **NOT_RECOMMENDED** (5.45) | **Index-Translate 35B** |
| `ii` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `ik` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.33) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.09) | **Index-Translate 9B** |
| `in` | 🟢 **EXCELLENT** (9.48) | 🟢 **EXCELLENT** (9.19) | 🔵 **GOOD** (8.89) | 🟢 **EXCELLENT** (9.49) | **Tie** |
| `io` | 🔴 **NOT_RECOMMENDED** (4.28) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (3.00) | 🔴 **NOT_RECOMMENDED** (2.71) | **TranslateGemma 12B** |
| `is` | 🔴 **NOT_RECOMMENDED** (1.00) | 🟡 **ACCEPTABLE** (6.07) | 🟡 **ACCEPTABLE** (6.63) | 🟡 **ACCEPTABLE** (6.67) | **Tie** |
| `it` | 🟢 **EXCELLENT** (9.12) | 🔵 **GOOD** (7.70) | 🟢 **EXCELLENT** (9.38) | 🔵 **GOOD** (8.63) | **TranslateGemma 27B** |
| `iu` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.50) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.98) | **Index-Translate 35B** |
| `iu-Cans` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | **Tie** |
| `iu-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.33) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.73) | **Index-Translate 35B** |
| `iw` | 🔴 **NOT_RECOMMENDED** (8.98) | 🔴 **NOT_RECOMMENDED** (6.34) | 🟢 **EXCELLENT** (9.04) | 🔵 **GOOD** (8.14) | **TranslateGemma 27B** |
| `ja` | 🔵 **GOOD** (7.89) | 🟢 **EXCELLENT** (9.25) | 🟢 **EXCELLENT** (9.44) | 🔴 **NOT_RECOMMENDED** (7.92) | **TranslateGemma 27B** |
| `ji` | 🔴 **NOT_RECOMMENDED** (2.98) | 🔴 **NOT_RECOMMENDED** (4.98) | 🔴 **NOT_RECOMMENDED** (4.63) | 🔴 **NOT_RECOMMENDED** (7.12) | **Index-Translate 35B** |
| `jv` | 🔴 **NOT_RECOMMENDED** (5.47) | 🔴 **NOT_RECOMMENDED** (5.74) | 🔴 **NOT_RECOMMENDED** (6.12) | 🟡 **ACCEPTABLE** (6.54) | **Index-Translate 35B** |
| `ka` | 🔴 **NOT_RECOMMENDED** (3.98) | 🔴 **NOT_RECOMMENDED** (5.47) | 🔴 **NOT_RECOMMENDED** (6.76) | 🟡 **ACCEPTABLE** (6.25) | **Index-Translate 35B** |
| `kg` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.11) | **Index-Translate 35B** |
| `ki` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | **Index-Translate 9B** |
| `kj` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.33) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **Index-Translate 35B** |
| `kk` | 🟡 **ACCEPTABLE** (6.49) | 🔵 **GOOD** (7.85) | 🔵 **GOOD** (7.89) | 🟡 **ACCEPTABLE** (6.92) | **Tie** |
| `kl` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.73) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.11) | **Index-Translate 9B** |
| `km` | 🔴 **NOT_RECOMMENDED** (5.16) | 🟡 **ACCEPTABLE** (6.75) | 🟡 **ACCEPTABLE** (6.82) | 🔴 **NOT_RECOMMENDED** (7.56) | **Tie** |
| `kn` | 🔵 **GOOD** (7.61) | 🔵 **GOOD** (8.54) | 🔵 **GOOD** (8.29) | 🔵 **GOOD** (8.76) | **Index-Translate 35B** |
| `ko` | 🔴 **NOT_RECOMMENDED** (8.98) | 🟢 **EXCELLENT** (9.80) | 🟢 **EXCELLENT** (9.40) | 🔵 **GOOD** (8.09) | **Index-Translate 9B** |
| `kr` | 🔴 **NOT_RECOMMENDED** (8.73) | 🔴 **NOT_RECOMMENDED** (2.23) | 🟢 **EXCELLENT** (9.49) | 🔴 **NOT_RECOMMENDED** (2.73) | **TranslateGemma 27B** |
| `ks` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.33) | 🔴 **NOT_RECOMMENDED** (2.00) | **Index-Translate 35B** |
| `ks-Deva` | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | **Index-Translate 35B** |
| `ku` | 🔴 **NOT_RECOMMENDED** (2.98) | 🔴 **NOT_RECOMMENDED** (5.24) | 🔴 **NOT_RECOMMENDED** (4.69) | 🔴 **NOT_RECOMMENDED** (4.98) | **Index-Translate 9B** |
| `ku-Latn` | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (3.45) | 🔴 **NOT_RECOMMENDED** (2.98) | 🔴 **NOT_RECOMMENDED** (4.80) | **Index-Translate 35B** |
| `kv` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `kw` | 🔴 **NOT_RECOMMENDED** (2.09) | 🔴 **NOT_RECOMMENDED** (2.09) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.00) | **Tie** |
| `ky` | 🔴 **NOT_RECOMMENDED** (4.71) | 🟡 **ACCEPTABLE** (6.71) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (7.18) | **Index-Translate 9B** |
| `la` | 🔴 **NOT_RECOMMENDED** (4.71) | 🔴 **NOT_RECOMMENDED** (4.56) | 🟡 **ACCEPTABLE** (6.34) | 🔴 **NOT_RECOMMENDED** (5.16) | **TranslateGemma 27B** |
| `lb` | 🔴 **NOT_RECOMMENDED** (4.47) | 🔴 **NOT_RECOMMENDED** (5.07) | 🔴 **NOT_RECOMMENDED** (5.78) | 🟡 **ACCEPTABLE** (6.88) | **Index-Translate 35B** |
| `lg` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (2.33) | **Index-Translate 35B** |
| `li` | 🔴 **NOT_RECOMMENDED** (2.63) | 🔴 **NOT_RECOMMENDED** (2.73) | 🔴 **NOT_RECOMMENDED** (4.37) | 🔴 **NOT_RECOMMENDED** (4.63) | **Index-Translate 35B** |
| `lif-Limb` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.16) | **Index-Translate 35B** |
| `ln` | 🔴 **NOT_RECOMMENDED** (2.71) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.89) | **TranslateGemma 12B** |
| `lo` | 🔴 **NOT_RECOMMENDED** (5.25) | 🔴 **NOT_RECOMMENDED** (5.22) | 🔴 **NOT_RECOMMENDED** (7.87) | 🔴 **NOT_RECOMMENDED** (7.71) | **TranslateGemma 27B** |
| `lt` | 🔴 **NOT_RECOMMENDED** (5.78) | 🔵 **GOOD** (7.84) | 🔴 **NOT_RECOMMENDED** (7.38) | 🔵 **GOOD** (8.29) | **Index-Translate 35B** |
| `lu` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | **Tie** |
| `lv` | 🟡 **ACCEPTABLE** (6.98) | 🟡 **ACCEPTABLE** (7.27) | 🔵 **GOOD** (8.28) | 🔵 **GOOD** (8.13) | **TranslateGemma 27B** |
| `mg` | 🔴 **NOT_RECOMMENDED** (2.67) | 🟡 **ACCEPTABLE** (6.25) | 🔴 **NOT_RECOMMENDED** (4.54) | 🟡 **ACCEPTABLE** (6.07) | **Index-Translate 9B** |
| `mh` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.33) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **Index-Translate 35B** |
| `mi` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.72) | 🔴 **NOT_RECOMMENDED** (3.23) | 🟡 **ACCEPTABLE** (6.82) | **Index-Translate 35B** |
| `mk` | 🔵 **GOOD** (7.98) | 🟡 **ACCEPTABLE** (6.76) | 🔵 **GOOD** (8.71) | 🟡 **ACCEPTABLE** (7.29) | **TranslateGemma 27B** |
| `ml` | 🔴 **NOT_RECOMMENDED** (6.43) | 🔴 **NOT_RECOMMENDED** (6.36) | 🔵 **GOOD** (8.78) | 🔵 **GOOD** (7.62) | **TranslateGemma 27B** |
| `mn` | 🔴 **NOT_RECOMMENDED** (3.82) | 🟡 **ACCEPTABLE** (6.47) | 🔴 **NOT_RECOMMENDED** (4.98) | 🔴 **NOT_RECOMMENDED** (6.89) | **Index-Translate 9B** |
| `mni-Mtei` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `mo` | 🔴 **NOT_RECOMMENDED** (1.00) | 🟡 **ACCEPTABLE** (6.99) | 🟡 **ACCEPTABLE** (6.35) | 🟡 **ACCEPTABLE** (7.09) | **Tie** |
| `mr` | 🔵 **GOOD** (7.71) | 🔵 **GOOD** (8.29) | 🟢 **EXCELLENT** (9.44) | 🔵 **GOOD** (8.49) | **TranslateGemma 27B** |
| `ms` | 🟢 **EXCELLENT** (9.49) | 🟡 **ACCEPTABLE** (7.13) | 🔵 **GOOD** (8.85) | 🔵 **GOOD** (8.14) | **TranslateGemma 12B** |
| `ms-Arab` | 🔴 **NOT_RECOMMENDED** (8.64) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (8.76) | 🔴 **NOT_RECOMMENDED** (6.45) | **TranslateGemma 27B** |
| `mt` | 🔴 **NOT_RECOMMENDED** (3.95) | 🔴 **NOT_RECOMMENDED** (5.01) | 🔴 **NOT_RECOMMENDED** (5.18) | 🟡 **ACCEPTABLE** (6.25) | **Index-Translate 35B** |
| `my` | 🔴 **NOT_RECOMMENDED** (1.00) | 🟡 **ACCEPTABLE** (6.25) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.98) | **Index-Translate 9B** |
| `na` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.33) | **Index-Translate 9B** |
| `nb` | 🟢 **EXCELLENT** (9.75) | 🟡 **ACCEPTABLE** (6.98) | 🔴 **NOT_RECOMMENDED** (8.71) | 🟢 **EXCELLENT** (9.42) | **TranslateGemma 12B** |
| `nd` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (4.47) | 🔴 **NOT_RECOMMENDED** (5.11) | **Index-Translate 35B** |
| `ndc-ZW` | 🔴 **NOT_RECOMMENDED** (2.47) | 🔴 **NOT_RECOMMENDED** (3.25) | 🔴 **NOT_RECOMMENDED** (3.98) | 🔴 **NOT_RECOMMENDED** (3.76) | **TranslateGemma 27B** |
| `ne` | 🔴 **NOT_RECOMMENDED** (6.37) | 🔵 **GOOD** (7.98) | 🟡 **ACCEPTABLE** (7.27) | 🔵 **GOOD** (8.89) | **Index-Translate 35B** |
| `ng` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (2.09) | **Index-Translate 35B** |
| `nl` | 🔵 **GOOD** (8.86) | 🔵 **GOOD** (7.72) | 🟢 **EXCELLENT** (9.69) | 🟢 **EXCELLENT** (9.21) | **TranslateGemma 27B** |
| `nn` | 🟡 **ACCEPTABLE** (6.58) | 🟡 **ACCEPTABLE** (6.76) | 🔴 **NOT_RECOMMENDED** (7.02) | 🔵 **GOOD** (7.79) | **Index-Translate 35B** |
| `no` | 🟢 **EXCELLENT** (9.80) | 🟡 **ACCEPTABLE** (6.53) | 🔴 **NOT_RECOMMENDED** (8.62) | 🟢 **EXCELLENT** (9.38) | **TranslateGemma 12B** |
| `nr` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.33) | 🔴 **NOT_RECOMMENDED** (4.22) | 🔴 **NOT_RECOMMENDED** (5.11) | **Index-Translate 35B** |
| `nv` | 🔴 **NOT_RECOMMENDED** (1.20) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **TranslateGemma 12B** |
| `ny` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (4.72) | 🔴 **NOT_RECOMMENDED** (4.47) | 🔴 **NOT_RECOMMENDED** (5.76) | **Index-Translate 35B** |
| `oc` | 🔴 **NOT_RECOMMENDED** (4.63) | 🟡 **ACCEPTABLE** (7.07) | 🟡 **ACCEPTABLE** (6.69) | 🟡 **ACCEPTABLE** (7.07) | **Tie** |
| `oj` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.16) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **Index-Translate 35B** |
| `om` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (6.34) | 🔴 **NOT_RECOMMENDED** (1.20) | 🔴 **NOT_RECOMMENDED** (5.36) | **Index-Translate 9B** |
| `or` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔵 **GOOD** (7.97) | 🔴 **NOT_RECOMMENDED** (5.89) | 🔵 **GOOD** (8.64) | **Index-Translate 35B** |
| `os` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (4.27) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (3.23) | **Index-Translate 9B** |
| `pa` | 🟡 **ACCEPTABLE** (6.58) | 🔵 **GOOD** (8.36) | 🔴 **NOT_RECOMMENDED** (6.98) | 🔵 **GOOD** (8.92) | **Index-Translate 35B** |
| `pa-Arab` | 🔴 **NOT_RECOMMENDED** (4.50) | 🔴 **NOT_RECOMMENDED** (5.40) | 🔴 **NOT_RECOMMENDED** (3.78) | 🔴 **NOT_RECOMMENDED** (6.62) | **Index-Translate 35B** |
| `pi` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.50) | **Tie** |
| `pl` | 🔵 **GOOD** (8.78) | 🔵 **GOOD** (8.08) | 🟢 **EXCELLENT** (9.51) | 🔵 **GOOD** (8.57) | **TranslateGemma 27B** |
| `ps` | 🔴 **NOT_RECOMMENDED** (4.18) | 🔴 **NOT_RECOMMENDED** (5.82) | 🔴 **NOT_RECOMMENDED** (3.98) | 🟡 **ACCEPTABLE** (6.80) | **Index-Translate 35B** |
| `pt` | 🟢 **EXCELLENT** (9.41) | 🔵 **GOOD** (8.28) | 🟢 **EXCELLENT** (9.71) | 🔵 **GOOD** (8.47) | **TranslateGemma 27B** |
| `pt-BR` | 🟢 **EXCELLENT** (9.60) | 🔵 **GOOD** (8.57) | 🟢 **EXCELLENT** (9.60) | 🔵 **GOOD** (8.75) | **Tie** |
| `pt-PT` | 🟢 **EXCELLENT** (9.26) | 🟡 **ACCEPTABLE** (7.37) | 🟢 **EXCELLENT** (9.45) | 🟡 **ACCEPTABLE** (6.47) | **TranslateGemma 27B** |
| `qu` | 🔴 **NOT_RECOMMENDED** (2.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.89) | 🔴 **NOT_RECOMMENDED** (2.19) | **Index-Translate 35B** |
| `rhg-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.23) | **Index-Translate 35B** |
| `rm` | 🔴 **NOT_RECOMMENDED** (2.63) | 🟡 **ACCEPTABLE** (6.61) | 🔴 **NOT_RECOMMENDED** (2.73) | 🔴 **NOT_RECOMMENDED** (6.36) | **Index-Translate 9B** |
| `rn` | 🔴 **NOT_RECOMMENDED** (1.89) | 🔴 **NOT_RECOMMENDED** (5.47) | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (3.79) | **Index-Translate 9B** |
| `ro` | 🟢 **EXCELLENT** (9.02) | 🟡 **ACCEPTABLE** (7.08) | 🟢 **EXCELLENT** (9.31) | 🟡 **ACCEPTABLE** (7.12) | **TranslateGemma 27B** |
| `ru` | 🔵 **GOOD** (8.70) | 🟢 **EXCELLENT** (9.08) | 🟢 **EXCELLENT** (9.43) | 🔵 **GOOD** (8.87) | **TranslateGemma 27B** |
| `rw` | 🔴 **NOT_RECOMMENDED** (2.47) | 🔴 **NOT_RECOMMENDED** (4.98) | 🔴 **NOT_RECOMMENDED** (3.36) | 🔴 **NOT_RECOMMENDED** (5.47) | **Index-Translate 35B** |
| `sa` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.27) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.78) | **Index-Translate 9B** |
| `sat-Latn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.20) | **Index-Translate 9B** |
| `sc` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (3.45) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (2.50) | **Index-Translate 9B** |
| `sd` | 🔴 **NOT_RECOMMENDED** (1.50) | 🔵 **GOOD** (7.97) | 🔴 **NOT_RECOMMENDED** (4.28) | 🟡 **ACCEPTABLE** (7.34) | **Index-Translate 9B** |
| `sd-Arab` | 🔴 **NOT_RECOMMENDED** (2.33) | 🟡 **ACCEPTABLE** (7.34) | 🔴 **NOT_RECOMMENDED** (2.09) | 🟡 **ACCEPTABLE** (7.04) | **Index-Translate 9B** |
| `sd-Deva` | 🔴 **NOT_RECOMMENDED** (2.00) | 🔴 **NOT_RECOMMENDED** (6.47) | 🔴 **NOT_RECOMMENDED** (2.00) | 🔴 **NOT_RECOMMENDED** (6.63) | **Index-Translate 35B** |
| `se` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (3.38) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (4.22) | **Index-Translate 35B** |
| `sg` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.64) | **Index-Translate 35B** |
| `si` | 🔴 **NOT_RECOMMENDED** (3.73) | 🔴 **NOT_RECOMMENDED** (5.54) | 🔴 **NOT_RECOMMENDED** (5.47) | 🔴 **NOT_RECOMMENDED** (6.12) | **Index-Translate 35B** |
| `sk` | 🟡 **ACCEPTABLE** (7.13) | 🟡 **ACCEPTABLE** (7.23) | 🟢 **EXCELLENT** (9.14) | 🔵 **GOOD** (8.21) | **TranslateGemma 27B** |
| `sl` | 🔴 **NOT_RECOMMENDED** (7.02) | 🟡 **ACCEPTABLE** (6.58) | 🔵 **GOOD** (8.71) | 🔴 **NOT_RECOMMENDED** (7.09) | **TranslateGemma 27B** |
| `sm` | 🔴 **NOT_RECOMMENDED** (2.87) | 🟡 **ACCEPTABLE** (6.45) | 🔴 **NOT_RECOMMENDED** (3.64) | 🟡 **ACCEPTABLE** (6.47) | **Tie** |
| `sn` | 🔴 **NOT_RECOMMENDED** (1.09) | 🔴 **NOT_RECOMMENDED** (3.95) | 🔴 **NOT_RECOMMENDED** (5.13) | 🟡 **ACCEPTABLE** (6.36) | **Index-Translate 35B** |
| `so` | 🔴 **NOT_RECOMMENDED** (3.23) | 🔴 **NOT_RECOMMENDED** (6.12) | 🔴 **NOT_RECOMMENDED** (4.36) | 🟡 **ACCEPTABLE** (7.09) | **Index-Translate 35B** |
| `sq` | 🔴 **NOT_RECOMMENDED** (5.11) | 🔴 **NOT_RECOMMENDED** (5.57) | 🟡 **ACCEPTABLE** (6.78) | 🟡 **ACCEPTABLE** (6.58) | **TranslateGemma 27B** |
| `sr` | 🔵 **GOOD** (7.75) | 🔴 **NOT_RECOMMENDED** (6.72) | 🔴 **NOT_RECOMMENDED** (7.63) | 🔴 **NOT_RECOMMENDED** (6.25) | **TranslateGemma 12B** |
| `sr-Cyrl` | 🔴 **NOT_RECOMMENDED** (6.07) | 🟡 **ACCEPTABLE** (6.82) | 🔵 **GOOD** (8.82) | 🔵 **GOOD** (7.90) | **TranslateGemma 27B** |
| `sr-Latn` | 🔵 **GOOD** (8.63) | 🔵 **GOOD** (8.89) | 🟢 **EXCELLENT** (9.14) | 🔵 **GOOD** (8.89) | **TranslateGemma 27B** |
| `sr-ME` | 🟡 **ACCEPTABLE** (7.29) | 🔴 **NOT_RECOMMENDED** (5.47) | 🔴 **NOT_RECOMMENDED** (6.89) | 🔴 **NOT_RECOMMENDED** (6.79) | **TranslateGemma 12B** |
| `ss` | 🔴 **NOT_RECOMMENDED** (2.11) | 🔴 **NOT_RECOMMENDED** (3.23) | 🔴 **NOT_RECOMMENDED** (3.23) | 🔴 **NOT_RECOMMENDED** (3.73) | **Index-Translate 35B** |
| `st` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.81) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.07) | **Index-Translate 9B** |
| `su` | 🔴 **NOT_RECOMMENDED** (4.22) | 🟡 **ACCEPTABLE** (6.34) | 🔴 **NOT_RECOMMENDED** (5.63) | 🟡 **ACCEPTABLE** (6.80) | **Index-Translate 35B** |
| `sv` | 🔵 **GOOD** (8.94) | 🟢 **EXCELLENT** (9.58) | 🟢 **EXCELLENT** (9.47) | 🟢 **EXCELLENT** (9.80) | **Index-Translate 35B** |
| `sw` | 🔴 **NOT_RECOMMENDED** (5.38) | 🔴 **NOT_RECOMMENDED** (5.25) | 🟡 **ACCEPTABLE** (7.21) | 🔴 **NOT_RECOMMENDED** (5.79) | **TranslateGemma 27B** |
| `sw-KE` | 🔴 **NOT_RECOMMENDED** (4.11) | 🔴 **NOT_RECOMMENDED** (5.62) | 🔵 **GOOD** (7.71) | 🟡 **ACCEPTABLE** (6.25) | **TranslateGemma 27B** |
| `sw-TZ` | 🔴 **NOT_RECOMMENDED** (5.13) | 🟡 **ACCEPTABLE** (6.36) | 🔵 **GOOD** (7.91) | 🟡 **ACCEPTABLE** (6.65) | **TranslateGemma 27B** |
| `ta` | 🔴 **NOT_RECOMMENDED** (8.78) | 🔴 **NOT_RECOMMENDED** (6.25) | 🔴 **NOT_RECOMMENDED** (9.26) | 🔵 **GOOD** (8.36) | **Index-Translate 35B** |
| `te` | 🔵 **GOOD** (7.98) | 🟡 **ACCEPTABLE** (6.83) | 🔵 **GOOD** (8.80) | 🟡 **ACCEPTABLE** (6.98) | **TranslateGemma 27B** |
| `tg` | 🔴 **NOT_RECOMMENDED** (3.33) | 🔴 **NOT_RECOMMENDED** (5.54) | 🟡 **ACCEPTABLE** (6.43) | 🟡 **ACCEPTABLE** (7.08) | **Index-Translate 35B** |
| `th` | 🔵 **GOOD** (8.34) | 🔵 **GOOD** (8.20) | 🟢 **EXCELLENT** (9.26) | 🟢 **EXCELLENT** (9.44) | **Index-Translate 35B** |
| `ti` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (4.98) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (4.98) | **Tie** |
| `tk` | 🔴 **NOT_RECOMMENDED** (1.20) | 🟡 **ACCEPTABLE** (6.21) | 🔴 **NOT_RECOMMENDED** (4.89) | 🟡 **ACCEPTABLE** (6.65) | **Index-Translate 35B** |
| `tk-Latn` | 🔴 **NOT_RECOMMENDED** (1.16) | 🔴 **NOT_RECOMMENDED** (5.89) | 🔴 **NOT_RECOMMENDED** (4.47) | 🟡 **ACCEPTABLE** (7.14) | **Index-Translate 35B** |
| `tl` | 🔵 **GOOD** (8.75) | 🔵 **GOOD** (7.94) | 🔴 **NOT_RECOMMENDED** (8.34) | 🟢 **EXCELLENT** (9.75) | **Index-Translate 35B** |
| `tn` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (3.29) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (3.47) | **Index-Translate 35B** |
| `to` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.20) | 🔴 **NOT_RECOMMENDED** (2.09) | 🔴 **NOT_RECOMMENDED** (1.64) | **TranslateGemma 27B** |
| `tr` | 🟡 **ACCEPTABLE** (7.38) | 🔵 **GOOD** (8.62) | 🔵 **GOOD** (8.62) | 🟡 **ACCEPTABLE** (7.38) | **Tie** |
| `ts` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.89) | **Index-Translate 35B** |
| `tt` | 🔴 **NOT_RECOMMENDED** (2.89) | 🟡 **ACCEPTABLE** (6.54) | 🔴 **NOT_RECOMMENDED** (4.47) | 🔴 **NOT_RECOMMENDED** (7.09) | **Index-Translate 9B** |
| `tw` | 🔴 **NOT_RECOMMENDED** (2.50) | 🔴 **NOT_RECOMMENDED** (1.64) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **TranslateGemma 12B** |
| `ty` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.89) | **Index-Translate 35B** |
| `ug` | 🔴 **NOT_RECOMMENDED** (2.23) | 🟡 **ACCEPTABLE** (7.27) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔵 **GOOD** (7.76) | **Index-Translate 35B** |
| `uk` | 🟢 **EXCELLENT** (9.39) | 🔵 **GOOD** (8.87) | 🟢 **EXCELLENT** (9.34) | 🔵 **GOOD** (8.87) | **Tie** |
| `unr-Deva` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (2.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **TranslateGemma 27B** |
| `ur` | 🔴 **NOT_RECOMMENDED** (6.47) | 🔴 **NOT_RECOMMENDED** (7.11) | 🔵 **GOOD** (8.62) | 🔵 **GOOD** (8.17) | **TranslateGemma 27B** |
| `uz` | 🔴 **NOT_RECOMMENDED** (5.09) | 🔴 **NOT_RECOMMENDED** (5.40) | 🔵 **GOOD** (7.93) | 🔴 **NOT_RECOMMENDED** (7.22) | **TranslateGemma 27B** |
| `uz-Latn` | 🔴 **NOT_RECOMMENDED** (3.50) | 🔴 **NOT_RECOMMENDED** (7.27) | 🔵 **GOOD** (8.47) | 🔴 **NOT_RECOMMENDED** (7.71) | **TranslateGemma 27B** |
| `ve` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.73) | 🔴 **NOT_RECOMMENDED** (1.73) | **Tie** |
| `vi` | 🟢 **EXCELLENT** (9.44) | 🔵 **GOOD** (7.94) | 🟢 **EXCELLENT** (9.69) | 🟡 **ACCEPTABLE** (7.25) | **TranslateGemma 27B** |
| `vo` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | **Tie** |
| `wa` | 🔴 **NOT_RECOMMENDED** (2.25) | 🔴 **NOT_RECOMMENDED** (3.23) | 🔴 **NOT_RECOMMENDED** (2.33) | 🔴 **NOT_RECOMMENDED** (3.12) | **Index-Translate 9B** |
| `wo` | 🔴 **NOT_RECOMMENDED** (1.16) | 🔴 **NOT_RECOMMENDED** (1.50) | 🔴 **NOT_RECOMMENDED** (1.20) | 🔴 **NOT_RECOMMENDED** (2.33) | **Index-Translate 35B** |
| `xh` | 🔴 **NOT_RECOMMENDED** (2.98) | 🔴 **NOT_RECOMMENDED** (4.43) | 🔴 **NOT_RECOMMENDED** (4.82) | 🔴 **NOT_RECOMMENDED** (5.29) | **Index-Translate 35B** |
| `xsr-Tibt` | 🔴 **NOT_RECOMMENDED** (2.23) | 🔴 **NOT_RECOMMENDED** (4.72) | 🔴 **NOT_RECOMMENDED** (2.33) | 🔴 **NOT_RECOMMENDED** (4.98) | **Index-Translate 35B** |
| `yi` | 🔴 **NOT_RECOMMENDED** (2.98) | 🔴 **NOT_RECOMMENDED** (5.22) | 🔴 **NOT_RECOMMENDED** (4.47) | 🔴 **NOT_RECOMMENDED** (5.95) | **Index-Translate 35B** |
| `yo` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (5.45) | 🔴 **NOT_RECOMMENDED** (2.98) | 🟡 **ACCEPTABLE** (6.58) | **Index-Translate 35B** |
| `za` | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.00) | 🔴 **NOT_RECOMMENDED** (1.50) | **Index-Translate 35B** |
| `zh` | 🔴 **NOT_RECOMMENDED** (8.67) | 🔵 **GOOD** (8.54) | 🔴 **NOT_RECOMMENDED** (8.98) | 🟢 **EXCELLENT** (9.89) | **Index-Translate 35B** |
| `zh-CN` | 🔴 **NOT_RECOMMENDED** (9.03) | 🔵 **GOOD** (8.61) | 🔴 **NOT_RECOMMENDED** (9.18) | 🟢 **EXCELLENT** (10.00) | **Index-Translate 35B** |
| `zh-TW` | 🔴 **NOT_RECOMMENDED** (7.95) | 🔴 **NOT_RECOMMENDED** (8.56) | 🔴 **NOT_RECOMMENDED** (9.44) | 🟢 **EXCELLENT** (9.38) | **Index-Translate 35B** |
| `zu` | 🔴 **NOT_RECOMMENDED** (5.09) | 🔴 **NOT_RECOMMENDED** (4.09) | 🔴 **NOT_RECOMMENDED** (5.53) | 🟡 **ACCEPTABLE** (6.07) | **Index-Translate 35B** |

## Quality Tier Reference
- 🟢 **EXCELLENT**: Native mobile UI quality, zero script/placeholder defects, ready for production.
- 🔵 **GOOD**: Natural and accurate, correct script, placeholders intact. Minor optional proofreading.
- 🟡 **ACCEPTABLE**: Understandable, but slightly stiff or literal. Requires human review.
- 🔴 **NOT_RECOMMENDED**: Broken syntax/placeholders, language drift, or wrong alphabet.
