---
title: "Systemic Steering Failure-Mode Action Plan for Lightweight LLMs (12B & 9B)"
status: draft
created: "2026-11-11T21:38:27.525Z"
updated: "2026-11-11T21:42:49.568Z"
type: refactor
---

# Systemic Steering Failure-Mode Action Plan for Lightweight LLMs (12B & 9B)

## Executive Objective
Maximize production-grade coverage (`ACCEPTABLE`, `GOOD`, `EXCELLENT`) of the lightweight duo (**TranslateGemma 12B** and **Index-Translate 9B**) by addressing empirical failure modes with targeted, positive-canonical systemic steering ($\le 65$ words, zero lexical cheating, zero negative constraint priming).

---

## Failure Taxonomy & Targeted Remediation Directives

### Category 1: Structural Markup & Tag Truncation (Universal Layer)
* **Observed Failure**: Model strips inline tags (`<b>...</b>` dropped in `legal_terms_html`), truncates closing brackets before final `>` (e.g. `</a` in `markup_inline_link`), or strips attribute quotes in `<xliff:g>`.
* **Root Cause**: BPE sub-tokenizers split `<` and `>` into separate tokens. Without explicit non-omission directives, models treat `<b>` as optional stylistic emphasis rather than rigid structural code.
* **Actionable Steering Recipe (Universal Invariant Layer)**:
  > *"Preserve all HTML/XML/XLIFF markup tags (e.g., <b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) and exact ASCII attributes around corresponding words. Never strip, omit, or alter markup tags. Every opened tag like <a href="..."> must be completely closed (e.g. </a>). Keep quotes inside tag attributes intact."*
* **Verification Test Strings**: `legal_terms_html` (String 25), `markup_inline_link` (String 33), `account_delete_xliff_fmt` (String 43).
* **Expected Impact**: Eliminates automatic knockouts to `NOT_RECOMMENDED` across all Latin and CJK targets.

---

### Category 2: Format Specifier & Adjacent Symbol Conflation (Universal Layer)
* **Observed Failure**: 
  - `index-translate:9b` systematically drops `%` in adjacent currency strings: `$%s / month` $\rightarrow$ `$s / kk` or `$s% / kuukausi`.
  - Escaped literal percentages (`Syncing… %d%% complete`) get parsed with space corruption (`% d` or `% v`).
  - Positional variables (`%1$s`) stripped to `%s` or mutated to float (`%.2f`).
* **Root Cause**: Adjacent ASCII non-alphanumeric symbols (`$`, `%`, `{`, `}`) trigger token fusion in the model's subword embedding layer.
* **Actionable Steering Recipe (Positive Exact-Sequence Preservation)**:
  > *"Preserve all format specifiers and template variables (%s, %d, %1$s, %1$d, %.1f, %.2f, %d%%, {username}, #{orderId}) as exact, unaltered ASCII character sequences. When a currency symbol or hash precedes a placeholder ($%s, $%.2f, #{orderId}), keep both the symbol and the complete % or {...} token intact. In %d%%, preserve the double percent %% with no spaces."*
* **Verification Test Strings**: `paywall_subscription_pricing` (String 24), `fmt_percent_progress` (String 29), `fmt_currency_range` (String 35).
* **Expected Impact**: Fixes 15 candidate languages on `index-translate:9b` currently knocked out on paywall pricing without mentioning corrupted tokens like `$s`.

---

### Category 3: Mobile Microcopy Register & Verb Mood Mismatches (Language Tail)
* **Observed Failure**: 
  - Action buttons translated in present indicative ("You enter" / `Zadáte`) instead of imperative ("Enter" / `Zadajte`).
  - System permission dialogs phrased as conversational questions ("Should we allow the app...?" / `Mali by sme umožniť...`) instead of standard OS infinitive (`Povoliť aplikácii...`).
  - Inconsistent switching between formal and informal address (Tykanie vs. Vykanie).
* **Root Cause**: Web crawl pre-training biases smaller models toward descriptive or conversational prose rather than concise mobile interface conventions.
* **Actionable Steering Recipe (Positive Register Directive)**:
  > *"For user action buttons and onboarding prompts, use concise polite imperative verb forms (e.g. vykanie with -te in Slavic languages). For system permission dialogs, use standard operating system infinitive constructions. Maintain a consistent formal, professional register throughout."*
* **Verification Test Strings**: `btn_save` (String 1), `btn_retry` (String 27), `fmt_onboarding_step` (String 13), `dialog_permission_location` (String 23).
* **Expected Impact**: Proven +1.10 point lift on Slovak (`sk`, 7.13 $\rightarrow$ 8.23 `GOOD`).

---

### Category 4: Neighbor-Language & Dialect Bleed (Language Tail)
* **Observed Failure**: 
  - Montenegrin Latin & Cyrillic (`cnr`, `sr-ME`) drifting into Serbian Ekavian (`obaveštenja`, `promena`, `ovde`).
  - Galician (`gl`) adopting Castilian Spanish loanwords (`cerca`, `fai`) and inverted punctuation (`¿`).
  - Nynorsk (`nn`) leaking Bokmål morphology (`uleste`, `lydstrøm`, `dataene`).
  - Belarusian (`be`) leaking Russian Cyrillic characters (`и`, `ъ`, `щ`).
