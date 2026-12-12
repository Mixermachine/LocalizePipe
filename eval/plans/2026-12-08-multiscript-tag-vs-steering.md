# Script handling: the cheap fix first, then a tuned tag comparison

**Third revision. Two rounds of review, then three parallel reviews (statistics, engineering, product) on the same
design.** The goal is unchanged: get the user the best translation, never compare an untuned intermediate, and compare
tags at their best steering. What changed is that the first part of the work is now deterministic, and the measurement
part is designed so it can survive review.

## Part 1 — the fix that needs no judge (do this first)

Routing selects two cells whose script score is **0** (`pa-Arab`/9b: asked for Arabic, returns Gurmukhi;
`ms-Arab`/9b: asked for Arabic, returns Latin) and leaves a cell rated **9.8** unrouted (`sd-Arab`/9b). That is a
live wrong-alphabet defect in the product, and it is fixed deterministically:

1. `select()` in `eval/scripts/export_routing_dataset.js` ignores `script_fidelity` entirely. Add the guard, regenerate,
   run the routing checks. No `src/` edit, no judge call.
2. `sd-Arab`/9b becomes selectable; `pa-Arab`/9b and `ms-Arab`/9b stop being selected.
3. The other 13 wrong-script cells need nothing: 10 are already `knockout: true`, 3 have no selected cell. They are
   reported as mismatches, **not** called release blockers.

Then measure what the user actually gets: **~37 judge calls** to re-judge the 22 inconsistent bare cells and the 15
wrong-script cells after the fix. That is the number that describes the shipped state.

## Part 2 — the tuned tag comparison

A **configuration** is one (model family, tag) pair. T1 = 54 configurations: 11 languages (`bm cnr iu ks ku ms pa sd sr
tk uz`), 22 bare-tag configurations, 32 script-tag configurations. No configuration is compared while it carries an
untuned text.

### Per configuration

```
1. write three candidate texts for THIS tag and THIS model   (script clause only where the tag lacks the script)
2. generate locally (free), judge each once                  3 judge calls
3. select the best on all 44 rows, only if it clears the threshold below
4. confirm the winner with FRESH GENERATIONS of all 44 rows, judged separately  1 judge call
5. a configuration that fails confirmation is recorded "tuned, unconfirmed"; it is compared, and loses
```

**Confirmation means fresh generations, not a re-judge of the same bytes.** A second judgement of identical output
measures judge repeatability — annotation noise — and says nothing about whether the prompt really works. The
independent sample is the model being asked again; generation is local and free, so this costs one judge call, not a
re-measurement. The shipped bytes are QA'd separately, before release.

**No row split.** A 22-row half cannot certify a real effect: the minimum attainable p is 0.0625 at five discordant
pairs, and an `an`-sized effect (harm 2200 → 1200) is about five wrong rows per half. Splitting would trade power for
the appearance of rigour. Independent judgement is the honest replication primitive, not disjoint rows scored by the
same call.

**Three texts are three attempts, not three candidates to be averaged.** The operator asked for the best possible
steering; averaging three drafts answers a different question. Selection happens once, on all rows, and the winner is
what gets confirmed.

### The threshold, and multiplicity

```
per configuration   pAdj = min(1, 3 x p_raw)            three attempts, harm is the only selection endpoint
across T1           Holm over 54 configurations          holmN 54
mandatory gates     harm drop above the noise floor, dominance, currency bound, abstention, provenance
```

Two corrections, not one: the attempt multiplier because three texts compete, and Holm because 54 configurations do.
Without both, an uncorrected FWER over 54 confirmations is 1 − 0.95^54 ≈ 0.94.

The gates are **AND**-conditions on a single harm endpoint, so they do not multiply the correction: a cell cannot win
by passing a gate. If any second endpoint is ever allowed to produce a winner or drive ranking, the multiplier becomes
`3 x` the number of endpoints (conservative: 15) and must be pre-registered that way. Screening results decide
admission only; every claim comes from the confirmation sample.

