---
title: "Language Script and Override Research"
status: draft
created: "2026-11-09T21:24:53.912Z"
type: feature
---

# Language Script & Override Research with Subagents

## Objective
Evaluate all 185 languages listed in LocalizePipe UI for potential recommendations and overrides (especially Latin vs Cyrillic vs Arabic scripts based on real-world local and digital app usage).

## Methodology & Rules
- Model: `router-group/gemini-3-8-flash-high`
- Max 3 languages per subagent
- Max 5 subagents running concurrently
- Grounding: local real-world app usage, official digital script, and TranslateGemma/LLM behavioral nuances.
- Strict conservatism: No recommendations unless truly needed/beneficial.

## Waves (Batches of up to 5 subagents)
- Wave 1: Batches 1 to 5 (aa..bm)
- Wave 2: Batches 6 to 10 (bm-Nkoo..cu)
- Wave 3: Batches 11 to 15 (cv..fa-AF)
- Wave 4: Batches 16 to 20 (ff..he)
- Wave 5: Batches 21 to 25 (hi..ja)
- Wave 6: Batches 26 to 30 (jv..la)
- Wave 7: Batches 31 to 35 (lb..mr)
- Wave 8: Batches 36 to 40 (ms..os)
- Wave 9: Batches 41 to 45 (pa..sat-Latn)
- Wave 10: Batches 46 to 50 (sc..sr-ME)
- Wave 11: Batches 51 to 55 (ss..to)
- Wave 12: Batches 56 to 60 (tr..yi)
- Wave 13: Batches 61 to 62 (yo..zu)