* **Critical Pitfall Avoided**: **Zero Negative Constraint Priming**. Never mention forbidden words or neighbor names ("Avoid Bokmål / Spanish / Russian") as this primes attention heads toward those tokens.
* **Actionable Steering Recipe (Positive Canonical Exemplars)**:
  > *"Translate strictly into standard [Language] using authentic [Language] vocabulary and [Alphabet] orthography. Strictly adhere to standard regional dialect forms (e.g. for Montenegrin, use standard Ijekavian forms: promjena, zamijenite, podrazumijevano); for Belarusian, use standard Cyrillic letters (ў, і, apostrophe). Ensure natural gender and case agreement across all UI elements."*
* **Parameter Capacity Horizon**: Targets below the parameter capacity threshold (`tk-Latn`, `crh-Latn`, `ckb`) route to Flagship models (`27B`/`35B`) in the routing matrix.
* **Verification Test Strings**: `dialog_sync_conflict_long` (String 44), `desc_setting_technical_stream` (String 39), `crypto_e2ee_identity_reset` (String 42).
* **Expected Impact**: Prevents dialect drift and eliminates script contamination penalties.

---

### Category 5: Agglutinative Morphology & Case Binding to Variables (Language Tail)
* **Observed Failure**: 
  - Hungarian (`hu`) and Finnish (`fi`) mangling vowel-harmony case suffixes when attached to dynamic variables (`%s`, `%1$s`).
  - ICU plural branches missing structural `#` numeric placeholders or using uninflected nominative forms.
  - Failure of genitive case government under negation in account deletion alerts.
* **Actionable Steering Recipe (Hyphenated Binding & Case Governance)**:
  - **Hungarian (`hu`)**: *"Translate into natural Hungarian mobile UI microcopy. Use concise 2nd-person imperative or infinitive forms for actions. Keep all ASCII format specifiers (%s, %1$s, %.1f, %.2f, %d%%) and ICU keywords (#, count, plural, one, other) intact; attach required Hungarian vowel-harmony case suffixes via a hyphen (e.g. %s-t, %.2f-tól) without altering placeholder characters."*
  - **Finnish (`fi`)**: *"Translate into idiomatic Finnish mobile UI microcopy. Use concise 2nd-person singular imperative for action buttons and passive/infinitive forms for system dialogs. Apply partitive case correctly after numbers, in negative clauses, and in deletion alerts. Keep all format specifiers (%s, %1$s, %.2f, %d%%), ICU keywords, and HTML tags (<b>, <a>) completely intact."*
  - **Estonian (`et`)**: *"Translate into natural Estonian mobile UI microcopy using standard orthography (ä, ö, ü, õ). Use concise imperative forms for action buttons and apply partitive/genitive case government accurately in negative and deletion alerts. Clearly distinguish üleslaadimine (upload) from allalaadimine (download). Keep all ASCII format specifiers, ICU syntax keywords (#, count, plural, one, other), and HTML tags intact."*
* **Verification Test Strings**: `fmt_icu_items` (String 18), `fmt_currency_range` (String 35), `dialog_delete_account` (String 22).
* **Expected Impact**: Elevates Hungarian, Finnish, and Estonian out of grammatical penalty tiers.

---

### Category 6: Spatial vs. Verbal Homograph Disambiguation (Universal Context Layer)
* **Observed Failure**: 
  - Translating English "Close" as modal dismissal ("Zavrieť", "Sulje", "Aizvērt", "關閉") when the source context is spatial proximity ("Near", "Blízko", "Lähellä", "Tuvumā", "附近").
* **Implementation Location**: Placed in the **Universal Context Line** in `buildSteeredPrompt`, freeing ~25 words of budget in every language's tail:
  > *"Use additional context to disambiguate polysemous English words (e.g., translate 'Close' as spatial proximity/nearness when modifying location, and as modal dismissal/exit when on action buttons). Never echo the context."*
* **Verification Test Strings**: `label_close_adj` (String 8) vs `nav_close_verb` (String 7).
* **Expected Impact**: Disambiguates homographs globally without spending language-specific tail word budget.

---

## Execution & Rollout Strategy

1. **Universal Prompt Invariant Layer**:
   Apply Category 1 (Markup), Category 2 (Positive Character-Level Placeholders), and Category 6 (Context Homographs) in `buildSteeredPrompt` across all models.
2. **Language-Specific Tail Layer**:
   Apply Categories 3, 4, and 5 selectively to matching language profiles in `custom_steering_instructions.json` ($\le 65$ words per entry).
3. **Smoke Gate Validation**:
   Test a 3-target smoke batch (`fi`, `sk`, `hu`) on remote GPU on 12B/9B before triggering the full 34-target fleet.