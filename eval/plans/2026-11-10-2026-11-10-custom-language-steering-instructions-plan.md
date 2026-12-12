---
title: "Custom Language Steering Instructions Optimization Plan"
status: draft
created: "2026-11-10T15:27:48.853Z"
type: feature
---

# Custom Language Steering Instructions Optimization Plan

## Executive Assessment: Is This a Good Plan?
Yes. TranslateGemma and Index-Translate fail on low-resource or multi-dialect languages (`cnr-Latn`, `uz-Latn`, `zh-TW`, `ar`) primarily due to **representation imbalance in tokenizer embeddings**. 

Without steering, the model falls into high-probability attractor basins (e.g. `cnr-Latn` drifting into Serbian Ekavian or Spanish; `uz-Latn` drifting into Cyrillic Russian). A compact ($\le 100$ words) systemic instruction primes attention heads to the target dialect, orthography, and script boundaries without hardcoding vocabulary.

---

## Constraints & Rules
1. **No Lexical Cheating**: Direct lexical rules (e.g. `"translate Save to Sačuvaj"`) are strictly forbidden.
2. **Strict Length Ceiling**: Steering prompts must be $\le 100$ words.
3. **Model Agnostic & Model Tailored**: Instructions must work across TranslateGemma (prompt prefix) and Index-Translate (`instTrans` / ChatML).
4. **Empirical Gate**: A prompt archetype is only accepted if it elevates the language's tier (e.g. `NOT_RECOMMENDED` $\to$ `GOOD` or `ACCEPTABLE`).

---

## 4-Phase Implementation Plan

### Phase 1: Candidate Target Selection & Failure Diagnosis
Select the languages from Wave 1/2 with severe drift, script, or dialect defects:
- `cnr-Latn` (Montenegrin Latin: drifted to Spanish / Serbian Ekavian)
- `cnr-Cyrl` (Montenegrin Cyrillic: Serbian Ekavian contamination)
- `uz-Latn` (Uzbek Latin: Cyrillic Russian contamination and morphological breakdown)
- `zh-TW` (Traditional Chinese: drifted into Simplified idioms or broken format tags)
- `tk-Latn` (Turkmen Latin: Cyrillic contamination)
- `ar` (Arabic: formatting specifier corruption and dialect confusion)

### Phase 2: Systematic Instruction Archetypes ($\le 100$ words each)
For each target, draft 3 distinct prompt archetypes:
1. **Archetype A: Orthographic & Script Constraint**
   * Emphasizes the exact alphabet, diacritics, and forbidden character sets.
2. **Archetype B: Dialect & Negative Boundary Constraint**
   * Emphasizes regional phonetic reflection (e.g. Ijekavian vs Ekavian) and explicitly forbids neighboring dominant languages/dialects.
3. **Archetype C: Balanced Systemic Linguistic Steering (Recommended)**
   * Combines register (mobile UI microcopy), orthographic standard, and negative boundaries.

#### Example for `cnr-Latn` (52 words):
> "You are translating mobile UI microcopy into standard Montenegrin (cnr-Latn). Write strictly in the 30-letter Latin alphabet without archaic or non-standard characters. Use natural Montenegrin Ijekavian forms. Strictly avoid Serbian Ekavian vocabulary, Croatian purisms, and any drift into Romance languages. Keep concise button labels and active status phrasing."

### Phase 3: Automated A/B Evaluation Harness
1. Extend `eval/scripts/run_ollama_translations.js` with `--steering-prompt=<path-or-key>`.
2. Generate 25 test strings for each archetype across models:
   - `translategemma:12b`
   - `translategemma:27b`
   - `index-translate:9b`
3. Audit outputs via existing Gemini 3.8 Flash subagents with identical deterministic knockout rules.

### Phase 4: Comparative Matrix & Plugin Integration
1. Measure delta score: $\Delta \text{score} = \text{score}_{\text{steered}} - \text{score}_{\text{baseline}}$.
2. Select winning instruction for each language.
3. Document integration path for LocalizePipe:
   - Add `customPromptGuidance: String? = null` to `LanguageRecommendationEntry`.
   - Expose in UI: auto-fill recommendation in the language settings panel while allowing user overrides.

---

## Verification & Success Criteria
- [ ] Instruction word count verified $\le 100$ words for every candidate.
- [ ] Zero lexical substitutions (`X -> Y`) in prompt texts.
- [ ] Script fidelity score increases to $\ge 9.0$ on evaluated targets.
- [ ] At least one candidate (`cnr-Latn` or `uz-Latn`) elevates from `NOT_RECOMMENDED` to `GOOD`/`EXCELLENT`.
