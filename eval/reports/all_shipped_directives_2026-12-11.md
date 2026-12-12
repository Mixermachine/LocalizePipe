# All 123 shipped steering directives measured on the shipping family (2026-12-11)

Three rounds — `planC` (**37** tags, not the 39 it scoped: `tt-Latn` and `uz-Cyrl` carry no base there and moved to
`planC2b`), `planC2` (84) and `planC2b` (2), which is 37+84+2 = 123 — measured every shipped directive against an empty
baseline on `translategemma-12b`, both sides generated under prompt v5 / `translategemma:12b-opt`, judged under
instrument `ec907e04beca07b5`. Coverage is 123 of 123 by three rounds, asserted by
`check_round_complete.js --union --rounds=planC,planC2,planC2b` rather than claimed.

**One generation pair per tag. Nothing here is certified.** sev-v2 r5 needs ≥3 independent pairs; at temperature 0 the
empty baseline is byte-identical across runs, so independent replicates do not exist. These are screening verdicts.

## Result

| verdict | n | meaning |
|---|---|---|
| keep | 22 | harm fell beyond the judge band (335) with no rank-0 rise beyond the judge flip q95 (3 rows) |
| revert | 5 | harm rose beyond the band, or rank-0 rose past the flip q95 |
| undetermined | 88 | the instrument cannot resolve it — **not** the same as fine |
| not measured | 8 | declared, with cause, below |

## Keep — 22

| tag | harm base → steered | drop | ×band | rank-0 |
|---|---|---|---|---|
| `ug` | 3725 → 1554 | 2171 | 6.5× | 37→14 |
| `tt-Latn` | 3268 → 1151 | 2117 | 6.3× | 32→10 |
| `sa` | 2957 → 1283 | 1674 | 5.0× | 29→11 |
| `crh-Latn` | 2770 → 1175 | 1595 | 4.8× | 27→11 |
| `ku-Latn` | 2936 → 1561 | 1375 | 4.1× | 29→14 |
| `li` | 2033 → 686 | 1347 | 4.0× | 20→6 |
| `bjn-Latn` | 2377 → 1111 | 1266 | 3.8× | 23→10 |
| `ckb` | 3070 → 1854 | 1216 | 3.6× | 30→17 |
| `bh` | 2329 → 1265 | 1064 | 3.2× | 23→12 |
| `os` | 1973 → 1293 | 680 | 2.0× | 18→11 |
| `rw` | 2185 → 1526 | 659 | 2.0× | 20→13 |
| `om` | 2580 → 1936 | 644 | 1.9× | 24→17 |
| `ml` | 1493 → 854 | 639 | 1.9× | 14→7 |
| `tk-Latn` | 2012 → 1424 | 588 | 1.8× | 19→13 |
| `lo` | 1184 → 606 | 578 | 1.7× | 11→5 |
| `ht` | 921 → 409 | 512 | 1.5× | 8→3 |
| `ia` | 1043 → 543 | 500 | 1.5× | 10→5 |
| `rm` | 1081 → 605 | 476 | 1.4× | 10→5 |
| `an` | 1116 → 646 | 470 | 1.4× | 11→6 |
| `ps` | 1510 → 1048 | 462 | 1.4× | 14→9 |
| `jv` | 978 → 556 | 422 | 1.3× | 9→5 |
| `sq` | 833 → 463 | 370 | 1.1× | 8→4 |

**How this may be described:** "on one generation pair, this text cut severity-weighted harm by N× the judge's own noise
band, with no rise in unreadable rows". **Not** "validated", **not** "certified", **not** "safe". Every keep sits on a
catastrophic baseline (harm 833–3725, 8–37 of 44 rows unreadable): **keep means the text rescues an empty prompt, not
that the text is good.** The last **five** (`rm` and `an` at 1.4×, `ps` 1.4×, `jv` 1.3×, `sq` 1.1×) are marginal and must be described as such.

## Revert — 5

| tag | harm base → steered | drop | rank-0 |
|---|---|---|---|
| `as` | 872 → 1577 | −705 | 8→15 |
| `mt` | 591 → 970 | −379 | 5→9 |
| `la` | 1086 → 1447 | −361 | 10→14 |
| `nr` | 1275 → 1631 | −356 | 11→15 |
| `io` | 737 → 1089 | −352 | 6→10 |

