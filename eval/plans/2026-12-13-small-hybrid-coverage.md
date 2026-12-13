# Requirements — a well-evaluated state for SMALL_HYBRID (9B + 12B)

**This is a requirement set, not a menu.** Each item exists because a measured defect makes the delivery claim false
without it. Cost is stated per item; nothing here is optional, and no item is "covered by" another.

SMALL_HYBRID selects per language between `translategemma-12b` and `index-translate-9b`.
Cohort: 270 non-source targets × 2 families = **540 cells**. `en` is `SOURCE` and out of scope by definition.

---

## R1 — One instrument, pinned, with a recorded disposition for every other one

**Measured defect.** Verdicts exist under five instrument hashes: `ec907e04` (canonical), `4916a343`, `b44bf86c`,
quarantine `fbeb1872` (8 orphan verdicts), fixture `aaaa…`. The audit records the hash and then ignores it.

**Done when.** Only `ec907e04beca07b5` counts toward the claim. Every verdict under another hash has a recorded
disposition: re-judged under canonical, or excluded with a reason. Fixture and simulated verdicts are excluded by
construction.

**Verified by.** A gate that fails if any cell's status comes from a non-canonical verdict, proved by injection.
**Cost: 0 calls.**

## R2 — A v3 → tier bridge (the hard blocker)

**Measured defect.** `0 of 2,891` v3 verdicts carry `overall_score` or `scores`. `export_routing_dataset.js:144` skips
every verdict without `overall_score`, and `deriveTier` reads `scores.script_fidelity` /
`scores.placeholder_markup_integrity`. **No v3 measurement can currently change a routing decision.** Two thousand
verdicts of work are architecturally invisible to the product.

**Done when.** A reviewed, implemented conversion from v3 evidence (per-row codes, severities, deterministic findings,
`script_gate`) to the exact quantities `deriveTier` consumes — `overall_score`, `script_fidelity`,
`placeholder_markup_integrity` — with the existing knockout rule preserved (`script ≥ 9.0`, `ph ≥ 7.0`) and
`TIER_BOUNDS` untouched. It must be deterministic and reproducible from the verdict file alone.

**Verified by.** Recomputing known cells and showing the derived tier matches the rule applied to the converted numbers;
boundary cases (script 8.9/9.0, ph 6.9/7.0, score 5.99/6.0) tested explicitly; injection tests for each knockout.

**Cost: 0 judge calls, but it is an instrument decision that needs operator sign-off before it is implemented.**

## R3 — The product must run the reference profile, not the other way round

**Measured defect.** Production sends `temperature` (default **0.1**) and optionally `num_gpu`
(`LocalAiTranslationService.kt:740-748`); it sends **no** `top_p`, **no** `num_predict`, **no** `num_ctx`. Evaluation
records `temperature 0, top_p 1, num_predict 512, num_ctx 2048`.

**The direction is not a choice.** The product's 0.1 default is a lagging artefact, and this repository has already
ruled on it: `eval/runs/arm-t01-temperature-0.1/QUARANTINE.md` — *"temperature 0.1 is not reproducible. A benchmark whose
purpose is to rank models per language must not carry a sampling draw it cannot replay, and quoting tiers to two
decimals off such a draw is indefensible. The `-opt` Modelfiles in this repo already pin `temperature 0.0`; this arm does
not."* An earlier attempt to run the benchmark at 0.1 is quarantined for exactly this reason. Adapting the evaluation to
the product's default would re-open a decision that has already been closed, and would destroy the property that makes
the rest of this requirement set possible: **generation at temperature 0 is deterministic** (measured — a regenerated
cell was byte-identical on 44/44 rows, same `translation_sha256`).

**Done when.** The product sends the reference profile: `temperature 0`, and the same decoding options the evaluation
records. This is a `src/` change requiring explicit operator authorisation (AGENTS §2), and it is the *only* sanctioned
direction. The evaluation does not move.

**If sampling is genuinely wanted in the product**, that is a **candidate configuration to be measured as a variant arm**
— the way `arm-t01` already exists as an arm — never a reason to lower the reference. A sampled product configuration
would then have to earn its place against the deterministic one on measured evidence.

**Verified by.** A gate asserting the request payload the product builds equals the options recorded on the measured
cells, and a test asserting the default temperature is 0. **Cost: 0 judge calls; one `src/` change with authorisation.**

## R4 — Provenance-keyed cells

**Measured defect.** Cells are keyed `tag|family`. Translations carry `translation_sha256`; the audit discards it and
picks "the first file in the directory". Options and model live in the sibling `meta/<family>/<tag>.json`, which the
audit never reads — hence its false "0 admissible translations" and its 105-cell generation figure that was an artifact.

**Done when.** Every cell record names `(tag, family, translation_sha256, directive_sha256, model, instrument_sha256,
options)` and the status belongs to those exact bytes. Selection of a representative translation is deterministic and
declared before judging.

**Verified by.** A gate that fails when a status is attributed to a hash other than the one measured.
**Cost: 0 calls.**

## R5 — Status by concordance, never by a single verdict

