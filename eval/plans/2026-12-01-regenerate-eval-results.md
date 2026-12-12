---
title: "Regenerate the evaluation corpus — night run (translate all 920 cells, no judging)"
status: draft
created: "2026-12-01T07:14:09.322Z"
updated: "2026-12-01T12:03:29.548Z"
type: fix
---

# Regenerate the evaluation corpus — night run

## Decisions taken 2026-12-01

- **Temperature 0.0 for this corpus.** The first arm (0.1, 502 cells) is quarantined under
  `eval/runs/arm-t01-temperature-0.1/` with a `QUARANTINE.md`; it is evidence, not a deliverable.
  Reason: the corpus ranks models, and at 0.1 part of every gap is a draw that cannot be replayed.
- **Production temperature is an open decision, to be taken when all analysis is in.** The plugin
  currently ships `0.1f` (`TranslationSettingsService.kt:74`) behind a settings label that claims
  "fixed, for reproducibility". The quarantined 0.1 arm is kept precisely so the final decision can
  compare judged quality at 0.0 against 0.1 rather than argue from preference. Changing `src/` needs
  operator authorisation.
- `--temperature` is mandatory on every sweep and printed in the header, so the regime is a stated
  decision rather than an inherited constant.

## Authorisation

Operator, 2026-11-30: *"make all of the translations in one go. Don't judge it the first run, just
translate so we actually have one full clean run with data. Then analyse what you want. Then judge
for yourself if you want to continue. I will not be around. Night run."*

Consequences:

- **Judging is out of scope for the sweep.** 40,480 generation calls, zero judge calls. Translating is
  GPU time and runs unattended; judging spends a Plus allowance and needs a human-shaped pace.
- **No pause markers until adoption.** The review checkpoints in the earlier draft are replaced by
  self-checks that write a report and continue.
- **Adoption stays a human decision.** Nothing regenerates the routing table or the shipped Kotlin.

## Why regenerate

1. **Translations were generated blind.** `run_pending_steered_measurements.js` stored `item.context`
   and never sent it, so row 8 (`Close`, a *proximity label*) came back as the dismiss action in all
   four families. `lib/translate_prompt.js` now always sends the placement line; the function line was
   removed on 2026-11-30 as redundant with the directive.
2. **The judging layer is stale.** 689 stamped verdicts came from `router-group/gemini-3.8-flash-high`,
   a provider that no longer exists — plus 60 cells graded by `opencode-go/glm-5.3` and quarantined by
   the exporter for exactly that reason. The verdicts cannot be re-derived, only trusted, and on German
   a current judge with a correct prompt moved three of four tiers.
3. **The judge prompt was wrong**: string ids whose names contradicted the text (`label_close_adj` on
   `"Close"`) and no context column. Fixed in `judge_cached_cells.js` (v2: numbered rows plus context),
   used in Phase 3, not tonight.

## Scope, measured

The earlier "228 non-alias × 4 = 912" was wrong in both directions. Corrected:

| fact | value |
| --- | --- |
| languages in dataset | 231 |
| cells in dataset | 924 |
| **swept cells** | **920** (230 languages × 4) |
| excluded | `en` — `isSource: true`; en→en is an echo that scores well and measures nothing |
| included | aliases `in→id`, `iw→he`, `ji→yi` — the dataset scores them as real cells and `iw` has its own directive; skipping them would leave 12 cells on legacy verdicts (mixed-judge contamination) |
| measured / unmeasured (dataset) | 704 / 220 |
| corpus | `mobile_ui_strings_44.json`, 44 strings, all with context; sha256 in the summary |
| generation calls | 920 × 44 = **40,480** |
| translations | `eval/runs/regen-2026-12-01/translations/<family>/<tag>.json` |
| provenance | `eval/runs/regen-2026-12-01/meta/<family>/<tag>.json` — a **separate tree**, because `judge_cached_cells.js` enumerates every `*.json` in the translations directory and would read `de.meta.json` as a language tag |
| record schema | `{id, source_text, context, raw_translation, normalized_translation}`, row-for-row with the corpus — the judge derives its CONTEXT column from `t.context`, so omitting it silently restores the blind prompt this run exists to fix |

Directive policy: languages with `suppliedDirective` get it; languages without get the empty baseline
configuration. Same rule the routing table is built on, so the sweep measures what ships.

## Review corrections (applied)

A read-only plan review found three blockers and four should-fixes that changed the design:

- **Scope** → sweep 920, skip only the source language, keep aliases. Counts above are the corrected ones.
- **Heavy families would starve** at concurrency 1 behind two small families → the pilot triple
  (`de`, `hi`, `am`) now runs across **all four families first**, so every family's real per-string cost
  is measured before the long tail starts; 27B/35B run at concurrency 2, matching what
  `run_overnight_benchmark.js` already did.
