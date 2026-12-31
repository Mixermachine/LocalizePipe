# FINAL PLAN — what a well-evaluated SMALL_HYBRID (9B + 12B) actually requires

Status: **current plan is the SHIP RUNBOOK at the end of this file** (decisions recorded 2026-12-13; execution on hold by
operator ruling, 3 sweep calls spent before the hold). Sections above the runbook are history; where they contradict it, the runbook wins. Supersedes
every earlier version of this file.
Derived from measured facts only; each item names the defect that makes it necessary and the cost to close it.

Scope: `SMALL_HYBRID` selects per language between `translategemma-12b` and `index-translate-9b`.
Cohort **270 non-source targets × 2 families = 540 cells**. `en` is `SOURCE`.

---

## The dependency chain, not a checklist

These are ordered because **each one makes the next one meaningless if skipped**. The earlier versions of this plan
treated the judging (5) as the work; the actual blockers are 0–3, and none of them is judge calls.

```
0. Model identity      — we cannot say WHICH model was measured            (no digest, base vs -opt split)
1. Source registration — the product cannot READ any v3 verdict            (exporter never opens eval/runs)
2. Judge cohort        — every v3 verdict is quarantined on arrival        (1,782/1,782 ineligible reviewer)
3. Score + tier policy — v3 has no score, and the existing score demotes 47 shipped languages
4. Representative cell — 361 of 391 cells have several translation_shas    (no defined selection)
5. Status settlement   — 8 cells flip status on identical bytes            (502 calls)
6. Coverage & rules    — exclusions, RED populations, gates, pinned counts
```

---

## A. Model identity (blocks everything)

**Measured defect.** `modelDigest` is null or absent in **3,609 of 3,609** two-family meta files — a mutable Ollama tag
is not a model identity. And the model itself is contested inside the repo: the generated catalog ships the **base** tags
(`ModelCatalogGenerated.kt`: `translategemma:12b`, `index-translate:9b`) and `ModelRouting.kt` resolves the base tag
first, with `-opt` only as a fallback tier; AGENTS §3 says never run an unoptimised model when `-opt` exists. Measured
cells split **base 2,176 / `-opt` 1,433**, and **126 of the 187 currently "settled" cells rest entirely on base-tag
verdicts**.

**Required.**
- A.1 One recorded decision: the shipping model per family is `translategemma:12b-opt` / `index-translate:9b-opt`
  (AGENTS §3), and the catalog + `ModelRouting` are corrected to match — a `src/` change under §2.
- A.2 `modelDigest` is absent in **3,609 of 3,609** metas **including `-opt` cells**, so **no historical cell carries a
  model identity** — a mutable tag is what every existing verdict rests on. There are only two honest options:
  **(i)** record an operator decision that tag-level identity is the accepted standard for this delivery claim, or
  **(ii)** re-measure every cell with a digest bound at measurement time. A.2 cannot be limited to base-tag cells; that
  was wrong in this plan's previous version.
- A.3 Cells measured on the base tag are marked inadmissible for delivery and re-measured on `-opt` where they carry a
  routing decision.

**Cost: 0 judge calls for A.1/A.2; A.3 is generation + judging for the base-tag cells that matter (count produced by the
audit, not guessed).**

## B. v3 must be a registered exporter source

**Measured defect.** `export_routing_dataset.js:60-69` lists **eight legacy directories**. `eval/runs/*/verdicts_v3` is
not one of them — the exporter never opens it. A perfect field conversion would therefore land **zero routable
numbers**. `select()` (`:186-191`) also ranks only by `priority`/`kind`/`stamp`, which cannot choose between the many
runs that exist per `tag|family`.

**Required.** Register v3 as a source with a declared `kind`/`priority`, and define deterministic `select()` ordering
(freshest canonical instrument, then settled-status, then stamp) so a cell cannot be described by one run and scored by
another.

**Cost: 0 calls; it is code plus a review.**

## C. The judge cohort decision (the expensive one, and it is a decision not a task)

**Measured defect.** `ELIGIBLE_REVIEWERS = new Set(['router-group/gemini-3.8-flash-high'])`
(`export_routing_dataset.js:95`). **All 1,782 canonical-instrument verdicts in the two small families were graded by
`openai/gpt-6.2-sol`** — 1,782 of 1,782, no exception. `collect()` quarantines them and `continue`s (`:146-156`), and
`verify_routing_contract.js:276,290` gates that quarantine. Separately, **all 1,782** record
`sampling: {temperature: null, uncontrolled: true}` (`pool_v3.js:214`) — the instrument's own decoding is unpinned.

**Required — one of two, chosen by the operator with the price in front of them:**

- **C.1 Accept the `gpt-6.2-sol` cohort.** Record the comparability argument, move it into `ELIGIBLE_REVIEWERS`, and
  document that the delivery claim is judged by a different reviewer than the legacy table. **0 calls.**
- **C.2 Re-judge under the eligible reviewer.** 1,782 canonical verdicts → **1,782 judge calls**, plus generation only
  where bytes are missing.

Either way, the judge's decoding must be pinned in `judge_policy_v3.json` (temperature, seed where supported), otherwise
the 8 observed same-bytes status flips remain unexplained by construction.

**Cost: 0 or 1,782 calls.** This is the single largest cost in the plan and it is a *comparability* choice, not a
measurement.

## D. Score and tier policy

**Measured defect.** v3 carries no `overall_score` and no `scores{script_fidelity, placeholder_markup_integrity}`, which
is what `deriveTier` consumes — so nothing from v3 is routable. But the conversion is **not missing**: every canonical
verdict carries **`index.score` and `index.veto`** (1,782 / 1,782 — all boolean).

**Correction after review.** `index.score` is **not** harm-derived and `severity_rank.js` does not compute it.
`judge_v3.indexOf` scores `10 × (ok + 0.5 × minor) / N` (`eval/scripts/lib/judge_v3.js:394-435`; sample verdict
`6.59 = 10 × (25 + 0.5 × 8) / 44`), i.e. a permissive pass-credit score in which a minor defect costs half a row.
`severity_rank.js` exports `harmOf` and ladder ranking — a different quantity. **The repository therefore holds two
incommensurable scores and no decision about which one a tier may consume.** That is the real state of D, and it is a
decision, not a copy.

The consequence is already measured: applying the harm→tier mapping naively **demotes 47 currently-SUPPORTED
languages** (`eval/plans/2026-12-06-2026-12-06-routing-dataset-v3-ingestion.md:24,74-82`), and the v3 knockout is a
*different gate* (`index.veto`, `veto_share_threshold: 0`) from `script ≥ 9.0` / `ph ≥ 7.0`.

**Required.**
- D.1 `export_routing_dataset.js` consumes `index.score` + `index.veto` from v3 verdicts, with **one** implementation
  (`severity_rank.js`), no copy.
- D.2 The tier consequences are decided before implementation — **but not from the figure this plan previously quoted.**
  The "47 currently-SUPPORTED languages demoted" line is **not a measurement**: the repository's own reviews of that
  proposal report 8 demoted/12 promoted under one mapping, then 46/2 under the plan's own veto, then **118 changes
  (1 down, 117 up)**, and `routing_plan_review1.md` states outright that "the 47-demotion premise does not reproduce".
  The consequence of any chosen mapping must be **recomputed and reported as part of the decision**, not inherited
  from a refuted number.
- D.3 The knockout semantics are renamed to what they are (veto-based), not presented as the old script/ph knockout.

