# Steering Directive Hygiene A/B: Final Gated Adoption Matrix

**Date**: 2026-11-13T12:32:27.433Z
**Total Targets Evaluated**: 18
**Adopted Arm B (Abstract Token Rule)**: **9**
**Retained Arm C (Control)**: **9**

## Gate Definitions

- **Gate G1 (Slot Integrity)**: BrokenSlots(B) $\le$ BrokenSlots(C)
- **Gate G2 (Zero Knockouts)**: No new knockout triggered in Arm B
- **Gate G3 (Non-Inferiority)**: Pure Linguistic Score(B) $\ge$ Pure Linguistic Score(C) - 0.15
- **Gate G4 (Word Budget)**: Words(B) $\le$ Words(C) + 3

## Adoption Decision Table

| Tag | Language | Stratum | Model | Slots (C $\to$ B) | Pure Ling (C $\to$ B) | Overall (C $\to$ B) | G1 | G2 | G3 | G4 | Decision |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `zh` | Simplified Chinese | A | `index-translate` | 0 $\to$ 0 | 9.69 $\to$ 9.44 (-0.25) | 9.85 $\to$ 9.73 (-0.12) | PASS | PASS | FAIL | PASS | RETAIN C |
| `zh-CN` | Simplified Chinese (PRC) | A | `index-translate` | 0 $\to$ 0 | 9.59 $\to$ 9.44 (-0.15) | 9.77 $\to$ 9.73 (-0.04) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `ar` | Arabic | A | `translategemma` | 3 $\to$ 3 | 8.91 $\to$ 8.89 (-0.02) | 7.88 $\to$ 8.23 (+0.35) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `th` | Thai | A | `index-translate` | 0 $\to$ 0 | 9.35 $\to$ 9.19 (-0.16) | 9.61 $\to$ 9.60 (-0.01) | PASS | PASS | FAIL | PASS | RETAIN C |
| `hi` | Hindi | A | `index-translate` | 1 $\to$ 0 | 7.80 $\to$ 8.47 (+0.67) | 8.24 $\to$ 9.25 (+1.01) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `ar-EG` | Arabic (Egypt) | A | `translategemma` | 4 $\to$ 2 | 8.85 $\to$ 8.78 (-0.07) | 7.96 $\to$ 8.53 (+0.57) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `ta` | Tamil | A | `translategemma` | 2 $\to$ 0 | 8.49 $\to$ 8.85 (+0.36) | 8.03 $\to$ 9.43 (+1.40) | PASS | PASS | PASS | FAIL | RETAIN C |
| `mr` | Marathi | A | `index-translate` | 0 $\to$ 0 | 7.76 $\to$ 7.20 (-0.56) | 8.81 $\to$ 8.50 (-0.31) | PASS | PASS | FAIL | PASS | RETAIN C |
| `gu` | Gujarati | A | `index-translate` | 0 $\to$ 0 | 8.80 $\to$ 8.08 (-0.72) | 9.40 $\to$ 8.91 (-0.49) | PASS | PASS | FAIL | PASS | RETAIN C |
| `bn` | Bengali | A | `index-translate` | 1 $\to$ 0 | 9.25 $\to$ 8.49 (-0.76) | 9.10 $\to$ 9.25 (+0.15) | PASS | PASS | FAIL | PASS | RETAIN C |
| `jv` | Javanese | A | `index-translate` | 0 $\to$ 0 | 5.96 $\to$ 7.44 (+1.48) | 8.00 $\to$ 8.73 (+0.73) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `ar-MA` | Arabic (Morocco) | A | `translategemma` | 2 $\to$ 2 | 8.58 $\to$ 8.59 (+0.01) | 8.78 $\to$ 8.43 (-0.35) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `nl` | Dutch | B | `index-translate` | 2 $\to$ 6 | 4.98 $\to$ 3.73 (-1.25) | 5.33 $\to$ 4.43 (-0.90) | FAIL | PASS | FAIL | PASS | RETAIN C |
| `lv` | Latvian | B | `index-translate` | 1 $\to$ 1 | 6.28 $\to$ 6.62 (+0.34) | 7.60 $\to$ 7.95 (+0.35) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `cs` | Czech | B | `index-translate` | 1 $\to$ 2 | 7.89 $\to$ 7.58 (-0.31) | 7.73 $\to$ 8.03 (+0.30) | FAIL | PASS | FAIL | PASS | RETAIN C |
| `sk` | Slovak | B | `translategemma` | 2 $\to$ 1 | 7.64 $\to$ 8.45 (+0.81) | 7.96 $\to$ 8.70 (+0.74) | PASS | PASS | PASS | PASS | **ADOPT B** |
| `sl` | Slovenian | B | `translategemma` | 4 $\to$ 1 | 6.62 $\to$ 6.02 (-0.60) | 6.90 $\to$ 6.78 (-0.12) | PASS | PASS | FAIL | FAIL | RETAIN C |
| `ml` | Malayalam | B | `translategemma` | 3 $\to$ 1 | 6.10 $\to$ 6.43 (+0.33) | 6.80 $\to$ 7.26 (+0.46) | PASS | PASS | PASS | PASS | **ADOPT B** |
