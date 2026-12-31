# Steering round phase2b — report

Generated 2026-12-06T04:55:32.814Z. Translation local, judgement cloud (openai/gpt-6.2-sol, medium), instrument identity as recorded in the decision file.

**The measured prompt is not the shipping configuration.** Every cell in this round was delivered with raw delivery (raw: true) and an explicit system turn, while production sends a plain prompt and lets Ollama apply its template. The numbers here describe the evaluation instrument, not the plugin as it ships.

## Design

- selection families: translategemma-12b, translategemma-27b
- baseline arm **A0**, replicate **A0r2** (noise floor from two judgements of the same bytes)
- multiplicity: Holm across the **planned** family of 48 comparisons; missing or invalid tests carry p = 1
- identity: instrument `ec907e04beca07b5`, policy `d2f420cfc332`

## Noise floor

- **translategemma-12b**: 16/220 rows flip between two judgements of identical translations (7.3 %), floor 6.40 rows, 5 pairs
- **translategemma-27b**: 3/44 rows flip between two judgements of identical translations (6.8 %), floor 6.00 rows, 1 pairs — **floor not measured** (< 2 pairs): no candidate in this family can be accepted

Weak floors: translategemma-27b. A single paired cell is a number, not a measurement, so acceptance is refused there rather than resting on it.

## Comparisons

| arm | target | family | J baseline | J candidate | drop | floor | p | p(Holm) | accepted | failing gates |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | 39 | 29 | 10 | 6.4 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bjn-Arab | translategemma-27b | 43 | 38 | 5 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-12b | 36 | 26 | 10 | 6.4 | 0.001953 | 0.08984 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-27b | 44 | 42 | 2 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | ho | translategemma-12b | 26 | 16 | 10 | 6.4 | 0.01294 | 0.5345 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ho | translategemma-27b | 42 | 32 | 10 | 6 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | hoc-Wara | translategemma-12b | 44 | 39 | 5 | 6.4 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | hoc-Wara | translategemma-27b | 40 | 12 | 28 | 6 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | kg | translategemma-12b | 30 | 18 | 12 | 6.4 | 0.004181 | 0.184 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | kg | translategemma-27b | 30 | 20 | 10 | 6 | 0.01294 | 0.5345 | no | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-12b | 41 | 41 | 0 | 6.4 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-27b | 40 | 39 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-12b | 29 | 16 | 13 | 6.4 | 0.00235 | 0.1057 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-27b | 38 | 10 | 28 | 6 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sd-Deva | translategemma-12b | 25 | 36 | -11 | 6.4 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 |
| A1 | sd-Deva | translategemma-27b | 44 | 44 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp, gate7 |
| A2 | bjn-Arab | translategemma-12b | 39 | 32 | 7 | 6.4 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | bjn-Arab | translategemma-27b | 43 | 43 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp |
| A2 | bm-Nkoo | translategemma-12b | 36 | 32 | 4 | 6.4 | 0.2188 | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | bm-Nkoo | translategemma-27b | 44 | 43 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | ho | translategemma-12b | 26 | 13 | 13 | 6.4 | 0.0009766 | 0.04688 | no | secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | ho | translategemma-27b | 42 | 31 | 11 | 6 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | hoc-Wara | translategemma-12b | 44 | 37 | 7 | 6.4 | null | 1 | no | dropHalf, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A2 | hoc-Wara | translategemma-27b | 40 | 25 | 15 | 6 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A2 | kg | translategemma-12b | 30 | 19 | 11 | 6.4 | 0.01273 | 0.5345 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | kg | translategemma-27b | 30 | 19 | 11 | 6 | 0.007385 | 0.3176 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | ks-Deva | translategemma-12b | 41 | 34 | 7 | 6.4 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | ks-Deva | translategemma-27b | 40 | 40 | 0 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| A2 | sa | translategemma-12b | 29 | 16 | 13 | 6.4 | 0.0009766 | 0.04688 | no | dropHalf, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | sa | translategemma-27b | 38 | 6 | 32 | 6 | null | 1 | no | significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A2 | sd-Deva | translategemma-12b | 25 | 21 | 4 | 6.4 | 0.3877 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp |
| A2 | sd-Deva | translategemma-27b | 44 | 43 | 1 | 6 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |

## What moved, per code

Judge-sourced codes on critical rows: a negative number is an improvement. A win that is really a transfer shows up here as one code falling while another rises. `n/a` means the cell failed outright and could not report that code — it is unknown, not clean.

