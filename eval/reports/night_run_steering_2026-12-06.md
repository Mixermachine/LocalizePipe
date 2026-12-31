# Steering program — overnight run, 2026-12-05 22:00 → 2026-12-06 06:30

Everything below was produced without operator input. Two rounds were measured, judged and decided; the
instrument was reviewed four times (DeepSeek `v4.1-flash:high` and Kimi `k3.1-pro:low`, sequentially, with fixes
between), and every code change is covered by a test that shows the rule saying **no**.

## What was measured

| round | arms | targets | families | cells | strings | model work |
|---|---|---|---|---|---|---|
| `phase2a` | A0 (current text, 7 of 8 have none), A1 (script/language, 22–29 words) | 8 | 12b + 27b | 32 | 1,408 | 12b on GPU, 27b on CPU after a VRAM refusal |
| `phase2b` | + A2 (script + terminology, 30–40 words) | 8 | 12b + 27b | 48 | 2,112 | A0/A1 carried from phase2a, never re-translated |
| `phase2c` | A45 / A60 (same axis at 45 and 60 words) | 8 | 12b | 32 measured (+16 carried) | 1,408 | ladder on the family with a measured floor |
| `phase2d` | A3 (script + completeness) | 8 | 12b | 32 measured (+16 carried) | 1,408 | the last unmeasured axis |
| `phase2e` | A3 on `de`/`fr` (positive control) | 2 | 12b | 4 | 176 | distinguishes capability from instrument |

Rotation: `index-translate:9b`, `translategemma:12b`, `translategemma:27b`, `index-translate:35b` are one family
each; the 27b run recorded `gpu_fallback: true` because 17 GB would not fit in Vulkan memory and the harness
retried with `num_gpu=0`. That is provenance, not a separate population, and it feeds no ranking or colour.

## Decisions

Both decisions exist and are internally consistent; **neither accepts anything.**

```
phase2a  16 planned comparisons, 0 accepted, holmN 48 (32 unmeasured padded with p = 1)
phase2b  32 planned comparisons, 0 accepted, complete (no invalid comparison; 27b floor weak, as recorded)
```

Noise floors, measured from two judgements of identical bytes: **12b 6.4–7.6 rows** (5 pairs). The 27b floor rests
on **one** paired cell, so it is marked `floorMeasured: false` and cannot support an acceptance at all.

## The length ladder (phase2c) — extra words do not pay

Third round: `A45` and `A60` are the same script/language axis as `A1`, extended to 45 and 60 words, measured on
`translategemma-12b` only (the one family with a measured floor: 5 pairs, 17/220 rows flip = 7.7 %, floor 6.8).
Baseline and `A1` were carried, never re-translated.

| target | baseline | A1 (~30 w) | A45 | A60 |
|---|---|---|---|---|
| bjn-Arab | 40 | **30** | 41 | 42 |
| bm-Nkoo | 35 | **28** | 32 | 32 |
| ho | 20 | 18 | 36 | 18 |
| hoc-Wara | 44 | **36** | 41 | 40 |
| kg | 31 | **20** | 22 | 21 |
| ks-Deva | 42 | **36** | 39 | 37 |
| sa | 28 | **14** | 18 | 17 |
| sd-Deva | 24 | 36 | 33 | **25** |

Judge-critical rows, lower is better. **Every longer rung is equal or worse than the ~30-word arm**, and several are
worse than the *baseline* (`bjn-Arab` 41/42 against 40; `ho` 36 at 45 words against 20). The one exception is
`sd-Deva`, where 60 words recovers to 25 — but that language's own text was shortened in `A1`, so the rung is
restoring length it never lost.

Conclusion: **length is not the binding constraint**. Extra words must beat the shorter rung by more than the
6.8-row floor, and none did — so no rung is promoted, and the ladder terminates here rather than being re-run with
more words. The remaining blockers in every round are `omission`/`untranslated` rising and cleanup landing in
*major* rather than clean rows, which is a mechanism question (a structural/completeness arm), not a length
question.

## The structural arm (phase2d) — the best arm, still refused

`A3` (script axis + completeness directive) on `translategemma-12b`, floor 6.8 rows (5 pairs, 7.7 %):

