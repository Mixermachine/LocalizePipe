# Provenance audit

Dataset: `dsv-9ac729aa9e6b612a`

## Verdict files missing provenance

- scanned: 1476
- missing `timestamp`: 20
- missing `reviewer_model`: 22
- missing `scores`: 0

| tag | family | run | missing | score | file mtime |
| :--- | :--- | :--- | :--- | ---: | :--- |
| ar-EG | translategemma-12b | remediated | timestamp, reviewer_model | 8.53 | 2026-11-12T22:30:30.754Z |
| ar-MA | translategemma-12b | remediated | timestamp, reviewer_model | 8.43 | 2026-11-12T22:32:59.203Z |
| ar | translategemma-12b | remediated | timestamp, reviewer_model | 8.23 | 2026-11-12T22:03:44.433Z |
| as | index-translate-9b | steered | timestamp, reviewer_model | 8.45 | 2026-11-12T10:40:04.927Z |
| cnr-Latn | translategemma-27b | base | reviewer_model | 2.09 | 2026-11-10T00:06:23.786Z |
| cs | index-translate-9b | steered | timestamp, reviewer_model | 8.5 | 2026-11-12T10:24:52.015Z |
| eu | index-translate-9b | steered | timestamp, reviewer_model | 8.3 | 2026-11-12T10:28:16.790Z |
| hi | index-translate-9b | remediated | timestamp, reviewer_model | 9.25 | 2026-11-12T22:21:51.759Z |
| jv | index-translate-9b | remediated | timestamp, reviewer_model | 8.73 | 2026-11-12T22:27:27.919Z |
| jv | index-translate-9b | steered | timestamp, reviewer_model | 8.45 | 2026-11-12T10:33:18.533Z |
| lv | index-translate-9b | remediated | timestamp, reviewer_model | 7.95 | 2026-11-12T22:28:48.808Z |
| mi | index-translate-9b | steered | timestamp, reviewer_model | 8.82 | 2026-11-12T10:36:16.105Z |
| ml | translategemma-12b | remediated | timestamp, reviewer_model | 7.26 | 2026-11-12T22:34:27.202Z |
| mr | index-translate-9b | steered | timestamp, reviewer_model | 8.7 | 2026-11-12T10:27:12.147Z |
| ms-Arab | index-translate-9b | steered | timestamp, reviewer_model | 6.85 | 2026-11-12T10:42:53.600Z |
| pa-Arab | index-translate-9b | steered | timestamp, reviewer_model | 7 | 2026-11-12T10:45:34.409Z |
| sk | translategemma-12b | remediated | timestamp, reviewer_model | 8.7 | 2026-11-12T22:06:07.916Z |
| so | index-translate-9b | steered | timestamp, reviewer_model | 8.15 | 2026-11-12T10:37:26.326Z |
| sq | index-translate-9b | steered | timestamp, reviewer_model | 8.38 | 2026-11-12T10:30:51.494Z |
| ta | translategemma-12b | remediated | timestamp, reviewer_model | 9.43 | 2026-11-12T22:31:44.076Z |
| uz-Latn | translategemma-27b | base | reviewer_model | 8.47 | 2026-11-10T00:02:56.327Z |
| zh-CN | index-translate-9b | remediated | timestamp, reviewer_model | 9.73 | 2026-11-12T22:19:25.021Z |

## Selected cells affected

A selected cell without a judge stamp is still counted as `measured`. `mtime` is the file
write time and must never be presented as a reviewer stamp; the gap is recorded instead.

