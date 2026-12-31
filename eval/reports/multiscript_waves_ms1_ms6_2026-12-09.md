# Multi-script tag comparison, waves ms1–ms6 and msfix

Date: 2026-12-09
Plan: `.pi/plans/2026-12-08-multiscript-tag-vs-steering.md`
State: `.pi/plans/2026-12-08-multiscript-execution-state.md`

Unit of analysis is the configuration `(model family, tag)`. Each configuration gets three shapes judged once, is
selected by the largest harm drop that also clears every gate, and its attempt-corrected p (`min(1, 3 × p_raw)`) must
survive Holm across the configurations that reach selection. A configuration with no winner is recorded as a
no-winner baseline and is compared at its baseline.

## Result

**58 configurations decided. 0 winners. 0 confirmations.**

| round | languages | tags | configurations | winners |
|---|---|---|---|---|
| ms1 | Kashmiri | `ks`, `ks-Deva` | 4 | 0 |
| ms2 | Sindhi | `sd`, `sd-Arab`, `sd-Deva`, `sd-Khoj`, `sd-Sind` | 10 | 0 |
| ms3 | Bambara, Serbian | `bm`, `bm-Latn`, `bm-Nkoo`, `sr`, `sr-Cyrl`, `sr-Latn` | 12 | 0 |
| ms4 | Punjabi, Malay | `pa`, `pa-Arab`, `ms`, `ms-Arab` | 8 | 0 |
| ms5 | Kurdish, Inuktitut | `ku`, `ku-Latn`, `iu`, `iu-Cans` | 8 | 0 |
| ms6 | Turkmen, Uzbek | `tk`, `tk-Latn`, `uz`, `uz-Latn` | 8 | 0 |
| msfix | long-directive retest | `sd-Deva`, `ku-Latn`, `tk-Latn`, `uz` | 8 | 0 |

Decisions: `steering_ms{1..6}_decision_ms{1..6}.json`, `steering_msfix_decision_msfix.json`.
Selections: `multiscript_selection_ms{1..6}.json`, `multiscript_selection_msfix.json`.

## The one informative cell

`sd-Deva` / `translategemma-12b`, shape T1a: harm 2200 → 1649 (**drop 551**), p_raw 0.118, p_adj 0.355. Every gate
passes; it fails only the Holm threshold (0.05 / 7 ≈ 0.007). This is `measured-but-unproven`, not a rejection and not a
win. It is the largest clean signal in the whole multi-script programme so far and the natural target for a fresh
generation round if the operator wants one.

## What the rounds established

- `index-translate-9b` cannot produce Kashmiri (`ks`, `ks-Deva`) or Inuktitut (`iu`, `iu-Cans`) at all: the baselines
  are `language_failure`, so no candidate can be compared. Same class as `sd-Khoj` and `sd-Sind`, whose baselines have
  no measurement yet.
- Serbian is flat: `sr`, `sr-Cyrl`, `sr-Latn` all sit at p_raw 0.5–1.0 with drops near zero.
- Bambara's N'Ko and Latin tags both produced significant effects in ms3 (`bm-Nkoo`/12b p_adj 0.003, `bm-Latn`/12b
  p_adj 0.023) and both failed the dual bound, dominance and abstention gates. The shift is a currency-row movement,
  exactly the pattern the acceptance rule exists to catch.
- `pa-Arab`/12b measured p_raw 0.000 with every gate failing: a catastrophic worsening, not an improvement. Two-sided p
  cannot distinguish the two directions. See the two defects below.

## Two defects found and fixed this stretch

1. **Selection ranked by smallest p.** A two-sided p is small for a large worsening. `select_tag_attempts.js` now ranks
   attempts by harm drop and applies the threshold afterwards (state rule 14).
2. **A gate pass was enough to be called a winner.** `sd-Deva`/12b printed `WIN T1a` at p_adj 0.355 because the winner
   flag was set before Holm existed. The Holm loop now clears any winner that fails significance, so gates and
   multiplicity live in one place (state rule 17).
3. **The three shapes could be shorter than baseline + 3 words.** Four tags ship long directives (`tk-Latn` 54,
   `sd-Deva` 38, `ku-Latn` 36, `uz` 34), and 36–46 word shapes failed `axisDeltaRecorded` mechanically. The generator
   now extends with real clauses (range 36–68) and the four tags were re-measured in `msfix` (state rule 16).

## Spend

Judge calls for waves ms1–ms6 plus msfix: ms1 20, ms2 ~40, ms3 44, ms4 44, ms5 41, ms6 44, msfix 48 — about 281 calls,
plus the legacy programme's ≈ 104. No run exceeded its stated call budget; every round's call ceiling was declared in
its `_round_plan.json` before staging.

## Wave 8 (2026-12-09, evening)

`az`, `az-Arab`, `az-Cyrl`, `tg`, `tg-Arab`, `tt`, `tt-Latn` — 14 configurations, 84 cells, all judged.

One selection: **`tt-Latn` / `translategemma-12b` / T1b**, harm 3466 → 1454 (drop 2012, floor 240), p_raw 6.6e-5,
p_adj 2.0e-4, Holm threshold 0.00625, every gate passing. `az-Cyrl`/9b came close (p_adj 0.328, failing the dual bound
and abstention). `az-Arab`, `tg-Arab` and `tt-Latn`/9b are "family cannot produce this script".

Everything else is a no-winner baseline: `az` 9b p 1.0, `az` 12b p 0.219, `tg` both p 1.0, `tt` 9b p 0.375, `tt` 12b p 1.0.

### The confirmation did not certify it, and why that matters

Fresh generations of the same text (`ms8c`) gave baseline 27 judge-defects / 24 wrong-language rows against candidate
12 / **1** wrong-language row. The direction reproduces — the text really does stop the wrong-script output — but the
round cannot certify it: the floor came from re-judging one baseline sample, so it measures annotation noise only.

Three fresh baseline samples of bare `tt-Latn` produced **24, 27 and 31 wrong-language rows of 44**. The tag is
script-ambiguous and the model flips between Latin and Cyrillic from sample to sample, so a single baseline sample
cannot serve as the comparator. Round `ms8c2` therefore measures two fresh samples per arm (A0, A0b, C1, C1b) and takes
the floor from A0 vs A0b. Until that number exists there is no confirmed shipping claim for `tt-Latn`.