| target | baseline | A1 | A3 |
|---|---|---|---|
| `ho` | 20 | 18 | **9** |
| `kg` | 31 | 20 | **16** |
| `sa` | 28 | 14 | **13** |
| `bjn-Arab` | 40 | 30 | 33 |

Best numbers of the programme on `ho` and `kg`, and still rejected — for three reasons that repeat across every
axis: the arm's targeted code (`omission`) did not move (untranslated did), clean rows (`ok + minor`) rose 0 → 3
against 11 lost criticals because the rest became **major**, and omission/untranslated totals rose.

## Positive control (phase2e) — the gates are not the problem

`de` and `fr`, same structural arm, same instrument, same rule:

| target | baseline J | candidate J | drop | floor |
|---|---|---|---|---|
| `de` | 3 | 2 | 1 | 5.0 |
| `fr` | 1 | 1 | 0 | 5.0 |

Floor on these cells: **1.1 %** self-flip (1 of 88 rows), 2 pairs. The instrument reports near-clean cells for
well-served languages and refuses to claim a win it cannot measure — a 50 % drop of three criticals is 1.5 rows,
below the 5-row floor.

So the cohort's failures are real and specific: with 20–44 critical rows to work with, the arms moved defects
around instead of removing them. The instrument is sane; the steering sentence is not the lever for these eight
languages. Next: routing, or row identity for failed cells (§7c-B).

## Why nothing was accepted — priced, not asserted

Before treating the cleanliness clause as the blocker, it was priced across all 88 comparisons: recompute every
gate with major defects credited at 0 %, 50 % and 100 %.

**Nothing would pass under any weight, none fails only the priced clause, and the closest four fail two independent
gates** — `ho` (phase2b A2) on secondaries and omission totals, and `sa` three times on significance plus
secondaries.

```
significant 84 · dropHalf 77 · compensation 76 · codeTotalsNotUp 74
secondaryCodesDoNotRise 67 · aboveFloor 45 · targetedFalls 32 · floorMeasured 24
```

The binding constraint is effect size under multiplicity: no arm reaches a 50 % drop that survives Holm across the
declared family of 48. The cleanliness clause is one symptom, not the cause.

## The lever that survives: routing (measured, instrument-pure)

From the same verdicts, no new spend. Three corrections were needed first — one instrument per comparison (91
languages mix two hashes and are excluded), the bound measured against the deployed default rather than the worst
family, and a held-out check whose exclusions are enumerated.

| figure | value |
|---|---|
| instrument-pure languages with a 12b cell | 137 of 230 |
| upper bound on removed criticals vs default | **36.6 %** |
| held-out fold 1 (even→odd): scored · excluded · routed | 129 · 8 · 75 |
| fold 1: better · worse · tied · sign test | 53 · 6 · 16 · p ≈ 1.8 × 10⁻¹⁰ |
| net criticals removed on the scored half | **+176** |
| exact sign test | 53 vs 6, p ≈ 1.8 × 10⁻¹⁰ |
| fold 2 (odd→even): routed · better · worse · tied | 50 · 42 · 3 · 5 |
| fold 2: net · sign test | **+166** · 42 vs 3, p ≈ 8.7 × 10⁻¹⁰ |
| joint over each language's full 44 rows | **1.33 criticals per language** |
| fold agreement | 85 routed by either · 40 by both · same family in 70/129 |

An **estimate, not an achieved result**: each fold scores 22 of the 44 rows and the joint figure averages the two
halves. The direction is unambiguous (both folds, p ≈ 10⁻¹⁰); the per-language choices are not — 40 of 85 routed
languages are routed by both folds and the same family is chosen in 70 of 129, so the table itself is not shippable.

Guarded by `check_routing_opportunity.js` (15/15) and mutation-tested by `mutate_routing_checks.js` (29/29 caught). Five
review rounds were needed, and each found the same defect in a new place: the checks were asking the artefact to
confirm itself. Fold decisions, fold counts, joint agreement figures, rendered table cells, rendered p-values and the
cohort sets are now rebuilt from `verdicts_v3` or parsed out of the markdown, and the percentage guard is
statement-form rather than a phrase list. A corpus where every cell fails was claimed to pass and did not: a reviewer measured 13/15 (null bound compared
against NaN, narrative reconciled against a non-reference run). Both are fixed and both degenerate shapes now pass
15/15. A corpus where every cell fails passes with a null bound instead
of dividing by zero.

