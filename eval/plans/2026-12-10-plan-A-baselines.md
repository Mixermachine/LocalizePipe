# Plan A (v2) — baseline regime for the 72 inadmissible configurations

Superseded v1 after three independent `deepseek-v4.1-flash:high` reviews. v1 was rejected as written; this version keeps
what survived and names what changed. Companion: `eval/plans/2026-12-10-night-run.md` (ladder; A runs first).

**Zero calls until A2.** Budget v4: **792 calls** for controls + T1a + T2, with T1b closing free (v3 said 1,232 by pricing
T1b at 44/cell; v2 was 836 and covered T1a only). A negative control is added at A1: one tag where the *empty* directive
already produces correct-language output, so "B1 wins" cannot be manufactured by naming the language.

---

## What the reviews found, and what I could reproduce

| claim | verified? | consequence |
|---|---|---|
| "only 2 of 72 have a usable candidate; the rest are ≥50 % `wrong_language`" | **partly** — I measure **16** genuine candidates, 9 of the 25 I had counted deliver ≥50 % `wrong_language` (`ks`, `ks-Deva`, `ff-Arab`, `mg-Arab`, `pi-Deva`, `pi-Thai`, …) | scope 25 → **16**; reviewer over-corrected but the direction was right |
| "`de` is not in the corpus, so the control cannot run" | **true** — `de` has 0 entries in the multi-script re-score | control list replaced |
| "`az` has no winning arm, so 'between empty and winner' is undefined" | **true** — both `az` families are `rejected-for-harm` | control list replaced |
| "`rescore_multiscript.js` still uses 2.80·z on a row-level sigma, the retired interval" | **true** — `MDES_K 2.80`, `ALPHA_Z 1.96`, `sigmaTotal = max(floor, sd·√44)` | **fixed** this turn: it now screens against the judge band |
| "'MDES at n = 1' is undefined; t(0.995, 0) is infinite" | **true** | A produces screening labels only, never `no-worthwhile-benefit` |
| "at temperature 0 the tuned baseline is byte-frozen too, so n is structurally 1" | **true** — A0 hashes identically in every round | no certification is possible in A, at any call count |
| "the `arms_lif1` baseline is English, not 'in the target language'" | **true** — `Translate into Limbu for mobile interface strings.` | wording corrected |

Two things the reviews got wrong: the scope is 16, not 2; and A is not "arm-vs-arm in disguise" if the baseline gets its
own arm id and regime (below), which is a fixable naming problem, not a design flaw.

## The corrected design

### 1. A new baseline regime, not a replacement for `A0`

The tuned baseline is recorded as arm **`B1`**, stamped `baselineRegime: minimal-directive`, with its own stimulus
version. Consequences, written into the records:

- `B1` harm is **never pooled** with `A0` harm. Same class of rule as "do not pool across instrument shas".
- Every decision that uses `B1` says so in its verdict field.
- The `A0` comparison stays available and reported, not silently retired. For these 72 tags the `A0` answer is "the model
  answered in the wrong language", which is a real product statement, not a measurement artefact.

### 2. What the comparison answers

Not "does steering help" — we know a directive fixes the language, and crediting that is what the anti-cheating rule
prevents. The question is:

> Does a 7–12-word minimal instruction already capture the benefit of the long shipped directive?

If it does, the long directive can be replaced by the minimal one, which is cheaper to audit, cheaper to maintain, and
retires three `certified: false` entries. That is a decision, not a report.

### 3. Rating, unchanged from the severity system

- Endpoint is severity-weighted harm (100/10/3/1/0), never a p-value.
- Safety: rank-0 count must not rise. **Reported with a noise band** — the 343 identical-byte re-judgements show
  `mean|Δharm| 132`, i.e. ≈1.3 weight-100 flips per re-judged cell, so an unchanged cell can move rank-0 by a row or
  three. Safety failures are reported against that band, not assumed noise-free.
- Benefit at n = 1 is **screening only**, against the judge band `q95 = 335` (`eval/steering/judge_noise.json`).
  Labels: `screened-in`, `undetermined`, `rejected-for-harm`. `no-worthwhile-benefit` is an upper-bound claim and is
  **not available at n = 1**.
- No p-value anywhere. If one is printed it is labelled exploratory and no verdict may depend on it.

## Scope — measured, after two reviews refuted the first version (v6)

Two reviews of the v5 analysis refuted three of its claims, and checking them refuted two more of my own:

1. **"None of these 72 tags carries a shipped directive" was false.** Six cells do: `bjn-Latn`/9b, `ms-Arab`/9b,
   `ms-Arab`/12b, `pa-Arab`/9b, `sd-Deva`/9b, `tt-Latn`/9b. I had checked only the `language-defect` subset.
2. **The `script-unproducible` tier was a hardcoded set, and stored text refuted half of it.** Worse, the check itself was
   broken: `ᄠ0` in a JS regex literal parses as `ᄠ` followed by `0`, so every **astral** script (Khojki
   U+11200, Sindhi U+112B0, Adlam U+1E900, Yezidi U+10E80) was measured with a range that matched nothing meaningful.
   Deliverability is now measured as the **dominant** script per row, from the reference arm's own translations, with
   ranges built from code points.
3. **The 10 % admission cut was defensible, but the universe was not**: the unproducible branch ran before admission, so
   "1 of 72" was tier precedence rather than the rule.

Current output, all measured:

| tier | meaning | configs | calls |
|---|---|---|---|
| `comparable` | language-correct reference **and** script delivered on ≥ 50 % of rows | **1** (`lif-Deva`/12b: Devanagari 95 %, wrong_language 2/44) | 44 |
| `language-defect` | reference leaves `wrong_language` on > 10 % of rows | 11 | 484 |
| `script-unproducible` | reference delivers the tag's script on < 50 % of rows — measured, e.g. `sd-Khoj` 0 % Khojki, `sd-Sind` 0 % Sindhi, `sd-Deva` 9 % Devanagari | 42 | **0** |
| `unmeasurable` | reference has < 40 rows | 18 | 1,584 |

### What the measurement shows that the old tiering hid

`sd-Khoj` and `sd-Sind` deliver **0 %** of their named script: the model answers in Arabic-script Sindhi. The judge scores
those cells `wrong_language` 0/44 — it cannot see the mismatch, because `script` sits at rank 2 (weight 3) while
`wrong_language` is rank 0. A language-only gate cannot certify script deliverability; the measured share can.

## What A should now spend

| action | calls |
|---|---|
| Publish the defect list (`planA_scope.json`), with per-cell `referenceArm`, round and judge sha | 0 |
| Close 12 as `script-unproducible` from the registry | 0 |
| Measure the single comparable cell (`lif-Deva`) — only if Lifu is reopened, which the operator dropped | 0–44 |
| `language-defect` (748) and `unmeasurable` (3,696) | **not funded** |

**Plan A total: 0 calls, or 44 if Lifu is reopened.** The night's calls belong to C (39 shipped directives never measured
on 12b), which is the only workstream that touches text users actually receive.

## Waves and cost (v3)

| wave | what | calls |
|---|---|---|
| **A0** | Classify all 72 into T1a/T1b/T2/T3: baseline shape, candidate rows, `wrong_language` share, delivered script, `family_defects` membership. Emits `eval/reports/planA_scope.json`. | 0 |
| **A1** | Controls: `tt-Latn`/12b, `bjn-Latn`/12b, `uz-Cyrl`/12b — each already has a measurable baseline and a candidate. Judge a tuned baseline; it must sit **above** the empty baseline in harm and **below** the winning candidate. | **132** |
| **A2** | T1a: 6 tuned baselines (`bjn-Arab`, `lif-Deva`, `pi`, `pi-Deva`, `tk-Cyrl`, `unr-Deva`), generated free then judged. | **264** |
| **A3** | Re-pair T1a + controls; report per tag whether a minimal directive leaves room for the shipped one. Stop rule: if minimal ties the candidate on ≥ 60 % of cells, recommend shipping minimal prompts and stop the plan. | 0 |
| **A4** | T2: 12 tuned baselines. Stop rule is evaluated **per tier**: T2's candidates are ≥50 % unreadable (rank 0), so a minimal directive beats them almost by construction and pooling T1a with T2 would manufacture the plan's own conclusion. | **528** |
| **A5** | T1b: close from the registry, no measurement. | **0** |
| **A6** | Decision on T3 (4,136), only if A3/A4 show ≥ 60 % of cells producing a usable reading. | 0 or 4,136 |

Total for the recommended path: **792**. With T3: 4,488. Every tier after A3 is a separate decision, and the A3 stop rule applies to T1a alone.

## What stays out unless funded

- **T3** (47 configs, 4,136 calls): 79 % of v1's budget, and its candidates are broken too, for scripts no family emits.
  It is a decision after A3/A4, not part of the recommended path.
- `de` and `az` as controls.
- "MDES at n = 1" and any n=1 `no-worthwhile-benefit`.
- The claim that the tuned baseline is "in the target language": it is an English instruction naming the language, which
  is what the working Lifu construction used.

## Stop conditions

| trigger | action |
|---|---|
| a control's tuned baseline is **not** between empty baseline and candidate | stop; the construction is wrong, not the tags |
| judge invalid-answer mode (2 consecutive cells, 0 verdicts) | stop the wave; record as judge-limited |
| ledger shows more calls than the wave stated | stop and reconcile before the next wave |
| A3 shows minimal ≤ candidate on ≥ 60 % of probes | stop; the product answer is "ship minimal prompts" |

## Final step of this plan: hand off to Plan C

Plan A spends 0 calls and ends by starting `eval/plans/2026-12-10-plan-C-shipped-directives.md`. The handoff has three
gates, and it does not carry A's budget with it:

1. **A's artefacts exist**: `eval/reports/planA_scope.json` classifies all 72, and the tier counts are
   `comparable 1 · language-defect 17 · script-unproducible 12 · unmeasurable 42`.
2. **C's preconditions are checked first** (wave C0, 0 calls): the 39 shipped-but-unmeasured tags have base
   translations on disk, their shipped-text sha is recorded, and every tag has a revert line or an explicit
   `revert-not-available`.
3. **C's budget is stated separately**: 3,432 calls, five batches, each with its own health gate. A's 0 calls are not
   transferred, and C may not start if its own C0 fails.

A does not run C. It ends by writing the scope file and opening C's manifest, so the night has one place where the next
step is declared rather than implied.

## Definition of done

- `planA_scope.json` classifies all 72, each with a group and a reason.
- Three controls green, or the plan stops with the reason.
- `rescore_multiscript.js` reports fewer than 72 `inadmissible-baseline`, and every remaining one names why.
- No verdict in this plan depends on a p-value, and no `B1` number is pooled with an `A0` number.
