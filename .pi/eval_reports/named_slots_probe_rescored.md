# Named Slot Manifest: Rescored Results

Corpus: 22 slot-bearing strings. Semantics: positional order free, anonymous order fixed, tags sequenced, ICU structure only.

| Model | Lang | V0 abstract rule | V1 + named manifest | Delta |
| :--- | :---: | :---: | :---: | :---: |
| index-translate-9b | de | 20/22 | 22/22 | +2 |
| index-translate-9b | ja | 22/22 | 22/22 | +0 |
| index-translate-9b | sd-Arab | 22/22 | 22/22 | +0 |
| translategemma-12b | de | 22/22 | 21/22 | -1 |
| translategemma-12b | ja | 22/22 | 21/22 | -1 |
| translategemma-12b | sd-Arab | 22/22 | 22/22 | +0 |

## Totals

| Scope | V0 | V1 | Delta |
| :--- | :---: | :---: | :---: |
| index-translate-9b | 64/66 | 66/66 | +2 |
| translategemma-12b | 66/66 | 64/66 | -2 |
| all models | 130/132 | 130/132 | +0 |

## Remaining Failures (V0 and V1)

- `fmt_percent_progress` (index-translate-9b, de, V0): escaped-percent-lost
  - output: `Synchronisation… %d % abgeschlossen`
- `account_delete_xliff_fmt` (index-translate-9b, de, V0): tag-mismatch
  - output: `Das Konto „<xliff:g id=\"account\">%1$s</xliff:g>“ wird aus <xliff:g id=\"app_name\">%2$s</xliff:g> entfernt.`
- `markup_inline_link` (translategemma-12b, de, V1): tag-count-mismatch
  - output: `Benötigen Sie Hilfe? <a href="%s">Kontaktieren Sie den Support</a`
- `account_delete_xliff_fmt` (translategemma-12b, ja, V1): tag-count-mismatch
  - output: `「<xliff:g id="account">%1$s</xliff:g>」という<xliff:g id="app_name">%2$s</xliff:g>の<xliff:g id="account"></xliff:g>アカウントを削除します。`

## Per-String Outcome (all langs/models)

| String | V0 ok | V1 ok |
| :--- | :---: | :---: |
| `fmt_greeting_single` | 6/6 | 6/6 |
| `fmt_multi_hetero` | 6/6 | 6/6 |
| `fmt_positional_reorder` | 6/6 | 6/6 |
| `fmt_onboarding_step` | 6/6 | 6/6 |
| `fmt_filesize_float` | 6/6 | 6/6 |
| `fmt_relative_time` | 6/6 | 6/6 |
| `fmt_plural_unread` | 6/6 | 6/6 |
| `fmt_bidi_remaining` | 6/6 | 6/6 |
| `fmt_icu_items` | 6/6 | 6/6 |
| `paywall_subscription_pricing` | 6/6 | 6/6 |
| `legal_terms_html` | 6/6 | 6/6 |
| `fmt_percent_progress` | 5/6 | 6/6 |
| `fmt_named_tokens` | 6/6 | 6/6 |
| `fmt_search_results` | 6/6 | 6/6 |
| `fmt_duration_split` | 6/6 | 6/6 |
| `markup_inline_link` | 6/6 | 5/6 |
| `fmt_currency_range` | 6/6 | 6/6 |
| `fmt_update_release_notes` | 6/6 | 6/6 |
| `a11y_voice_message_scrub` | 6/6 | 6/6 |
| `crypto_e2ee_identity_reset` | 6/6 | 6/6 |
| `account_delete_xliff_fmt` | 5/6 | 5/6 |
| `dialog_sync_conflict_long` | 6/6 | 6/6 |