**Cost: 0 calls for D.1; D.2 is a policy decision whose measurement cost is set by which of the 47 the operator wants
examined.**

## E. One representative translation per cell

**Measured defect.** **361 of 391 cells have more than one distinct canonical `translation_sha256`** (e.g. `an|12b` has
six, from different arms). The audit picks by directory order. Selecting "whichever sha reaches two concordant
verdicts" is post-hoc selection and silently inflates coverage.

**Required.** A declared rule: the representative is the translation of the **currently shipped directive** (hash
matched) on the **shipping model** (A.1), chosen deterministically; everything else is an arm, recorded as such, and
cannot supply a cell's status.

**Cost: 0 calls. Consequence: the reported 187 "settled" cells will fall, and the fall is the correction.**

## F. Status settlement (the judging)

**Measured defect.** **8 cells flip `scored` ↔ `language_failure` on byte-identical input under the same instrument**
(`sc`, `bm`, `iu-Cans`, `az-Cyrl` ×2, `bjn-Latn`, `tk-Cyrl`, `za`). Separately **72 canonical refusal records (36 distinct cells)** sit at 36–37 of 44 rows
where `language_failure` needs ≥80 %. The earlier "88 cells" counted records across all instruments, 45 unique cells. Under a concordance rule with a **declared representative** (as E requires), the partition is
**176 settled / 208 single / 7 conflicting / 149 with no canonical verdict** → **506–513 calls**.

**Correction after review.** The previously stated 187/197 came from counting a cell settled if *any* translation sha
reached two concordant verdicts — the post-hoc sha selection that E forbids. The number this plan may quote is the one
consistent with its own rule: **176**.

**Required.** A cell is settled only by two independent verdicts of the *representative* bytes agreeing; a third on
disagreement; a persistent split is `indeterminate`, never a capability verdict.

**Cost: ~502 judge calls** (plus the re-measurement implied by E, which changes the number and must be recounted after
E lands).

## G. Coverage, rules and the counts that will break

**Measured.** AGENTS §4 requires all four families or a declared exclusion (never written; assigned to no phase in any
earlier version). RED is **operational in code**, contrary to what I wrote earlier: `ModelRouting.effectiveModel` never
refuses; `LocalAiTranslationService.kt:174-188` errors a RED row unless `allowBelowBarTranslations()`, and unmeasured
languages take a best-effort fallback (`:191-199`). RED is 119 = **73 red-floor + 38 unmeasured-family + 8 capped**, plus
57 unmeasurable — four populations needing four answers, and the missing piece is only the **upgrade** rule.

**Required.**
- G.1 `_coverage_exclusions.json` for the heavy families, with `check_measurement_coverage.js` passing and failing by
  injection.
- G.2 The upgrade/acceptance rule recorded per RED population (this is the only genuinely undefined policy).
- G.3 Re-record `eval/steering/routing_small_hybrid_red_set.json` + `.sha256` with the new `datasetId`, and update the
  pinned assertions that will fail: `LanguageRoutingTest` (271 languages, redFloor 73, `SteeringGenerated` 123),
  `RoutingSnapshotTest`.
- G.4 A single command that reproduces the whole claim — table, tiers, exclusions, directive identity — and fails on
  drift.

**Cost: 0 calls; one `src/` round with authorisation.**

---

## Cost, no shortcuts

| item | judge calls | generations | decision needed |
|---|---|---|---|
| A model identity + digest | 0, or 540 if A.2(i) is refused | some | **tag identity accepted, or re-measure all** |
| B register v3 source | 0 | 0 | — |
| C judge cohort | **0 or 1,782** | 0 | **accept gpt-6.2-sol, or re-judge** |
| D score/tier policy | 0 | 0 | **which score a tier consumes; recompute the mapping's consequence** |
| E representative cell | 0 | 0 | — |
| F status settlement | **506–513** | 1 | — |
| G coverage/rules/counts | 0 | 0 | **RED upgrade rule** |
| **total** | **506 – 2,284** | small | 4 decisions |

## Why this is the answer to "no shortcuts"

The earlier versions of this file kept landing on "502 judge calls". That number is real but it is **item F of seven**.
Spent today, in the current order, all 502 calls would produce verdicts that:

- are judged by a reviewer the exporter **quarantines** (C),
- describe a model the catalog does not ship and AGENTS §3 forbids (A),
- sit in a directory the exporter **never opens** (B),
- carry no field `deriveTier` reads, with a conversion whose naive form **demotes 47 shipped languages** (D),
- are attributed to one of several translations of the same cell, chosen by directory order (E).

That is the state the repository is in now, with 2,891 verdicts already in it. **The judging is the last mile, not the
first.** A well-evaluated small hybrid is reachable at roughly 506–513 calls **only after** A–E are decided and built; before
them, more judging adds archive, not evidence.

## Three things this plan will not decide for you

1. **Which reviewer judges delivery** — accept the current cohort (0 calls) or re-judge everything (1,782 calls).
2. **Which model is the product** — `-opt` per AGENTS §3, which means the catalog and router must change.
3. **Whether 47 currently-supported languages may be demoted** by an honest harm→tier mapping, and what a RED language
   may do at runtime beyond today's refuse-unless-overridden.

---

## Decisions recorded (operator, 2026-12-13)

### A — tag identity accepted, temperature 0 fixed

Model identity for this claim is the **model tag plus temperature 0**. No per-cell digest differentiation, no
Modelfile-hash gating: the operator's position is that the tags are not differentiated and 0 is the fixed temperature.
The product is to run **temperature 0** as well, later, in the plugin — which is R3, and it removes the only reason a
digest would have been load-bearing (a mutable decoding profile). Consequence for this plan: A.2 and A.3 are **cancelled**;
the report records tag identity as the accepted standard and says so plainly, so a later re-pull is a known and
recorded limitation rather than a silent one. **Cost: 0 calls.**

### C — `gpt-6.2-sol` accepted for v3; the thinking effort must be pinned

`ELIGIBLE_REVIEWERS` is a hardcoded legacy allowlist naming `router-group/gemini-3.8-flash-high`; **0 of 2,891 v3
verdicts** use it, and **2,891 of 2,891** use `openai/gpt-6.2-sol`. The allowlist is stale, not the judge. Eligibility
becomes **declared by the instrument**, not by an old model name. **Cost: 0 calls, no re-judging.**

The thinking effort is a real gap and it is not where a reader would look. `reviewer_thinking: medium` is recorded in
**2,891 of 2,891** verdicts, but `eval/judge_policy_v3.json` has **no thinking field at all** — the value is a runtime
parameter (`pool_v3.js:222`). So two runs at different efforts can claim the same policy and the same instrument hash.

**Warning before this is actioned:** `judge_policy_v3.json` is part of the canonical instrument composite. Adding a
`thinking: medium` field changes `policy_sha256` and therefore the instrument hash, which would orphan the 2,891
verdicts that are currently canonical on `ec907e04beca07b5`. The same trap the `format_markup` revert already hit. So
there are two honest ways to pin it, and the operator should choose:

- **C.1 declare it beside the policy** in an instrument-composition file that the hash references, leaving
  `judge_policy_v3.json` byte-identical — the instrument does not move, and a later effort change still moves it.
- **C.2 amend `judge_policy_v3.json` and accept a new instrument hash**, re-declaring the 2,891 verdicts as produced by
  the same prompt with the same effort, now explicitly stated.

