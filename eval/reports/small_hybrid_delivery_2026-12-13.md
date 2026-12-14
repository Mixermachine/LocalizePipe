# SMALL_HYBRID — delivery readiness statement (2026-12-13)

**This document does not establish that SMALL_HYBRID is deliverable.** It states exactly what is known, what is not,
and the three decisions that stand between the two. Plan: `eval/plans/2026-12-13-small-hybrid-coverage.md`.
Scope: `translategemma-12b` + `index-translate-9b`, 270 non-source targets, 540 cells, canonical instrument
`ec907e04beca07b5` (`openai/gpt-6.2-sol`, thinking `medium`, declared in `eval/judge_instrument_declaration.json`).

## 1. The evidence is far thinner than the verdict count suggests

| state | cells |
|---|---|
| SETTLED_SCORED (two agreeing verdicts, same bytes) | 10 |
| SETTLED_REFUSED (two agreeing refusals, same bytes) | 4 |
| INDETERMINATE (split survived a third judgement) | 1 |
| SINGLE (one verdict on the representative bytes) | 374 |
| CONFLICT (verdicts disagree, no third draw yet) | 2 |
| NONCANON_ONLY (evidence exists, older instrument) | 144 |
| NOTHING | 5 |

2,891 v3 verdicts exist. **14 cells meet the standard the plan set.** Almost the entire table rests on single draws or
on an instrument that is not the current one.

## 2. The judge is not stable on identical input — measured, not inferred

Five cells were generated **tonight** at the reference profile (`-opt` tags, `options` provably recorded, temperature 0)
and judged twice over the same `translation_sha256`:

| cell | draw 1 | draw 2 | outcome |
|---|---|---|---|
| `lu` | scored | scored | settled |
| `tw` | scored | scored | settled |
| `za` | scored | scored | settled |
| `iu-Cans` | `language_failure` | scored | **flipped** |
| `sc` | scored | `language_failure` | **flipped** |

**Flip rate 2 in 5 (40 %) on the cleanest sample available.** This is not stale decoding, not unrecorded options, not an
older instrument: it is the judge. Earliest evidence was a 284-point harm swing on identical bytes; the same effect now
appears in status, on fresh cells.

**Consequence:** the settlement estimate of **674 calls is a floor**. At a 40 % flip rate a large share of second draws
need a third, and some end `INDETERMINATE` by rule. "Well evaluated" cannot be bought by judging volume until the flip
rate is bounded.

## 3. What the mapping question actually turned on

Four variants were built and compared rather than chosen (`eval/reports/tier_mapping_diff_2026-12-13.md`):

| variant | up | down | unchanged | no v3 evidence |
|---|---|---|---|---|
| naive × any-veto | 68 | 54 | 81 | 67 |
| naive × language-failure-only | **160** | **1** | 42 | 67 |
| quantile × any-veto | 65 | 54 | 84 | 67 |
| quantile × language-failure-only | 69 | 47 | 87 | 67 |

The score barely matters: naive and quantile differ by ~4.5 points of median score and move nearly the same number of
languages (68/54 vs 65/54). **The knockout decides.** A naïve score with a lenient knockout promotes 160 and demotes 1 —
that is not a policy. **Decision D is therefore a decision about the knockout.**

## 4. RED is already implemented; what is missing is intent

RED = 119 languages = **73 red-floor + 38 unmeasured-family + 8 capped-by-heavy**, plus **57 unmeasurable**. Runtime
behaviour already exists in code, contrary to an earlier draft of this work:

- below-bar language → `RowStatus.ERROR` unless *"Allow translating below-bar languages"* (`LocalAiTranslationService`);
- unmeasured → best-effort fallback;
- the router never refuses (`ModelRouting.effectiveModel` ranks NOT_RECOMMENDED at 0 and still resolves).

Undefined, and recorded as pending operator decisions (`red-38-partial`, `red-57-unmeasurable`, `red-8-capped`):
whether a language is refused in small hybrid because a **heavy** family it never selects is unmeasured; what the 57
unmeasurable languages should do; and whether the 8 capped languages should be refused when extended hybrid could serve
them.

## 5. Provenance

- **Model identity:** tag-level, by operator decision. `modelDigest` is absent from 3,609/3,609 metas including `-opt`,
  so no historical cell carries a model identity. A re-pull or a Modelfile edit invalidates every claim in this table and
  nothing would notice; `check_v3_source.js` and the instrument declaration cover the instrument, not the weights.
- **Decoding:** `options` are unrecorded on 3,609-file scale; the six cells with no provable options were re-measured
  (Phase 6), and `ms-Arab` could not be generated (24/44 rows at `num_predict 512` with a 29-word directive).
- **Directive identity:** strict — a cell measured under superseded steering text cannot supply a status. 238 cell/tag
  pairs are on the current directive, 1 on a stale one, 91 with no recorded directive hash.

## 6. What is ready and what is not

**Ready:** the instrument is pinned and declared; v3 is a registered exporter source that cannot leak into the shipping
artifact (`check_v3_source.js`, injection-proven); the tier rule has one implementation shared by exporter and checker
(exporter output byte-identical); the settlement driver works and has re-judged identical bytes end to end; coverage
exclusions are declared and the checker passes.

**Not ready — three decisions, no further measurement can substitute for them:**

1. **D — the mapping and, decisively, the knockout.**
2. **The settlement ceiling** — ≥674 calls, multi-hour, visible console, shaped by the 40 % flip rate.
3. **`ms-Arab`** — unmeasurable at the reference profile under its current directive; a profile or directive decision.

**Recommendation.** Do not ship SMALL_HYBRID on this evidence. Not because the languages fail — most measured cells
are fine — but because the instrument cannot yet distinguish a settled cell from a lucky draw for 374 of 540, and the
mapping that would convert what *is* known into a tier has not been chosen. The gap is bookkeeping and instability, not
capability, and it is closer to closed than it was: the bridge exists, it is tested, and it is off by default.
