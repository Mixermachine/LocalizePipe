# `sc` — three LLM-authored steering rounds, measured

**Date: 2026-12-13.** Family `translategemma-27b`, temperature 0, 44 rows per cell, one instrument
(`ec907e04beca07b5`) for every arm below. Three judge calls, no retries. Pre-registration:
`eval/steering/sc_rounds_2026-12-13.md`. Machine-readable table: `eval/reports/sc_rounds_translategemma-27b.json`.

## Result

| arm | text | harm | rank-0 | wrong-language | grammar | meaning | register | critical |
|---|---|---|---|---|---|---|---|---|
| A0 | empty prompt | 832 | 8 | 5 | 8 | 4 | 0 | 10 |
| C0 | paraphrase control | 441 | 4 | 4 | 8 | 3 | 0 | 4 |
| C1 | previous best (orthography, articles, plurals) | 237 | 2 | 1 | 12 | 2 | 0 | 3 |
| R1 | Logudorese base, gender, su/sa/sos/sas, agreement | 477 | 4 | **0** | 7 | 10 | 0 | 5 |
| R2 | R1 + "preserve the content words as given" | 369 | 3 | 2 | 6 | 7 | 0 | 3 |
| **R3** | R2 + "draw each word from Sardinian usage" | **164** | **1** | 1 | **5** | 6 | 5 | **1** |

All counts are rows out of 44. harm is the severity-weighted total, lower is better.

**WITHDRAWN, same day — see "Replicate" below.** R3 first searched as an adoption on a 73-point margin over C1, inside
the band. A re-judgement of **byte-identical** input then scored the same cell at harm 448 instead of 164 (a 284-point
swing on the same bytes), so R3 and C1 are indistinguishable and nothing selects one over the other. The three rounds
cannot be ordered by harm at all; only "the round-3 text beats the empty prompt in both draws" survives.

## What the three rounds established

**1. The directive class is not exhausted — it is powerful.** Empty prompt 832, three LLM-authored texts 477 → 369 →
164, monotone. rank-0 fell 8 → 1/44 and critical rows 10 → 1. A model that "cannot do Sardinian" reaches an almost
defect-free sheet under the right 58 words. Iterative LLM authorship, shown each round's measured defects, converged.

**2. Each round isolated one mechanism, and the mechanisms trade against each other.**

| lever | gained | paid for with |
|---|---|---|
| R1: explicit morphology (su/sa/sos/sas, -s, agreement) | wrong-language 5 → **0**, grammar 8 → 7 | meaning 4 → 10 — the model rebuilt content words to fit the morphology (`Close` → `Pàrriga` "to talk") |
| R2: "preserve content words as given" | meaning 10 → 7, grammar 6, critical 3 | wrong-language 0 → 2, and the new failures were **Spanish and Italian**, not untranslated English (`Offline` → `Fuera de línea`) |
| R3: "draw each word from Sardinian usage" | harm 369 → **164**, rank-0 3 → 1, critical 3 → 1, article win `sas` recovered | meaning 6 and register 5 (`As as %d missàgios`, `Mostrando`, `deve èssere de almenu`) |

