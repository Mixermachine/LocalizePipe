# Acceptable-to-GOOD Elevation Report

**Scope**: All 44 ACCEPTABLE small-model targets
**Evaluation Date**: 2026-11-12T18:58:52.440Z
**Corpus**: 44 stress strings (`mobile_ui_strings_44.json`)
**Protocol**: Model-native turn envelopes + pre-linted compact steering
**Reviewer**: `router-group/gemini-3.8-flash-high` (concurrency 3)
**GPU Host**: `192.168.178.41:11434` (strict single-model VRAM isolation)

## Headline Results

| Metric | Value |
| :--- | :---: |
| Targets evaluated | 44 |
| Elevated to GOOD/EXCELLENT (>= 7.50, 0 KO) | **11** |
| Improved over baseline (> +0.05) | 28 |
| Still ACCEPTABLE (6.00 - 7.49) | 9 |
| Knockout (blocked) | 6 |
| Cohort mean pure score | 7.01 |

## Per-Target Elevation Matrix

| Tag | Language | Baseline | Gemma 12B | Index 9B | Best | Tier | Delta | KO | Token | Script |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `su` | Sundanese | 6.34 | 4.47 KO | 8.88 | **8.88** | GOOD | +2.54 | no | 10.0 | 10.0 |
| `mo` | Moldavian | 6.99 | 7.78 KO | 8.85 | **8.85** | GOOD | +1.86 | no | 10.0 | 10.0 |
| `co` | Corsican | 6.89 | 7.38 | 8.46 | **8.46** | GOOD | +1.57 | no | 10.0 | 10.0 |
| `sq` | Albanian | 7.24 | 5.69 KO | 8.15 | **8.15** | GOOD | +0.91 | no | 10.0 | 10.0 |
| `hu` | Hungarian | 7.17 | 6.50 KO | 8.15 | **8.15** | GOOD | +0.98 | no | 10.0 | 10.0 |
| `nn` | Norwegian Nynorsk | 7.32 | 7.38 KO | 8.06 | **8.06** | GOOD | +0.74 | no | 10.0 | 10.0 |
| `so` | Somali | 7.34 | 4.12 KO | 7.99 | **7.99** | GOOD | +0.65 | no | 10.0 | 10.0 |
| `oc` | Occitan | 7.07 | 4.98 KO | 7.84 | **7.84** | GOOD | +0.77 | no | 10.0 | 10.0 |
| `az` | Azerbaijani (Latin) | 6.67 | 6.34 KO | 7.81 | **7.81** | GOOD | +1.14 | no | 10.0 | 9.2 |
| `sm` | Samoan | 6.45 | 2.79 KO | 7.79 | **7.79** | GOOD | +1.34 | no | 10.0 | 10.0 |
| `ky` | Kirghiz | 6.71 | 5.47 KO | 7.75 | **7.75** | GOOD | +1.04 | no | 10.0 | 10.0 |
| `sl` | Slovenian | 7.08 | 6.67 KO | 7.42 KO | **7.42** | NOT_RECOMMENDED | +0.34 | YES | 8.5 | 10.0 |
| `sd-Arab` | Sindhi (Arabic) | 7.34 | 4.22 KO | 7.39 | **7.39** | ACCEPTABLE | +0.05 | no | 10.0 | 9.5 |
| `af` | Afrikaans | 7.21 | 6.72 KO | 7.38 | **7.38** | ACCEPTABLE | +0.17 | no | 10.0 | 10.0 |
| `iw` | Hebrew (Legacy Tag) | 6.76 | 7.62 KO | 7.28 | **7.28** | ACCEPTABLE | +0.52 | no | 10.0 | 10.0 |
| `he` | Hebrew | 7.11 | 7.02 KO | 7.25 | **7.25** | ACCEPTABLE | +0.14 | no | 10.0 | 10.0 |
| `km` | Khmer | 6.75 | 4.50 KO | 7.23 | **7.23** | ACCEPTABLE | +0.48 | no | 10.0 | 10.0 |
| `ug` | Uyghur | 6.98 | 2.63 KO | 7.21 | **7.21** | ACCEPTABLE | +0.23 | no | 10.0 | 10.0 |
| `lb` | Luxembourgish | 6.25 | 5.34 KO | 7.20 | **7.20** | ACCEPTABLE | +0.95 | no | 10.0 | 10.0 |
| `ckb` | Central Kurdish (Sorani) | 7.03 | 3.23 KO | 7.14 | **7.14** | ACCEPTABLE | +0.11 | no | 10.0 | 9.4 |
| `rm` | Romansh | 6.61 | 4.22 KO | 7.07 | **7.07** | ACCEPTABLE | +0.46 | no | 10.0 | 10.0 |
| `eo` | Esperanto | 6.98 | 5.54 KO | 6.98 KO | **6.98** | NOT_RECOMMENDED | +0.00 | YES | 10.0 | 8.0 |
| `xh` | Xhosa | 6.10 | 3.56 | 6.94 | **6.94** | NOT_RECOMMENDED | +0.84 | no | 10.0 | 10.0 |
| `ur` | Urdu | 7.27 | 6.89 KO | 6.78 KO | **6.89** | NOT_RECOMMENDED | -0.38 | YES | 5.0 | 6.5 |
| `lo` | Lao | 6.38 | 5.89 KO | 6.77 | **6.77** | NOT_RECOMMENDED | +0.39 | no | 10.0 | 10.0 |
| `ps` | Pashto | 6.14 | 3.98 KO | 6.67 | **6.67** | NOT_RECOMMENDED | +0.53 | no | 10.0 | 9.8 |
| `ba` | Bashkir | 6.94 | 3.23 KO | 6.65 | **6.65** | NOT_RECOMMENDED | -0.29 | no | 10.0 | 9.8 |
| `st` | Southern Sotho | 6.26 | 4.38 KO | 6.63 | **6.63** | NOT_RECOMMENDED | +0.37 | no | 10.0 | 10.0 |
| `tt` | Tatar | 6.54 | 4.16 KO | 6.59 | **6.59** | NOT_RECOMMENDED | +0.05 | no | 10.0 | 9.5 |
| `my` | Burmese | 6.25 | 4.98 KO | 6.56 | **6.56** | NOT_RECOMMENDED | +0.31 | no | 10.0 | 10.0 |
| `ha` | Hausa | 6.36 | 4.56 KO | 6.53 | **6.53** | NOT_RECOMMENDED | +0.17 | no | 10.0 | 10.0 |
| `sw` | Swahili | 6.13 | 5.76 KO | 6.47 KO | **6.47** | NOT_RECOMMENDED | +0.34 | YES | 5.0 | 10.0 |
| `ig` | Igbo | 6.43 | 4.22 KO | 6.46 | **6.46** | NOT_RECOMMENDED | +0.03 | no | 10.0 | 10.0 |
| `tk` | Turkmen | 6.21 | 3.96 KO | 6.43 | **6.43** | NOT_RECOMMENDED | +0.22 | no | 10.0 | 9.4 |
| `si` | Sinhala | 6.45 | 4.12 KO | 6.41 | **6.41** | NOT_RECOMMENDED | -0.04 | no | 10.0 | 10.0 |
| `eu` | Basque | 6.58 | 4.53 KO | 6.34 | **6.34** | NOT_RECOMMENDED | -0.24 | no | 10.0 | 9.2 |
| `mg` | Malagasy | 6.25 | 3.43 KO | 6.25 | **6.25** | NOT_RECOMMENDED | +0.00 | no | 10.0 | 10.0 |
| `cy` | Welsh | 6.27 | 3.09 KO | 6.21 | **6.21** | NOT_RECOMMENDED | -0.06 | no | 10.0 | 10.0 |
| `is` | Icelandic | 6.07 | 4.22 KO | 6.11 KO | **6.11** | NOT_RECOMMENDED | +0.04 | YES | 8.5 | 9.6 |
| `fy` | Western Frisian | 6.38 | 5.27 KO | 6.09 | **6.09** | NOT_RECOMMENDED | -0.29 | no | 10.0 | 9.0 |
| `gd` | Scottish Gaelic | 6.26 | 2.47 KO | 5.81 | **5.81** | NOT_RECOMMENDED | -0.45 | no | 10.0 | 10.0 |
| `cv` | Chuvash | 6.25 | 2.33 KO | 5.63 KO | **5.63** | NOT_RECOMMENDED | -0.62 | YES | 10.0 | 8.5 |
| `om` | Oromo | 6.47 | 2.23 KO | 5.47 | **5.47** | NOT_RECOMMENDED | -1.00 | no | 10.0 | 10.0 |
| `mn` | Mongolian | 6.47 | 3.36 KO | 5.45 | **5.45** | NOT_RECOMMENDED | -1.02 | no | 10.0 | 10.0 |

## Knockout Details

- `ur` (Urdu) on TranslateGemma 12B: Script fidelity failed (6.5 < 9.0): script contamination or language drift
- `sl` (Slovenian) on Index-Translate 9B: token integrity 8.5 < 9.0
- `eo` (Esperanto) on Index-Translate 9B: Script fidelity failed (8.0 < 9.0): script contamination or language drift
- `cv` (Chuvash) on Index-Translate 9B: Script fidelity failed (8.5 < 9.0): script contamination or language drift
- `sw` (Swahili) on Index-Translate 9B: Placeholder/tag integrity failed (5.0 < 7.0): corrupted format tokens
- `is` (Icelandic) on Index-Translate 9B: token integrity 8.5 < 9.0
