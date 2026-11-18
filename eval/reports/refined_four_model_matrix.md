# LocalizePipe: Complete Multi-Model Steering Optimization Matrix

**Evaluation Objective**: Empirically assess whether compact ($le 65$ words) systemic language steering instructions elevate model performance across the mobile UI test corpus, and evaluate candidate models (**EuroLLM 22B**, **Hunyuan MT2 30B MoE**) against the established fleet (**TranslateGemma 12B/27B**, **Index-Translate 9B/35B**).

**Generated**: 12/11/2026, 11:58:23
**Evaluated Targets**: 104 candidate languages

## 1. Executive Summary & Fleet Metrics

- **Lightweight Duo Parity Ratio**: **35.3%** (12/34 languages where $\max(12\text{B}, 9\text{B}) \ge \max(27\text{B}, 35\text{B}) - 0.5$)
- **Flagship Exclusives**: **22** languages strictly require $27\text{B}$ or $35\text{B}$
- **Fleet Win Distribution**: 
  * TranslateGemma 12B: 7 wins
  * Index-Translate 9B: 66 wins
  * EuroLLM 22B: 0 wins
  * TranslateGemma 27B: 15 wins
  * Hunyuan MT2 30B MoE: 0 wins
  * Index-Translate 35B: 14 wins
  * Statistical Ties: 2

## 2. Pre-Phase B Candidate Selection Gate Analysis

### 2.1. Hunyuan MT2 30B MoE (`translate-hy30b:latest`)

- **Suite Average Score**: **6.50** (vs TG 27B: **7.74** | Index 35B: **7.77**)
- **Pairwise Parity/Win Ratio**: **5.9%** (2/34 languages where HY30B $\ge$ Best Flagship $- 0.2$)
- **Empirical Selection Gate Verdict**: 🔴 **DROP (Below Flagship Parity Gate)**

### 2.2. EuroLLM 22B (`translate-eu22b:latest`)

- **EU In-Domain Average (17 targets)**: **5.18** (vs TG 12B: **7.14** | TG 27B: **8.13**)
- **Non-EU Out-of-Domain Average (17 targets)**: **3.29** (Segregated from gate decision)
- **Empirical Selection Gate Verdict**: 🔴 **DROP (Below 12B Midweight Baseline in EU Domain)**

## 3. Fleet Head-to-Head Comparative Matrix

