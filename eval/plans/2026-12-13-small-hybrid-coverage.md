# Plan — small-hybrid coverage: the missing and the legacy (2026-12-13)

Status: **draft for review.** Not approved, nothing spent.

## Why this plan exists

Delivery is being considered for `SMALL_HYBRID`, which selects per language between exactly two families
(`ModelCatalogGenerated.smallHybridFamilies` = `translategemma-12b`, `index-translate-9b`). The question asked was
"did every language run on 9b and 12b, graded, and steered where a directive exists?".

**It did run — and the real finding is not a coverage gap, it is a contradiction.** Measured with
`eval/scripts/audit_small_hybrid_coverage.js` (271 targets, both families, every v3 run tree plus the eight legacy
trees the exporter reads):

| | 12B | 9B |
|---|---|---|
| scored under v3 (current instrument) | 247 | 190 |
| judged and **refused** `language_failure` | 20 | 78 |
| no verdict of any kind | 4 | 3 |
| scored on **both** small families | **187** | |
| scored on this family only (other family has no scored cell) | 60 | 3 |
| **total** | 271 | 271 |

Of the 24/81 tags without a scored v3 verdict, **20/78 are refusals, not absences.** They were generated, judged, and
the judge found no trace of the target language. Calling that "not measured" — as I did before writing this audit —
was wrong, and the plan is built on the corrected picture.

### The contradiction, and why it is first

48 tags on 9B and 4 on 12B have **both** a v3 `language_failure` and a legacy v1/v2 score the exporter can route on.
Two of them are routed as usable today:

| tag | family | legacy score (2026-11-10/12) | v3 verdicts of the same cell |
|---|---|---|---|
| `ms-Arab` | index-translate-9b | **6.85 ACCEPTABLE** | `language_failure` × 11 runs |
| `pa-Arab` | index-translate-9b | **7.00 ACCEPTABLE** | `language_failure` |
| `sd-Deva` | index-translate-9b | 5.22 NOT_RECOMMENDED | `language_failure` |
| `xsr-Tibt` | index-translate-9b | 5.16 NOT_RECOMMENDED | `language_failure` |
| `li`, `nd` | index-translate-9b | 2.33 / 2.23 NOT_RECOMMENDED | `language_failure` |

`ms-Arab` and `pa-Arab` are the delivery risk: a 34-row Arabic-script UI rendered by a 9B model that the current
instrument says produces the wrong language, sold as ACCEPTABLE on a November score. Every other tag in this table is
already `NOT_RECOMMENDED`, so the contradiction costs nothing there — but nothing in the pipeline would notice if a
third one drifted up.

### What is genuinely absent

Five cells have no verdict of any kind: `fj`, `grt-Beng`, `ss` on 12B; `ik`, `rhg-Latn` on 9B. (`en` is `SOURCE` and is
excluded from every count here.)

### Steering

- **12B: complete.** All 123 directive tags have a steered v3 cell.
- **9B: 116 of 123.** Seven directive tags were never scored steered on 9B:
  `ms-Arab pa-Arab sd-Deva li nd xsr-Tibt tt-Latn` — six of the seven are the contradiction tags above, and `tt-Latn`
  is refused `language_failure`.

## Objective

Deliver a small hybrid in which **every one of the 271 targets has an explicit, current, single-instrument status on
both small families**, and no language is routed on evidence the current instrument contradicts. "Explicit status" may
be `supported`, `measured-and-refused`, or `unmeasurable-with-cause` — absence of a record is the only failure.

## Non-goals

- Not four-family coverage. AGENTS §4 requires every *measured* language on all four families; this plan closes the
  two-family gap that delivery needs and must **declare** the two heavy families as exclusions for these tags
  (`_coverage_exclusions.json`), not silently omit them.
- Not a new instrument decision. The v3-vs-legacy split is treated as a fixed input: **v3 governs going forward.**
  Adopting a new instrument is a separate decision and is out of scope.
- Not a tier-policy change. `TIER_BOUNDS` / `KNOCKOUT` / `deriveTier` stay untouched.

## Phases

### Phase 1 — Freeze the inventory as a gate (0 calls)

`audit_small_hybrid_coverage.js` exists and writes `eval/reports/small_hybrid_coverage.json`. Add
`check_small_hybrid_coverage.js` that fails when:
1. a target's small-family state is absent from the record (a new tag appears and nothing notices);
2. a tag is routed `ACCEPTABLE`+ in the dataset on a legacy score while any v3 judgement of that cell is
   `language_failure` — the `ms-Arab`/`pa-Arab` condition, asserted by injection;
3. a directive tag has no steered v3 cell on a small family without a declared exclusion.

**Verification:** both directions proved by injection (add a fake tag → fails; remove a contradiction from the record →
fails; restore byte-exact).

### Phase 2 — Resolve the two routed contradictions (≤6 calls)

For `ms-Arab` and `pa-Arab` on 9B, in this order:

1. Take the existing 44-row translations from the runs that already produced them (6–11 cells exist). Check
   admissibility against the shipping configuration: `index-translate:9b-opt`, temperature 0, top_p 1,
   `num_predict >= 512`. `meta.options` is recorded as `null` on the ms waves ("recorded profile as run"), so
   admissibility is established from the run's launcher, not assumed.
