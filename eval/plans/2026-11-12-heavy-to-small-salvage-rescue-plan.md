---
title: "Heavy-to-Small Language Salvage Plan: Complete 25-Language Roadmap & 5-Tier Rescue Strategy"
status: draft
created: "2026-11-12T16:19:05.174Z"
updated: "2026-11-12T17:07:37.937Z"
type: feature
---

# Heavy-to-Small Language Salvage Plan: Complete Fleet Audit & Focused Final Polish (Phase 8)

## Executive Summary
The empirical evaluation of all 25 heavy targets across all 5 tiers has concluded. Through 50 dual-model generations on `translategemma:12b` and `index-translate:9b` and 100 Gemini 3.8 Flash audits, the small-model catalog expanded to **109 viable languages** (with **`sr-ME`** reaching 7.51 GOOD, joining **`cnr-Latn`** at 7.81 GOOD).

Forensic analysis of the remaining 24 languages definitively partitions the fleet into two categories:
1. **20 Permanently Heavy Languages**: Confirmed to have hit hard parameter capacity limits (Kanuri, Latin, Interlingua), ICU plural syntax failures (Swahili), or severe low-resource vocabulary hallucination ceilings (Georgian, Maltese, Tajik, Shona, Yoruba, Zulu). Further prompt iterations on these targets have hit diminishing returns.
2. **3 High-ROI Borderline Contenders**: Targets that scored $\ge 7.00$ or missed promotion due to a single isolated boundary defect:
   - **`sr-Cyrl` (Serbian Cyrillic)**: Scored **7.69 (GOOD)** linguistically on Gemma 12B, but knocked out solely by a single Latin word (`će`) leaking after an XML closing tag (`</xliff>`).
   - **`be` (Belarusian)**: Scored **7.47** on Index 9B (just 0.03 shy of 7.50 GOOD), but dropped script fidelity to 8.5 due to Russian/Ukrainian character drift (`Цифровая` instead of `Лічбавая`).
   - **`ckb` (Central Kurdish / Sorani)**: Scored **6.97 ACCEPTABLE** on Index 9B with **zero knockouts, 10.0/10 tokens, and 10.0/10 script**, trailing the 35B server model by only 0.14 points (6.97 vs 7.11).
   - **`tk-Latn` (Turkmen Latin)**: Small 9B model scored **6.63 ACCEPTABLE** with zero knockouts, already outperforming the 35B heavy model (6.39).

This updated plan specifies **Phase 8: Micro-Targeted Boundary Remediation** to run focused prompt iterations on these specific contenders to promote qualifying languages into `small_viable`.

---

## Complete 25-Language Fleet Audit Summary

```
Total Global Targets: 231
├── Small Viable: 109 languages (47.2%) [includes cnr-Latn 7.81, sr-ME 7.51]
├── Cloud API Only: 97 languages (42.0%)
├── Source Language (en): 1 language (0.4%)
└── Heavy Required: 24 languages (10.4%)
    ├── Phase 8 Targeted Polish: 3 contenders (sr-Cyrl, be, ckb) + tk-Latn
    └── Confirmed Permanently Heavy: 20 targets (hard limits / low resource)
```

