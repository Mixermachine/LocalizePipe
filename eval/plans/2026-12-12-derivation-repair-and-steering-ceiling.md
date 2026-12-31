---
title: "Routing derivation repair: the surviving items"
status: done — created 2026-12-12, all five phases executed 2026-12-13; phase 5 returned no directive
created: "2026-12-12T00:00:00.000Z"
type: chore
---

# Routing derivation repair: the surviving items

This plan was rewritten after four independent reviews killed its original diagnosis. The withdrawn material is in
**Appendix A**, one paragraph per claim with the evidence that refuted it, so it is not re-proposed. Nothing here
spends a judge call.

## Why

The programme's own numbers needed a sound derivation to land on. Checking that assumption produced three real
defects and one open question, and destroyed the rest of the original proposal. What is left is small, verifiable
from files, and worth doing before any further steering work.

## What this plan does not do

- No change to `deriveTier`, `KNOCKOUT`, or `TIER_BOUNDS`. The placeholder knockout stays.
- No tier re-derivation from v3 harm. Nothing in the codebase maps harm to a `GeneratedTier`
  (`generate_routing_kotlin.js:264` stamps a stored `c.tier`; neither it nor `export_routing_dataset.js` references
  `harmOf`). Any such mapping is an instrument decision, not a repair.
- No `src/` production Kotlin edits. See phase 1.3 for why any tier change would require explicit authorisation.
- No new directive text. Appendix A explains why the candidate pools are smaller and weaker than the first draft said.

## Phase 1 — three pre-existing blockers (0 calls)

All three block anything else, and all three were verified by running or reading the files, not assumed.

### 1.1 `verify_routing_contract.js` is red, and its expectations are hardcoded — **DONE 2026-12-13**

The expectation now lives in `eval/steering/routing_small_hybrid_red_set.json` with a `.sha256` sidecar and the
dataset's `contentHash`; the literal is gone. Checker: **23 pass, 4 warn, 0 fail**. Both tripwires proved by
injection: editing a count without the sidecar fails with *the recording was edited*; editing it and refreshing the
sidecar fails with *differs from the recorded set: red 121->119*; restored byte-exact. The partition assertion
(red = redFloor + partial + capped) is checked before the comparison.

`node eval/scripts/verify_routing_contract.js` → **22 pass, 4 warn, 1 fail**. The failure:

```
FAIL  lang.small-hybrid RED set (definition + cardinality)
      RED 119 (47 with directive) = 73 red-floor + 38 unmeasured-family + 8 capped by heavy; 57 unmeasurable
      index/step plans must be updated: red 121→119, redFloor 75→73, unmeasurable 15→57
```

`unmeasurable` moved **15 → 57**. 38 of those 57 are the never-measured script variants of phase 3; the other 19
are tags with no measured cell for other reasons (`bjn-Latn`, `de`, `fr`, `km`, `ky`, `mg`, `mn`, `mo`, `my`, `oc`,
`rm`, `sa`, …). So the drift and phase 3 are related but not the same set — the plan does not claim they are.
The expectations live as a literal in the checker (`expected = { red: 121, ... }`), so drift in the dataset and drift
in the checker are indistinguishable from each other.

Work: move the expectation out of the literal and into a recorded, versioned file — the same shape as
`decision_rule_sev2.json` + its `.sha256` — keeping the cardinality assertion. Then record the corrected counts.

**Verify:** the checker passes, and a deliberate one-tag edit to the dataset still fails it.

### 1.2 The routing snapshot golden file does not exist — **DONE 2026-12-13**

`src/test/resources/routing-snapshot.txt` committed: 542 lines, 271 tags × 2 modes, 430 resolved. The test was run
for real (`--no-build-cache`; earlier attempts came back `FROM-CACHE`, which is not an execution) and passed 2/2.
One changed line made it fail with *routing changed for 1 language/mode lines* naming line 1; restored, passed.

`src/test/resources/` contains only `fixtures/`; `src/test/resources/routing-snapshot.txt` is absent, while
`build/tmp/routing-snapshot.{old,generated}.txt` sit uncommitted. So `RoutingSnapshotTest` cannot act as the reviewed
tripwire for any derivation change.

Work: generate and commit the golden, confirm the test compares against it, and confirm a one-tag change makes it
fail before restoring.

**Verify:** the test fails on an injected change and passes on the committed golden.

