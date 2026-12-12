# regen-2026-12-01 — residual failures (10 of 920 cells)

Run closed at **910/920 (98.9%)**. Full sweep: local pid 37252, remote pid 16420, both exited
cleanly 2026-12-01T23:04–23:05Z and wrote `workers/{local,remote}.json`.

After the writer/gate fix (see below), **all 10 open cells were re-attempted individually** — three
remote-only, GPU-host passes on 2026-12-02 (08:04, 08:22, 08:34 UTC), temperature 0, prompt
v4-placement-in-system. **All 10 failed again**, each with the same cause as its first attempt.
Ten attempts, ten reproductions: none of these cells is closable by repeating the request.

## The 10 open cells

| family | cell | state after retry | cause |
| --- | --- | --- | --- |
| index-translate-9b | `lif-Limb` | missing | `prediction aborted, token repeat limit reached` (3 attempts) |
| index-translate-9b | `nv` | missing | `prediction aborted, token repeat limit reached` (3 attempts) |
| index-translate-9b | `tl` | missing | `empty translation for string "markup_inline_link"` — model answered with prose commentary |
| translategemma-27b | `ms-Arab` | missing | `prediction aborted, token repeat limit reached` (3 attempts) |
| translategemma-27b | `lu` | missing | `empty translation for string "label_close_adj"` (`Close` → empty) |
| index-translate-35b | `bjn-Latn` | missing | `prediction aborted, token repeat limit reached` (3 attempts) |
| index-translate-35b | `bm-Latn` | missing | `prediction aborted, token repeat limit reached` (3 attempts) |
| index-translate-35b | `ee` | missing | `prediction aborted, token repeat limit reached` (2 attempts) |
| index-translate-35b | `iu-Latn` | missing | `prediction aborted, token repeat limit reached` (2 attempts) |
| index-translate-35b | `tw` | missing | `empty translation for string "badge_stock"` (`In stock` → `??`) |

## What the retry proved

1. **The repeat-limit failures are deterministic.** Same request, temperature 0, same input → the same
   abort. `lif-Limb`, `nv`, `ms-Arab`, `bjn-Latn`, `bm-Latn` all failed identically on the second attempt.
   Retrying is not a remedy for these; they are model limits on very low-resource languages
   (Limbu, Navajo, Malay-Arabic, Banjar, Bambara, Ewe, Inuktitut-Latin).
2. **The empty-row failures are also reproducible, and they are a defect, not bad luck.** `tl` and `lu`
   were re-translated in full (`ok 44`) and came back with the *same* row empty.

## Defect fixed: writer and gate disagreed (2026-12-02)

`translateCell` accepted a cell when all 44 strings returned, even if a string's `normalized_translation`
ended up empty (model returned nothing, or returned something normalization strips to nothing). It then
wrote the file and counted the cell as done — while `isComplete()` and `check_run_coverage.js` reject that
same file forever, because they require every row's `normalized_translation` to be non-empty.

Consequence was that such a cell could never converge: every run re-translated all 44 strings, wrote an
identical invalid file, and reported `ok 44` while the coverage gate still said `partial`. That is exactly
what `tl`, `lu` and `tw` did across two sweeps.

Fixed in `.pi/scripts/translate_all_cells.js`: an empty normalized translation now makes the string a
**failure**. The string is re-asked up to `STRING_ATTEMPTS` times, then the cell throws
`empty translation for string "<id>" (source "…") from <model>` and is recorded as failed with the
offending id. Confirmed on the next pass: `tl` → `markup_inline_link`, `lu` → `label_close_adj`,
`tw` → `badge_stock`. The cells now report as missing-with-reason instead of silently passing while
the gate rejects them.

Two supporting fixes made in the same file while re-running these cells:

- `--max-consecutive=<n>`: the circuit breaker (default 3) stopped a targeted retry before it reached
  half the list; a scoped retry needs to attempt every known-bad cell.
- `--vram-wait=<seconds>` (default 120, was a hard 30 s): after a `token repeat limit reached` abort the
  host is still finishing that runaway generation, so eviction can exceed 30 s. The old budget aborted
  a sweep at a family change and skipped `ms-Arab`, `lu`, `bjn-Latn`, `bm-Latn`, `ee`, `iu-Latn`, `tw`.
  Note: even 180 s is not always enough while the process is alive; the model did unload minutes later.

## Verdict

The 10 cells are a hard limit of these two model families on this corpus at temperature 0, not a
scheduling or bookkeeping gap:

- 7 cells die on `token repeat limit reached` for very low-resource languages (Limbu, Navajo,
  Malay-Arabic, Banjar, Bambara, Ewe, Inuktitut-Latin). Repeatable across three attempts.
- 3 cells have one string the model cannot render: `In stock` → `</think>\n\n??\n</think>` (tw),
  `Close` → empty (lu), and a string containing an `<a href="%s">` placeholder answered with prose
  (tl). Repeatable, including after up to three re-asks of that single string.

Closing them requires a different request, not another repeat: either per-cell sampling overrides
(higher temperature / repeat penalty) recorded in each cell's meta so the deviation is visible, or
accepting 910/920 with these 10 named. Nothing further was run automatically — the choice changes the
corpus's comparability and is the operator's to make.
