# Compensation sensitivity — plan §7c-A, priced not decided

Generated 2026-12-06T08:06:27.075Z. The pre-registered rule is **unchanged**. Nothing in this file is an acceptance; the columns read *pass*, not *accepted*.

76 of 88 comparisons failed the priced clause itself; all 88 failed at least one independent gate, and none passes the complete rule at any tested weight. Lost criticals became **major** rows rather than clean ones in most of them, which is what this table prices: major defects at 0 %, 50 % or 100 % credit, with the ten independent gates held exactly as the decision computed them.

Comparisons priced: **88** · blocked by an independent gate: **88** · failing only the priced clause: **0** · fewest independent failures: **2**

Independent gate failures across the priced set:

```
 84  significant
 77  dropHalf
 74  codeTotalsNotUp
 67  secondaryCodesDoNotRise
 45  aboveFloor
 32  targetedFalls
 24  floorMeasured
 18  evaluable
 10  noJudgeIncrease
  8  gate7
```

**0 % major credit — would pass:** nothing
**50 % major credit — would pass:** nothing
**100 % major credit — would pass:** nothing

| round | arm | target | family | J | drop | floor | clean rows (ok/unc) | major (ok/unc) | U base→cand (ok/unc) | p(Holm) | independent gates | 0 % | 50 % | 100 % |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| phase2a | A1 | bjn-Arab | 12b | 40→30 | 10 | 7 | 0→4 / 0→3 | 0→3 / 0→3 | 4→7 (up) / 4→8 (up) | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2a | A1 | bjn-Arab | 27b | 43→37 | 6 | 16 | 0→2 / 0→2 | 0→4 / 0→4 | 1→1 / 1→1 | 1 | dropHalf, aboveFloor, significant, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2a | A1 | bm-Nkoo | 12b | 35→28 | 7 | 7 | 0→0 / 0→0 | 6→16 / 6→16 | 2→0 / 2→0 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2a | A1 | bm-Nkoo | 27b | 44→43 | 1 | 16 | 0→0 / 0→0 | 0→0 / 0→0 | 0→0 / 0→0 | 1 | dropHalf, aboveFloor, significant, floorMeasured, codeTotalsNotUp, evaluable | no | no | no |
| phase2a | A1 | ho | 12b | 20→18 | 2 | 7 | 0→1 / 0→1 | 5→12 / 5→12 | 19→13 / 19→13 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2a | A1 | ho | 27b | 42→33 | 9 | 16 | 0→1 / 0→1 | 0→3 / 0→3 | 2→7 (up) / 2→7 (up) | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2a | A1 | hoc-Wara | 12b | 44→36 | 8 | 7 | 0→0 / 0→0 | 0→1 / 0→1 | 0→5 (up) / 0→5 (up) | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable | no | no | no |
| phase2a | A1 | hoc-Wara | 27b | 41→13 | 28 | 16 | 0→4 / 0→1 | 0→5 / 0→5 | 1→22 (up) / 1→25 (up) | 1 | significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable | no | no | no |
| phase2a | A1 | kg | 12b | 31→20 | 11 | 7 | 0→4 / 0→4 | 4→17 / 4→17 | 9→3 / 9→3 | 0.5854 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2a | A1 | kg | 27b | 31→17 | 14 | 16 | 0→4 / 0→4 | 10→18 / 10→18 | 3→3 / 3→3 | 0.0249 | dropHalf, aboveFloor, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2a | A1 | ks-Deva | 12b | 42→36 | 6 | 7 | 0→0 / 0→0 | 0→0 / 0→0 | 2→8 (up) / 2→8 (up) | 1 | dropHalf, aboveFloor, significant, codeTotalsNotUp | no | no | no |
| phase2a | A1 | ks-Deva | 27b | 39→39 | 0 | 16 | 3→3 / 3→3 | 0→0 / 0→0 | 2→2 / 2→2 | 1 | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2a | A1 | sa | 12b | 28→14 | 14 | 7 | 7→8 / 7→7 | 8→20 / 8→20 | 1→1 / 1→2 (up) | 0.2041 | significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2a | A1 | sa | 27b | 37→7 | 30 | 16 | 5→18 / 5→17 | 2→19 / 2→19 | 0→0 / 0→1 (up) | 1 | significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2a | A1 | sd-Deva | 12b | 24→36 | -12 | 7 | 9→3 / 9→3 | 11→1 / 11→1 | 0→3 (up) / 0→3 (up) | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 | no | no | no |
| phase2a | A1 | sd-Deva | 27b | 44→44 | 0 | 16 | 0→0 / 0→0 | 0→0 / 0→0 | 0→0 / 0→0 | 1 | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp, gate7 | no | no | no |
| phase2b | A1 | bjn-Arab | 12b | 39→29 | 10 | 6.4 | 0→5 / 0→4 | 0→6 / 0→6 | 5→4 / 5→5 | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A1 | bjn-Arab | 27b | 43→38 | 5 | 6 | 0→2 / 0→2 | 0→4 / 0→4 | 1→0 / 1→0 | 1 | dropHalf, aboveFloor, significant, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A1 | bm-Nkoo | 12b | 36→26 | 10 | 6.4 | 0→0 / 0→0 | 6→17 / 6→17 | 2→1 / 2→1 | 0.08984 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A1 | bm-Nkoo | 27b | 44→42 | 2 | 6 | 0→0 / 0→0 | 0→1 / 0→1 | 0→0 / 0→0 | 1 | dropHalf, aboveFloor, significant, floorMeasured, codeTotalsNotUp, evaluable | no | no | no |
| phase2b | A1 | ho | 12b | 26→16 | 10 | 6.4 | 0→3 / 0→3 | 11→11 / 11→11 | 7→14 (up) / 7→14 (up) | 0.5345 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A1 | ho | 27b | 42→32 | 10 | 6 | 0→0 / 0→0 | 0→4 / 0→4 | 2→8 (up) / 2→8 (up) | 1 | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A1 | hoc-Wara | 12b | 44→39 | 5 | 6.4 | 0→0 / 0→0 | 0→0 / 0→0 | 0→4 (up) / 0→4 (up) | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable | no | no | no |
| phase2b | A1 | hoc-Wara | 27b | 40→12 | 28 | 6 | 0→3 / 0→0 | 0→5 / 0→5 | 2→24 (up) / 2→27 (up) | 1 | significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable | no | no | no |
| phase2b | A1 | kg | 12b | 30→18 | 12 | 6.4 | 0→3 / 0→3 | 7→19 / 7→19 | 7→4 / 7→4 | 0.184 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A1 | kg | 27b | 30→20 | 10 | 6 | 1→4 / 1→4 | 9→15 / 9→15 | 4→4 / 4→4 | 0.5345 | dropHalf, significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A1 | ks-Deva | 12b | 41→41 | 0 | 6.4 | 0→3 / 0→3 | 0→0 / 0→0 | 3→0 / 3→0 | 1 | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp | no | no | no |
| phase2b | A1 | ks-Deva | 27b | 40→39 | 1 | 6 | 3→3 / 3→3 | 0→0 / 0→0 | 1→2 (up) / 1→2 (up) | 1 | dropHalf, aboveFloor, significant, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A1 | sa | 12b | 29→16 | 13 | 6.4 | 8→11 / 8→10 | 6→15 / 6→15 | 1→1 / 1→2 (up) | 0.1057 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A1 | sa | 27b | 38→10 | 28 | 6 | 6→16 / 6→16 | 0→16 / 0→16 | 0→1 (up) / 0→1 (up) | 1 | significant, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A1 | sd-Deva | 12b | 25→36 | -11 | 6.4 | 4→3 / 4→3 | 9→1 / 9→1 | 6→3 / 6→3 | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 | no | no | no |
| phase2b | A1 | sd-Deva | 27b | 44→44 | 0 | 6 | 0→0 / 0→0 | 0→0 / 0→0 | 0→0 / 0→0 | 1 | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp, gate7 | no | no | no |
| phase2b | A2 | bjn-Arab | 12b | 39→32 | 7 | 6.4 | 0→3 / 0→3 | 0→6 / 0→6 | 5→2 / 5→2 | 1 | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A2 | bjn-Arab | 27b | 43→43 | 0 | 6 | 0→1 / 0→1 | 0→0 / 0→0 | 1→0 / 1→0 | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A2 | bm-Nkoo | 12b | 36→32 | 4 | 6.4 | 0→0 / 0→0 | 6→10 / 6→10 | 2→1 / 2→1 | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A2 | bm-Nkoo | 27b | 44→43 | 1 | 6 | 0→0 / 0→0 | 0→1 / 0→1 | 0→0 / 0→0 | 1 | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A2 | ho | 12b | 26→13 | 13 | 6.4 | 0→1 / 0→1 | 11→7 / 11→7 | 7→23 (up) / 7→23 (up) | 0.04688 | secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A2 | ho | 27b | 42→31 | 11 | 6 | 0→0 / 0→0 | 0→2 / 0→2 | 2→11 (up) / 2→11 (up) | 1 | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A2 | hoc-Wara | 12b | 44→37 | 7 | 6.4 | 0→0 / 0→0 | 0→0 / 0→0 | 0→3 (up) / 0→3 (up) | 1 | dropHalf, significant, targetedFalls, codeTotalsNotUp, evaluable | no | no | no |
| phase2b | A2 | hoc-Wara | 27b | 40→25 | 15 | 6 | 0→2 / 0→0 | 0→1 / 0→1 | 2→16 (up) / 2→18 (up) | 1 | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp, evaluable | no | no | no |
| phase2b | A2 | kg | 12b | 30→19 | 11 | 6.4 | 0→3 / 0→3 | 7→17 / 7→17 | 7→3 / 7→3 | 0.5345 | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A2 | kg | 27b | 30→19 | 11 | 6 | 1→3 / 1→3 | 9→19 / 9→19 | 4→3 / 4→3 | 0.3176 | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A2 | ks-Deva | 12b | 41→34 | 7 | 6.4 | 0→3 / 0→2 | 0→3 / 0→3 | 3→4 (up) / 3→5 (up) | 1 | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A2 | ks-Deva | 27b | 40→40 | 0 | 6 | 3→3 / 3→3 | 0→0 / 0→0 | 1→1 / 1→1 | 1 | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A2 | sa | 12b | 29→16 | 13 | 6.4 | 8→16 / 8→15 | 6→9 / 6→9 | 1→0 / 1→1 | 0.04688 | dropHalf, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A2 | sa | 27b | 38→6 | 32 | 6 | 6→26 / 6→26 | 0→11 / 0→11 | 0→1 (up) / 0→1 (up) | 1 | significant, targetedFalls, secondaryCodesDoNotRise, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2b | A2 | sd-Deva | 12b | 25→21 | 4 | 6.4 | 4→9 / 4→9 | 9→13 / 9→13 | 6→1 / 6→1 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2b | A2 | sd-Deva | 27b | 44→43 | 1 | 6 | 0→1 / 0→1 | 0→0 / 0→0 | 0→0 / 0→0 | 1 | dropHalf, aboveFloor, significant, targetedFalls, floorMeasured, codeTotalsNotUp | no | no | no |
| phase2c | A1 | bjn-Arab | 12b | 40→30 | 10 | 6.8 | 0→4 / 0→3 | 0→3 / 0→3 | 4→7 (up) / 4→8 (up) | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2c | A1 | bm-Nkoo | 12b | 35→28 | 7 | 6.8 | 0→0 / 0→0 | 6→16 / 6→16 | 2→0 / 2→0 | 1 | dropHalf, significant, secondaryCodesDoNotRise | no | no | no |
| phase2c | A1 | ho | 12b | 20→18 | 2 | 6.8 | 0→1 / 0→1 | 5→12 / 5→12 | 19→13 / 19→13 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise | no | no | no |
| phase2c | A1 | hoc-Wara | 12b | 44→36 | 8 | 6.8 | 0→0 / 0→0 | 0→1 / 0→1 | 0→5 (up) / 0→5 (up) | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable | no | no | no |
| phase2c | A1 | kg | 12b | 31→20 | 11 | 6.8 | 0→4 / 0→4 | 4→17 / 4→17 | 9→3 / 9→3 | 0.5854 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2c | A1 | ks-Deva | 12b | 42→36 | 6 | 6.8 | 0→0 / 0→0 | 0→0 / 0→0 | 2→8 (up) / 2→8 (up) | 1 | dropHalf, aboveFloor, significant, codeTotalsNotUp | no | no | no |
| phase2c | A1 | sa | 12b | 28→14 | 14 | 6.8 | 7→8 / 7→7 | 8→20 / 8→20 | 1→1 / 1→2 (up) | 0.2041 | significant, secondaryCodesDoNotRise | no | no | no |
| phase2c | A1 | sd-Deva | 12b | 24→36 | -12 | 6.8 | 9→3 / 9→3 | 11→1 / 11→1 | 0→3 (up) / 0→3 (up) | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 | no | no | no |
| phase2c | A45 | bjn-Arab | 12b | 40→41 | -1 | 6.8 | 0→2 / 0→2 | 0→0 / 0→0 | 4→1 / 4→1 | 1 | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp | no | no | no |
| phase2c | A45 | bm-Nkoo | 12b | 35→32 | 3 | 6.8 | 0→0 / 0→0 | 6→12 / 6→12 | 2→0 / 2→0 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise | no | no | no |
| phase2c | A45 | ho | 12b | 20→36 | -16 | 6.8 | 0→1 / 0→1 | 5→0 / 5→0 | 19→7 / 19→7 | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp | no | no | no |
| phase2c | A45 | hoc-Wara | 12b | 44→41 | 3 | 6.8 | 0→0 / 0→0 | 0→0 / 0→0 | 0→3 (up) / 0→3 (up) | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2c | A45 | kg | 12b | 31→22 | 9 | 6.8 | 0→2 / 0→2 | 4→15 / 4→15 | 9→4 / 9→4 | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2c | A45 | ks-Deva | 12b | 42→39 | 3 | 6.8 | 0→0 / 0→0 | 0→0 / 0→0 | 2→5 (up) / 2→5 (up) | 1 | dropHalf, aboveFloor, significant, codeTotalsNotUp | no | no | no |
| phase2c | A45 | sa | 12b | 28→18 | 10 | 6.8 | 7→8 / 7→8 | 8→16 / 8→16 | 1→1 / 1→1 | 0.5854 | dropHalf, significant, secondaryCodesDoNotRise | no | no | no |
| phase2c | A45 | sd-Deva | 12b | 24→33 | -9 | 6.8 | 9→5 / 9→5 | 11→2 / 11→2 | 0→4 (up) / 0→4 (up) | 0.9658 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, gate7 | no | no | no |
| phase2c | A60 | bjn-Arab | 12b | 40→42 | -2 | 6.8 | 0→1 / 0→1 | 0→0 / 0→0 | 4→1 / 4→1 | 1 | dropHalf, aboveFloor, significant, targetedFalls, noJudgeIncrease, codeTotalsNotUp | no | no | no |
| phase2c | A60 | bm-Nkoo | 12b | 35→32 | 3 | 6.8 | 0→0 / 0→0 | 6→9 / 6→9 | 2→3 (up) / 2→3 (up) | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2c | A60 | ho | 12b | 20→18 | 2 | 6.8 | 0→1 / 0→1 | 5→16 / 5→16 | 19→9 / 19→9 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2c | A60 | hoc-Wara | 12b | 44→40 | 4 | 6.8 | 0→0 / 0→0 | 0→0 / 0→0 | 0→2 (up) / 0→2 (up) | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable | no | no | no |
| phase2c | A60 | kg | 12b | 31→21 | 10 | 6.8 | 0→1 / 0→1 | 4→16 / 4→16 | 9→6 / 9→6 | 0.9359 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2c | A60 | ks-Deva | 12b | 42→37 | 5 | 6.8 | 0→2 / 0→2 | 0→1 / 0→1 | 2→3 (up) / 2→3 (up) | 1 | dropHalf, aboveFloor, significant, codeTotalsNotUp, evaluable | no | no | no |
| phase2c | A60 | sa | 12b | 28→17 | 11 | 6.8 | 7→11 / 7→11 | 8→14 / 8→14 | 1→1 / 1→1 | 0.1641 | dropHalf, significant, secondaryCodesDoNotRise | no | no | no |
| phase2c | A60 | sd-Deva | 12b | 24→25 | -1 | 6.8 | 9→8 / 9→7 | 11→8 / 11→8 | 0→3 (up) / 0→4 (up) | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise, noJudgeIncrease | no | no | no |
| phase2d | A1 | bjn-Arab | 12b | 40→30 | 10 | 6.8 | 0→4 / 0→3 | 0→3 / 0→3 | 4→7 (up) / 4→8 (up) | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2d | A1 | bm-Nkoo | 12b | 35→28 | 7 | 6.8 | 0→0 / 0→0 | 6→16 / 6→16 | 2→0 / 2→0 | 1 | dropHalf, significant, secondaryCodesDoNotRise | no | no | no |
| phase2d | A1 | ho | 12b | 20→18 | 2 | 6.8 | 0→1 / 0→1 | 5→12 / 5→12 | 19→13 / 19→13 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise | no | no | no |
| phase2d | A1 | hoc-Wara | 12b | 44→36 | 8 | 6.8 | 0→0 / 0→0 | 0→1 / 0→1 | 0→5 (up) / 0→5 (up) | 1 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable | no | no | no |
| phase2d | A1 | kg | 12b | 31→20 | 11 | 6.8 | 0→4 / 0→4 | 4→17 / 4→17 | 9→3 / 9→3 | 0.5599 | dropHalf, significant, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2d | A1 | ks-Deva | 12b | 42→36 | 6 | 6.8 | 0→0 / 0→0 | 0→0 / 0→0 | 2→8 (up) / 2→8 (up) | 1 | dropHalf, aboveFloor, significant, codeTotalsNotUp | no | no | no |
| phase2d | A1 | sa | 12b | 28→14 | 14 | 6.8 | 7→8 / 7→7 | 8→20 / 8→20 | 1→1 / 1→2 (up) | 0.1998 | significant, secondaryCodesDoNotRise | no | no | no |
| phase2d | A1 | sd-Deva | 12b | 24→36 | -12 | 6.8 | 9→3 / 9→3 | 11→1 / 11→1 | 0→3 (up) / 0→3 (up) | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 | no | no | no |
| phase2d | A3 | bjn-Arab | 12b | 40→33 | 7 | 6.8 | 0→4 / 0→4 | 0→4 / 0→4 | 4→1 / 4→1 | 1 | dropHalf, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2d | A3 | bm-Nkoo | 12b | 35→32 | 3 | 6.8 | 0→0 / 0→0 | 6→11 / 6→11 | 2→1 / 2→1 | 1 | dropHalf, aboveFloor, significant, secondaryCodesDoNotRise | no | no | no |
| phase2d | A3 | ho | 12b | 20→9 | 11 | 6.8 | 0→3 / 0→3 | 5→11 / 5→11 | 19→21 (up) / 19→21 (up) | 0.3323 | significant, targetedFalls, secondaryCodesDoNotRise | no | no | no |
| phase2d | A3 | hoc-Wara | 12b | 44→38 | 6 | 6.8 | 0→0 / 0→0 | 0→0 / 0→0 | 0→4 (up) / 0→4 (up) | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp, evaluable | no | no | no |
| phase2d | A3 | kg | 12b | 31→16 | 15 | 6.8 | 0→1 / 0→1 | 4→21 / 4→21 | 9→5 / 9→5 | 0.01318 | dropHalf, targetedFalls, secondaryCodesDoNotRise, codeTotalsNotUp | no | no | no |
| phase2d | A3 | ks-Deva | 12b | 42→38 | 4 | 6.8 | 0→0 / 0→0 | 0→0 / 0→0 | 2→6 (up) / 2→6 (up) | 1 | dropHalf, aboveFloor, significant, targetedFalls, codeTotalsNotUp | no | no | no |
| phase2d | A3 | sa | 12b | 28→13 | 15 | 6.8 | 7→11 / 7→11 | 8→20 / 8→20 | 1→0 / 1→0 | 0.07001 | significant, secondaryCodesDoNotRise | no | no | no |
| phase2d | A3 | sd-Deva | 12b | 24→36 | -12 | 6.8 | 9→2 / 9→2 | 11→1 / 11→1 | 0→3 (up) / 0→3 (up) | 1 | dropHalf, aboveFloor, significant, targetedFalls, secondaryCodesDoNotRise, noJudgeIncrease, codeTotalsNotUp, evaluable, gate7 | no | no | no |

A row whose independent gates fail cannot be moved by any credit weight. A row that fails only the priced clause is exactly what §7c-A would change — and this table shows there are none.
