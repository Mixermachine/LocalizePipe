---
title: "Alpha Step G — Prompt alignment (blocked on quota)"
status: draft
created: "2026-11-18T13:43:38.917Z"
type: feature
---

# Step G — Prompt alignment

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: BLOCKED on judge quota** · **Touches `src/`: translation service** · **Quota: required**

## Objective

Make the product send what was measured (D19). Today the harness uses per-family chat templates while `LocalAiTranslationService.buildPrompt` sends one generic prompt with an extra "preserve placeholders" block — so every published score describes a prompt the IDE never issues.

## Blocked by

**No Gemini judge quota.** The change itself can be written and compiled, but its gate — a 30-language re-measurement — cannot run. Do not land this step without the gate: it is the one change that can silently alter every translation.

## Depends on

Steps B–F (data + modes must be in place, otherwise the sample cannot be evaluated in the same terms).

## Scope

- **G-1 Port templates.** Move the harness prompt construction (`eval/scripts/ab_steering_variants.js` `buildPrompt`, and the same shape in `run_pending_steered_measurements.js`) into `LocalAiTranslationService`:
  - Index families → ChatML with `<think>\n</think>` suppression.
  - TranslateGemma families → `<start_of_turn>user … <end_of_turn>` envelope.
  - Steering directive appended in the same position and wording as the harness.
- **G-2 Remove divergence.** Drop the harness/production prompt differences that are not intentional (the extra "Preserve placeholders exactly" block in production), or move that clause into the directive itself so both sides send the same bytes.
- **G-3 Record the template.** `promptTemplateId` is already emitted per cell; after this step it must be *true* for production too (review F8: currently asserted from the family, not recorded per run).
- **G-4 Gate (blocked).** Re-measure a fixed sample and confirm no regression beyond judge noise (±0.15). Sample must be **measured today** — a language with 0/4 shipped-configuration data cannot be a gate:
  - 12 languages from the small-hybrid RED set that ship a directive and have heavy data: `be`, `ml`, `sw-TZ`, `uz`, `uz-Latn`, `tk-Latn`, `ku-Latn`, `ka`, `mt`, `sn`, `yo`, `zu`.
  - 10 EXCELLENT measured languages: `es`, `ja`, `ru`, `pt`, `it`, `ko`, `zh`, `sv`, `da`, `id` — **not `de`**, which is 0/4 measured in the authoritative export. The quarantined `glm-5.3` cells for `de` do not make it eligible. Both sides of the gate must be graded by the same judge; never compare across the cohort split.
  - If the sample cannot be run, the step does not land. **Recorded 2026-11-18: quota still blocked → G ships post-alpha; the 30-language sample is not attempted.**
- **G-5 Retire the caveat.** Once the gate passes, the popup's "harness-measured" caveat (D16) is removed or reworded.

## Files

`translation/service/LocalAiTranslationService.kt` · `eval/scripts/ab_steering_variants.js` (reference only) · the popup caveat string · tests around prompt construction
## Acceptance criteria

- [ ] Prompt construction is unit-tested per family and byte-compared against the harness output for a fixture string.
- [ ] No change to `num_predict`, temperature, or stop sequences without recording it in the export.
- [ ] 30-language sample re-measured: no language drops a tier; aggregate delta within noise.
- [ ] `promptTemplateId` in new verdicts matches what production actually sends.
- [ ] Rollback path documented: revert the prompt commit; old verdicts remain valid for the old prompt.

## Rollback

Single commit. Because prompt and scores are coupled, a revert must also mark post-alignment verdicts as invalid in the export (they would describe a prompt the product no longer sends) — record this in the plan when the step starts.

## Out of scope

Re-measuring the 220 unmeasured cells, changing directives, any model change.
