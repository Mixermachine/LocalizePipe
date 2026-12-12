# Steering round phase2d — report

Generated 2026-12-06T07:54:09.861Z. Translation local, judgement cloud (openai/gpt-6.2-sol, medium), instrument identity as recorded in the decision file.

**The measured prompt is not the shipping configuration.** Every cell in this round was delivered with raw delivery (raw: true) and an explicit system turn, while production sends a plain prompt and lets Ollama apply its template. The numbers here describe the evaluation instrument, not the plugin as it ships.

## Design

- selection families: translategemma-12b
- baseline arm **A0**, replicate **A0r2** (noise floor from two judgements of the same bytes)
- multiplicity: Holm across the **planned** family of 48 comparisons; missing or invalid tests carry p = 1
- identity: instrument `ec907e04beca07b5`, policy `d2f420cfc332`

## Noise floor

- **translategemma-12b**: 17/220 rows flip between two judgements of identical translations (7.7 %), floor 6.80 rows, 5 pairs
- **translategemma-27b**: 5/44 rows flip between two judgements of identical translations (11.4 %), floor 10.00 rows, 1 pairs — **floor not measured** (< 2 pairs): no candidate in this family can be accepted

Weak floors: translategemma-27b. A single paired cell is a number, not a measurement, so acceptance is refused there rather than resting on it.

## Comparisons

| arm | target | family | J baseline | J candidate | drop | floor | p | p(Holm) | accepted | failing gates |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | 40 | 30 | 10 | 6.8 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | bm-Nkoo | translategemma-12b | 35 | 28 | 7 | 6.8 | 0.03906 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A1 | ho | translategemma-12b | 20 | 18 | 2 | 6.8 | 0.7905 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A1 | hoc-Wara | translategemma-12b | 44 | 36 | 8 | 6.8 | null | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A1 | kg | translategemma-12b | 31 | 20 | 11 | 6.8 | 0.01273 | 0.5599 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-12b | 42 | 36 | 6 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-12b | 28 | 14 | 14 | 6.8 | 0.004344 | 0.1998 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A1 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |
| A3 | bjn-Arab | translategemma-12b | 40 | 33 | 7 | 6.8 | null | 1 | no | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A3 | bm-Nkoo | translategemma-12b | 35 | 32 | 3 | 6.8 | 0.5488 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A3 | ho | translategemma-12b | 20 | 9 | 11 | 6.8 | 0.007385 | 0.3323 | no | significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A3 | hoc-Wara | translategemma-12b | 44 | 38 | 6 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A3 | kg | translategemma-12b | 31 | 16 | 15 | 6.8 | 0.0002747 | 0.01318 | no | dropHalf, targetedFalls, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A3 | ks-Deva | translategemma-12b | 42 | 38 | 4 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A3 | sa | translategemma-12b | 28 | 13 | 15 | 6.8 | 0.00149 | 0.07001 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A3 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |

## What moved, per code

Judge-sourced codes on critical rows: a negative number is an improvement. A win that is really a transfer shows up here as one code falling while another rises. `n/a` means the cell failed outright and could not report that code — it is unknown, not clean.

| arm | target | family | wrong_language | meaning | omission | untranslated | grammar |
|---|---|---|---|---|---|---|---|
| A1 | bjn-Arab | translategemma-12b | -11 | n/a | n/a | +1 | n/a |
| A1 | bm-Nkoo | translategemma-12b | -8 | -1 | -3 | -3 | 0 |
| A1 | ho | translategemma-12b | -3 | +5 | +3 | -4 | 0 |
| A1 | hoc-Wara | translategemma-12b | -12 | n/a | n/a | +4 | n/a |
| A1 | kg | translategemma-12b | -25 | +3 | +3 | +1 | 0 |
| A1 | ks-Deva | translategemma-12b | -6 | n/a | n/a | 0 | n/a |
| A1 | sa | translategemma-12b | -22 | +5 | -1 | 0 | +2 |
| A1 | sd-Deva | translategemma-12b | +16 | n/a | n/a | 0 | n/a |
| A3 | bjn-Arab | translategemma-12b | -9 | n/a | n/a | 0 | n/a |
| A3 | bm-Nkoo | translategemma-12b | -15 | -5 | -5 | -3 | 0 |
| A3 | ho | translategemma-12b | -6 | +3 | 0 | -6 | 0 |
| A3 | hoc-Wara | translategemma-12b | -8 | n/a | n/a | +2 | n/a |
| A3 | kg | translategemma-12b | -23 | +2 | +2 | 0 | 0 |
| A3 | ks-Deva | translategemma-12b | -4 | n/a | n/a | 0 | n/a |
| A3 | sa | translategemma-12b | -23 | +6 | -2 | +2 | +1 |
| A3 | sd-Deva | translategemma-12b | +16 | n/a | n/a | 0 | n/a |