- **Output contract** → record schema fixed and documented; `normalize()` is the same function the
  existing producers use; meta moved out of the translations tree.
- **Timeout** 120 s → **240 s** (`run_ollama_translations.js` uses 240 s; 35B spills to CPU and a
  2-minute ceiling would fail every heavy cell six minutes at a time).
- **Circuit breaker**: three consecutive cell failures stop the sweep cleanly instead of grinding
  through 900 cells.
- **Format retry is opt-in**, because re-asking an identical prompt at temperature 0.1 returns the
  identical completion (measured byte-identical twice on `markup_inline_link`). Slot issues are recorded
  as data instead of being silently repaired by a second draw.
- **Provenance** now records corpus hash, prompt-builder hash, Ollama version, model digests, options
  and dataset version — not just a prompt label.
- "First ten cells are a free pilot" was false under family-major; the pilot triple is now explicit.

## Prompt iteration v3 → v4 (found by judging the German pilot)

Four judge calls on German, before any corpus-sized spend, found that the context fix had a template-
specific cost:

- `index-translate-9b` **echoed the placement sentence into its output**: row 5 `Offline` came back as
  `Netzwerkstatus-Indikatorchip in der Kopfleiste: Offline`, row 17 with the placement prepended and a
  literal `Text:` marker. 59 bloated rows across the 65 German 9B cells. Cause: the model is a ChatML
  completion model, so a placement sentence in the *user* turn is prompt text to be continued.
- The three Gemma families showed **zero** echo — their template takes everything in one user turn and
  the model answers only the source.
- The placement itself is doing real work: row 8 went from the dismiss action (`Schließen`) to the
  proximity sense, and row 43's XLIFF escapes stayed intact with context while the blind prompt
  produced literal `\"` backslashes.

A five-variant probe (`probe_placement_phrasing.js`, 30 calls) settled the placement for the ChatML
template: the same sentence in the **system** turn echoes nowhere, still fixes row 8 (`In der Nähe`,
arguably better UI German than the terse `Nah`), and text-first-but-context-after loses the sense
entirely (`Schließen`, i.e. the context is ignored when the source arrives first).

So `translate_prompt.js` is now **v4-placement-in-system**: ChatML models receive the placement in the
system turn and a bare `Text: …` user turn; Gemma keeps the placement in its single user turn. The
sweep restarts under v4 — the skip key includes the prompt version, so nothing from v3 is reused and no
file mixes versions.

Two model defects remain and are *not* prompt problems, so they are left to the verdict:
`translategemma-12b` corrupts `<b>` into `<b">` on row 25, and the 27B/35B replace the source `$` with
`€` on row 24 — the judge is right to call the latter critical, because changing the currency is a
factual error, not a detached symbol.

## Phase 0 — pre-flight (done)

1. `eval/judge_policy.json`: threshold 1 kept, `currency-detached` demoted to `major`, reasoning and an
   `agreed` date written into the file.
2. Host answers, all four tags installed, `/api/ps` empty (else refused).
3. Corpus assertions: 44 strings, every one carries `context`.
4. Cell universe printed and counted: 920, source language skipped, aliases included.
5. `--confirm=<datasetVersion>` gate on any run that spends GPU time.

## Phase 1 — the sweep (superseded by the two-worker design below)

`eval/scripts/translate_all_cells.js`, launched by `eval/scripts/run_translate_all.bat`:

- **Pilot pass first, then bulk**: `am`, `de`, `hi` × all four families, then family-major
  (9B → 12B → 27B → 35B) for the remaining 908 cells; one model load per batch, eviction and
  empty-`/api/ps` assertion at each boundary. Two extra model loads cost minutes; not knowing the heavy
  cost until hour nine costs the run.
- **Resumable to the cell**: skipped only when the array matches the corpus row for row (id and source
  text) *and* the meta names the same prompt version and model. Written whole via tmp+rename before any
  retry pass, so a crash cannot cost 44 calls.
- **Concurrency** 3 / 3 / 2 / 2 for 9B / 12B / 27B / 35B; 240 s per call; 3 attempts per string, then the
  cell aborts and is retried once at the end of the run.
- **No judge code path**: the judge is not imported, so the sweep cannot spend allowance.

**Measured, not estimated** (German pilot cells, v4):

| family | s/cell | s/string | cells | projected |
| --- | --- | --- | --- | --- |
| index-translate-9b | ~13 | 0.27–0.39 | 230 | ~50 min |
| translategemma-12b | ~15 | 0.34–0.55 | 230 | ~1 h |
| translategemma-27b | ~101 | 2.3–2.9 | 230 | ~6.4 h |
| index-translate-35b | ~110 | 2.5–2.7 | 230 | ~7 h |