| arm | target | family | wrong_language | meaning | omission | untranslated | grammar |
|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | -10 | n/a | n/a | +1 | n/a |
| A1 | bjn-Arab | translategemma-27b | -4 | n/a | n/a | -1 | n/a |
| A1 | bm-Nkoo | translategemma-12b | -12 | 0 | -2 | -3 | 0 |
| A1 | bm-Nkoo | translategemma-27b | -2 | n/a | n/a | 0 | n/a |
| A1 | ho | translategemma-12b | -4 | +1 | +2 | -7 | 0 |
| A1 | ho | translategemma-27b | -13 | n/a | n/a | 0 | n/a |
| A1 | hoc-Wara | translategemma-12b | -9 | n/a | n/a | +4 | n/a |
| A1 | hoc-Wara | translategemma-27b | -33 | n/a | n/a | +1 | n/a |
| A1 | kg | translategemma-12b | -22 | +6 | -1 | 0 | 0 |
| A1 | kg | translategemma-27b | -17 | +1 | +6 | 0 | 0 |
| A1 | ks-Deva | translategemma-12b | 0 | n/a | n/a | 0 | n/a |
| A1 | ks-Deva | translategemma-27b | -1 | n/a | n/a | 0 | n/a |
| A1 | sa | translategemma-12b | -23 | +7 | +3 | 0 | +1 |
| A1 | sa | translategemma-27b | -33 | n/a | n/a | 0 | n/a |
| A1 | sd-Deva | translategemma-12b | +16 | n/a | n/a | 0 | n/a |
| A1 | sd-Deva | translategemma-27b | 0 | n/a | n/a | 0 | n/a |
| A2 | bjn-Arab | translategemma-12b | -10 | n/a | n/a | 0 | n/a |
| A2 | bjn-Arab | translategemma-27b | +1 | n/a | n/a | -1 | n/a |
| A2 | bm-Nkoo | translategemma-12b | -9 | +2 | +1 | -3 | +1 |
| A2 | bm-Nkoo | translategemma-27b | -1 | n/a | n/a | 0 | n/a |
| A2 | ho | translategemma-12b | -3 | -4 | +1 | -6 | 0 |
| A2 | ho | translategemma-27b | -13 | n/a | n/a | 0 | n/a |
| A2 | hoc-Wara | translategemma-12b | -6 | n/a | n/a | -1 | n/a |
| A2 | hoc-Wara | translategemma-27b | -28 | n/a | n/a | 0 | n/a |
| A2 | kg | translategemma-12b | -22 | +8 | +3 | -1 | 0 |
| A2 | kg | translategemma-27b | -17 | 0 | +2 | -1 | 0 |
| A2 | ks-Deva | translategemma-12b | -8 | n/a | n/a | 0 | n/a |
| A2 | ks-Deva | translategemma-27b | 0 | n/a | n/a | 0 | n/a |
| A2 | sa | translategemma-12b | -24 | +8 | 0 | 0 | +2 |
| A2 | sa | translategemma-27b | -37 | n/a | n/a | 0 | n/a |
| A2 | sd-Deva | translategemma-12b | -4 | -1 | 0 | 0 | +2 |
| A2 | sd-Deva | translategemma-27b | -1 | n/a | n/a | 0 | n/a |

## Targets

### bjn-Arab — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### bm-Nkoo — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### ho — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### hoc-Wara — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### kg — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: dropHalf,significant,secondaryCodesDoNotRise,floorMeasured,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ks-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### sa — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### sd-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### bjn-Arab — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### bm-Nkoo — rejected

translategemma-12b: dropHalf,aboveFloor,significant,targetedFalls,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### ho — rejected

translategemma-12b: secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### hoc-Wara — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### kg — rejected

translategemma-12b: dropHalf,significant,targetedFalls,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: dropHalf,significant,targetedFalls,secondaryCodesDoNotRise,floorMeasured,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ks-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### sa — rejected

translategemma-12b: dropHalf,targetedFalls,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### sd-Deva — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

## Texts measured

