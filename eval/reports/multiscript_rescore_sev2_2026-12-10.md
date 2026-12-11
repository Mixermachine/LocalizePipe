# sev-v2 re-score of the stored multi-script corpus — 2026-12-10

**Read-only. Zero judge calls.** This report answers one question: what would the rule that replaces the ladder say
about the 152 configurations already measured, before a single dollar is spent confirming any of them.

| | |
|---|---|
| rule | `eval/steering/decision_rule_sev2.json` (sev-v2) |
| rule sha256 | `8cdc7900b37e2da6…` (`eval/steering/decision_rule_sev2.sha256`) |
| ladder | `severity-ladder-v1`, sha recorded in the report |
| engine | `.pi/scripts/rescore_multiscript.js` (uses `lib/severity_rank.js`, the same code `decide_steering_arms.js` runs) |
| output | `eval/reports/multiscript_rescore_sev2.json` |

## Method

Two co-primary endpoints, exactly as the rule file defines them:

- **Safety** — paired change in rank-0 rows (`wrong_language`, `untranslated`, `not_translation`). Gate: the count must
  not rise. The 97.5 % bound is reported alongside but is *not* the gate (see revision r2).
- **Benefit** — paired change in severity-weighted harm. Gate: lower 97.5 % bound must exceed
  `max(judgeFlipFloor, MDES)`, with `MDES = 2.80 · σ / √n_pairs`.
- **Structure** — ladder dominance unchanged, plus "rank ≤ 1 rows must not rise".
- σ is `max(judge-flip floor, row-level dispersion scaled to the total)`. The floor is a *lower* bound on generation
  sigma, so taking the max is the conservative choice available without fresh generations.

Because sev-v2 certifies only on a confirmation round, discovery-round promotions are labelled
`would-certify-if-confirmed`. **Nothing in this report is a certification.**

## Correction (third pass, same day): dominance was clamped in this report's engine

`rescore_multiscript.js` computed dominance with `Math.max(0, Hb[j] - Hc[j])`, while the ladder text says
`sum_{j<k}(H_base[j] - H_cand[j])` with no clamp. Clamping is not neutral: it forgives exactly the case where a worse
rank got worse. The deciding rule (`decide_steering_arms.js`) was never clamped, so **no stored decision was affected** —
the damage was confined to this report's `structureOk` and its `dominance fails` reasons.

Measured blast radius by re-running: **8 cells** moved from `inconclusive` to `rejected-for-harm`
(`ber-Latn`/9b, `wo`/9b, `iu`/12b, `uz-Latn`/9b, `ks`/12b, and three others). Dominance now lives once, in
`lib/severity_rank.js`, and all three callers use it.

Corrected counts (152 configurations, 80 admissible):

| verdict | n |
|---|---|
| `inadmissible-baseline` | 72 |
| `rejected-for-harm` | 46 |
| `inconclusive` | 25 |
| `screened-in` | 8 (4 from blind) |
| `rejected-for-noncompliance` | 1 |

Separately, the first fix of this introduced a **name collision**: `return { …, dominanceOk }` rebound the key to the
imported function of the same name, so the field held a function, JSON dropped it, and every cell read
`dominanceOk: undefined` — which made `structureOk` truthy for all of them. Written as `dominanceOk: dominance` now.

## Result

| verdict | configurations |
|---|---|
| `inadmissible-baseline` (<40 paired rows) | 72 |
| **admissible total** | **80** |
| `would-certify-if-confirmed` | 1 |
| `inconclusive` | 26 |
| `no-worthwhile-benefit` | 14 |
| `rejected-for-harm` | 38 |
| `rejected-for-noncompliance` | 1 |
| **all configurations** | **152** (8 duplicate keys superseded; 64 single-row pairings excluded) |

**Correction (same day, second pass).** The first version of this table counted 152 "decided" configurations. 72 of them
pair fewer than 40 rows — their baseline verdict is a whole-cell `language_failure` (the `lif-Deva` pattern), so there is
nothing to pair. Scoring those as `no-worthwhile-benefit` was wrong: that verdict's own definition says more rows would
not help, which is false at n=1. **Only 80 configurations are decidable.** Every proportion in this report is a
proportion of 80, not of 152.

### The promotion that survives

| cell | split | harm drop | LCB | MDES | rank-0 rows | script |
|---|---|---|---|---|---|---|
| `tt-Latn` / 12b | seen | 2012 | 1390 | 888 | 34 → 13 | Latin 43/44 ✔ |

