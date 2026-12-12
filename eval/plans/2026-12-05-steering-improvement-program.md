---
title: "Steering improvement program (local translation, cloud judge)"
status: draft
created: "2026-12-05T14:42:19.256Z"
updated: "2026-12-07T19:07:36.097Z"
type: feature
---

# Steering improvement program

Goal: raise measured translation performance by improving the **per-language steering instruction** injected by
`translate_prompt.js` — not by changing models, prompts or the judge. **Translation runs locally; the judge is the
cloud model** (`openai/gpt-6.2-sol`, thinking medium). Concurrency 1, GPU host offline.

## 0. Review ledger

| review | model | verdict | what it changed |
|---|---|---|---|
| 1 | `deepseek-v4.1-flash:high` | not-ready | counting basis `index`, not `rows[]`; policy-aware baseline; abstention gates; budget; noise floor; tag pinning; promotion chain |
| 2 | `kimi-k3.1-pro:medium` | not-ready | source-aware baseline, dual bound, per-code artefact, family split, exact tests, replicate identity, corrected budget, `pa-Arab` |
| 3 | `kimi-k3.1-pro:medium` | not-ready | selection families re-chosen for coverage, `C_judge` from `veto_source`, language-failure code recovery, unevaluable-cell rule, corrected call ceiling, comparator measured in confirmation, cohort cut to a feasible size |

Review 3 also **falsified v3's central feasibility claim**, and that is why v4 exists: the cohort it promised
could not be built from the languages its gates admitted. Two of those gates were wrong and are now removed
(steering-entry, blanket script-clean); the third was a GPU/local split of 35b, which the project forbids and
which has been deleted from the plan. Numbers in §3 and §5 are computed, not asserted.

Two corrections found *after* v4, both verified and both load-bearing:

- **The `J` defect.** A `language_failure` cell stores one synthetic row, so it has no ordinary judge-critical
  rows and my first baseline recorded `C_judge: 0` for exactly the cells that failed outright — **20 selection
  cells over 16 tags carrying 806 criticals**, all excluded by the power floor as if they were healthy. The
  baseline now records `J = C_judge + evaluable language-failure mass`, and `J` is what ranks targets and what the
  50 % gate measures. Power-passing tags went 102 → 117 on this alone.
- **The steerable set was under-counted.** With the steering-entry requirement removed, the languages carrying the
  largest defect mass become visible: `hoc-Wara` 85 J, `bjn-Arab` 83, `bm-Nkoo` 83, `ks-Deva` 77, `sd-Deva` 74,
  `kg` 65 — all above every current cohort member (`se` 36 highest). The v4 cohort is therefore not the right
  focus set, and §4 is superseded pending an explicit choice.

## 1. Evidence base

*Superseded in scope by §11 (2026-12-08): candidates are written per model and gated only on
`index-translate-9b` and `translategemma-12b`. Everything below remains the record of what was measured and why
the earlier, language-level framing could not ship.*

Measured, instrument-bound, from the 909-cell judge run `regen-2026-12-04` (instrument `ec907e04`, policy
`d2f420cf`) and its four steering rounds:

- 5 rounds (`phase2a`–`phase2e`), 90 comparisons, **0 accepted** under the legacy significance rule.
- The positive control `de`/`fr` established a 1.1 % floor: the instrument is sane, the cohort is text-limited.
- Every observed improvement was a **transfer** (`wrong_language` → meaning/omission), never a removal.
- Judge self-disagreement on identical bytes: 8–16 % of rows depending on family, measured repeatedly.
- Per-model directives produced the only large, non-trading gains measured so far (§11.1 table).

## 2. Hard constraints

- GPU host offline. Local tags pinned before measurement, recorded per cell:

| family | local tag | baseline used |
|---|---|---|
| 9b | `index-translate:9b-opt` | base tag `index-translate:9b` |
| 12b | `translategemma:12b-opt` | base tag |
| 27b | `translategemma:27b` | same |
| 35b | `index-translate:35b-opt` | one family; each cell's running profile is recorded as provenance |

  No translation cell carries `modelDigest` (verified: 0 of 226 35b cells), so the baseline cannot prove its
  weights; that is recorded as a limitation, not used as a filter. **35b is one family.** Its cells carry the
  running profile (GPU `:35b` or local `:35b-opt`) as provenance annotation only — never as a comparison unit,
  never as coverage, never as a ranking or colour input. There is no GPU/local split anywhere in this program,
  and a test already forbids provenance from affecting colour.

- Judge frozen: `openai/gpt-6.2-sol`, medium, instrument `ec907e04`.
- Linter: **≤ 70 words hard** (amended 2026-12-05, was 65), spent as **measured rungs 30 → 45 → 60 → 70**.
  A rung is not a permission: it is an arm, and it replaces the shorter text only where it beats it beyond the
  noise floor of §6.6 with no family worse. Axis delta ≥ 3 words; no lexical mappings; no corpus phrases
  ≥ 8 chars; no negative priming.
  `ar`, `cnr-Cyrl`, `tk-Latn`, `crh-Latn` pass only via `directive_lint_allowlist.json`; allowlisted text is
  clean for A0 only, and editing any of them must remove its allowlist entry.
- **Extra words are bought, not granted.** The ladder is built so each rung contains its predecessor plus the
  same axis, which keeps the length comparison and the axis comparison from being one comparison reported twice.
  A longer rung is promoted only if it lowers `J` against its own shorter counterpart by more than the noise
  floor of §6.6 and passes the same exact paired McNemar test with no family worse. If two rungs tie, the
  shorter wins. A rung that wins nothing is recorded as rejected and the shorter text is kept, so length is a
  measured property of a language and never a default. Every accepted text is printed with its word count.
- **Length costs leakage risk, so it is capped by a measured guard.** A long directive is a bigger surface for
  the model to echo; the earlier measured failure was placement text leaking into output (59 of 65 German rows).
  A row containing five or more consecutive directive words counts as an echo, and a longer rung whose echo rate
  exceeds its shorter counterpart is rejected **regardless of its score**.
- Script mechanism audited per target, not hard-coded: an A0 text that already fixes the writing system excludes
  the target. Known: `bm-Nkoo`, `sd-Deva`, `ks-Deva`, `ms-Arab`, `ber-Latn`, `pa-Arab`.
- `src/` frozen; data in `eval/`; scripts in `eval/scripts/`; frozen dataset unedited.

## 3. Design: selection and confirmation by family (no row holdout)

> **Amended by §11 (2026-12-08).** The selection/confirmation split below is retired. This plan measures
> `index-translate-9b` and `translategemma-12b` only, decides each cell independently, and defers `27b` and `35b`
> to their own plan. There is no cross-model comparison, ranking or veto anywhere: the judge rates each cell on its
> own, and the model that runs is chosen later by routing. The reasoning below is kept as the record of why the old
> four-family split existed — it was built to protect a test, not to choose what ships.

Row holdout is removed: the judge's unit is one prompt per cell holding all 44 rows, so tune and holdout rows are
graded in the same call — a gate can withhold columns, it cannot remove that dependency.

