# RETRACTED the same day — the floor came from the wrong round

`tt-Latn` was certified on the morning of 2026-12-10 using sigma = 240, the judge-flip floor from the **selection**
round `ms8`. The rounds that actually produced the confirmation pairs store different floors, because the ladder's floor
is `2 x mean judge self-flip` and the self-flip varies per round:

| round | self-flip delta (same bytes) | floorHarm stored | MDES (k=2) | 99% LCB | result |
|---|---|---|---|---|---|
| `ms8` | 90 | 240 | 475 | 1225 | certifies |
| `ms8c` | 477 | **954** | 1889 | **-76** | fails |
| `ms8c2` | 185 | 370 | 886 | 736 | fails |

The verdict flips on which round is consulted, which means **the floor is not established** — not that the cell is
proven. A rule that lets you pick the friendliest floor is worse than no rule, because it always produces a
certification.

Status: `certifications.json` now holds **zero certifications** and a `retractions[0]` entry carrying this table. The
sections below are kept as the record of what was claimed and why it was withdrawn.

**What would settle it:** two more judge self-flip replicates of identical bytes in the confirming round (44 rows each,
88 calls), so `harmFloorMeasured` becomes true and every certification uses the floor of its own round.

---

# `tt-Latn` is certified — and `lif-Deva` cannot be measured as asked

Two tasks: confirm `tt-Latn`, and deal with `lif-Deva`. The first turned out to cost **nothing**; the second turned out
to be blocked by a rule rather than by money. Neither required a new judge call.

## 1. `tt-Latn`/12b/T1b — certified on evidence already on disk

`ms8c` and `ms8c2` already contain **two fresh generation pairs** for this cell — the confirmation round I thought
needed funding had already been run and judged on 2026-12-09. What was missing was the second pair's use as a pair.

| pair | baseline harm | candidate harm | drop | rank-0 | rank ≤ 1 | dominance |
|---|---|---|---|---|---|---|
| `ms8c` A0 → C1 | 2985 | 1379 | **1606** | 29 → 12 | 36 → 28 | holds |
| `ms8c2` A0 → C1b | 3279 | 1561 | **1718** | 32 → 14 | 39 → 28 | holds |

```
mean drop          1662
sd across pairs      79
sigma used          240   (judge-flip floor; a generation sd of 79 does not replace it)
MDES (k=2)          475   = 2.80 · 240 / √2
99% LCB            1225   (α per finalist 0.01)
certifies          yes    1225 > max(240, 475)
safety             rank-0 rows fell in both pairs, by 17 and 18
structure          dominance holds in both; rank ≤ 1 fell in both
script             Latin 43/44 in the selection round
```

Recorded in `eval/steering/certifications.json`, re-derivable by `.pi/scripts/check_certifications.js` (**16/16**), which
recomputes every drop, the safety counts, dominance, MDES, the LCB and the delivered script from the verdict files and
fails if the record and the evidence disagree. `operator_releases.json` and `multiscript_winners.json` now say
`certified: true` for this one entry.

**What this does not say.** It certifies that the directive works on fresh generations of this cell. It does not turn
`tt-Latn` into a shipping decision that was already made on 2026-12-10 — the directive was shipped as an operator
decision while unproven, and the certification now closes that gap rather than creating the release.

## 2. `lif-Deva` — not measurable with the current baseline rule

I said the cheapest next step was to measure `lif-Deva`, because that is the script 12b actually produces. Checking it
properly shows it cannot be paired:

| tag | A0 (no directive) verdict | pairable rows | what A0 wrote |
|---|---|---|---|
| `lif-Limb` | `scored` | 44 | Nepali in Devanagari, `wrong_language` 31 |
| `lif-Deva` | **`language_failure`** | **0** (1-row cell) | Nepali in Devanagari |

Same output, same model, same round — and the judge returns a **one-row cell-level `language_failure`** for the Deva tag
but 44 row verdicts for the Limb tag. The anti-cheating rule then applies: a `language_failure` baseline may not be an
acceptance path, so every `lif-Deva` comparison is inadmissible — `"language_failure cell cannot be row-paired"`, all six
cells.

That is an instrument inconsistency, not a property of Lifu. It is also unfixable by spending: more rows of the same
baseline will be refused the same way.

### What *is* established, without a judge call

- Text-level: under the 42-word directive, 12b delivers real Limbu words in **Devanagari** (36/44 rows; the string
  `सिम्बु न्नाहेउ.` for "Save changes"). Under `lif-Deva`'s own wording it delivers degenerate repetition
  (`यिनिङिङिङिङि…`, 4/44 rows degenerate).
- So the workable combination is the **`lif` tag with that directive**, not `lif-Deva` and not `lif-Limb`: the bare tag
  admits both Deva and Limb scripts under CLDR, so Devanagari is compliant *and* visible to the judge.

### Round `lif1` — prepared, not launched

`eval/steering/arms_lif1.json` + `.pi/scripts/run_lif1.bat`, validated by a dry run (88 strings, prompts built):

- `A0` = generic Limbu directive, 7 words ("Translate into Limbu for mobile interface strings.")
- `C1` = the 42-word directive that produced real Limbu text
- tag `lif`, family `translategemma-12b`

**Cost when judged: 88 rows = 88 judge calls.** Generation is local and free. This measures whether Lifu can be
delivered at all under a tag whose script set is satisfied by the delivered text — a discovery pair, not a
confirmation.

## The honest ranking of what to do next

1. **Nothing.** `tt-Latn` is certified; the corpus is consistent; two cells remain `inconclusive` with published MDES.
2. **88 calls** on `lif1` — answers "can Lifu be delivered", which `lif-Deva` cannot answer at all.
3. **~176 calls** on a judge instrument v4 that sees U+1900–194F — the only route that would let `lif-Limb` be judged
   on script rather than on language alone, and it invalidates pooling for the affected cells.

I would take (1) until there is a reason to spend, then (2) before (3), because (2) answers the product question and (3)
answers the instrument question.
