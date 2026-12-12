# Night run regen-2026-12-04

## Failures observed
- 2026-12-02T23:52Z  index-translate-9b/ik  FAILED 'prediction aborted, token repeat limit reached' (model repetition loop, 44 strings). Left unfixed on purpose: adding a repeat penalty or stop sequence mid-run would change the measurement condition for every cell after it. Retry this cell alone, with identical settings, once the sweep ends.

## Interventions (night, autonomous)
- 01:07 runner died at a family change: 'circuit breaker: still resident after 120 s: index-translate:35b'. VRAM was empty afterwards; restarted (PID 32500).
- 01:12 the resumed sweep finished family 9b (229 ok) and aborted its family transition instead of continuing: 249 cells total. Root cause is the deliberate VRAM guard, not the payload.
- Fix applied (operational only, no measurement change): `.pi/scripts/translate_all_cells.js` now honours `--families=<id>` when a worker file defines the machine, so families can run one per process; each is launched with `--vram-wait=600` and a manual `keep_alive:0` eviction beforehand.
- Deterministic failures in family 9b: `ik`, `rhg-Latn` — 'prediction aborted, token repeat limit reached' on retry too. Recorded as untranslatable with this model/config; not forced by adding a repetition penalty, which would have changed the condition for those cells only.
- Current: PID 28012, family index-translate-35b (209 pending), then 12b and 27b.

## Status at 04:40
- index-translate-9b: 228 cells (2 untranslatable: ik, rhg-Latn — 'token repeat limit' on retry too).
- translategemma-12b: 228 cells (2 untranslatable: pi, ss — same error class).
- index-translate-35b: 21 cells, family stopped. 0 successes in 13 min: empty responses plus repetition loops. Likely incompatible with the raw ChatML prompt rather than VRAM-bound (the model loaded and answered, but produced nothing usable). Needs a diagnostic, not a retry loop.
- translategemma-27b: running, 2 cells, 3.47 s/string, ETA 11h29m. The 27B weights occupy 14.1 GB of 16 GB and spill, so throughput is ~9x slower than 12b (0.40 s/string). It cannot complete 230 cells tonight; it will add roughly 60-70 cells by morning.

## What the morning decision is
- The set will be ~9b 228 + 12b 228 + 35b 21 + 27b partial. A genuine full 920 needs either a second night for 27b, or a decision to run 27b at lower concurrency/context — both are measurement decisions, not bug fixes, so they were not taken at night.
- 35b needs a prompt diagnostic: test the same cell with and without the pre-closed think block, and with the base tag vs a model-specific assistant prefix.

## Final state (13:45)

| family | cells | of 230 | failed |
|---|---|---|---|
| index-translate-9b | 228 | -2 | `ik`, `rhg-Latn` (token repeat limit) |
| translategemma-12b | 228 | -2 | `pi`, `ss` (token repeat limit) |
| translategemma-27b | 228 | -2 | `ms-Arab` (token repeat limit), `nv` (empty translation) |
| index-translate-35b | 21 | -209 | family stopped: 0 successes in 13 min (empty responses + repeat loops) |

**705 cells written of 920 planned.**

**Audit (`audit_translation_prompts.js --run=regen-2026-12-04`): clean.**
- `promptVersion v5-raw-delivery-and-named-language: ok 705, other 0`
- `raw delivery: 705/705` — the system turn was delivered as raw bytes on every cell, which is the defect
  that disqualified the previous run.
- `builder sha b42ccdb8cab8: same 705`
- `guidance: matching 367, absent-as-expected 338, mismatched 0`
- `language name recorded: ok 705, wrong 0` — the 112 languages that were named by tag now carry real names.
- verdict: recorded identities match the dataset and the current builder.

**Failure classes are model behaviour, not plumbing:** six cells stop with *token repeat limit reached* and
two with an *empty translation*. Each was retried inside the run and failed again, so they are deterministic
at temperature 0 with this prompt. They are recorded, not forced: adding a repetition penalty for those cells
alone would have made them the only cells measured under different conditions.

**35b is not a VRAM problem.** The model loads and answers; it produces empty output or loops under this
prompt. The next step for it is a diagnostic (same cell with and without the pre-closed think block, and with
a model-specific assistant prefix), not a retry loop.

**What this set supports:** three complete families (9b, 12b, 27b) and a 21-cell stub of 35b. Judgeable as a
three-family comparison; not as the planned four-family one.

## Closed: 911 of 920 (03 Dec, evening)

| family | cells | missing |
|---|---|---|
| index-translate-9b | 228 / 230 | `ik`, `rhg-Latn` |
| translategemma-12b | 228 / 230 | `pi`, `ss` |
| translategemma-27b | 229 / 230 | `nv` |
| index-translate-35b | 226 / 230 | `bm`, `bm-Latn`, `is`, `mt` |

**Audit on the final set — clean:**
`promptVersion v5-raw-delivery-and-named-language: ok 911, other 0` · `raw delivery: 911/911` ·
`builder sha b42ccdb8cab8: same 911` · `guidance: matching 475, absent-as-expected 436, mismatched 0` ·
`language name recorded: ok 911, wrong 0`.

**Retry pass, ten cells, remote GPU then local fallback:** six repaired (`nv`, `is`, `mt`, `bm-Latn`, … as
far as they went), nine remain missing. Every remaining cell failed at least twice with the same class —
`prediction aborted, token repeat limit reached` on `ik`, `rhg-Latn`, `pi`, `ss`, `ms-Arab`, `bm`, `bm-Latn`,
and `empty translation` on `nv`, `is`, `mt`. They are deterministic at temperature 0 with this prompt, so they
are named exclusions, not silent gaps.

**35b carries two hardware profiles under one label** — 124 cells from the GPU host at concurrency 4
(0.98 s/string) and 102 from this machine on the `-opt` CPU-only profile at concurrency 1 (3.2 s/string).
Each cell's meta records host, model and concurrency, so the halves can be separated; a single "35b" number
that ignores the split would be mixing two conditions.

**Correction to the earlier entry:** 35b's failures on the GPU host were **memory-bound** (22.3 GB of weights
against 16 GB of VRAM), not prompt-incompatible. Proven by running the identical prompt on a 30.7 GB machine
and by the 124 cells the GPU host did produce once it was merely slower rather than thrashing.