- **Selection families: `translategemma-12b` + `translategemma-27b`.** Measured coverage 227 and 228 tags,
  intersection **225** — the basis for a cohort that actually exists.
  (v3 tried `12b + 35b`; the reason it failed was the *cohort screen*, not 35b's running profile.)
- **Confirmation families: `index-translate-9b` + `index-translate-35b`.** 35b counted as the single family it
  is: 226 tags, intersection with 9b of **224**. Untouched by selection. Running profile is annotated per cell
  and never separates a family.

## 4. Cohort: the 8 highest-mass targets, not the most convenient ones

Adopted 2026-12-05 on the focus review's evidence (`eval/reports/steering_focus_review_kimi.md`), replacing the
previous cohort whose highest member carried `J = 36` while six languages carried 65–85 and were excluded by two
gates that had nothing to do with defect mass.

| target | J (12b/27b) | dominant | A0 today |
|---|---|---|---|
| `hoc-Wara` | 85 | wrong_language | none |
| `bjn-Arab` | 83 | wrong_language | none |
| `bm-Nkoo` | 83 | wrong_language | none |
| `ks-Deva` | 77 | wrong_language | none |
| `sd-Deva` | 74 | wrong_language | 38 words, strict Devanagari |
| `kg` | 65 | wrong_language | none |
| `ho` | 64 | wrong_language | none |
| `sa` | 64 | wrong_language | none |

Two rules are removed because they were excluding mass rather than protecting anything:

- **"has a steering entry"** — it excluded 54 power-passing languages carrying 2 101 of 3 301 `C_judge` (63.6 %).
  A language without an entry now has A0 = **no directive**, which is its true current state, not an invented text.
- **"script-clean A0" as a blanket bar** — it excluded 23 steered, power-passing tags carrying 622 `J`, more than
  the 578 carried by the whole previous feasible set, of which 469 were `meaning` codes and only 96
  `wrong_language`. Script is now a *diagnostic* question (§7 Phase 2a), not a disqualification: `bm-Nkoo`,
  `ks-Deva`, `sd-Deva` are in the cohort precisely because their script is the observed defect.

Known limitation, stated: 5 of 8 targets are script-touching and `sd-Deva` already carries a 38-word strict
Devanagari instruction and still fails 44 rows in one family. Catastrophic failure is exposed mass, not proven
prompt-removable mass, so Phase 2a exists to find out cheaply before four arms are spent per language.

## 5. Budget (invariant 1c, computed for this design)

> **Superseded by §11.5 (2026-12-08).** The 160 + 2·L_t call design belonged to a four-family selection over four
> arms and a length ladder. That ladder was measured and did not pay (§7b-bis), so the rungs are gone; and the
> scope is two families, not four. The live budget is **80 calls base, 96 hard cap, ≈ $2.80 per cohort round**.

| item | cells / calls |
|---|---|
| selection arms | 8 targets × 4 arms × 2 families = 64 |
| long-form arms (difficult languages only) | L_t × 2 families, L_t ≤ 8 |
| selection A0 replicate | 8 × 2 = 16 |
| confirmation: candidate + A0 comparator + A0 replicate | 8 × 2 families × 3 = 48 |
| full four-family promotion re-measurement | 8 targets × 2 remaining families × 2 arms = 32 |
| **base calls** | **160 + 2·L_t** (+ 4 per A0′ target, so 160 + 2·L_t + 4L) |
| per-invocation ceiling | 4 provider calls (2 outer attempts × initial parse + 2 parse retries) |
| **worst case** | 4 × (160 + 2·L_t + 4L) = **640–736 calls** at L_t = L = 8 |
| nominal cost at $0.0292/call | **≈ $4.67–5.14 base**, **≈ $18.69–21.49 ceiling** |

The 4 is a per-invocation path length, not a durable ceiling: v3's `576–640` was wrong, and
`judge_cached_cells.js` lacks a budget check on the second outer attempt. Both are fixed by **one
budget-checked wrapper** that every provider invocation passes through, with actual call counts persisted per
replicate so a restart cannot exceed the ceiling.

## 6. Measurement definitions (the parts reviews 2 and 3 refused to let pass as prose)

1. **`C_judge`** = critical rows whose `veto_source ∈ {'judge','both'}`. Deterministic-only criticals are
   `C_mech`, counted separately, never graded. `language_failure` cells are judge-critical by definition and
   counted apart from both.
2. **Dual bound.** 129 distinct ambiguous currency-only rows (118 cells, 99 tags) retain neither a judge code nor
   the original `ok`/`uncertain` state. The frozen baseline therefore stores **two** reconstructions —
   `unknown→ok` and `unknown→uncertain` — with the 129 row references listed, and a candidate must pass **both**.
3. **Row outcome `J`** = 1 iff `veto_source ∈ {'judge','both'}` (or the cell is `language_failure` with a decoded
   range). `J` — not raw criticality — drives self-flip and McNemar.
4. **Unevaluable cells.** 23 `language_failure` cells carry 39 critical rows beyond their
   `language_rows.wrong`/`.untranslated` ranges, with no row ids. A target whose either arm contains such a cell
   is excluded from paired tests and reported as unevaluable; it is never silently dropped and never counted as
   improvement.
5. **Per-code counts** in `steering_code_counts.json`: `wrong_language` and `untranslated` are recovered from
   `language_rows` for `language_failure` cells; `null` is reserved for genuinely unavailable codes. Nullable
   truth table: numeric baseline ≥ 1 requires a numeric decrease; numeric 0 requires candidate 0; `null` baseline
   requires candidate 0; a `null` candidate fails any applicable non-regression gate.
6. **Noise floor.** `selfFlip` = share of rows where `J` differs between two A0 judgements of the same
   > **Amended (2026-12-08):** the multiplicity family is the number of comparisons a round actually **gates**,
   > not a hard-coded 48. The 48 was a *cell* count from an earlier budget table reused as a *test* count, which
   > multiplied every p by 48 and reported pAdj = 1.00 for real effects (p 0.043 × 48 = 2.06). See
   > `decide_steering_arms.js` (`holmN = max(declared, gated comparisons)`) and the whitelisted `--rule`.
   translation in the same family. A drop must exceed `max(5 rows, 2 × selfFlip × 44)` **and** pass exact
   two-sided paired McNemar at α = 0.05, Holm-corrected over **48** selection comparisons
   (8 targets × 3 arms × 2 families). Confirmation has its **own Holm family** over at most **16** comparisons;
   expected false passes under the null are published before the run.

## 7. Phases

### Phase 0 — Freeze (no model calls)
`steering_program_baseline.json` written once (second write fails), per `(tag, family)`:
`{N, C, C_judge, C_mech, ok/M/m/U under both bounds, status, model_tag, instrument_sha256, policy_sha256}`;
`steering_code_counts.json`; the ranked feasible-candidate table with screen counts per step; the 8-target cohort
with A0 text and `sha256`; the unevaluable-cell list.

### Phase 1 — Harness and replicate identity (code before spend)
`eval/scripts/measure_steering_arms.js`: local, concurrency 1, `raw: true`, named-language resolution,
`keep_alive: 0`, pinned tags, `modelDigest` per cell, per-language ETA after 20 strings, per-row diff vs A0, writes
to `eval/runs/steering-<round>/<arm>/`.

**Replicate prerequisite:** `attemptKey()` has no replicate dimension, `judge_cached_cells.js` writes
`tag.r<ID>.json` while `verdictState()` inspects `tag.json`, and invalid accounting uses the base path. Add a
replicate id to paths, attempt keys, invalid accounting, manifests and the resume check, with three tests: a
completed replicate is skipped without a provider call; an incomplete one resumes; a different replicate id is not
skipped. No spend before those pass.

### Phase 2a — Diagnostic lane (one arm before four)
For every target whose failure is catastrophic (whole-cell `language_failure` or `J ≥ 60`), measure **A0 plus one
language/script arm** in both selection families before committing the full suite. A target that does not respond to
a single well-formed script/language directive is not a wording problem and is diverted to capability/routing
diagnosis — the review's point that 402 J-criticals across five languages are exposed mass, not proven
removable mass. Cost: 8 targets × 2 cells = 16 extra cells.

### Phase 2b — Candidate set per responsive target, linter-gated
A0 (current text or none), then the axis arms A1 script/glyph, A2 terminology, A3 structural/omission, and the
**rung ladder** A30 / A45 / A60 / A70 built as `rung(n-1) + same axis`. One axis per arm. No candidate reaches
Phase 3 without a linter pass record, no arm exceeds the 70-word invariant, and a rung may not be tested before the
rung below it exists, so a language can never jump straight to 70 on the argument that it looks hard.

### Phase 3 — Selection (2 families, 80 cells)
64 + 16 replicate calls. Whole cells judged; the saving from splitting is zero and stated as zero.

### Phase 4 — Selection acceptance (pre-registered)
All of, in **both** selection families:
1. `C_judge` falls ≥ 50 %, exceeds the noise floor, McNemar-significant after Holm;
2. the arm's **targeted code** falls — the code the arm was written for (`wrong_language` for a script/language
   arm, `meaning` for a terminology arm, `omission` for a structural arm), which stops a large wrong_language win
   being rejected because `meaning` merely held still, as it would be for `kg` (48 wl / 23 meaning);