## Blocklist (implemented, per model × language)

Operator rule: stop spending GPU time on a (model, language) pair that has repeatedly produced no usable output. Kimi
k3.1-pro:medium reviewed the design and corrected three things that would have made it wrong: verdict-directory counts
inflated 7 real generations into "17 failures"; `ok = 0` without an abstention bound treats a judge declining as a model
failure; and a bare count would have blocked `ho` and `kg`, which each produced usable rows elsewhere.

Final policy — three blocked pairs, each with at least four cited generations and **no generation ever producing a
usable row**: `12b × bm-Nkoo` (7), `27b × bm-Nkoo` (4), `12b × hoc-Wara` (7). Everything else is watch-only.

Enforced in planning (`translate_all_cells.js`) before claims, retries and `--limit`, with the skip logged as
`3 cells, 132 calls avoided`; coverage reports scientific and scheduling coverage separately so a blocked cell is never
counted complete. `check_translation_blocklist.js` **14/14**.

## What the numbers say

**The script/language directive works, and it moves the defect rather than removing it.** Judge-critical rows:

| target | 12b A1 | 27b A1 | note |
|---|---|---|---|
| `sa` | 28 → 14 | 37 → 7 | wrong_language 23 → 1 on 12b; meaning 6 → 11 |
| `kg` | 31 → 20 | 31 → 17 | wrong_language 26 → 1; meaning 9 → 12, omission 3 → 6 |
| `ho` | 20 → 18 | 42 → 33 | A2 improves it to 26 → 13 |
| `hoc-Wara` | 44 → 36 | 41 → 13 | baseline failed outright on 27b |
| `bm-Nkoo` | 35 → 28 | 44 → 43 | nothing moved on 27b |
| `sd-Deva` | 24 → 36 | 44 → 44 | **worse**: replacing its 38-word text with 23 words hurt; A2 restores 25 → 21 |

Three gates block every candidate, and they are the interesting result:

1. **`secondaryCodesDoNotRise`** — the wrong-language win is paid for in `meaning`, `omission` and `grammar`.
2. **`abstentionAndCompensationBothBounds`** — clean rows (`ok + minor`) do not rise by the criticals lost, because
   the rows become **major**. `27b/sa`: 37 critical → 6, with majors absorbing much of the difference.
3. **`codeTotalsNotUp`** — `omission + untranslated` rises in total for most targets.

**27b is largely unusable for this cohort**: seven of eight targets fail outright, so their rows cannot be paired
and their (dramatic) improvements are *unmeasurable* rather than unaccepted.

## Instrument work done tonight

- Replicate identity in the judge (`attemptKey`, resume, verdict field) so a second judgement of the same bytes is
  a different, resumable thing.
- `lib/cell_shape.js`: one completeness predicate shared by the runner and the stager — empty answers and foreign
  rows are refused everywhere rather than only in one place.
- Staging refuses incomplete cells and differing bytes; provenance (model, axis, words, directive sha, GPU
  fallback, `carried_from`) travels with every tree.
- Acceptance as code: J from `veto_source`, dual bound for deterministic-only rows, row-paired exact McNemar,
  Holm over the **declared** family with p = 1 padding, one arm per target per round, independent recomputation
  before anything is written, `provisional` when a family is unmeasured.
- Reports bind to the decision's own arms file and hash; unavailable codes print `n/a`, never `0`.

## Decisions this run cannot make (plan §7c)

- **Should a critical→major transfer count as improvement?** The strict rule (`ok + minor`) makes catastrophically
  failing languages unpromotable in principle; the permissive rule lets a candidate convert every critical into a
  major and call it compensation.
- **Should `language_failure` cells carry row identity?** Without it, the biggest improvements are unmeasurable.
  Fixing it means a new instrument id and re-judging.

## Cost and state

Judge ledger for the night: **307 entries, $8.96 nominal** at $0.0292/call. Translation was local and free.

Nothing is running. No steering entry was changed, no `src/` file was touched, and the four-LLM rule still stands
between any future candidate and a shipped change.
