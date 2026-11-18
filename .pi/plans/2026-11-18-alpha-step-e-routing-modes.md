---
title: "Alpha Step E — Routing modes"
status: draft
created: "2026-11-18T13:43:16.086Z"
type: feature
---

# Step E — Routing modes

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: not started** · **Touches `src/`: service** · **Quota: none**

## Objective

Introduce the three modes and make the model choice **per language**, without breaking single-model residency or leaving an unguarded translation path.

## Depends on

Steps B (tables), C (representable "no model"), D (severity surface that will consume `effectiveModel`).

## Scope

- **E-1 Mode setting + migration.** `routingMode` (`SPECIFIC | SMALL_HYBRID | EXTENDED_HYBRID`) on `TranslationState`, default `SMALL_HYBRID` (D1). One-time migration for existing `localizepipe.xml`: a user with `ollamaModelManuallySelected = true` is migrated to **`SPECIFIC` with that model unchanged** — preserving D8's "manual selections are never silently changed" — while a user on auto-derivation lands on `SMALL_HYBRID`. The migration must not leave a manual-4B user in a mode whose family set excludes 4B.
- **E-2 Installed-model set.** `InstalledModels` provider over `/api/tags` returning the **whole** set (today `OllamaModelAvailabilityChecker` checks only the current model and `isModelAvailable` is `internal`). Explicit `UNKNOWN` state when Ollama is unreachable — must not degrade into "nothing installed", which would make every mode infeasible.
- **E-3 Resolution.** `effectiveModel(mode, tag, installed): ResolvedModel?`:
  - `SPECIFIC` → the chosen family.
  - `SMALL_HYBRID` → best measured of `{12B, 9B}`, **never** a heavy family (D3).
  - `EXTENDED_HYBRID` → best measured of all four (completed in F).
  - Prefers installed families; returns `null` when nothing in the mode's set is available.
- **E-4 Threading.** Model flows per language through `requestOllama` / `translateAndValidateRow` instead of the global `settings.ollamaModel()`. Guards at **both** entry points: `LocalizePipeSettingsConfigurable.kt:598` (test translation) and `LocalizePipeToolWindowController.kt:403` (batch).
- **E-5 Residency policy (review F6).** Within a batch, either sort rows by effective model (grouping) or set `keep_alive` per switch — pick one and document it. 12B + 27B resident ≈ 30 GB on a machine whose floor is 16 GB. The mode picker's GB figure is the **concurrent** footprint of the mode's set, not the largest model.
- **E-6 Mode UI.** Three options with footprint and installed status; a mode whose families are missing is selectable but visibly unsatisfied (no hiding, no auto-download).
- **E-7 Per-mode feasibility (D9/D10 — previously unimplemented).** Feasibility is not `recommendedSize()`; it is the **concurrent footprint of the mode's family set**: SPECIFIC-9B ≈ 6.4 GB storage, SMALL_HYBRID ≈ 14.5 GB (12B + 9B), EXTENDED ≈ 54.2 GB (storage basis — `runtimeGb` is only known for the TranslateGemma families). Rules:
  - A mode is **feasible** when every family it can select is installed *or* installable within free disk, and the detected RAM supports the mode's concurrent set.
  - Infeasible mode + translate attempt ⇒ **blocked** with a callout naming the missing family, its size, and the cheapest feasible mode.
  - A 9B-capable machine with insufficient RAM for 12B must be able to use **SPECIFIC-9B** — that is the whole point of D9.
  - Residency: within a batch, rows are **grouped by effective model** (chosen policy), so a mode never needs more than one family resident at a time even when its set is larger.

## Files

`settings/TranslationSettingsService.kt` · new `translation/ModelRouting.kt` (+) · `translation/service/LocalAiTranslationService.kt` · `settings/OllamaModelAvailabilityChecker.kt` · `ui/toolwindow/LocalizePipeToolWindowController.kt` · `settings/LocalizePipeSettingsConfigurable.kt` · migration in plugin state · tests

## Acceptance criteria

- [ ] Small hybrid selects a heavy family for **zero** languages (assert over all 231).
- [ ] Small hybrid resolves correctly for the **196** languages (231 basis; 195 excluding `en`) where both small models are measured; the rest return `not measured`, never a heavy fallback.
- [ ] `EXTENDED_HYBRID` and `SPECIFIC` never silently substitute a different family than the table says.
- [ ] Ollama unreachable ⇒ `UNKNOWN`, mode still selectable, no silent downgrade.
- [ ] Both entry points refuse to translate with a clear message when `effectiveModel` is null **or the mode is infeasible** (E-7).
- [ ] Feasibility test: an 8 GB / 12 GB machine can select and use SPECIFIC-9B; selecting EXTENDED on that machine blocks with the missing-family callout.
- [ ] Batch residency: instrumented run shows at most **one** family resident at a time (grouping policy), even across languages whose effective models differ.
- [ ] Migration puts a manual-4B user in `SPECIFIC` with 4B retained and labelled `not measured`.
- [ ] `TranslationSettingsServiceTest` extended for mode persistence, migration, and the manual-model ⇒ SPECIFIC rule.

## Rollback

Revert the commit. **The persisted `routingMode` is not reverted** — it becomes an ignored field, and every user returns to the single global model, which is *not* today's behaviour for anyone who was migrated to `SMALL_HYBRID`. State this in the release note; if that is unacceptable, the revert must also clear the field.

## Out of scope

Extended-hybrid severity semantics (`red-mode-capped`, `red-floor`) — that is F. Prompt alignment is G.
