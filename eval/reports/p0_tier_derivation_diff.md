# P0-2/P0-3 Sign-off: tier derivation and selection audit

Dataset: `dsv-91e8553521d67b24`

| Metric | Value |
| :--- | :---: |
| Cells measured under shipped config | 696 / 1084 |
| Cells not measured | 388 |
| stored tier ≠ derived tier | 27 |
| Cells where a discarded variant outranked the selected run | 48 |

## Tier derivation mismatches (stored vs derived)

| Tag | Model | Score | Stored | Derived | Run | Knockout |
| :--- | :--- | :---: | :--- | :--- | :--- | :---: |
| `af` | translategemma-27b | 8.66 | ACCEPTABLE | GOOD | steered | false |
| `as` | index-translate-9b | 8.45 | GOOD | NOT_RECOMMENDED | steered | false |
| `az` | index-translate-35b | 7.63 | ACCEPTABLE | GOOD | steered | false |
| `cnr-Latn` | translategemma-27b | 8.39 | ACCEPTABLE | GOOD | steered | false |
| `cnr-Latn` | index-translate-35b | 8.35 | ACCEPTABLE | GOOD | steered | false |
| `co` | index-translate-35b | 9.2 | ACCEPTABLE | EXCELLENT | steered | false |
| `cs` | index-translate-9b | 8.5 | EXCELLENT | GOOD | steered | false |
| `eo` | index-translate-35b | 7.92 | ACCEPTABLE | GOOD | steered | false |
| `et` | translategemma-27b | 7.61 | ACCEPTABLE | GOOD | steered | false |
| `et` | index-translate-35b | 8.69 | ACCEPTABLE | GOOD | steered | false |
| `fi` | translategemma-27b | 8.35 | ACCEPTABLE | GOOD | steered | false |
| `fi` | index-translate-35b | 7.62 | ACCEPTABLE | GOOD | steered | false |
| `gl` | translategemma-27b | 8.29 | ACCEPTABLE | GOOD | steered | false |
| `gl` | index-translate-35b | 9.2 | ACCEPTABLE | EXCELLENT | steered | false |
| `hu` | translategemma-27b | 8.45 | ACCEPTABLE | GOOD | steered | false |
| `lv` | translategemma-27b | 8.62 | ACCEPTABLE | GOOD | steered | false |
| `mi` | index-translate-9b | 8.82 | EXCELLENT | GOOD | steered | false |
| `mr` | index-translate-9b | 8.7 | EXCELLENT | GOOD | steered | false |
| `ms-Arab` | index-translate-9b | 6.85 | ACCEPTABLE | NOT_RECOMMENDED | steered | false |
| `nn` | translategemma-27b | 7.91 | ACCEPTABLE | GOOD | steered | false |
| `nn` | index-translate-35b | 8.46 | ACCEPTABLE | GOOD | steered | false |
| `pa-Arab` | index-translate-9b | 7 | ACCEPTABLE | NOT_RECOMMENDED | steered | false |
| `sl` | translategemma-27b | 8.02 | ACCEPTABLE | GOOD | steered | false |
| `sl` | index-translate-35b | 8.58 | ACCEPTABLE | GOOD | steered | false |
| `sr-ME` | index-translate-35b | 8.51 | ACCEPTABLE | GOOD | steered | false |
| `uz-Latn` | translategemma-27b | 8.18 | ACCEPTABLE | GOOD | steered | false |
| `uz-Latn` | index-translate-35b | 8.34 | ACCEPTABLE | GOOD | steered | false |

## Variants that would have won under the old timestamp rule (now excluded)

