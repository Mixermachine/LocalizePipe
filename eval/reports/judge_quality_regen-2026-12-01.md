# Judge quality — what the first 128 verdicts actually say

Run `regen-2026-12-01`. Judge `openai/gpt-6.2-sol`, thinking `medium`, temperature 0, prompt
`v2-rows-and-context`, policy sha `cddaad2ae625`. 128 cells judged, 4 families, 39 languages.
Sample is small and not random (interleaved by tag, first 128 of 910), so treat every number as an
indication, not a measurement of the judge in general.

## 1. Method

- Read all 128 verdicts and joined them to the translation files they claim to describe.
- Verified the "wrong language" claims by opening the translation rows themselves.
- Compared the judge's placeholder/markup findings against the deterministic slot verifier
  (`lib/token_slots.js`) on the same rows.
- Compared the cell's own tier against the tier it would have had before the knockout policy
  (`tier_suggestion`).

## 2. What the judge adds, corrected

**Correction (after external review, verified):** this section originally claimed the judge caught a
Cyrillic `с` in `%с` that the deterministic verifier passed. That was wrong. `verifySlots()` reports
`missing %s` for `index-translate-35b/ak` rows 10, 11 **and** 15. The verifier catches all three; the
judge adds the *diagnosis* (which character was substituted), not the detection.

| row | source | translation | verifier | judge |
| --- | --- | --- | --- | --- |
| 10 | `Welcome back, %s!` | `%1$s-ың, кайт!` | `missing %s` | `%s` replaced by `%1$s` |
| 11 | `Uploaded by %s • %d views` | `%с-тэн татав • %d үзэлт` | `missing %s` | Cyrillic `с`, not Latin `s` |
| 15 | `Last updated %s ago` | `%с размэты назад` | `missing %s` | same substitution |

What survives, and what does not:

- **Survives:** the judge is accurate about wrong language. `index-translate-35b/aa` (Afar) really does
  contain Zulu (`Hlela izitshintsho`), Serbian (`Aktiviraj notifikacije`), Georgian, and English left as
  `In stock` / `Offline`. The judge reported exactly that, per row, with reasons.
- **Survives:** it names the mechanism of a format break, which is what a human needs to fix it.
- **Does not survive:** "the judge is better than our verifier at detection". It is not; it is better at
  explanation. The verifier's `missing` is less informative, not less correct.

**Correction (verified): defect totals double-count rows.** `applyDefectPolicy` deduplicates on
`` `${d.row}:${d.severity}` `` (`.pi/scripts/lib/judge.js:391`), so one row reported by the judge as
`critical` and by the verifier as `major` counts twice. 64 rows are affected across 52 cells:
major 952 → **892**, minor 605 → **601**, critical unchanged at 2,581. German row 24 is the example.

**New finding (verified): the judge is not temperature-controlled.** `lib/judge.js` spawns `pi` with
`--model` and `--thinking` only; `pi` has no `--temperature` flag (`.pi/scripts/lib/judge.js:109-111`,
`pi --help`). The `temperature` in the queue and the manifest is a *translation* option. Every verdict we
have therefore ran at the provider default, and the "temperature 0 comparability contract" is not in
force for judging. Anything that treats the 128 verdicts as reproducible needs a repeat measurement, not
an assertion.

## 3. The verdict distribution is not usable as a ranking

| statistic | value |
| --- | --- |
| cells knocked out | **115 / 128** |
| critical / major / minor defects | 2,581 / 952 / 605 |
| defects per cell (min / median / p90 / max) | 8 / **37** / 45 / 46 |
| final tiers | NOT_RECOMMENDED 115, GOOD 9, EXCELLENT 3, ACCEPTABLE 1 |
| tiers **before** knockout | NOT_RECOMMENDED 65, GOOD 45, ACCEPTABLE 15, EXCELLENT 3 |
| overall_score p25 / median / p75 | 4.83 / 6.80 / 8.75 |

The distribution under the policy is real and wide; the policy flattens it. With
`critical_defect_threshold: 1`, a single critical row — and a wrong-language row is always critical —
turns any cell into NOT_RECOMMENDED. So `tier` says nothing about quality today. `overall_score` does.

## 4. Two different problems hide behind "37 defects per cell"

**(a) Whole-cell wrong language — a translation problem, not a judge problem.**

| language | rows flagged wrong-language / untranslated | score | language_confidence |
| --- | --- | --- | --- |
| aa (Afar) | **44 / 44** | 4.68 | 3 |
| ab (Abkhaz) | 44 / 44 | 3.55 | 4 |
| av (Avar) | 44 / 44 | 3.76 | 4 |
| ce (Chechen) | 44 / 44 | 3.50 | 4 |
| bjn-Arab | 44 / 44 | 4.85 | 4 |
| br (Breton) | 44 / 44 | 4.88 | 5 |
| ar, be, bg, cnr-Cyrl, de | 0 | 8.6–9.4 | 8–9 |

Only **7 of 39** judged languages have zero language defects. When *every* row is flagged, the cell was
translated into the wrong language wholesale — a translation-side failure that a deterministic detector
could find for free, without a judge call.

**(b) Our own analytics mislabel 41 % of markup defects.**

`kindClass()` classifies from `kind` **and** `note`. A note like *"the bold tags are preserved, but the
legal notice is not in Akan"* therefore becomes `placeholder_or_markup`, although the defect's `kind` is
"wrong language". 249 of 603 `placeholder_or_markup` defects (41 %) are this artefact. Consequence:
"which model breaks format tokens" is not answerable, and the judge looks far stricter than the verifier
(427 judge-only markup rows vs 12 verifier-only).

## 5. The confidence answers are the most useful thing in the verdict

