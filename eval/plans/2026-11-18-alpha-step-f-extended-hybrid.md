---
title: "Alpha Step F — Extended hybrid & heavy semantics"
status: draft
created: "2026-11-18T13:43:27.101Z"
type: feature
---

# Step F — Extended hybrid & heavy semantics

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: implemented** · **Touches `src/`: policy** · **Quota: none**

## Objective

Complete the severity model once modes exist: distinguish "needs the larger mode", "needs a download inside this mode", and "nothing local works" — and never let missing data masquerade as a verdict.

## Depends on

Step E (`effectiveModel`, installed set, mode UI).

## Scope

- **F-1 `red-mode-capped`.** Effective model < ACCEPTABLE in the current mode, but a family **in another mode** reaches ≥ ACCEPTABLE **and is measured**. Message names that mode and the family. Only emitted when the alternative is measured — never when it is merely plausible.
  *Worked example (verified):* `be` on Small hybrid — 9B is knocked out at 7.98, 27B measured 8.44 GOOD → capped, message names Extended/27B. `kr` is **not** an example: its heavy families are `not_measured`, so `kr` stays `not measured`, not capped.
- **F-2 `red-upgrade`.** Effective model < ACCEPTABLE, but another family **inside the same mode** reaches ≥ ACCEPTABLE yet is not installed/selected. Message: *"Index-Translate 9B reaches GOOD for this language (~6.4 GB)."* Uses `minSufficientFamily` (cheapest sufficient, installed-first at runtime), per D15.
- **F-3 `red-floor` guard.** Only when **all four** families are measured and all are < ACCEPTABLE; otherwise `not measured`. Verified: the red-floor-capable set is exactly the **75** `UNSUPPORTED_LOCAL` languages, all four measured and all below ACCEPTABLE. The set that would otherwise render red purely from absence is **38** tags (measured-and-bad cells plus at least one unmeasured family) — the 53 `INDETERMINATE` languages minus the 15 with no measurement at all. An earlier "35" was wrong and is withdrawn (gate review 4, finding C3).
- **F-4 `UNSUPPORTED_LOCAL` presentation.** ~75 languages grouped, muted, explainable — absence, not a defect. The ten genuine 1.0 entries (`aa`, `ab`, `av`, `ch`, `grt-Latn`, `hoc-Wara`, `ii`, `kv`, `mni-Mtei`, `vo`) show their real score, not "unknown".
- **F-5 Extended-hybrid coverage messaging.** Extended is complete for **146/231** languages on the 231 basis (**145** on the 230 non-source basis); the remaining **85** show `not measured` on the heavy families. The mode picker and popup state this plainly instead of implying full coverage.
- **F-6 Mode-policy invariants (failable).**
  - `red-floor` ⇒ all four measured and all < ACCEPTABLE (equivalently: `support == UNSUPPORTED_LOCAL`).
  - `red-upgrade` never fires in Extended hybrid (nothing left inside the mode).
  - `red-mode-capped` never fires in Extended hybrid.
  - Small hybrid never selects a heavy family (cross-check with E).
  - Every RED carries `cause` and a reason string; `not measured` never carries a tier.
- **F-7 Severity input swap.** Replace the single-model input from D with `(mode, effectiveModel)`; keep D's rendering for `SPECIFIC`.

## Files

`translation/ModelRouting.kt` · `Severity.kt` · `ui/dialog/LanguageRecommendationPanel.kt` · row renderer · tests (`SeverityTest`, `ModePolicyTest`)

## Acceptance criteria

- [ ] `be` on Small hybrid → `red-mode-capped` naming Extended/27B (verified measured); `kr` → `not measured` (heavy families unmeasured) — **not** capped.
- [ ] `be` → NOT_RECOMMENDED with the knockout reason, not `red-floor`.
- [ ] `am` → `not measured` for every selected model that lacks data; if the user selects 9B (5.09, measured) `am` renders `warn`, not `not measured`.
- [ ] Fake-fixture test: all-four-measured-and-bad ⇒ `red-floor`; three-measured ⇒ `not measured`.
- [ ] Extended hybrid produces **exactly 75** `red-floor` (the `UNSUPPORTED_LOCAL` set) and **zero** `red-mode-capped` across all 231. It cannot produce zero red-floor: 75 languages are all-four-measured and below ACCEPTABLE.
- [ ] No language displays a tier sourced from an `evidence: not_measured` cell.

## Implementation record

- **F-7 Severity input swap.** `SeverityEvaluator.evaluateForMode(mode, tag, selectedFamilyId, installed, sourceLocaleTag)` replaces the single-model input for the mode-aware path; the single-model `evaluate` from Step D remains for the SPECIFIC rendering. State is now keyed on `(mode, effectiveModel)` as D4 requires.
- **F-6 invariants, all asserted over all 231 languages:**
  - `RED_FLOOR` requires all four families measured and none reaching ACCEPTABLE — `extendedHybridProducesExactlySeventyFiveFloorsAndNoCappedRows` pins the count at **75** and checks every floored language has four measured cells.
  - `RED_MODE_CAPPED` and `RED_UPGRADE` never fire in Extended hybrid: asserted as zero across the whole table.
  - `notMeasuredNeverCarriesATier`: a `NOT_MEASURED` row can never show a tier.
  - `everyRedCarriesACauseOrAnExplanation`: every RED has a cause (score | knockout) or, for floor, a reason.
- **Worked cases.** `be` → `RED_MODE_CAPPED` naming its export-declared best heavy family `index-translate-35b` at 8.44 (tied with 27B; the tie is broken by `bestFamily`, not by score order). `kr` → `NOT_MEASURED`, because its heavy families were never measured — the R3 finding that this must not become a cap is now a test. `de` → `NOT_MEASURED`, never a floor from absence.
- **Capped reasoning.** When another mode reaches the bar, the reason names the heavier family and its score, so the popup can explain the cap instead of asserting it.
- **Tests.** `ModePolicyTest`, 10 cases. Full suite: 196 tests, green.

## Known gaps

- The `red-upgrade` *confirmation* path (a family inside the mode that would reach the bar once installed) is computed from the table, not from a live installation state; the state is only produced when an in-mode alternative is measured, and `ModePolicyTest` asserts exactly that precondition rather than a count.
- `be`'s capped message says "A heavier mode does better (TranslateGemma 27B at 8.44)" — correct for the data, but it cannot yet say whether 27B is installed, because that would be an installation claim.

## Rollback

Revert; this step only changes which state is computed, not which model is used.

## Out of scope

New measurement (blocked on quota), prompt alignment (G).
