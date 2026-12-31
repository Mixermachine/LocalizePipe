# Review record — small-hybrid coverage plan, two `kimi-k3.1-pro:medium` reviewers (2026-12-13)

Plan reviewed: `eval/plans/2026-12-13-small-hybrid-coverage.md` (draft, commit `4e5783c1`).
Reviewers: two independent children, same model, same plan, different briefs (one on the numbers, one on the audit
script and the decision rule). **Nothing was spent.** Every claim below was reproduced in this repository before it was
adopted (rule 65): the reproduction command is named for each.

**Verdict: the draft is rejected.** Three of its load-bearing statements are false, and the decision rule it proposed
would have converted judge noise into permanent capability verdicts. The plan has been rewritten (see the same path).

---

## Retraction 1 — "`ms-Arab` and `pa-Arab` are routed as usable today on contradicted evidence"

**False. This was the plan's headline and it was wrong.** I read `selected.storedTier` and reported it as the shipping
tier.

Reproduced against `eval/dataset/routing_dataset.json`:

| tag | support | `storedTier` | **`derivedTier`** | score | script fidelity | ph |
|---|---|---|---|---|---|---|
| `ms-Arab` | INDETERMINATE | ACCEPTABLE | **NOT_RECOMMENDED** | 6.85 | **0** | 8.5 |
| `pa-Arab` | INDETERMINATE | ACCEPTABLE | **NOT_RECOMMENDED** | 7.00 | **0** | 10 |

`deriveTier` (`export_routing_dataset.js:110-118`) forces NOT_RECOMMENDED when script fidelity is below 9, and both
cells sit at **zero**. The compiled routing table uses the derived tier. And the *legacy* judge was not generous
either — it wrote NOT_RECOMMENDED with the notes *"Total failure caused by language drift to Arabic across all 25 test
strings instead of Jawi Malay"* (`ms-Arab`) and *"The model completely failed script selection by outputting Gurmukhi
script rather than Arabic (Shahmukhi)"* (`pa-Arab`).

So there is **no v3-versus-legacy contradiction and no delivery risk**. There is a **label mismatch**: `storedTier` says
ACCEPTABLE while `derivedTier` says NOT_RECOMMENDED. The repository already tracks it — `eval/reports/p0_tier_
derivation_diff.md` lists both cells among 27 such mismatches. **The correct action is a check, not judge calls**, and
the plan's Phase 2 (≤6 calls) was deleted along with the risk it claimed to remove.

Consequence for the plan: because `deriveTier` already excludes these cells, **no tier changes and therefore no
`src/generated/kotlin` regeneration is needed anywhere in this plan** — which removes the draft's blocking internal
contradiction between Phase 2 step 4 and its own definition of done.

## Retraction 2 — "247 / 190 scored, 187 on both families"

**Those are not single-instrument numbers.** The audit recorded `instrument_sha256` and then never used it.

Reproduced — verdicts split across five instrument hashes (`ec907e04`, `4916a343`, `b44bf86c`, plus quarantine
`fbeb1872` and a fixture `aaaa…`). Restricting to the canonical `ec907e04beca07b5`:

| canonical instrument only | 12B | 9B |
|---|---|---|
| tags with a scored verdict | **181** | **149** |
| **scored on both families** | **145** | |

Not 187. The draft also counted `en` (`SOURCE`) in a cohort it said excluded it, making the non-source cohort **270**
and the needing-a-second-family cohort **83**, not 271/84.

## Retraction 3 — "`language_failure` is a stable measurement"

**It is a sample, not a property.** Grouping every canonical verdict by `(family, tag, translation_sha256,
instrument_sha256)` — i.e. **identical bytes, identical instrument** — gives **8 cells whose status differs**:

