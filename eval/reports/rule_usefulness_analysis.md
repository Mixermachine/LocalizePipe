# Is the acceptance rule useful? A product test of every gate

Question being asked, in the operator's words: **does this rule produce a better outcome for a user of the app?**

The user order that matters, stated by the operator:

1. **Wrong language is worst** — the string cannot be understood at all.
2. **Right language with grammar issues** is better — understandable, just clumsy.
3. **Meaning errors are more serious than grammar** but still better than the wrong language, because the intended
   meaning can often be inferred from context.
4. Omission / markup / format: less severe again.

That is a severity order. It is a product judgement, not a measurement, and the current rule does not encode it: it
treats `wrong_language`, `meaning`, `omission`, `grammar` and `format_markup` as one undifferentiated class called
"critical". Every gate below inherits that flatness.

## The gates as they exist (90 comparisons, 0 accepted)

| gate | what it actually asserts | protects against | product value |
|---|---|---|---|
| `dropHalf` | total criticals fall ≥ 50 % | small wins masquerading as wins | **low** — a 40 % cut of unreadable output is still a large win for a user |
| `aboveFloor` | drop exceeds the measured noise floor | noise | **high** (validity) |
| `significant` | row-paired McNemar, Holm over the declared 48 | luck | **high** (validity) |
| `targetedFalls` | the targeted code's count falls | a "win" that never touches the defect it claims | **high, but mis-specified**: counts, not severity |
| `secondaryCodesDoNotRise` | no other code's count rises | sliding the defect elsewhere | **wrong**: a transfer *to a less severe code* necessarily raises that code |
| `abstentionAndCompensationBothBounds` | `ok+m+major` must grow by ≥ the criticals removed; abstention must not rise | relabelling, judge uncertainty | **wrong half / right half**: abstention must not rise (keep); clean rows must grow (remove — a right-language wrong-meaning string adds no clean rows and is still better than unreadable) |
| `codeTotalsNotUp` | sum of judge defect codes must not rise | defect shuffling | **wrong** — same error as the row above |
| `noJudgeIncrease` | criticals must not rise | regression | keep, but implied |
| `floorMeasured` | replicate pairs exist | unmeasured noise | validity, not a product rule |
| `evaluable` | no unattributable rows | unreadable evidence | validity |
| `gate7` | provenance, lint, word budget, declared words | silent overruns | validity, but 6 sub-clauses for one purpose |

## Verdict — keep, remove, rerank, add

**Remove three product gates outright:**
- `codeTotalsNotUp` and `abstentionAndCompensationBothBounds`'s compensation half — both demand that the *shape* of the
  defect histogram not change, which forbids precisely the improvement the operator says is real.
- `dropHalf` — the 50 % bar is arbitrary and has no user meaning. `aboveFloor` + significance already separate signal
  from noise; magnitude can be reported without gating on it.

**Rerank one gate:**
- `targetedFalls` and `secondaryCodesDoNotRise` collapse into a single **severity** test: per row, the new verdict may
  not be *worse* under the order `wrong_language > meaning ≈ grammar > omission ≈ format > ok`. A `wrong_language` row
  becoming `meaning` is an improvement; a `meaning` row becoming `wrong_language` is a regression. Counts are the wrong
  instrument; the order is the instrument.

**Add exactly one thing:**
- A **severity weighting in the judge policy** (`eval/judge_policy_v3.json`), so "harm" is a number the instrument
  computes and every arm is judged by the same ruler. Verdicts already store per-row codes, so this needs no new judge
  calls — only a re-derivation.

**Keep as validity, not as product rules:** `aboveFloor`, `significant`, `floorMeasured`, `evaluable`,
`noJudgeIncrease`. Slim `gate7` to provenance + lint + declared words (drop the duplicated budget check).

## The rule that would remain

One product rule, three validity checks:

```
ACCEPT when
  expected harm per cell falls significantly          (severity-weighted, row-paired, Holm)
  and the drop exceeds the measured noise floor       (validity)
  and abstention does not rise                        (validity)
  and the cells are evaluable                         (validity)
```

That is four clauses instead of eleven, and it is the only version that ranks a right-language-but-wrong-meaning
translation above an unreadable one — which is what the operator says a user experiences.

## Cost of finding out

No judge spend: verdicts store row-level codes, so the severity order can be applied by re-deriving scores and re-running
`decide_steering_arms.js` over the same 90 comparisons. What would change is published before anything is accepted.
