# Multi-script tag comparison — final

Date: 2026-12-10
Plan: `.pi/plans/2026-12-08-multiscript-tag-vs-steering.md`
State, rules and per-wave log: `.pi/plans/2026-12-08-multiscript-execution-state.md`

## Question

For each (model family, tag) of a language written in more than one alphabet: is the explicit script subtag, the bare
tag, or the bare tag plus script-pinning text the better configuration — compared at its best steering, never against an
untuned intermediate?

## Coverage

**76 of 77 tags measured. 148 configurations decided** (2 families per tag, three shapes per configuration).
The one gap is `cnr-Cyrl`, excluded by policy in `eval/language_status.json`, recorded in each round that touched it.

Rounds: `ms1`–`ms15` plus `msfix` (the corrected-length retest) and `msbase2` (no-directive baselines for the 40 added
script tags). Decisions and selections: `steering_ms*_decision_ms*.json`, `multiscript_selection_ms*.json`.

## Correction (2026-12-10, applied after review)

Two statements in the first version of this report were wrong, and both came from reading the wrong objects:

1. **"0 certified" was wrong.** `steering_ms8_decision_ms8.json` `acceptedCells` contains `tt-Latn`/T1b/12b — the rule
   accepted it. What failed afterwards was the confirmation round.
2. **The p column quoted a statistic the rule never used.** `decide_steering_arms.js` gates on a rank-move sign test
   (`binomialTwoSided(l.better, l.worse)`); the numbers in the table came from the binary row McNemar via
   `select_tag_attempts.js`. Applied values were `wo` 1.000, `mg` 0.267, `sd-Deva` 0.678, `ha` 0.607 — not the 0.549 /
   0.375 / 0.119 / 0.625 that were published.
3. `select_tag_attempts.js` also omitted `significant` from its gate set, so it labelled `bjn-Latn` and `uz-Cyrl` as
   winners while their decision files said `accepted: false`.

Fixed in this order: `select_tag_attempts.js` now reads the ladder's gates, statistic and `acceptedCells`;
`check_selection_consistency.js` fails when a report contradicts its decision file; all 15 multi-script selection
reports were regenerated. Corrected status: **one configuration accepted by the rule (`tt-Latn`), three shipped by
operator decision, zero certified by confirmation.**

## Result

**3 selections, 0 confirmed, 0 shipped.**

| configuration | selection (3 shapes) | confirmation (fresh generations) | verdict |
|---|---|---|---|
| `tt-Latn` / 12b / T1b | harm 3466 → 1454, drop 2012, floor 240, p_adj 2.0e-4 | judge defects 26 → 11, p_adj 0.023; floor unmeasurable, secondary/abstention fail | not certified |
| `bjn-Latn` / 12b / T1b | harm 2584 → 810, drop 1774, floor 193, p_adj 6.6e-4 | judge defects 22 → 14, drop 8 vs floor 6, p_adj 0.68 | not certified |
| `uz-Cyrl` / 12b / T1b | harm 2186 → 828, drop 1358, floor 235, p_adj 2.6e-3 | judge defects 21 → 9, drop 12 vs floor 5, p_adj 0.023 | not certified |

All three share one shape: a large effect measured against a baseline that a **single generation sample** placed at
harm 2000–3500, and a much smaller effect on fresh samples. Three fresh samples of bare `tt-Latn` produced 24, 27 and
31 wrong-language rows out of 44 — the model flips between Latin and Cyrillic per sample. A basic sample cannot be the
comparator for a script-ambiguous tag, so the selection rule's floor (judge self-flip on identical bytes) cannot see the
variance that produced the win.

Recorded in `eval/steering/multiscript_winners.json` with `shipping: none` for all three.

## The language-level claim does not exist

Per-family direction, comparing each tag at its own baseline (`eval/reports/multiscript_tag_claims.json`):

```
index-translate-9b   4 languages prefer an explicit script tag, 5 prefer the bare tag   sign test p = 1.00
translategemma-12b   5 prefer an explicit script tag,        7 prefer the bare tag     sign test p = 0.77
```

The plan requires 10 of 11 in the same direction (p = 0.012) to make a claim; neither family comes close. Worse, the two
families **disagree for the same language**: `cnr` prefers `cnr-Latn` on 9b and `cnr` on 12b; `tk` prefers `tk-Latn` on
9b and `tk` on 12b; `uz` prefers `uz-Cyrl` on 9b and `uz` on 12b; `sd` prefers `sd` on 9b and `sd-Arab` on 12b.

That is the finding, and it agrees with the standing directive rule: **which script a tag should carry is a property of
the (family, language) pair, not of the language**, and not something one ranking can settle.

## What the families cannot do

These tags have **no usable baseline on either family** — the bare tag or the script tag does not produce the language
in that script at all, with no directive and with all three shapes:

```
pi-Deva pi-Mymr pi-Sinh pi-Thai  (Pali, all four scripts)
unr-Beng unr-Deva                (Mundari)
bjn-Arab  kk-Arab mg-Arab ff-Adlm ff-Arab so-Arab ha-Arab tg-Arab ug-Cyrl
sd-Khoj sd-Sind  iu-Latn  ku-Arab ku-Cyrl ku-Yezi uz-Arab  tt-Latn(9b) tk-Cyrl(9b) az-Arab
```

For Pali and Mundari the families produced nothing usable in **any** configuration, so no steering text can address
them; for the rest the script tag itself is undeliverable by that family. These are routing facts, not steering
opportunities.

Two further limits belong to the instrument, not the languages, and are recorded in the rounds' `_coverage_exclusions.json`:

- `ber-Tfng` — 9b emits 1 row of 44 in Tifinagh, and 12b's rows fail v3 evidence verification: the normaliser has no
  Tifinagh case, so a *correct* row cannot be confirmed.
- `tk-Cyrl`/12b, `zh-Hant`/9b, `uz-Arab`/9b, `uz-Cyrl`/9b, `ku-Cyrl`/12b — same mixed-script evidence class, plus one
  malformed judge response.

## The instrument problems this programme exposed

1. **Selection was ranked by smallest p** — a two-sided p is small for a catastrophic worsening too. `pa-Arab`/12b
   measured p 0.000 with every gate failing. Selection now ranks by harm drop (rule 14).
2. **A gate pass was labelled a winner before Holm ran** (`sd-Deva`/12b printed WIN at p_adj 0.355). Holm now clears it
   (rule 17).
3. **The three shapes could be shorter than baseline+3 words**, so four long-directive tags were rejected mechanically
   (rule 16, retested in `msfix`).
4. **A closed console prompt (`choice`) could block a wave bat forever** after measure finished (rule 21).
5. **A judge pass that spends calls and returns nothing looks exactly like a finished pass** — `judge_pool_exit.reason`
   reads "call budget exhausted" in both cases. On 2026-12-10 this wasted ~47 paid calls (rules 22–24, plus
   `check_judge_health.js`, which reads the append-only ledger, decides on *refusals* and runs before every pass).

## Spend

Legacy steering programme ≈ $3.5, multi-script programme ≈ **600 judge calls** across ms1–ms15, `msfix`, `msbase2` and
the three confirmation rounds. No round exceeded the ceiling declared in its `_round_plan.json`; the outage's ~47 calls
were the only unbudgeted spend and are documented above.
