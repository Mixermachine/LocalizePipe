# Translation payload check (v5: raw delivery, named language)

Generated 2026-12-05T18:45:01.113Z · prompt version `v5-raw-delivery-and-named-language` · 10 rendered prompts

**Result: all assertions passed.** These bytes are what `raw: true` will send.

| family | tag | language (source) | guidance | sha256 | chars |
|---|---|---|---|---|---|
| index-translate-35b | de | German (dataset) | yes | `8caf317fb857ac9e…` | 782 |
| translategemma-12b | de | German (dataset) | yes | `3c46d2dd2f3e38c4…` | 640 |
| index-translate-35b | ja | Japanese (intl) | none | `150b8c43bdbe6831…` | 519 |
| translategemma-12b | ja | Japanese (intl) | none | `a1223e05d9b7b3ba…` | 444 |
| index-translate-35b | bm-Latn | Bambara (Latin) (intl) | none | `7054b39d67f60700…` | 614 |
| translategemma-12b | bm-Latn | Bambara (Latin) (intl) | none | `d77ce2c0b39fabe7…` | 472 |
| index-translate-35b | ar | Arabic (dataset) | yes | `055c37b3d02a3222…` | 942 |
| translategemma-12b | ar | Arabic (dataset) | yes | `013587dd4ee5c895…` | 867 |
| index-translate-35b | ber-Latn | Tamazight (Latin) (override) | none | `4e36e8e36e6ac92d…` | 617 |
| translategemma-12b | ber-Latn | Tamazight (Latin) (override) | none | `0ed87c8b7ee7f072…` | 475 |

## index-translate-35b · de — a language the dataset names properly, with a long directive

```
<|im_start|>system
You are a professional mobile application UI localization engine.
Translate from English to German (de).
Translate as concise mobile application microcopy.
Return only the translated text with zero commentary or preamble.
Keep every placeholder and tag exactly as written.
Translate as concise, polished German mobile UI microcopy. Use standard infinitive for buttons and clear phrasing for system alerts. Preserve all format specifiers and tags exactly.
Placement (use it to choose the sense; do not translate it, do not mention it): Legal disclaimer footer with HTML bold tags preserved strictly<|im_end|>

<|im_start|>user
Text: By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.<|im_end|>

<|im_start|>assistant
<think>
</think>
```

## index-translate-35b · ja — a language the dataset names only by tag

```
<|im_start|>system
You are a professional mobile application UI localization engine.
Translate from English to Japanese (ja).
Translate as concise mobile application microcopy.
Return only the translated text with zero commentary or preamble.
Keep every placeholder and tag exactly as written.
Placement (use it to choose the sense; do not translate it, do not mention it): Settings toggle switch description label<|im_end|>

<|im_start|>user
Text: Turn on notifications<|im_end|>

<|im_start|>assistant
<think>
</think>
```

## index-translate-35b · bm-Latn — a script subtag: the name must keep the qualifier

```
<|im_start|>system
You are a professional mobile application UI localization engine.
Translate from English to Bambara (Latin) (bm-Latn).
Translate as concise mobile application microcopy.
Return only the translated text with zero commentary or preamble.
Keep every placeholder and tag exactly as written.
Placement (use it to choose the sense; do not translate it, do not mention it): Legal disclaimer footer with HTML bold tags preserved strictly<|im_end|>

<|im_start|>user
Text: By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.<|im_end|>

<|im_start|>assistant
<think>
</think>
```

## index-translate-35b · ar — right-to-left target with a guideline about ICU syntax

```
<|im_start|>system
You are a professional mobile application UI localization engine.
Translate from English to Arabic (ar).
Translate as concise mobile application microcopy.
Return only the translated text with zero commentary or preamble.
Keep every placeholder and tag exactly as written.
Translate into Modern Standard Arabic suited for mobile app interfaces. Maintain natural right-to-left UI phrasing. For action buttons, use concise imperative or verbal noun forms. Keep all technical format specifiers (such as %s, %1$s, %.1f) and ICU syntax keywords (#, count, plural, one, other) strictly in their original Latin ASCII form. Never append placeholders to strings that do not contain them in the source text.
Placement (use it to choose the sense; do not translate it, do not mention it): Settings toggle switch description label<|im_end|>

<|im_start|>user
Text: Turn on notifications<|im_end|>

<|im_start|>assistant
<think>
</think>
```

## index-translate-35b · ber-Latn — an ICU gap that needs the override table

```
<|im_start|>system
You are a professional mobile application UI localization engine.
Translate from English to Tamazight (Latin) (ber-Latn).
Translate as concise mobile application microcopy.
Return only the translated text with zero commentary or preamble.
Keep every placeholder and tag exactly as written.
Placement (use it to choose the sense; do not translate it, do not mention it): Legal disclaimer footer with HTML bold tags preserved strictly<|im_end|>

<|im_start|>user
Text: By continuing, you agree to our <b>Terms of Service</b> and <b>Privacy Policy</b>.<|im_end|>

<|im_start|>assistant
<think>
</think>
```

## What this does not prove

It proves what the builder produces and that its shape is right. It cannot prove the model received
those bytes — only the run's stored `prompt_sha256` per row and the two live calls in Phase 3 can.