| Target | Language | 12B | 9B | EU 22B | 27B | HY 30B | 35B | Best Duo | Heavy Ceiling | Parity Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh-TW` | Traditional Chinese (Taiwan) | 8.6 | 9.3 | 7.0 | 9.1 | 8.8 | 7.2 | 9.3 | 9.1 | 🟢 **PARITY** |
| `ar` | Arabic | 9.1 | 8.5 | 7.1 | 9.0 | 8.5 | 9.0 | 9.1 | 9.0 | 🟢 **PARITY** |
| `ar-EG` | Arabic (Egypt) | 8.8 | 8.1 | 6.1 | 9.2 | 8.7 | 8.8 | 8.8 | 9.2 | 🟢 **PARITY** |
| `ar-MA` | Arabic (Morocco) | 8.7 | 7.1 | 7.3 | 8.8 | 8.3 | 8.8 | 8.7 | 8.8 | 🟢 **PARITY** |
| `he` | Hebrew | 7.4 | 7.1 | 2.0 | 7.6 | 7.5 | 6.8 | 7.4 | 7.6 | 🟢 **PARITY** |
| `iw` | Hebrew (Legacy Tag) | 7.4 | 6.8 | 2.5 | 8.1 | 7.0 | 7.7 | 7.4 | 8.1 | 🔴 **FLAGSHIP NEEDED** |
| `hu` | Hungarian | 7.0 | 7.1 | 6.4 | 8.4 | 6.3 | 7.4 | 7.1 | 8.4 | 🔴 **FLAGSHIP NEEDED** |
| `fi` | Finnish | 7.4 | 8.4 | 6.3 | 8.3 | 6.6 | 7.6 | 8.4 | 8.3 | 🟢 **PARITY** |
| `uz-Latn` | Uzbek (Latin) | 6.5 | 6.3 | 2.1 | 8.2 | 5.6 | 8.3 | 6.5 | 8.3 | 🔴 **FLAGSHIP NEEDED** |
| `cnr-Latn` | Montenegrin (Latin) | 7.3 | 6.9 | 4.7 | 8.4 | 6.3 | 8.3 | 7.3 | 8.4 | 🔴 **FLAGSHIP NEEDED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | 6.9 | 6.0 | 3.1 | 7.7 | 7.0 | 7.1 | 6.9 | 7.7 | 🔴 **FLAGSHIP NEEDED** |
| `sr-Cyrl` | Serbian (Cyrillic) | 7.3 | 6.8 | 3.0 | 8.9 | 8.5 | 9.3 | 7.3 | 9.3 | 🔴 **FLAGSHIP NEEDED** |
| `tk-Latn` | Turkmen (Latin) | 4.2 | 5.3 | 1.7 | 5.2 | 3.2 | 6.4 | 5.3 | 6.4 | 🔴 **FLAGSHIP NEEDED** |
| `ku-Latn` | Kurdish (Latin) | 3.0 | 6.3 | 1.8 | 5.1 | 2.3 | 6.4 | 6.3 | 6.4 | 🟢 **PARITY** |
| `crh-Latn` | Crimean Tatar (Latin) | 3.7 | 2.2 | 3.1 | 5.7 | 4.5 | 2.7 | 3.7 | 5.7 | 🔴 **FLAGSHIP NEEDED** |
| `co` | Corsican | 6.9 | 8.6 | 4.0 | 7.1 | 6.0 | 9.2 | 8.6 | 9.2 | 🔴 **FLAGSHIP NEEDED** |
| `et` | Estonian | 6.6 | 7.7 | 6.2 | 7.6 | 7.8 | 8.7 | 7.7 | 8.7 | 🔴 **FLAGSHIP NEEDED** |
| `af` | Afrikaans | 6.8 | 7.2 | 3.5 | 8.7 | 6.5 | 7.3 | 7.2 | 8.7 | 🔴 **FLAGSHIP NEEDED** |
| `az` | Azerbaijani (Latin) | 6.7 | 6.7 | 3.1 | 7.2 | 6.4 | 7.6 | 6.7 | 7.6 | 🔴 **FLAGSHIP NEEDED** |
| `ba` | Bashkir | 3.0 | 6.9 | 1.9 | 6.3 | 2.9 | 7.9 | 6.9 | 7.9 | 🔴 **FLAGSHIP NEEDED** |
| `ckb` | Central Kurdish (Sorani) | 2.2 | 6.0 | 1.7 | 4.8 | 2.1 | 7.1 | 6.0 | 7.1 | 🔴 **FLAGSHIP NEEDED** |
| `gl` | Galician | 8.1 | 8.0 | 8.1 | 8.3 | 8.1 | 9.2 | 8.1 | 9.2 | 🔴 **FLAGSHIP NEEDED** |
| `sk` | Slovak | 7.7 | 7.4 | 6.7 | 9.3 | 7.2 | 7.4 | 7.7 | 9.3 | 🔴 **FLAGSHIP NEEDED** |
| `sl` | Slovenian | 7.1 | 7.1 | 5.9 | 8.0 | 6.1 | 8.6 | 7.1 | 8.6 | 🔴 **FLAGSHIP NEEDED** |
| `lv` | Latvian | 7.3 | 7.8 | 8.3 | 8.6 | 6.9 | 7.0 | 7.8 | 8.6 | 🔴 **FLAGSHIP NEEDED** |
| `nn` | Norwegian Nynorsk | 7.3 | 7.0 | 5.1 | 7.9 | 7.4 | 8.5 | 7.3 | 8.5 | 🔴 **FLAGSHIP NEEDED** |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | 6.7 | 6.5 | 5.0 | 6.6 | 5.6 | 8.5 | 6.7 | 8.5 | 🔴 **FLAGSHIP NEEDED** |
| `be` | Belarusian | 6.8 | 8.0 | 2.2 | 8.4 | 5.7 | 8.4 | 8.0 | 8.4 | 🟢 **PARITY** |
| `bg` | Bulgarian | 9.3 | 8.1 | 7.7 | 9.4 | 7.7 | 8.6 | 9.3 | 9.4 | 🟢 **PARITY** |
| `bn` | Bengali | 6.0 | 8.5 | 2.5 | 8.8 | 8.6 | 8.7 | 8.5 | 8.8 | 🟢 **PARITY** |
| `eo` | Esperanto | 5.1 | 7.0 | 1.9 | 6.3 | 5.9 | 7.9 | 7.0 | 7.9 | 🔴 **FLAGSHIP NEEDED** |
| `ug` | Uyghur | 3.3 | 7.0 | 1.6 | 4.0 | 5.2 | 6.6 | 7.0 | 6.6 | 🟢 **PARITY** |
| `ur` | Urdu | 7.3 | 7.5 | 2.5 | 8.5 | 8.4 | 7.3 | 7.5 | 8.5 | 🔴 **FLAGSHIP NEEDED** |
| `ta` | Tamil | 8.8 | 8.4 | 2.1 | 9.3 | 7.8 | 7.8 | 8.8 | 9.3 | 🟢 **PARITY** |
| `nl` | Dutch | 8.4 | 8.5 | - | - | - | - | 8.5 | - | Pending |
| `pl` | Polish | 8.4 | 8.8 | - | - | - | - | 8.8 | - | Pending |
| `cs` | Czech | 8.3 | 8.5 | - | - | - | - | 8.5 | - | Pending |
| `ca` | Catalan | 7.7 | 8.8 | - | - | - | - | 8.8 | - | Pending |
| `th` | Thai | 8.9 | 8.9 | - | - | - | - | 8.9 | - | Pending |
| `tl` | Tagalog | 8.7 | 9.5 | - | - | - | - | 9.5 | - | Pending |
| `zh` | Chinese | 8.5 | 9.7 | - | - | - | - | 9.7 | - | Pending |
| `zh-CN` | Simplified Chinese | 8.6 | 9.4 | - | - | - | - | 9.4 | - | Pending |
| `hi` | Hindi | 8.7 | 8.9 | - | - | - | - | 8.9 | - | Pending |
| `mr` | Marathi | 7.8 | 8.7 | - | - | - | - | 8.7 | - | Pending |
| `gu` | Gujarati | 8.0 | 8.5 | - | - | - | - | 8.5 | - | Pending |
| `ml` | Malayalam | 7.0 | 5.8 | - | - | - | - | 7.0 | - | Pending |
| `cy` | Welsh | 3.0 | 6.3 | - | - | - | - | 6.3 | - | Pending |
| `ga` | Irish | 3.1 | 5.5 | - | - | - | - | 5.5 | - | Pending |
| `gd` | Scottish Gaelic | 2.2 | 6.3 | - | - | - | - | 6.3 | - | Pending |
| `fo` | Faroese | 3.8 | 5.5 | - | - | - | - | 5.5 | - | Pending |
| `fy` | Western Frisian | 4.7 | 6.4 | - | - | - | - | 6.4 | - | Pending |
| `lb` | Luxembourgish | 6.3 | 6.1 | - | - | - | - | 6.3 | - | Pending |
| `eu` | Basque | 5.7 | 8.3 | - | - | - | - | 8.3 | - | Pending |
| `sq` | Albanian | 5.6 | 8.4 | - | - | - | - | 8.4 | - | Pending |
| `la` | Latin | 4.7 | 4.6 | - | - | - | - | 4.7 | - | Pending |
| `ia` | Interlingua | 4.8 | 3.2 | - | - | - | - | 4.8 | - | Pending |
| `ht` | Haitian Creole | 6.4 | 6.5 | - | - | - | - | 6.5 | - | Pending |
| `sw` | Swahili | 6.1 | 6.1 | - | - | - | - | 6.1 | - | Pending |
| `sw-KE` | Swahili (Kenya) | 5.5 | 6.0 | - | - | - | - | 6.0 | - | Pending |
| `sw-TZ` | Swahili (Tanzania) | 5.5 | 6.3 | - | - | - | - | 6.3 | - | Pending |
| `ha` | Hausa | 4.9 | 6.4 | - | - | - | - | 6.4 | - | Pending |
| `so` | Somali | 4.0 | 8.2 | - | - | - | - | 8.2 | - | Pending |
| `sn` | Shona | 2.8 | 5.2 | - | - | - | - | 5.2 | - | Pending |
| `yo` | Yoruba | 2.8 | 5.0 | - | - | - | - | 5.0 | - | Pending |
| `zu` | Zulu | 5.4 | 6.5 | - | - | - | - | 6.5 | - | Pending |
| `kr` | Kanuri | 1.2 | 2.1 | - | - | - | - | 2.1 | - | Pending |
| `hy` | Armenian | 5.1 | 6.3 | - | - | - | - | 6.3 | - | Pending |
| `ka` | Georgian | 5.0 | 5.5 | - | - | - | - | 5.5 | - | Pending |
| `tg` | Tajik | 4.2 | 5.2 | - | - | - | - | 5.2 | - | Pending |
| `ps` | Pashto | 4.3 | 6.1 | - | - | - | - | 6.1 | - | Pending |
| `mt` | Maltese | 5.0 | 5.7 | - | - | - | - | 5.7 | - | Pending |
| `jv` | Javanese | 5.3 | 8.4 | - | - | - | - | 8.4 | - | Pending |
| `mi` | Maori | 2.9 | 8.8 | - | - | - | - | 8.8 | - | Pending |
| `uz` | Uzbek | 6.1 | 5.4 | - | - | - | - | 6.1 | - | Pending |
| `ms-Arab` | Malay (Arabic / Jawi) | 1.5 | 6.8 | - | - | - | - | 6.8 | - | Pending |
| `pa-Arab` | Punjabi (Arabic / Shahmukhi) | 4.3 | 7.0 | - | - | - | - | 7.0 | - | Pending |
| `sd-Deva` | Sindhi (Devanagari) | 3.7 | 5.2 | - | - | - | - | 5.2 | - | Pending |
| `yi` | Yiddish | 3.6 | 5.0 | - | - | - | - | 5.0 | - | Pending |
| `ji` | Yiddish (Legacy) | 3.6 | 6.0 | - | - | - | - | 6.0 | - | Pending |
| `lo` | Lao | 6.1 | 6.4 | - | - | - | - | 6.4 | - | Pending |
| `as` | Assamese | 5.2 | 8.4 | - | - | - | - | 8.4 | - | Pending |
| `cv` | Chuvash | 2.0 | 6.3 | - | - | - | - | 6.3 | - | Pending |
| `si` | Sinhala | 4.1 | 6.5 | - | - | - | - | 6.5 | - | Pending |
| `om` | Oromo | 3.0 | 6.5 | - | - | - | - | 6.5 | - | Pending |
| `am` | Amharic | - | 5.1 | - | - | - | - | 5.1 | - | Pending |
| `an` | Aragonese | - | 3.5 | - | - | - | - | 3.5 | - | Pending |
| `bh` | Bihari | - | 4.8 | - | - | - | - | 4.8 | - | Pending |
| `bo` | Tibetan | - | 5.0 | - | - | - | - | 5.0 | - | Pending |
| `dv` | Divehi | - | 5.3 | - | - | - | - | 5.3 | - | Pending |
| `dz` | Dzongkha | - | 4.5 | - | - | - | - | 4.5 | - | Pending |
| `ig` | Igbo | - | 6.4 | - | - | - | - | 6.4 | - | Pending |
| `io` | Ido | - | 2.5 | - | - | - | - | 2.5 | - | Pending |
| `li` | Limburgish | - | 2.3 | - | - | - | - | 2.3 | - | Pending |
| `nd` | North Ndebele | - | 2.2 | - | - | - | - | 2.2 | - | Pending |
| `nr` | South Ndebele | - | 2.6 | - | - | - | - | 2.6 | - | Pending |
| `ny` | Nyanja | - | 5.8 | - | - | - | - | 5.8 | - | Pending |
| `os` | Ossetian | - | 4.3 | - | - | - | - | 4.3 | - | Pending |
| `rn` | Rundi | - | 5.2 | - | - | - | - | 5.2 | - | Pending |
| `rw` | Kinyarwanda | - | 5.4 | - | - | - | - | 5.4 | - | Pending |
| `se` | Northern Sami | - | 4.0 | - | - | - | - | 4.0 | - | Pending |
| `st` | Southern Sotho | - | 6.3 | - | - | - | - | 6.3 | - | Pending |
| `ti` | Tigrinya | - | 5.6 | - | - | - | - | 5.6 | - | Pending |
| `xh` | Xhosa | - | 6.1 | - | - | - | - | 6.1 | - | Pending |
| `xsr-Tibt` | Sherpa (Tibetan) | - | 5.2 | - | - | - | - | 5.2 | - | Pending |

## 4. Individual Model Performance (Baseline vs Steered)

### 4.1. TranslateGemma 12B

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $\Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh-TW` | Traditional Chinese (Taiwan) | NOT_RECOMMENDED | 7.95 | NOT_RECOMMENDED | 8.58 | +0.63 | ⚪ **UNCHANGED** |
| `ar` | Arabic | NOT_RECOMMENDED | 9.05 | EXCELLENT | 9.06 | +0.01 | ⚪ **UNCHANGED** |
| `ar-EG` | Arabic (Egypt) | NOT_RECOMMENDED | 8.91 | GOOD | 8.80 | -0.11 | ⚪ **UNCHANGED** |
| `ar-MA` | Arabic (Morocco) | GOOD | 8.41 | GOOD | 8.71 | +0.30 | ⚪ **UNCHANGED** |
| `he` | Hebrew | NOT_RECOMMENDED | 8.09 | NOT_RECOMMENDED | 7.44 | -0.65 | ⚪ **UNCHANGED** |
| `iw` | Hebrew (Legacy Tag) | NOT_RECOMMENDED | 8.98 | NOT_RECOMMENDED | 7.37 | -1.61 | 🔴 **REGRESSED** |
| `hu` | Hungarian | NOT_RECOMMENDED | 7.93 | NOT_RECOMMENDED | 7.02 | -0.91 | ⚪ **UNCHANGED** |
| `fi` | Finnish | NOT_RECOMMENDED | 7.02 | ACCEPTABLE | 7.37 | +0.35 | ⚪ **UNCHANGED** |
| `uz-Latn` | Uzbek (Latin) | NOT_RECOMMENDED | 3.50 | NOT_RECOMMENDED | 6.47 | +2.97 | 🟢 **IMPROVED** |
| `cnr-Latn` | Montenegrin (Latin) | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 7.33 | +6.33 | 🟢 **IMPROVED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | NOT_RECOMMENDED | 1.73 | NOT_RECOMMENDED | 6.89 | +5.16 | 🟢 **IMPROVED** |
| `sr-Cyrl` | Serbian (Cyrillic) | NOT_RECOMMENDED | 6.07 | ACCEPTABLE | 7.29 | +1.22 | 🟢 **IMPROVED** |
| `tk-Latn` | Turkmen (Latin) | NOT_RECOMMENDED | 1.16 | NOT_RECOMMENDED | 4.22 | +3.06 | 🟢 **IMPROVED** |
| `ku-Latn` | Kurdish (Latin) | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 2.98 | +0.75 | ⚪ **UNCHANGED** |
| `crh-Latn` | Crimean Tatar (Latin) | NOT_RECOMMENDED | 3.23 | NOT_RECOMMENDED | 3.67 | +0.44 | ⚪ **UNCHANGED** |
| `co` | Corsican | NOT_RECOMMENDED | 1.00 | ACCEPTABLE | 6.89 | +5.89 | 🟢 **IMPROVED** |
| `et` | Estonian | NOT_RECOMMENDED | 5.53 | NOT_RECOMMENDED | 6.57 | +1.04 | 🟢 **IMPROVED** |
| `af` | Afrikaans | NOT_RECOMMENDED | 6.47 | NOT_RECOMMENDED | 6.84 | +0.37 | ⚪ **UNCHANGED** |
| `az` | Azerbaijani (Latin) | ACCEPTABLE | 6.98 | ACCEPTABLE | 6.67 | -0.31 | ⚪ **UNCHANGED** |
| `ba` | Bashkir | NOT_RECOMMENDED | 2.00 | NOT_RECOMMENDED | 2.98 | +0.98 | ⚪ **UNCHANGED** |
| `ckb` | Central Kurdish (Sorani) | NOT_RECOMMENDED | 3.23 | NOT_RECOMMENDED | 2.23 | -1.00 | ⚪ **UNCHANGED** |
| `gl` | Galician | ACCEPTABLE | 7.22 | GOOD | 8.14 | +0.92 | ⚪ **UNCHANGED** |
| `sk` | Slovak | ACCEPTABLE | 7.13 | GOOD | 7.66 | +0.53 | ⚪ **UNCHANGED** |
| `sl` | Slovenian | NOT_RECOMMENDED | 7.02 | ACCEPTABLE | 7.08 | +0.06 | ⚪ **UNCHANGED** |
| `lv` | Latvian | ACCEPTABLE | 6.98 | NOT_RECOMMENDED | 7.26 | +0.28 | ⚪ **UNCHANGED** |
| `nn` | Norwegian Nynorsk | ACCEPTABLE | 6.58 | ACCEPTABLE | 7.32 | +0.74 | ⚪ **UNCHANGED** |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | ACCEPTABLE | 7.29 | NOT_RECOMMENDED | 6.67 | -0.62 | ⚪ **UNCHANGED** |
| `be` | Belarusian | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 6.76 | +5.76 | 🟢 **IMPROVED** |
| `bg` | Bulgarian | GOOD | 8.29 | EXCELLENT | 9.25 | +0.96 | ⚪ **UNCHANGED** |
| `bn` | Bengali | NOT_RECOMMENDED | 7.72 | NOT_RECOMMENDED | 5.98 | -1.74 | 🔴 **REGRESSED** |
| `eo` | Esperanto | NOT_RECOMMENDED | 5.16 | NOT_RECOMMENDED | 5.09 | -0.07 | ⚪ **UNCHANGED** |
| `ug` | Uyghur | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 3.33 | +1.10 | 🟢 **IMPROVED** |
| `ur` | Urdu | NOT_RECOMMENDED | 6.47 | ACCEPTABLE | 7.27 | +0.80 | ⚪ **UNCHANGED** |
| `ta` | Tamil | NOT_RECOMMENDED | 8.78 | GOOD | 8.76 | -0.02 | ⚪ **UNCHANGED** |
| `nl` | Dutch | GOOD | 8.86 | GOOD | 8.42 | -0.44 | ⚪ **UNCHANGED** |
| `pl` | Polish | GOOD | 8.78 | GOOD | 8.41 | -0.37 | ⚪ **UNCHANGED** |
| `cs` | Czech | GOOD | 8.75 | GOOD | 8.34 | -0.41 | ⚪ **UNCHANGED** |
| `ca` | Catalan | GOOD | 7.62 | GOOD | 7.71 | +0.09 | ⚪ **UNCHANGED** |
| `th` | Thai | GOOD | 8.34 | NOT_RECOMMENDED | 8.89 | +0.55 | ⚪ **UNCHANGED** |
| `tl` | Tagalog | GOOD | 8.75 | GOOD | 8.68 | -0.07 | ⚪ **UNCHANGED** |
| `zh` | Chinese | NOT_RECOMMENDED | 8.67 | NOT_RECOMMENDED | 8.47 | -0.20 | ⚪ **UNCHANGED** |
| `zh-CN` | Simplified Chinese | NOT_RECOMMENDED | 9.03 | NOT_RECOMMENDED | 8.58 | -0.45 | ⚪ **UNCHANGED** |
| `hi` | Hindi | GOOD | 7.93 | NOT_RECOMMENDED | 8.71 | +0.78 | ⚪ **UNCHANGED** |
| `mr` | Marathi | GOOD | 7.71 | GOOD | 7.75 | +0.04 | ⚪ **UNCHANGED** |
| `gu` | Gujarati | NOT_RECOMMENDED | 8.89 | GOOD | 8.02 | -0.87 | ⚪ **UNCHANGED** |
| `ml` | Malayalam | NOT_RECOMMENDED | 6.43 | NOT_RECOMMENDED | 6.98 | +0.55 | ⚪ **UNCHANGED** |
| `cy` | Welsh | NOT_RECOMMENDED | 2.56 | NOT_RECOMMENDED | 2.98 | +0.42 | ⚪ **UNCHANGED** |
| `ga` | Irish | NOT_RECOMMENDED | 3.67 | NOT_RECOMMENDED | 3.07 | -0.60 | ⚪ **UNCHANGED** |
| `gd` | Scottish Gaelic | NOT_RECOMMENDED | 2.98 | NOT_RECOMMENDED | 2.23 | -0.75 | ⚪ **UNCHANGED** |
| `fo` | Faroese | NOT_RECOMMENDED | 3.23 | NOT_RECOMMENDED | 3.76 | +0.53 | ⚪ **UNCHANGED** |
| `fy` | Western Frisian | NOT_RECOMMENDED | 4.36 | NOT_RECOMMENDED | 4.72 | +0.36 | ⚪ **UNCHANGED** |
| `lb` | Luxembourgish | NOT_RECOMMENDED | 4.47 | ACCEPTABLE | 6.25 | +1.78 | 🟢 **IMPROVED** |
| `eu` | Basque | NOT_RECOMMENDED | 5.02 | NOT_RECOMMENDED | 5.68 | +0.66 | ⚪ **UNCHANGED** |
| `sq` | Albanian | NOT_RECOMMENDED | 5.11 | NOT_RECOMMENDED | 5.58 | +0.47 | ⚪ **UNCHANGED** |
| `la` | Latin | NOT_RECOMMENDED | 4.71 | NOT_RECOMMENDED | 4.71 | 0.00 | ⚪ **UNCHANGED** |
| `ia` | Interlingua | NOT_RECOMMENDED | 5.02 | NOT_RECOMMENDED | 4.76 | -0.26 | ⚪ **UNCHANGED** |
| `ht` | Haitian Creole | NOT_RECOMMENDED | 4.38 | ACCEPTABLE | 6.36 | +1.98 | 🟢 **IMPROVED** |
| `sw` | Swahili | NOT_RECOMMENDED | 5.38 | ACCEPTABLE | 6.13 | +0.75 | ⚪ **UNCHANGED** |
| `sw-KE` | Swahili (Kenya) | NOT_RECOMMENDED | 4.11 | NOT_RECOMMENDED | 5.47 | +1.36 | 🟢 **IMPROVED** |
| `sw-TZ` | Swahili (Tanzania) | NOT_RECOMMENDED | 5.13 | NOT_RECOMMENDED | 5.47 | +0.34 | ⚪ **UNCHANGED** |
| `ha` | Hausa | NOT_RECOMMENDED | 3.23 | NOT_RECOMMENDED | 4.87 | +1.64 | 🟢 **IMPROVED** |
| `so` | Somali | NOT_RECOMMENDED | 3.23 | NOT_RECOMMENDED | 3.98 | +0.75 | ⚪ **UNCHANGED** |
| `sn` | Shona | NOT_RECOMMENDED | 1.09 | NOT_RECOMMENDED | 2.82 | +1.73 | 🟢 **IMPROVED** |
| `yo` | Yoruba | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 2.78 | +1.78 | 🟢 **IMPROVED** |
| `zu` | Zulu | NOT_RECOMMENDED | 5.09 | NOT_RECOMMENDED | 5.38 | +0.29 | ⚪ **UNCHANGED** |
| `kr` | Kanuri | NOT_RECOMMENDED | 8.73 | NOT_RECOMMENDED | 1.20 | -7.53 | 🔴 **REGRESSED** |
| `hy` | Armenian | NOT_RECOMMENDED | 5.18 | NOT_RECOMMENDED | 5.07 | -0.11 | ⚪ **UNCHANGED** |
| `ka` | Georgian | NOT_RECOMMENDED | 3.98 | NOT_RECOMMENDED | 4.98 | +1.00 | ⚪ **UNCHANGED** |
| `tg` | Tajik | NOT_RECOMMENDED | 3.33 | NOT_RECOMMENDED | 4.22 | +0.89 | ⚪ **UNCHANGED** |
| `ps` | Pashto | NOT_RECOMMENDED | 4.18 | NOT_RECOMMENDED | 4.34 | +0.16 | ⚪ **UNCHANGED** |
| `mt` | Maltese | NOT_RECOMMENDED | 3.95 | NOT_RECOMMENDED | 4.98 | +1.03 | 🟢 **IMPROVED** |
| `jv` | Javanese | NOT_RECOMMENDED | 5.47 | NOT_RECOMMENDED | 5.25 | -0.22 | ⚪ **UNCHANGED** |
| `mi` | Maori | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 2.92 | +1.92 | 🟢 **IMPROVED** |
| `uz` | Uzbek | NOT_RECOMMENDED | 5.09 | NOT_RECOMMENDED | 6.07 | +0.98 | ⚪ **UNCHANGED** |
| `ms-Arab` | Malay (Arabic / Jawi) | NOT_RECOMMENDED | 8.64 | NOT_RECOMMENDED | 1.50 | -7.14 | 🔴 **REGRESSED** |
| `pa-Arab` | Punjabi (Arabic / Shahmukhi) | NOT_RECOMMENDED | 4.50 | NOT_RECOMMENDED | 4.28 | -0.22 | ⚪ **UNCHANGED** |
| `sd-Deva` | Sindhi (Devanagari) | NOT_RECOMMENDED | 2.00 | NOT_RECOMMENDED | 3.73 | +1.73 | 🟢 **IMPROVED** |
| `yi` | Yiddish | NOT_RECOMMENDED | 2.98 | NOT_RECOMMENDED | 3.64 | +0.66 | ⚪ **UNCHANGED** |
| `ji` | Yiddish (Legacy) | NOT_RECOMMENDED | 2.98 | NOT_RECOMMENDED | 3.64 | +0.66 | ⚪ **UNCHANGED** |
| `lo` | Lao | NOT_RECOMMENDED | 5.25 | NOT_RECOMMENDED | 6.07 | +0.82 | ⚪ **UNCHANGED** |
| `as` | Assamese | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 5.18 | +4.18 | 🟢 **IMPROVED** |
| `cv` | Chuvash | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 1.98 | +0.98 | ⚪ **UNCHANGED** |
| `si` | Sinhala | NOT_RECOMMENDED | 3.73 | NOT_RECOMMENDED | 4.09 | +0.36 | ⚪ **UNCHANGED** |
| `om` | Oromo | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 2.98 | +1.98 | 🟢 **IMPROVED** |
| `am` | Amharic | NOT_RECOMMENDED | 2.98 | PENDING | - | - | Pending |
| `an` | Aragonese | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `bh` | Bihari | NOT_RECOMMENDED | 3.00 | PENDING | - | - | Pending |
| `bo` | Tibetan | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `dv` | Divehi | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `dz` | Dzongkha | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `ig` | Igbo | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `io` | Ido | NOT_RECOMMENDED | 4.28 | PENDING | - | - | Pending |
| `li` | Limburgish | NOT_RECOMMENDED | 2.63 | PENDING | - | - | Pending |
| `nd` | North Ndebele | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `nr` | South Ndebele | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `ny` | Nyanja | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `os` | Ossetian | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `rn` | Rundi | NOT_RECOMMENDED | 1.89 | PENDING | - | - | Pending |
| `rw` | Kinyarwanda | NOT_RECOMMENDED | 2.47 | PENDING | - | - | Pending |
| `se` | Northern Sami | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `st` | Southern Sotho | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `ti` | Tigrinya | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `xh` | Xhosa | NOT_RECOMMENDED | 2.98 | PENDING | - | - | Pending |
| `xsr-Tibt` | Sherpa (Tibetan) | NOT_RECOMMENDED | 2.23 | PENDING | - | - | Pending |

