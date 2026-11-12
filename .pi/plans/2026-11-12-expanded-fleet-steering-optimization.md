---
title: "Expanded Fleet Steering Optimization: Heavy-to-Lightweight Parity and Cloud Salvage"
status: done
created: "2026-11-12T09:12:11.735Z"
type: feature
---

# Expanded Fleet Steering Optimization: Heavy-to-Lightweight Parity and Cloud Salvage

## Executive Summary
This plan expands LocalizePipe's systemic steering optimization beyond the legacy 34-language subset to cover the full spectrum of unsteered languages across the 231-language catalog. The primary objective is twofold:
1. **Promote Heavy-Required Targets to Lightweight Parity**: Enable the lightweight duo (**TranslateGemma 12B** and **Index-Translate 9B**) to reach `GOOD` or `EXCELLENT` quality on the 40 languages currently requiring 27B/35B flagships.
2. **Salvage High-Potential Cloud-Only Targets**: Rescue 9 languages that scored $\ge 6.0$ but were knocked out solely due to script contamination (e.g. Jawi Malay, Shahmukhi Punjabi, Yiddish) or format token splitting (e.g. Lao).
3. **Exploratory Salvage on Medium-Potential Targets**: Probe 23 medium-potential languages (scoring 4.0–5.9) to evaluate whether systemic positive guidance unlocks local viability.

All candidate steering instructions are generated and optimized under strict anti-cheating invariants ($\le 65$ words, zero lexical mapping, zero negative priming) on remote AMD RX 9700 XT GPU infrastructure, audited by Gemini 3.8 Flash.

---

## Target Stratification & Scope

### Wave 1: The 40 "Heavy-Required" Targets (Lightweight Parity Focus)
Languages where TranslateGemma 27B or Index-Translate 35B is currently viable, but lightweight models (12B/9B) underperform:
* **Tier-1 European & Asian (8 targets)**:
  - Dutch (`nl`), Polish (`pl`), Czech (`cs`), Catalan (`ca`), Thai (`th`), Tagalog (`tl`), Chinese (`zh`), Simplified Chinese (`zh-CN`).
* **Major Indic (4 targets)**:
  - Hindi (`hi`), Marathi (`mr`), Gujarati (`gu`), Malayalam (`ml`).
* **Regional European & Celtic (11 targets)**:
  - Welsh (`cy`), Irish (`ga`), Scottish Gaelic (`gd`), Faroese (`fo`), Western Frisian (`fy`), Luxembourgish (`lb`), Basque (`eu`), Albanian (`sq`), Latin (`la`), Interlingua (`ia`), Haitian Creole (`ht`).
* **African & Central Asian (17 targets)**:
  - Swahili (`sw`, `sw-KE`, `sw-TZ`), Hausa (`ha`), Somali (`so`), Shona (`sn`), Yoruba (`yo`), Zulu (`zu`), Kanuri (`kr`), Armenian (`hy`), Georgian (`ka`), Tajik (`tg`), Pashto (`ps`), Maltese (`mt`), Javanese (`jv`), Maori (`mi`), Uzbek (`uz`).

### Wave 2: The 9 High-Potential "Cloud-Only" Targets (Script & Token Salvage)
Languages scoring $\ge 6.0$ knocked out by script contamination or token splitting:
* **Script-Contamination Salvage (5 targets)**:
  - Malay in Jawi script (`ms-Arab`) — enforce Arabic/Jawi digital orthography.
  - Punjabi in Shahmukhi script (`pa-Arab`) — enforce Perso-Arabic orthography.
  - Sindhi in Devanagari script (`sd-Deva`) — enforce Devanagari script.
  - Yiddish (`yi`, `ji`) — enforce standard Hebrew-alphabet Yiddish orthography.
* **Token-Splitting & Regional Salvage (4 targets)**:
  - Lao (`lo`) — preserve exact ASCII template tokens without whitespace splitting.
  - Assamese (`as`), Chuvash (`cv`), Sinhala (`si`), Oromo (`om`).

### Wave 3: The 23 Medium-Potential "Cloud-Only" Targets (Exploratory Salvage)
Languages scoring 4.0–5.9 across flagships:
* Amharic (`am`), Aragonese (`an`), Bihari (`bh`), Tibetan (`bo`), bare Montenegrin (`cnr`), Divehi (`dv`), Dzongkha (`dz`), Igbo (`ig`), Ido (`io`), bare Kurdish (`ku`), Limburgish (`li`), North Ndebele (`nd`), South Ndebele (`nr`), Nyanja (`ny`), Ossetian (`os`), Rundi (`rn`), Kinyarwanda (`rw`), Northern Sami (`se`), Southern Sotho (`st`), Tigrinya (`ti`), Xhosa (`xh`), Sherpa (`xsr-Tibt`).

### Explicit Exclusions (72 Languages)
Extinct dialects, classical languages, and ultra-low-resource varieties scoring $< 3.0$ across all 4 models (e.g. `ae` Avestan, `ak` Akan, `ay` Aymara, `bi` Bislama, `bm` Bambara). These lack pretraining tokens in open-weight models and remain designated as `cloud_only`.

---

