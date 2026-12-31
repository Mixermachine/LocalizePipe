# Proposed decision rule: severity-aware, generation-replicated

Status: **proposal, not in force.** Written 2026-12-10 for review before any change to a stored verdict.
Supersedes nothing yet. If adopted, it becomes `rule-version: sev-v1` and every decision file must carry that id and
this file's sha256; verdicts produced under `ladder` and `sev-v1` may never be pooled.

## Why the current rule failed

`decide_steering_arms.js --rule=ladder` gates on an **unweighted McNemar** over 44 rows: `improved`/`worsened` count row
flips, one per row, regardless of what changed. The product's own policy is ordered and weighted
(`eval/steering/severity_ladder.json`: unreadable 100, meaning 10, grammar 3, form 1, ok 0). So a candidate that repairs
twelve `wrong_language` rows and disturbs twelve `grammar` rows is scored as a tie — p ≈ 1 — although weighted harm fell
by ~950.

Observed consequences on the stored corpus (160 multi-script configurations):

| configuration | harm drop | floor | ratio | p_raw | current verdict |
|---|---|---|---|---|---|
| `wo`/12b/T1c | 960 | 163 | **5.9×** | 0.549 | no winner |
| `mg`/9b/T1a | 287 | 96 | **3.0×** | 0.375 | no winner |
| `sd-Deva`/12b/T1a | 551 | 456 | 1.2× | 0.119 | no winner |
| `ha`/12b/T1b | 300 | 163 | 1.8× | 0.625 | no winner |

All four passed every structural gate and were discarded only by the significance test.

Second failure: **power.** Holm over 42–54 configurations at n = 44 demands `p_raw ≈ 0.001`. No realistic effect reaches
it, so the gate can only ever answer "no" — which is not multiplicity control, it is a filter with no pass band.

Third failure: **the floor measured the wrong variance.** `--baseline-replicate` demands identical bytes, so the floor is
judge self-flip (~6–7 rows of 44). The variance that actually moved the numbers was **generation**: three fresh samples
of bare `tt-Latn` produced 24, 27 and 31 `wrong_language` rows out of 44. A single baseline sample can therefore hand any
candidate a fabricated win, and no judge-noise floor can see it.

## Rule (proposed, `sev-v1`)

**R1 — Endpoint.** Primary endpoint is weighted harm per cell:
`harm = Σ_r cost(rank(r))` with `cost = {0:100, 1:10, 2:3, 3:1, 4:0}` from `severity_ladder.json`. The ladder is analysis
policy, not instrument: the judge policy sha stays frozen in every verdict.

**R2 — Statistic.** Per-row harm differences `d_i = harm_cand(row i) − harm_base(row i)`; test with a **paired sign-flip
permutation**, two-sided: flip each `d_i`'s sign independently, Monte-Carlo with a fixed seed and ≥ 20 000 resamples,
`p = Pr(Σ ±d_i ≥ observed drop)`. This is severity-aware by construction (it uses the product's weights, not my
invention) and needs no distributional assumption on 44 rows.

**R3 — Floor from generation, not from re-judging.** The floor for a family is the spread of weighted harm between two
**fresh generations** of the same condition on the same cells:

```
floor_family = max over replicate pairs |harm(sample A) − harm(sample B)|
requires >= 2 replicate pairs; a cell without two fresh samples has no floor and is UNADJUDICABLE
```

Judge self-flip is still computed and reported, but only as an annotation of instrument noise, never as the decision
floor.

**R4 — Decision (all four required).**
1. `drop ≥ 2 × floor_family` and `drop > 0`;
2. permutation `p ≤ 0.05` (uncorrected, see R5);
3. direction holds on a **second independent fresh pair** (same sign, each pair ≥ 1× floor);
4. no gate regression: secondary codes must not rise, abstention/compensation bounds hold, currency rows do not shift,
   provenance recorded.

**R5 — Multiplicity.** Pre-register a ranked candidate list (by `drop / floor`, computed before any confirmation call) and
fix `k = 5` for the confirmation round. Report Holm-adjusted p as a **secondary** statistic for readers; do not gate on
it. Rationale: the family is 160 configurations, but the gate must be able to admit something; a frozen top-k list is the
multiplicity control, and it is auditable because it exists before the calls are spent.

**R6 — Three verdicts, no "no effect".** A configuration is `certified`, `rejected` (signed drop, i.e. materially worse),
or `underpowered`. At n = 44 an absent significance is never reported as evidence of no effect.

## Acceptance criteria for the rule itself (offline re-score, zero calls)

Re-scoring the 160 stored configurations must produce exactly this before the rule may be used to spend:

1. `wo`/12b/T1c and `mg`/9b/T1a are **above floor** under R1–R2 (they are 5.9× and 3.0×).
2. `tt-Latn`/12b, `bjn-Latn`/12b, `uz-Cyrl`/12b come out `underpowered` (floor unmeasurable with 1 pair), never
   `rejected`.
3. `pa-Arab`/12b (harm worsened, every gate failing) is `rejected`.
4. `sd-Deva`/12b at 1.2× floor must **not** be certified (it fails R4.1 and the second-pair test).
5. No configuration currently shipped by operator decision changes classifier retroactively: those entries carry
   `certified: false` and stay so.

## Risks the reviewers should attack

- Weighted permutation on 44 rows: with 12 changed rows the exact sign-flip space is small; is p well-behaved, or does
  the Monte-Carlo over all 44 signs dilute a real effect by including never-changed rows?
- `floor_family` as a max over pairs is a maximum, i.e. upward-biased; is 2× of a maximum too conservative, or should it
  be a quantile with a stated pair count?
- R5's frozen top-k is pre-registration only if `drop/floor` cannot be nudged by choosing which cells are in the family.
- Does R1's ladder conflate "the model became worse but more readable" — e.g. 5 unreadable rows traded for 40 grammar
  rows: harm says +500-120=+380 better, product might disagree.
- Nothing here addresses the selection maximum: three shapes still give a biased best. Should R4 require the winner to be
  re-measured as a single candidate (no siblings) in the confirmation round?
