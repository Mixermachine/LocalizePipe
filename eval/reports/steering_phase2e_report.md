# Steering round phase2e — report

Generated 2026-12-06T09:20:37.966Z. Translation local, judgement cloud (openai/gpt-6.2-sol, medium), instrument identity as recorded in the decision file.

**The measured prompt is not the shipping configuration.** Every cell in this round was delivered with raw delivery (raw: true) and an explicit system turn, while production sends a plain prompt and lets Ollama apply its template. The numbers here describe the evaluation instrument, not the plugin as it ships.

## Design

- selection families: translategemma-12b
- baseline arm **A0**, replicate **A0r2** (noise floor from two judgements of the same bytes)
- multiplicity: Holm across the **planned** family of 48 comparisons; missing or invalid tests carry p = 1
- identity: instrument `ec907e04beca07b5`, policy `d2f420cfc332`

## Noise floor

- **translategemma-12b**: 1/88 rows flip between two judgements of identical translations (1.1 %), floor 5.00 rows, 2 pairs

## Comparisons

| arm | target | family | J baseline | J candidate | drop | floor | p | p(Holm) | accepted | failing gates |
|---|---|---|---|---|---|---|---|---|---|---|
| A3 | de | translategemma-12b | 3 | 2 | 1 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, abstentionAndCompensationBothBounds |
| A3 | fr | translategemma-12b | 1 | 1 | 0 | 5 | 1 | 1 | no | dropHalf, aboveFloor, significant, abstentionAndCompensationBothBounds |

## What moved, per code

Judge-sourced codes on critical rows: a negative number is an improvement. A win that is really a transfer shows up here as one code falling while another rises. `n/a` means the cell failed outright and could not report that code — it is unknown, not clean.

| arm | target | family | wrong_language | meaning | omission | untranslated | grammar |
|---|---|---|---|---|---|---|---|
| A3 | de | translategemma-12b | 0 | -2 | 0 | 0 | 0 |
| A3 | fr | translategemma-12b | 0 | 0 | 0 | 0 | 0 |

## Targets

### de — rejected

translategemma-12b: dropHalf,aboveFloor,significant,secondaryCodesDoNotRise,abstentionAndCompensationBothBounds

### fr — rejected

translategemma-12b: dropHalf,aboveFloor,significant,abstentionAndCompensationBothBounds

## Texts measured

| arm | target | axis | words | text |
|---|---|---|---|---|
| A0 | de | baseline | 26 | Translate as concise, polished German mobile UI microcopy. Use standard infinitive for buttons and clear phrasing for system alerts. Preserve all format specifiers and tags exactly. |
| A0 | fr | baseline | 24 | Translate as concise, idiomatic French mobile UI microcopy. Maintain standard imperative forms for action buttons and accurate grammatical agreement in duration and plural patterns. |
| A3 | de | structural | 45 | Translate as concise, polished German mobile UI microcopy. Use standard infinitive for buttons and clear phrasing for system alerts. Preserve all format specifiers and tags exactly. Translate every string in full, keeping every part of its meaning, and keep numbers, %s and ICU keywords unchanged. |
| A3 | fr | structural | 43 | Translate as concise, idiomatic French mobile UI microcopy. Maintain standard imperative forms for action buttons and accurate grammatical agreement in duration and plural patterns. Translate every string in full, keeping every part of its meaning, and keep numbers, %s and ICU keywords unchanged. |

Linter: 4 texts checked, 0 rejected, word ceiling 70.

## Standing limits

- Selection used two families; **no steering entry may change until the language is re-measured on all four LLMs** (plan Phase 5 gate 0). This report cannot authorise a promotion on its own.
- 35b is one family; a cell's running profile (GPU or local, CPU fallback) is provenance annotation and never a comparison unit, coverage or colour input.
- A target absent from a family, a `language_failure` cell, or un-ranged criticals make a comparison invalid rather than favourable; those appear as `no` with a reason.
- Nothing here reaches shipped code: promotion edits `eval/dataset/custom_steering_instructions.json`, and generating `src/generated/.../SteeringGenerated.kt` needs separate authorisation.