| tag | family | run | missing | score | tier | evidence of time |
| :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| ar-EG | translategemma-12b | steered | directiveHash | 8.8 | GOOD | A-12 pre-rewrite |
| ar-EG | index-translate-9b | steered | directiveHash | 8.11 | NOT_RECOMMENDED | A-12 pre-rewrite |
| ar-EG | translategemma-27b | steered | directiveHash | 9.15 | EXCELLENT | A-12 pre-rewrite |
| ar-EG | index-translate-35b | steered | directiveHash | 8.78 | GOOD | A-12 pre-rewrite |
| ar-MA | translategemma-12b | steered | directiveHash | 8.71 | GOOD | A-12 pre-rewrite |
| ar-MA | index-translate-9b | steered | directiveHash | 7.14 | NOT_RECOMMENDED | A-12 pre-rewrite |
| ar-MA | translategemma-27b | steered | directiveHash | 8.84 | GOOD | A-12 pre-rewrite |
| ar-MA | index-translate-35b | steered | directiveHash | 8.8 | GOOD | A-12 pre-rewrite |
| as | index-translate-9b | steered | stamp, reviewerModel | 8.45 | NOT_RECOMMENDED | 2026-11-12T10:40:04.927Z |
| cs | index-translate-9b | steered | stamp, reviewerModel | 8.5 | GOOD | 2026-11-12T10:24:52.015Z |
| eu | index-translate-9b | steered | stamp, reviewerModel | 8.3 | GOOD | 2026-11-12T10:28:16.790Z |
| hi | translategemma-12b | steered | directiveHash | 8.71 | NOT_RECOMMENDED | A-12 pre-rewrite |
| hi | index-translate-9b | steered | directiveHash | 8.88 | GOOD | A-12 pre-rewrite |
| jv | index-translate-9b | steered | stamp, reviewerModel | 8.45 | GOOD | 2026-11-12T10:33:18.533Z |
| jv | translategemma-12b | steered | directiveHash | 5.25 | NOT_RECOMMENDED | A-12 pre-rewrite |
| lv | translategemma-12b | steered | directiveHash | 7.26 | NOT_RECOMMENDED | A-12 pre-rewrite |
| lv | index-translate-9b | steered | directiveHash | 7.82 | GOOD | A-12 pre-rewrite |
| lv | translategemma-27b | steered | directiveHash | 8.62 | GOOD | A-12 pre-rewrite |
| lv | index-translate-35b | steered | directiveHash | 6.98 | NOT_RECOMMENDED | A-12 pre-rewrite |
| mi | index-translate-9b | steered | stamp, reviewerModel | 8.82 | GOOD | 2026-11-12T10:36:16.105Z |
| ml | translategemma-12b | steered | directiveHash | 6.98 | NOT_RECOMMENDED | A-12 pre-rewrite |
| ml | index-translate-9b | steered | directiveHash | 5.78 | NOT_RECOMMENDED | A-12 pre-rewrite |
| mr | index-translate-9b | steered | stamp, reviewerModel | 8.7 | GOOD | 2026-11-12T10:27:12.147Z |
| ms-Arab | index-translate-9b | steered | stamp, reviewerModel | 6.85 | NOT_RECOMMENDED | 2026-11-12T10:42:53.600Z |
| pa-Arab | index-translate-9b | steered | stamp, reviewerModel | 7 | NOT_RECOMMENDED | 2026-11-12T10:45:34.409Z |
| sk | translategemma-12b | steered | directiveHash | 7.66 | GOOD | A-12 pre-rewrite |
| sk | index-translate-9b | steered | directiveHash | 7.44 | NOT_RECOMMENDED | A-12 pre-rewrite |
| sk | translategemma-27b | steered | directiveHash | 9.35 | EXCELLENT | A-12 pre-rewrite |
| sk | index-translate-35b | steered | directiveHash | 7.38 | ACCEPTABLE | A-12 pre-rewrite |
| so | index-translate-9b | steered | stamp, reviewerModel | 8.15 | GOOD | 2026-11-12T10:37:26.326Z |
| sq | index-translate-9b | steered | stamp, reviewerModel | 8.38 | GOOD | 2026-11-12T10:30:51.494Z |
| ta | translategemma-12b | steered | directiveHash | 8.76 | GOOD | A-12 pre-rewrite |
| ta | index-translate-9b | steered | directiveHash | 8.37 | GOOD | A-12 pre-rewrite |
| ta | translategemma-27b | steered | directiveHash | 9.25 | EXCELLENT | A-12 pre-rewrite |
| ta | index-translate-35b | steered | directiveHash | 7.78 | GOOD | A-12 pre-rewrite |
| zh-CN | translategemma-12b | steered | directiveHash | 8.58 | NOT_RECOMMENDED | A-12 pre-rewrite |
| zh-CN | index-translate-9b | steered | directiveHash | 9.44 | EXCELLENT | A-12 pre-rewrite |

## A-12: directives rewritten after measurement

9 tags carry `previous_instruction`: ar-EG, ar-MA, hi, jv, lv, ml, sk, ta, zh-CN.
Their selected cells are older than the rewrite, so the export publishes directive text
that was never sent to the model for those measurements.