| Target Tag | Language | Best Small Model | Score | Tier | KO | Token Integ | Script Fid | Status & Diagnostic |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`sr-ME`** | Montenegrin (Latin) | Gemma 12B | **7.51** | **GOOD** | ✔️ No | 10.0/10 | 10.0/10 | 🟢 **PROMOTED TO SMALL** |
| **`sr-Cyrl`** | Serbian (Cyrillic) | Gemma 12B | **7.69** | **NOT_REC** | ❌ YES | 10.0/10 | 8.0/10 | 🟡 **Phase 8 Candidate** (single Latin `će` XML slip) |
| **`be`** | Belarusian | Index 9B | **7.47** | **NOT_REC** | ❌ YES | 10.0/10 | 8.5/10 | 🟡 **Phase 8 Candidate** (Russian `Цифровая` slip, needs +0.03) |
| **`ckb`** | Central Kurdish (Sorani) | Index 9B | **6.97** | **ACCEPT** | ✔️ No | 10.0/10 | 10.0/10 | 🟡 **Phase 8 Candidate** (0 knockouts; 35B is only 7.11) |
| **`tk-Latn`** | Turkmen (Latin) | Index 9B | **6.63** | **ACCEPT** | ✔️ No | 10.0/10 | 9.0/10 | 🟡 **Phase 8 Candidate** (small model beats 35B at 6.39) |
| `ht` | Haitian Creole | Index 9B | 6.87 | ACCEPT | ✔️ No | 10.0/10 | 9.0/10 | 🔴 Remains Heavy (27B preferred: 7.84 GOOD) |
| `hy` | Armenian | Index 9B | 6.71 | ACCEPT | ✔️ No | 10.0/10 | 9.8/10 | 🔴 Remains Heavy (27B preferred: 8.42 GOOD) |
| `uz-Latn` | Uzbek (Latin) | Index 9B | 6.47 | NOT_REC | ❌ YES | 10.0/10 | 6.5/10 | 🔴 Remains Heavy (Cyrillic script intrusion) |
| `uz` | Uzbek (General) | Gemma 12B | 6.48 | NOT_REC | ❌ YES | 5.0/10 | 9.7/10 | 🔴 Remains Heavy (placeholder format regression) |
| `sw-TZ` | Swahili (Tanzania) | Index 9B | 6.47 | NOT_REC | ❌ YES | 5.0/10 | 10.0/10 | 🔴 Remains Heavy (ICU plural `#` syntax failure) |
| `sw-KE` | Swahili (Kenya) | Gemma 12B | 5.65 | NOT_REC | ❌ YES | 10.0/10 | 8.5/10 | 🔴 Remains Heavy (Bantu verb concord breakdown) |
| `ml` | Malayalam | Gemma 12B | 6.98 | NOT_REC | ❌ YES | 10.0/10 | 8.0/10 | 🔴 Remains Heavy (Tamil glyph leakage on technical terms) |
| `ku-Latn` | Kurdish (Kurmanji) | Index 9B | 6.47 | NOT_REC | ❌ YES | 10.0/10 | 8.0/10 | 🔴 Remains Heavy (Turkish orthographic leakage) |
| `cnr-Cyrl` | Montenegrin (Cyrillic) | Gemma 12B | 6.13 | ACCEPT | ✔️ No | 10.0/10 | 9.2/10 | 🔴 Remains Heavy (`cnr-Latn` is primary at 7.81 GOOD) |
| `ga` | Irish | Index 9B | 6.27 | ACCEPT | ✔️ No | 10.0/10 | 10.0/10 | 🔴 Remains Heavy (synthetic grammar & mutation errors) |
| `fo` | Faroese | Index 9B | 6.11 | ACCEPT | ✔️ No | 10.0/10 | 10.0/10 | 🔴 Remains Heavy (inflection and case errors) |
| `ka` | Georgian | Index 9B | 5.63 | NOT_REC | ✔️ No | 10.0/10 | 10.0/10 | 🔴 Remains Heavy (lexical mistranslations) |
| `mt` | Maltese | Index 9B | 5.98 | NOT_REC | ✔️ No | 10.0/10 | 9.4/10 | 🔴 Remains Heavy (hallucinated pseudo-Arabic roots) |
| `tg` | Tajik | Index 9B | 5.47 | NOT_REC | ❌ YES | 10.0/10 | 7.5/10 | 🔴 Remains Heavy (Russian Cyrillic script intrusion) |
| `sn` | Shona | Index 9B | 5.25 | NOT_REC | ❌ YES | 5.0/10 | 9.5/10 | 🔴 Remains Heavy (placeholder token corruption) |
| `yo` | Yoruba | Index 9B | 5.56 | NOT_REC | ❌ YES | 10.0/10 | 8.0/10 | 🔴 Remains Heavy (tone mark and script degradation) |
| `zu` | Zulu | Index 9B | 5.56 | NOT_REC | ❌ YES | 5.0/10 | 10.0/10 | 🔴 Remains Heavy (severe vocabulary hallucination) |
| `kr` | Kanuri | Gemma 12B | 2.33 | NOT_REC | ❌ YES | 5.0/10 | 4.5/10 | 🔴 Permanently Heavy (zero 9B/12B Kanuri embeddings; 27B: 9.49) |
| `la` | Latin | Gemma 12B | 5.11 | NOT_REC | ❌ YES | 5.0/10 | 6.5/10 | 🔴 Permanently Heavy (Romance language drift; 27B handles Classical) |
| `ia` | Interlingua | Gemma 12B | 4.47 | NOT_REC | ❌ YES | 5.0/10 | 5.5/10 | 🔴 Permanently Heavy (IALA grammar breakdown; 27B: 7.89 GOOD) |

