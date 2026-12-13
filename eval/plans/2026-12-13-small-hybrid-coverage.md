# Plan v2 — small-hybrid coverage: the missing and the legacy (2026-12-13)

Status: **draft, rewritten after two blocking reviews. Nothing spent, nothing approved.**
Review record with reproduced evidence: `eval/reports/small_hybrid_plan_review_2026-12-13.md`.

## What changed from v1, and why

v1 was rejected by both reviewers and by my own reproduction. Three of its claims were false:

1. **`ms-Arab`/`pa-Arab` "routed as ACCEPTABLE"** — false. `derivedTier` is NOT_RECOMMENDED for both (script fidelity
   **0**), the routing table uses the derived tier, and the legacy judge itself wrote NOT_RECOMMENDED. The real defect
   is a `storedTier` label mismatch, already listed in `eval/reports/p0_tier_derivation_diff.md`. **No judge calls, and
   no `src/` change, are needed for it.**
2. **"247/190 scored, 187 on both"** — instrument-mixed. Canonical `ec907e04beca07b5` only: **181 / 149 / 145**.
3. **"`language_failure` is stable"** — false. **8 cells flip status on byte-identical input under the same instrument.**

Consequently v1's "7 calls" closed nothing, and its Phase 2 would have been judge-shopping among cells that were
already judged.

## The measurement model this plan runs on

Five rules, each forced by a measured failure. No phase may deviate without a recorded reason.

1. **Instrument pin.** Only verdicts with `instrument_sha256 = ec907e04beca07b5` count as current. `4916a343`,
   `b44bf86c`, quarantine `fbeb1872` and fixture `aaaa…` are reported separately and never merged (AGENTS §1c).
2. **Representative by hash.** A cell's status belongs to a named translation, identified by `translation_sha256` and
   its `directive_sha256` — not to `tag|family`. Picking "any file in the directory" is how v1 lost track of which bytes
   it was describing.
3. **Status is a sample, not a property.** A cell is `settled` only when **two independent verdicts of the same
   translation bytes, under the pinned instrument, agree**. Disagreement is resolved by a third judgement of the same
   bytes; a persistent split is recorded `indeterminate`, never as a capability verdict.
4. **Provenance beats assumption.** Options and model come from the sibling `meta/<family>/<tag>.json`, which is where
   they are actually recorded (`planD-S1` records `-opt`, `t=0`, `top_p=1`, `num_predict=512`). A translation with no
   provable provenance is regenerated, never promoted.
5. **Two different questions stay separate.** *Language-level*: can this family render this language at all? Uses all
   existing evidence, any bytes. *Cell-level*: what is the status of the translation we would route on? Needs rule 3 on
   that translation. Conflating them is what allowed one arm's verdict to stand for another arm's bytes.

## Corrected inventory (canonical instrument, 270 non-source tags, 540 cells)

| measure | 12B | 9B |
|---|---|---|
| tags with a scored verdict | 181 | 149 |
| scored on both families | **145** | |
| byte-identical status conflicts to resolve | 8 (see review record) | |
| cells needing a second concordant verdict | derived by Phase 1, not assumed | |

`en` is `SOURCE`: recorded as such and excluded from every count (v1 counted it while claiming not to).

## Phases

### Phase 1 — Rebuild the audit so its numbers mean something (0 calls)

`audit_small_hybrid_coverage.js` currently reports zero admissible translations and cannot distinguish refusal from
absence. It becomes:

- instrument-pinned, with other-instrument verdicts reported in their own column;
- reading provenance from the sibling `meta/<family>/<tag>.json`, not from the translation JSON;
- six states: `SETTLED_SCORED`, `SETTLED_REFUSED`, `SINGLE_VERDICT`, `CONFLICT`, `UNJUDGED_TRANSLATION`,
  `NOTHING`, plus `SOURCE`;
- carrying `translation_sha256` and `directive_sha256` on every cell, so no status can be attributed to the wrong bytes;
- listing, not guessing, the work: which cells need one more judgement, which need a tiebreak, which need generation.

**Verification:** the state distribution must be derivable two ways (script and an independent recount) and agree. The
`105 generation cells` of v1 must be shown to decompose into 98 refused + 5 unjudged + 2 source, or the difference
explained.

### Phase 2 — Settle the stored-label mismatch (0 calls)

Assert in a checker that **no cell's `storedTier` is used for routing**: the compiled table must equal `derivedTier`
everywhere, and the 27 mismatches in `p0_tier_derivation_diff.md` must be listed, not silently tolerated. This is the
real content of v1's "contradiction" phase and it costs nothing.

