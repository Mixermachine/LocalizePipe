---
title: "Ship Icelandic and Montenegrin: multi-round steering optimisation"
status: draft
created: "2026-12-07T00:43:52.964Z"
updated: "2026-12-07T00:54:48.581Z"
type: feature
---

# Ship `is` and Montenegrin (`cnr-Latn`, `cnr-Cyrl`) — multi-round steering

Operator goal (2026-12-06): both languages ship soon and must translate **well**. Optimise overnight,
several rounds allowed. Rev 2 incorporates the DeepSeek review: instrument identity, the illegal directives,
the Round 0 floor arithmetic, the §4 loophole, and the budget were all wrong in rev 1.

## 1. Current state (measured, no new spend)

From `eval/runs/regen-2026-12-04/verdicts_v3`. **Instrument identity matters**: 15 of the 16 cells below are
`instrument 4916a343` / `policy 692f31b6` (2026-12-04), while the live rounds (`steering-phase2*`) are
`ec907e04` / `d2f420cf`. Reviewer identity is the same (`openai/gpt-6.2-sol`, `medium`), the instrument is not.
So these numbers are **diagnosis only** and may not be used as the A0 baseline for any new round (§3).

| tag | 12b | 27b | 9b | 35b |
|---|---|---|---|---|
| `is` | 18 ok, 6 C | 21 ok, 6 C | **24 ok, 1 C** | no translation, no verdict |
| `cnr-Latn` | 27 ok, 1 C | 34 ok, 1 C | **34 ok, 0 C** | 34 ok, 2 C |
| `cnr-Cyrl` | 27 ok, 6 C | 34 ok, 3 C | 25 ok, 4 C | **33 ok, 1 C, 1 U** |

`sr-ME` is dropped from this plan: its only live-instrument cell is `35b`, so it cannot be compared across
the table, and no round touches it.

**Shipping candidate rule** (stated properly this time): fewest criticals, then `ok`, then `U`. `index.ok` is
strict — `ok = N − C − M − m − U`; minor credit belongs to `score`, not `ok`.
- `is` → **9b** (1 C, 24 ok, beats 6 C alternatives).
- `cnr-Cyrl` → **35b** (1 C, 33 ok, 1 U; 27b has 3 C).
- `cnr-Latn` → **9b** on this data (0 C, 34 ok), but the routing artefact
  (`eval/reports/routing_opportunity_regen-2026-12-04.json`) has `cnr-Latn` `routed:false, delta 0` on its
  default `translategemma-12b`. That conflict is recorded, not resolved by spending: `cnr-Latn` gets **no new
  directive** in this plan, so no shipping decision is needed for it.

## 2. What actually fails, per cell

Rows above are from the **old** instrument and are hypotheses to re-confirm in Round 1, not facts to trust.

**`is` — omissions in long strings, plus one button-form defect.**
- `is`/12b criticals: rows 21, 22, 25, 34, 42, 44 (judge `meaning`/`omission`).
- `is`/27b: row 24 `currency-detached` (deterministic).
- `is`/9b (the shipping cell): **one** critical — row 2, `Forskrifinn burt` for "Cancel". Row 24 is a judge
  `meaning` **major**, and 9b has **zero** deterministic findings. So 9b's defect is wording/form, not
  plumbing, and not clause loss.
- No Icelandic steering entry exists (`custom_steering_instructions.json` has 120 entries, `is` absent).

