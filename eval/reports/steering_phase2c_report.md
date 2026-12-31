# Steering round phase2c — report

Generated 2026-12-06T06:18:36.306Z. Translation local, judgement cloud (openai/gpt-6.2-sol, medium), instrument identity as recorded in the decision file.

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
| A1 | kg | translategemma-12b | 31 | 20 | 11 | 6.8 | 0.01273 | 0.5854 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | ks-Deva | translategemma-12b | 42 | 36 | 6 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A1 | sa | translategemma-12b | 28 | 14 | 14 | 6.8 | 0.004344 | 0.2041 | no | significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A1 | sd-Deva | translategemma-12b | 24 | 36 | -12 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable, gate7 |
| A45 | bjn-Arab | translategemma-12b | 40 | 41 | -1 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| A45 | bm-Nkoo | translategemma-12b | 35 | 32 | 3 | 6.8 | 0.5078 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A45 | ho | translategemma-12b | 20 | 36 | -16 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp |
| A45 | hoc-Wara | translategemma-12b | 44 | 41 | 3 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A45 | kg | translategemma-12b | 31 | 22 | 9 | 6.8 | 0.04904 | 1 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A45 | ks-Deva | translategemma-12b | 42 | 39 | 3 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A45 | sa | translategemma-12b | 28 | 18 | 10 | 6.8 | 0.01294 | 0.5854 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A45 | sd-Deva | translategemma-12b | 24 | 33 | -9 | 6.8 | 0.02246 | 0.9658 | no | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds, gate7 |
| A60 | bjn-Arab | translategemma-12b | 40 | 42 | -2 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp |
| A60 | bm-Nkoo | translategemma-12b | 35 | 32 | 3 | 6.8 | 0.4531 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A60 | ho | translategemma-12b | 20 | 18 | 2 | 6.8 | 0.8145 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A60 | hoc-Wara | translategemma-12b | 44 | 40 | 4 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A60 | kg | translategemma-12b | 31 | 21 | 10 | 6.8 | 0.02127 | 0.9359 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds, codeTotalsNotUp |
| A60 | ks-Deva | translategemma-12b | 42 | 37 | 5 | 6.8 | null | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds, codeTotalsNotUp, evaluable |
| A60 | sa | translategemma-12b | 28 | 17 | 11 | 6.8 | 0.003418 | 0.1641 | no | dropHalf, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A60 | sd-Deva | translategemma-12b | 24 | 25 | -1 | 6.8 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease, abstentionAndCompensationBothBounds |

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
| A45 | bjn-Arab | translategemma-12b | +1 | n/a | n/a | 0 | n/a |
| A45 | bm-Nkoo | translategemma-12b | -15 | -4 | -2 | -3 | 0 |
| A45 | ho | translategemma-12b | +29 | n/a | n/a | -6 | n/a |
| A45 | hoc-Wara | translategemma-12b | -4 | n/a | n/a | +1 | n/a |
| A45 | kg | translategemma-12b | -23 | +4 | +6 | +1 | 0 |
| A45 | ks-Deva | translategemma-12b | -3 | n/a | n/a | 0 | n/a |
| A45 | sa | translategemma-12b | -21 | +10 | -1 | 0 | +3 |
| A45 | sd-Deva | translategemma-12b | +13 | +1 | -1 | 0 | 0 |
| A60 | bjn-Arab | translategemma-12b | +2 | n/a | n/a | 0 | n/a |
| A60 | bm-Nkoo | translategemma-12b | -8 | -4 | +1 | +2 | 0 |
| A60 | ho | translategemma-12b | -6 | -1 | +17 | -6 | 0 |
| A60 | hoc-Wara | translategemma-12b | -6 | n/a | n/a | +2 | n/a |
| A60 | kg | translategemma-12b | -22 | +4 | +1 | 0 | 0 |
| A60 | ks-Deva | translategemma-12b | -5 | n/a | n/a | 0 | n/a |
| A60 | sa | translategemma-12b | -20 | +10 | -1 | 0 | +2 |
| A60 | sd-Deva | translategemma-12b | -3 | 0 | -2 | 0 | -1 |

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

translategemma-12b: language_failure cell cannot be row-paired

### hoc-Wara — rejected

translategemma-12b: language_failure cell cannot be row-paired

### kg — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ks-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired

### sa — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### sd-Deva — rejected

translategemma-12b: dropHalf,aboveFloor,significant,targetedFalls,secondaryCodesDoNotRise,noJudgeIncrease,abstentionAndCompensationBothBounds,gate7

### bjn-Arab — rejected

translategemma-12b: language_failure cell cannot be row-paired

### bm-Nkoo — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ho — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp

### hoc-Wara — rejected

translategemma-12b: language_failure cell cannot be row-paired

### kg — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds,codeTotalsNotUp

### ks-Deva — rejected

translategemma-12b: language_failure cell cannot be row-paired

### sa — rejected

