# Steering round phase2a — report

Generated 2026-12-06T04:04:49.635Z. Translation local, judgement cloud (openai/gpt-6.2-sol, medium), instrument identity as recorded in the decision file.

**The measured prompt is not the shipping configuration.** Every cell in this round was delivered with raw delivery (raw: true) and an explicit system turn, while production sends a plain prompt and lets Ollama apply its template. The numbers here describe the evaluation instrument, not the plugin as it ships.

## Design

- selection families: translategemma-12b, translategemma-27b
- baseline arm **A0**, replicate **A0r2** (noise floor from two judgements of the same bytes)
- multiplicity: Holm across the **planned** family of 48 comparisons; missing or invalid tests carry p = 1
- identity: instrument `ec907e04beca07b5`, policy `d2f420cfc332`

## Noise floor

- **translategemma-12b**: 14/176 rows flip between two judgements of identical translations (8.0 %), floor 7.00 rows, 4 pairs
- **translategemma-27b**: 8/44 rows flip between two judgements of identical translations (18.2 %), floor 16.00 rows, 1 pairs — **floor not measured** (< 2 pairs): no candidate in this family can be accepted

Weak floors: translategemma-27b. A single paired cell is a number, not a measurement, so acceptance is refused there rather than resting on it.

## Comparisons

| arm | target | family | J baseline | J candidate | drop | floor | p | p(Holm) | accepted | failing gates |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | 40 | 30 | 10 | 7 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bjn-Arab | translategemma-27b | 43 | 37 | 6 | 16 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-12b | 35 | 28 | 7 | 7 | 0.03906 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-27b | 44 | 43 | 1 | 16 | null | 1 | no | dropHalf, aboveFloor, significant, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | ho | translategemma-12b | 20 | 18 | 2 | 7 | 0.7905 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ho | translategemma-27b | 42 | 33 | 9 | 16 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | hoc-Wara | translategemma-12b | 44 | 36 | 8 | 7 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | hoc-Wara | translategemma-27b | 41 | 13 | 28 | 16 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | kg | translategemma-12b | 31 | 20 | 11 | 7 | 0.01273 | 0.5854 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | kg | translategemma-27b | 31 | 17 | 14 | 16 | 0.0005188 | 0.0249 | no | dropHalf, aboveFloor, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-12b | 42 | 36 | 6 | 7 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-27b | 39 | 39 | 0 | 16 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp |
| A1 | sa | translategemma-12b | 28 | 14 | 14 | 7 | 0.004344 | 0.2041 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-27b | 37 | 7 | 30 | 16 | null | 1 | no | significant, secondaryCodesDoNotRise, floorMeasured, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 7 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |
| A1 | sd-Deva | translategemma-27b | 44 | 44 | 0 | 16 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp, gate7 |

## What moved, per code

Judge-sourced codes on critical rows: a negative number is an improvement. A win that is really a transfer shows up here as one code falling while another rises. `n/a` means the cell failed outright and could not report that code — it is unknown, not clean.

| arm | target | family | wrong_language | meaning | omission | untranslated | grammar |
|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | -11 | n/a | n/a | +1 | n/a |
| A1 | bjn-Arab | translategemma-27b | -5 | n/a | n/a | -1 | n/a |
| A1 | bm-Nkoo | translategemma-12b | -8 | -1 | -3 | -3 | 0 |
| A1 | bm-Nkoo | translategemma-27b | -1 | n/a | n/a | 0 | n/a |
| A1 | ho | translategemma-12b | -3 | +5 | +3 | -4 | 0 |
| A1 | ho | translategemma-27b | -11 | n/a | n/a | 0 | n/a |
| A1 | hoc-Wara | translategemma-12b | -12 | n/a | n/a | +4 | n/a |
| A1 | hoc-Wara | translategemma-27b | -34 | n/a | n/a | +1 | n/a |
| A1 | kg | translategemma-12b | -25 | +3 | +3 | +1 | 0 |
| A1 | kg | translategemma-27b | -13 | -6 | +1 | -1 | 0 |
| A1 | ks-Deva | translategemma-12b | -6 | n/a | n/a | 0 | n/a |
| A1 | ks-Deva | translategemma-27b | 0 | n/a | n/a | 0 | n/a |
| A1 | sa | translategemma-12b | -22 | +5 | -1 | 0 | +2 |
| A1 | sa | translategemma-27b | -29 | n/a | n/a | -2 | n/a |
| A1 | sd-Deva | translategemma-12b | +16 | n/a | n/a | 0 | n/a |
| A1 | sd-Deva | translategemma-27b | 0 | n/a | n/a | 0 | n/a |

## Targets

### bjn-Arab — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### bm-Nkoo — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### ho — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### hoc-Wara — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### kg — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: dropHalf,aboveFloor,secondaryCodesDoNotRise,floorMeasured,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ks-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

### sa — rejected

translategemma-12b: significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp; translategemma-27b: language_failure cell cannot be row-paired

### sd-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired; translategemma-27b: language_failure cell cannot be row-paired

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

Linter: 9 texts checked, 0 rejected, word ceiling 70.

## Standing limits

- Selection used two families; **no steering entry may change until the language is re-measured on all four LLMs** (plan Phase 5 gate 0). This report cannot authorise a promotion on its own.
- 35b is one family; a cell's running profile (GPU or local, CPU fallback) is provenance annotation and never a comparison unit, coverage or colour input.
- A target absent from a family, a `language_failure` cell, or un-ranged criticals make a comparison invalid rather than favourable; those appear as `no` with a reason.
- Nothing here reaches shipped code: promotion edits `eval/dataset/custom_steering_instructions.json`, and generating `src/generated/.../SteeringGenerated.kt` needs separate authorisation.