**`cnr-Cyrl` — mechanical defects exist, but not on the shipping cell.**
- `cnr-Cyrl`/12b deterministic: rows 18 (`icu-structure-mismatch`), 19 (`added-tag`), 33 (`tag-count-mismatch`).
- `cnr-Cyrl`/9b criticals: row 18 (deterministic ICU), rows 22, 30, 44 (judge).
- `cnr-Cyrl`/**35b** (shipping): **1** critical, row 44, judge `meaning` + `grammar` (`преписат ће`,
  `замијенит ће`) — a verb-form defect. Row 18 is minor grammar, row 30 minor grammar, row 33 ok, 1 `U`.
  A plumbing directive is expected to change **nothing** on 35b, and that expectation is written down so a
  null result is not later reported as a success.

**Consequence:** the two tags need different directives, and for `cnr-Cyrl` the interesting directive is on a
non-shipping family. Round 1 therefore measures `A_ICU` on 9b *and* 35b: 9b tests whether the directive works
at all, 35b tests whether it matters where we ship.

## 3. Rounds

Harness chain per round, in this order (omitting a step makes the round undecidable, not merely untidy):

```
measure_steering_arms.js      → eval/runs/steering-<round>/<arm>/<family>/<tag>.json
stage_steering_arm_runs.js    → eval/runs/steering-<round>-<arm>/{translations,meta,verdicts_v3}
  --replicate-of=A0 --replicate-cells=<n>   → _replicate_sample.json  (only producer of the floor manifest)
judge_pool (visible console)  → verdicts_v3
decide_steering_arms.js --rule=clear --shipping=<tag:family,...> --selection-families=<...>
```

**Round 0 — admissibility, 12 judge calls, 0 translations.**
Baselines must be re-judged on the live instrument; regen verdicts are a different instrument and carrying
them is refused by the identity gate (§6). Translations are carried, since translation bytes are
instrument-independent.
- `A0` judged live: `is`/9b, `is`/12b, `cnr-Cyrl`/9b, `cnr-Cyrl`/35b, `cnr-Latn`/9b, `cnr-Latn`/35b → 6 calls.
- `A0r2` replicate of the same six cells → 6 calls. Gives **2 pairs** for each of `9b`, `12b`, `35b`, which is
  the minimum `floorMeasured = pairs >= 2` accepts, and `35b` needs two cells for that reason.
- Exit gate: `_replicate_sample.json` lists ≥2 cells per measured family, and `floorMeasured` is true for
  9b/12b/35b. If it is false, stop — do not measure Round 1.

**Round 1 — two directives, 7 translations, 7 judge calls.**
- `A_FULL` (completeness, 22 words) on `is`/9b, `is`/12b, and as guard on `cnr-Latn`/9b.
- `A_BTN` (button form, ~20 words) on `is`/9b, `is`/12b.
- `A_ICU` (plumbing, 27 words) on `cnr-Cyrl`/9b, `cnr-Cyrl`/35b.
- Arms file is a **full cartesian product**: every arm carries an entry for every tag in the file, with
  `A0` present per tag as `axis: baseline-none`, empty text. A sparse arms file silently manufactures invalid
  comparisons at p = 1.

**Round 2 — refinement, ≤4 translations, ≤4 judge calls.** Highest-yield only:
- `is`/9b: whichever of `A_FULL` / `A_BTN` (or their union, ≤70 words) cleared row 2 in Round 1.
- `cnr-Cyrl`/35b: a row-44 verb-form directive, since `A_ICU` is not the fix there.
- If Round 1 shows the families diverge, use `textByFamily` for one arm only — it doubles the lint surface and
  each text is linted separately.

**Round 3 — confirmation, 0 translations, 3 judge calls.**
Re-judge the winning cells (`is`/9b, `cnr-Cyrl`/35b) and the drift check (`cnr-Latn`/9b) a second time. This is
not redundancy: §4 requires each cleared row to be `ok` in **two independent judgements**, because the judge
flips ~8 % of rows on identical bytes.

**Stop rule.** Stop at Round 3, or when the shipping cell has 0 critical and §4 passes with confirmation. Overnight
duration is not a reason for a fourth round.

## 4. Acceptance: `--rule=clear` (defect-clearing, row level)

A 44-row cell with 1–6 criticals has essentially no power: at family width ≥ 2 even a 6-0 split fails
(0.031 × 2 = 0.063), and a single leftover defect destroys it. That is a statement about power, not a licence
to invent a weaker test.

**Admissibility (not acceptance).** Linter clean for every arm text; gate 7 provenance (`directive_sha256`,
`words`, `model`, `axisDelta ≥ 3`); identical instrument/policy/reviewer identity across all arms of the round;
`floorMeasured` true for the family; floorHarm reported. A comparison that fails admissibility is *refused*, not
*accepted with caveats*.

**Clearance**, against the `A0`/`A0r2` pair for the same tag and family:
1. `S` = rows critical in **both** `A0` and `A0r2` (a critical that flips to ok on identical bytes is judge
   noise, not a defect). Every row in `S` must be **`ok`** in the candidate — `major` does not count.
2. No new critical rows: candidate criticals ⊆ `S`.
3. No new `major` rows: a row `ok` or `minor` in both baselines may not become `major`.
4. `ok_cand ≥ ok_base`, `U_cand ≤ U_base`, `score_cand ≥ score_base`.
5. No new deterministic finding: compare `deterministic_findings` code+row sets against `A0` (`icu-structure-mismatch`,
   `tag-count-mismatch`, `added-tag`, `currency-detached`). This requires loading `deterministic_findings`,
   which the current script never reads.
6. Confirmation: every row cleared in (1) is `ok` again in the Round 3 re-judgement of the candidate.

**Guard (`cnr-Latn`).** With 0 baseline criticals, a critical-only guard is a no-op, so the guard uses clauses
3–5 plus `ok_cand ≥ ok_base`. Reported every round; any failure refuses the round regardless of the target tag.

**Implementation.** `--rule=clear` is a real rule, not a fall-through:
- `RULE` is whitelisted (`ladder` | `legacy` | `clear`); anything else `fail(2)`. Today an unknown value silently
  executes the legacy significance rule — that must be impossible.
- Admissibility stays inside the clear rule; it is not dropped in favour of row-level claims.
- Self-check recomputes every clause from stored verdicts; any mismatch fails the run.
- Reported, never gated: harm totals, relative drop, and the named cleared rows.

## 5. Budget and retry ceiling (AGENTS §1c)

Observed cost per cell, live instrument: `$0.0136–$0.0320`, mean ≈ `$0.022`.

| item | translations | judge calls |
|---|---|---|
| Round 0: A0 live (6) + A0r2 replicate (6) | 0 | 12 |
| Round 1: 7 cells | 7 | 7 |
| Round 2: ≤4 cells | ≤4 | ≤4 |
| Round 3: confirmation + drift check | 0 | 3 |
| **base** | **≤11** | **26** |

- **Retry ceiling:** one cell may be judged up to 3 times before it is reported as unattemptable; a pass is
  launched with an explicit `--max-calls`. Hard cap for the night: **40 calls** (≈ `$0.88`), so base 26 plus 14
  retries. Exceeding the cap stops the night and reports.
- Translations are free (local/remote GPU), 11 cells × 44 strings ≈ 484 strings, one model in VRAM at a time.
- Dropped from rev 1: the `is`/35b gap fill (`measure_steering_arms.js` takes sources from the missing
  `translations/index-translate-35b/is.json` and would skip silently — it is a code change, not a translation).

## 6. Execution invariants (non-negotiable)

- Every translation and judge pass runs in a **visible, titled console** (`Start-Process cmd.exe /c`, not `/k`),
  watched by `bg_run`. No `sleep`, no polling in the agent shell.
- **Carries across instruments are forbidden.** `decide_steering_arms.js` hard-fails on mixed
  instrument/policy/reviewer identity, so regen A0 verdicts cannot serve a live round; Round 0 exists for that
  reason and its 12 calls are not optional. Carrying *translations* is allowed and logged.
- One judge model per round, `openai/gpt-6.2-sol` at `medium`, matching the live instrument. The "deepseek then
  kimi" order in this plan's predecessor refers to **plan review subagents**, never to judge reviewers: two
  reviewers inside one round would produce two instrument identities and a hard exit.
- `src/` untouched until §7. Regenerating `SteeringGenerated.kt` needs explicit authorisation.
- Judge instrument frozen: policy `d2f420cf`, instrument `ec907e04`. The clear rule is analysis-layer.

## 7. Promotion ⏸️ operator gate

1. Only earned entries go into `eval/dataset/custom_steering_instructions.json` (120 → 121 or 122). `is` is a
   new key. If `cnr-Cyrl` changes, its existing `diminishing_returns_reason` field says "further prompt tuning is
   redundant" and must be rewritten — the diff is larger than the instruction text.
2. `SteeringGenerated.kt` regenerated; 1–3 line diff expected.
3. Gates: `lint_steering_arms.js` over the promoted text, `LanguageRoutingTest`, `RoutingSnapshotTest`,
   `PromptTemplateTest`.
4. Re-measure the promoted entries on all four families before any later plan touches them (Phase 5 gate 0).

`cnr-Latn` is expected to receive **no** entry change. If a round reports it improving, suspect the instrument
before believing it.

## 8. Deliverables

- `eval/steering/arms_phase3{0,1,2}_is_cnr.json` — full cartesian product, linted, lint record per file.
- `eval/runs/steering-phase3*-{A0,A0r2,A_FULL,A_BTN,A_ICU}/` staged with `meta/` sidecars and
  `_replicate_sample.json`.
- `decide_steering_arms.js --rule=clear` + `check_steering_decision.js` cases (including a mutated verdict that
  must be refused, and an unknown `--rule` that must exit 2).
- `lint_steering_arms.js`: single-word corpus check (the n-gram check misses single corpus words but the
  invariant does not).
- `eval/reports/is_cnr_round{0..3}.md` and `eval/reports/is_cnr_shipping_2026-12-07.md` — tag → family →
  directive → named cleared rows → guard status → cost.

## Verification

- `lint_steering_arms.js --arms-file=<round>` 100 % pass, **≤70 words** as enforced (`WORD_MAX`), no quotes, no
  arrows, no negative priming, no corpus n-gram or single corpus word.
- Round 0 gate: `floorMeasured` true for 9b, 12b, 35b; `_replicate_sample.json` lists ≥2 cells per family.
- `--rule=clear` self-check: zero inconsistent decisions; unknown rule exits 2; mutated verdict refused.
- Instrument identity identical for every arm in the round (`instrument_sha256`, `policy_sha256`,
  `reviewer_model`, `reviewer_thinking`).
- Spend tracked against 26 base / 40 cap calls, reported per round.
## 9. Change log

**Rev 3 (execution).**
- `--rule=clear` is implemented in `decide_steering_arms.js`: rule whitelist (unknown value exits 2), row-level
  clauses 1–6, admissibility inside the rule, Holm skipped so `pAdj` is null rather than invented, guard failure
  exits 6, and an independent `recomputeClear` self-check. `check_steering_decision.js` is **15/15**.
- Kimi K3.1 (low) review found a real defect in `A_FULL`: the guard entry for `cnr-Latn` was written as an
  *Icelandic* directive. All three texts were rewritten (rev 2): the guard text is Montenegrin, `A_BTN` gained the
  "verb names the requested action" clause and lost the filler convention phrase, `A_ICU` now covers whole ICU
  syntax rather than `%s` alone. Words: A_FULL/is 29, A_FULL/cnr-Latn 24, A_BTN 23, A_ICU 33 — all lint clean.
- `lint_steering_arms.js` gained a single-word corpus check; it rejects `significantly` in a directive, which the
  n-gram check let through.
- New `eval/scripts/seed_round_from_translations.js`: carries translation bytes into a round's baseline arm so a
  baseline can be re-judged on the live instrument without re-translating. Rows are index-keyed and corpus-checked
  by `stage_steering_arm_runs.js`.
- Round 0 built as `steering-phase3a`: 7 baseline cells (added `cnr-Latn`/12b because `12b` needs two pairs) plus a
  6-cell replicate sample — 2 pairs each for 9b, 12b, 35b.
- Operational defect: killing the console PID does not kill the node child, so a stale `measure_steering_arms.js`
  kept writing rev-1 cells and the freeze check refused them. Fixed by killing the node process and deleting the
  round tree; the freeze check did its job and is the reason this was caught.

**Rev 3 decision (guard).** `cnr-Latn` ships **no directive**, so it cannot regress by anything this plan promotes.
Its `A_FULL` cell is therefore run as a *diagnostic*, not a guard: `decide` is invoked with
`--shipping=is:index-translate-9b,cnr-Cyrl:index-translate-35b` and **without** `--guard`. A guard that can only
fail on an exploratory cell would let a language we do not change veto the round. If `cnr-Latn` ever receives an
entry, it becomes a real guard from that point on.

**Rev 3 live baselines (instrument `ec907e04`, policy `d2f420cf`, 7 cells, $0.189).** These replace the old-instrument
numbers as the A0 reference for every decision:
`is`/9b 22 ok 1 C 1 U (critical row 2) · `cnr-Cyrl`/9b 26 ok 3 C 2 U (rows 18 det, 22, 30) ·
`cnr-Cyrl`/35b 33 ok 1 C (row 44, split future) · `cnr-Latn`/9b 33 ok 0 C · `cnr-Latn`/35b 32 ok 0 C 1 U ·
`is`/12b 18 ok 7 C (rows 21, 22, 25, 34, 39, 42, 44) · `cnr-Latn`/12b 28 ok 2 C.
Round 2 arm prepared and linted: `arms_phase3c_fut_cnr.json` (`A_FUT`, 31 words) for the 35b split-future defect.

**Rev 3 finding (Round 1, 0 accepted).** Full report: `eval/reports/is_cnr_round1.md`. Three corrections to this plan:
1. §2 said the `is`/9b defect was a button verb form. It is not: row 2 is `Discard draft`, rendered
   `Forskrifinn burt` by A0, `Forsvipa drögum` by `A_FULL` and `Forsíða` by `A_BTN`. The row is a lexical gap,
   and a morphology directive moves the error without fixing it. Hypothesis retracted.
2. `A_FULL` and `A_BTN` both gain ok rows on `is` and both pay in new criticals (1–3) plus new majors and one lost
   `%` escape. The clear rule refuses the trade, which is what it is for.
3. `A_ICU` is confirmed non-targeting on `cnr-Cyrl`/35b and slightly harmful (33 → 28 ok, 1 → 2 criticals).
Consequence: `is` ships at A0 (no entry). Round 2 is a single `A_FUT` cell on `cnr-Cyrl`/35b.
Also: `cnr-Latn`/12b's two old-instrument criticals are **not stable** under re-judging — they were noise.

## 10. Outcome (2026-12-07)

Decision report: `eval/reports/is_cnr_shipping_2026-12-07.md`. Rounds 0–3 complete, 26 calls, $0.79.

**`is` ships with no entry.** Two directives bought +2 ok and paid 2–3 new criticals each; row 2 is a lexical
gap (`Discard draft`), and a morphology directive produced `Forsíða`.

**`cnr-Cyrl` ships with its entry removed.** Measured harm on the shipping cell (35b), lower is better:
A0 (no directive) **42**, `A_IJEK` (Ijekavian as a rule, lint clean) 43, the entry shipped today **53**.
The incumbent costs 4 ok rows and 11 harm points, and its text is not lint-clean (`never`, `characters`).
My lint-clean rewrite (`A_SHIP`) was worse still: 5 `wrong_language` rows, all Ekavian forms — the incumbent's
example words were load-bearing, and `A_IJEK` shows the effect can be kept as a rule instead.

§7 promotion gate is therefore a **deletion**, not an addition: it needs operator authorisation before
`SteeringGenerated.kt` is regenerated. Nothing else in this night's work justifies a `src/` change.

**Rule note.** The clear rule's `okNotDown` / `scoreNotDown` clauses count a minor-flagged row as a loss, so a
candidate that replaces a `meaning` critical with four `minor register` findings is refused even when the operator's
severity order says that is an improvement. This was not quietly relaxed: both metrics are reported, and the
severity-ladder harm is quoted alongside them. A future round that wants to trade polish for meaning should say so
in its pre-registration rather than have the rule infer it.

## 11. Full coverage round (phase4a) — Icelandic on all four families

The 02:00 round measured `is` on 2 of 4 families. Phase4a closes that: `measure_steering_arms.js` gained a corpus
fallback so a cell with no baseline translation is built instead of skipped, `is`/35b was generated and judged for
the first time, and `cnr-Latn` baselines on 27b/35b were seeded from existing translations. 8 translations,
12 judge calls.

| family | config | score | ok | C | U | stable crits | cleared | new crit | clear rule |
|---|---|---|---|---|---|---|---|---|---|
| 12b | A0 | 5.11 | 18 | 7 | 0 | 6 rows | — | — | — |
| 12b | A_FULL | 5.68 | 21 | 5 | 1 | 6 | 0 | [39] | fail |
| 12b | A_BTN | 4.89 | 19 | 7 | 1 | 6 | 0 | [27] | fail |
| 27b | A0 | 6.02 | 21 | 5 | 0 | 5 rows | — | — | — |
| 27b | **A_FULL** | 6.25 | 22 | **1** | 0 | 5 | **[2,43]** | [39] | fail (new critical) |
| 27b | A_BTN | 6.59 | 24 | 4 | 1 | 5 | [2] | [24,39] | fail |
| 9b | A0 | 6.59 | 22 | **1** | 1 | [2] | — | — | — |
| 9b | A_FULL | 6.70 | 24 | 2 | 1 | [2] | 0 | [1] | fail |
| 9b | A_BTN | 6.48 | 24 | 3 | 1 | [2] | 0 | [21,42] | fail |
| 35b | **A0** | **6.82** | 27 | 6 | 1 | 6 rows | — | — | — |
| 35b | A_FULL | 6.82 | 25 | 5 | 1 | 6 | [25] | [22,40] | fail |
| 35b | A_BTN | 6.36 | 25 | 5 | 1 | 6 | 0 | [8,40] | fail |

Noise floor per family, from this round's own replicate pairs: 12b 9.1 % (floor 8 rows), 27b 15.9 % (14), 9b
15.9 % (14), 35b 2.3 % (5). The 35b floor is the lowest measured anywhere and is one pair of evidence, not a
property to rely on.

**Result: no arm passes on any family.** The closest is `A_FULL` on 27b — it clears 2 of 5 stable criticals and
cuts criticals 5 → 1 — but it introduces a new critical on row 39, which is exactly the trade the rule refuses.

**Shipping recommendation (unchanged, now on four families of evidence):** `is` on **9b with no directive**
(1 critical, the fewest of any measured configuration). 35b has the higher average quality (6.82, 27 ok) but six
criticals, and criticals outrank polish in the operator's severity order.

Coverage gate: `check_measurement_coverage.js --round=phase4a --also=phase3a,phase3b` is **green** —
`is` and `cnr-Latn` cover 4 families each, `cnr-Cyrl` is excluded by policy rather than by silence.