---

## Phase 8: Micro-Targeted Boundary Remediation Strategy

### 1. Serbian Cyrillic (`sr-Cyrl`)
* **Hypothesis**: The model achieves 7.69 (GOOD), but leaked Latin `će` across the `</xliff>` tag.
* **Remediation Directive**:
  `Translate into standard Serbian written exclusively in Serbian Cyrillic script (азбука). All natural words, including text immediately before or after XML tags, must be strictly Cyrillic. Use concise imperative verb forms.` (29 words)
* **Target Model**: `translategemma:12b`

### 2. Belarusian (`be`)
* **Hypothesis**: Index-Translate 9B scored 7.47, but Russian `и` in `Цифровая` caused an 8.5 script penalty.
* **Remediation Directive**:
  `Translate strictly into standard Belarusian (беларуская мова). Write exclusively in authentic Belarusian Cyrillic orthography using letters і, ў, and the apostrophe. Use concise active imperative verb forms for buttons.` (28 words)
* **Target Model**: `index-translate:9b`

### 3. Central Kurdish / Sorani (`ckb`)
* **Hypothesis**: Index-Translate 9B scored 6.97 with 10.0/10 tokens and 10.0/10 script. It only needs +0.03 to hit 7.00 ACCEPTABLE.
* **Remediation Directive**:
  `Translate into standard Central Kurdish (Sorani) written exclusively in the Sorani Arabic-Persian script. Use concise active imperative verb forms for buttons and clear phrasing for system dialogs.` (26 words)
* **Target Model**: `index-translate:9b`

### 4. Turkmen Latin (`tk-Latn`)
* **Hypothesis**: Index-Translate 9B scored 6.63 with zero knockouts, outperforming Index-Translate 35B (6.39). Small-Model-First policy should route this to 9B.

---

## Execution Invariants

1. **Desktop Window Policy**: Mandatory visible console window (`cmd.exe /c`), auto-closing upon completion.
2. **VRAM Single-Model Rule**: Strict `keep_alive: 0` and verify empty `/api/ps` before switching models.
3. **Model-Native Turn Envelopes**:
   - Gemma 12B: `<start_of_turn>user ... \n\n\n{text}<end_of_turn>\n<start_of_turn>model\n`
   - Index 9B: `<|im_start|>system ... <|im_end|>\n<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`
4. **Anti-Cheating Invariants**: $\le 35$ words, zero lexical pairs (`->`), zero negative constraints.
5. **Auditor Configuration**: `router-group/gemini-3.8-flash-high` with pure linguistic formula ($0.55 \text{Lex} + 0.45 \text{Gram}$).
6. **Promotion Thresholds**:
   - $\ge 7.50$ (`GOOD`) with 0 knockouts $\to$ **Promoted to `small_viable`**.
   - $\ge 7.00$ (`ACCEPTABLE`) with 0 knockouts, $10.0/10$ tokens, and $\ge 9.5/10$ script where small model beats or matches heavy model $\to$ **Promoted to `small_viable`**.
7. **Production Code Isolation**: Production files in `src/` remain 100% frozen.

---

## Next Steps
1. Update `SALVAGE_STEERING` in `eval/scripts/salvage_small_targets.js` with the refined Phase 8 directives.
2. Launch execution via visible console window: `node eval/scripts/salvage_small_targets.js --targets=sr-Cyrl,be,ckb,tk-Latn --force --window`.
3. Audit via Gemini 3.8 Flash.
4. Promote passing targets, update `custom_steering_instructions.json`, and rebuild `dashboard.html`.