### 4.2. Index-Translate 9B

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $\Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh-TW` | Traditional Chinese (Taiwan) | NOT_RECOMMENDED | 8.56 | EXCELLENT | 9.29 | +0.73 | ⚪ **UNCHANGED** |
| `ar` | Arabic | NOT_RECOMMENDED | 5.13 | NOT_RECOMMENDED | 8.53 | +3.40 | 🟢 **IMPROVED** |
| `ar-EG` | Arabic (Egypt) | NOT_RECOMMENDED | 6.40 | NOT_RECOMMENDED | 8.11 | +1.71 | 🟢 **IMPROVED** |
| `ar-MA` | Arabic (Morocco) | NOT_RECOMMENDED | 6.56 | NOT_RECOMMENDED | 7.14 | +0.58 | ⚪ **UNCHANGED** |
| `he` | Hebrew | ACCEPTABLE | 6.65 | ACCEPTABLE | 7.11 | +0.46 | ⚪ **UNCHANGED** |
| `iw` | Hebrew (Legacy Tag) | NOT_RECOMMENDED | 6.34 | ACCEPTABLE | 6.76 | +0.42 | ⚪ **UNCHANGED** |
| `hu` | Hungarian | ACCEPTABLE | 6.94 | ACCEPTABLE | 7.11 | +0.17 | ⚪ **UNCHANGED** |
| `fi` | Finnish | NOT_RECOMMENDED | 7.79 | GOOD | 8.42 | +0.63 | ⚪ **UNCHANGED** |
| `uz-Latn` | Uzbek (Latin) | NOT_RECOMMENDED | 7.27 | NOT_RECOMMENDED | 6.25 | -1.02 | 🔴 **REGRESSED** |
| `cnr-Latn` | Montenegrin (Latin) | GOOD | 7.76 | NOT_RECOMMENDED | 6.91 | -0.85 | ⚪ **UNCHANGED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | ACCEPTABLE | 6.29 | NOT_RECOMMENDED | 5.98 | -0.31 | ⚪ **UNCHANGED** |
| `sr-Cyrl` | Serbian (Cyrillic) | ACCEPTABLE | 6.82 | NOT_RECOMMENDED | 6.76 | -0.06 | ⚪ **UNCHANGED** |
| `tk-Latn` | Turkmen (Latin) | NOT_RECOMMENDED | 5.89 | NOT_RECOMMENDED | 5.29 | -0.60 | ⚪ **UNCHANGED** |
| `ku-Latn` | Kurdish (Latin) | NOT_RECOMMENDED | 3.45 | NOT_RECOMMENDED | 6.34 | +2.89 | 🟢 **IMPROVED** |
| `crh-Latn` | Crimean Tatar (Latin) | NOT_RECOMMENDED | 2.33 | NOT_RECOMMENDED | 2.23 | -0.10 | ⚪ **UNCHANGED** |
| `co` | Corsican | NOT_RECOMMENDED | 5.88 | NOT_RECOMMENDED | 8.55 | +2.67 | 🟢 **IMPROVED** |
| `et` | Estonian | ACCEPTABLE | 6.52 | GOOD | 7.70 | +1.18 | 🟢 **IMPROVED** |
| `af` | Afrikaans | ACCEPTABLE | 6.23 | ACCEPTABLE | 7.21 | +0.98 | ⚪ **UNCHANGED** |
| `az` | Azerbaijani (Latin) | ACCEPTABLE | 6.47 | NOT_RECOMMENDED | 6.65 | +0.18 | ⚪ **UNCHANGED** |
| `ba` | Bashkir | ACCEPTABLE | 6.43 | ACCEPTABLE | 6.94 | +0.51 | ⚪ **UNCHANGED** |
| `ckb` | Central Kurdish (Sorani) | ACCEPTABLE | 6.05 | NOT_RECOMMENDED | 5.98 | -0.07 | ⚪ **UNCHANGED** |
| `gl` | Galician | ACCEPTABLE | 7.25 | NOT_RECOMMENDED | 8.02 | +0.77 | ⚪ **UNCHANGED** |
| `sk` | Slovak | ACCEPTABLE | 7.23 | NOT_RECOMMENDED | 7.44 | +0.21 | ⚪ **UNCHANGED** |
| `sl` | Slovenian | ACCEPTABLE | 6.58 | NOT_RECOMMENDED | 7.13 | +0.55 | ⚪ **UNCHANGED** |
| `lv` | Latvian | ACCEPTABLE | 7.27 | GOOD | 7.82 | +0.55 | ⚪ **UNCHANGED** |
| `nn` | Norwegian Nynorsk | ACCEPTABLE | 6.76 | ACCEPTABLE | 6.96 | +0.20 | ⚪ **UNCHANGED** |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | NOT_RECOMMENDED | 5.47 | NOT_RECOMMENDED | 6.48 | +1.01 | 🟢 **IMPROVED** |
| `be` | Belarusian | GOOD | 8.85 | NOT_RECOMMENDED | 7.98 | -0.87 | ⚪ **UNCHANGED** |
| `bg` | Bulgarian | NOT_RECOMMENDED | 7.56 | NOT_RECOMMENDED | 8.09 | +0.53 | ⚪ **UNCHANGED** |
| `bn` | Bengali | GOOD | 8.49 | GOOD | 8.48 | -0.01 | ⚪ **UNCHANGED** |
| `eo` | Esperanto | ACCEPTABLE | 7.07 | ACCEPTABLE | 6.98 | -0.09 | ⚪ **UNCHANGED** |
| `ug` | Uyghur | ACCEPTABLE | 7.27 | ACCEPTABLE | 6.98 | -0.29 | ⚪ **UNCHANGED** |
| `ur` | Urdu | NOT_RECOMMENDED | 7.11 | NOT_RECOMMENDED | 7.52 | +0.41 | ⚪ **UNCHANGED** |
| `ta` | Tamil | NOT_RECOMMENDED | 6.25 | GOOD | 8.37 | +2.12 | 🟢 **IMPROVED** |
| `nl` | Dutch | GOOD | 7.72 | GOOD | 8.49 | +0.77 | ⚪ **UNCHANGED** |
| `pl` | Polish | GOOD | 8.08 | GOOD | 8.82 | +0.74 | ⚪ **UNCHANGED** |
| `cs` | Czech | GOOD | 8.03 | EXCELLENT | 8.50 | +0.47 | ⚪ **UNCHANGED** |
| `ca` | Catalan | ACCEPTABLE | 7.40 | GOOD | 8.79 | +1.39 | 🟢 **IMPROVED** |
| `th` | Thai | GOOD | 8.20 | GOOD | 8.89 | +0.69 | ⚪ **UNCHANGED** |
| `tl` | Tagalog | GOOD | 7.94 | EXCELLENT | 9.46 | +1.52 | 🟢 **IMPROVED** |
| `zh` | Chinese | GOOD | 8.54 | EXCELLENT | 9.69 | +1.15 | 🟢 **IMPROVED** |
| `zh-CN` | Simplified Chinese | GOOD | 8.61 | EXCELLENT | 9.44 | +0.83 | ⚪ **UNCHANGED** |
| `hi` | Hindi | ACCEPTABLE | 7.25 | GOOD | 8.88 | +1.63 | 🟢 **IMPROVED** |
| `mr` | Marathi | GOOD | 8.29 | EXCELLENT | 8.70 | +0.41 | ⚪ **UNCHANGED** |
| `gu` | Gujarati | GOOD | 7.99 | GOOD | 8.53 | +0.54 | ⚪ **UNCHANGED** |
| `ml` | Malayalam | NOT_RECOMMENDED | 6.36 | NOT_RECOMMENDED | 5.78 | -0.58 | ⚪ **UNCHANGED** |
| `cy` | Welsh | NOT_RECOMMENDED | 4.81 | ACCEPTABLE | 6.27 | +1.46 | 🟢 **IMPROVED** |
| `ga` | Irish | NOT_RECOMMENDED | 4.68 | NOT_RECOMMENDED | 5.47 | +0.79 | ⚪ **UNCHANGED** |
| `gd` | Scottish Gaelic | NOT_RECOMMENDED | 5.36 | ACCEPTABLE | 6.26 | +0.90 | ⚪ **UNCHANGED** |
| `fo` | Faroese | NOT_RECOMMENDED | 5.78 | NOT_RECOMMENDED | 5.52 | -0.26 | ⚪ **UNCHANGED** |
| `fy` | Western Frisian | NOT_RECOMMENDED | 5.47 | ACCEPTABLE | 6.38 | +0.91 | ⚪ **UNCHANGED** |
| `lb` | Luxembourgish | NOT_RECOMMENDED | 5.07 | ACCEPTABLE | 6.07 | +1.00 | ⚪ **UNCHANGED** |
| `eu` | Basque | NOT_RECOMMENDED | 5.75 | GOOD | 8.30 | +2.55 | 🟢 **IMPROVED** |
| `sq` | Albanian | NOT_RECOMMENDED | 5.57 | GOOD | 8.38 | +2.81 | 🟢 **IMPROVED** |
| `la` | Latin | NOT_RECOMMENDED | 4.56 | NOT_RECOMMENDED | 4.63 | +0.07 | ⚪ **UNCHANGED** |
| `ia` | Interlingua | NOT_RECOMMENDED | 2.95 | NOT_RECOMMENDED | 3.23 | +0.28 | ⚪ **UNCHANGED** |
| `ht` | Haitian Creole | ACCEPTABLE | 6.34 | ACCEPTABLE | 6.53 | +0.19 | ⚪ **UNCHANGED** |
| `sw` | Swahili | NOT_RECOMMENDED | 5.25 | NOT_RECOMMENDED | 6.07 | +0.82 | ⚪ **UNCHANGED** |
| `sw-KE` | Swahili (Kenya) | NOT_RECOMMENDED | 5.62 | NOT_RECOMMENDED | 5.98 | +0.36 | ⚪ **UNCHANGED** |
| `sw-TZ` | Swahili (Tanzania) | ACCEPTABLE | 6.36 | NOT_RECOMMENDED | 6.34 | -0.02 | ⚪ **UNCHANGED** |
| `ha` | Hausa | NOT_RECOMMENDED | 5.81 | ACCEPTABLE | 6.36 | +0.55 | ⚪ **UNCHANGED** |
| `so` | Somali | NOT_RECOMMENDED | 6.12 | GOOD | 8.15 | +2.03 | 🟢 **IMPROVED** |
| `sn` | Shona | NOT_RECOMMENDED | 3.95 | NOT_RECOMMENDED | 5.21 | +1.26 | 🟢 **IMPROVED** |
| `yo` | Yoruba | NOT_RECOMMENDED | 5.45 | NOT_RECOMMENDED | 5.05 | -0.40 | ⚪ **UNCHANGED** |
| `zu` | Zulu | NOT_RECOMMENDED | 4.09 | NOT_RECOMMENDED | 6.47 | +2.38 | 🟢 **IMPROVED** |
| `kr` | Kanuri | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 2.09 | -0.14 | ⚪ **UNCHANGED** |
| `hy` | Armenian | ACCEPTABLE | 6.52 | ACCEPTABLE | 6.27 | -0.25 | ⚪ **UNCHANGED** |
| `ka` | Georgian | NOT_RECOMMENDED | 5.47 | NOT_RECOMMENDED | 5.47 | 0.00 | ⚪ **UNCHANGED** |
| `tg` | Tajik | NOT_RECOMMENDED | 5.54 | NOT_RECOMMENDED | 5.18 | -0.36 | ⚪ **UNCHANGED** |
| `ps` | Pashto | NOT_RECOMMENDED | 5.82 | ACCEPTABLE | 6.14 | +0.32 | ⚪ **UNCHANGED** |
| `mt` | Maltese | NOT_RECOMMENDED | 5.01 | NOT_RECOMMENDED | 5.73 | +0.72 | ⚪ **UNCHANGED** |
| `jv` | Javanese | NOT_RECOMMENDED | 5.74 | GOOD | 8.45 | +2.71 | 🟢 **IMPROVED** |
| `mi` | Maori | NOT_RECOMMENDED | 5.72 | EXCELLENT | 8.82 | +3.10 | 🟢 **IMPROVED** |
| `uz` | Uzbek | NOT_RECOMMENDED | 5.40 | NOT_RECOMMENDED | 5.36 | -0.04 | ⚪ **UNCHANGED** |
| `ms-Arab` | Malay (Arabic / Jawi) | NOT_RECOMMENDED | 1.00 | ACCEPTABLE | 6.85 | +5.85 | 🟢 **IMPROVED** |
| `pa-Arab` | Punjabi (Arabic / Shahmukhi) | NOT_RECOMMENDED | 5.40 | ACCEPTABLE | 7.00 | +1.60 | 🟢 **IMPROVED** |
| `sd-Deva` | Sindhi (Devanagari) | NOT_RECOMMENDED | 6.47 | NOT_RECOMMENDED | 5.22 | -1.25 | 🔴 **REGRESSED** |
| `yi` | Yiddish | NOT_RECOMMENDED | 5.22 | NOT_RECOMMENDED | 4.98 | -0.24 | ⚪ **UNCHANGED** |
| `ji` | Yiddish (Legacy) | NOT_RECOMMENDED | 4.98 | NOT_RECOMMENDED | 5.98 | +1.00 | ⚪ **UNCHANGED** |
| `lo` | Lao | NOT_RECOMMENDED | 5.22 | ACCEPTABLE | 6.38 | +1.16 | 🟢 **IMPROVED** |
| `as` | Assamese | NOT_RECOMMENDED | 6.09 | GOOD | 8.45 | +2.36 | 🟢 **IMPROVED** |
| `cv` | Chuvash | NOT_RECOMMENDED | 5.18 | ACCEPTABLE | 6.25 | +1.07 | 🟢 **IMPROVED** |
| `si` | Sinhala | NOT_RECOMMENDED | 5.54 | ACCEPTABLE | 6.45 | +0.91 | ⚪ **UNCHANGED** |
| `om` | Oromo | NOT_RECOMMENDED | 6.34 | ACCEPTABLE | 6.47 | +0.13 | ⚪ **UNCHANGED** |
| `am` | Amharic | NOT_RECOMMENDED | 4.98 | NOT_RECOMMENDED | 5.09 | +0.11 | ⚪ **UNCHANGED** |
| `an` | Aragonese | NOT_RECOMMENDED | 2.73 | NOT_RECOMMENDED | 3.50 | +0.77 | ⚪ **UNCHANGED** |
| `bh` | Bihari | NOT_RECOMMENDED | 4.67 | NOT_RECOMMENDED | 4.85 | +0.18 | ⚪ **UNCHANGED** |
| `bo` | Tibetan | NOT_RECOMMENDED | 4.36 | NOT_RECOMMENDED | 5.03 | +0.67 | ⚪ **UNCHANGED** |
| `dv` | Divehi | NOT_RECOMMENDED | 5.54 | NOT_RECOMMENDED | 5.29 | -0.25 | ⚪ **UNCHANGED** |
| `dz` | Dzongkha | NOT_RECOMMENDED | 5.18 | NOT_RECOMMENDED | 4.50 | -0.68 | ⚪ **UNCHANGED** |
| `ig` | Igbo | NOT_RECOMMENDED | 5.25 | ACCEPTABLE | 6.43 | +1.18 | 🟢 **IMPROVED** |
| `io` | Ido | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 2.50 | +0.27 | ⚪ **UNCHANGED** |
| `li` | Limburgish | NOT_RECOMMENDED | 2.73 | NOT_RECOMMENDED | 2.33 | -0.40 | ⚪ **UNCHANGED** |
| `nd` | North Ndebele | NOT_RECOMMENDED | 1.73 | NOT_RECOMMENDED | 2.23 | +0.50 | ⚪ **UNCHANGED** |
| `nr` | South Ndebele | NOT_RECOMMENDED | 1.33 | NOT_RECOMMENDED | 2.63 | +1.30 | 🟢 **IMPROVED** |
| `ny` | Nyanja | NOT_RECOMMENDED | 4.72 | NOT_RECOMMENDED | 5.81 | +1.09 | 🟢 **IMPROVED** |
| `os` | Ossetian | NOT_RECOMMENDED | 4.27 | NOT_RECOMMENDED | 4.34 | +0.07 | ⚪ **UNCHANGED** |
| `rn` | Rundi | NOT_RECOMMENDED | 5.47 | NOT_RECOMMENDED | 5.22 | -0.25 | ⚪ **UNCHANGED** |
| `rw` | Kinyarwanda | NOT_RECOMMENDED | 4.98 | NOT_RECOMMENDED | 5.43 | +0.45 | ⚪ **UNCHANGED** |
| `se` | Northern Sami | NOT_RECOMMENDED | 3.38 | NOT_RECOMMENDED | 3.98 | +0.60 | ⚪ **UNCHANGED** |
| `st` | Southern Sotho | NOT_RECOMMENDED | 5.81 | ACCEPTABLE | 6.26 | +0.45 | ⚪ **UNCHANGED** |
| `ti` | Tigrinya | NOT_RECOMMENDED | 4.98 | NOT_RECOMMENDED | 5.63 | +0.65 | ⚪ **UNCHANGED** |
| `xh` | Xhosa | NOT_RECOMMENDED | 4.43 | ACCEPTABLE | 6.10 | +1.67 | 🟢 **IMPROVED** |
| `xsr-Tibt` | Sherpa (Tibetan) | NOT_RECOMMENDED | 4.72 | NOT_RECOMMENDED | 5.16 | +0.44 | ⚪ **UNCHANGED** |

### 4.3. EuroLLM 22B

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $\Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh-TW` | Traditional Chinese (Taiwan) | N/A | - | NOT_RECOMMENDED | 6.98 | - | **NOT_RECOMMENDED** |
| `ar` | Arabic | N/A | - | NOT_RECOMMENDED | 7.09 | - | **NOT_RECOMMENDED** |
| `ar-EG` | Arabic (Egypt) | N/A | - | NOT_RECOMMENDED | 6.11 | - | **NOT_RECOMMENDED** |
| `ar-MA` | Arabic (Morocco) | N/A | - | ACCEPTABLE | 7.29 | - | **ACCEPTABLE** |
| `he` | Hebrew | N/A | - | NOT_RECOMMENDED | 1.98 | - | **NOT_RECOMMENDED** |
| `iw` | Hebrew (Legacy Tag) | N/A | - | NOT_RECOMMENDED | 2.47 | - | **NOT_RECOMMENDED** |
| `hu` | Hungarian | N/A | - | NOT_RECOMMENDED | 6.44 | - | **NOT_RECOMMENDED** |
| `fi` | Finnish | N/A | - | NOT_RECOMMENDED | 6.35 | - | **NOT_RECOMMENDED** |
| `uz-Latn` | Uzbek (Latin) | N/A | - | NOT_RECOMMENDED | 2.11 | - | **NOT_RECOMMENDED** |
| `cnr-Latn` | Montenegrin (Latin) | N/A | - | NOT_RECOMMENDED | 4.71 | - | **NOT_RECOMMENDED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | N/A | - | NOT_RECOMMENDED | 3.09 | - | **NOT_RECOMMENDED** |
| `sr-Cyrl` | Serbian (Cyrillic) | N/A | - | NOT_RECOMMENDED | 2.98 | - | **NOT_RECOMMENDED** |
| `tk-Latn` | Turkmen (Latin) | N/A | - | NOT_RECOMMENDED | 1.71 | - | **NOT_RECOMMENDED** |
| `ku-Latn` | Kurdish (Latin) | N/A | - | NOT_RECOMMENDED | 1.76 | - | **NOT_RECOMMENDED** |
| `crh-Latn` | Crimean Tatar (Latin) | N/A | - | NOT_RECOMMENDED | 3.11 | - | **NOT_RECOMMENDED** |
| `co` | Corsican | N/A | - | NOT_RECOMMENDED | 4.00 | - | **NOT_RECOMMENDED** |
| `et` | Estonian | N/A | - | ACCEPTABLE | 6.21 | - | **ACCEPTABLE** |
| `af` | Afrikaans | N/A | - | NOT_RECOMMENDED | 3.45 | - | **NOT_RECOMMENDED** |
| `az` | Azerbaijani (Latin) | N/A | - | NOT_RECOMMENDED | 3.09 | - | **NOT_RECOMMENDED** |
| `ba` | Bashkir | N/A | - | NOT_RECOMMENDED | 1.89 | - | **NOT_RECOMMENDED** |
| `ckb` | Central Kurdish (Sorani) | N/A | - | NOT_RECOMMENDED | 1.69 | - | **NOT_RECOMMENDED** |
| `gl` | Galician | N/A | - | GOOD | 8.09 | - | **GOOD** |
| `sk` | Slovak | N/A | - | NOT_RECOMMENDED | 6.67 | - | **NOT_RECOMMENDED** |
| `sl` | Slovenian | N/A | - | NOT_RECOMMENDED | 5.87 | - | **NOT_RECOMMENDED** |
| `lv` | Latvian | N/A | - | GOOD | 8.29 | - | **GOOD** |
| `nn` | Norwegian Nynorsk | N/A | - | NOT_RECOMMENDED | 5.13 | - | **NOT_RECOMMENDED** |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | N/A | - | NOT_RECOMMENDED | 5.02 | - | **NOT_RECOMMENDED** |
| `be` | Belarusian | N/A | - | NOT_RECOMMENDED | 2.19 | - | **NOT_RECOMMENDED** |
| `bg` | Bulgarian | N/A | - | GOOD | 7.73 | - | **GOOD** |
| `bn` | Bengali | N/A | - | NOT_RECOMMENDED | 2.47 | - | **NOT_RECOMMENDED** |
| `eo` | Esperanto | N/A | - | NOT_RECOMMENDED | 1.89 | - | **NOT_RECOMMENDED** |
| `ug` | Uyghur | N/A | - | NOT_RECOMMENDED | 1.55 | - | **NOT_RECOMMENDED** |
| `ur` | Urdu | N/A | - | NOT_RECOMMENDED | 2.47 | - | **NOT_RECOMMENDED** |
| `ta` | Tamil | N/A | - | NOT_RECOMMENDED | 2.11 | - | **NOT_RECOMMENDED** |
| `nl` | Dutch | N/A | - | PENDING | - | - | Pending |
| `pl` | Polish | N/A | - | PENDING | - | - | Pending |
| `cs` | Czech | N/A | - | PENDING | - | - | Pending |
| `ca` | Catalan | N/A | - | PENDING | - | - | Pending |
| `th` | Thai | N/A | - | PENDING | - | - | Pending |
| `tl` | Tagalog | N/A | - | PENDING | - | - | Pending |
| `zh` | Chinese | N/A | - | PENDING | - | - | Pending |
| `zh-CN` | Simplified Chinese | N/A | - | PENDING | - | - | Pending |
| `hi` | Hindi | N/A | - | PENDING | - | - | Pending |
| `mr` | Marathi | N/A | - | PENDING | - | - | Pending |
| `gu` | Gujarati | N/A | - | PENDING | - | - | Pending |
| `ml` | Malayalam | N/A | - | PENDING | - | - | Pending |
| `cy` | Welsh | N/A | - | PENDING | - | - | Pending |
| `ga` | Irish | N/A | - | PENDING | - | - | Pending |
| `gd` | Scottish Gaelic | N/A | - | PENDING | - | - | Pending |
| `fo` | Faroese | N/A | - | PENDING | - | - | Pending |
| `fy` | Western Frisian | N/A | - | PENDING | - | - | Pending |
| `lb` | Luxembourgish | N/A | - | PENDING | - | - | Pending |
| `eu` | Basque | N/A | - | PENDING | - | - | Pending |
| `sq` | Albanian | N/A | - | PENDING | - | - | Pending |
| `la` | Latin | N/A | - | PENDING | - | - | Pending |
| `ia` | Interlingua | N/A | - | PENDING | - | - | Pending |
| `ht` | Haitian Creole | N/A | - | PENDING | - | - | Pending |
| `sw` | Swahili | N/A | - | PENDING | - | - | Pending |
| `sw-KE` | Swahili (Kenya) | N/A | - | PENDING | - | - | Pending |
| `sw-TZ` | Swahili (Tanzania) | N/A | - | PENDING | - | - | Pending |
| `ha` | Hausa | N/A | - | PENDING | - | - | Pending |
| `so` | Somali | N/A | - | PENDING | - | - | Pending |
| `sn` | Shona | N/A | - | PENDING | - | - | Pending |
| `yo` | Yoruba | N/A | - | PENDING | - | - | Pending |
| `zu` | Zulu | N/A | - | PENDING | - | - | Pending |
| `kr` | Kanuri | N/A | - | PENDING | - | - | Pending |
| `hy` | Armenian | N/A | - | PENDING | - | - | Pending |
| `ka` | Georgian | N/A | - | PENDING | - | - | Pending |
| `tg` | Tajik | N/A | - | PENDING | - | - | Pending |
| `ps` | Pashto | N/A | - | PENDING | - | - | Pending |
| `mt` | Maltese | N/A | - | PENDING | - | - | Pending |
| `jv` | Javanese | N/A | - | PENDING | - | - | Pending |
| `mi` | Maori | N/A | - | PENDING | - | - | Pending |
| `uz` | Uzbek | N/A | - | PENDING | - | - | Pending |
| `ms-Arab` | Malay (Arabic / Jawi) | N/A | - | PENDING | - | - | Pending |
| `pa-Arab` | Punjabi (Arabic / Shahmukhi) | N/A | - | PENDING | - | - | Pending |
| `sd-Deva` | Sindhi (Devanagari) | N/A | - | PENDING | - | - | Pending |
| `yi` | Yiddish | N/A | - | PENDING | - | - | Pending |
| `ji` | Yiddish (Legacy) | N/A | - | PENDING | - | - | Pending |
| `lo` | Lao | N/A | - | PENDING | - | - | Pending |
| `as` | Assamese | N/A | - | PENDING | - | - | Pending |
| `cv` | Chuvash | N/A | - | PENDING | - | - | Pending |
| `si` | Sinhala | N/A | - | PENDING | - | - | Pending |
| `om` | Oromo | N/A | - | PENDING | - | - | Pending |
| `am` | Amharic | N/A | - | PENDING | - | - | Pending |
| `an` | Aragonese | N/A | - | PENDING | - | - | Pending |
| `bh` | Bihari | N/A | - | PENDING | - | - | Pending |
| `bo` | Tibetan | N/A | - | PENDING | - | - | Pending |
| `dv` | Divehi | N/A | - | PENDING | - | - | Pending |
| `dz` | Dzongkha | N/A | - | PENDING | - | - | Pending |
| `ig` | Igbo | N/A | - | PENDING | - | - | Pending |
| `io` | Ido | N/A | - | PENDING | - | - | Pending |
| `li` | Limburgish | N/A | - | PENDING | - | - | Pending |
| `nd` | North Ndebele | N/A | - | PENDING | - | - | Pending |
| `nr` | South Ndebele | N/A | - | PENDING | - | - | Pending |
| `ny` | Nyanja | N/A | - | PENDING | - | - | Pending |
| `os` | Ossetian | N/A | - | PENDING | - | - | Pending |
| `rn` | Rundi | N/A | - | PENDING | - | - | Pending |
| `rw` | Kinyarwanda | N/A | - | PENDING | - | - | Pending |
| `se` | Northern Sami | N/A | - | PENDING | - | - | Pending |
| `st` | Southern Sotho | N/A | - | PENDING | - | - | Pending |
| `ti` | Tigrinya | N/A | - | PENDING | - | - | Pending |
| `xh` | Xhosa | N/A | - | PENDING | - | - | Pending |
| `xsr-Tibt` | Sherpa (Tibetan) | N/A | - | PENDING | - | - | Pending |