Also noted, unrelated but real: `eval_model_slug` is `undefined` on **16** verdicts.

### D — the harm → 0–10 translation already exists; use it

The operator asked whether one exists. **It does**, and it has been measured
(`eval/reports/routing_score_calibration_regen-2026-12-04.json`, produced by
`analyse_routing_score_calibration.js`):

| mapping | formula / anchors | result |
|---|---|---|
| naive | `score = 10 × (1 − harm / (N × cost0))` | median **9.6**, **72.6 %** of cells ≥ 9 — far more generous than the reference |
| **quantile-matched** | harmRate → v2 score: `0.0011→10`, `0.0075→8.89`, `0.0143→7.91`, `0.0398→5.09`, `0.1107→1.5`, `0.3464→1`, `0.8034→1` | reproduces the v2 distribution by construction (median 5.09) |

**Measured consequence of the quantile mapping:** of 144 comparable languages, **73 change tier — 8 demoted**
(`ba`, `fa-AF`, `gd`, `ha`, `ig`, `is`, `mi`, `om`) and **12 promoted** (`as`, `fo`, `fr`, `ji`, `ka`, `km`, `ky`, `ml`,
`mn`, `mo`); **82 languages are excluded as mixed-instrument** and become comparable only once B and C are settled.

So D is not "invent a score": it is **adopt the quantile mapping, accept or contest its 20 named language changes, and
resolve the 82 mixed-instrument languages**. The naive formula is documented and rejected for being generous. The "47
demotions" this plan previously quoted came from a different veto-based variant and is **not** this measurement.

### G — three intents recorded as pending, no calls

1. **38 partial** (RED because some family is unmeasured, possibly a heavy family small hybrid never selects): refuse, or
   exempt from the four-family floor for a two-family delivery claim?