2. If admissible → judge one cell with v3 (**1 call each**). If it scores, the contradiction resolves in favour of
   "the language works and the old judge was harsh"; if it refuses `language_failure` again, the legacy score is
   retired and the tag is recorded as refused.
3. If not admissible → regenerate (44 rows, local, free) and judge (**1 call each**).
4. Re-derive the dataset cell through `generate_routing_kotlin.js` **only if** a tier actually changes — and that
   touches tracked `src/generated/kotlin/` files, which needs explicit operator authorisation (AGENTS §2, rules 87–88).
   Until then the tag stays as-is and the contradiction is recorded as known.

**Verification:** the audit's contradiction count for `ACCEPTABLE`+ goes to zero or every remaining case has a written
refusal. Spend: 2 judge calls base, ceiling 6.

### Phase 3 — Record the refusals as decisions, not gaps (0 calls)

46 tags are `language_failure` on a small family with no legacy score claiming otherwise (12B: 16, 9B: 30). They are
**measured**. For each, record in `eval/steering/operator_decisions_2026-12-10.json` (or a dedicated
`small_hybrid_status.json` read by the Phase 1 gate) that the family is measured-and-refused, citing the run and the
v3 status — so the next person asking "did it run?" gets "yes, and here is why it is not routed" instead of a blank.

**Verification:** the Phase 1 gate reports `0` unrecorded refusals; a re-run of the audit reproduces the same 46.

### Phase 4 — Close the five absent cells (≤5 calls + 5 local generations)

`fj`, `grt-Beng`, `ss` (12B) and `ik`, `rhg-Latn` (9B). Generate 44 rows each on the `-opt` tag, judge each once.
A generation that fails outright is recorded `unmeasurable` with the failure text, per rule 25, not retried into
agreement.

**Verification:** `check_round_complete` per cell; the audit reports no `NO_VERDICT_AT_ALL` for the small families.
Spend: 5 calls, ceiling 10.

### Phase 5 — Decide the seven steered directive tags (≤7 calls)

Of the seven directive tags with no steered 9B cell, six are the Phase 2/3 contradiction tags and one (`tt-Latn`) is
refused. After Phase 2–4, each has either a v3 verdict or a recorded refusal. **No new text is authored in this plan.**
A directive whose family is measured-and-refused is *retained* (the directive is per tag, not per family) but recorded
as unsteered on that family with the cause.

**Verification:** the Phase 1 gate's steered-cell assertion passes for all 123 directive tags or lists declared
exclusions.

### Phase 6 — Publish the delivery statement (0 calls)

`eval/reports/small_hybrid_delivery_2026-12-13.md`: 271 targets, each with a status per small family, the routed tier
per language, an explicit list of the languages routed on evidence older than the current instrument (should be zero
after Phase 2), and the honest statement of what is not covered — the two heavy families and the 84 tags whose second
family is refused.

## Spend, stated before the first call

| phase | judge calls | generations |
|---|---|---|
| 1 | 0 | 0 |
| 2 | 2 (ceiling 6) | 0–2 cells |
| 3 | 0 | 0 |
| 4 | 5 (ceiling 10) | 5 cells |
| 5 | 0 (reads 2–4) | 0 |
| 6 | 0 | 0 |
| **total** | **7 base, 16 ceiling** | **≤7 cells** |

All generation runs launch in a visible titled console (AGENTS §1), teed to a log, and are never waited on from the
agent shell (§1b). Judging goes through the judge pool with `--max-calls` set to the phase ceiling (§1c).

## Risks and how each is handled

1. **Re-judging to get the answer we want.** Phase 2 is capped at one call per tag; a second call is a new spend with a
   stated reason, not a retry. A refusal that repeats is a decision.
2. **Inadmissible legacy translations being laundered as current.** Admissibility is asserted from the run launcher and
   the `-opt` tag (AGENTS §3); anything unverified goes to regeneration instead of judgement.
3. **The gate becoming a record nothing reads.** Phase 1's gate is wired into the same invocation as
   `check_measurement_coverage.js` and proved by injection in both directions — the failure mode this repository keeps
   paying for is a checker that fires on nothing.
4. **Scope creep into tier policy.** No `TIER_BOUNDS`, `KNOCKOUT` or `deriveTier` change; any tier that moves does so
   only through a recorded operator decision.
5. **A single draw being read as a measurement.** The `sc` replicate proved a re-judgement of identical bytes moves
   harm by 284. Phase 2 and 4 verdicts are therefore used as **status** (`scored` / `language_failure`), never as a
   ranking between candidates.

## Definition of done

- Every one of the 271 targets has a recorded status on `translategemma-12b` and `index-translate-9b`: scored,
  measured-and-refused, or unmeasurable-with-cause.
- No language is routed at ACCEPTABLE or above on a score the current instrument contradicts.
- All 123 directive tags have a steered small-family cell or a declared exclusion.
- `check_small_hybrid_coverage.js` fails by injection in all three directions and passes on the real tree.
- The delivery report exists, states by name the 63 half-covered tags (60 scored on 12B only, 3 on 9B only) and the 20
  with no cell on either family, and names the two heavy families as declared exclusions.