All five are worse on harm beyond the band **and** raise rank-0 by 4–7 rows, past the judge's own q95 of 3. `io` and `nr`
already have records with tag-scoped rollback commands in `eval/steering/reverts.json`; **`as`, `la` and `mt` do not**, so
those three cannot be rolled back yet. Nothing should be removed on a 1.1× band exceedance without a second pair.

## Undetermined — 88

Split by mechanism, because they are not one thing:

- **84 inside the band** — |harm change| ≤ 335 (the judge's own q95), so no direction is established;
- **4 dominance failures** — a large harm drop paid for by a rank that rose unpaid: `yi` (841), `bo` (629), `ti` (623),
  `my` (418). These are the closest calls in the table and the ones a second pair would most likely settle.
- 29 of the 84 inside the band also move rank-0 up by 1–3 rows, which the judge does on 21.9 % of identical-byte pairs
  by itself — that is why the rank-0 gate is `> 3`, not `> 0`.

`undetermined` means **the text stays shipped and unproven**. It is never a statement that the text is probably fine.

## Not measured — 8, each declared with a cause

| tag | cause (verified in the ledger, not inferred) |
|---|---|
| `yo` | generation: Ollama aborts a token repetition loop on row 36 (`fmt_update_release_notes`, literal `\n` in the source) — HTTP 500 "token repeat limit reached" |
| `ms-Arab` | generation: loop on row 41 (`crypto_e2ee_identity_reset`); 41 of 44 rows kept |
| `cy` | judge: **"no JSON in judge output"** after 5 attempts — not a row-37 rejection |
| `dz` | judge: evidence rejected on rows **37 and 40** |
| `tt` | judge: evidence rejected on rows **34 and 37** |
| `xsr-Tibt` | judge: evidence rejected on rows **37, 38 and 44** |
| `pa-Arab`, `sd-Deva` | both sides have verdicts, but the base is a `language_failure` cell (39/44 and 42/44 rows), so the two sides do not cover the same row set |

Row 37 is **not** a single shared cause: it appears in three of the eight (`dz`, `tt`, `xsr-Tibt`), while `cy` failed to
produce JSON at all and the other four fail for their own reasons. The honest summary is an instrument that cannot verify
evidence containing embedded newlines or non-Latin fragments, which is a real defect — fixing it means a new instrument
hash and re-judging, a decision for the next round rather than a silent retry tonight.

## What may be shipped tonight

- **Publishable:** the 22 keep lines, in the wording above.
- **Not shippable:** any text edit. The 5 reverts have no revert record yet, and `certifications.json` holds zero
  certifications.
- **Still open:** the two `tt-Latn` / `uz-Cyrl` directives remain inert in routing, and 9b — the recommended family for 97
  languages — has no v5 evidence for any of the 123, because `familyDirectives` is empty and every text applies to every
  family.

## Spend

**546 judge attempts** across the three rounds — 239 verdicts, 255 dispatched, 38 rejected by the validator, 14 errors —
out of the 3,432 authorised. A call is one whole cell, not one row; retries count separately, which is why the attempt
count exceeds the cell count (244 distinct run×tag cells). All-time judge calls on record: **7,898**.


## Robustness: what the judge's own noise says about these 27 verdicts (added 2026-12-12)

`analyse_null_rank.js` ranks each directional verdict against **217 comparable identical-byte re-judgements** — same
translations judged twice, no text change — one-sided (a keep competes only with null pairs that improved as much). Cells
with a refused side are excluded: their "delta" is a language_failure flip, not judge jitter.

| | expected by chance among 123 | observed | reading |
|---|---|---|---|
| keeps | **2.3** | **22** | a real excess — the keep list is not noise |
| reverts | **5.1** | **5** | **indistinguishable from chance** |

So the two columns mean different things:

- **22 keeps** stand as a group: chance alone would produce about two. Individually, only 9 of the 27 lie inside the
  judge's 1 % reach and none survives a 27-cell multiplicity correction, so the **ordering** is informative and the
  **individual labels are not**.
- **5 reverts** are exactly what noise produces (5.1 expected). They are the weakest part of the table and **should not be
  acted on** — the text should stay until a second pair exists, whatever the verdict says.

Corrections made after two reviews of this analysis: the null was two-sided (wrong for a one-sided verdict — every share
was overstated about twofold), and the denominator included refused cells (wrong — those flips produced the largest
"deltas" and padded the pool). One reviewer also reported 119 single-row pairs with max |delta| 0; the data shows **121
zero-row pairs whose max |delta| is 3419**, so the filter is by row count, not by that figure.
