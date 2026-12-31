# Plan C — validate the shipped directives on the shipping family (2026-12-10) — COMPLETE 2026-12-11

Second plan in the night ladder. Plan A hands off to this one; it does not do C's work.
Companion: `eval/plans/2026-12-10-plan-A-baselines.md` (v5, 0 calls) and `eval/plans/2026-12-10-night-run.md`.

## The gap it closes

**39 of the 123 shipped directives have no steered `translategemma-12b` cell.** The text is in users' prompts today
(`resolveInstructions` reads `SteeringGenerated` by tag, independent of routing), and it has never been measured on the
family that ships it. This is the only workstream on the board that can end with production text changed.

Two facts that set the price, both verified:

| fact | evidence |
|---|---|
| No steered 12b cell exists for any of the 39 | routing: `evidence: not_measured`, `selected: null`, reason "no steered measurement under the shipped directive" |
| Base translations exist but are unjudged | `eval/runs/regen-2026-12-01/translations/translategemma-12b/{am,an,bo,ig,…}.json`, `verdicts_v3/` absent |
| **Those base cells are prompt v4 on another host** | `regen-2026-12-01/meta/.../am.json`: `promptVersion: v4-placement-in-system`, `model: translategemma:12b`, `host: 192.168.178.41` — while the pipeline is v5 / `12b-opt` / local. Judging them as a baseline would **pool across prompt versions**, so they are unusable for C |
| The base *scores* in routing are from another reviewer | `am` base variant: 2.98, `router-group/gemini-3.8-flash-high`, 2026-11-10 — not poolable |

**Consequence: C1 must GENERATE the base side, not copy it.** The first attempt staged the v4 files under a `planC-A0`
run; the judge refused all 37 as incomplete (`promptVersion` mismatch) and spent **0 calls** — the guard worked. The cost
is unchanged (generation is free), but the wave is generation + judging, not judging alone.

So the comparison needs both sides judged under instrument `ec907e04beca07b5`: 44 calls for the base, 44 for the
steered cell.

## Cost — measured by C0, not estimated

C0 ran (0 calls): `eval/reports/planC_manifest.json`.

| | |
|---|---|
| tags with no steered 12b cell | 39 |
| with base translations on disk | **37** |
| with base verdicts | 0 (all unjudged) |
| with shipped text | 39 |
| with a revert line | **3** (only the released tags) |
| not actionable | `tt-Latn`, `uz-Cyrl` — their base side lives in the multi-script runs, not `regen-2026-12-01` |

**Actionable: 37 tags, 3,256 calls** (1,628 base + 1,628 steered). Batch plan below is sized for 37.

Also from C0: **34 of 37 have no revert line**, so a `revert` verdict on them currently has no recorded action. That is
recorded per tag as `revertLine: null` and must be resolved before any revert is claimed.

Original estimate for all 39 was 3,432 calls (88 each) in five batches:

| batch | tags | calls |
|---|---|---|
| C1 | 8 | 704 (base side only: 352) |
| C2 | 8 | 704 |
| C3 | 8 | 704 |
| C4 | 8 | 704 |
| C5 | 7 | 616 |

Each batch is a checkpoint: judge health before it, ledger reconciliation after it. A batch that produces 0 verdicts stops
the plan; a larger `--max-calls` is never the response.

## Waves

| wave | what | calls |
|---|---|---|
| **C0** | Free inventory: for each of the 39, confirm the base translations exist and hash; emit `eval/reports/planC_manifest.json` with tag, shipped text sha, base translation sha, and whether a revert line exists. | 0 |
| **C1** | Generate and judge the 39 **base** cells under v5 (the v4 cells could not be reused). | 1,716 rows ≈ 39 calls |
| **C2** | Generate the 39 **steered** cells using the exact shipped text (free, local GPU), stage, judge. | 1,716 rows ≈ 39 calls |
| **C3** | Score: per tag, harm(steered) vs harm(base), scored on the severity ladder; screen against the judge band `q95 = 335` (`eval/steering/judge_noise.json`); safety = rank-0 rows must not rise beyond the judge's own flip rate (~1.3 rows/cell). | 0 |
| **C4** | Verdicts per tag: `keep`, `revert`, `undetermined`, each carrying the two harm numbers and the rank-0 counts. Write `eval/reports/planC_shipped_directives.json` + a markdown table. | 0 |