| Tag | Model | Selected | Run | Discarded variant | Run |
| :--- | :--- | :---: | :--- | :---: | :--- |
| `af` | index-translate-35b | 7.29 ACCEPTABLE | steered | 9.64 EXCELLENT | base |
| `ar-MA` | translategemma-27b | 8.84 GOOD | steered | 9.39 EXCELLENT | base |
| `as` | index-translate-9b | 8.45 NOT_RECOMMENDED | steered | 8.02 GOOD | remediated |
| `az` | index-translate-9b | 6.65 NOT_RECOMMENDED | steered | 7.81 GOOD | elevation |
| `az` | translategemma-27b | 7.16 NOT_RECOMMENDED | steered | 7.78 GOOD | base |
| `be` | index-translate-9b | 7.98 NOT_RECOMMENDED | steered | 8.85 GOOD | base |
| `be` | index-translate-35b | 8.44 GOOD | steered | 9.03 EXCELLENT | base |
| `bn` | translategemma-27b | 8.84 GOOD | steered | 9.14 EXCELLENT | base |
| `bn` | index-translate-35b | 8.69 GOOD | steered | 9.64 EXCELLENT | base |
| `ckb` | index-translate-9b | 5.98 NOT_RECOMMENDED | steered | 7.14 ACCEPTABLE | elevation |
| `cnr-Cyrl` | translategemma-12b | 6.89 NOT_RECOMMENDED | steered | 6.13 ACCEPTABLE | salvage |
| `cnr-Cyrl` | index-translate-9b | 5.98 NOT_RECOMMENDED | steered | 6.29 ACCEPTABLE | base |
| `cnr-Cyrl` | index-translate-35b | 7.11 NOT_RECOMMENDED | steered | 6.48 ACCEPTABLE | base |
| `cnr-Latn` | translategemma-12b | 7.33 NOT_RECOMMENDED | steered | 7.78 GOOD | salvage |
| `cnr-Latn` | index-translate-9b | 6.91 NOT_RECOMMENDED | steered | 7.81 GOOD | remediated |
| `co` | index-translate-9b | 8.55 NOT_RECOMMENDED | steered | 8.46 GOOD | elevation |
| `eo` | translategemma-27b | 6.34 NOT_RECOMMENDED | steered | 7.97 GOOD | base |
| `es` | index-translate-9b | 7.96 GOOD | base | 9.76 EXCELLENT | remediated |
| `fo` | index-translate-9b | 5.52 NOT_RECOMMENDED | steered | 6.11 ACCEPTABLE | salvage |
| `ga` | index-translate-9b | 5.47 NOT_RECOMMENDED | steered | 6.27 ACCEPTABLE | salvage |
| `gl` | index-translate-9b | 8.02 NOT_RECOMMENDED | steered | 7.25 ACCEPTABLE | base |
| `he` | translategemma-27b | 7.64 NOT_RECOMMENDED | steered | 8.91 GOOD | base |
| `he` | index-translate-35b | 6.84 NOT_RECOMMENDED | steered | 8.27 GOOD | base |
| `hi` | translategemma-12b | 8.71 NOT_RECOMMENDED | steered | 7.93 GOOD | base |
| `hi` | index-translate-9b | 8.88 GOOD | steered | 9.25 EXCELLENT | remediated |
| `hu` | translategemma-12b | 7.02 NOT_RECOMMENDED | steered | 6.71 ACCEPTABLE | elevated |
| `hu` | index-translate-9b | 7.11 ACCEPTABLE | steered | 8.15 GOOD | elevation |
| `hu` | index-translate-35b | 7.44 NOT_RECOMMENDED | steered | 8.77 GOOD | base |
| `iw` | translategemma-27b | 8.1 NOT_RECOMMENDED | steered | 9.04 EXCELLENT | base |
| `iw` | index-translate-35b | 7.67 NOT_RECOMMENDED | steered | 8.14 GOOD | base |
| `lv` | translategemma-12b | 7.26 NOT_RECOMMENDED | steered | 6.98 ACCEPTABLE | base |
| `lv` | index-translate-35b | 6.98 NOT_RECOMMENDED | steered | 8.13 GOOD | base |
| `nn` | index-translate-9b | 6.96 ACCEPTABLE | steered | 8.06 GOOD | elevation |
| `sk` | index-translate-9b | 7.44 NOT_RECOMMENDED | steered | 7.23 ACCEPTABLE | base |
| `sk` | index-translate-35b | 7.38 ACCEPTABLE | steered | 8.21 GOOD | base |
| `sl` | index-translate-9b | 7.13 NOT_RECOMMENDED | steered | 7.42 ACCEPTABLE | elevation |
| `sr-Cyrl` | translategemma-12b | 7.29 ACCEPTABLE | steered | 7.98 GOOD | base |
| `sr-Cyrl` | index-translate-9b | 6.76 NOT_RECOMMENDED | steered | 6.82 ACCEPTABLE | base |
| `sr-ME` | translategemma-12b | 6.67 NOT_RECOMMENDED | steered | 7.51 GOOD | base |
| `sw-TZ` | index-translate-9b | 6.34 NOT_RECOMMENDED | steered | 6.36 ACCEPTABLE | base |
| `ta` | translategemma-12b | 8.76 GOOD | steered | 9.43 EXCELLENT | remediated |
| `th` | translategemma-12b | 8.89 NOT_RECOMMENDED | steered | 8.34 GOOD | base |
| `tk-Latn` | index-translate-9b | 5.29 NOT_RECOMMENDED | steered | 6.43 ACCEPTABLE | salvage |
| `ug` | index-translate-9b | 6.98 ACCEPTABLE | steered | 7.76 GOOD | remediated |
| `ug` | index-translate-35b | 6.63 NOT_RECOMMENDED | steered | 7.76 GOOD | base |
| `ur` | translategemma-27b | 8.51 NOT_RECOMMENDED | steered | 8.62 GOOD | base |
| `ur` | index-translate-35b | 7.34 ACCEPTABLE | steered | 8.17 GOOD | base |
| `zh-TW` | index-translate-35b | 7.18 NOT_RECOMMENDED | steered | 9.38 EXCELLENT | base |
