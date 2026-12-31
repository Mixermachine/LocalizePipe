# QUARANTINED — arm at temperature 0.1

**Do not merge this into the routing dataset. Do not export Kotlin from it. Do not judge it further.**

## What it is

Translations and verdicts produced on 2026-12-01 by `.pi/scripts/translate_all_cells.js` under prompt
`v4-placement-in-system`, base Ollama tags, `temperature 0.1`, `top_p 0.9`, `num_predict 256`.

| family | cells | note |
| --- | --- | --- |
| index-translate-9b | 230 / 230 | complete |
| translategemma-12b | 230 / 230 | complete |
| translategemma-27b | 39 / 230 | interrupted |
| index-translate-35b | 3 / 230 | pilot only |
| verdicts | 72 | judge `openai/gpt-6.2-sol`, thinking `medium` |

`verdicts-v3/` holds four German verdicts from the superseded prompt `v3-context`, kept only because
they document the echo defect that forced the v4 change.

## Why it is quarantined

The operator's decision, and the reason is single and sufficient: **temperature 0.1 is not
reproducible**. A benchmark whose purpose is to rank models per language must not carry a sampling
draw it cannot replay, and quoting tiers to two decimals off such a draw is indefensible. The
`-opt` Modelfiles in this repo already pin `temperature 0.0`; this arm does not.

Secondary: the local machine's capability was benchmarked with base tags while its tuned `-opt`
profiles were ignored, so the "43–100× slower" figures in the reports describe a configuration, not
the hardware.

## What is still valid inside it

These are findings about the pipeline and the models, not about the corpus:

- The placement sentence is necessary. Without it, all four families render the proximity `Close` as
  the dismiss action.
- Placement in the **user** turn of a ChatML model is echoed into the output: 59 of 65 German
  `index-translate-9b` cells. In the system turn it is not. This is why the prompt is v4.
- `translategemma-12b` rewrites `<b>` as `<b">` across languages (seen in `af`, `aa`, `de`) — a model
  defect, reproducible at any temperature.
- `translategemma-12b` answers in Portuguese/Spanish/French for `aa`, i.e. wrong-language output that
  the deterministic slot verifier cannot see.
- `verifySlots(source, source)` passes on all 44 rows, so slot findings are model behaviour, not
  parser noise.

## Provenance

- Per-cell: `meta/<family>/<tag>.json` — prompt version, prompt-builder hash, directive hash, options,
  concurrency, host, timings, slot issues.
- Run summary: `sweep-summary.json`.
- Logs: `eval/reports/translate_all_regen-2026-11-30.log` and `..._progress.log`.
- Reports written from it: `eval/reports/regen-2026-11-30-analysis.md`, `eval/reports/pilot-2026-12-01.md`.

The replacement run uses a new run id and `temperature 0.0`. Nothing here is copied into it: cells are
re-translated, so no file mixes two regimes.