C1 and C2 are separable: if the night ends early, base-only means the tags remain unmeasured rather than half-measured,
which is the honest state and cheaper to resume.

## The decision rule, stated before the calls

Deliberately **not** a p-value and not a "would certify" claim:

1. **Endpoint**: severity-weighted harm, weights 100/10/3/1/0. A directive that fixes `wrong_language` shows up as a
   large drop because rank 0 costs 100, not because a test said so.
2. **Screen**: the paired difference is compared with the judge band 335 — the q95 of 343 identical-byte
   re-judgements. Inside the band is `undetermined`, not "no effect".
3. **Safety**: rank-0 rows must not rise. A rise is compared against the judge's own flip rate before it is called harm,
   because identical bytes already move rank-0 by a row or three.
4. **No certification.** One pair cannot certify under `sev-v2` r5 (n ≥ 3 independent pairs). C produces
   keep/revert/undetermined, which is exactly the decision the product needs and which the rule supports at n = 1.
5. **No pooling** across the router-group gemini scores in routing: different reviewer, different instrument, not
   comparable.

## Revert path

`operator_releases.json` carries a one-line revert only for the three released directives. For the other 36, C0 records
`revertLine: null` and C4 must name one of:

- restore the previous shipped text (if a snapshot exists — `custom_steering_instructions.pre_universal_elevation.json`
  is one), or
- remove the tag from `custom_steering_instructions.json` and regenerate `SteeringGenerated.kt`, or
- `revert-not-available`, stated per tag, so an unactionable verdict is visible as such rather than implied.

## Stop conditions

| trigger | action |
|---|---|
| judge health ≠ ok before a batch | stop, do not judge |
| a batch ends with 0 verdicts | stop; diagnose; do not relaunch |
| a batch's spend exceeds its stated calls | stop and reconcile |
| > 20 % of a batch returns `invalid v3` (the ms8e defect) | stop; the cells are judge-limited, not evidence against the directive |
| two `measure` processes would run at once | never (rule 15) |

## Outcome (2026-12-11)

Waves C0–C4 ran. Judged 35 base + 35 steered cells (2 base cells failed to judge: `tt` returned no JSON after three
attempts, `dz` never completed).

**Spend, corrected 2026-12-11.** An earlier version of this file said ≈2,992 calls, which was wrong by 44×: a judge call
covers a whole cell, not one row (one response carries all 44 rows — the `xsr-Tibt` rejection names "row 37 … row 44";
`regen-2026-12-04` shows 962 `ok` ledger entries for 909 verdicts). Plan C therefore spent **≈90 calls**, all-time
recorded judge calls are **7,524**, and measuring the remaining 84 directives costs **≈168 calls**, not 7,392.

| verdict | n | tags |
|---|---|---|
| keep | 8 | `sa` 5.0×, `li` 4.0×, `bjn-Latn` 3.8×, `bh` 3.2×, `os` 2.0×, `rw` 2.0×, `rm` 1.4×, `an` 1.4× |
| revert | 2 | `io` (−352, rank-0 6→10), `nr` (−356, 11→15) |
| undetermined | 24 | incl. `bo` 629 and `ti` 623, which fail dominance by one row |
| not measured | 5 | `dz`, `tt`, `xsr-Tibt`, `tt-Latn`, `uz-Cyrl` |

**Keystone check, run after the fact:** for all 10 actionable tags the directive hash recorded when the text was generated
equals the hash of the text in `custom_steering_instructions.json` today. The text measured is the text shipped.

