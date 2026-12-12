# Regen run regen-2026-11-30 — analysis

Prompt version counted: `v4-placement-in-system`. Cells produced by an earlier prompt are excluded.

Corpus: 44 strings, row 8 is the proximity `Close` probe.

## Coverage

| family | expected | complete | partial | missing | complete % |
| --- | --- | --- | --- | --- | --- |
| index-translate-9b | 230 | 230 | 0 | 0 | 100.0% |
| translategemma-12b | 230 | 230 | 0 | 0 | 100.0% |
| translategemma-27b | 230 | 15 | 0 | 215 | 6.5% |
| index-translate-35b | 230 | 3 | 0 | 227 | 1.3% |
| **total** | **920** | **478** | | | 52.0% |

## Context probe — row 8

`Close` sits in a proximity label. The blind prompt translated it as the dismiss action in every family.

| family | lang | blind | fresh | fixed |
| --- | --- | --- | --- | --- |
| index-translate-9b | de | "Schließen" | "In der Nähe" | yes |
| index-translate-9b | hi | null | "नज़दीक" | — |
| index-translate-9b | am | null | "በአቅራቢያ" | — |
| translategemma-12b | de | "Schließen" | "In der Nähe" | yes |
| translategemma-12b | hi | null | "निकट" | — |
| translategemma-12b | am | null | "ቅፍ ለማድረግ" | — |
| translategemma-27b | de | "Schließen" | "In der Nähe" | yes |
| translategemma-27b | hi | null | "पास में" | — |
| translategemma-27b | am | null | "በቅርብ" | — |
| index-translate-35b | de | "Schließen" | "Nahebei" | yes |
| index-translate-35b | hi | null | "निकट" | — |
| index-translate-35b | am | null | "አቅራቢያ" | — |

## Deterministic integrity

| family | cells | issue types |
| --- | --- | --- |
| index-translate-9b | 230 | missing×39, positional-index-mismatch×25, currency-detached×8, tag-count-mismatch×9, escaped-percent-lost×1, icu-structure-mismatch×3, tag-mismatch×3 |
| translategemma-12b | 230 | missing×41, tag-count-mismatch×51, tag-mismatch×50, positional-index-mismatch×52, currency-detached×160, icu-structure-mismatch×15, escaped-percent-lost×1 |
| translategemma-27b | 15 | currency-detached×22, tag-count-mismatch×4, positional-index-mismatch×1, missing×1 |
| index-translate-35b | 3 | missing×1 |

Offending strings (first six per family):

- index-translate-9b/ak — `fmt_multi_hetero`: missing, missing
- index-translate-9b/av — `fmt_relative_time`: missing
- index-translate-9b/av — `crypto_e2ee_identity_reset`: positional-index-mismatch
- index-translate-9b/bi — `fmt_relative_time`: missing
- index-translate-9b/bm-Nkoo — `fmt_relative_time`: missing
- index-translate-9b/ckb — `paywall_subscription_pricing`: missing
- translategemma-12b/aa — `fmt_filesize_float`: missing
- translategemma-12b/aa — `legal_terms_html`: tag-count-mismatch, tag-mismatch
- translategemma-12b/aa — `dialog_sync_conflict_long`: positional-index-mismatch
- translategemma-12b/ae — `paywall_subscription_pricing`: currency-detached
- translategemma-12b/af — `legal_terms_html`: tag-mismatch
- translategemma-12b/ak — `paywall_subscription_pricing`: currency-detached
- translategemma-27b/aa — `paywall_subscription_pricing`: currency-detached
- translategemma-27b/ab — `paywall_subscription_pricing`: currency-detached
- translategemma-27b/ae — `paywall_subscription_pricing`: currency-detached
- translategemma-27b/af — `paywall_subscription_pricing`: currency-detached
- translategemma-27b/ak — `paywall_subscription_pricing`: currency-detached
- translategemma-27b/ak — `markup_inline_link`: tag-count-mismatch
- index-translate-35b/de — `paywall_subscription_pricing`: missing

## Cross-family agreement

Languages with all four families complete: **3**. Strings compared: 132. Unanimous: **15.2%**.

Divergence examples:

- am row 1 `Save changes`
  - index-translate-9b: "ለውጦችን አስቀምጥ"
  - translategemma-12b: "ዝማሙን ያስቀምጡ።"
  - translategemma-27b: "ለውጦችን አስቀምጥ"
  - index-translate-35b: "ለውጦቹን ይቀምጡ"
