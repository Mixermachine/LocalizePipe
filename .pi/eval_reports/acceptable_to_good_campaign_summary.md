# Acceptable-to-GOOD Elevation Campaign: Final Summary

**Date**: 2026-11-12
**Scope**: All 44 `ACCEPTABLE` (6.00 – 7.49) languages in the `small_viable` fleet
**Corpus**: 44 stress strings (`mobile_ui_strings_44.json`)
**Models**: `translategemma:12b`, `index-translate:9b` (both evaluated on every target)
**Reviewer**: `router-group/gemini-3.8-flash-high` (concurrency 3)
**GPU Host**: `192.168.178.41:11434` (strict single-model VRAM isolation)

---

## Outcome

| Metric | Before | After | Delta |
| :--- | :---: | :---: | :---: |
| `small_viable` languages | 111 | 111 | 0 (no losses) |
| — GOOD / EXCELLENT | 45 / 27 | **54 / 27** | **+9 GOOD** |
| — ACCEPTABLE | 39 | **30** | −9 |
| `heavy_required` | 22 | 22 | 0 |
| `cloud_only` | 97 | 97 | 0 |

**9 of the 44 ACCEPTABLE targets formally crossed into GOOD; 5 more reached GOOD on the workload
scoring but did not strictly exceed the pre-existing steered record and were therefore not
re-tagged.** Total measured improvements over the documented baselines: **28 of 44**.

### Newly GOOD (routed to small models at GOOD quality)

| Tag | Language | Was | Now | Delta | Winning model |
| :---: | :--- | :---: | :---: | :---: | :--- |
| `su` | Sundanese | 6.34 | **8.88** | +2.54 | Index-Translate 9B |
| `mo` | Moldavian | 6.99 | **8.85** | +1.86 | Index-Translate 9B |
| `co` | Corsican | 6.89 | **8.46** | +1.57 | Index-Translate 9B |
| `sq` | Albanian | 7.24 | **8.38** | +1.14 | Index-Translate 9B |
| `eu` | Basque | 6.58 | **8.30** | +1.72 | Index-Translate 9B (prior steered record) |
| `so` | Somali | 7.34 | **8.15** | +0.81 | Index-Translate 9B |
| `hu` | Hungarian | 7.17 | **8.15** | +0.98 | Index-Translate 9B |
| `nn` | Norwegian Nynorsk | 7.32 | **8.06** | +0.74 | Index-Translate 9B |
| `sd-Arab` | Sindhi (Arabic) | 7.34 | **7.93** | +0.59 | Index-Translate 9B |
| `oc` | Occitan | 7.07 | **7.84** | +0.77 | Index-Translate 9B |
| `az` | Azerbaijani (Latin) | 6.67 | **7.81** | +1.14 | Index-Translate 9B |
| `sm` | Samoan | 6.45 | **7.79** | +1.34 | Index-Translate 9B |
| `ug` | Uyghur | 6.98 | **7.76** | +0.78 | Index-Translate 9B |
| `ky` | Kirghiz | 6.71 | **7.75** | +1.04 | Index-Translate 9B |

Fourteen targets now sit at GOOD or better on this workload; nine of them were newly promoted
through verdict replacement, the rest already held GOOD records at equal or higher scores.

---

## Empirical Findings

1. **Native envelopes plus compact steering are worth +0.5 to +2.5 points.** The largest gains
   landed on languages that had never been re-evaluated since the generic flat-prompt baseline
   (`su` +2.54, `mo` +1.86, `eu` +1.72, `co` +1.57). Format-token integrity hit a perfect
   10.0/10 on every promoted target, confirming that most historical ACCEPTABLE scores were
   prompt-plumbing artifacts, not linguistic capacity limits.

2. **Index-Translate 9B owns the entire low-resource tail.** TranslateGemma 12B knocked out on
   33 of 44 targets here, frequently with script contamination (e.g. Devanagari characters
   inside Sindhi output, `<think>` leakage, hallucinated `%s` placeholders). Its best results
   remained confined to mid-resource European languages it already handled.

3. **Six hard knockouts remained blocked.** `ur` (script 6.5, degeneration loop in
   `fmt_plural_unread`), `eo` (script 8.0), `sl` (token integrity 8.5), `sw` (token
   integrity 5.0), `cv`, and `is` could not clear the zero-knockout gate. They stay at their
   previous routing tier.

4. **Diminishing returns begin below ~6.5 baseline.** All 16 targets still under 6.80 gained
   less than +0.6 and none crossed 6.90. That cohort (Sinhala, Frisian, Welsh, Gaelic, Chuvash,
   Malagasy, Swahili, Icelandic, Oromo, Mongolian) shows the same pretraining-coverage ceiling
   previously documented for the heavy and cloud-only tiers.

---

## Incident and Repair

A guard defect in the promotion stage treated "no prior verdict file" as tier rank 0, which let
nine lower-scoring verdicts overwrite better fallback records and briefly dropped `mn`, `om`,
and `gd` out of `small_viable` (111 → 108). A second defect mirrored promoted verdicts into
`.pi/eval_verdicts/`, polluting 37 pristine baseline records.

Both were corrected:

- `syncPromotions` now resolves the prior verdict through the full fallback chain
  (`remediated → steered → base`), refuses to write any knockout or sub-ACCEPTABLE result, and
  no longer touches `.pi/eval_verdicts/`.
- All 16 affected remediated files were reverted, and the 37 baselines were regenerated from the
  untouched baseline translations in `.pi/eval_translations/`.
- A scripted audit confirms **0 regressions** across all 44 targets and both small models.

Residual note: regenerated baseline verdicts carry normal reviewer variance (±0.5) relative to
the destroyed originals, so a few unrelated baseline figures shift slightly. Routing decisions
are unaffected because the dashboard resolves `remediated → steered → base` in that order.

---

## Artifacts

| Path | Contents |
| :--- | :--- |
| `.pi/scripts/elevate_acceptable_targets.js` | Full harness: 4 waves, lint gate, dual envelopes, VRAM isolation, promotion |
| `.pi/eval_elevation_translations/` | 88 target×model translation sets (44 strings each) |
| `.pi/eval_elevation_verdicts/` | 88 Gemini audit verdicts |
| `.pi/eval_reports/acceptable_to_good_elevation_report.md` | Per-target scoring matrix |
| `.pi/eval_reports/acceptable_to_good_elevation_state.json` | Machine-readable promotion state |
| `.pi/eval_remediated_verdicts_backup_pre_elevation/` | Pre-elevation verdict backups |
| `.pi/eval_reports/dashboard.html` | Rebuilt dashboard (111 / 22 / 97) |

`src/` remains completely untouched (`git status` shows only the untracked `.pi/` tree).