**What remains, and none of it is authorised tonight:** a decision on the two reverts (records exist in
`eval/steering/reverts.json`, `decidedBy` null), the uncommitted dataset drift (`sa`, `bjn-Latn` text is not in version
control), a second pair per keep if any should be certified (88 calls each), and the 84 directives never measured on 12b.

## Definition of done

- `planC_manifest.json` covers all 39 tags with hashes and revert lines.
- Every tag has a verdict or an explicit reason it has none.
- Each verdict carries harm(base), harm(steered), the rank-0 pair, and which of `keep`/`revert`/`undetermined` it is.
- Zero verdicts depend on a p-value, and no router-group score is used as a baseline.


## C2 — the remaining 84 directives (running 2026-12-11)

The 39-tag round left 84 of the 123 directives with no v5 evidence on the shipping family. Round `planC2` measures
them: `A0` empty baseline + `S1` the shipped text verbatim, both generated under prompt v5 / `translategemma:12b-opt`.

| step | command | cost |
|---|---|---|
| generate | `run_planC2_generate.bat` (window PID 13908) | free, ~5 h GPU |
| stage | inside the same launcher: `stage_steering_arm_runs.js --round=planC2 --arms=A0,S1` | free |
| judge | `run_planC2_finish.bat` → completeness + union gate, then `--run=steering-planC2-A0` and `-S1`, `--max-calls=140` each | **~216 calls** (1.27–1.30 per cell from the ledger; retry ceiling 504, so 140/side is normal-path only) |
| score | `node eval/scripts/score_planC.js --round=planC2 --write` | free |

The scorer now refuses a wrong round and refuses to write a partial table, so the score step cannot repeat the defect
that the reviews caught (`--round=planC2 --write` currently exits 2 and writes nothing).

### Review corrections (2026-12-11, two reviewers, PASS-WITH-CHANGES)

1. **Two tags were covered by no round, and three had no verdict.** The 84 was computed as 123 minus planC's *tag list*
   (39), not its measured set (34), so `tt-Latn` and `uz-Cyrl` fell between the rounds; and `dz`, `tt`, `xsr-Tibt` were
   generated under planC with 44 rows on both sides but were never judged. Corrected: `planC2b` is **two** tags
   (`tt-Latn`, `uz-Cyrl`) and the three stragglers are judged in the planC round — 3 calls, no regeneration. Coverage of
   123 of 123 is now asserted, not claimed: `check_round_complete.js --union --rounds=planC,planC2,planC2b` fails when the
   union of arm files does not equal the shipped dataset.
2. **The budget was understated.** planC spent 43 calls for 37 A0 cells and 42 for 35 S1 cells — 1.16–1.20 per cell, so
   84 cells cost ~199 calls, not 168. 140 per side is still ~40 % headroom.
3. **The expectation was not merely self-fulfilling, it was wrong.** `29 %` came from the 39 *worst* tags; the 84 are the
   higher-resource complement, where a keep needs harm(A0) ≥ 335 — about 4 rank-0 rows or 34 rank-2 rows. Yield is
   therefore likely lower, ~24–25 decidable. Precommitment: the report prints harm and rank-0 for all 84 regardless of
   verdict, and `undetermined` means **the text stays shipped and unproven** — never "probably fine".
4. **A partial round staged and judged as complete.** `stage` refuses cells that exist and are short but never notices a
   tag that was never written; both launchers ended on `echo`, so `exit 0` was guaranteed. Now: `check_round_complete.js`
   compares staged cells against the round's own arms file and exits 3 (judging refused), and every launcher propagates
   `%ERRORLEVEL%` instead of printing it.
5. **A judge pass started before staging was a silent no-op** — empty stack, "drained", exit 0. The completeness gate now
   runs first, so that path is closed.

## Committed 2026-12-11

`e0b2d4a` steering directives + family-aware lookup (inert), `e8aa18e` routing re-export (271 targets, script registry,
`cnr-Cyrl` decision recorded), `b240918` the whole evidence tree (`eval/steering` was untracked until now).
