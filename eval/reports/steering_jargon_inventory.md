# Steering Directive Hygiene Inventory & Minimal-Diff Variants

Generated: 2026-11-12T21:37:47.797Z

## Target Population Overview (18 Viable Languages)

| Tag | Language | Stratum | Designated Model | Pilot | C Words | B Words | Delta (B-C) |
| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: |
| `zh` | Simplified Chinese | A | `index-translate:9b` | No | 34 | 37 | +3 |
| `zh-CN` | Simplified Chinese (PRC) | A | `index-translate:9b` | No | 34 | 37 | +3 |
| `ar` | Arabic | A | `translategemma:12b` | Yes | 65 | 60 | -5 |
| `th` | Thai | A | `index-translate:9b` | No | 34 | 36 | +2 |
| `hi` | Hindi | A | `index-translate:9b` | No | 39 | 42 | +3 |
| `ar-EG` | Arabic (Egypt) | A | `translategemma:12b` | No | 37 | 38 | +1 |
| `ta` | Tamil | A | `translategemma:12b` | No | 33 | 35 | +2 |
| `mr` | Marathi | A | `index-translate:9b` | No | 39 | 40 | +1 |
| `gu` | Gujarati | A | `index-translate:9b` | No | 38 | 39 | +1 |
| `bn` | Bengali | A | `index-translate:9b` | No | 33 | 32 | -1 |
| `jv` | Javanese | A | `index-translate:9b` | No | 34 | 37 | +3 |
| `ar-MA` | Arabic (Morocco) | A | `translategemma:12b` | No | 45 | 40 | -5 |
| `nl` | Dutch | B | `index-translate:9b` | Yes | 34 | 36 | +2 |
| `lv` | Latvian | B | `index-translate:9b` | No | 54 | 56 | +2 |
| `cs` | Czech | B | `index-translate:9b` | Yes | 36 | 39 | +3 |
| `sk` | Slovak | B | `translategemma:12b` | Yes | 64 | 44 | -20 |
| `sl` | Slovenian | B | `translategemma:12b` | Yes | 23 | 24 | +1 |
| `ml` | Malayalam | B | `translategemma:12b` | No | 38 | 39 | +1 |

---

## Directive Text Comparisons

### `zh` - Simplified Chinese (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (34 words):
  > *"Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and alerts. Preserve all English format specifiers (%s, %1$s, %d) and HTML markup intact without spaces."*
- **Arm B (Abstract)** (37 words, +3):
  > *"Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and alerts. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character without spaces."*
- **Arm N (None - Pilot Only)** (20 words):
  > *"Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and alerts."*

### `zh-CN` - Simplified Chinese (PRC) (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (34 words):
  > *"Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and dialogs. Preserve all English format specifiers (%s, %1$s, %d) and HTML markup intact without spaces."*
- **Arm B (Abstract)** (37 words, +3):
  > *"Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and dialogs. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character without spaces."*
- **Arm N (None - Pilot Only)** (20 words):
  > *"Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and dialogs."*

### `ar` - Arabic (A)

- **Designated Model**: `translategemma:12b` (Pilot: Yes)
- **Arm C (Control)** (65 words):
  > *"Translate into Modern Standard Arabic suited for mobile app interfaces. Maintain natural right-to-left UI phrasing. For action buttons, use concise imperative or verbal noun forms. Keep all technical format specifiers (such as %s, %1$s, %.1f) and ICU syntax keywords (#, count, plural, one, other) strictly in their original Latin ASCII form. Never append placeholders to strings that do not contain them in the source text."*
- **Arm B (Abstract)** (60 words, -5):
  > *"Translate into Modern Standard Arabic suited for mobile app interfaces. Maintain natural right-to-left UI phrasing. For action buttons, use concise imperative or verbal noun forms. Copy every placeholder token, format specifier, XML tag, currency symbol, and ICU syntax keyword strictly character for character in Latin ASCII. Never append placeholders to strings that do not contain them in the source text."*