Started 07:45, so completion is expected late evening rather than before dawn. Each family is usable as
soon as it finishes.

**Restart after an interruption:** `eval\scripts\run_translate_all.bat` — completed cells are skipped,
nothing is lost, and the summary records what was aborted.

## Phase 2 — analysis (written down, not asserted)

`eval/scripts/analyse_regen_run.js` → `eval/reports/regen-2026-11-30-analysis.md`:

- **Coverage** per family and language: complete / partial / missing; the 220 previously unmeasured cells
  called out separately as new data.
- **Context efficacy**: the row-8 probe (`Close`, proximity) beside the blind value, per family.
- **Deterministic integrity**: slot-issue counts by type per family, outliers listed by string.
- **Cross-family agreement**: where all four families produce the same rendering, and where they diverge.
- **Timing**: measured seconds/string per family, replacing every estimate in this file.

Then the delegated decision — *"judge for yourself if you want to continue"*. Judging starts only if
cells are complete in quantity and the slot-issue profile is not pathological; and **not** on the
strength of slot issues alone, because `verifySlots` is blind to the worst class (an English transcript,
a wrong language, a truncation).

## Phase 3 — judging (separate, paced, only if Phase 2 says go)

- `judge_cached_cells.js --judge=openai/gpt-6.2-sol --thinking=medium`, `--max-calls` sized to one Plus
  window (start 60), verdicts to `eval/runs/regen-2026-11-30/verdicts/`, usage appended to
  `eval/reports/judge_usage.jsonl`.
- Verdicts carry `prompt_version`, `defects`, `defect_counts`, `knockout_policy`, `tier_suggestion`,
  `language_confidence`, `evaluation_confidence`, `single_form_rows`.
- Order: the pilot triple first, then the rest; stop on three consecutive failures or budget exhaustion,
  always leaving a complete verdict file or none.

## Phase 4 — rebuild and verify (operator sign-off required)

Regenerate dataset + Kotlin from the new verdicts, then `verify_routing_contract.js`,
`audit_provenance.js`, `generate_dashboard.js`, the Kotlin suite and the routing snapshot test; produce a
tier-change report per language and family. Nothing is adopted in this night run.

## Cost model — measured

| item | value | source |
| --- | --- | --- |
| cells | 920 | dataset enumeration |
| generation calls | 40,480 | 920 × 44 |
| 9B | 0.27–0.39 s/string, ~13 s/cell | German pilot at 0.1; expected similar at 0.0 |
| 12B | 0.34–0.55 s/string, ~15 s/cell | German pilot, warm |
| 27B | 2.3–2.9 s/string, ~101 s/cell | German pilot, warm |
| 35B | 2.5–2.7 s/string, ~110 s/cell | German pilot, warm |
| projected total | ~15 h from 07:45 | per-family sums |
| judge calls in pilot | 13 | ~5 k tokens, $0.02 each nominal |
| full judging | 920 messages, ~4.6 M tokens | paced by Plus windows, not by the GPU |

## Two workers, one queue, two fronts

Both machines walk **the same 920-cell queue from opposite ends** and claim cells as they go. There is
no family ownership and no fixed quota, so the faster machine simply eats more and they meet in the
middle. The only assignment is direction: **this machine starts at the heavy end**, **the remote GPU
starts at the light end**, which satisfies "large models first" and "small models first" at once.

**Claim protocol.** A claim is an atomically created file
(`eval/runs/<run>/claims/<family>/<tag>.claim`) written with `O_EXCL`, which makes "create if absent"
a single syscall — the only synchronisation two independent processes need. A claim held by another
worker is skipped; a claim held by the *same* worker (a restart) or older than `claimTtlMinutes` (30)
is taken over, so a dead worker costs at most one cell per TTL, not the run.

Verified directly rather than by reading the code (`module.exports` exposes the claim functions):

| situation | expected | result |
| --- | --- | --- |
| first claim | true | true |
| second claim by the same worker (resume) | true | true |
| claim held by the other worker | false | false |
| claim older than the TTL | true (takeover) | true |
| after release | true | true |

**Dry run, both sides.** `--dry-run` prints host, model tag and concurrency per family, the direction,
how many cells are already complete, and projected hours from **that host's own measured timings** —
then exits without contacting the host, creating no directories and taking no claim.

**Evaluator dry run.** `--dry-run` prints per-family ready/existing/no-translation counts, the call
budget, planned calls, estimated tokens, nominal cost, and the first three cells it would judge — then
exits before any judge call, because judging is the only step that spends the ChatGPT allowance.