### 1.3 Record the `src/` boundary before anyone trips over it

**DONE 2026-12-13** — recorded as rules 87 and 88 in
`eval/plans/2026-12-08-multiscript-execution-state.md`. The text below is the standing constraint; there is no code to
run for this item.

`generate_routing_kotlin.js:28` writes into
`src/generated/kotlin/de/aarondietz/localizepipe/generated/*.kt`, which `ModelRouting.kt` compiles into production,
and it refuses to generate without `datasetVersion`/`contentHash`. So **any** change to the dataset is a `src/`
change at the byte level.

AGENTS.md §2 freezes `src/` production Kotlin without explicit operator authorisation, and an approval of a
*scoring policy* is not that authorisation.

Work: write this into the plan and the state file in one line — a dataset edit implies regenerating `src/generated/kotlin`,
which needs explicit authorisation, and the tier assertions in `SeverityTest.kt` and `LanguageRoutingTest.kt` move in
the same commit as the regenerated tables.

**Verify:** nothing to run. This is a recorded constraint, and its test is that no later phase regenerates Kotlin
without the operator saying so in those words.

## Phase 2 — `bh` and `tw` have no expected script (0 calls) — **DONE 2026-12-13**

The root cause was the generator, not the data: `MANUAL_SCRIPTS` already listed `bh: [Deva]` and `tw: [Latn]`, but
`expectedScripts` is built from `tagResolved || defaultScript` and neither entry had a `default`, so an override that
only widened the set left the expected list empty. Added `default` + `defaultWhy` for both and regenerated: exactly
2 entries changed, `measuredMatchesCldr` false → true. `check_script_profiles` 45/45, `check_script_consistency` 23/23.

`eval/steering/script_profiles.json` has empty `expectedScripts` for exactly **`bh`** and **`tw`**, and no other
entry. `bh` is shipped and carries **30 `wrong_language` rows** on the steered side.

**Scope correction, verified:** `lib/judge_v3.js` **never reads this file.** Its `expectedScripts(tag)`
(`judge_v3.js:98-103`) derives the script from the tag's **subtag** and returns `null` when there is none, which is
why `bh` reports `script_gate.applicable: false`. So filling the entry does **not** turn the live v3 gate on, and a
verify step phrased that way was unsatisfiable. The readers are the legacy/analysis paths:
`analyse_promotions.js:138` (`continue`), `rescore_multiscript.js:86` (returns `null`),
`check_script_consistency.js:107` (`allowed = []`) — an empty list is silently skipped in all three.

Work: write the expected script for both from corpus evidence, and state in the same commit that this affects the
analysis paths only. If `bh` is to be script-gated by v3, that is a judge change — a new instrument — not a data
fill, and it is not in this plan.

**Verify:** `node eval/scripts/check_script_profiles.js`, plus `check_script_consistency.js` reporting a real
`allowed` set for `bh` instead of `[]`. This phase does **not** claim the v3 gate starts firing for `bh`.

## Phase 3 — the 38 unmeasured script variants: a recorded decision (0 calls) — **DONE 2026-12-13**

Recorded in `eval/steering/unmeasured_targets.json` (38 entries, decision `deferred-unmeasured`, each with parent,
script and cause), gated by the new `eval/scripts/check_unmeasured_targets.js`: it fails if a never-measured target is
missing from the record, if a recorded tag has since been measured, or if an entry is not a script variant. Both
directions proved by injection.

**38 of the 148 no-directive targets are `INDETERMINATE` with 0 of 4 families measured** — `az-Arab`, `ccp-Cakm`,
`ku-Arab`, `ku-Cyrl`, `mn-Mong`, `ff-Adlm`, `crh-Cyrl` and the rest. They are script variants of languages already
shipped. They are not bad; they have no scores. They are 38 of the 57 tags the contract checker counts as
`unmeasurable`, which is why phase 1.1's expectation is stale.

Work: record the decision with a cause in the round's `_coverage_exclusions.json` — either measure them, or declare
each excluded as `operator-deferral` naming the variant and its parent. Nothing may be silently absent, and nothing
may be presented as "measured and found bad".

**Verify:** `node eval/scripts/check_measurement_coverage.js` passes, and the exclusion file names all 38.

## Phase 4 — `cnr`: close the question with a decision (0 calls) — **DONE 2026-12-13**