- **Arm N (None - Pilot Only)** (39 words):
  > *"Translate into Modern Standard Arabic suited for mobile app interfaces. Maintain natural right-to-left UI phrasing. For action buttons, use concise imperative or verbal noun forms. Never append placeholders to strings that do not contain them in the source text."*

### `th` - Thai (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (34 words):
  > *"Translate into natural standard Thai mobile UI microcopy. Use polite concise phrasing appropriate for mobile user interfaces. Preserve all English format specifiers (%s, %1$s, %d, %.2f) and HTML tags intact without extra surrounding spaces."*
- **Arm B (Abstract)** (36 words, +2):
  > *"Translate into natural standard Thai mobile UI microcopy. Use polite concise phrasing appropriate for mobile user interfaces. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character without extra surrounding spaces."*
- **Arm N (None - Pilot Only)** (17 words):
  > *"Translate into natural standard Thai mobile UI microcopy. Use polite concise phrasing appropriate for mobile user interfaces."*

### `hi` - Hindi (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (39 words):
  > *"Translate into natural standard Hindi mobile UI microcopy in Devanagari script. Use concise respectful polite imperative forms for action buttons and clear phrasing for alerts. Keep all format specifiers (%s, %1$s, %d) and HTML tags intact in Latin ASCII."*
- **Arm B (Abstract)** (42 words, +3):
  > *"Translate into natural standard Hindi mobile UI microcopy in Devanagari script. Use concise respectful polite imperative forms for action buttons and clear phrasing for alerts. Copy every placeholder token, format specifier, XML tag and currency symbol character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (25 words):
  > *"Translate into natural standard Hindi mobile UI microcopy in Devanagari script. Use concise respectful polite imperative forms for action buttons and clear phrasing for alerts."*

### `ar-EG` - Arabic (Egypt) (A)

- **Designated Model**: `translategemma:12b` (Pilot: No)
- **Arm C (Control)** (37 words):
  > *"Translate into Modern Standard Arabic appropriate for Egyptian and regional mobile users. Maintain standard right-to-left phrasing and professional mobile microcopy. Keep all format specifiers (such as %s, %1$s, %.1f) and ICU syntax keywords strictly in Latin ASCII."*
- **Arm B (Abstract)** (38 words, +1):
  > *"Translate into Modern Standard Arabic appropriate for Egyptian and regional mobile users. Maintain standard right-to-left phrasing and professional mobile microcopy. Copy every placeholder token, format specifier, XML tag, and ICU syntax keyword character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (20 words):
  > *"Translate into Modern Standard Arabic appropriate for Egyptian and regional mobile users. Maintain standard right-to-left phrasing and professional mobile microcopy."*

### `ta` - Tamil (A)

- **Designated Model**: `translategemma:12b` (Pilot: No)
- **Arm C (Control)** (33 words):
  > *"Translate into natural standard Tamil written in the Tamil script. Use clear, concise terminology for mobile action buttons and dialogs. Keep all technical format tokens (such as %s, %1$s, %.1f) in Latin ASCII."*
- **Arm B (Abstract)** (35 words, +2):
  > *"Translate into natural standard Tamil written in the Tamil script. Use clear, concise terminology for mobile action buttons and dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (20 words):
  > *"Translate into natural standard Tamil written in the Tamil script. Use clear, concise terminology for mobile action buttons and dialogs."*

### `mr` - Marathi (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (39 words):
  > *"Translate into natural standard Marathi mobile UI microcopy in Devanagari script. Use concise polite imperative verb forms for action buttons and standard phrasing for dialogs. Keep all format specifiers (%s, %1$s, %d) and HTML markup intact in Latin ASCII."*