`lif-Limb`/12b was promoted in the first pass (3205, LCB 2564) and **withdrawn** by
`eval/reports/promotions_analysis_2026-12-10.md`: it delivers Devanagari in 36 of 44 rows while its tag names Limbu
and its directive says "Use Limbu letters throughout". The judge cannot see U+19xx, so the mismatch was invisible. It is
now `rejected-for-noncompliance`.

### Blind check — corrected, and the earlier claim is withdrawn

Of 152 configurations, 7 are the ones I examined by hand before the rule existed; 145 are blind.

```
promoted from seen   : tt-Latn/translategemma-12b
promoted from blind  : none
conclusion           : blind generalisation NOT demonstrated on this corpus
```

The first version of this report claimed the rule generalised because it promoted `lif-Limb`, a blind configuration.
That promotion does not survive a read of the delivered text: the row is Limbu *language* in *Devanagari*, which is the
script the baseline already used. Withdrawn.

Zero blind promotions is an absence of evidence, not proof of hindsight fitting — but the rule may not be called
validated, and the honest reading is that 145 blind cells contain no compliant, high-margin win to validate it on.

### Negative controls

| control | expected | got |
|---|---|---|
| `pa-Arab`/12b (catastrophic) | `rejected-for-harm` | `rejected-for-harm` — rank-0 rows 10 → 35, harm rose 2465 |
| `ha`/9b | not a promotion | `rejected-for-harm` — rank-0 rows 4 → 7 |
| operator-shipped entries | stay `certified: false` | unchanged; nothing here writes to the dataset |

### The seven seen cells, so the re-score can be audited against what was claimed by hand

| cell | drop | MDES | rank-0 | sev-v2 verdict |
|---|---|---|---|---|
| `tt-Latn`/12b | 2012 | 888 | 34 → 13 | would-certify-if-confirmed |
| `bjn-Latn`/12b | 1774 | 1054 | 25 → 7 | inconclusive |
| `uz-Cyrl`/12b | 1358 | 974 | 21 → 7 | inconclusive |
| `wo`/12b | 960 | 901 | 25 → 15 | inconclusive |
| `sd-Deva`/12b | 551 | 1277 | 23 → 17 | inconclusive |
| `ha`/12b | 300 | 603 | 12 → 9 | inconclusive |
| `mg`/9b | 287 | 586 | 10 → 7 | inconclusive |

Six of the seven are **inconclusive**, not rejected. That is the substantive difference from the ladder: a large harm
drop with a wide interval is "not yet proven", which is a reason to buy rows, not a reason to discard a language.

## Disclosures — three rule revisions made *after* seeing output

Recorded here because a rule adjusted after seeing results must be visible, not folded into a clean-looking table.

- **r2 — safety gate.** The first run gated safety on a margin-0 confidence bound. With the real indicator sd, that
  demands a **4-row drop** before a cell can even be non-inferior, and it rejected **143 of 160** cells for arithmetic
  reasons. The gate is now the observed count (a rise of one row is refused); the bound is reported, not gated.
- **r3 — "harmful".** The first run called a **−1** harm change `rejected-for-harm` on a cell whose noise is ±200. A
  cell is now rejected for harm only when the interval lies entirely below zero.

- **r4 — script compliance (fifth verdict).** `lif-Limb` was promoted while delivering Devanagari for 86 % of its
  rows. An explicit-script tag now requires the tag's script in a majority of rows, read from the translations rather
  than from the verdict. This demoted the only blind promotion.

r2 and r3 do not touch the benefit endpoint, sigma rule, MDES formula or blind split; r4 adds a gate computed outside
the judge. All three are listed inside the rule file under `revisionNote`. The rule sha above
is the sha of the revised text, and both revisions are listed inside the rule file under `revisionNote`.

## What this report does not say

- It does not certify anything. Two cells are *worth confirming*; zero are proven.
- It does not change the product. No dataset, routing table or directive was written.
- It does not establish that `lif-Limb` ships — that needs fresh generations, its own Holm across a frozen finalist
  set, and an operator decision about spending.

## Next decision (yours)

Confirming the two promotions at the reviewer's design is roughly **124 calls** (2 finalists × generations × 44 rows,
plus judge self-flip replicates for the floor). The alternative is to spend nothing and leave both cells
`inconclusive` with a published MDES, which is a legitimate and honest resting state.

The three operator-shipped directives remain `certified: false` regardless of this report.
