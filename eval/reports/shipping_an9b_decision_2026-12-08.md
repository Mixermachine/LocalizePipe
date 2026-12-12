# `an` / index-translate-9b — accepted, held, not shipped

**Status: accepted by the measurement, withheld by the operator.** No production path sends this text today.

## The result

| | |
|---|---|
| cell | `an` / `index-translate-9b` (Aragonese on the 9b family) |
| arm | `A_LANG` — language + script anchor with orthography and format clauses, 41 words |
| baseline | the directive `an` ships today, 27 words |
| harm | **2200 → 1218** (drop 982) |
| noise floor | 188.25 |
| p | 0.049 adjusted, `holmN 1` |
| decision | `eval/reports/steering_phase5b_decision_phase5b.json`, `acceptedCells` |
| rule | `ladder`; every gate passed — dominance, dual bound, abstention, code totals, provenance |

This is the only accepted steering cell outside `sa`.

## Why it is held

1. **It is one cell, not a rule.** The same text shape was measured on five other wrong-language-dominant 9b cells
   in wave i and pushed **four of them into `language_failure`** (`lu`, `sc`, `tw`, `za`). `an`'s baseline was
   already 24 of 44 rows wrong-language, which is not true of the others.
2. **It has not been measured on the shipping build.** The evidence is harness-side. Releasing it and re-measuring
   is the step that turns this into a product claim.
3. **The operator has not released it.** Recorded here so that later readers cannot mistake "accepted" for "live".

## What shipping would mean

Exactly one data move, and it is deliberately small:

```
1. add  an.instructionByFamily["index-translate-9b"] = <the 41-word text>   to
        eval/dataset/custom_steering_instructions.json
   (the text is stored, verbatim, in eval/steering/shipping_hold.json)
2. node .pi/scripts/generate_routing_kotlin.js        # regenerates SteeringGenerated.kt
3. node .pi/scripts/check_shipping_hold.js            # must report "released and shipped"
4. gradle: SteeringInjectionTest, LanguageRoutingTest, RoutingSnapshotTest
```

The mechanism for step 1 already exists and is inert: `SteeringGenerated.directive(tag, familyId)` resolves a
per-model text when one is present and otherwise returns the language-level directive, and
`LocalAiTranslationService.resolveInstructions` passes the routing decision's `familyId`. With no per-model text in
the dataset, behaviour is byte-identical to before the mechanism was added.

## How it is enforced, not just promised

- `eval/steering/shipping_hold.json` — `status: accepted-not-released`, `releasedAt: null`, with the full evidence
  and the release checklist.
- `.pi/scripts/check_shipping_hold.js` — fails if a held text is live in the dataset (shipment without a release),
  or if a release is recorded without the dataset carrying it (release that did not ship), or if the generated
  Kotlin lacks a released text.
- `SteeringInjectionTest` — with no released per-model text, asserts that **every** language and family receives
  exactly the language-level directive, so a held text that leaked fails the build; and asserts that a per-model
  text is never returned for another family.

## The order of a release

Release, regenerate, run the checks, then re-measure the cell on the shipping build. If the re-measurement does not
reproduce the harness effect, the honest response is to withdraw the entry, not to explain the difference away.