## Technical Constraints & Guardrails

1. **Plugin Code Remains Frozen**: No modifications to `src/` or any production Kotlin files until final prompts are validated.
2. **Strict Anti-Cheating Invariants (`AntiCheatingLinter`)**:
   - Hard word count limit: $\le 65$ words (`\s+` tokens).
   - Zero lexical cheating: No `->` arrows, no translation pairs (`"X" as/to "Y"`), no quotes of corpus phrases $\ge 8$ characters.
   - Zero negative constraint priming: Strictly positive canonical instructions (no `avoid`, `never`, `do not`, `instead of`, `no Spanish/Russian`).
   - Grammatical & morphological focus: Register, official alphabet inventory, case government, hyphenated clitic binding.
3. **Single Model in VRAM**: Strict `keep_alive: 0` and polling `/api/ps` to ensure empty VRAM between model switches.
4. **Deterministic Pre-Checks**: Multiset placeholder verification, HTML tag balancing, currency fusion detection (`$%s`), and spaced specifier detection (`% s`).
5. **Subagent Review Pipeline**: Concurrency capped at 3 using `router-group/gemini-3.8-flash-high`.
6. **State & Regression Isolation**:
   - Iteration state preserved in `.pi/eval_iterations/<target>_<model>/`.
   - Instructions backed up to `.pi/eval_dataset/custom_steering_instructions.json.bak` before any atomic writes.
   - Registry updates execute only when `bestRound.overall_score > baselineScore`.

---

## Execution Phases

### Phase 1: Catalog Seeding & Canonical Prompt Generation
- Expand `PromptMutationEngine` with morphological and script profiles for all Wave 1 & 2 language families (Celtic VSO and mutations, Indic respectful imperatives and postpositions, Slavic vykanie, Jawi/Shahmukhi/Devanagari script rules).
- Generate initial canonical prompts for all 49 targets (40 Wave 1 + 9 Wave 2).
- Validate all 49 prompts against `AntiCheatingLinter`.
- Atomically register them into `.pi/eval_dataset/custom_steering_instructions.json`.

### Phase 2: Fleet Benchmark Execution (Lightweight Duo)
- Run 44-string mobile UI test corpus across `translategemma:12b` and `index-translate:9b` for all 49 targets (4,312 total generations).
- Execute sequentially on LAN GPU (`192.168.178.41:11434`) with VRAM unload verification between models.
- Store outputs in `.pi/eval_steered_translations/<model_slug>/<target_tag>.json`.

### Phase 3: Automated Audits & Gap Triaging
- Run deterministic pre-checks across all 98 translation sets.
- Dispatch parallel Gemini 3.8 Flash audits across all 98 targets.
- Store verdicts in `.pi/eval_steered_verdicts/<model_slug>/<target_tag>.json`.
- Identify targets meeting convergence criteria:
  - `SUCCESS`: Score $\ge 8.5$, Tier in `(GOOD, EXCELLENT)`, Token Integrity 10.0, 0 Knockouts.
  - `STUBBORN`: Score $< 8.5$ or Tier `ACCEPTABLE`/`NOT_RECOMMENDED`.

### Phase 4: Autonomous Multi-Round Steering Optimization
- Dispatch stubborn targets from Phase 3 into `iterate_language_steering.js` (up to 3 iterative rounds per language).
- For Wave 2 script-salvage targets, evaluate on Flagships (`27b`/`35b`) as well to verify if script knockouts are eliminated.
- Stop conditions per target: Target convergence achieved, plateau detected ($< +0.20$ improvement over 2 rounds), or max rounds reached.
- Winning prompts update `custom_steering_instructions.json` with `.bak` safety backups.

### Phase 5: Exploratory Wave 3 Execution (23 Medium-Potential Targets)
- Seed initial prompts and run lightweight benchmark on Wave 3 languages.
- Audit and identify any targets that break out of `cloud_only` into `ACCEPTABLE` or `GOOD`.

### Phase 6: Synthesis, Matrix Reporting & Dashboard Rebuild
- Re-run full comparative synthesis report in `.pi/eval_reports/refined_four_model_matrix.md`.
- Regenerate interactive dashboard in `.pi/eval_reports/dashboard.html` and `dashboard_data.json` reflecting newly elevated languages and updated production routing.
- Report net change in lightweight duo parity ratio and reduction in `cloud_only` dependencies.

---

## Verification & Acceptance Criteria
- **Linter Compliance**: 100% of steering prompts pass `AntiCheatingLinter` ($\le 65$ words, zero lexical pairs, zero negative priming).
- **Parity Ratio Lift**: Substantial increase in the Lightweight Duo Parity Ratio from its current 32.4% baseline.
- **Script Salvage**: At least 3 of the 5 script-drift targets (`ms-Arab`, `pa-Arab`, `sd-Deva`, `yi`, `ji`) recover from `NOT_RECOMMENDED` knockout to viable tiers (`GOOD` or `ACCEPTABLE`).
- **Token Integrity**: 100% format specifier and HTML tag integrity maintained on converged targets.
- **Safety**: Clean Ollama VRAM state (`/api/ps` empty) and zero modifications to `src/` production Kotlin code.