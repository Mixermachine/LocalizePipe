# Model × language pairs that produced no output

2026-12-06T11:43:19.602Z. Rule: **blacklist a (model, language) pair when it produced no output in at least 4 distinct runs**.

A *pair* is one model family on one language tag. This is not a language blocklist: a language one model cannot
handle may translate fine on another, and blocking the language would remove that coverage.

- runs examined: **32** (4 worker records, 15 raw failures, 3 duplicates collapsed)
- pairs with any no-output failure: **10**
- pairs at or above the 4-run threshold: **0**
- pairs that never produced output in any run: **1**

## Blacklist candidates (≥ 4 runs with no output)

| model | language | runs failed | attempts | runs succeeded | never produced output |
|---|---|---|---|---|---|

No pair reached 4 runs. The most frequent is listed below with the evidence it would need.

## Reading 2 — text came back, but no row was usable

A cell with `ok = 0` in at least 4 judged runs. This is the failure an operator sees, and it is the only reading that reaches the threshold at all.

### Tier A — never produced a usable row in any run (safe to blacklist)

| model | language | runs with 0 usable rows | judged runs | best ok ever |
|---|---|---|---|---|
| translategemma-12b | bm-Nkoo | 17 | 17 | 0 |
| translategemma-12b | hoc-Wara | 17 | 17 | 0 |
| translategemma-27b | bm-Nkoo | 14 | 14 | 0 |
| translategemma-27b | hoc-Wara | 14 | 14 | 0 |

### Tier B — zero usable rows repeatedly, but usable somewhere (do **not** blacklist on the rule alone)

| model | language | runs with 0 usable rows | judged runs | best ok ever |
|---|---|---|---|---|
| translategemma-27b | ho | 14 | 17 | 40 |
| translategemma-27b | sd-Deva | 12 | 13 | 1 |
| translategemma-12b | ks-Deva | 11 | 17 | 3 |
| translategemma-12b | bjn-Arab | 10 | 17 | 3 |
| translategemma-27b | bjn-Arab | 10 | 14 | 2 |
| translategemma-12b | ho | 9 | 20 | 40 |
| translategemma-12b | kg | 8 | 20 | 28 |
| translategemma-27b | kg | 8 | 17 | 28 |

## Reading 1 — the model returned nothing at all

Empty, aborted or unparseable responses, from the harness own failure records.


| model | language | runs failed | attempts | succeeded | sample error |
|---|---|---|---|---|---|
| index-translate-35b | bm-Latn | 2 | 2 | 0 | prediction aborted, token repeat limit reached |
| index-translate-35b | is | 1 | 2 | 2 | empty translation for string "status_offline" (source "Offline") from  |
| index-translate-35b | bjn-Latn | 1 | 1 | 1 | prediction aborted, token repeat limit reached |
| index-translate-35b | bm | 1 | 1 | 2 | prediction aborted, token repeat limit reached |
| index-translate-35b | ee | 1 | 1 | 1 | prediction aborted, token repeat limit reached |
| index-translate-35b | iu-Latn | 1 | 1 | 1 | prediction aborted, token repeat limit reached |
| translategemma-27b | lu | 1 | 1 | 3 | llama-server startup failed after projector CPU offload retry: llama-s |
| translategemma-27b | ms-Arab | 1 | 1 | 1 | llama-server startup failed after projector CPU offload retry: llama-s |
| index-translate-35b | mt | 1 | 1 | 2 | empty translation for string "lbl_optional" (source "Optional") from i |
| index-translate-35b | tw | 1 | 1 | 3 | empty translation for string "badge_stock" (source "In stock") from in |