| arm | target | axis | words | text |
|---|---|---|---|---|
| A0 | hoc-Wara | baseline-none | 0 | (no directive) |
| A0 | bjn-Arab | baseline-none | 0 | (no directive) |
| A0 | bm-Nkoo | baseline-none | 0 | (no directive) |
| A0 | ks-Deva | baseline-none | 0 | (no directive) |
| A0 | sd-Deva | baseline | 38 | Translate strictly into standard Sindhi mobile UI microcopy written exclusively in Devanagari script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs. Preserve all format specifiers and HTML tags intact in Latin ASCII. |
| A0 | kg | baseline-none | 0 | (no directive) |
| A0 | ho | baseline-none | 0 | (no directive) |
| A0 | sa | baseline-none | 0 | (no directive) |
| A1 | hoc-Wara | script-language | 28 | Write Ho in Warang Citi script, one character per sound, left to right. Use everyday Ho words for buttons, settings, alerts and menus. Keep numbers and %s unchanged. |
| A1 | bjn-Arab | script-language | 29 | Write Banjar in Jawi script with Arabic letters reading right to left, using Malay interface vocabulary familiar to Banjar speakers. Keep numbers, %s and ICU keywords in Latin letters. |
| A1 | bm-Nkoo | script-language | 22 | Write Bambara in N'Ko script reading right to left, using Manding interface vocabulary. Keep numbers, %s and ICU keywords in Latin letters. |
| A1 | ks-Deva | script-language | 23 | Write Kashmiri in Devanagari script reading left to right, using standard Kashmiri interface terms. Keep numbers, %s and ICU keywords in Latin letters. |
| A1 | sd-Deva | script-language | 23 | Write Sindhi in Devanagari script reading left to right, using standard Sindhi interface vocabulary. Keep numbers, %s and ICU keywords in Latin letters. |
| A1 | kg | script-language | 27 | Write Kikongo in Latin script with standard Kikongo orthography, using the Kongo of Angola and the DRC. Use short imperative verbs for buttons and keep %s unchanged. |
| A1 | ho | script-language | 24 | Write Ho in Latin script with standard Ho orthography, using everyday Ho words for buttons, settings, alerts and menus. Keep numbers and %s unchanged. |
| A1 | sa | script-language | 22 | Write Sanskrit in Devanagari script with classical Sanskrit vocabulary and concise interface phrasing. Keep numbers, %s and ICU keywords in Latin letters. |
| A2 | kg | terminology | 37 | Write Kikongo in Latin script with standard Kikongo orthography, using the Kongo of Angola and the DRC. Use everyday Kikongo words for saving, deleting, settings, sharing and cancelling, and short imperative verbs for buttons. Keep %s unchanged. |
| A2 | sa | terminology | 38 | Write Sanskrit in Devanagari script with classical Sanskrit vocabulary and concise interface phrasing. Use the established Sanskrit terms for saving, deleting, settings, sharing and cancelling, and short verbs for buttons. Keep %s and ICU keywords in Latin letters. |
| A2 | ho | terminology | 30 | Write Ho in Latin script with standard Ho orthography, using everyday Ho words for saving, deleting, settings, sharing and alerts. Keep each label short and keep numbers and %s unchanged. |
| A2 | hoc-Wara | terminology | 37 | Write Ho in Warang Citi script, one character per sound, left to right. Use everyday Ho words for buttons, settings, alerts and menus, and translate every string completely rather than shortening it. Keep numbers and %s unchanged. |
| A2 | bm-Nkoo | terminology | 40 | Write Bambara in N'Ko script reading right to left, using Manding interface vocabulary that Bambara speakers read daily. Use the everyday Bambara words for saving, deleting, settings and sharing, and short imperative verbs for buttons. Keep %s in Latin letters. |
| A2 | ks-Deva | terminology | 37 | Write Kashmiri in Devanagari script reading left to right, using standard Kashmiri interface terms for saving, deleting, settings, sharing and cancelling. Use short imperative verbs for buttons and keep numbers, %s and ICU keywords in Latin letters. |
| A2 | bjn-Arab | terminology | 38 | Write Banjar in Jawi script with Arabic letters reading right to left, using Malay interface vocabulary familiar to Banjar speakers for saving, deleting, settings and sharing. Use short noun phrases for labels and keep %s in Latin letters. |
| A2 | sd-Deva | terminology | 55 | Translate strictly into standard Sindhi mobile UI microcopy written exclusively in Devanagari script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs. Preserve all format specifiers and HTML tags intact in Latin ASCII. Use the established Sindhi terms for saving, deleting, settings and sharing, and keep %s in Latin letters. |

Linter: 17 texts checked, 0 rejected, word ceiling 70.

## Standing limits

- Selection used two families; **no steering entry may change until the language is re-measured on all four LLMs** (plan Phase 5 gate 0). This report cannot authorise a promotion on its own.
- 35b is one family; a cell's running profile (GPU or local, CPU fallback) is provenance annotation and never a comparison unit, coverage or colour input.
- A target absent from a family, a `language_failure` cell, or un-ranged criticals make a comparison invalid rather than favourable; those appear as `no` with a reason.
- Nothing here reaches shipped code: promotion edits `eval/dataset/custom_steering_instructions.json`, and generating `src/generated/.../SteeringGenerated.kt` needs separate authorisation.
