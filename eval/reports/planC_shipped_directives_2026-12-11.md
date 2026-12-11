# Plan C — shipped directives measured on the shipping family (2026-12-11)

39 of the 123 shipped directives had never been measured on `translategemma-12b`, the family that ships them. This round
generated both sides under the current pipeline (prompt `v5-raw-delivery-and-named-language`, model `translategemma:12b-opt`)
and judged them under instrument `ec907e04beca07b5`: 37 base cells + 37 steered cells, 44 rows each, ≈2,992 calls of the
3,256 authorised.

**One generation pair per tag. Nothing here is certified** — sev-v2 r5 requires ≥3 independent pairs, and at temperature 0
the empty baseline is byte-identical across runs, so no independent replicate exists or can be manufactured.

## Keep — 8

Wording that is allowed: *harm fell N× the judge's noise band, rank-0 did not rise, one pair.* Not "validated", not
"certified", not "safe".

| tag | harm base | harm steered | drop | × band (335) | rank-0 | revert line |
|---|---|---|---|---|---|---|
| `sa` | 2957 | 1283 | 1674 | 5.0× | 29→11 | none |
| `li` | 2033 | 686 | 1347 | 4.0× | 20→6 | none |
| `bjn-Latn` | 2377 | 1111 | 1266 | 3.8× | 23→10 | recorded |
| `bh` | 2329 | 1265 | 1064 | 3.2× | 23→12 | none |
| `os` | 1973 | 1293 | 680 | 2.0× | 18→11 | none |
| `rw` | 2185 | 1526 | 659 | 2.0× | 20→13 | none |
| `rm` | 1081 | 605 | 476 | 1.4× | 10→5 | none |
| `an` | 1116 | 646 | 470 | 1.4× | 11→6 | none |

`rm` and `an` are marginal at 1.4× and must be described that way. Every keep sits on a catastrophic baseline (harm
1081–2957, 10–29 of 44 rows unreadable): **"keep" here means "this text rescues an empty prompt", not "this text is
good"**. On near-clean baselines the directive is one-sided risk — see `mo` below.

## Revert — 2

| tag | harm base | harm steered | drop | rank-0 | revert line |
|---|---|---|---|---|---|
| `io` | 737 | 1089 | −352 | 6→10 | **none** |
| `nr` | 1275 | 1631 | −356 | 11→15 | **none** |

Both are worse on harm beyond the band *and* raise rank-0 by 4 rows, which is past the judge's own q95 of 3. Neither can
be acted on yet: no revert line exists for either tag.

## Undetermined — 24

- **Large drop but a rank rose unpaid (dominance):** `bo` (629), `ti` (623), `my` (418). Under the structure rule a
  candidate may not buy unreadable rows with meaning rows; `bo` and `ti` fail by exactly one row, so these are the
  closest calls in the table and the ones a second pair would most likely settle.
- **Inside the band:** `km`, `ny`, `su`, `st`, `tk`, `mg`, `se`, `nd`, `sd-Arab`, `sm`, `fr`, `rn`, `oc`, `de`, `xh`,
  plus `ky`, `am`, `mo`, `ig`, `mn`, `dv`. These include the six that the first published table called reverts — a
  rank-0 rise of 1–3 rows, which the judge produces on **21.9 %** of identical-byte pairs by itself. They are
  `undetermined`, not harmful.

## Not measured — 3

(`tt-Latn` and `uz-Cyrl` are not in this round's arm file at all: their base side lives in the multi-script rounds, and
they are scored in round `planC2` instead. The earlier count of 5 came from reading a hardcoded manifest rather than the
round's own arms file — see rule 62.)

## Not measured — original list

`dz`, `tt` (base cell failed to judge: `tt` returned no JSON after three attempts), `xsr-Tibt` (steered cell missing),
`tt-Latn` and `uz-Cyrl` (their base side lives in the multi-script rounds, not this round).

## What may be shipped tonight

- **Publishable:** the keep line for all 8 tags, with the wording above.
- **Not shippable:** any text edit. Eight of the ten actionable tags have **no revert line**, so a removal is currently
  unrollbackable. `custom_steering_instructions.json` and `SteeringGenerated.kt` are also **modified and uncommitted**
  (HEAD has 119 tags, the worktree 123), so "the text we measured" is not yet the text in version control.
- **Required before any removal**, per tag: `eval/steering/reverts.json` with `textBefore` verbatim and its sha256,
  `textAfter: null`, the source commit of the text, the removing commit, dataset versions before/after, the evidence
  block (instrument, harm pair, drop, band, rank-0 pair, q95, pairs: 1, rows: 44), and a rollback command.

## The sentence this round must carry

> Ten of 37 shipped directives are resolved by a single generation pair — eight fall by 1.4–5.0× the noise band and two
> rise by 1.1× — and **none is certified, none is revertible yet, and twenty-four remain undetermined, which is not the
> same as fine.**
