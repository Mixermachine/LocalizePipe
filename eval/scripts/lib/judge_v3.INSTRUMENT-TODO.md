# TODO — deferred instrument change: source-anchored evidence for placeholder findings

**Status: designed, reviewed twice, deliberately NOT applied.** Do not add a comment to `judge_v3.js` itself: that file is
hashed into the instrument sha (`instrumentParts` in `judge_cached_cells.js`), so *any* byte change — including a comment —
creates a new instrument and invalidates every verdict on `ec907e04beca07b5` (2,273 cells). Keep the note here.

## The defect

`judge_v3.js` requires a non-absence finding's evidence to appear **in the target row**. Corpus row 37 is
`"Version %1$s available\nRelease: %2$s\n"`. A `format_markup` finding there can only cite the **source** span, which a
translated target cannot contain, so the whole 44-row verdict is rejected. Measured cost: 42 attempts across 27 tags, and
three tags lost entirely (`dz`, `tt`, `xsr-Tibt`).

Note that it does **not** explain the three lost tags: those cite source text under a *non-format* code. That needs a
**prompt** constraint ("evidence for code X must be a span of the target"), which is a different change.

## The design that survived review

Apply only together with a change that has to re-judge anyway (~492 cells, ~650 calls):

1. Accept source-anchored evidence **only for `format_markup`**. Not `currency_or_number`: currency and number spans
   survive translation and always have a target anchor, so widening it would let a pure markup citation be filed as
   currency.
2. Only when the cited span matches placeholder syntax:
   `/(%\d*\$?[sdif]|\{\d+\}|<xliff:g\b)/`. Do **not** include `$\d` — it matches any price in ordinary prose.
3. Only when **at least one cited token is genuinely missing from the target**. If every token survives verbatim, the
   target is citable and a source anchor would let a correctly preserved placeholder be labelled critical.
4. Emit a **warning** (not an error) for accepted cases, so the relaxation stays countable in `judge_warnings`.

## Acceptance tests to add (table-driven, in `check_judge_v3_instrument.js`)

| case | expected |
|---|---|
| `format_markup`, placeholder dropped from target, source anchor | accepted, warning `/evidenced from the source/` |
| `format_markup`, target keeps the token | refused (demoted to `uncertain`) |
| `format_markup`, prose span, source only | refused |
| `meaning`, source-only placeholder span | refused |
| `currency_or_number`, source-only span | refused (locks the scope) |

## Why it is deferred rather than done

It changes which verdicts are *accepted*, so it changes the instrument. Spending ~650 calls to recover three tags is a bad
trade on its own; bundled with the `language_failure` whole-cell handling (10 unmeasurable tags on 9b) it is one re-judge
for two defects.