### 4.4. TranslateGemma 27B

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $\Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh-TW` | Traditional Chinese (Taiwan) | NOT_RECOMMENDED | 9.44 | EXCELLENT | 9.07 | -0.37 | ⚪ **UNCHANGED** |
| `ar` | Arabic | EXCELLENT | 9.64 | EXCELLENT | 9.01 | -0.63 | ⚪ **UNCHANGED** |
| `ar-EG` | Arabic (Egypt) | GOOD | 8.93 | EXCELLENT | 9.15 | +0.22 | ⚪ **UNCHANGED** |
| `ar-MA` | Arabic (Morocco) | EXCELLENT | 9.39 | GOOD | 8.84 | -0.55 | ⚪ **UNCHANGED** |
| `he` | Hebrew | GOOD | 8.91 | NOT_RECOMMENDED | 7.64 | -1.27 | 🔴 **REGRESSED** |
| `iw` | Hebrew (Legacy Tag) | EXCELLENT | 9.04 | NOT_RECOMMENDED | 8.10 | -0.94 | ⚪ **UNCHANGED** |
| `hu` | Hungarian | GOOD | 8.51 | ACCEPTABLE | 8.45 | -0.06 | ⚪ **UNCHANGED** |
| `fi` | Finnish | GOOD | 7.85 | ACCEPTABLE | 8.35 | +0.50 | ⚪ **UNCHANGED** |
| `uz-Latn` | Uzbek (Latin) | GOOD | 8.47 | ACCEPTABLE | 8.18 | -0.29 | ⚪ **UNCHANGED** |
| `cnr-Latn` | Montenegrin (Latin) | NOT_RECOMMENDED | 2.09 | ACCEPTABLE | 8.39 | +6.30 | 🟢 **IMPROVED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | NOT_RECOMMENDED | 3.23 | GOOD | 7.71 | +4.48 | 🟢 **IMPROVED** |
| `sr-Cyrl` | Serbian (Cyrillic) | GOOD | 8.82 | GOOD | 8.92 | +0.10 | ⚪ **UNCHANGED** |
| `tk-Latn` | Turkmen (Latin) | NOT_RECOMMENDED | 4.47 | NOT_RECOMMENDED | 5.22 | +0.75 | ⚪ **UNCHANGED** |
| `ku-Latn` | Kurdish (Latin) | NOT_RECOMMENDED | 2.98 | NOT_RECOMMENDED | 5.07 | +2.09 | 🟢 **IMPROVED** |
| `crh-Latn` | Crimean Tatar (Latin) | NOT_RECOMMENDED | 4.34 | NOT_RECOMMENDED | 5.71 | +1.37 | 🟢 **IMPROVED** |
| `co` | Corsican | NOT_RECOMMENDED | 5.73 | ACCEPTABLE | 7.11 | +1.38 | 🟢 **IMPROVED** |
| `et` | Estonian | NOT_RECOMMENDED | 6.02 | ACCEPTABLE | 7.61 | +1.59 | 🟢 **IMPROVED** |
| `af` | Afrikaans | GOOD | 7.98 | ACCEPTABLE | 8.66 | +0.68 | ⚪ **UNCHANGED** |
| `az` | Azerbaijani (Latin) | GOOD | 7.78 | NOT_RECOMMENDED | 7.16 | -0.62 | ⚪ **UNCHANGED** |
| `ba` | Bashkir | NOT_RECOMMENDED | 4.63 | NOT_RECOMMENDED | 6.34 | +1.71 | 🟢 **IMPROVED** |
| `ckb` | Central Kurdish (Sorani) | NOT_RECOMMENDED | 4.98 | NOT_RECOMMENDED | 4.82 | -0.16 | ⚪ **UNCHANGED** |
| `gl` | Galician | GOOD | 8.18 | ACCEPTABLE | 8.29 | +0.11 | ⚪ **UNCHANGED** |
| `sk` | Slovak | EXCELLENT | 9.14 | EXCELLENT | 9.35 | +0.21 | ⚪ **UNCHANGED** |
| `sl` | Slovenian | GOOD | 8.71 | ACCEPTABLE | 8.02 | -0.69 | ⚪ **UNCHANGED** |
| `lv` | Latvian | GOOD | 8.28 | ACCEPTABLE | 8.62 | +0.34 | ⚪ **UNCHANGED** |
| `nn` | Norwegian Nynorsk | NOT_RECOMMENDED | 7.02 | ACCEPTABLE | 7.91 | +0.89 | ⚪ **UNCHANGED** |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | NOT_RECOMMENDED | 6.89 | NOT_RECOMMENDED | 6.63 | -0.26 | ⚪ **UNCHANGED** |
| `be` | Belarusian | GOOD | 7.76 | GOOD | 8.44 | +0.68 | ⚪ **UNCHANGED** |
| `bg` | Bulgarian | EXCELLENT | 9.44 | EXCELLENT | 9.44 | 0.00 | ⚪ **UNCHANGED** |
| `bn` | Bengali | EXCELLENT | 9.14 | GOOD | 8.84 | -0.30 | ⚪ **UNCHANGED** |
| `eo` | Esperanto | GOOD | 7.97 | NOT_RECOMMENDED | 6.34 | -1.63 | 🔴 **REGRESSED** |
| `ug` | Uyghur | NOT_RECOMMENDED | 1.00 | NOT_RECOMMENDED | 3.95 | +2.95 | 🟢 **IMPROVED** |
| `ur` | Urdu | GOOD | 8.62 | NOT_RECOMMENDED | 8.51 | -0.11 | ⚪ **UNCHANGED** |
| `ta` | Tamil | NOT_RECOMMENDED | 9.26 | EXCELLENT | 9.25 | -0.01 | ⚪ **UNCHANGED** |
| `nl` | Dutch | EXCELLENT | 9.69 | PENDING | - | - | Pending |
| `pl` | Polish | EXCELLENT | 9.51 | PENDING | - | - | Pending |
| `cs` | Czech | EXCELLENT | 9.26 | PENDING | - | - | Pending |
| `ca` | Catalan | EXCELLENT | 9.36 | PENDING | - | - | Pending |
| `th` | Thai | EXCELLENT | 9.26 | PENDING | - | - | Pending |
| `tl` | Tagalog | NOT_RECOMMENDED | 8.34 | PENDING | - | - | Pending |
| `zh` | Chinese | NOT_RECOMMENDED | 8.98 | PENDING | - | - | Pending |
| `zh-CN` | Simplified Chinese | NOT_RECOMMENDED | 9.18 | PENDING | - | - | Pending |
| `hi` | Hindi | EXCELLENT | 9.25 | PENDING | - | - | Pending |
| `mr` | Marathi | EXCELLENT | 9.44 | PENDING | - | - | Pending |
| `gu` | Gujarati | EXCELLENT | 9.35 | PENDING | - | - | Pending |
| `ml` | Malayalam | GOOD | 8.78 | PENDING | - | - | Pending |
| `cy` | Welsh | NOT_RECOMMENDED | 5.78 | PENDING | - | - | Pending |
| `ga` | Irish | NOT_RECOMMENDED | 2.23 | PENDING | - | - | Pending |
| `gd` | Scottish Gaelic | NOT_RECOMMENDED | 3.82 | PENDING | - | - | Pending |
| `fo` | Faroese | NOT_RECOMMENDED | 3.98 | PENDING | - | - | Pending |
| `fy` | Western Frisian | ACCEPTABLE | 6.31 | PENDING | - | - | Pending |
| `lb` | Luxembourgish | NOT_RECOMMENDED | 5.78 | PENDING | - | - | Pending |
| `eu` | Basque | ACCEPTABLE | 6.18 | PENDING | - | - | Pending |
| `sq` | Albanian | ACCEPTABLE | 6.78 | PENDING | - | - | Pending |
| `la` | Latin | ACCEPTABLE | 6.34 | PENDING | - | - | Pending |
| `ia` | Interlingua | GOOD | 7.89 | PENDING | - | - | Pending |
| `ht` | Haitian Creole | GOOD | 7.84 | PENDING | - | - | Pending |
| `sw` | Swahili | ACCEPTABLE | 7.21 | PENDING | - | - | Pending |
| `sw-KE` | Swahili (Kenya) | GOOD | 7.71 | PENDING | - | - | Pending |
| `sw-TZ` | Swahili (Tanzania) | GOOD | 7.91 | PENDING | - | - | Pending |
| `ha` | Hausa | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `so` | Somali | NOT_RECOMMENDED | 4.36 | PENDING | - | - | Pending |
| `sn` | Shona | NOT_RECOMMENDED | 5.13 | PENDING | - | - | Pending |
| `yo` | Yoruba | NOT_RECOMMENDED | 2.98 | PENDING | - | - | Pending |
| `zu` | Zulu | NOT_RECOMMENDED | 5.53 | PENDING | - | - | Pending |
| `kr` | Kanuri | EXCELLENT | 9.49 | PENDING | - | - | Pending |
| `hy` | Armenian | GOOD | 8.42 | PENDING | - | - | Pending |
| `ka` | Georgian | NOT_RECOMMENDED | 6.76 | PENDING | - | - | Pending |
| `tg` | Tajik | ACCEPTABLE | 6.43 | PENDING | - | - | Pending |
| `ps` | Pashto | NOT_RECOMMENDED | 3.98 | PENDING | - | - | Pending |
| `mt` | Maltese | NOT_RECOMMENDED | 5.18 | PENDING | - | - | Pending |
| `jv` | Javanese | NOT_RECOMMENDED | 6.12 | PENDING | - | - | Pending |
| `mi` | Maori | NOT_RECOMMENDED | 3.23 | PENDING | - | - | Pending |
| `uz` | Uzbek | GOOD | 7.93 | PENDING | - | - | Pending |
| `ms-Arab` | Malay (Arabic / Jawi) | NOT_RECOMMENDED | 8.76 | PENDING | - | - | Pending |
| `pa-Arab` | Punjabi (Arabic / Shahmukhi) | NOT_RECOMMENDED | 3.78 | PENDING | - | - | Pending |
| `sd-Deva` | Sindhi (Devanagari) | NOT_RECOMMENDED | 2.00 | PENDING | - | - | Pending |
| `yi` | Yiddish | NOT_RECOMMENDED | 4.47 | PENDING | - | - | Pending |
| `ji` | Yiddish (Legacy) | NOT_RECOMMENDED | 4.63 | PENDING | - | - | Pending |
| `lo` | Lao | NOT_RECOMMENDED | 7.87 | PENDING | - | - | Pending |
| `as` | Assamese | NOT_RECOMMENDED | 5.89 | PENDING | - | - | Pending |
| `cv` | Chuvash | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `si` | Sinhala | NOT_RECOMMENDED | 5.47 | PENDING | - | - | Pending |
| `om` | Oromo | NOT_RECOMMENDED | 1.20 | PENDING | - | - | Pending |
| `am` | Amharic | NOT_RECOMMENDED | 5.09 | PENDING | - | - | Pending |
| `an` | Aragonese | NOT_RECOMMENDED | 5.02 | PENDING | - | - | Pending |
| `bh` | Bihari | NOT_RECOMMENDED | 3.55 | PENDING | - | - | Pending |
| `bo` | Tibetan | NOT_RECOMMENDED | 1.50 | PENDING | - | - | Pending |
| `dv` | Divehi | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `dz` | Dzongkha | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `ig` | Igbo | NOT_RECOMMENDED | 3.67 | PENDING | - | - | Pending |
| `io` | Ido | NOT_RECOMMENDED | 3.00 | PENDING | - | - | Pending |
| `li` | Limburgish | NOT_RECOMMENDED | 4.37 | PENDING | - | - | Pending |
| `nd` | North Ndebele | NOT_RECOMMENDED | 4.47 | PENDING | - | - | Pending |
| `nr` | South Ndebele | NOT_RECOMMENDED | 4.22 | PENDING | - | - | Pending |
| `ny` | Nyanja | NOT_RECOMMENDED | 4.47 | PENDING | - | - | Pending |
| `os` | Ossetian | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `rn` | Rundi | NOT_RECOMMENDED | 2.23 | PENDING | - | - | Pending |
| `rw` | Kinyarwanda | NOT_RECOMMENDED | 3.36 | PENDING | - | - | Pending |
| `se` | Northern Sami | NOT_RECOMMENDED | 1.50 | PENDING | - | - | Pending |
| `st` | Southern Sotho | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `ti` | Tigrinya | NOT_RECOMMENDED | 1.00 | PENDING | - | - | Pending |
| `xh` | Xhosa | NOT_RECOMMENDED | 4.82 | PENDING | - | - | Pending |
| `xsr-Tibt` | Sherpa (Tibetan) | NOT_RECOMMENDED | 2.33 | PENDING | - | - | Pending |

### 4.5. Hunyuan MT2 30B MoE

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $\Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh-TW` | Traditional Chinese (Taiwan) | N/A | - | GOOD | 8.79 | - | **GOOD** |
| `ar` | Arabic | N/A | - | NOT_RECOMMENDED | 8.46 | - | **NOT_RECOMMENDED** |
| `ar-EG` | Arabic (Egypt) | N/A | - | GOOD | 8.71 | - | **GOOD** |
| `ar-MA` | Arabic (Morocco) | N/A | - | NOT_RECOMMENDED | 8.25 | - | **NOT_RECOMMENDED** |
| `he` | Hebrew | N/A | - | NOT_RECOMMENDED | 7.47 | - | **NOT_RECOMMENDED** |
| `iw` | Hebrew (Legacy Tag) | N/A | - | NOT_RECOMMENDED | 6.98 | - | **NOT_RECOMMENDED** |
| `hu` | Hungarian | N/A | - | ACCEPTABLE | 6.28 | - | **ACCEPTABLE** |
| `fi` | Finnish | N/A | - | ACCEPTABLE | 6.61 | - | **ACCEPTABLE** |
| `uz-Latn` | Uzbek (Latin) | N/A | - | NOT_RECOMMENDED | 5.58 | - | **NOT_RECOMMENDED** |
| `cnr-Latn` | Montenegrin (Latin) | N/A | - | NOT_RECOMMENDED | 6.25 | - | **NOT_RECOMMENDED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | N/A | - | ACCEPTABLE | 7.02 | - | **ACCEPTABLE** |
| `sr-Cyrl` | Serbian (Cyrillic) | N/A | - | GOOD | 8.46 | - | **GOOD** |
| `tk-Latn` | Turkmen (Latin) | N/A | - | NOT_RECOMMENDED | 3.23 | - | **NOT_RECOMMENDED** |
| `ku-Latn` | Kurdish (Latin) | N/A | - | NOT_RECOMMENDED | 2.33 | - | **NOT_RECOMMENDED** |
| `crh-Latn` | Crimean Tatar (Latin) | N/A | - | NOT_RECOMMENDED | 4.47 | - | **NOT_RECOMMENDED** |
| `co` | Corsican | N/A | - | NOT_RECOMMENDED | 5.98 | - | **NOT_RECOMMENDED** |
| `et` | Estonian | N/A | - | GOOD | 7.80 | - | **GOOD** |
| `af` | Afrikaans | N/A | - | ACCEPTABLE | 6.49 | - | **ACCEPTABLE** |
| `az` | Azerbaijani (Latin) | N/A | - | NOT_RECOMMENDED | 6.36 | - | **NOT_RECOMMENDED** |
| `ba` | Bashkir | N/A | - | NOT_RECOMMENDED | 2.94 | - | **NOT_RECOMMENDED** |
| `ckb` | Central Kurdish (Sorani) | N/A | - | NOT_RECOMMENDED | 2.09 | - | **NOT_RECOMMENDED** |
| `gl` | Galician | N/A | - | GOOD | 8.09 | - | **GOOD** |
| `sk` | Slovak | N/A | - | ACCEPTABLE | 7.21 | - | **ACCEPTABLE** |
| `sl` | Slovenian | N/A | - | ACCEPTABLE | 6.12 | - | **ACCEPTABLE** |
| `lv` | Latvian | N/A | - | ACCEPTABLE | 6.91 | - | **ACCEPTABLE** |
| `nn` | Norwegian Nynorsk | N/A | - | NOT_RECOMMENDED | 7.42 | - | **NOT_RECOMMENDED** |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | N/A | - | NOT_RECOMMENDED | 5.62 | - | **NOT_RECOMMENDED** |
| `be` | Belarusian | N/A | - | NOT_RECOMMENDED | 5.69 | - | **NOT_RECOMMENDED** |
| `bg` | Bulgarian | N/A | - | GOOD | 7.72 | - | **GOOD** |
| `bn` | Bengali | N/A | - | GOOD | 8.58 | - | **GOOD** |
| `eo` | Esperanto | N/A | - | NOT_RECOMMENDED | 5.87 | - | **NOT_RECOMMENDED** |
| `ug` | Uyghur | N/A | - | NOT_RECOMMENDED | 5.16 | - | **NOT_RECOMMENDED** |
| `ur` | Urdu | N/A | - | GOOD | 8.44 | - | **GOOD** |
| `ta` | Tamil | N/A | - | NOT_RECOMMENDED | 7.78 | - | **NOT_RECOMMENDED** |
| `nl` | Dutch | N/A | - | PENDING | - | - | Pending |
| `pl` | Polish | N/A | - | PENDING | - | - | Pending |
| `cs` | Czech | N/A | - | PENDING | - | - | Pending |
| `ca` | Catalan | N/A | - | PENDING | - | - | Pending |
| `th` | Thai | N/A | - | PENDING | - | - | Pending |
| `tl` | Tagalog | N/A | - | PENDING | - | - | Pending |
| `zh` | Chinese | N/A | - | PENDING | - | - | Pending |
| `zh-CN` | Simplified Chinese | N/A | - | PENDING | - | - | Pending |
| `hi` | Hindi | N/A | - | PENDING | - | - | Pending |
| `mr` | Marathi | N/A | - | PENDING | - | - | Pending |
| `gu` | Gujarati | N/A | - | PENDING | - | - | Pending |
| `ml` | Malayalam | N/A | - | PENDING | - | - | Pending |
| `cy` | Welsh | N/A | - | PENDING | - | - | Pending |
| `ga` | Irish | N/A | - | PENDING | - | - | Pending |
| `gd` | Scottish Gaelic | N/A | - | PENDING | - | - | Pending |
| `fo` | Faroese | N/A | - | PENDING | - | - | Pending |
| `fy` | Western Frisian | N/A | - | PENDING | - | - | Pending |
| `lb` | Luxembourgish | N/A | - | PENDING | - | - | Pending |
| `eu` | Basque | N/A | - | PENDING | - | - | Pending |
| `sq` | Albanian | N/A | - | PENDING | - | - | Pending |
| `la` | Latin | N/A | - | PENDING | - | - | Pending |
| `ia` | Interlingua | N/A | - | PENDING | - | - | Pending |
| `ht` | Haitian Creole | N/A | - | PENDING | - | - | Pending |
| `sw` | Swahili | N/A | - | PENDING | - | - | Pending |
| `sw-KE` | Swahili (Kenya) | N/A | - | PENDING | - | - | Pending |
| `sw-TZ` | Swahili (Tanzania) | N/A | - | PENDING | - | - | Pending |
| `ha` | Hausa | N/A | - | PENDING | - | - | Pending |
| `so` | Somali | N/A | - | PENDING | - | - | Pending |
| `sn` | Shona | N/A | - | PENDING | - | - | Pending |
| `yo` | Yoruba | N/A | - | PENDING | - | - | Pending |
| `zu` | Zulu | N/A | - | PENDING | - | - | Pending |
| `kr` | Kanuri | N/A | - | PENDING | - | - | Pending |
| `hy` | Armenian | N/A | - | PENDING | - | - | Pending |
| `ka` | Georgian | N/A | - | PENDING | - | - | Pending |
| `tg` | Tajik | N/A | - | PENDING | - | - | Pending |
| `ps` | Pashto | N/A | - | PENDING | - | - | Pending |
| `mt` | Maltese | N/A | - | PENDING | - | - | Pending |
| `jv` | Javanese | N/A | - | PENDING | - | - | Pending |
| `mi` | Maori | N/A | - | PENDING | - | - | Pending |
| `uz` | Uzbek | N/A | - | PENDING | - | - | Pending |
| `ms-Arab` | Malay (Arabic / Jawi) | N/A | - | PENDING | - | - | Pending |
| `pa-Arab` | Punjabi (Arabic / Shahmukhi) | N/A | - | PENDING | - | - | Pending |
| `sd-Deva` | Sindhi (Devanagari) | N/A | - | PENDING | - | - | Pending |
| `yi` | Yiddish | N/A | - | PENDING | - | - | Pending |
| `ji` | Yiddish (Legacy) | N/A | - | PENDING | - | - | Pending |
| `lo` | Lao | N/A | - | PENDING | - | - | Pending |
| `as` | Assamese | N/A | - | PENDING | - | - | Pending |
| `cv` | Chuvash | N/A | - | PENDING | - | - | Pending |
| `si` | Sinhala | N/A | - | PENDING | - | - | Pending |
| `om` | Oromo | N/A | - | PENDING | - | - | Pending |
| `am` | Amharic | N/A | - | PENDING | - | - | Pending |
| `an` | Aragonese | N/A | - | PENDING | - | - | Pending |
| `bh` | Bihari | N/A | - | PENDING | - | - | Pending |
| `bo` | Tibetan | N/A | - | PENDING | - | - | Pending |
| `dv` | Divehi | N/A | - | PENDING | - | - | Pending |
| `dz` | Dzongkha | N/A | - | PENDING | - | - | Pending |
| `ig` | Igbo | N/A | - | PENDING | - | - | Pending |
| `io` | Ido | N/A | - | PENDING | - | - | Pending |
| `li` | Limburgish | N/A | - | PENDING | - | - | Pending |
| `nd` | North Ndebele | N/A | - | PENDING | - | - | Pending |
| `nr` | South Ndebele | N/A | - | PENDING | - | - | Pending |
| `ny` | Nyanja | N/A | - | PENDING | - | - | Pending |
| `os` | Ossetian | N/A | - | PENDING | - | - | Pending |
| `rn` | Rundi | N/A | - | PENDING | - | - | Pending |
| `rw` | Kinyarwanda | N/A | - | PENDING | - | - | Pending |
| `se` | Northern Sami | N/A | - | PENDING | - | - | Pending |
| `st` | Southern Sotho | N/A | - | PENDING | - | - | Pending |
| `ti` | Tigrinya | N/A | - | PENDING | - | - | Pending |
| `xh` | Xhosa | N/A | - | PENDING | - | - | Pending |
| `xsr-Tibt` | Sherpa (Tibetan) | N/A | - | PENDING | - | - | Pending |

