I read the analysis, both gate files, the judge contract, and then recomputed every gate over all 90 stored comparisons plus the underlying translations and verdicts.

## Audit correction before the answer (it changes what the fix is worth)

- Of the 90 comparisons, **only 4 pass Holm** at α=.05 over the declared 48: `2a/A1/kg` (.0249), `2b/A2/ho` (.0469), `2b/A2/sa` (.0469), `2d/A3/kg` (.0132). Significance is doing most of the refusing, not the product gates.
- So the max the product-gate fix can buy is **2 accepted comparisons**, not "the wins we were denied": `2b/A2/sa` (wrong_language rows 24→0, pAdj .047) and `2d/A3/kg` (26→3, pAdj .013). I checked the staged bytes: sa A0 is Hindi, sa A3 is Sanskrit; kg A0 is French-inflected Lingala, kg A3 is target language. Both wins are real.
- The report's "sa 28→13, ho 20→9, kg 31→16 at p<0.01" is **raw** p. Adjusted: 2d sa = .070, 2d ho = .332, 2d kg = .013. Removing product gates flips `kg`, not `sa`/`ho` in that round. And `2b/A2/ho` must stay refused: U 7→23 (52% of the cell abstained) is exactly the laundering that gate exists for.
- Side note, not a rule defect: `floorMeasured` is false for `translategemma-27b` (1 replicate pair), so **24 of 90 comparisons can never be accepted regardless of quality**. That is unpaid replicate debt, not a bad rule.

## (1) Gates that are wrong for the product and must go

| gate | why it must go |
|---|---|
| `dropHalf` (79/90 fail) | Prevents no user-experienced failure. It blocked `2d/A3/kg` — 15 of 31 criticals removed, wrong_language 26→3, pAdj .013 — because 15/31 = 48.4% < 50%. The 50% bar is asserted, not derived; magnitude is already carried by `aboveFloor` + significance. |
| `secondaryCodesDoNotRise` (68/90 fail) | Forbids precisely the transfer the operator calls an improvement. It is what refuses sa (wrong_language 24→0) and kg (26→3) because meaning/grammar instances rise. A defect sliding *down* the severity order is the win, not the harm. |
| `codeTotalsNotUp` (74/90 fail) | Same error, summed per (arm,tag), and it adds `omission` + `untranslated` into one bucket, so a completed target-language sentence that drops a clause counts as a rise against an untranslated string. Measured on kg: omission 3→5 while rank-0 collapsed 26→3. Prevents nothing user-facing. |
| compensation half of `abstentionAndCompensationBothBounds` (50/90 fail) | Demands `ok+m+M` grow by ≥ the criticals removed, i.e. the only credited improvement is "became clean". Under the operator's own order, wrong_language→meaning adds zero clean rows and is still better. It also re-tests magnitude already tested by the drop clause. |
| `targetedFalls` **as a gate** (32/90 fail) | Its named harm is "the arm did not do what its label says" — that is claim integrity, not user experience. It blocks `2d/A3/kg` (meaning 9→11 while wrong_language 26→3). Keep it as a reported field, never as a veto. |

Also remove `noJudgeIncrease` in its current form: `J` counts every critical regardless of code, so it forbids the same legitimate trade one level up. It must be reranked (below), not deleted.

## (2) Gates to rerank, not remove

- **`noJudgeIncrease` → rank-0 non-trade**: `H0_cand ≤ H0_base`, where H0 = rows whose worst code is `wrong_language | untranslated | not_translation`. Right instinct, wrong unit: unreadable rows must never be traded for anything.
- **`secondaryCodesDoNotRise` + `codeTotalsNotUp` + `targetedFalls` → one ordered dominance test**: a rise at rank *k* is allowed only if it is paid for by a fall at a strictly worse rank. Weight-free, so it cannot be tuned to flatter a round.
- **`abstentionAndCompensationBothBounds` → abstention within the noise band**: `U_cand − U_base ≤ floor(family)` instead of `≤ 0`. An absolute non-rise is a structural false-negative for exactly the steering that works in low-resource languages (better target-language output makes the judge more unsure: ho 19→21). It is behaviour-neutral on the 90 — ho A3 still fails significance, ho A2 still blocked by +16.
- **`significant` → keep the gate, rerank the statistic**: currently a row going `ok→minor` counts as a full regression and `critical→major` counts as nothing. Test on ladder position, so noise flips stop entering the discordant counts as critical events.

## (3) Minimum remaining clauses

```
ladder: 0 = wrong_language|untranslated|not_translation
        1 = meaning   2 = grammar|register
        3 = omission|truncation|format_markup|currency_or_number|other
        4 = ok
H_k  = rows landing at rank k        cost(.) monotone, in policy data

accept(cell) =
     evaluable(cell)                      # no unRanged rows; identical row sets
  && floorMeasured(family)                # >= 2 replicate pairs
  && dominance(H)                         # for every k: H_k^cand <= H_k^base + sum_{j<k}(H_j^base - H_j^cand)
  && harmDrop(cell) > floor(family)       # sum cost(k)*H_k, beyond measured noise
  && holm(signTest(b, c), N = 48) < 0.05  # b/c = rows that moved down/up the ladder
  && (U_cand - U_base) <= floor(family)
  && provenance(arm, cell)                # sha + model + declared words + lint bound to judged bytes

target(arm, tag) = accept(12b) && accept(27b)
axis_transfer    = reported, never gated
```
Rank 0 non-trade is the `k=0` case of `dominance`, so it needs no separate clause. Seven clauses replacing thirteen, three of them pure identity/validity.

## (4) Most likely gaming route, and the cheapest guard

**Brevity arbitrage**: the ladder prices *absence* (rank 3) far below *unreadability* (rank 0) by operator decree, so the cheapest directive for a future arm is "output less" — truncate or degrade text into `omission`/`truncation` and bank a large rank-0 fall with no readability gain. It is cheap because the model only has to produce shorter output, and it moves rows across the single biggest price gap in the ladder.

Cheapest guard, one line, no new judge calls: a row that newly carries `omission|truncation` where the baseline row had text **is not counted as an improved pair** (`b`) and still counts in `c` if its rank rose. Guard against label-boundary gaming too: `script_gate.applicable` is `false` for sa/kg/ho, so rank 0 is a pure judge label there — count H0 from the harness script check as well wherever it applies.

## (5) Policy data, with one missing binding

The ladder belongs in **`eval/judge_policy_v3.json`**, not the decision script. It is the same class of object as `deterministic_severity`, already data for the stated reason that it "can be versioned and argued with", and every verdict already cites `policy_sha256`. In the script it would be unversioned: two script revisions could rank identical verdicts differently while the verdict's policy sha stayed constant.

But the binding is currently one-sided: `decide_steering_arms.js` reads policy shas **from the verdicts only** and never reads or hashes the policy file, so today the file's contents are unaudited. Add that check (`sha256(policy file) ∈ verdicts' policy shas`) when the ladder goes in, and freeze the ladder plus costs in one pass before the next paid round — editing the policy after a round invalidates the noise floor and every verdict already paid for. The statistics (`α`, Holm N = 48, floor formula, dominance comparison) stay in the script as pre-registered constants, because they are the things that must not be tunable per round.