Decision (a) recorded as `cnr-not-recovered` in `eval/steering/operator_decisions_2026-12-10.json`, with the basis,
the canonical cell and instrument, an explicit *not part of this: `ku`* clause, and the reopen condition. Gated by the
new `eval/scripts/check_operator_decisions.js`, which fails if that id disappears or any decision loses its reason.

`cnr` is `UNSUPPORTED_LOCAL` at **5.55** on a November base cell (all four families, pre-v3, `sourceRun: base`).
The December cell on the **canonical** instrument (`translategemma-12b`, `ec907e04beca07b5`) is harm **60**, rank-0
**0/44** — but that cannot be converted into a tier, and v3 does not script-gate (`script_gate.applicable: false`),
so a clean v3 verdict says nothing about script fidelity.

Work: record one of two decisions, explicitly:

- **(a) leave `cnr` where it is** until it has a *scored* cell under the shipping rule — a measurement, not a repair;
- **(b) define a harm→tier conversion** and apply it to every tag, which is an instrument decision and belongs in its
  own plan, not smuggled in here.

Recommendation: **(a)**. `ku` is not part of this: its favourable 177 came from `index-translate-35b`, the **base**
tag — inadmissible under AGENTS §3 — and on canonical 12b it is harm **1491**, rank-0 13/44.

**Verify:** the decision is written in `eval/language_status.json` or the state file with its reason and its
instrument sha, and no report claims `cnr` was recovered.

## Phase 5 — `sc`, `ff`, `unr-Deva` — **DONE 2026-12-13: no directive ships**

Result in `eval/reports/planE_2026-12-13.md`. Nine cells, **9 judge calls of the 16 authorised**, none retried.

| tag | harm A0 → C1 | control C0 | verdict |
|---|---|---|---|
| `sc` | 832 → 237 (595) | 441 | perturbation-only: the control moved it too, candidate-vs-control is inside the band |
| `unr-Deva` | 1260 → 977 (283) | **502** | no-effect, and the control beat the candidate by 475 |
| `ff` | 1693 → 2415 (**−722**) | 1350 | worse: rank-0 rows rose 15 → 23 |

The pilot also measured a limit of the instrument: of 20 rows whose translation text is byte-identical across all
three arms, **13 were judged differently**, including one identical string labelled `critical` in one arm and `minor`
in the other two. Per-row codes are therefore not independent measurements of the row text, which bounds every
per-row claim in this programme, not only these three tags.

Original authorisation text follows, kept for the record.

---

These are the only three no-directive targets whose harm is low enough on their best family that a measured gain
could plausibly land them inside ACCEPTABLE, and whose dominant defect is one a directive can address:

| tag | harm | wrong_language rows | family | model | pre-registered expectation |
|---|---|---|---|---|---|
| `sc` | 748 | 6 | translategemma-27b | `translategemma:27b` (no `-opt` exists) | moves only if the variety naming is what the judge wanted |
| `ff` | 1260 | 6 | index-translate-35b | `index-translate:35b-opt` | **does not move** — its failures are `meaning`, i.e. comprehension |
| `unr-Deva` | 1639 | 12 | translategemma-27b | `translategemma:27b` | moves — the model was emitting Hindi |

### Why the design changed while executing it

1. **A fresh empty baseline is required.** The `regen-2026-12-04` cells came from base tags with `top_p 0.9` /
   `num_predict 256`; they are neither arm of an `-opt` comparison at temperature 0. So A0 is generated too.
2. **The harness varies family per launch, not per tag** (`plan` is built from `FAMILIES × targets × arms`). One
   launch over both families would have produced 18 cells instead of 9. Two launches: 27b for `sc`+`unr-Deva`
   (6 cells) and 35b-opt for `ff` (3 cells).
3. **A control arm was added** (`C0`, a same-length paraphrase over the same content). Without it, "C1 beat A0"
   cannot be told apart from "any prompt change perturbs this tag". All six texts pass `lint_steering_arms.js`
   (≤38 words, no negative priming, no corpus word or 3-gram).
4. **27b will not load on the local GPU.** The harness recorded
   `could not load on the GPU … llama-server startup failed … retrying with num_gpu=0`, and the model then loaded at
   17.2 GB in RAM. So this round is CPU-only. That is admissible — Plan D's standard is that no *pair* is split
   across devices, and here every arm of every cell is on the same device — but the report must say
   `gpu_fallback: true` uniformly, and the wall-clock cost is hours rather than minutes.