- **Arm B (Abstract)** (40 words, +1):
  > *"Translate into natural standard Marathi mobile UI microcopy in Devanagari script. Use concise polite imperative verb forms for action buttons and standard phrasing for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (25 words):
  > *"Translate into natural standard Marathi mobile UI microcopy in Devanagari script. Use concise polite imperative verb forms for action buttons and standard phrasing for dialogs."*

### `gu` - Gujarati (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (38 words):
  > *"Translate into natural standard Gujarati mobile UI microcopy in Gujarati script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Keep all format specifiers (%s, %1$s, %d) and HTML markup intact in Latin ASCII."*
- **Arm B (Abstract)** (39 words, +1):
  > *"Translate into natural standard Gujarati mobile UI microcopy in Gujarati script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (24 words):
  > *"Translate into natural standard Gujarati mobile UI microcopy in Gujarati script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs."*

### `bn` - Bengali (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (33 words):
  > *"Translate into standard Bengali written in the Bengali script. Use natural phrasing for mobile buttons and alerts. Keep format tokens (such as %s, %1$s, %.1f) and ICU keywords (#, count) in Latin ASCII."*
- **Arm B (Abstract)** (32 words, -1):
  > *"Translate into standard Bengali written in the Bengali script. Use natural phrasing for mobile buttons and alerts. Copy placeholders, format specifiers, XML tags, and ICU keywords character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (17 words):
  > *"Translate into standard Bengali written in the Bengali script. Use natural phrasing for mobile buttons and alerts."*

### `jv` - Javanese (A)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (34 words):
  > *"Translate into natural standard Javanese mobile UI microcopy in Latin script. Use concise polite register for action buttons and clear phrasing for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact."*
- **Arm B (Abstract)** (37 words, +3):
  > *"Translate into natural standard Javanese mobile UI microcopy in Latin script. Use concise polite register for action buttons and clear phrasing for dialogs. Copy every placeholder token, format specifier, XML tag and currency symbol character for character."*
- **Arm N (None - Pilot Only)** (23 words):
  > *"Translate into natural standard Javanese mobile UI microcopy in Latin script. Use concise polite register for action buttons and clear phrasing for dialogs."*

### `ar-MA` - Arabic (Morocco) (A)

- **Designated Model**: `translategemma:12b` (Pilot: No)
- **Arm C (Control)** (45 words):
  > *"Translate into Modern Standard Arabic appropriate for North African mobile users. Use standard Arabic UI terms rather than French loanwords. Keep all format specifiers (such as %s, %1$s, %.1f) and ICU syntax keywords (#, count, plural, one, other) strictly in their original Latin ASCII form."*
- **Arm B (Abstract)** (40 words, -5):
  > *"Translate into Modern Standard Arabic appropriate for North African mobile users. Use standard Arabic UI terms rather than French loanwords. Copy every placeholder token, format specifier, XML tag, currency symbol, and ICU syntax keyword character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (20 words):
  > *"Translate into Modern Standard Arabic appropriate for North African mobile users. Use standard Arabic UI terms rather than French loanwords."*

### `nl` - Dutch (B)

- **Designated Model**: `index-translate:9b` (Pilot: Yes)
- **Arm C (Control)** (34 words):
  > *"Translate into natural standard Dutch mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear standard phrasing for dialogs. Preserve all format specifiers (%s, %.1f) and HTML tags in exact ASCII."*
- **Arm B (Abstract)** (36 words, +2):
  > *"Translate into natural standard Dutch mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear standard phrasing for dialogs. Copy every placeholder token, format specifier, XML tag and currency symbol character for character."*
- **Arm N (None - Pilot Only)** (22 words):
  > *"Translate into natural standard Dutch mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear standard phrasing for dialogs."*

### `lv` - Latvian (B)

- **Designated Model**: `index-translate:9b` (Pilot: No)
- **Arm C (Control)** (54 words):
  > *"Translate into standard Latvian for mobile applications using standard orthography (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Maintain correct gender and case agreement across UI strings. When translating pricing strings (such as $%s), preserve the exact format token intact. Use standard Latvian mobile terminology for network states and action buttons."*