## Targets

### bjn-Arab — rejected

translategemma-12b: language_failure cell cannot be row-paired

### bm-Nkoo — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### ho — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### hoc-Wara — rejected

translategemma-12b: language_failure cell cannot be row-paired

### kg — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ks-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired

### sa — rejected

translategemma-12b: significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### sd-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired

### bjn-Arab — rejected

translategemma-12b: language_failure cell cannot be row-paired

### bm-Nkoo — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### ho — rejected

translategemma-12b: significant,targetedFalls,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### hoc-Wara — rejected

translategemma-12b: language_failure cell cannot be row-paired

### kg — rejected

translategemma-12b: dropHalf,targetedFalls,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ks-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired

### sa — rejected

translategemma-12b: significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### sd-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired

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
| A3 | hoc-Wara | structural | 40 | Write Ho in Warang Citi script, one character per sound, left to right. Translate every string in full, keeping every part of its meaning, and use everyday Ho words for buttons, settings, alerts and menus. Keep numbers and %s unchanged. |
| A3 | bjn-Arab | structural | 37 | Write Banjar in Jawi script with Arabic letters reading right to left, using Malay interface vocabulary familiar to Banjar speakers. Translate each string in full, keeping every part of its meaning, and keep %s in Latin letters. |
| A3 | bm-Nkoo | structural | 34 | Write Bambara in N'Ko script reading right to left, using Manding interface vocabulary that Bambara speakers read daily. Translate each string in full with all of its meaning, and keep %s in Latin letters. |
| A3 | ks-Deva | structural | 35 | Write Kashmiri in Devanagari script reading left to right, using standard Kashmiri interface terms. Translate each string in full, keeping every part of its meaning, and keep numbers, %s and ICU keywords in Latin letters. |
| A3 | sd-Deva | structural | 34 | Write Sindhi in Devanagari script reading left to right, using standard Sindhi interface vocabulary. Translate every string in full with all of its meaning, and keep numbers, %s and ICU keywords in Latin letters. |
| A3 | kg | structural | 38 | Write Kikongo in Latin script with standard Kikongo orthography, using the Kongo of Angola and the DRC. Translate every string in full, keeping all of its meaning, and use short imperative verbs for buttons while keeping %s unchanged. |
| A3 | ho | structural | 36 | Write Ho in Latin script with standard Ho orthography, using everyday Ho words for buttons, settings, alerts and menus. Translate every string in full, keeping every part of its meaning, and keep numbers and %s unchanged. |
| A3 | sa | structural | 33 | Write Sanskrit in Devanagari script with classical Sanskrit vocabulary. Translate every string in full, preserving all of its meaning in concise interface phrasing, and keep numbers, %s and ICU keywords in Latin letters. |

Linter: 17 texts checked, 0 rejected, word ceiling 70.

## Standing limits

- Selection used two families; **no steering entry may change until the language is re-measured on all four LLMs** (plan Phase 5 gate 0). This report cannot authorise a promotion on its own.
- 35b is one family; a cell's running profile (GPU or local, CPU fallback) is provenance annotation and never a comparison unit, coverage or colour input.
- A target absent from a family, a `language_failure` cell, or un-ranged criticals make a comparison invalid rather than favourable; those appear as `no` with a reason.
- Nothing here reaches shipped code: promotion edits `eval/dataset/custom_steering_instructions.json`, and generating `src/generated/.../SteeringGenerated.kt` needs separate authorisation.