2. **57 unmeasurable**: best-effort fallback (today's behaviour) or refusal? "Cannot measure" is not "is bad".
3. **8 capped-by-heavy**: refuse in small hybrid when extended hybrid could serve them?

Recorded as unanswered. They change what users see, not what can be measured.

### Effect on the cost table

| item | judge calls |
|---|---|
| A | **0** (cancelled) |
| B register v3 source | 0 |
| C judge cohort | **0** (declare, no re-judge) + thinking pin (0 calls, one instrument decision) |
| D score policy | 0 + adopt quantile mapping, review 20 named changes, resolve 82 mixed-instrument |
| E representative cell | 0 |
| F status settlement | **506–513** |
| G | 0 |
| **total** | **506–513 judge calls**, one instrument decision (C.1 vs C.2), one tier-mapping decision (D) |

---

## Decisions answered (operator, 2026-12-13) and their measured scope

| # | decision | answer |
|---|---|---|
| D | which score mapping | **neither yet — build both and show the per-language tier diff first** (0 calls) |
| E | representative translation | **strict** — resolve 92 cells (1 stale `xsr-Tibt` + 91 unverifiable provenance) |
| C | thinking pin | **C.1** — declare `thinking: medium` beside the policy, `judge_policy_v3.json` byte-identical, instrument `ec907e04` stays canonical |
| 475 | null `meta.options` | **re-measure them** |

### The 475 re-measurement is 6 cells, not 475 — measured

`meta.options` is null on 475 metas, but a *cell* only needs re-measurement when **all** of its scored canonical
evidence is unprovable. Measured across the 540 cells:

| cell status | count |
|---|---|
| at least one options-bearing meta (temperature 0 provable) | **324** |
| scored **only** from null-option cells → must be re-measured | **6** |
| no canonical scored verdict at all | 210 |

So the approved decision costs **6 generations and 12 judge calls** (two concordant verdicts each), not the ~475 cells
and ~950 calls that the raw null count implies. Most of the 475 metas belong to cells that also carry a provable verdict.

### Correction to a number produced while measuring this

A supporting line of the same script reported a partition of "350 settled / 30 single / 11 conflict". **That is wrong
and is discarded**: the script grouped verdicts by their options JSON instead of by `translation_sha256`, so two
different arms sharing a decoding profile counted as the same bytes. The only partition this plan may quote is the one
computed with a **declared representative** (section E), which is `176 / 208 / 7 / 149` under directory-order selection
and must be **recounted** once strict E is implemented. No count in this document should be treated as final until
that recount exists.

### Cost after the four answers

| item | judge calls |
|---|---|
| D mapping (both built, per-language diff, then decision) | 0 |
| B register v3 source | 0 |
| C.1 thinking declaration | 0 |
| E strict representative + resolve 92 cells | 0 where inference proves the directive; the residue feeds the recount |
| 475 → measured to 6 cells, re-measured | **12** |
| F status settlement | **506–513, to be recounted under strict E** |
| G | 0 |
| **total** | **~518–525** until the strict-E recount replaces F's number |

---

## Phase 1 result — the score is a minor lever; the knockout is the decision

`eval/scripts/diff_tier_mappings.js` → `eval/reports/tier_mapping_diff_2026-12-13.md` (+ `.json`). 270 non-source
languages, canonical instrument, strict representative selection (**10 cells** rest on a verdict with no recorded
directive hash and are flagged, not hidden).

Language level, best of the two small families:

| variant | up | down | unchanged | no v3 evidence |
|---|---|---|---|---|
| naive × any-veto | 68 | 54 | 81 | 67 |
| **naive × language-failure-only** | **160** | **1** | 42 | 67 |
| quantile × any-veto | 65 | 54 | 84 | 67 |
| quantile × language-failure-only | 69 | 47 | 87 | 67 |

**Three things this settles, none of them by argument:**

1. **The score barely matters relative to the knockout.** Under v3's own veto, naive and quantile move almost the same
   number of languages (68/54 vs 65/54) despite differing by ~4.5 points of median score. Whichever score is chosen, the
   knockout is what decides.
2. **The naive score with a lenient knockout is unusable**: **160 promotions against 1 demotion**. A mapping that
   promotes 160 languages is not a policy, it is a rubber stamp — and it is the clearest evidence yet that the naive
   formula (median 9.6) is too generous to ship.
3. **`quantile × language-failure-only` is the only variant that moves both ways in a measured proportion** (69 up / 47
   down). It is not thereby correct: its 47 demotions need the same scrutiny as its 69 promotions.

**Also found:** 67 languages have **no v3 evidence on either small family**, and `cells[fam].selected` is null for a
large share of the rest — so the "current tier" baseline itself is missing for many languages, which is why the dataset
sits at 73 unsupported / 95 indeterminate.

**Decision D remains open, and it is now a decision about the KNOCKOUT, not the score**: v3's `any critical row` veto is
stricter than v2's `script >= 9 && ph >= 7`, and the diff shows that choice, not the score, sets the outcome.

---

## Progress log (night run)

- **Phase 1 — done** (`3b86a3bf`). Single tier rule in `lib/tier_rule.js` (exporter + checker import it; exporter output
  byte-identical, checker 23/4/0). `lib/v3_tier.js` bridges v3 → score/script/ph. `diff_tier_mappings.js` produced
  `eval/reports/tier_mapping_diff_2026-12-13.{md,json}`. **Finding: the knockout decides, not the score** (naive vs
  quantile move 68/54 vs 65/54). `naive × language-failure-only` promotes 160 and demotes 1 — unusable.
- **Phase 2 — done.** v3 is a registered exporter source behind `--include-v3`; writes
  `routing_dataset.v3.json`, never the shipping artifact. Directive identity decides `kind`: matching hash → `steered`,
  superseded → `variant` (recorded, never selected), no directive → `base`. Declared reviewer
  `openai/gpt-6.2-sol` (decision C). 2,046 candidates added, 482 cells selected from v3, 845 other-instrument
  verdicts skipped. Default path verified **byte-identical**; `directive_lint_allowlist.json` no longer rewritten by a
  v3 experiment. `check_v3_source.js` gates that the shipping dataset stays v3-free and that the candidate declares its
  mapping/knockout — proved by injection (1 injected cell → FAIL), restored clean.
- **Next: Phase 3** — strict-E representative rule inside the audit, then recount the settlement partition and replace
  F's provisional 506–513.

---

## Phase 3 result — the strict representative rule makes the settlement number 675, not 506

`audit_small_hybrid_coverage.js` rebuilt with the instrument pin, sibling-meta provenance, strict-E representation and
the concordance rule. 270 non-source tags × 2 families = **540 cells**, canonical instrument only:

| state | cells |
|---|---|
| SETTLED_SCORED | **10** |
| SETTLED_REFUSED | **4** |
| SINGLE (one verdict on the representative bytes) | **374** |
| CONFLICT (verdicts disagree on identical bytes) | **3** |
| NONCANON_ONLY (evidence exists, but not on the current instrument) | **144** |
| NOTHING | **5** |
| SOURCE (`en`, excluded) | 2 |

**Minimum additional judge calls: 675** = 374 single + 3 conflict + 2×144 non-canonical + 2×5 nothing (the five also
need generation).

**Why this is bigger, not smaller, than the provisional 506–513:** that number was produced by allowing *any*
`translation_sha256` within a cell to supply concordance — the post-hoc selection the operator's strict decision
forbids. Under strict-E, the representative is one specific translation, and almost nothing in the repository has been
judged twice **on the same bytes**: 374 cells have exactly one verdict, and only **14 cells in total** are settled.

**That is the real state of the evidence, and it is a finding in its own right:** 2,891 v3 verdicts exist, and 14 cells
meet the standard the plan set. Any claim that the small hybrid is "measured" rests on 374 single draws and 144 cells
judged only by a superseded instrument.

**Provenance gaps found:** 10 settled/single cells have no recorded options (they feed Phase 6), and 1 has an unverified
directive.

- **Phase 4 — driver built, BLOCKED at staging.** `settle_cells.js` selects the next settlement draws, copies the
  representative translation **byte-for-byte** and records the expected `translation_sha256`; on a 3-cell pilot every
  staged file hashed to the audited sha, which is the property the whole concordance rule depends on. It is blocked
  because `stage_steering_arm_runs.js` **re-serialises** rows (`delivery: 'raw'`, model, renamed fields), so the staged
  file's sha differs from the original and the draw would not be concordant. Along the way it exposed a real tooling
  defect — `cellShape`/staging read only index-keyed objects, so **array-form translations could never be staged or
  re-judged** ("0/44 rows"); fixed in `lib/cell_shape.js`. The viable path is identified and does not need staging at
  all: drive the judge worker with explicit `--trans`/`--out`, exactly as `run_pilot.js:231` does. One more step.
- **Phase 5 — done.** `eval/judge_instrument_declaration.json` declares `openai/gpt-6.2-sol @ medium` on
  `ec907e04beca07b5`, with composition hashes for the prompt, policy and validator, and the reason the effort is
  declared **beside** the policy rather than inside it (editing the policy would orphan all 2,891 verdicts).
  `check_judge_effort.js` verifies the declaration against disk and against every canonical verdict: **2,046 checked, 0
  contradicting**. Proved by injection — declaring `high` instead of `medium` failed **2,046 of 2,046**, then restored.

- **Phase 4 — UNBLOCKED and proven.** The settlement re-judge now works end to end via the worker's own `--trans`/`--out`
  path (never through staging, which re-serialises and would change the bytes). Two real defects were found and fixed on
  the way: `runState.cellState` requires an **array** translation while `cellShape` required an object, and the pool
  silently dropped cells whose sibling `meta` was missing — `skipped.invalid` was not in its log line at all, so it
  reported "drained to zero" when it meant "I could not read these". Both are fixed; the pool now says
  "3 not stage-complete". A metas-path mismatch (`RUN_ROOT/meta` = `eval/runs/settle-1-V/meta`, not the steering-
  prefixed dir) was the last piece.
  **First real settlement draw spent 1 call**: `bjn-Latn`/9B re-judged from byte-identical bytes and the cell is a
  **2–1 split** — the identical-bytes instability reproduced on a cell selected for exactly that reason. Under the plan's
  rule a persistent split is `indeterminate`, so the audit still needs an `INDETERMINATE` state distinct from `CONFLICT`
  (next small step, 0 calls).
- **Phase 7 part 1 — done.** `eval/runs/steering-settle-1/_coverage_exclusions.json` declares the 9 gaps (per-tag other
  small family + the two heavy families) with kinds and reasons; `check_measurement_coverage.js --round=settle-1`
  passes: "every measured tag covers 4 families, or its gap is declared with a reason".
- **Phase 7 part 2 — done.** The three RED intents are recorded as pending operator decisions
  (`red-38-partial`, `red-57-unmeasurable`, `red-8-capped`); `check_operator_decisions.js` reports 5 decided / 4 pending.
- **Phase 7 part 3 — blocked on D.** Re-recording the red-set sidecar and the pinned counts (`LanguageRoutingTest`,
  `SteeringSnapshotTest`) requires a dataset change, which is exactly what decision D (mapping + knockout) has not yet
  authorised.
- **Remaining:** cost at the current 675 is the settlement sweep (each draw ~30 s, so the full sweep is a long run to be
  launched deliberately in a visible console with its ceiling stated); `INDETERMINATE` state; Phase 6's 6 cells
  (12 calls); Phase 7 part 3 after D; the delivery report.

- **Phase 6 — in flight.** The five baseline cells are generated at the reference profile and staged row-complete with
  `options` recorded, so temperature 0 is proven for them. Two draws over the same bytes are being judged (10 calls,
  `phase6-P6base-v1` then `-v2`). `ms-Arab`/12B **truncated at 24/44 rows** with a 29-word directive at
  `num_predict 512`; staging refused it and it is recorded as a **generation failure to retry**, not as a measured cell.
  *Process note:* my first watcher died on a PowerShell quoting error and reported the task as failed while the judge pool
  was still busy — the watcher's exit status is not the run's. Checked the pool state file before concluding anything.

- **Phase 6 — DONE. 3 settle, 2 flip, on identical bytes.** Five freshly generated baseline cells, judged twice over the same
  `translation_sha256` at the reference profile with `options` provably recorded:
  `lu` scored/scored → **settled**; `iu-Cans` `language_failure`/scored and `sc` scored/`language_failure` → **flip**;
  `tw` and `za` have only draw 1 (their second draw has not been taken — the launcher string failed to resolve and spent
  nothing). `ms-Arab` remains a generation failure (24/44 rows).
  **This is the important finding of the night run:** the identical-bytes status instability reproduces on cells
  measured *tonight at the reference profile*, so it cannot be dismissed as stale decoding. It also means the 674-call
  settlement estimate is optimistic — flipping cells need a third draw and some will land `INDETERMINATE`.
- **Night run stopped here by context, not by decision.** Everything is committed. Remaining work is gated on decision D
  (mapping + knockout) and on a stated ceiling for the settlement sweep.

### Phase 6 final counts (five cells, two draws each, identical `translation_sha256`)

| cell | draw 1 | draw 2 | outcome |
|---|---|---|---|
| `lu` | scored | scored | **settled scored** |
| `tw` | scored | scored | **settled scored** |
| `za` | scored | scored | **settled scored** |
| `iu-Cans` | `language_failure` | scored | **flipped** |
| `sc` | scored | `language_failure` | **flipped** |

**3 settled, 2 flipped, 0 incomplete.** `ms-Arab` remains a generation failure (24/44 rows at `num_predict 512` with a
29-word directive) and is recorded as unmeasurable at the reference profile rather than as a measured cell.

**The flip rate on this small, clean sample is 2/5 = 40 %.** That is the number the settlement sweep has to be budgeted
against: at that rate, roughly two in five cells needing a second draw will need a third, and some will end
`INDETERMINATE`. The 674-call estimate is a floor, not a total.

## FINAL RATING RULE (operator, 2026-12-13) — supersedes the 0–10 score in section D

The 0–10 intermediate score is retired for the small-hybrid tier. The tier is decided directly from the harm budget
of a cell. `harmRate = harm / (N × 100)` where `harm` comes from `severity_rank.rowRanks` and the declared ladder
(`eval/steering/severity_ladder.json`: critical 100, major meaning 10, grammar 3, form 1, clean 0).

**A cell is `NOT_RECOMMENDED` if any of:**
- cell status is `language_failure` (whole cell wrong language / untranslated ≥ 80 % of rows);
- `script_fidelity < 9.0` (script contamination or drift);
- `placeholder_markup_integrity < 7.0`.

**Otherwise, by harm budget:**

| rating | harmRate | plain meaning on a 44-row cell |
|---|---|---|
| EXCELLENT | ≤ 0.0231 | ≤ ~1 critical defect equivalent (≤ 102 harm points) |
| GOOD | ≤ 0.0687 | ≤ ~3 critical defect equivalents (≤ 302 harm points) |
| ACCEPTABLE | ≤ 0.1205 | ≤ ~5 critical defect equivalents (≤ 530 harm points) |
| NOT_RECOMMENDED | > 0.1205 | more than ~5 critical defect equivalents |

The cut points are the rebuilt quantile anchors' score equivalents inverted at 9.0 / 7.5 / 6.0, so `6.0 ⇔ 0.1205`,
`7.5 ⇔ 0.0687`, `9.0 ⇔ 0.0231`. The anchors were rebuilt with the production harm function (severity-adjusted
`rowRanks`) over the canonical small-family population only; the earlier anchors (code-only ranking, mixed-instrument
fit) are rejected and must not be used.

**Deliberately NOT included:** the "strict gates" proposed by the flash reviewers and Kimi 1 (any critical unreadable
or placeholder row → NOT_RECOMMENDED; U/N ≥ 0.1 → NOT_EVALUATED). That is the any-critical-row veto the operator
already rejected when choosing *language-failure only* as the knockout. Decision: **no** — it would cost 13 languages
(`cnr, cs, az, my, eu, jv, lo, ml, mt, tl, …`) and reinstate a veto by another name.

**Caveat the delivery report must carry:** the cuts inherit v2's 6.0 / 7.5 / 9.0 placement in-sample on the canonical
small-family population. The rating is a declared policy repricing in harm units, not an externally validated quality
scale.

---

## SHIP RUNBOOK — the plan as it must now be executed (2026-12-13 evening)

This section is the current plan. Anything above that contradicts it is history (kept on purpose). It supersedes the
`Status:` line at the top, the `D — the harm → 0–10 translation` section, the provisional 506–513/674/675 costs, and
every "blocked on D" or "pending" sentence written before the decisions of 2026-12-13.

### Current state, measured (not remembered)

| fact | value | source |
|---|---|---|
| decisions recorded | 12 decided, 1 open (`red-8-capped`) + `variance-model` | `eval/steering/operator_decisions_2026-12-13.json` |
| cell states (540 cells, canonical `ec907e04`) | SETTLED_SCORED 10, SETTLED_REFUSED 4, SINGLE 374, CONFLICT 2, INDETERMINATE 1, NONCANON_ONLY 144, NOTHING 5 | `eval/reports/small_hybrid_coverage.json` |
| settlement staged | 525 cells, 673 calls planned, ceiling 1011 | `eval/runs/steering-sweep-1/_sweep_manifest.json` |
| held back by the judge | **9 stale-prompt cells** (`v4-placement-in-system`), listed in `_stale_prompt_cells.json` | `cellState` returns `stale-prompt` |
| held back, no translation anywhere | **1 cell** `grt-Beng/translategemma-12b` | `_sweep_manifest.json:missing` |
| already spent on the sweep | 3 canonical verdicts (`aa`, `ab`, `ae` on 12b) — valid, count at re-audit | `eval/runs/steering-sweep-1-V1/verdicts_v3` |
| same-bytes disagreement | 10 of 236 repeated-judgement pairs tree-wide (4.2 %); small fresh sample 2/5 | computed 2026-12-13 |
| product side | `RoutingMode.SMALL_HYBRID` exists, is the default and never escalates | `RoutingMode.kt`, `TranslationSettingsService.kt` |

### Decisions this runbook is built on (all operator, 2026-12-13)

- **Rating:** no 0–10 score. `NOT_RECOMMENDED` if `language_failure`, `script_fidelity < 9.0` or
  `placeholder_markup_integrity < 7.0`; else by `harmRate`: **EXCELLENT ≤ 0.0231, GOOD ≤ 0.0687, ACCEPTABLE ≤ 0.1205**,
  above 0.1205 NOT_RECOMMENDED. Strict gates (critical unreadable/placeholder veto, U/N ≥ 0.1) are **not** adopted.
- **Knockout:** language-failure only.
- **Instrument:** `ec907e04`, reviewer `openai/gpt-6.2-sol` @ medium declared beside the policy; tag identity +
  temperature 0 accepted (no digest).
- **Settlement:** re-judge the 144 old-ruler cells and run the full sweep — 696 calls authorised, ceiling 1011.
- **RED:** refuse the 38 partials (four-family floor stands); refuse the 57 unmeasurable; the 8 capped-by-heavy are
  refused in small hybrid with an extended-mode hint.
- **Runtime contract:** `GeneratedCell` carries `harmRate` (lower better) instead of the 0–10 score; `ModelRouting` and
  `Severity` rank and display by it. **Heavy families (27b, 35b) carry no `harmRate` and are recorded unmeasured** in
  the regenerated table until re-judged on v3 — extended hybrid has no measured heavy families at this delivery.
- **ms-Arab:** one retry at `num_predict 1024`, then declare unmeasurable at the reference profile.
- **`src/`:** authorised **after the sweep**.

### Work still to do, in order

**S1 — DONE (0 calls).** `red-8-capped` decided: refuse in small hybrid with an extended-mode hint. `variance-model`
closed as not needed for this delivery.

**S2 — Implement the final rating rule in code (0 calls; this is missing from every earlier phase).**
- `eval/scripts/lib/v3_tier.js`: delete `scoreNaive`, `scoreQuantile` and the **rejected old anchors**
  (`0.0011…0.8034`); return `harmRate`, the tier from the cuts, and the two sub-scores.
- `eval/scripts/lib/tier_rule.js`: the three cuts live here once, exported; the exporter and the checker import it.
- `export_routing_dataset.js`: v3 candidate carries `harmRate` and the tier; it must not invent a 0–10 score.
- A checker that fails by injection if a cut, the knockout or the instrument drifts.
- `eval/scripts/lib/run_state.js` `cellState`: null `meta.options` currently **skips** the temperature check; under
  temperature 0 it must fail as unproven (10 representative cells: 8 settled, `sc`/`za` 9b staged). Re-audit after.
- **Runtime consequence to settle here:** `GeneratedCell.score: Double?` is load-bearing —
  `ModelRouting.kt:186,203` require `cell.score != null` for a measured cell, and `Severity.kt:155,171-181,215,221-223`
  rank and display by it. With no 0–10 score these must move to `harmRate` (lower better) or the contract must carry a
  declared presentation value. This is a `src/` change and needs the sweep authorisation to be in hand.

**S3 — Close the generation gaps (local, free).** The **64 v2-only languages** = 128 cells = **124 NONCANON_ONLY + 4
NOTHING**, and they are **already staged in the sweep** (2 draws each = 256 calls inside the 673 planned): no extra
generation, no extra judge calls. 9 of those cells are stale-prompt and need regeneration. Regenerate the **9 stale-prompt cells** at the reference profile
(they were generated under `v4-placement-in-system` and the judge refuses them): `ja/ko/ss/uk` on 12b and
`ik/ja/ko/rhg-Latn/uk` on 9b. Generate `grt-Beng/translategemma-12b` (no translation in any run). Run the ms-Arab retry.
All must record `options` (temperature 0) in meta.

**S4 — Resume the settlement sweep (693 of the authorised 696 calls left; ceiling 1011).**
- The launcher must read meta from `eval/runs/<run>/meta` (the bug that drained the first launch to zero);
  the fixed `run_sweep_judge.bat` does this by copying `steering-sweep-1/meta` into `sweep-1-V1/meta` and `-V2/meta`.
- Do **not** re-stage from scratch: `steering-sweep-1` holds 525 staged cells; the already written 3 verdicts must not be
  re-bought (the pool skips judged cells). Add the freshly generated cells to the stage in their own round.
- After the sweep: re-run `audit_small_hybrid_coverage.js --write`. Any cell still disagreeing after two draws takes a
  third draw; a persistent 2–1 split is `INDETERMINATE`, never a capability verdict. Control the total against 1011.

**S5 — Build and promote the shipping dataset (0 calls).**
- `node eval/scripts/export_routing_dataset.js --include-v3` → `eval/dataset/routing_dataset.v3.json`.
- Read the per-language result: tiers by the final rating rule, the 67 languages with no canonical evidence, the RED
  populations. This is the review gate before the promotion.
- Promote the v3 export to `eval/dataset/routing_dataset.json` — **this promotion is the ship act**. Update
  `check_v3_source.js`, whose current job is "shipping dataset stays v3-free until D is made"; D is made, so its new job
  is to assert the shipping dataset declares the v3 source, the instrument `ec907e04`, and the rating rule.

**S6 — Regenerate Kotlin, tests and sidecar (`src/` authorised after the sweep).**
- `node eval/scripts/generate_routing_kotlin.js` (determinism: `--check` clean, `git diff` reviewed).
- Update the pinned assertions that will fail: `LanguageRoutingTest` (271 languages, redFloor 73, `SteeringGenerated`
  123), `RoutingSnapshotTest`, `SteeringSnapshotTest`; re-record
  `eval/steering/routing_small_hybrid_red_set.json` + `.sha256` with the new `datasetId`.
- Runtime behaviour from the decisions: the 57 unmeasurable become refusals (today `LocalAiTranslationService.kt:191-199`
  is a best-effort fallback — this flips); the 38 partials stay refused by the four-family floor; `red-8-capped` per S1.
- Declare the exclusions for the shipping round and pass `check_measurement_coverage.js`.

**S7 — Gates and delivery report.**
- Run and record: `verify_routing_contract.js`, `check_v3_source.js`, `check_judge_effort.js`,
  `check_operator_decisions.js`, `check_unmeasured_targets.js`, `check_measurement_coverage.js`,
  `generate_routing_kotlin.js --check`, the Kotlin test suite.
- G.4: one command reproduces the whole claim (table, tiers, exclusions, directive identity) and fails on drift.
- Rewrite `eval/reports/small_hybrid_delivery_2026-12-13.md` as the **delivery claim**, not the earlier warning: what
  shipped, the rating rule, the settled counts, the population statement (88/123 directives on 12b and 106/123 on 9b
  move harm less than judge noise), and the limits — tag identity with no digest, cuts fitted in-sample, judge
  same-bytes disagreement 10/236.

### Data inventory (deep review, 2026-12-13) and residual gaps

**On disk, two small families:**
- 2,248 v3 verdict files: **1,796 canonical `ec907e04`** (12b: 811 scored / 198 language_failure; 9b: 528 scored /
  259 language_failure), 429 older instrument, 10 older, 10 fixture, 3 quarantine.
- 540 cells: SETTLED_SCORED 10, SETTLED_REFUSED 4, SINGLE 374, CONFLICT 2, INDETERMINATE 1, NONCANON_ONLY 144,
  NOTHING 5 (SOURCE 2). Audit `minimumAdditionalCalls` 674. Re-audit pending: the audit last ran 01:18, before
  Phase 6's five baseline re-measures were counted and before the 3 sweep verdicts (`aa`, `ab`, `ae` 12b).
- Staged for settlement: 525 cells (673 calls) + 1 cell with no translation anywhere (`grt-Beng/12b`, 2 calls) = 675.
- **9 stale-prompt cells** the judge refuses (`v4-placement-in-system`): `ja ko ss uk` on 12b; `ik ja ko rhg-Latn uk`
  on 9b.
- **64 v2-only languages = 124 NONCANON_ONLY + 4 NOTHING cells: the same cells already staged** for the old-ruler
  re-judge. No extra generation and no extra judge calls — the earlier "+128 generations / +256 calls" was wrong
  (it treated "no canonical verdict" as "no translation").
- 10 representative cells have `optionsRecorded: false` (dz, or, lu, ms-Arab on 12b; lif-Limb, lu, na, sc, tw, za on 9b).
  Phase 6 re-measured 6 of them (lu sc tw za iu-Cans on 9b, ms-Arab on 12b): 3 settle, 2 flip, 1 truncated. The other
  4 (dz/12b, or/12b, lif-Limb/9b, na/9b) have an options-bearing verdict on another translation.
- 20 representative cells were measured on the **base tag** (`translategemma:12b` / `index-translate:9b`), not `-opt`.
  Operator decision A accepts tag identity; recorded as a limitation, not a blocker.
- 1 unverified directive: `xsr-Tibt/12b`. ms-Arab/12b audit state is still `SETTLED_SCORED` from the unprovable
  `ms4-A0r2` run while Phase 6 recorded truncation — the retry decides which record stands.
- **Legacy "v2" is two campaigns and its temperature is only partly recorded.** The 2026-11-09 plan is the **25-string**
  campaign (eval/translations 25 rows, 2026-11-10; eval/verdicts 924 files reviewed by gemini-3.8-flash-high,
  2026-11-10..12); its runner `run_ollama_translations.js:341` pins `temperature: 0.0`, and
  `eval/plans/2026-11-10-translategemma-quality-evaluation-plan.md:83` says `PARAMETER temperature 0.0`. The
  `steeredshipped` v2 evidence is a different **44-row** campaign (reviewer glm-5.3, Nov 18) whose translation files are
  bare arrays with **no provenance at all** (no model/options/temperature). The Dec sweeps log `temperature=0`;
  the only 0.1 run is `arm-t01-temperature-0.1` (quarantined). So v2 is not 0.1, but only the 25-row half is provable —
  another reason it is not load-bearing for the delivery. A `cellState` hole remains: null `meta.options` skips the temperature check, so
  10 representative cells with `options: null` (8 settled, `sc`/`za` 9b staged) are not temperature-proven.

**Generate (local, free): 9 stale-prompt cells + `grt-Beng/12b` + ms-Arab retry = 11 generations. Judge: 675 calls
(3 spent) + third draws within the 1011 ceiling. Nothing else is generated.**
### What this makes the realistic shipping path

S1 (a decision) → S2 (code, no spend) → S3 (generation, free) → S4 (≈670 judge calls, hours, visible console) →
S5 (export, review, promote) → S6 (Kotlin, tests, sidecar, runtime) → S7 (gates, delivery claim).

Nothing is blocked on a decision any more. **Execution is on hold by operator ruling**; the remaining input is the go to
start S2 (code, 0 calls) and then S3/S4.

## Ship run log (2026-12-14/15) — execution after the operator lifted the hold

- **S2 done (`9583427d`, `f55babc5`).** `lib/tier_rule.js` carries `HARM_RATE_BOUNDS {0.0231, 0.0687, 0.1205}` +
  `deriveTierFromHarmRate`; `lib/v3_tier.js` no longer has a 0–10 score (the quantile anchors and naive score are
  deleted); the exporter's `--include-v3` mode is v3-only, heavy families unmeasured, candidate carries `harmRate`
  and no score, selection is restricted to audit SETTLED cells on the audited representative sha; `check_v3_source.js`
  rewritten to the new contract; new `check_rating_rule.js` (cuts, boundaries, knockout = language-failure only,
  instrument recomputed from composition, injection self-test `--inject=cut|knockout|instrument`);
  `run_state.cellState` now returns `temperature-unrecorded` when `meta.options` is null (also `check_run_coverage`);
  `check_rating_rule.js` proved by injection.
- **S2 audit rebuilt on qualification** (`audit_small_hybrid_coverage.js`): a translation can supply a status only if
  it is COMPLETE under cellState (44 rows, prompt v5, options recorded, temperature 0) and STRICT-E (current
  directive hash / baseline). States after re-audit: SETTLED_SCORED 11, SETTLED_REFUSED 4, INDETERMINATE 1,
  SINGLE 328, CONFLICT 2, NONCANON_ONLY 188, NOTHING 6 → **718 calls** (was 670); `optionsRecorded` gaps 0.
  **Finding: 43 SINGLE + 5 SETTLED/REFUSED cells had their canonical verdicts on translations whose meta has
  `options: null`** (temperature unproven); their qualified representative is the regen-2026-12-04 v5 translation.
- **S3 generation — 6 cells, not 11.** Of the 9 stale-prompt cells only 3 had no v5 translation; the other 6 plus
  or/lu/lif-Limb/na already have complete v5 temperature-0 translations from `regen-2026-12-04` (strict-E,
  directives match). The six cells with no qualifying translation at all: `ss/translategemma-12b`,
  `pi/translategemma-12b`, `grt-Beng/translategemma-12b`, `ik/index-translate-9b`, `rhg-Latn/index-translate-9b`,
  `ber-Tfng/index-translate-9b`. Local generation at the reference profile hits Ollama's safety guard
  `HTTP 500 "prediction aborted, token repeat limit reached"` (100 identical tokens, deterministic at temperature 0)
  on one row of each cell (replayed directly: ss row 15 gives 500 on both `translategemma:12b` and `:12b-opt`).
  Recorded in `eval/runs/steering-s3gap/_generation_failures.json`; those 6 cells stay `NOTHING` (unmeasured).
  `ms-Arab` retry at num_predict 1024 stalled at row 41 with the same guard; the cell still has the qualifying
  regen-2026-12-04 translation (44 rows complete, directive e9eb3d56, options temperature 0) → NONCANON_ONLY, judged.
- **S4 started.** Re-staged from the qualified audit: 518 cells, 706 draws (S1 518 + S2 188), 3 already-judged kept.
  Persons: `sweep_settlement.js` rewritten to copy the audit-named sha byte-for-byte; `run_sweep_judge.bat` reads the
  counts from the manifest (workers=2, per-arm call cap = draws+25, total ≤ 1011). Launched in a visible console.
- **S4 paused by provider outage, resumed twice, completed.** 329 verdicts were written, then router.9d3.de went 503
  (`eval/runs/sweep-1-V1/_provider_outage.json`); the pool paused gracefully. Resumed 06:45 (ChatGPT window reset):
  V1 finished **516/518** (2 cells exhausted the 3-attempt cap on model-shape failures: `fj`, `or` 12b), V2 reached
  61/188 then the usage window closed again at 07:25 (124 provider refusals counted as invalid answers — one per
  cell). Harness hardened: `lib/judge.js` now rejects a provider usage-limit envelope (exit 0, empty text,
  `errorMessage`) as `kind=window`; `judge_pool` treats `window` as terminal (exit 4, cell requeued, no attempt
  consumed). Resumed 11:58: V2 finished 124/124 (0 invalid). Audit after V1+V2: SETTLED_SCORED 400,
  SETTLED_REFUSED 114, INDETERMINATE 16, SINGLE 1, CONFLICT 1, NONCANON_ONLY 2, NOTHING 6.
  `run_sweep_judge.bat` fixed to treat exits 2/3 (blocked/exhausted cells skipped) as "continue to V2" and a
  duplicated block removed.
- **S4 final rounds.** `sweep-1-T` (19 cells, 21 draws: 13 conflicts + 4 singles + 2 non-canon × 2): 16 done,
  2 invalid (fj/or), third draw turned conflicts into INDETERMINATE (17 with the pre-existing 3). `sweep-1-T2`
  (aa conflict, xsr-Tibt single, fj/or retried): aa → INDETERMINATE; xsr-Tibt skipped (attempt cap), unblocked and
  run in `sweep-1-T3` → settled. Final audit: SETTLED_SCORED 401, SETTLED_REFUSED 114, INDETERMINATE 17,
  NONCANON_ONLY 2, NOTHING 6, SOURCE 2. **Spend 956 of 1011 calls** (417 + 193 + 7 + 187 + 125 + 21 + 3 + 3).
- **S5 done.** Export (`--include-v3`): 515 measured cells (12b 258 / 9b 257), dataset `dsv-f8ae693e8af2b9b4`;
  review gate: tiers EXCELLENT 50 / GOOD 86 / ACCEPTABLE 43 / NOT_RECOMMENDED 336; support 108 SUPPORTED /
  162 INDETERMINATE; RED 160 = 140 floor + 20 partial + 0 capped + 2 unmeasurable; 114 knockouts; 123 directives.
  Two strict-E cells (`ms-Arab`, `xsr-Tibt` on 12b) were being demoted to `variant` because the exporter read the
  meta beside the verdict directory (a stale leftover `steering-sweep-1-V*/meta`) instead of the judge pool's
  `sweep-1-V*/meta`; exporter now checks the pool meta dir first and the stale leftover dirs were removed.
  Promoted (`cp routing_dataset.v3.json routing_dataset.json`); `check_v3_source` ok; `record_red_set --write`
  recorded `dsv-…` sidecar. `verify_routing_contract.js`: 16/16 PASS (support rule aligned to the exporter's
  measurement-based 4-family rule; directive hash/provenance checked on the selected cell; red-set check returns
  true on success).
- **S6 in progress.** `generate_routing_kotlin.js` regenerated (`--check` ok, 4 files, `dsv-f8ae693e8af2b9b4`);
  coverage exclusions for `sweep-1` written (536 heavy + 18 small-family gaps); `check_measurement_coverage
  --round=sweep-1` ok. `check_unmeasured_targets.js` record updated to the truth: only `tk-Cyrl` and `sc`
  (36 of 38 got measured; checker accepts plain-language tags). Tests rewritten to the v3 facts: `SeverityTest`,
  `ModePolicyTest`, `ModelRoutingTest`, `LanguageEvidenceReportTest`, `LanguageRoutingTest`,
  `SeverityFamilyScopeTest`, `TranslationPolicyTest` (+ red-57 default refusal test), `HeavyModelSpilloverLiveTest`
  (override enabled; 35B unmeasured), `routing-snapshot.txt` regenerated (515-cell dataset; 0 heavy lines; 138
  SMALL floor / 108 NONE / 25 NOT_MEASURED; EXTENDED 163 NOT_MEASURED). Clean test run in flight.
- **S7 (report).** `eval/reports/small_hybrid_delivery_2026-12-13.md` rewritten as the delivery claim;
  `reproduce_small_hybrid_claim.js` → all 10 gates ok, `claim reproduces: ok`.
- **S6 closed.** Kotlin suite with `--no-build-cache --rerun-tasks` (fresh compile): **404 tests, 6 skipped
  (opt-in live), 0 failed**; snapshot golden 515-cell. Live `HeavyModelSpilloverLiveTest` remains opt-in and is
  environment-bound (llama-server `std::bad_alloc` with 20 GB free < 22.3 GB). `reproduce_small_hybrid_claim.js`
  re-run after the suite: all 10 gates ok, 16/16 routing-contract checks.
- **Post-runbook UI review and fixes (2026-12-15/16, operator-authorized production edits):**
  wizard dialog now offers **Not now** (cancelAction → "Skip setup?" popup) with no stray OK; Extended hybrid **hidden**
  from wizard and settings (stored EXTENDED resolves to Small hybrid; no 27B/35B required/optional rows, no heavy
  promotions); Mode page layout/operator-advice copy fixed; Done summary "target languages"; Files/Context wrapped;
  Languages search label + selected count + non-nested locale labels; Settings Advanced title duplicate removed,
  Test translation honours routingMode + below-bar override, Advanced routing can return SPECIFIC → Small, SPECIFIC
  users see their own required family, temperature label, machine tooltip, below-bar checkbox copy; tool window shows
  the severity suffix in the details card, humanised Status column, "Delete translation" action; **below-bar refusal
  now covers all 160 RED languages in Small and Extended (partials included)**; unmeasured (`sc`, `tk-Cyrl`) still
  refused by default; snapshot golden updated (180 lines: 20 partial Small + 160 Extended → RED_FLOOR).
  Kotlin suite: 407 tests, 6 skipped (opt-in live), 0 failed.

## 2026-12-18 update — live re-settlement + sc shipment (operator-authorized)

- After the steering-gap waves, `reproduce_small_hybrid_claim.js` failed table reproduction (shipping
  `dsv-f8ae693e8af2b9b4` vs regenerated `dsv-22e8a2618a503639`; 181 cells shifted to gap runs on the same audited
  bytes; 27 harm changes, 3 tier drops, 4 best-family swaps). Operator Q&A on 2026-12-18 chose
  **"Re-settle live + ship sc"** (up to 116 table judge calls + 1–2 sc calls; regressions reviewed allowed) and
  separately **"Authorize shipping sc"**.
- Live audit was settled: 99 SINGLE + 1 CONFLICT staged; round1 100 calls gave 96 valid + 2 invalid + 2 pending;
  resume 5 calls finished 4 singles; third draw 1 call made `mni-Beng/12b` INDETERMINATE. Table total **106/116**
  calls (~$2.3195), all remaining SINGLE/CONFLICT resolved; `fj/or` NONCANON remain at attempt cap; 6 NOTHING
  generation-blocked.
- `sc` directive (24 words) added to `custom_steering_instructions.json`; same-byte confirmation (`resettle-sc-V1`)
  1 call (~$0.0350): scored harm 405, ACCEPTABLE, script 10, placeholder 10; sc/12b SETTLED_SCORED; sc/9b NOTHING.
  Final audit: SETTLED_SCORED 399, SETTLED_REFUSED 115, INDETERMINATE 17, NONCANON_ONLY 2, NOTHING 7, SOURCE 2.
- Exported/promoted **`dsv-95bc0487be8adf33`** (contentHash `95bc0487…`, digest `7cd258181b525189`):
  514 measured (12b 259/9b 255), 26 unmeasured; tiers EXCELLENT 49 / GOOD 85 / ACCEPTABLE 49 /
  NOT_RECOMMENDED 331; SUPPORTED 110 / INDETERMINATE 160; RED 159 =137 floor +22 partial +0 capped;
  unmeasurable 1 (`tk-Cyrl`); knockouts 115; directives 124; kinds base269/steered245.
- Regenerated 4 Kotlin files; red set/unmeasured record (`tk-Cyrl` only)/promotion records updated; tests and
  routing snapshot updated; fresh Kotlin suite **407 tests, 6 skipped, 0 failed**; all gates and
  `reproduce_small_hybrid_claim.js` (`claim reproduces: ok`) pass. Delivery claim:
  `eval/reports/small_hybrid_delivery_2026-12-13.md` (updated 2026-12-18). No `src/main` changes; worktree only,
  HEAD remains `c4842d56`.

## 2026-12-19 final shipping readiness review (Smart hybrid only)

- Re-audited worktree: dataset `dsv-95bc0487be8adf33` (`v3.json` identical); 514 measured cells; 124
  directives (`sc` confirmed/shipped); 514 selected cells all v3 instrument `ec907e04beca07b5`, heavy selected 0;
  SUPPORTED 110 / INDETERMINATE 160; RED 159 = 137 floor + 22 partial + 0 capped; unmeasurable 1 (`tk-Cyrl`);
  Extended hybrid remains hidden and resolves to Small hybrid; `src/main` unchanged.
- Corrected stale `sc` provenance note in `custom_steering_instructions.json` (`same-byte confirmation and
  shipment settlement verdict agrees`); did not change directive text or hashes.
- Re-ran all static gates after edit: `reproduce_small_hybrid_claim.js` all 10 groups ok (`claim reproduces: ok`);
  routing contract 16/16; `generate_routing_kotlin --check` OK; steering-gap verifier 65/0; promotions 8/0;
  attempt ledger 9,474/0; red set, unmeasured, coverage, hold and v3/rating checks all ok.
- Fresh visible-console Kotlin suite (`gradlew test --no-build-cache --rerun-tasks`): **BUILD SUCCESSFUL,
  407 tests, 6 skipped (opt-in live), 0 failed**; JUnit XML latest 2026-12-19T11:43:57Z. Watcher wrapper exited
  nonzero only because PowerShell's process `ExitCode` was null; suite log and XML are green.
- Shipping-ready for Smart hybrid; tracked/untracked changes remain uncommitted at HEAD `c4842d56`.