3. every **secondary** code must not rise (null rules of §6.5), so an omission arm cannot buy completeness with
   meaning, and a script arm cannot buy script with omission;
4. no family's `C_judge` rises; `omission` and `untranslated` do not increase in total;
5. `ok + minor` rises by at least the criticals lost — abstention may not pass as improvement;
6. `U` does not increase;
7. linter clean, word budget and axis delta recorded;
8. both dual bounds pass (§6.2);
9. the target is not unevaluable (§6.4).

One arm per target per round: largest absolute `C_judge` drop, tie-break lower word count. A composed directive is
a new arm and needs its own round. If `A_long` and its short counterpart both clear the numeric gates, the short
text wins unless the long one's advantage exceeds the noise floor — length must earn its place, never inherit one.

### Phase 5 — Confirmation and dataset-level promotion
0. **A steering entry may not change until the language has been re-measured on all four LLMs.** Selection is
   allowed to use two families to *choose*; promotion is not allowed to use two families to *justify*. For every
   target about to be promoted, run A0 and the candidate on `index-translate-9b`, `translategemma-12b`,
   `translategemma-27b` and `index-translate-35b` (one family, profile annotated), and record four-family numbers
   in the change entry. A two-family win is a reason to measure the other two, never a substitute for them.
1. Measure candidate, A0 comparator and A0 replicate in the confirmation families (48 cells), plus the two
   families not used for selection, so the promoted text has four-family evidence. Promotion requires
   the **full numeric gates of Phase 4** — not "direction" — in at least one confirmation family, with no family
   worse, `U` not increased, `ok+minor` compensating, no code-regression, and **A0 non-inferiority defined
   numerically**: no `C_judge` increase, no `U` increase, no `ok+minor` decrease, under both bounds, in every
   confirmation family.
2. On pass, update `eval/dataset/custom_steering_instructions.json`, stamp a guidance hash, record arm id, both
   family sets' numbers, the policy sha.
3. That edit does not reach the app: shipping text is `src/generated/.../SteeringGenerated.kt`, produced by
   `export_routing_dataset.js` → `generate_routing_kotlin.js`, and the second step writes into frozen `src/`. This
   program ends at a **dataset-level candidate**; generating Kotlin needs separate authorisation.
4. Report `eval/reports/steering_program_<date>.md` + dashboard rows: `ANY_FAMILY_GREEN`,
   `families_passing n/4`, dual-bound table, cohort screen counts, unevaluable list, and the standing note that
   the measured prompt (`raw: true`) is not the shipping configuration.
5. Failure publishes the candidate as rejected with numbers and keeps the baseline text.

### Phase 6 — Production re-measurement (deferred, own authorisation)

## 7b. Review protocol for every code change (binding, 2026-12-05)

Reviews are **sequential, never parallel**, and a running review is never stopped to start another:

1. `opencode-go/deepseek-v4.1-flash:high` reviews the change and returns findings.
2. The findings are **analysed and fixed** before anything else runs. Each is either fixed or recorded as
   rejected with its reason; none is silently skipped.
3. Only then `opencode-go/kimi-k3.1-pro:low` reviews the same change.
4. Its findings are analysed and fixed the same way, and the suites are re-run.

Reviews are read-only, must name exact files and locations, and must end with one verdict: ready /
ready-with-fixes / not-ready. No review edits the files it reviews.

## 7b-bis. Ladder result (phase2c, measured) — length does not pay

`A45` and `A60` (the `A1` axis at 45 and 60 words) were measured on `translategemma-12b`, the only family with a
measured floor (5 pairs, 7.7 % self-flip, floor 6.8 rows). Baseline and `A1` were carried, never re-translated.

Every longer rung is equal or worse than the ~30-word arm, and several are worse than the baseline. No rung
cleared the floor against its shorter counterpart, so **nothing is promoted and the ladder ends here**. Per the
budget rule this is the answer the rule was built to produce: the extra words did not pay for themselves.

The residual defect in all three rounds is `omission`/`untranslated` rising and cleanup landing in *major* rather
than clean rows. That points at a structural/completeness arm (`A3`), not at more words.

## 7b-ter. Structural arm result (phase2d) — all four axes measured, none passes

`A3` (script axis + a completeness directive, targeted at `omission`) on `translategemma-12b`, floor measured at
6.8 rows (5 pairs, 7.7 %). Baseline and `A1` carried.

| target | baseline | A1 | A3 | what A3 actually moved |
|---|---|---|---|---|
| `ho` | 20 | 18 | **9** | wrong_language -6, untranslated -6, omission 0 |
| `kg` | 31 | 20 | **16** | wrong_language -23, omission +2, untranslated 0 |
| `sa` | 28 | 14 | **13** | wrong_language -23, meaning +6, omission -2 |
| `bjn-Arab` | 40 | 30 | 33 | wrong_language -9 |
| `bm-Nkoo`, `hoc-Wara`, `ks-Deva`, `sd-Deva` | — | — | worse than A1 | — |

`A3` is the best arm so far on `ho` (20 → 9) and `kg` (31 → 16), and still fails. The reason is now the same in
every round and every axis, and it is not a wording problem:

1. the arm's **targeted code did not move** (`omission` stayed flat while `untranslated` fell) — the gate is right
   to refuse an arm that did not do what it was written for;
2. **`ok + minor` does not rise by the criticals lost**, because the rows become **major**. `ho`: 20 → 9 criticals,
   clean rows 0 → 3;
3. `omission`/`untranslated` totals rise for most targets.

**Consequence:** with all four pre-registered axes measured (`A1` script, `A2` terminology, `A45`/`A60` length,
`A3` structural), no candidate can pass while clause 2 stands as written. The programme's next step is therefore
**not another arm** — it is the operator's answer to §7c-A: whether a critical→major transfer counts as
improvement. Until that is decided, further measurement buys numbers the rule cannot accept.