**Why this replaces the earlier design.** Static slices meant one machine owned a family and the other
waited; a disabled worker also produced a silent gap with two exit-0 successes. With one queue and two
fronts, a single worker alone still covers everything, and `check_run_coverage.js` compares the run
directory against the dataset's own 920 and exits 1 if anything is missing or stale.

**Overwrite guard.** A cell whose meta names a different model tag is reported as a conflict and left
alone — the local worker's `-opt` tags and the remote's base tags are the same weights and
byte-identical templates (verified by sha), but they are still two producers and one must not silently
overwrite the other.

## Review 2 corrections (applied)

A fresh subagent (no inherited context this time, so it could actually read the code) found a runtime
blocker and a protocol bug. Both were verified before being fixed:

- **Blocker — dead code from the superseded design.** A leftover per-family block after the live loop
  referenced `family` and `batch`, neither in scope. It ran on *every* normal exit, so the retry pass,
  final eviction and `writeSummary` never executed: no summary JSON, model left resident, exit 1.
  Deleted; the tail is now one path.
- **Protocol — the TTL measured claim age, not liveness.** A 27B cell on this box can exceed 30 minutes
  (`calls × 40 s`), so the peer would declare a live claim stale, take it, and both workers would
  translate the same cell. Two fixes: `renewClaim()` rewrites the claim after **every string**, and the
  **file mtime** is now the authority instead of the body's timestamp — both workers read the same
  filesystem, so mtime cannot be skewed by either machine's clock.
- **Same-worker takeover needed evidence.** A twin launch (`--worker=local` twice) used to steal its
  own in-flight cells instantly; takeover now requires the TTL, or a dead pid on the same host.
- **`process.exit` skips `finally`** — the claim is released explicitly before the circuit breaker
  exits. Claim errors (file lock, full disk) are caught and logged instead of aborting the sweep.
- **The two fronts are now asserted, not assumed.** Worker mode refuses to run unless (a) the peer
  lists the identical family order, (b) the peer walks from the opposite end, and (c) `--temperature`
  matches `workers.json`.
- **Peer accounting.** `cellsHeld` (a cell another worker owns right now) and `cellsPeerDone` (a cell it
  already produced under a different tag of the same base model) are counted, exported in the summary
  and shown live. Previously a healthy run finished with ~450 unexplained cells.
- **`-opt` is not a conflict.** Conflicts are compared on the canonical tag (`...-opt` stripped), so a
  cell the other front produced counts as peer-complete rather than as a data-integrity failure.
- **Dry run writes nothing.** `log()` and the stdout tee are disabled while `--dry-run` is set, and
  `ensureDirs()` runs only after every gate — a dry run no longer leaves a log or an empty run directory.
- **Coverage checker derived, not hardcoded.** Family set comes from the dataset; a zero denominator is
  an error instead of a false COMPLETE; `source_text` is verified row by row; and a cell produced at the
  wrong **temperature** (the axis that quarantined the first arm) or the wrong prompt version fails.
- **Retry pass obeys the protocol**: it claims, re-checks for a peer's write, and groups by family so no
  model swap happens without an eviction.

Claim semantics re-tested after the change — all pass: live claim by another worker → not taken; fresh
claim by the same worker (twin) → not taken; dead holder with both clocks old → taken; forward-skewed
body with old mtime → taken; after release → claimable.

## Non-negotiables (AGENTS.md)

- One string per generation call; temperature `0.1` fixed, `top_p 0.9`, `num_predict 256`.
- One model family in VRAM at a time; `/api/ps` verified empty between batches and at the end.
- Long runs in a visible console (`run_translate_all.bat`), auto-closing, every complete console line
  teed to `eval/reports/translate_all_<runId>.log`.
- No polling loops. Work is chunked per family and resumable per cell, so supervision is a log read.

## Risks

- **A worker dies mid-cell** → its claim expires after `claimTtlMinutes` (30) and the other worker takes
  the cell over; the cost is one cell per TTL, not the run.
- **Heavy families spill to CPU** → 240 s per call, per-family concurrency (3 / 3 / 2 / 3 remote, 1 local).
- **A truncated translation file** → impossible by construction (tmp+rename); `.tmp` leftovers are counted,
  not silently ignored.
- **A cell translated by two model tags** → reported as a conflict and left untouched, never overwritten.
- **A worker disabled or crashed** → `check_run_coverage.js` compares the run directory with the dataset's
  920 and exits 1, so a gap cannot hide behind a successful worker.
- **Prompt drift** → prompt version and prompt-builder hash recorded in every cell's meta.

## Open decision left to the operator

Adoption: which table ships. Phase 4 produces the numbers.