translategemma-12b: dropHalf,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### sd-Deva — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,noJudgeIncrease,abstentionAndCompensationBothBounds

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
| A45 | hoc-Wara | script-language | 38 | Write Ho in Warang Citi script, one character per sound, reading left to right. Use everyday Ho words for buttons, settings, alerts and menus, and keep sentences short. Keep numbers, %s and ICU keywords unchanged in Latin letters. |
| A45 | bjn-Arab | script-language | 39 | Write Banjar in Jawi script with Arabic letters reading right to left, using Malay interface vocabulary familiar to Banjar speakers. Choose short noun phrases for labels and verbs for buttons. Keep numbers, %s and ICU keywords in Latin letters. |
| A45 | bm-Nkoo | script-language | 37 | Write Bambara in N'Ko script reading right to left, using Manding interface vocabulary that Bambara speakers read daily. Use short phrases for labels, imperative verbs for buttons, and keep numbers, %s and ICU keywords in Latin letters. |
| A45 | ks-Deva | script-language | 35 | Write Kashmiri in Devanagari script reading left to right, using standard Kashmiri interface terms. Use short noun phrases for labels and imperative verbs for buttons, and keep numbers, %s and ICU keywords in Latin letters. |
| A45 | sd-Deva | script-language | 31 | Write Sindhi in Devanagari script reading left to right, using standard Sindhi interface vocabulary. Keep forms natural for short UI labels, and keep numbers, %s and ICU keywords in Latin letters. |
| A45 | kg | script-language | 37 | Write Kikongo in Latin script with standard Kikongo orthography, using the Kongo of Angola and the DRC. Use short imperative verbs for buttons, keep labels to a few words, and keep numbers, %s and ICU keywords unchanged. |
| A45 | ho | script-language | 34 | Write Ho in Latin script with standard Ho orthography, using everyday Ho words for buttons, settings, alerts and menus. Keep each label short and keep numbers, %s and ICU keywords unchanged in Latin letters. |
| A45 | sa | script-language | 33 | Write Sanskrit in Devanagari script with classical Sanskrit vocabulary and concise interface phrasing. Prefer compound nouns for labels and short verbs for buttons while keeping numbers, %s and ICU keywords in Latin letters. |
| A60 | hoc-Wara | script-language | 57 | Write Ho in Warang Citi script, one character per sound, reading left to right. Use everyday Ho words for buttons, settings, alerts and menus, and keep sentences short. Keep numbers, %s and ICU keywords unchanged in Latin letters. Translate the sense of each interface string into natural Ho, matching the register of app menus and confirmation dialogs. |
| A60 | bjn-Arab | script-language | 62 | Write Banjar in Jawi script with Arabic letters reading right to left, using Malay interface vocabulary familiar to Banjar speakers. Choose short noun phrases for labels and verbs for buttons. Keep numbers, %s and ICU keywords in Latin letters. Render the sense of each interface string in natural Banjar as spoken in South Kalimantan, matching the register of app menus and dialogs. |
| A60 | bm-Nkoo | script-language | 58 | Write Bambara in N'Ko script reading right to left, using Manding interface vocabulary that Bambara speakers read daily. Use short phrases for labels, imperative verbs for buttons, and keep numbers, %s and ICU keywords in Latin letters. Translate each interface string into natural Bambara as written for mobile phones, matching the register of app menus and confirmation dialogs. |
| A60 | ks-Deva | script-language | 55 | Write Kashmiri in Devanagari script reading left to right, using standard Kashmiri interface terms. Use short noun phrases for labels and imperative verbs for buttons, and keep numbers, %s and ICU keywords in Latin letters. Translate each interface string into natural Kashmiri as written in Devanagari, matching the register of app menus and confirmation dialogs. |
| A60 | sd-Deva | script-language | 51 | Write Sindhi in Devanagari script reading left to right, using standard Sindhi interface vocabulary. Keep forms natural for short UI labels, and keep numbers, %s and ICU keywords in Latin letters. Translate each interface string into natural Sindhi as written in Devanagari, matching the register of app menus and confirmation dialogs. |
| A60 | kg | script-language | 58 | Write Kikongo in Latin script with standard Kikongo orthography, using the Kongo of Angola and the DRC. Use short imperative verbs for buttons, keep labels to a few words, and keep numbers, %s and ICU keywords unchanged. Translate each interface string into natural Kikongo as used in mobile apps, matching the register of app menus and confirmation dialogs. |
| A60 | ho | script-language | 55 | Write Ho in Latin script with standard Ho orthography, using everyday Ho words for buttons, settings, alerts and menus. Keep each label short and keep numbers, %s and ICU keywords unchanged in Latin letters. Translate each interface string into natural Ho as used in mobile apps, matching the register of app menus and confirmation dialogs. |
| A60 | sa | script-language | 54 | Write Sanskrit in Devanagari script with classical Sanskrit vocabulary and concise interface phrasing. Prefer compound nouns for labels and short verbs for buttons while keeping numbers, %s and ICU keywords in Latin letters. Translate each interface string into natural Sanskrit as used in formal software interfaces, matching the register of app menus and dialogs. |

Linter: 25 texts checked, 0 rejected, word ceiling 70.

## Standing limits

- Selection used two families; **no steering entry may change until the language is re-measured on all four LLMs** (plan Phase 5 gate 0). This report cannot authorise a promotion on its own.
- 35b is one family; a cell's running profile (GPU or local, CPU fallback) is provenance annotation and never a comparison unit, coverage or colour input.
- A target absent from a family, a `language_failure` cell, or un-ranged criticals make a comparison invalid rather than favourable; those appear as `no` with a reason.
- Nothing here reaches shipped code: promotion edits `eval/dataset/custom_steering_instructions.json`, and generating `src/generated/.../SteeringGenerated.kt` needs separate authorisation.