**A configuration with no winner is compared at its baseline** — the bare tag with its shipped directive, or with
none. That is a real deployable state, not a hole, and it is reported as such: `no-winner baseline`. Both arms get
identical three-attempt opportunities, so the estimand is "best validated deployable configuration under this
procedure", not an intrinsic property of the tag. Fallback counts per arm are published with the comparison.

### The tag claim is about languages, not rows

Comparing configurations is paired by source string, so exact McNemar on per-row harm is legitimate. What is not
legitimate is "confirmed best of tag A beats confirmed best of tag B": that is a difference of maxima, with tag ×
steering luck × selection noise in it, and no clean null. The claim is therefore made across languages:

```
10 of 11 languages preferring the same tag -> two-sided p = 0.012, reportable
 9 of 11                                    -> p = 0.065, not reportable
```

This means no tag verdict exists until all 11 T1 languages are measured. Waves accumulate; they do not conclude.

### Cost

```
tuning:      54 configurations x 3 texts          = 162 judge calls
confirmation: 54 winners x 1 independent re-judge =  54 judge calls
total T1                                          ≈ 216 judge calls
```

Serialised behind the judge pool's global lock (2 workers), so ~216 calls is wall-clock hours, not minutes. The
engineering review's ~500 figure assumes an `-r2` for every attempt rather than every winner; 216 is the design
above, and the dry-run guard prints the real number before a paid call is made.

## Part 3 — what the harness needs before the first paid call

1. **Arms file** with `T1a/T1b/T1c`, each tagged per configuration; plan v2 carrying `tagPairs`, `holmN 54`,
   `armsSha256`. Three attempts as arms is expressible today; what breaks first is `holmN`, which the decision tool
   derives from the gated matrix (arms × tags × families) and refuses when it disagrees with the pre-registered value.
2. **A read-only `select_tag_attempts.js`** over `verdicts_v3`: selection, confirmation, cross-tag pairing, Holm over
   54, emits the selection report. Cheaper than teaching `decide_steering_arms.js` a second pairing key — it pairs only
   on `family|tag`, so it cannot express a bare-versus-script-tag contrast, and synthesising a baseline by copying
   bytes is rejected by its translation-hash check.
3. **`-r2` re-judge of winners only.**
4. **A dry-run guard**: print gated-cell count and estimated calls; refuse if `holmN` ≠ 54 or a paired tag lacks a
   staged baseline. First failure in practice is cost and lock contention, not theory.

## What must be true before a language ships

- expected-script rule exists for the bare tag too, not only for script tags;
- measured script fidelity is non-zero, and the cell is routed;
- three steering attempts are complete for the shipped configuration;
- the final configuration is fully measured — no stalled or partially translated cell;
- harm improvement is confirmed on the fresh sample, where an improvement is claimed;
- every safety gate passes.

An unfinished state is any of: an unrouted cell, a zero-fidelity route, unaudited script behaviour, a tuning-only
winner, an unconfirmed prompt, or a failed attempt presented as a tuned win. A no-winner baseline may ship, but only as
a fully validated final configuration.

## Part 4 — honest expectations

The A/B adoption matrix over 18 targets (9 adopt / 9 retain, mean |Δoverall| ≈ 0.4 on a 0–10 scale) says steering
text tuning moves quality modestly on cells that already have the right alphabet. The 100-harm defect is the
alphabet, and Part 1 fixes it without a judge call. So:

- **Part 1** is where the user-visible win is, and it is nearly free.
- **Part 2** answers the operator's question properly — which tag gives the best text, per model, at that tag's own
  best steering — and is worth doing once, correctly, at ~216 calls.
- Nobody should expect Part 2 to double quality. Expect it to choose the right tag with evidence instead of by
  intuition.

## Out of scope

- Extending the instrument, re-judging the fleet, composite-script scoring, a production reject/retry pipeline.
- Removing bare tags. Class B (11 languages with no native-script tag) stays recorded as a blocker on the routing
  remedy: 42 missing tags gate the 84 configurations in T2/T3.
