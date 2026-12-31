## Verdict: the proposal does not hold

Its diff would find **zero in-dataset contradictions** (by construction) and the cross-run comparison it relies on is **inadmissible on four axes at once**. Do not spend the time.

## (a) Not comparable — the comparison is invalid

| | routing dataset cells | regen-2026-12-04 |
|---|---|---|
| source tree | `eval/verdicts`, `eval/steered_verdicts`, … (8 fixed stores) | `eval/runs/regen-2026-12-04/verdicts_v3` — **not in `SOURCES`** |
| prompt | unrecorded (verdict has no `promptVersion` field) | `v5-raw-delivery-and-named-language` |
| delivery | unrecorded | `"delivery": "raw"` |
| instrument | v2: 4 subscores → `overall_score` + `tier` + `knockout` | v3: per-row `codes`/severities + `index{}`; **no `overall_score`, no `tier`** |
| judge | `router-group/gemini-3.8-flash-high` | `openai/gpt-6.2-sol` |

The export's `ELIGIBLE_REVIEWERS` gate would **quarantine every regen cell** before selection, even if the directory were wired in. And 91/230 languages are mixed-instrument *inside* regen (e.g. `sc`/35b and `sa`/35b are `ec907e04`, the rest `4916a343`) — `routing_opportunity_regen-2026-12-04.md` already refuses to difference those.

## (b) What the rule actually requires

`deriveTier`: knockout **or** script<9 **or** placeholder<7 → `NOT_RECOMMENDED`; else 9/7.5/6 bounds.
`support` (`export_routing_dataset.js`): `measured.length < 4` → `INDETERMINATE`; all 4 measured **and** best tier < ACCEPTABLE → `UNSUPPORTED_LOCAL`.

So `UNSUPPORTED_LOCAL` = "all four cells measured, none reached ACCEPTABLE" — **not** "no family scored well". Verified against the artifact: 75 `UNSUPPORTED_LOCAL`, **all** with 4/4 measured (0 violations), **0** with any cell ≥ ACCEPTABLE. A tier contradiction is unreachable code. Knockout doesn't "ignore harm" — it is a script/placeholder veto, and harm is not a currency it has.

## (c) No — pending cells cannot explain those tags

220 pending cells produce `INDETERMINATE` (n=53), never `UNSUPPORTED_LOCAL`. None of `sc, aa, kv, kj, ln, sg, kg, ho, sa` appears in `stats.pendingCells`; all have 4/4 measured cells.

## (d) No — harm is the wrong currency

Routing ranks `derivedTier → score → smaller family` (`ModelRouting.kt` `rankOf`/`sortedWith`). `harm` comes from `eval/steering/severity_ladder.json` (rank0 `wrong_language`=100, 10, 3, 1) via `decide_steering_arms.js` — steering-arm analysis. The routing dataset has no harm field. Your figures also don't reconcile: regen `sc` is 35 judge-critical rows on 12b vs **9** on 27b, so 3517/655 is a ladder-weighted sum, not a count.

## (e) The real answer: the table is *right* about these tags

| tag | ds bestFamily | regen best score | regen least-critical | any cell ≥6.0 or unvetoed? |
|---|---|---|---|---|
| sc | 9b | 5.57 (27b) | 27b (9C) | **no** |
| aa / kv / kj / sg | 9b,9b,35b,35b | 0.45 / 0.91 / 0.34 / 0.0 | 27b | **no** |
| ln / ho / sa / kg | 12b,35b,9b,35b | 0.57 / 0.23 / 1.48 / 0.68 | 27b,12b,12b,35b | **no** |

Under the newest instrument every one of the nine is **still vetoed on all four families**, best score ≤5.57 < the 6.0 bar. `UNSUPPORTED_LOCAL` survives both instruments. Only the *least-bad label* moves (27b vs 9b/35b) — and the reliability report already says that label is unstable: two folds agree on family in 70/129 languages, 85 routed by either fold, 40 by both, and **"the table is not shippable on this evidence."**

## What to check instead

1. **Provenance gap (the genuine staleness):** dataset cells record `sourceRun`, `stamp`, `reviewerModel` but **no `promptVersion`/`delivery`**. gen1 base verdicts predate `v5-raw-delivery-and-named-language`, so the table silently spans prompt generations. That is a provenance defect, provable from `eval/verdicts/*` lacking the field — report that, not a tier diff.
2. **No promotion path, by design:** `SOURCES` reads only the 8 promoted stores; `eval/runs/*/verdicts_v3` is unreachable and its judge is outside the eligibility set. The newest measurement can never enter the table. That's an architectural gap, not drift.
3. **The v2→v3 currency mapping is undefined:** `index.score` exists (0–10) but its `veto` is a *different* gate (`critical_veto_share: 0`). Applying it naively demotes **47 currently-SUPPORTED** languages to unsupported — a policy decision, not a publishable diff. Fix the mapping first, then regenerate once.
4. **`bestFamily` is a cosmetic argmax among all-failing families** (`minSufficientFamily: null`). Surfacing it as a recommendation is a consumer/UI defect in the generated table, not a data defect.

A worthwhile report exists here, but it is "the export cannot ingest the newest instrument, and its cells don't record which prompt they were measured under" — not "704 measured cells contradict the newest verdicts." No files were modified.