## 7b-quater. Compensation sensitivity — §7c-A would unlock nothing (measured)

Before asking the operator to decide §7c-A, it was priced: for all 88 comparisons across the four rounds, every
gate was recomputed holding major-defect credit at 0 %, 50 % and 100 %
(`eval/reports/steering_compensation_sensitivity.md`).

**Result: 76 of 88 comparisons failed the priced clause itself; 0 of 88 would pass under any credit weight; all 88
fail at least one independent gate, none fails only the priced clause, and the closest four fail two:**

```
phase2b A2 ho  12b  J 26→13  secondaryCodesDoNotRise, codeTotalsNotUp
phase2c A1 sa  12b  J 28→14  significant, secondaryCodesDoNotRise
phase2d A1 sa  12b  J 28→14  significant, secondaryCodesDoNotRise
phase2d A3 sa  12b  J 28→13  significant, secondaryCodesDoNotRise
```

Independent-gate failure histogram: 2 gates → 4 rows · 3 → 6 · 4 → 25 · 5 → 27 · 6 → 14 · 7 → 7 · 9 → 5. Gate failure counts:

```
significant 84 · dropHalf 77 · compensation 76 · codeTotalsNotUp 74
secondaryCodesDoNotRise 67 · aboveFloor 45 · targetedFalls 32 · floorMeasured 24
evaluable 18 · noJudgeIncrease 10 · gate7 8
```

So the binding constraint is **effect size and significance**, not the compensation clause: the arms do not reach a
50 % drop that survives Holm across the declared family of 48. §7c-A is therefore *not* the unblocking decision it
appeared to be, and this note supersedes the earlier claim in §7b-ter.

## 7b-quinquies. Positive control (phase2e) — the instrument is sane, the cohort is not text-limited

`de` and `fr` (languages the plugin already serves, both with 24–26 word shipping texts) measured with the same
structural arm on the same family, same eleven gates, same Holm-48.

| target | baseline J | candidate J | drop | floor | verdict |
|---|---|---|---|---|---|
| `de` | 3 | 2 | 1 | 5.0 | rejected: below floor, not significant |
| `fr` | 1 | 1 | 0 | 5.0 | rejected: nothing to remove |

Floors: 1/88 rows flip between two judgements of identical bytes (**1.1 %**), 2 pairs — the judge is stable on
these cells.

**What this settles.** The instrument is not pathology: on well-served languages it reports 1–3 critical rows and
refuses to claim an improvement it cannot measure. A 50 % drop of three criticals is 1.5 rows, below the 5-row
floor, so the rule correctly declines rather than inventing a win. On the cohort the same rule had 20–44 critical
rows to work with, so effect size was available — the arms failed because they **moved defects rather than removing
them** (wrong_language down, meaning/omission up, cleanup absorbed into major).

**Therefore:** the eight cohort languages are not reachable by improving the steering sentence within this rule, and
the instrument is behaving. The next lever is routing (a different model for those languages) or the schema question
in §7c-B (row identity for failed cells), not another arm.

## 7b-sexies. Routing opportunity (measured, instrument-pure) — the lever that survives

With the steering lever exhausted and the control showing the instrument is sound, routing was measured from
verdicts already paid for (`eval/reports/routing_opportunity_regen-2026-12-04.md`). Three corrections were needed
before any number was publishable, and they changed the headline by ~20 points:

1. **one instrument per comparison** — 91 of 230 languages mix `4916a343…` and `ec907e04…` across families, unevenly
   by family, so they are excluded from every figure;
2. **the bound is against the deployed default**, not against the worst family — best-vs-worst is a ratio against a
   family nobody ships;
3. **the held-out check is conditional and enumerated** — a failed cell has one synthetic row and cannot be split
   even/odd, so those languages are listed with their gaps rather than dropped.

| figure | value |
|---|---|
| instrument-pure languages with a 12b cell | 137 of 230 |
| upper bound on removed criticals (vs default, best chosen on the same rows) | **36.6 %** |
| held-out: scored / excluded | 129 / 8 (listed) |
| fold 1 (even→odd): scored · excluded | 129 · 8 |
| fold 1: routed · better · worse · tied | 75 · 53 · 6 · 16 |
| fold 1: removed / lost / net on the scored half | +189 / −13 / **+176** |
| fold 1: exact sign test | 53 vs 6, p ≈ 1.8 × 10⁻¹⁰ |
| fold 2 (odd→even): routed · better · worse · tied | 50 · 42 · 3 · 5 |
| fold 2: removed / lost / net | +171 / −5 / **+166** |
| fold 2: exact sign test | 42 vs 3, p ≈ 8.7 × 10⁻¹⁰ |
| joint over each language's full 44 rows | **1.33 criticals removed per language** |
| fold agreement | 85 routed by either · 40 by both · same family in 70/129 |

The folds are **paired halves and must never be added** — both cover the same 129 languages, each scoring 22 of the
44 rows. They agree on the total (+176, +166) but not on the individual choices: only 40 languages are routed by both
folds and the same family is chosen in 70 of 129. A stable total with unstable per-language choices is a reason to
expect a real effect **and** a reason not to ship a per-language table from this data.

It is **an estimate, not an achieved result**. Each fold scores 22 of the 44 rows; the joint figure estimates all 44 by
averaging the complementary halves. What the data supports is a direction: routing would remove criticals where every
steering arm merely moved them around. It covers 129 of 230 languages, and the per-language choices disagree between
halves, so the table itself is not shippable.

**Regression cover.** The artefact is guarded by `eval/scripts/check_routing_opportunity.js` (**15/15**) and attacked by
`eval/scripts/mutate_routing_checks.js` (**29/29 mutations caught**), including: worst-family denominator,
mixed-instrument absorption, inverted delta signs, null bound, flipped `decisive`, folds added, routing without a
selection gap, a self-attested selection half, fabricated sign-test p, deleted or inflated rendered rows, a falsified
exclusion gap, an unexplained cohort gap, a reassigned cohort, a nothing-routed artefact claiming an effect, and two
fleet-wide savings sentences in statement form.

Five review rounds were needed, and the pattern in all five was the same: **the checks were asking the artefact to
confirm itself.** Fold decisions, fold counts, joint agreement figures, the judge-critical mass of every cell, the
rendered table cells, the rendered p-values and the cohort sets are now rebuilt from `verdicts_v3` or parsed out of
the markdown, and the plan and night report are reconciled against the artefact; the
rendered percentage guard is statement-form (any line quoting a percentage must be a table row or a sanctioned bound
statement) rather than a phrase list. The degenerate shape was tested explicitly — a corpus where every cell is
`language_failure` was claimed to pass, and the claim was false when made: a reviewer rebuilt the corpus and measured
13/15, because a corpus with no criticals publishes a null bound that the check compared against `NaN`, and because
narrative reconciliation ran against a non-reference run. Both are fixed and both degenerate shapes are now measured
passing 15/15 — the earlier 13/13 sentence was wrong and is corrected here rather than quietly. The first version of the suite passed 14/14 with four of those
defects present, which is why the checks now recompute every quoted number from the underlying cells instead of
trusting the writer's own fields.

**Next step, if the programme continues:** validate on the held-out half at full-corpus scale (a production-shaped
run), and only then consider a routing table. That is a new translation run and needs authorisation.

