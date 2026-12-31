# Printf Jargon vs Abstract Token Rule: Controlled A/B

**Host**: remote GPU `192.168.178.41:11434` | **Corpus**: 22 slot-bearing strings | **Temperature**: 0.0

Only variable: the token rule sentence.

- JARGON: `Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly ... Keep preceding currency symbols ($%s) intact.`
- ABSTRACT: `Copy every placeholder token, format specifier, XML tag and currency symbol ... exactly, character for character, in its original position.`

Verification: positional indices order-free, anonymous tokens order-fixed, tag sequence, ICU structure, escaped-percent count.

## Slot integrity

| Model | Lang | Jargon | Abstract | Delta |
| :--- | :---: | :---: | :---: | :---: |
| translategemma-12b | de | 22/22 | 22/22 | +0 |
| translategemma-12b | ja | 20/22 | 22/22 | +2 |
| translategemma-12b | sd-Arab | 22/22 | 22/22 | +0 |
| translategemma-12b | ckb | 21/22 | 22/22 | +1 |
| index-translate-9b | de | 21/22 | 20/22 | -1 |
| index-translate-9b | ja | 22/22 | 22/22 | +0 |
| index-translate-9b | sd-Arab | 22/22 | 22/22 | +0 |
| index-translate-9b | ckb | 21/22 | 22/22 | +1 |
| **Total** | all | **171/176** | **174/176** | **+3** |

## Jargon failures (5)

- `fmt_filesize_float` — translategemma-12b, ja: missing
  - `ダウンロード完了 (%d MB)`
- `account_delete_xliff_fmt` — translategemma-12b, ja: tag-count-mismatch
  - `アカウント「%1$s」を「%2$s」から削除します。`
- `fmt_currency_range` — translategemma-12b, ckb: missing, missing
  - `لە %$.2f تا %$.2f`
- `fmt_percent_progress` — index-translate-9b, de: escaped-percent-lost
  - `Synchronisation… %d % abgeschlossen`
- `fmt_percent_progress` — index-translate-9b, ckb: escaped-percent-lost
  - `هەماهەنگکردن… %d٪ تەواو بوو`

## Abstract failures (2)

- `fmt_percent_progress` — index-translate-9b, de: escaped-percent-lost
  - `Synchronisation… %d % abgeschlossen`
- `account_delete_xliff_fmt` — index-translate-9b, de: tag-mismatch
  - `Das Konto „<xliff:g id=\"account\">%1$s</xliff:g>“ wird aus <xliff:g id=\"app_name\">%2$s</xliff:g> entfernt.`

## Determinism note

The sweep ran twice concurrently due to a window-spawn defect, producing 704 records for 352 unique keys. 352 duplicate pairs were compared: 351 were byte-identical, confirming temperature 0 reproducibility on this host.
