---
title: "Should base language tags exist where script/region extensions cover them?"
status: draft
created: "2026-12-02T23:44:28.986Z"
type: chore
---

## The question

Some languages exist in the dataset both as a base tag and as one or more script/variant extensions:

```
bm   bm-Latn  bm-Nkoo          sd   sd-Arab  sd-Deva      ks   ks-Deva
sr   sr-Cyrl  sr-Latn  sr-ME   ms   ms-Arab              ku   ku-Latn
cnr  cnr-Cyrl  cnr-Latn        iu   iu-Cans  iu-Latn      uz   uz-Latn
bjn  bjn-Arab  bjn-Latn        pa   pa-Arab              tk   tk-Latn
ar   ar-EG  ar-MA              zh   zh-CN  zh-TW          pt   pt-BR  pt-PT
fa   fa-AF                     fr   fr-CA                 sw   sw-KE  sw-TZ
```

If the extensions already cover every writing system a language is used in, the base tag is a language
offered without saying which alphabet the user will get. That is not a neutral default: it lets the model
choose, and the old run shows how that ends — `bm-Nkoo` produced the wrong script in 44 of 44 cells and
`sd-Deva` in 44 of 44, while the base `bm` and `sd` themselves produced mixed scripts within a single cell.

**Proposal to evaluate, not to adopt yet:** if the extensions measure at least as well as their base, remove
the base tags. LocalizePipe then makes the user state the script, which is a real decision about the text
they will ship, and the language list shrinks by roughly the number of ambiguous bases.

## Two different kinds of extension, which must not be treated alike

- **Script extensions** (`-Latn`, `-Cyrl`, `-Arab`, `-Deva`, `-Nkoo`, `-Cans`, `-Wara`, `-Limb`): these answer
  the alphabet question. Removing a base makes sense here **only if** every script in use has its own entry.
- **Region extensions** (`ar-EG`, `fr-CA`, `pt-BR`, `sw-KE`, `zh-TW`, `sr-ME`): these answer vocabulary and
  convention, not alphabet. A region extension does **not** cover the base: `ar-EG` is not "Arabic, script
  unspecified", it is Egyptian Arabic. Removing `ar` because `ar-EG` exists would silently drop the generic
  case. Region variants need their own decision, if any.

## Evidence already in hand

- 41 tags carry a script subtag; at least 8 languages have script variants whose *base* carries none.
- 146 of 230 languages produced more than one script inside a single cell in the old run (`ar` returned
  Arabic with Latin fragments; `aa` combined Latin, Ethiopic, Georgian and Han).
- 55 cells produced a script outside the expected one; the worst cases are extensions whose base exists
  (`bm-Nkoo` 44/44, `sd-Deva` 44/44, `ks-Deva` 31/44, `ms-Arab` 27/44, `ber-Latn` 26/44).
- The parenthetical name alone (`Sindhi (Devanagari)`) did not prevent that, so an explicit script
  directive is likely a precondition for any variant to work at all.

## How to evaluate, cheapest first

1. **Output identity.** For each base with script variants, compare the base's per-row output with each
   extension's output (same family, same run). If the base is character-for-character close to one
   extension, the base is that extension with a name that hides it. Cost: 0 calls, existing data.
2. **Script agreement.** Using `judge_v3.observedScripts`, measure for the base tag whether its output script
   is stable. A base whose script is unstable is not a language choice, it is a coin flip. Cost: 0 calls.
3. **Judge comparison.** Where (1) and (2) do not settle it, judge the base and its extensions through the
   v3 instrument and compare `index`, `C`, and the script gate. Cost: judge calls, only for the pairs that
   remain ambiguous.
4. **Directive test.** For the extensions that failed their script gate, re-run with an explicit script line
   (`Write in the N'Ko script.`) and see whether the gate passes. Without this, "extensions work better" may
   be an artefact of the prompt never naming the script.

## Decision criteria

Remove a base tag only when all of these hold:

- the base's output is indistinguishable from one of its extensions, **or** the base's script is unstable
  across cells;
- every script the base is used in has an extension entry;
- the extension's judge score is not worse than the base's beyond the pilot noise floor;
- the removal does not leave a user without a choice for a language they actually ship.

Region extensions are out of scope until separately decided.

## Consequences if adopted

- The dataset, the routing table, the generated Kotlin routing snapshot and the severity table all shrink;
  the frozen dataset must be regenerated deliberately, not edited by hand.
- Existing verdicts keyed by the removed tags become historical and must not be merged with the new ones.
- The plugin's language picker requires an explicit script choice, which is intended: it removes a silent
  default the model was choosing for the user.
- Any saved settings referencing a removed base tag need a migration to its best-scoring extension.

## Status

Recorded, not started. No code, dataset or prompt change follows from this note; the night run continues
unchanged.