**Measured defect.** **8 cells flip status on byte-identical input under the same instrument** (`sc`/9B `scored` in
`phase5i-A0`, `language_failure` in `phase5i-A0r2`, same translation sha; same for `bm`, `iu-Cans`, `az-Cyrl`×2,
`bili`-class B/C-class cases, `bjn-Latn`, `tk-Cyrl`, `za`). Separately, 88 refusal cells sit at 36–37 of 44 rows — one
or two row flips from being scorable — and `language_failure` requires ≥80 %.

**Done when.** A cell is `settled` only when two independent verdicts of the **same bytes** under the canonical
instrument agree. Disagreement → a third judgement of the same bytes. A persistent split is recorded
`indeterminate`, never as a capability verdict. The 8 known conflicts and all marginal refusals are included.

**Verified by.** Zero unsettled cells without a recorded outcome; the conflict list reproduced by a checker.
**Cost: inside R6's total (the 8 conflicts and the marginal refusals are cells R6 already pays for).**

## R6 — Every one of the 540 cells settled

**Measured defect.** Under R1+R5: **187 settled**, 193 with exactly one canonical verdict, 11 conflicting, 149 with no
canonical verdict (144 of which have other-instrument evidence, 1 with nothing at all).

**Done when.** All 540 cells carry `settled` (scored/refused), `indeterminate`, or `unmeasurable` with cause.

**Verified by.** The audit's state distribution is a partition of 540 and is reproduced by an independent recount.
**Cost: 502 judge calls** (193 + 11 + 2×149), *recounted first by the rebuilt audit — the current 502 comes from a
classifier the reviews proved misclassifies.* Generation for the cells with no output: **1 cell**, plus any of the 144
whose other-instrument evidence is rejected.

## R7 — The directive measured is the directive shipped

**Measured defect.** "Steered" was inferred from the presence of any directive hash. The 123 shipped texts have been
rewritten before (`REWRITTEN_TAGS`, 9 tags whose old wording survives only in git).

**Done when.** For all 123 directive tags, on both families, the measured `directive_sha256` equals
`sha256(current text in custom_steering_instructions.json)`. Cells measured with a superseded directive are marked and
re-measured if the current text differs.

**Verified by.** A gate comparing measured hashes to current text; fails on a single mismatch.
**Cost: 0 calls where hashes already match; the mismatched set must be enumerated first (0 calls) and then re-judged
(1 call per cell, counted after enumeration).**

## R8 — Four-family coverage or declared exclusions

**Measured defect.** AGENTS §4 requires every measured language on all four families, or a recorded exclusion with a
cause, checked by `check_measurement_coverage.js`. v1 of the plan named this and assigned it to no phase.

**Done when.** The two heavy families are declared as exclusions for every round this work touches, the file exists in
the schema the checker reads, and the checker passes on the real tree and fails by injection when an exclusion is
deleted. **Cost: 0 calls.**

## R9 — The delivery decision itself, with its acceptance rule

**Measured defect.** `routing_small_hybrid_red_set.json` records **119 RED** and **57 unmeasurable** languages. Nothing
in code states what happens to a RED language at runtime, and no rule says which evidence makes a language routable.
R1–R8 measure; none of them decides.

**Done when.** A written rule covers: what SMALL_HYBRID does with a RED/INDETERMINATE language (fallback to source?
refuse? cloud?), what evidence upgrades a language out of RED, and the exact mapping from R2's bridge output to the
compiled routing table. This is an operator decision, recorded, not an eval artefact.

**Verified by.** The compiled table is re-derived and matches the decision for every language; a test asserts a RED
language is never routed to a small family. **Cost: 0 calls; one product decision and a `src/` change with
authorisation.**

## R10 — One command reproduces the whole claim

**Measured defect.** The current audit prints numbers that three separate reviewers and I each had to re-derive by hand,
and it was wrong twice.

**Done when.** A single documented command recomputes the 540-cell table, the tier derivation, the exclusion check and
the directive-identity check, and fails on any drift. The report is generated from it, never typed.

**Cost: 0 calls.**

---

## Total, with no shortcuts

| item | judge calls | generations | blocking decision |
|---|---|---|---|
| R1 instrument pin | 0 | 0 | — |
| R2 v3→tier bridge | 0 | 0 | **operator: adopt the bridge** |
| R3 product runs the reference profile | 0 | 0 | **operator: authorise the `src/` change** |
| R4 provenance keys | 0 | 0 | — |
| R5 concordance rule | — (inside R6) | 0 | — |
| R6 settle 540 cells | **502** (recounted) | 1–145 | — |
| R7 directive identity | 0 + (1 × mismatches) | 0 | — |
| R8 exclusions | 0 | 0 | — |
| R9 delivery rule | 0 | 0 | **operator: acceptance rule** |
| R10 reproducibility | 0 | 0 | — |
| **total** | **≈502 + R7 mismatches** | **1–145** | 3 decisions |

**The honest summary: the expensive part is not the judging.** 502 calls settle the cells. What actually stands between
this repository and a well-evaluated small hybrid is **R2** — without a v3→tier bridge, the 502 calls produce an archive
the product cannot read, which is precisely the state it is in today with 2,891 unused verdicts.