- am row 2 `Discard draft`
  - index-translate-9b: "ድራፍቱን ውድቅ አድርግ"
  - translategemma-12b: "ሰነዱን አቋርጥ።"
  - translategemma-27b: "ቅርጸ-ሐሳቡን ይሰረዝ"
  - index-translate-35b: "ዲራፍትን አስወግድ"
- am row 3 `Turn on notifications`
  - index-translate-9b: "ማሳወቂያዎችን ይቀምሱ"
  - translategemma-12b: "ማስታወቂያዎችን ያብሩ።"
  - translategemma-27b: "ማስታወቂያዎችን አን activating"
  - index-translate-35b: "ማሳወቂያዎችን አብራ"
- am row 4 `In stock`
  - index-translate-9b: "በመዝገብ ላይ አለ"
  - translategemma-12b: "ተገኝነት: በመደብሩ ላይ።"
  - translategemma-27b: "በቅራታ አለ"
  - index-translate-35b: "በማከማቻ ውስጥ አለ"
- am row 5 `Offline`
  - index-translate-9b: "ኦፍላይን"
  - translategemma-12b: "ከይነመረዳችን ጋር የተገናኙ አይደሉም።"
  - translategemma-27b: "አይነተብኝ"
  - index-translate-35b: "ኦፍላይን"
- am row 6 `Active now`
  - index-translate-9b: "አሁን ንጡር ነው"
  - translategemma-12b: "አሁን በመስመር ላይ።"
  - translategemma-27b: "አሁን በመስመር ላይ"
  - index-translate-35b: "አሁን ንቁ ነው"
- am row 7 `Close`
  - index-translate-9b: "ዘጋ"
  - translategemma-12b: "ዝጋ።"
  - translategemma-27b: "ዝጋ"
  - index-translate-35b: "ዝግ"
- am row 8 `Close`
  - index-translate-9b: "በአቅራቢያ"
  - translategemma-12b: "ቅፍ ለማድረግ"
  - translategemma-27b: "በቅርብ"
  - index-translate-35b: "አቅራቢያ"

## Timing

| family | cells measured | s/string | strings/cell | projected h for remaining cells |
| --- | --- | --- | --- | --- |
| index-translate-9b | 230 | 0.34 | 44.0 | 0.0 |
| translategemma-12b | 230 | 0.37 | 44.0 | 0.0 |
| translategemma-27b | 15 | 2.65 | 44.0 | 7.0 |
| index-translate-35b | 3 | 1.68 | 44.0 | 4.7 |

Projected remaining GPU time at the measured rates: **11.6 h** (families not yet measured contribute a 0.5 h placeholder).

## Interim — both small families complete (230/230 each)

Coverage at this point: `index-translate-9b` 230/230, `translategemma-12b` 230/230,
`translategemma-27b` 16/230, `index-translate-35b` 3/230. 479/920 cells (52%).

**Deterministic integrity is trustworthy.** `verifySlots(source, source)` passes on all 44 rows, so a
flagged row is a model behaviour, not a parser artefact. The profile differs sharply by family:

- `index-translate-9b`: 39 missing placeholders, 25 positional-index mismatches, 9 tag-count, 3 tag
  mismatches, 8 currency moves — spread thin across 230 cells.
- `translategemma-12b`: 41 missing, **51 tag-count + 50 tag mismatches**, 52 positional, 160 currency
  moves. The tag failures are one systematic bug: the model rewrites `<b>` as `<b">` (spotted in `af`,
  `aa`, `de`), which is why it must be reported as critical rather than as noise.

**Cross-family agreement** (9B vs 12B, 230 languages, 10120 strings): identical rendering in
**10.7%**. Examples of divergence:
- aa row 1 `Save changes`: 9B "Savii jijjiiramoota" vs 12B "Salvar alterações"
- aa row 2 `Discard draft`: 9B "ጥራዝ ማደን" vs 12B "Discard draft"
- aa row 3 `Turn on notifications`: 9B "Bukaa beeksisa" vs 12B "Activer les notifications"
- aa row 4 `In stock`: 9B "Karaa" vs 12B "Disponível"
- aa row 5 `Offline`: 9B "Offlain" vs 12B "Sin conexión"
- aa row 6 `Active now`: 9B "Amma qajeelaa" vs 12B "En ligne maintenant"

**Judging decision:** both small families are complete and the slot profile is explainable, so judging
may start here while the remote grinds 27B/35B. The 12B tag corruption will knock out most of its cells
— that is the model's defect and the veto is doing its job, not a pipeline problem.