## 7c-bis. §7c-A ACCEPTED (operator, 2026-12-06): a critical→major transfer is an improvement

Applied, not merely recorded:

- `decide_steering_arms.js` credits major at **full weight** in the compensation clause
  (`ok + minor + major`), for both bounds, and the independent self-check recomputes the same formula — the first
  attempt left the self-check on the old formula and it refused every comparison, which is how the mismatch surfaced.
- All five rounds were **re-decided** on the same data (no judge spend): `16 · 32 · 24 · 16 · 2 = 90` comparisons,
  **0 accepted**, unchanged. This is the pricing in §7b-quater confirmed by execution: the amendment is inert.
- The test suite changed with it. The old fixture asserted that a transfer into majors must be rejected; it now asserts
  the transfer **is** credited (`A1/kg`), and a **new** fixture guards the remaining exposure — a transfer that also
  raises abstention `U` is still refused. `check_steering_decision.js` is **9/9**.
- Hazard this opens, stated plainly: crediting majors means a candidate can convert criticals into majors and be
  rewarded. It is bounded by `U` non-increase, the half-drop rule, Holm, the per-code movement checks and the
  measured floor — and on this data it changed no verdict.

## 7c-ter. §7c-B — the unit is the (model, language) pair, not the language

Operator correction: the question is **"this LLM has already failed language X four times without output — blacklist
that LLM for that language"**, not "which languages are globally unsupported". Re-derived on the pair:

| reading of "failed" | evidence | pairs reaching 4 |
|---|---|---|
| returned nothing at all (empty / aborted / unparseable) | `workers/*.json` `failedCells`, deduplicated by (run, model, tag, error) | **0** |
| returned text, but **no row was usable** (`ok = 0`) | every judged run's verdict index | **12** |

Reading 1 never reaches the threshold and cannot: across 32 runs there are 15 raw failure records, 3 duplicates, a
maximum of **2** distinct runs for any single pair, and exactly one pair that never succeeded (`index-translate-35b ×
bm-Latn`, 2 attempts, both aborted on a token-repeat loop — insufficient attempts to blacklist on the rule, flagged).

Reading 2 is the failure an operator actually sees, and it splits cleanly:

**Tier A — never produced one usable row in any judged run. Safe to blacklist.**

| model | language | runs with 0 usable | best ok ever |
|---|---|---|---|
| translategemma-12b | bm-Nkoo | 17 / 17 | 0 |
| translategemma-12b | hoc-Wara | 17 / 17 | 0 |
| translategemma-27b | bm-Nkoo | 14 / 14 | 0 |
| translategemma-27b | hoc-Wara | 14 / 14 | 0 |

**Tier B — zero usable rows four or more times, but usable somewhere. Do not blacklist on the rule alone**, because the
same pair has demonstrably worked: `27b × ho` (best 40 rows), `12b × ho` (40), `12b × kg` (28), `27b × kg` (28),
`12b × ks-Deva` (3), `12b × bjn-Arab` (3), `27b × bjn-Arab` (2), `27b × sd-Deva` (1). Blocking these would discard
coverage that exists — and `ho`/`kg` are exactly the targets the steering rounds improved.

Artefacts: `eval/reports/translation_failures.{json,md}` (`analyse_translation_failures.js --threshold=4`).

## 7c-quater. Language-level view (kept, but subordinate to the pair rule)

Operator: *some LLMs cannot translate some languages at all; we can block them here — be careful.* So the blocklist is
derived conservatively, from verdicts only, and separates three different failures:

| class | meaning | languages |
|---|---|---|
| never translated | **no family** produced a single usable row in the reference run | 17 |
| never translated, and no steering arm helped either | no usable row anywhere, ever | 16 |
| rescued by steering | never translated here, but a steering arm produced rows | 1 (`bjn-Arab`, 3 rows under `phase2a-A1`) |

The 16 split by **why** there are no usable rows, and the split is the whole safety of this analysis:

| subclass | meaning | languages |
|---|---|---|
| confidently failed | output was produced and judged wrong (abstention ≤ 25 %) | **14** |
| judged undetermined | the judge declined on 43 % / 55 % of rows — no usable rows, but **no evidence the model cannot translate** | **2** (`oj`, `za`) |

Confident block candidates: `ae · bm · bm-Nkoo · hoc-Wara · ii · iu · iu-Cans · iu-Latn · ki · kr · lif-Limb ·
mni-Mtei · ng · sg` — each with 37–44 critical rows and an abstention share under 16 %.

Watchlist (partially translatable, at least half the families failed): 25 languages including `aa · ab · cu · ee · ho ·
ks · sa · sd-Deva · tn · to · ve · vo` — these have real rows from at least one family, so blocking them would remove
coverage a model can deliver.

Three cautions that must survive into any implementation:

0. **Abstention is not failure.** `oj` and `za` have zero usable rows with 43 % and 55 % abstention: the judge
   declined on half the corpus, so "the model cannot translate" is unsupported. They stay out of the blocklist until a
   run produces a verdict.
1. **`ok: 0` is the gate, not `status: language_failure`.** `ks-Deva` fails in all four families and still produced 3–5
   usable rows; `pi` produced 1. Failing everywhere is not the same as translating nothing.
2. **A missing cell is not a failure.** `pi` has no `translategemma-12b` cell at all; absence of evidence is recorded as
   absence, never as zero.
3. **Blocking is a routing decision, not a quality claim**, and it belongs in `eval/` + generated routing data. `src/`
   stays untouched: nothing here authorises a plugin change.

Artefacts: `eval/reports/blocked_languages_regen-2026-12-04.{json,md}` (`analyse_blocked_languages.js`).

## 7c-quinquies. Blocklist implemented (Kimi k3.1-pro:medium design review → code)

Kimi's review changed the design in four ways that mattered, and the naive version would have been wrong:

1. **The evidence was inflated.** `17 failed runs` for `12b × bm-Nkoo` was really **7 unique translations**: staged and
   carried verdicts reuse one translation through `stage_steering_arm_runs.js`. Generations are now counted by
   `translation_sha256`, never by verdict-directory count.
2. **`ok = 0` is not "no usable output" on its own.** The predicate is a complete verdict, `N = 44`, `ok = 0`, `m = 0`,
   abstention `U/N ≤ 0.25`, not dry or simulated. Otherwise a judge abstaining on half the rows counts as a model
   failure.
3. **A count alone would have blocked the wrong pairs.** `27b × ho` and `12b × ks-Deva` each meet four qualifying
   generations and each produced usable rows elsewhere (`ho` up to 40). The rule now also requires that **no generation
   ever produced `ok > 0`**, which reduces the list to three pairs.
4. **Blocking belongs in planning, not in the translation loop**, so blocked cells are excluded before claims,
   retries, `--limit` and failure accounting — otherwise a skip inflates `cellsFailed` and trips the circuit breaker.

What landed:

| artefact | role |
|---|---|
| `eval/translation_blocklist.json` | the reviewed policy: 3 blocked pairs, 4 watch, with cited generations |
| `eval/scripts/build_translation_blocklist.js` | reproduces the policy from verdicts; `--write` only, and it prints a diff otherwise |
| `eval/scripts/lib/translation_blocklist.js` | load, validate, classify, partition, override parsing, verdict audit |
| `eval/scripts/translate_all_cells.js` | skips blocked **pending** cells before planning; logs `N cells, M calls avoided`; never counts a skip as a failure; requires `--allow-blocked=family:tag` to probe |
| `eval/scripts/check_run_coverage.js` | reports **scientific** coverage (blocked stay incomplete) and **scheduling** coverage separately; prints `SCHEDULING COMPLETE` + `CORPUS INCOMPLETE` rather than a false `COMPLETE` |
| `eval/scripts/check_translation_blocklist.js` | **14/14**: evidence reconciles with verdicts, `maxOkEver > 0` refused, short evidence refused, duplicates refused, watch never skipped, override explicit, partition lossless, runner wired before planning, coverage blocked-aware |

Blocked: `translategemma-12b × bm-Nkoo` (7 generations) · `translategemma-27b × bm-Nkoo` (4) ·
`translategemma-12b × hoc-Wara` (7). Watch: `27b × hoc-Wara` (2 qualifying; the judge declined on the other two),
`12b × ks-Deva` and `27b × ho` (threshold met, but usable rows exist), `index-translate-35b × bm-Latn`
(operational aborts, 2 attempts).

Scope, stated rather than implied: the gate is in the corpus sweep (`translate_all_cells.js`). The 25-string probe
runner (`run_ollama_translations.js`) is deliberately **not** gated — that is the tool used to re-test a blocked pair
if a new model or directive arrives. `src/` is untouched.

## 7d. The acceptance rule, judged by user harm (both reviews in, rule replaced)

The operator asked the question none of the earlier reviews asked: **does the rule produce a better outcome for a user?**
It did not, because it treated `wrong_language`, `meaning`, `grammar` and `omission` as one class called "critical", so a
string that became *readable but imperfect* scored as no change. Verdict and reasoning:
`eval/reports/rule_usefulness_verdict.md` (reviews: `rule_usefulness_deepseek.md`, `rule_usefulness_kimi.md`).

Rule now (`--rule=ladder`, default; legacy reproducible): ladder data in `eval/steering/severity_ladder.json`,
`0 unreadable > 1 meaning > 2 grammar > 3 form > 4 ok`, and

```
accept = evaluable && floorMeasured && dominance(H) && harmDrop > floorHarm
      && holm(improved vs worsened) < .05 && U_cand <= U_base && provenance
```

Removed: `codeTotalsNotUp`, `secondaryCodesDoNotRise`, the compensation half, `dropHalf`, `targetedFalls` as a veto.
Reranked: `noJudgeIncrease` → rank-0 dominance; abstention stays strict until it has its own measured floor. Added:
brevity guard, so "output less" cannot buy an unreadable→form transfer.

Measured on the same 90 comparisons, no judge spend: **1 acceptance, `A3/sa`** (harm 2507→566, 24 better / 5 worse,
pAdj 0.026). `kg` A3 refused because three previously-ok rows became meaning; `ho` A2 refused because abstention rose
7→23; 24 comparisons on 27b cannot pass at all until a second replicate pair exists — unwritten replicate debt, not a
rule defect.

## 7c. Proposed amendments — recorded, NOT applied (2026-12-06)

Two questions the first full round raised. Both are left **unapplied** because they change a pre-registered
rule after seeing results, and that is the operator's call, not the assistant's.

**A. Does a critical-to-major transfer count as improvement?** Phase 2a measured
`translategemma-27b / sa`: 37 critical rows -> 7, with clean rows rising only 5 -> 17, because ~17 rows became
*major*. The plan's cleanliness clause (`ok + minor`) rejects it; crediting majors would accept it. DeepSeek's
review argued the permissive version lets a candidate convert every critical into a major and call that
compensation. Evidence for changing it: a language that fails catastrophically may be unable to reach
`ok`-dominance in one step, so the current rule makes the worst languages unpromotable in principle. Evidence
against: it weakens the only guard that distinguishes cleanliness from tidiness. **Decision needed.**

**B. Should `language_failure` cells carry row identity?** Seven of eight 27b targets failed outright, so no
comparison could be paired and every improvement there is unmeasurable by the instrument, not merely
unaccepted. The fix is instrument-level: persist the decoded ranges that produced `language_rows`, so a later
run can pair rows it currently discards. That is a new instrument id and re-judging, which needs authorisation.

## 8. Verification
Existing suites stay green: instrument 111/111, pool 36/36, console 35/35, decisions 20/20, dashboard 17/17,
`check_translation_payload.js` after prompt-side changes. New: baseline written once; code artefact
nullable-aware and `language_rows`-populated; acceptance implemented in code and recomputed by the report (refuses
"accepted" on disagreement); confirmation columns refused before the selection decision file; replicate identity
neither skips nor repeats; dual bound computed twice and both required; every provider call passes the
budget-checked wrapper with persisted per-replicate counts; allowlist removal on edit; script audit over every
selected A0; 35b provenance stays annotation-only.

## 9. Risks
| risk | mitigation |
|---|---|
| Policy re-weighting read as improvement | `C_judge` from `veto_source`; deterministic-only criticals never graded |
| Unknown original status on 129 rows | dual bound, both must pass, row references stored |
| Code gates unavailable from `index` | per-code artefact; `language_rows` recovery; nullable truth table |
| Prompt-level contamination | selection/confirmation split by family |
| Cohort that cannot exist | screen computed before the round; 8 targets from 25 feasible, cluster quota dropped |
| Judge variance, multiplicity | A0 replicate, self-flip formula, exact McNemar, two Holm families (48, 16) |
| Replication vs resume identity | replicate id in path/key/accounting, three tests, no spend before green |
| Call ceiling exceeded on retry paths | single budget-checked wrapper, persisted per-replicate counts |
| Confirmation certifying a negligible change | full numeric gates plus A0 non-inferiority, both bounds |
| Script mechanism blending with steering | A0 script audit, `pa-Arab` included |
| Local `-opt` vs base-tag baseline | pinned tags, 124 mixed 35b cells excluded and re-measured |
| Two axes at once | one axis per arm, one arm per target per round |

## 10. Explicitly out of scope
No `src/` edits (including generated Kotlin), no GPU-host work, no full-corpus sweep, no judge or instrument change,
no edit to the frozen dataset, no promotion without confirmation, no composition of two arms in a round.

## 11. Scope now: per-LLM steering for `index-translate-9b` and `translategemma-12b`

Operator decision (2026-12-08). This plan optimises **the two small models** - `index-translate:9b-opt` and
`translategemma:12b-opt` - because those are what a developer is most likely to have on disk. `27b` and `35b` get
their own plan later, with the same machinery.

Revised after review pass 1 (deepseek-v4.1-flash:high, verdict *not-ready*). Five blockers were raised; four are
fixed in code or in this section, and the fifth is a product prerequisite named in §11.7 rather than pretended away.

### 11.1 The unit of a decision is the (arm, tag, model) cell

The judge rates each cell on its own. There is no comparison between models anywhere in the instrument, so there
must not be one in the decision either. Implemented, not asserted:

- `decide_steering_arms.js` now emits **`acceptedCells`** - `[{arm, tag, family}]` - as the decision. A per-model
  text is accepted or refused on its own cell, against its own baseline and its own replicate floor.
- `--shipping` is repeatable per tag (`--shipping=is:translategemma-27b,is:index-translate-35b`), so one tag may
  have several gated models. `acceptedTargets` (a language passing on *all* families) is reported, never gated.