- **Arm B (Abstract)** (56 words, +2):
  > *"Translate into standard Latvian for mobile applications using standard orthography (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Maintain correct gender and case agreement across UI strings. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character. Use standard Latvian mobile terminology for network states and action buttons."*
- **Arm N (None - Pilot Only)** (41 words):
  > *"Translate into standard Latvian for mobile applications using standard orthography (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Maintain correct gender and case agreement across UI strings. Use standard Latvian mobile terminology for network states and action buttons."*

### `cs` - Czech (B)

- **Designated Model**: `index-translate:9b` (Pilot: Yes)
- **Arm C (Control)** (36 words):
  > *"Translate into natural standard Czech mobile UI microcopy. Use concise polite imperative verb forms (vykání with -te) for action buttons and standard infinitive for dialogs. In %d%%, write the double percent %% continuously without space (%d%%)."*
- **Arm B (Abstract)** (39 words, +3):
  > *"Translate into natural standard Czech mobile UI microcopy. Use concise polite imperative verb forms (vykání with -te) for action buttons and standard infinitive for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols without space before double percent."*
- **Arm N (None - Pilot Only)** (25 words):
  > *"Translate into natural standard Czech mobile UI microcopy. Use concise polite imperative verb forms (vykání with -te) for action buttons and standard infinitive for dialogs."*

### `sk` - Slovak (B)

- **Designated Model**: `translategemma:12b` (Pilot: Yes)
- **Arm C (Control)** (64 words):
  > *"Translate into natural standard Slovak mobile UI microcopy. Preserve all HTML/XML tags (<b>, </b>, <a href="...">, </a>) and attributes exactly; every opened tag must be completely closed. Preserve format specifiers (%s, %1$s, %.2f, %d%%) as exact ASCII sequences; keep preceding currency ($%s) and percent (%%) without spaces. Use concise polite imperative verb forms (vykanie with -te) for action buttons and standard infinitive for dialogs."*
- **Arm B (Abstract)** (44 words, -20):
  > *"Translate into natural standard Slovak mobile UI microcopy. Copy placeholders, format specifiers, XML tags and currency symbols character for character; keep preceding currency and percent without spaces. Use concise polite imperative verb forms (vykanie with -te) for action buttons and standard infinitive for dialogs."*
- **Arm N (None - Pilot Only)** (25 words):
  > *"Translate into natural standard Slovak mobile UI microcopy. Use concise polite imperative verb forms (vykanie with -te) for action buttons and standard infinitive for dialogs."*

### `sl` - Slovenian (B)

- **Designated Model**: `translategemma:12b` (Pilot: Yes)
- **Arm C (Control)** (23 words):
  > *"Translate into natural Slovenian for mobile user interfaces. Use standard concise actions. Keep format tokens (such as %s, %1$s, %.1f) exactly as formatted."*
- **Arm B (Abstract)** (24 words, +1):
  > *"Translate into natural Slovenian for mobile user interfaces. Use standard concise actions. Copy placeholders, format specifiers, XML tags and currency symbols character for character."*
- **Arm N (None - Pilot Only)** (12 words):
  > *"Translate into natural Slovenian for mobile user interfaces. Use standard concise actions."*

### `ml` - Malayalam (B)

- **Designated Model**: `translategemma:12b` (Pilot: No)
- **Arm C (Control)** (38 words):
  > *"Translate into natural standard Malayalam mobile UI microcopy in Malayalam script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Keep all format specifiers (%s, %1$s, %d) and HTML tags intact in Latin ASCII."*
- **Arm B (Abstract)** (39 words, +1):
  > *"Translate into natural standard Malayalam mobile UI microcopy in Malayalam script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII."*
- **Arm N (None - Pilot Only)** (24 words):
  > *"Translate into natural standard Malayalam mobile UI microcopy in Malayalam script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs."*