- `language_confidence`: min 3, median 6, max 9 — the judge says plainly that its grasp of these
  languages is moderate, and does so precisely for the languages where the corpus is bad.
- `evaluation_confidence`: min 7, median 9, max 10 — it is sure of its own reading.

That pairing ("sure of my verdict, unsure of the language") is the signal a reader needs, and it is
already stored per verdict, never folded into a score.

## 6. What I would improve, before asking anyone else

Ordered by evidence, cheapest first.

1. **Fix `kindClass()` to read `kind` first** and use `note` only when `kind` is empty. De-pollutes 249
   defects and makes per-class statistics meaningful. No judge call, no prompt change.
2. **Stop paying the judge to discover "the whole cell is in the wrong language."** A script-range +
   stopword detector per row is deterministic and free. If >80 % of rows are in the wrong script for the
   tag, the verdict is known before any call: `wrong_language` with the detected language. Keep the judge
   for the cells that survive that gate.
3. **Give the judge the expected script and the detected script per row** in the prompt. It currently
   infers "Afar" from a name and a directive; telling it "expected Latin script, detected Cyrillic" turns
   a judgement into a confirmation and should raise agreement between judges.
4. **Report `overall_score` and the knockout separately** in every aggregate. The tier is a policy
   output, not a measurement; a 9.2 that lost one critical row must not read the same as a 3.2.
5. **Per-row verdicts, not per-cell prose.** Ask for a compact machine-readable row list
   (`row`, `verdict: ok|bad`, `reason_code`) in addition to the narrative; the narrative is what made
   this analysis manual.
6. **Calibrate severity, not just count it.** The judge calls a wrong-language row `critical` (right) and
   a clunky greeting `major`; the weighting between them is ours. Consider severity by row class
   (format/placeholder rows vs prose) instead of one threshold for everything.
7. **Measure self-consistency before trusting any comparison.** Re-judge 10 cells a second time at
   temperature 0 and count agreement on score band and defect classes. Costs 10 calls; tells us the noise
   floor of every later A/B.
8. **Two-pass judging for bad languages**: pass 1 asks only "which rows are not in <language>, and what
   language are they?" with a short output budget; pass 2 scores only rows in the right language. Cheaper
   per cell and far less noise in the score.
9. **Use the steering we already have, and measure it.** `suppliedDirective` exists per language and is
   currently passed through; A/B on a fixed 10-language subset (5 with a directive, 5 without) measures
   whether steering moves the score at all.
10. **Disagreement mining instead of spot checks.** Whenever the judge and a deterministic signal
    disagree (slot verifier, script detector, length ratio), store the pair. Those 12 verifier-only rows
    and the 427 judge-only ones are the highest-value review queue we have, and we already have them.
11. **Weight aggregates by `evaluation_confidence`** instead of treating a 7 and a 10 as equal evidence.
12. **Keep the judge's reasoning short.** The narrative is useful for humans and expensive in tokens;
    the row list plus a one-line rationale per defect class would cut cost without losing signal.

## 7. Open questions for a reviewer

- Are 2–3 and 8 worth the prompt churn before the remaining 782 cells, or after?
- Is a per-row `bad_reason` vocabulary worth standardising now, given 128 verdicts already exist in the
  old shape?
- Is `critical_defect_threshold: 1` right for a corpus this broken, or should the tier be a band on
  `overall_score` with knockouts reported separately?
- Which of these changes require re-judging the existing 128, and which are additive?

## 8. External review (Kimi K3.1 Pro, medium) — and what I accept

The review's headline is **do not spend the remaining 782 cells on the current prompt**: it measures a
long complaint list, not a routing decision. Its two corrections to this report are confirmed above.

**Accepted without argument**

- Kill `evaluation_confidence` as a weight (my #11 was wrong: a self-report near the ceiling cannot be
  evidence, and it is most confident exactly where it may be wrong).
- Do not make two paid passes or score only survivors (#8 as I wrote it would hide bad rows and inflate
  quality). One call, with whole-cell language triage and a compact `language_failure` early exit.
- A script gate must never claim a *language* (#2): Afar versus Zulu is a script *and* lexicon question.
  Emit `script_gate_failed`, keep the cell in the denominator.
- Rank by disjoint row counts (`C/M/m/U`, `usable = 44 − C − M − U`) and keep "one critical row" as a
  shipping veto, not a score. Its one-line format is better than ours:
  `tg27/de | veto=YES | usable=40/44 (90.9%) | C/M/m/U=1/3/4/0 | wrong-lang=0 | deterministic-format=1 | Lconf=9`
- Remove the model name and the shipped directive from the judge input: both leak the evaluation arm and
  let the judge grade compliance with a directive instead of translation quality.
- `uncertain` as a row status, and no scoring of survivors.
- Mine agreements as well as disagreements when auditing.

**Rejected, with reasons**

- Nothing outright. The one thing I would not do is skip human labels: its own acceptance criteria
  (critical recall ≥ 95 % lower bound, false-critical ≤ 2 %) are unfalsifiable without them.

**Its plan, with my cost reading**

| step | calls | invalidates the 128? |
| --- | --- | --- |
| free correctness pass: kindClass, per-row highest severity, verifier gaps, harness-computed scores | 0 | no |
| blinded human pilot on the *existing* 128 verdicts | 0 | no |
| v3 prompt + 42-call stop/go pilot (32 real cells, 4 canaries, 6 repeats) | 42 | yes for pooling, no for history |
| full v3 dataset incl. the 80 QC calls | 928 | — |
| optional paired steering A/B (6 languages × 2 families × 2 arms) | 24 | — |

The single most urgent item is not in either list: **we cannot claim temperature 0 for judging today.**
Either we find a way to pin it through the provider, or every comparison of judge versions must carry a
repeat-noise measurement. That decision comes before any new prompt is written.
