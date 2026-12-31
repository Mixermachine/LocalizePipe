# Multi-script tags — written down (D), 2026-12-10

Option D was "close the script question". This is the closing record. **No judge calls.** Everything below is read from
`eval/dataset/script_guidance.json`, `eval/dataset/routing_dataset.json`, `eval/dataset/family_defects.json` and the
multi-script decision files.

## The inventory

| | count |
|---|---|
| multi-script languages tracked | 25 |
| alternate-script tags tracked | 36 |
| measured on 12b or 9b, with a selected routing cell | **8** |
| not measured on either | **28** |
| routing support | INDETERMINATE 31 · UNSUPPORTED_LOCAL 3 · SUPPORTED 2 |

## The six tags the programme actually delivered

| tag | family | selection harm drop | floor | status |
|---|---|---|---|---|
| `tt-Latn` | 12b | 2012 → certified candidate | 240 | 4 confirmation pairs, held on the deterministic-baseline scope question |
| `bjn-Latn` | 12b | 1774 | 193 | shipped, `certified: false` |
| `uz-Cyrl` | 12b | 1358 | 235 | shipped, `certified: false` |
| `zh-Hant` | 9b | 105 baseline harm | — | measured, no steering gain |
| `tk-Cyrl` | 9b | 1386 baseline harm | — | measured, no steering gain |
| `az-Cyrl` | 9b | 3416 baseline harm | — | measured, no steering gain |

**All six read `INDETERMINATE` in the current routing export**, with no selected cell. They are not unmeasured — their
measurements live in `eval/runs/steering-ms*`, and `export_routing_dataset.js` reads only the main `eval/verdicts` tree.
This is the "40 unmeasured tags" problem, and it is a tree-path problem, not a coverage problem.

## The rest

- **22 tags no family can produce**: Khojki, Sindhi-script, N'Ko, Tifinagh and similar. Recorded in the wave decisions
  (`ms1`–`ms15`); measuring them again would reproduce the same absence.
- **`cnr-Cyrl`**: works on `translategemma-27b` only (GOOD 7.71). 9b 5.98, 12b 6.89 (script-fidelity knockout 7.5 < 9.0),
  35b 7.11. Recorded in `eval/dataset/family_defects.json`, with the operator's instruction quoted verbatim.
- **Judge detector gaps** where a script cannot be scored at all: `cr` (syllabics), `iu`/`iu-Cans`/`oj`, `ja`/`ko` (kana,
  hangul), plus U+19xx (Limbu) discovered on 2026-12-10. Not a coverage gap — an instrument gap, and fixing it is a new
  instrument sha, not an edit.

## The two rules this record fixes in place

1. **Script is a routing veto, not a judging programme.** Measurement buys about 0.4/10 quality where the alphabet is
   already right; the large drops in this corpus are language fixes, not script fixes (`lif-Limb`: 3205 harm drop while
   delivering Devanagari in 36 of 44 rows).
2. **A tag may be valid and still undeliverable on a family.** `cnr-Cyrl` is valid Montenegrin; it is simply broken on 9b
   and 12b. That is a per-(family, language) fact and it belongs in a data file, not in prose — hence
   `family_defects.json`.

## What remains open, and it is not calls

- The six delivered tags need to reach routing (export must read the multi-script tree, or the cells must be copied into
  the main tree). Until then a user cannot receive what was measured.
- `tt-Latn`'s certification waits on the deterministic-baseline scope decision, not on more judgement.
- The Limbu family (`lif`, `lif-Deva`, `lif-Limb`) is dropped by operator decision; `lif-Deva`'s baseline is a one-row
  `language_failure` cell, which no amount of spending fixes.