**Verification:** fails by injection if a stored ACCEPTABLE label with script < 9 is treated as routable.

### Phase 3 — Resolve the eight byte-identical conflicts (8 calls)

For each of the 8 cells, one further judgement of the **same translation bytes**. Two-of-three decides; a 1-1-1 split is
recorded `indeterminate`. No new generation: the bytes are already fixed, which is the point.

**Verification:** the conflict list is empty or every remaining entry carries three verdicts and a written outcome.
Spend: 8 calls, ceiling 12.

### Phase 4 — Second judgement where a single verdict is all there is (bounded, decided after Phase 1)

`SINGLE_VERDICT` cells on either small family get one more judgement of the same bytes. **The count is not stated here
because the old audit could not produce it**; Phase 1 produces it, and this phase does not start until that number
exists and the operator approves it as a spend. Estimate from the corrected data: the cells where the routed tier
currently depends on one judgement are the 119 RED languages, so expect the low tens, not hundreds.

### Phase 5 — The five cells with nothing on that family (≤5 generations, ≤10 calls)

`fj`, `grt-Beng`, `ss` (12B); `ik`, `rhg-Latn` (9B). Three of these already have a verdict on the *other* family, so the
language-level question is partly answered; the missing side is a cell question. Generate on the `-opt` tag at
`temperature 0`, `top_p 1`, `num_predict 512`, then two concordant verdicts per rule 3. A generation that fails outright
is recorded `unmeasurable` with the failure text (rule 25), not retried into agreement.

**Verification:** `check_round_complete` per cell, then the Phase 1 audit shows no `NOTHING` cell.

### Phase 6 — Declare the heavy-family exclusions (0 calls)

AGENTS §4 requires every measured language to be measured on all four families, or have a declared exclusion. Write
`_coverage_exclusions.json` for the round(s) this plan touches, covering the two heavy families, and run
`check_measurement_coverage.js` against that round until it passes. v1 named this requirement and assigned it to nobody.

**Verification:** the checker passes on the real tree and fails by injection when an exclusion is deleted.

### Phase 7 — The delivery question, stated as a question (0 calls)

A status for every cell does not make SMALL_HYBRID deliverable. Publish
`eval/reports/small_hybrid_delivery_2026-12-13.md` containing: the 145 both-family-scored languages; the 119 RED and 57
unmeasurable languages from `routing_small_hybrid_red_set.json` by name; the runtime behaviour currently compiled for a
RED language; and the three things that do not exist in code and therefore block a delivery decision —
**acceptance rule for RED languages, fallback behaviour, and a v3-evidence-to-tier mapping**. This phase recommends; it
does not decide.

## Spend, stated before the first call

| phase | judge calls | generations |
|---|---|---|
| 1–2 | 0 | 0 |
| 3 | 8 (ceiling 12) | 0 |
| 4 | **not authorised by this plan** — count produced by Phase 1, approved as its own spend | 0 |
| 5 | 10 (ceiling 20) | 5 |
| 6–7 | 0 | 0 |

Generation runs launch in a visible titled console, teed to a log, never waited on from the agent shell (AGENTS §1,
§1b). Judging runs launch the same way and carry `--max-calls` at the phase ceiling (§1c). Estimated cost at the
project's per-call rate is stated with the phase, not in the plan's prose.

## Non-goals

- No tier policy change, no `src/` edit, no routing regeneration: `deriveTier` already excludes every cell this plan
  touches.
- No new steering text. All 123 directive tags already have steered cells on both small families; seven are
  steered-and-refused on 9B, which is an outcome, not a gap.
- No four-family measurement. Exclusions are declared (Phase 6), not implied.

## Definition of done

1. Every one of the 270 non-source targets carries a status per small family that is `settled` under rule 3, or an
   explicit `indeterminate`/`unmeasurable` with the evidence attached.
2. No status is attributed to a translation other than the one named by its hash.
3. Zero unresolved byte-identical conflicts.
4. No cell's `storedTier` can reach routing; the derived/stored mismatch list is asserted, not assumed.
5. Heavy-family exclusions exist as `_coverage_exclusions.json` and `check_measurement_coverage.js` passes.
6. The delivery report names the RED and unmeasurable languages and the three missing mechanisms — and says plainly
   that this plan does **not** establish that SMALL_HYBRID is deliverable.
