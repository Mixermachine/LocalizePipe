1. **Medium — incomplete fix:** Joint calculations still assume identical fold cohorts (`.pi/scripts/analyse_routing_opportunity.js:205-213`). `routedEitherFold` ignores fold-1-only languages, while the mean combines totals over potentially different cohorts and divides by fold 1’s count. Current numbers are correct because both scored sets contain the same 129 languages, but future exclusions would silently corrupt the joint block.

2. **Low — new defect:** The markdown’s “Excluded from both folds for the same structural reasons” is currently false (`analyse_routing_opportunity.js:304`). For `hoc-Wara`, `bjn-Arab`, `ks-Deva`, and `ii`, fold 1 reports default-family failure while fold 2 reports fewer than two row-scored families. Only fold 1’s exclusion details are rendered.

3. **Medium — achieved-result wording remains:** The plan’s “it is statistically unambiguous … routing removes criticals” (`.pi/plans/2026-12-05-steering-improvement-program.md:394-395`) states an established effect rather than a held-out estimate, undermining the preceding “not an achieved result” caveat.

4. **Low — incorrect joint-estimate scope:** The plan says “This remains an estimate on 22 of 44 rows per language” immediately after reporting the full-44-row joint figure (`:393`). Each fold scores 22 rows; the **1.33** joint figure averages the complementary halves into a full-row per-language estimate.

ready-with-fixes