**3. Some defects are not steering-sensitive at all.** Under three unrelated texts the model produced identically:
`Close` → `A curtzu` (it reads "Close" as the adjective *near*), `{count, plural… item}` → `artìculu` (it reads
"item" as *article*), and the price row → `%s € al mese, annulla in ogni momento` (Italian; R3's only critical row).
These are properties of the family's reading of the source, not of the directive, and no further text will move them.

## What this means for `sc` as a language

The routing dataset still carries `sc` as `UNSUPPORTED_LOCAL` with `NOT_RECOMMENDED` at score 1.0–3.45 and
`script_fidelity` 1–3.5. Those numbers come from a **November base-tag run**. Two later generations of the same family
put the same 44 strings in Sardinian in the Latin script with 5–6 wrong-language rows and no directive at all, and R3
does it with **1 wrong-language row and 1 critical row**.

So the stored verdict is **stale**, not a measurement of the model in its current state. That is the same defect class
recorded for `ko` and it affects **73 tags** whose stored `script_fidelity` is below the knockout while their December
cell is essentially in the right language.

**Therefore the answer to "should we stop trying to improve `sc`" is: stop writing text — three unrelated texts land
in a band the instrument cannot resolve, and the language is not the obstacle.** What the stored number says about the
language is stale: it was measured before the model could do this (November 2026-11-10, `run: base`), and no code path
converts current harm into a tier (phase-4 finding: `deriveTier`/`KNOCKOUT`/`TIER_BOUNDS` read stored cells, and no
harm→tier conversion exists).

## Limits on this result

- **Withdrawn as a text choice.** R3 was briefly preferred over C1 on 164 vs 237; the replicate below scored the same
  bytes at 448, so R3 and C1 are indistinguishable and nothing selects between them. See "Replicate".
- **All three rounds are one judgement per cell.** Temperature 0 makes generation deterministic (proved by the
  replicate: 44/44 identical strings), so the whole variance is judge variance — and a re-judgement of identical
  bytes moved harm by 284. No cross-round delta here is larger than that.
- **One draw per arm.** Temperature 0 gives one sample per cell; the judge re-judges identical text differently on
  65 % of rows, so a small code-count difference between arms is not necessarily attributable to the text.
- **One family.** `index-translate-9b`, `12b` and `35b` all collapse to `language_failure` on `sc`; nothing here says
  anything about them.
- **harm is not the routing score.** The shipping rule is `score >= 6.0` with `script >= 9.0`, `ph >= 7.0`
  (`export_routing_dataset.js:71-72`). 164 sits inside the observed EXCELLENT harm range (median 104, max 235) in the
  harm→tier calibration, but **no code converts that into a tier**, so this is an observation, not a promotion.
- **R3 pays in register and semantic precision.** Meaning 6 vs C1's 2 is a real regression for user-facing text and is
  the first thing to look at if the text is ever shipped.

## Round-3 text (`sc`, withdrawn as a choice, unshipped)

> Render into Sardinian on the Logudorese base, keeping every idea and carrying the original content words over as
> they stand, so Sardinian arrives through endings, articles and agreement. Draw each word from Sardinian usage,
> spelled Sardinian, with articles su, sa, sos, sas, plurals in -s, and that same article shape after a preposition.
> Buttons take a short imperative.

58 words. It lives in `eval/steering/arms_sc_r3.json` as arm `R3`, which is the record of what was measured. **It is not
adopted**: the decision `sc-round3-text` is marked withdrawn. Its one surviving property is that it beats the empty
prompt in both draws. It is **not** in `custom_steering_instructions.json`: `sc` has no routing tier, so the text would
change nothing for a user, and writing it into the generated Kotlin would touch four tracked files under `src/`
(AGENTS §2, rules 87–88) for a language the product does not route to.

## Replicate: the 284-point same-bytes swing

The R3 cell was regenerated and re-judged. Generation produced **44/44 byte-identical strings** (same `directive_sha256`,
same `translation_sha256`, same options), so the second cell tested nothing but the judge.

| arm | harm | rank-0 | wrong-language | grammar | critical |
|---|---|---|---|---|---|
| R3 (draw 1) | 164 | 1 | 1 | 5 | 1 |
| R3B (draw 2, identical bytes) | **448** | 4 | 1 | 11 | 4 |

Same severity on 38/44 rows, same code set on 33/44. Six rows changed severity, including
`Automatically search for 320kbps…` **ok → major**, `A full synchronization…` **minor → critical**,
`Hello {username}…` **major → critical**, `%1$s: %2$d items remaining` **major → uncertain**.

**Consequences.**
- The adoption of R3 over C1 is **withdrawn** (pre-registered rule: withdraw if harm differs by >100 or rank-0 by 2+).
- Every cross-round delta (477 → 369 → 164; 73 vs C1) is smaller than this swing. They are **unresolved**, not refuted.
- What survives: R3's text beats the empty prompt in **both** draws (832 vs 164 and 832 vs 448, both beyond the 335
  band), with dominance failing in both.
- Generation is deterministic at temperature 0, so all variance is judge variance. **One call per cell cannot compare
  texts under ~300 harm.** Further `sc` comparisons need repeated judgements per cell — judge calls, not generations.

## Next action this result implies

Zero judge calls: `sc` needs a **tier decision on current evidence**, not another text. The cheapest honest step is a
fresh scored cell for `sc` on 27b under the current pipeline and the shipping rule, then a documented decision on
whether stored cells that predate the current prompt can keep routing a language out. That covers the 73 stale tags at
the same time, and it is the only path by which any of this reaches a user.
