# Verdict: the acceptance rule, judged by what a user experiences

Question: **does the rule produce a better outcome for a user of the app?**

Operator's order, which the rule did not encode: **wrong language is worst** (unreadable), grammar problems in the right
language are usable, meaning errors are more serious than grammar but still better than an unreadable string, because
meaning can often be inferred.

Both reviews (DeepSeek v4.1-flash, Kimi k3.1-pro-medium) agreed on the diagnosis and on the ladder; Kimi corrected two
things in the draft — `meaning ≈ grammar` was wrong (meaning must rank worse than grammar), and an abstention tolerance
band would reopen the laundering that `ho` A2 represents.

## Verdict

**Remove — they gate on the shape of the defect histogram, not on user harm:**

| gate | why it goes |
|---|---|
| `codeTotalsNotUp` | forbids the transfer that is the improvement: `kg` omission 3→5 while unreadable rows fell 26→3 |
| `secondaryCodesDoNotRise` | same error per code |
| compensation half of `abstentionAndCompensationBothBounds` | demands clean rows grow, so a right-language-wrong-meaning string can never win |
| `dropHalf` | arbitrary 50 % bar; it refused `kg` at 48.4 % |
| `targetedFalls` **as a gate** | claim integrity, not user experience — kept as a reported field |

**Rerank:**

- `noJudgeIncrease` → the rank-0 clause of dominance: unreadable rows may never be traded.
- `targetedFalls` + `secondaryCodesDoNotRise` → one **ordered dominance test** on the ladder
  `0 unreadable > 1 meaning > 2 grammar > 3 form > 4 ok`.
- `abstention` stays strict (`U_cand ≤ U_base`) until a separate abstention floor is measured; a band without its own
  noise measurement is a laundering channel.

**Add — one thing:**

- `eval/steering/severity_ladder.json`: the order and costs as versioned data with its own sha, deliberately **not** in
  `eval/judge_policy_v3.json`, because that policy's sha is bound into all 909 stored verdicts and ranking codes there
  would fork the instrument that produced the evidence.

**Keep as validity, unchanged:** `aboveFloor`→ harm floor, `significant` (Holm over the declared 48), `floorMeasured`
(now including the harm floor), `evaluable`, `gate7`.

**Guard against the obvious gaming route:** brevity arbitrage — "output less" buys unreadable→form. A row that newly
carries omission/truncation counts neither as an improvement nor as harm-free.

## The rule that remains

```
accept(cell) = evaluable && floorMeasured && dominance(H) && harmDrop > floorHarm
            && holm(rows that improved vs worsened) < .05 && U_cand <= U_base && provenance
```

Seven clauses, three of them validity. Implemented in `decide_steering_arms.js --rule=ladder` (legacy kept for
reproducing history), self-check recomputes the ladder independently, output written as `*_decision_ladder.json` so the
old reports remain the record of the old rule.

## What it changes — measured, not argued

All five rounds re-decided, same 90 comparisons, no judge spend:

| round | legacy | ladder | accepted |
|---|---|---|---|
| phase2a | 0/16 | 0/16 | — |
| phase2b | 0/32 | 0/32 | — |
| phase2c | 0/24 | 0/24 | — |
| phase2d | 0/16 | **1/16** | `A3/sa` — harm 2507→566, 24 rows better / 5 worse, pAdj 0.026 |
| phase2e | 0/2 | 0/2 | — |

**One improvement, not the handful the raw numbers suggested.** Why the others still fail, concretely:

- `kg` A3: harm 2861→722, but **three previously-ok rows became meaning** — dominance refuses the trade.
- `ho` A2: pAdj 0.006, but abstention **7→23**: half the cell became unjudged. Refused.
- `ho` A3: harm 1817→291, but abstention 19→21 and only 12 better / 6 worse rows — not significant after Holm.
- `27b` (24 comparisons): `harmFloorMeasured` false — one replicate pair. **Unpaid replicate debt, not a rule
  defect.** These can never be accepted whatever their quality until a second replicate run exists.

So the honest summary: the rule was wrong in the way the operator said, correcting it accepts **one** real improvement,
and the remaining refusals are now all explainable in user terms rather than in gate names.
