1. **Low — Finding 5 is incomplete:** `judgeCritical()` still uses `wrong + untranslated`, capped by `C − U`, so other critical categories remain omitted. For failed cells, use exactly `J = Math.max(0, C - U)`; retain the existing row-level calculation for scored cells. Five instrument-pure cells remain understated: `iu-Latn`/27b by 4, `bm-Nkoo`/35b by 4, and `ii`/35b, 12b, 27b by 1, 2, and 1 respectively. Consequently, `ii` should have best/default J **42**, runner-up J **42**, and gap **0**, not 40/41/1. `sumDefaultJ` and `sumBestJ` should each increase by 2; the rounded **36.6%** bound and held-out results remain unchanged.

No new defects, remaining cross-instrument comparisons, or wording that materially presents an estimate as achieved.

**ready-with-fixes**