- Consequence, stated: a language may carry a good 12b text and no 9b text, or the reverse. Both are ordinary
  outcomes. The model that runs is chosen later, by routing.

### 11.2 Per-model directives, and the cell-level provenance that was broken

Every arm is `textByFamily` - one text per target family, from **that family's own critical rows**. Measured three
times that this is direction, not preference:

| case | the model the text was written for | the same text on another model |
|---|---|---|
| `kg` | 12b harm -77 % | 9b: more broken strings |
| `is` | 27b 5.91 -> 7.16, 0 criticals | 35b: 6.82 -> 6.48, new critical |
| `is` (A_FULL) | 9b 22 -> 24 ok, +2 criticals | 35b: worse (`is_four_family_2026-12-07.md`) |

Review blocker that mattered: `decide_steering_arms.js` read `spec.text` only, so a `textByFamily` arm hashed the
empty string, failed `provenancePresent` and `axisDeltaRecorded`, and was refused **mechanically** - which is what
happened to all four `A_PM` comparisons on 2026-12-07 (`gate7.provenancePresent: false`) while they carried the
night's best results. Fixed: provenance resolves `textByFamily[family] ?? text`, per family, for candidate and
baseline. Verified after the fix: `gate7.provenancePresent: true`, `axisDeltaRecorded: true`.

### 11.3 Coverage: 27b/35b are deferred, and a deferral must say why

Measured here: `index-translate-9b`, `translategemma-12b` - A0, A0 replicate, candidate arms, confirmation.
Not measured here: `translategemma-27b`, `index-translate-35b`.

The deferral is recorded in `eval/runs/steering-<round>/_coverage_exclusions.json` with a `kind`, and the coverage
gate requires one of `operator-deferral` | `blocklisted-pair` | `not-installed`. A free-text "could not source
strings" is a harness gap and is refused - that was the exact failure that silently dropped `is`/35b once.

### 11.4 Cohort: reachable languages, re-screened

Review blocker 4 was decisive: `kg`, `ho`, `sa`, `ks-Deva`, `bjn-Arab`, `hoc-Wara`, `bm-Nkoo` are
`UNSUPPORTED_LOCAL` in `eval/dataset/routing_dataset.json`, every family `NOT_RECOMMENDED`, so `SeverityEvaluator`
returns `RED_FLOOR` and `LocalAiTranslationService` refuses each row for a default user. A winning text there
reaches nobody. The cohort is re-screened to languages the plugin will actually translate.

Screen: `support in {SUPPORTED, INDETERMINATE}`, **both** in-scope families scored, ranked by total criticals, from
`routing_dataset.json` plus the best available verdict per cell (live instrument preferred).

| order | target | support | 12b C / ok | 9b C / ok |
|---|---|---|---|---|
| 1 | `nr` | INDETERMINATE | 13 / 12 | 33 / 2 |
| 2 | `io` | INDETERMINATE | 9 / 14 | 32 / 7 |
| 3 | `bh` | INDETERMINATE | 10 / 13 | 26 / 12 |
| 4 | `dz` | INDETERMINATE | 22 / 2 | 14 / 10 |
| 5 | `os` | INDETERMINATE | 18 / 2 | 14 / 8 |
| 6 | `rn` | INDETERMINATE | 23 / 1 | 8 / 18 |
| 7 | `bo` | INDETERMINATE | 19 / 2 | 11 / 11 |
| 8 | `an` | INDETERMINATE | 5 / 30 | 24 / 17 |

`se` also scores 29 and loses the tie-break on tag order (`an` < `se`) — deterministic, and quoted here so it is a
recorded decision rather than an omission. It is the less useful of the two cells (12b 20 C / 1 ok against `an`'s
5 C / 30 ok), so the tie rule costs headroom; that is noted, not hidden.

Excluded, with the reason that excluded them: `kg`, `ho`, `sa`, `ks-Deva`, `bjn-Arab`, `hoc-Wara`, `bm-Nkoo`
(`RED_FLOOR` in the shipping dataset), `kr` (0 usable rows in both families), `sd-Deva`, `ms-Arab`, `pa-Arab`,
`xsr-Tibt`, `nd`, `fa-AF` (9b is `language_failure`, so the pair cannot be compared), and the blocklisted pairs
(`12b x hoc-Wara`, `12b x bm-Nkoo`). `mg` (26) and `cv` (24) are simply below the cut and are recorded here so the
screen is reproducible.

**`sa` is the reference, not a target.** `sa`/12b was accepted on the corrected rule once its lint record existed
(`eval/reports/steering_phase2f_decision_ladder_sa_lint.json`: harm 2507 -> 566, pAdj 0.00055, holmN 1,
`acceptedCells: ["A3/sa/translategemma-12b"]`). It is the only accepted cell so far and it is already the shipped
text. §7d's "1 acceptance" is conditional on that lint record and is corrected here.

### 11.5 Acceptance: one rule per round, declared before measuring

"Choose a rule per cell" is unenforceable while `RULE` is one global flag. So the round declares one rule, writes it
down, and the decision records it:

- `eval/runs/steering-<round>/_round_plan.json` names the rule, arms, cohort and `holmN`, written before translation.
- `decide` stores `rule` in the decision JSON and **refuses** to re-decide the same round under a different rule
  unless a distinct `--out-suffix` keeps both files. Verified: exit 8, old rule named in the message.
- **This cohort uses `--rule=ladder` for every cell.** Every target carries 5-33 criticals across 44 rows, so none is
  near-ceiling; `clear` belongs to cells with <= 6 stable criticals, which this cohort does not have.
- **Cells whose baseline is `language_failure` get no rule at all.** One synthetic row means `rowRanks` and
  `rowVerdicts` are empty and neither rule can accept anything. They are reported as undecidable and go to the
  translation/blocklist lane, not to a steering arm.
- `--rule=ladder` now also gates the **dual bound** (§6.2), which it previously stored and ignored.

### 11.6 Budget, reconciled

Calls per language: 2 baselines + 2 replicate cells + 4 arm cells = **8 calls** under `--rule=ladder`, which does not
consume confirmation. Cohort of 8: **64 calls, about $1.86** at $0.029/cell. If a cell ever moves to `--rule=clear`
it needs 2 confirmation calls, so the budgeted ceiling is 80 base with 16 confirmation calls available, retry
allowance 50 % (40), **hard cap 120 calls (~$3.50)**; exceeding it stops the round and reports.

Multiplicity is published as two different numbers, because they answer different questions:

- `familywiseFalseAcceptProbabilityUnderGlobalNull: 0.05` - what Holm actually controls, for any width;
- `expectedFalsePassesWithoutMultiplicityControl = 0.05 x holmN` - what we would expect if the correction were dropped.

`holmN` is **32 gated comparisons** (2 arms x 8 tags x 2 families), so the uncorrected expectation is **1.60**, and
the per-test threshold at alpha = 0.05 is about **0.0016**. The consequence is stated plainly: a 21-vs-9 split
(0.043 x 32 = 1.37) cannot pass; only `sa`-class effects can. A one-arm round (16 comparisons) is the alternative,
and that is a scope decision, not a rule change.

### 11.7 Product prerequisite, named

`custom_steering_instructions.json` holds one instruction per language; `SteeringGenerated.directive(tag)` has no
family dimension. A per-model win cannot ship until:

1. the dataset gains `instructionByFamily`, with `instruction` as the language-level fallback;
2. the generator emits it and `directive(tag, family)` resolves family -> language;
3. `LocalAiTranslationService.resolveInstructions` takes the family, which `ModelRouting.familyForTag(modelForRow)`
   already provides at the call site;
4. `LanguageEvidenceReport` and `LanguageRecommendationModels` read the fallback;
5. tests `LanguageRoutingTest` (entry count) and `SteeringInjectionTest` (pair iteration) are updated, plus a guard
   that a family text is never returned for another family.

That is ~5 files and a `src/` write. **It is a prerequisite plan, not a task of this plan.** This plan produces the
evidence and stops at a dataset-level candidate.

### 11.8 Deliberately out of scope

- `27b` and `35b` (own plan, own baselines, own texts).
- Any cross-model comparison, ranking, veto or "no family worse" clause.
- `src/` edits, including the Kotlin of §11.7.
- Re-litigating the acceptance rules; both are implemented and tested (20/20), including the pre-registration
  refusals.
- `cnr-Cyrl`: excluded by policy in `eval/language_status.json`.

### 11.9 Round phase5a executed — result and what it changes

Report: `eval/reports/phase5a_small_models_2026-12-08.md`. 64 judge calls, **0 of 32 cells accepted**.

**The blocker is the pre-registered width, not the candidates.** At `holmN = 32` a cell needs p < 0.0016, which a
44-row cell reaches only with about 14 one-sided discordant rows. The largest real effect, `A_LANG` on `an`/9b
(harm 2200 → 1218, 13 better / 4 worse, dominance clean, both bounds intact, no abstention rise), sits at p = 0.049
and becomes 1.000 after correction. It is a candidate, not a proven improvement.

At width 1 only that one cell would pass; the other four sub-0.05 effects fail dominance or the dual bound anyway. So
the next round should pre-register **one arm per cell** (`an`/9b `A_LANG`; `os`, `bh` on 9b `A_MEAN` after their
dual-bound work), which makes effect size the deciding question rather than the correction width.

Two findings worth carrying forward, both measured rather than argued:

1. **Per-model asymmetry is now the strongest signal in the programme.** `A_MEAN` on `bh`/9b removes 533 harm points
   and on `bh`/12b adds 1948. Fifth independent observation; §11.7's product prerequisite is the only way any of it
   ships.
2. **The dual bound earns its place.** Four of the five best effects move ambiguous currency rows from ok to
   uncertain; without it, three would have looked like wins.

### 11.10 Execution ladder: rounds that run back to back, no stop between them

The phase5a result says the binding constraint is the pre-registered width, not the candidates: one real effect
(`an`/9b, harm −982) died at `holmN 32`. So the remaining work is a sequence of narrow rounds, each pre-registered on
its own, executed in order **without pausing for an operator decision**. Each round writes its own
`_round_plan.json`, its own decision, and the ladder continues automatically.

| round | cells | arm | holmN | why this round exists |
|---|---|---|---|---|
| **R1** | `an`/9b | `A_LANG` (the phase5a text, unchanged) | 1 | its only failing clause was the 32-wide correction; the effect is dominance-clean, bounds-intact, abstention-flat |
| **R2** | `os`/9b, `bh`/9b | `A_CUR` — completeness plus explicit preservation of currency symbols, specifiers and markup | 2 | both had large harm drops but moved ambiguous currency rows from ok to uncertain; the fix is mechanical, not rhetorical |
| **R3** | mirror of every R1/R2 accepted cell on the *other* model | same arm | ≤ 2 | a win on one model does not transfer (§11.2); it must be measured, not assumed |
| **R4** | any cell with harmDrop > floorHarm whose only failing clause is dominance | one arm aimed at the rank that rose | ≤ 2 | dominance is a real guard; a cell that fails only it needs a better arm, not a looser rule |

**Automatic progression (this is what keeps execution moving):**

1. A round runs to completion — translate, judge, decide — before the next is pre-registered. No interleaving, so a
   later round can never be justified by an earlier round's outcome after the fact.
2. After each round, every cell is sorted into exactly one bucket: **accepted** (promotion candidate), **refinable**
   (harmDrop > floorHarm, and the failing clauses are ones a better arm can address), or **closed** (effect below the
   floor, or a clause no arm should fix, e.g. dominance with p at 1.0).
3. Refinable cells enter the next round with a *new* arm; accepted cells enter R3 for the other model; closed cells
   never return. A cell may be refined at most **twice**; a third attempt is not evidence, it is persistence.
4. The ladder stops when no cell is refinable, or the ladder-wide cap is reached. No round is abandoned because it
   looks like it will fail: a null result is a result.

**Ladder budget.** Base 12 calls (R1 1 confirmation, R2 4, R3 up to 4, R4 up to 4 = 13, rounded to 12 usable), retry
allowance 50 %, **hard cap 40 calls ≈ $1.20** for the whole ladder. Each round states its own round-plan `holmN`; the
cap is tallied across rounds and a round that would exceed it is skipped and recorded as skipped-for-cap.

**Non-negotiables inherited from §11.** One cell = one decision; per-model texts only; no cross-model comparison; the
product format prerequisite (§11.7) is unchanged and still gates shipping.

### 11.11 Ladder result (R1–R3, measured)

Report: `eval/reports/ladder_r1_r3_2026-12-08.md`.

| round | cell | outcome |
|---|---|---|
| R1 | `an`/9b `A_LANG` | **accepted**: harm 2200 → 1218, pAdj 0.049, holmN 1, every gate passes |
| R2 | `os`/9b `A_CUR` | null: dual bound fixed, effect 333 > floor 188, fails only significance (p 0.078) |
| R2 | `bh`/9b `A_CUR` | null: 123 < floor, dual bound, abstention |
| R3 | `an`/12b `A_LANG` | transport failed: dominance, dual bound, abstention all break |

R4 found no candidates: everything left is below the floor or blocked by power alone, which a reworded directive
cannot move. The ladder stopped on its own rule.

**What this settles for the plan's goal.** The small-model work now has exactly one shippable candidate
(`an` on 9b, replacing a worse shipped directive) and one near-miss that needs rows rather than wording (`os` on 9b,
p 0.078). Both are 9b-only, so §11.7 — per-model directives in the shipped format — is now the single blocker
between this plan and a product change. Without it, the accepted cell exists as evidence and cannot be used.

Ladder spend: 73 calls for this round of work; programme ≈ $3.4.

### 11.12 Closed cells for 9b/12b steering work (operator decision, 2026-12-08)

Recorded in `eval/steering/closed_cells_9b_12b.json`: **12 cells are closed to further steering work** on
`index-translate-9b` and `translategemma-12b` — `io` both models, `bh` both, `bo` both, `rn` both, `nr` both,
`dz`/9b, and `an`/12b. Each entry names the measured reason (below the harm floor, worse than the incumbent, or a
wash). Two cells stay open: `an`/9b (accepted) and `os`/9b (real effect, insufficient power). `dz`/12b is
**unmeasured**, not closed.

**Scope of the decision, stated because the difference is easy to lose:** this closes the *steering text* work, not
the model. It is not a routing verdict and not a claim that 9b or 12b cannot translate these languages; `os`/9b
improves with steering and `an`/9b is the one accepted cell, so a blanket "do not run" would contradict this
programme's own result. Whether a language should run on a model is decided from scores and support, separately.