| cell | verdict A | verdict B |
|---|---|---|
| `bjn-Latn` / 9B | `language_failure` (ms13-T1b) | **`scored`** (planD-S1) |
| `tk-Cyrl` / 12B | `language_failure` (ms14-A0) | **`scored`** (ms14-A0r2) |
| `bm` / 9B | `scored` (ms3-A0) | `language_failure` (ms3-A0r2) |
| `iu-Cans` / 9B | `scored` (ms5-A0) | `language_failure` (ms5-A0r2) |
| `az-Cyrl` / 12B | `language_failure` (ms8-A0) | **`scored`** (ms8-A0r2) |
| `az-Cyrl` / 9B | `scored` (ms8-A0) | `language_failure` (ms8-A0r2) |
| `sc` / 9B | `scored` (phase5i-A0) | `language_failure` (phase5i-A0r2) |
| `za` / 9B | `scored` (phase5i-A0) | `language_failure` (phase5i-A0r2) |

The `sc`/9B flip is the same language whose 284-point harm swing I measured earlier, now flipping on the *status*
dimension. So a single refusal can neither condemn nor clear a language, and the draft's Phase 3 ("record the refusals
as decisions") would have written eight demonstrably unstable statuses as permanent decisions.

My own follow-up measurement sharpens rather than rescues this: `language_failure` requires ≥80 % of rows
wrong/untranslated, and while 185 refusal cells sit at 100 %, **88 sit at 36–37 of 44 rows** — one or two row flips from
being scorable. By tag: 9 decisive vs 11 undecided on 12B, 35 vs **43 undecided** on 9B.

## Sustained findings I had not seen, with reproduction

| # | finding | reproduced |
|---|---|---|
| A | The 7 "unsteered" directive tags **do** have steered 9B cells, in `steering-planD-S1`, with `index-translate:9b-opt`, `temperature 0`, `top_p 1`, `num_predict 512` and per-tag directive hashes — all `language_failure`. They are steered-and-refused, not missing. | `eval/runs/steering-planD-S1/meta/index-translate-9b/*.json` |
| B | The audit reports **zero admissible translations anywhere** because it reads options from the translation JSON, while provenance lives in the sibling `meta/<family>/<tag>.json`. Consequence: its "generate 105 cells" was an accounting artifact of 98 already-refused cells + 5 no-verdict cells + 2 `en`. | sibling meta records `t=0 top_p=1 np=512` |
| C | The audit has no `REFUSED` state: refused and unjudged collapse into one bucket, so no work figure can be derived from it. | `audit_small_hybrid_coverage.js:119-135` |
| D | The "5 cells with no verdict of any kind" is a per-cell statement, not per-tag: `ss`, `ik`, `rhg-Latn` all **have a scored verdict on the other family**, and `fj`/`grt-Beng` have a 9B refusal. `en` has no verdict at all and must be recorded `SOURCE`. | direct file scan |
| E | Phase 1 was scheduled before the records needed to satisfy it, and its injection instruction was inverted (removing a contradiction cannot be the failure direction). A gate that starts red on a known tree is a broken gate. | plan lines 77-85 |
| F | 46 "refusals" are 46 **family-cells**, not 46 tags: 31 unique tags, 15 on both families. | recount |
| G | The plan promised four-family exclusion records for AGENTS §4 and assigned the work to no phase. | `check_measurement_coverage.js:50-75` |

## What survived from the draft

- The audit idea and `audit_small_hybrid_coverage.js` — worth keeping, but it needs the instrument pin, the sibling-meta
  read, distinct states, hash-based representative selection and `SOURCE` handling before any number it prints is usable.
- Treating v3 verdicts as **status, not ranking** — still right, and now better supported than when I wrote it.
- "A record that nothing reads drifts" — still right, and the reviews show the draft committing that error itself.
- The 119-red / 57-unmeasurable composition from `routing_small_hybrid_red_set.json` as the delivery denominator.

## What the reviews add that the plan did not contain at all

**The plan closed an inventory question while calling it a delivery question.** Recording a status for every cell does
not establish that SMALL_HYBRID is deliverable. A delivery decision needs: the acceptance rule for the 119 red and 57
unmeasurable languages, the runtime fallback behaviour for them, and a v3-evidence-to-tier mapping — none of which
exists in code. That is now a precondition in the rewritten plan rather than an unstated assumption.