### Spend, pre-registered before the run

9 cells × 44 rows = 396 local generations, no cloud cost. **Judge: 9 base calls, retry ceiling 50% = 13**, inside the
16 authorised. Generation is local and free; the spend that needs the authorisation is the judging.

**Bar:** observed ladder harm and observed `wrong_language` rows beating the *empty baseline* beyond the 335 band with
dominance intact, **and** beating `C0`. Never a projection — the harm→tier bridge does not exist in code, and review
showed the tier distributions overlap.

**Verify:** every verdict names its baseline arm and the sha of the text it compared against; the round's exit code
and the cells it actually wrote are both checked; a run that writes no verdicts is a failed run even if it produced
files. A null result for `ff` is a result and is written up as one.

## Appendix A — refuted claims, do not re-propose

1. **"The placeholder knockout is a bucket artefact that mis-tiers 7–8 languages."** False as stated, with one
   verified refinement that survives. First the refutation: `ko`/12b turns `Download complete (%.1f MB)` into
   `다운로드 완료 (%1.f MB)` — precision destroyed, deterministically flagged by v3 as `critical` / `missing`, with
   `critical_veto_share: 0` — so the gate is right about today's output. And every affected tag is already `SUPPORTED`
   through a family whose `ph` is 10 (`ko` 9.8, `no` 9.8, `nb` 9.75, `fr-CA` 9.54, `ja` 9.44 EXCELLENT; `hr`, `fa`
   GOOD). Only `en` was affected and `en` is `SOURCE`. The original table paired a ph-failing **cell's** score with a
   **tag-level** verdict.

   **The refinement:** the stored `ph = 5.0` for `ko`/12b was computed from the **2026-11-10 generation**
   (`eval/translations/translategemma-12b/ko.json`, 25 rows), where that row reads `%1.1f` — a format-equivalent
   rewrite of `%.1f` (width 1, precision 1). The *current* generation reads `%1.f` and really does lose the decimal.
   So the verdict is right about a generation it did **not** measure. That is a stale-evidence defect, not a
   tier-rule defect: re-measuring `ko`/12b today would legitimately produce `NOT_RECOMMENDED`. Recorded so nobody
   "fixes" the gate and nobody trusts the stored cell either. One reviewer reports 10 cells whose only deviation is
   that equivalent class; I could not reproduce the count — my own comparator failed its sanity check (`en`, whose
   target equals its source, reported differences — an internal bug in my script) — so this plan asserts the
   mechanism, not the magnitude.
2. **"Recompute `cnr`/`ku` from December cells with `rowRanks` + `harmOf`."** There is no harm→`GeneratedTier`
   function anywhere, and the December verdicts carry no 0–10 score, so the computation cannot be performed. `ku` is
   additionally inadmissible.
3. **"The band (335) is the shipping bar, and 0 of 23 keeps reached it."** The band is the judge's noise floor.
   Shipping is `score >= 6.0` with `script >= 9.0` and `ph >= 7.0` (`export_routing_dataset.js:71-72,110`). The
   keeps' harm numbers were real (26 rows / 23 tags, minimum 409) but were measured against the wrong bar.
4. **"Directives never cure, so no new directives at all."** Overcorrected. Across the 23 keeps the median harm
   ratio is 1.76× (best 2.96×) — a real effect, just a smaller one than the headline keeps suggest. The honest
   statement is that a 1.76× cut does not reach ACCEPTABLE from harm ≥ ~1800.

Two earlier numbers in the withdrawn draft were also wrong and are corrected here: `ku`'s 177 (base tag,
non-canonical instrument — canonical harm is 1491) and `cnr`'s 23 (the 27b cell under `4916a343`; the canonical 12b
cell is 60).

## Risks

- **Phase 1.1 changes a checker, and a checker that has been edited to pass is worth nothing.** The cardinality
  assertion must survive the move, and the injected-change test in its verify step is not optional.
- **The 38 variants may be excluded by decision rather than measured.** That is allowed, but it must be written
  down per tag; a silent gap is the failure mode AGENTS §4 names.
- **Phase 5 rests on candidate selection, not on a proven conversion.** If any of the three is capability-bound, the
  recorded answer is "no directive", which is a result and must be written as one.