### 4.6. Index-Translate 35B

| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $\Delta$ Score | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh-TW` | Traditional Chinese (Taiwan) | EXCELLENT | 9.38 | NOT_RECOMMENDED | 7.18 | -2.20 | 🔴 **REGRESSED** |
| `ar` | Arabic | EXCELLENT | 9.19 | EXCELLENT | 9.02 | -0.17 | ⚪ **UNCHANGED** |
| `ar-EG` | Arabic (Egypt) | GOOD | 8.84 | GOOD | 8.78 | -0.06 | ⚪ **UNCHANGED** |
| `ar-MA` | Arabic (Morocco) | GOOD | 8.11 | GOOD | 8.80 | +0.69 | ⚪ **UNCHANGED** |
| `he` | Hebrew | GOOD | 8.27 | NOT_RECOMMENDED | 6.84 | -1.43 | 🔴 **REGRESSED** |
| `iw` | Hebrew (Legacy Tag) | GOOD | 8.14 | NOT_RECOMMENDED | 7.67 | -0.47 | ⚪ **UNCHANGED** |
| `hu` | Hungarian | GOOD | 8.77 | NOT_RECOMMENDED | 7.44 | -1.33 | 🔴 **REGRESSED** |
| `fi` | Finnish | NOT_RECOMMENDED | 8.28 | ACCEPTABLE | 7.62 | -0.66 | ⚪ **UNCHANGED** |
| `uz-Latn` | Uzbek (Latin) | NOT_RECOMMENDED | 7.71 | ACCEPTABLE | 8.34 | +0.63 | ⚪ **UNCHANGED** |
| `cnr-Latn` | Montenegrin (Latin) | GOOD | 8.56 | ACCEPTABLE | 8.35 | -0.21 | ⚪ **UNCHANGED** |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | ACCEPTABLE | 6.48 | NOT_RECOMMENDED | 7.11 | +0.63 | ⚪ **UNCHANGED** |
| `sr-Cyrl` | Serbian (Cyrillic) | GOOD | 7.90 | EXCELLENT | 9.26 | +1.36 | 🟢 **IMPROVED** |
| `tk-Latn` | Turkmen (Latin) | ACCEPTABLE | 7.14 | ACCEPTABLE | 6.39 | -0.75 | ⚪ **UNCHANGED** |
| `ku-Latn` | Kurdish (Latin) | NOT_RECOMMENDED | 4.80 | ACCEPTABLE | 6.39 | +1.59 | 🟢 **IMPROVED** |
| `crh-Latn` | Crimean Tatar (Latin) | NOT_RECOMMENDED | 2.23 | NOT_RECOMMENDED | 2.73 | +0.50 | ⚪ **UNCHANGED** |
| `co` | Corsican | GOOD | 8.00 | ACCEPTABLE | 9.20 | +1.20 | 🟢 **IMPROVED** |
| `et` | Estonian | GOOD | 7.76 | ACCEPTABLE | 8.69 | +0.93 | ⚪ **UNCHANGED** |
| `af` | Afrikaans | EXCELLENT | 9.64 | ACCEPTABLE | 7.29 | -2.35 | 🔴 **REGRESSED** |
| `az` | Azerbaijani (Latin) | NOT_RECOMMENDED | 8.09 | ACCEPTABLE | 7.63 | -0.46 | ⚪ **UNCHANGED** |
| `ba` | Bashkir | NOT_RECOMMENDED | 6.12 | NOT_RECOMMENDED | 7.89 | +1.77 | 🟢 **IMPROVED** |
| `ckb` | Central Kurdish (Sorani) | ACCEPTABLE | 6.31 | ACCEPTABLE | 7.11 | +0.80 | ⚪ **UNCHANGED** |
| `gl` | Galician | ACCEPTABLE | 7.11 | ACCEPTABLE | 9.20 | +2.09 | 🟢 **IMPROVED** |
| `sk` | Slovak | GOOD | 8.21 | ACCEPTABLE | 7.38 | -0.83 | ⚪ **UNCHANGED** |
| `sl` | Slovenian | NOT_RECOMMENDED | 7.09 | ACCEPTABLE | 8.58 | +1.49 | 🟢 **IMPROVED** |
| `lv` | Latvian | GOOD | 8.13 | NOT_RECOMMENDED | 6.98 | -1.15 | 🔴 **REGRESSED** |
| `nn` | Norwegian Nynorsk | GOOD | 7.79 | ACCEPTABLE | 8.46 | +0.67 | ⚪ **UNCHANGED** |
| `sr-ME` | Montenegrin / Serbian (Montenegro) | NOT_RECOMMENDED | 6.79 | ACCEPTABLE | 8.51 | +1.72 | 🟢 **IMPROVED** |
| `be` | Belarusian | EXCELLENT | 9.03 | GOOD | 8.44 | -0.59 | ⚪ **UNCHANGED** |
| `bg` | Bulgarian | GOOD | 8.25 | GOOD | 8.58 | +0.33 | ⚪ **UNCHANGED** |
| `bn` | Bengali | EXCELLENT | 9.64 | GOOD | 8.69 | -0.95 | ⚪ **UNCHANGED** |
| `eo` | Esperanto | GOOD | 8.18 | ACCEPTABLE | 7.92 | -0.26 | ⚪ **UNCHANGED** |
| `ug` | Uyghur | GOOD | 7.76 | NOT_RECOMMENDED | 6.63 | -1.13 | 🔴 **REGRESSED** |
| `ur` | Urdu | GOOD | 8.17 | ACCEPTABLE | 7.34 | -0.83 | ⚪ **UNCHANGED** |
| `ta` | Tamil | GOOD | 8.36 | GOOD | 7.78 | -0.58 | ⚪ **UNCHANGED** |
| `nl` | Dutch | EXCELLENT | 9.21 | PENDING | - | - | Pending |
| `pl` | Polish | GOOD | 8.57 | PENDING | - | - | Pending |
| `cs` | Czech | GOOD | 7.81 | PENDING | - | - | Pending |
| `ca` | Catalan | EXCELLENT | 9.19 | PENDING | - | - | Pending |
| `th` | Thai | EXCELLENT | 9.44 | PENDING | - | - | Pending |
| `tl` | Tagalog | EXCELLENT | 9.75 | PENDING | - | - | Pending |
| `zh` | Chinese | EXCELLENT | 9.89 | PENDING | - | - | Pending |
| `zh-CN` | Simplified Chinese | EXCELLENT | 10.00 | PENDING | - | - | Pending |
| `hi` | Hindi | GOOD | 8.62 | PENDING | - | - | Pending |
| `mr` | Marathi | GOOD | 8.49 | PENDING | - | - | Pending |
| `gu` | Gujarati | NOT_RECOMMENDED | 6.67 | PENDING | - | - | Pending |
| `ml` | Malayalam | GOOD | 7.62 | PENDING | - | - | Pending |
| `cy` | Welsh | ACCEPTABLE | 6.66 | PENDING | - | - | Pending |
| `ga` | Irish | ACCEPTABLE | 6.62 | PENDING | - | - | Pending |
| `gd` | Scottish Gaelic | ACCEPTABLE | 6.75 | PENDING | - | - | Pending |
| `fo` | Faroese | ACCEPTABLE | 6.62 | PENDING | - | - | Pending |
| `fy` | Western Frisian | ACCEPTABLE | 6.91 | PENDING | - | - | Pending |
| `lb` | Luxembourgish | ACCEPTABLE | 6.88 | PENDING | - | - | Pending |
| `eu` | Basque | NOT_RECOMMENDED | 6.98 | PENDING | - | - | Pending |
| `sq` | Albanian | ACCEPTABLE | 6.58 | PENDING | - | - | Pending |
| `la` | Latin | NOT_RECOMMENDED | 5.16 | PENDING | - | - | Pending |
| `ia` | Interlingua | NOT_RECOMMENDED | 3.98 | PENDING | - | - | Pending |
| `ht` | Haitian Creole | ACCEPTABLE | 6.54 | PENDING | - | - | Pending |
| `sw` | Swahili | NOT_RECOMMENDED | 5.79 | PENDING | - | - | Pending |
| `sw-KE` | Swahili (Kenya) | ACCEPTABLE | 6.25 | PENDING | - | - | Pending |
| `sw-TZ` | Swahili (Tanzania) | ACCEPTABLE | 6.65 | PENDING | - | - | Pending |
| `ha` | Hausa | ACCEPTABLE | 7.29 | PENDING | - | - | Pending |
| `so` | Somali | ACCEPTABLE | 7.09 | PENDING | - | - | Pending |
| `sn` | Shona | ACCEPTABLE | 6.36 | PENDING | - | - | Pending |
| `yo` | Yoruba | ACCEPTABLE | 6.58 | PENDING | - | - | Pending |
| `zu` | Zulu | ACCEPTABLE | 6.07 | PENDING | - | - | Pending |
| `kr` | Kanuri | NOT_RECOMMENDED | 2.73 | PENDING | - | - | Pending |
| `hy` | Armenian | NOT_RECOMMENDED | 5.92 | PENDING | - | - | Pending |
| `ka` | Georgian | ACCEPTABLE | 6.25 | PENDING | - | - | Pending |
| `tg` | Tajik | ACCEPTABLE | 7.08 | PENDING | - | - | Pending |
| `ps` | Pashto | ACCEPTABLE | 6.80 | PENDING | - | - | Pending |
| `mt` | Maltese | ACCEPTABLE | 6.25 | PENDING | - | - | Pending |
| `jv` | Javanese | ACCEPTABLE | 6.54 | PENDING | - | - | Pending |
| `mi` | Maori | ACCEPTABLE | 6.82 | PENDING | - | - | Pending |
| `uz` | Uzbek | NOT_RECOMMENDED | 7.22 | PENDING | - | - | Pending |
| `ms-Arab` | Malay (Arabic / Jawi) | NOT_RECOMMENDED | 6.45 | PENDING | - | - | Pending |
| `pa-Arab` | Punjabi (Arabic / Shahmukhi) | NOT_RECOMMENDED | 6.62 | PENDING | - | - | Pending |
| `sd-Deva` | Sindhi (Devanagari) | NOT_RECOMMENDED | 6.63 | PENDING | - | - | Pending |
| `yi` | Yiddish | NOT_RECOMMENDED | 5.95 | PENDING | - | - | Pending |
| `ji` | Yiddish (Legacy) | NOT_RECOMMENDED | 7.12 | PENDING | - | - | Pending |
| `lo` | Lao | NOT_RECOMMENDED | 7.71 | PENDING | - | - | Pending |
| `as` | Assamese | NOT_RECOMMENDED | 6.47 | PENDING | - | - | Pending |
| `cv` | Chuvash | NOT_RECOMMENDED | 6.25 | PENDING | - | - | Pending |
| `si` | Sinhala | NOT_RECOMMENDED | 6.12 | PENDING | - | - | Pending |
| `om` | Oromo | NOT_RECOMMENDED | 5.36 | PENDING | - | - | Pending |
| `am` | Amharic | NOT_RECOMMENDED | 5.54 | PENDING | - | - | Pending |
| `an` | Aragonese | NOT_RECOMMENDED | 3.73 | PENDING | - | - | Pending |
| `bh` | Bihari | NOT_RECOMMENDED | 4.78 | PENDING | - | - | Pending |
| `bo` | Tibetan | NOT_RECOMMENDED | 5.18 | PENDING | - | - | Pending |
| `dv` | Divehi | NOT_RECOMMENDED | 5.85 | PENDING | - | - | Pending |
| `dz` | Dzongkha | NOT_RECOMMENDED | 4.34 | PENDING | - | - | Pending |
| `ig` | Igbo | NOT_RECOMMENDED | 5.45 | PENDING | - | - | Pending |
| `io` | Ido | NOT_RECOMMENDED | 2.71 | PENDING | - | - | Pending |
| `li` | Limburgish | NOT_RECOMMENDED | 4.63 | PENDING | - | - | Pending |
| `nd` | North Ndebele | NOT_RECOMMENDED | 5.11 | PENDING | - | - | Pending |
| `nr` | South Ndebele | NOT_RECOMMENDED | 5.11 | PENDING | - | - | Pending |
| `ny` | Nyanja | NOT_RECOMMENDED | 5.76 | PENDING | - | - | Pending |
| `os` | Ossetian | NOT_RECOMMENDED | 3.23 | PENDING | - | - | Pending |
| `rn` | Rundi | NOT_RECOMMENDED | 3.79 | PENDING | - | - | Pending |
| `rw` | Kinyarwanda | NOT_RECOMMENDED | 5.47 | PENDING | - | - | Pending |
| `se` | Northern Sami | NOT_RECOMMENDED | 4.22 | PENDING | - | - | Pending |
| `st` | Southern Sotho | NOT_RECOMMENDED | 5.07 | PENDING | - | - | Pending |
| `ti` | Tigrinya | NOT_RECOMMENDED | 4.98 | PENDING | - | - | Pending |
| `xh` | Xhosa | NOT_RECOMMENDED | 5.29 | PENDING | - | - | Pending |
| `xsr-Tibt` | Sherpa (Tibetan) | NOT_RECOMMENDED | 4.98 | PENDING | - | - | Pending |

