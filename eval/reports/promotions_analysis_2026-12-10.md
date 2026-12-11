# Promotions analysis — 2026-12-10

What the two `sev-v2` promotions actually did, row by row, and whether the improvement is the one a user would feel.
No judge calls. Evidence: `eval/runs/steering-ms{8,15}-*/{translations,verdicts_v3}`, engine
`.pi/scripts/analyse_promotions.js`, data `eval/reports/promotions_analysis_2026-12-10.json`.

## Headline

**One promotion survives, one does not.** `tt-Latn` is a real improvement delivered in the right script. `lif-Limb`
is a real *language* improvement delivered in the **wrong script**, and the judge could not see it — its
`SCRIPT_RANGES` contains no U+19xx block at all.

| cell | harm drop | script delivered | tag says | compliant? | verdict now |
|---|---|---|---|---|---|
| `tt-Latn`/12b/T1b | 3466 → 1454 | Latin 43/44 | Latin | **yes** | would-certify-if-confirmed |
| `lif-Limb`/12b/T1b | 3617 → 412 | **Devanagari 36/44** | Limbu | **no (13.6 %)** | rejected-for-noncompliance |

## `tt-Latn` — real

```
A0   harm 3466  H [34, 6, 2, 0, 2]   Latin 24 / Cyrillic 20   wrong_language 30, meaning 24
T1b  harm 1454  H [13,13, 5, 9, 4]   Latin 43 / Cyrillic  1   meaning 26, other 16, grammar 8
```

- 21 of 34 unreadable rows became readable; rank ≤ 1 rows fell 40 → 26, so the structure guard holds.
- Meaning rows rose 6 → 13, and `other` appears 16 times. Under the operator order that is still a large net win
  (100 per unreadable row against 10 per meaning row), but it is not a clean win: the arm converts
  "wrong language" into "right language with some meaning and formatting defects". The confirmation round should
  report the meaning count, not only the harm drop.
- `T1c` (44/44 Latin, fully compliant) scores harm 1644 vs `T1b`'s 1454. If a stricter script requirement is ever
  imposed, `T1c` is the cell that survives it.

## `lif-Limb` — not real for this tag

```
A0   harm 3617  H [36, 1, 2, 1, 4]   Devanagari 32, Latin 6, Limbu 4     wrong_language 31
T1b  harm  412  H [ 4, 0, 3, 3,34]   Devanagari 36, Limbu 6, Latin 2     wrong_language 2
```

The baseline wrote **Nepali** (`[[यसलाई]] खारेज गर।` — "cancel this"), judged `wrong_language` 31 times. The arm wrote
Limbu words **in Devanagari** (`सिम्बु न्नाहेउ.`), which the judge accepted because Devanagari is a script it can name
and Nepali/Limbu share that script.

But the directive it was running under says, in its own words, *"Translate into natural standard Limbu in Limbu script
… Use Limbu letters throughout."* The arm delivered Limbu script in **6 of 44 rows**. The 3205-point harm drop is
"wrong language → right language", with the writing system unchanged.

Why nobody saw it: `lib/judge_v3.js` `SCRIPT_RANGES` has no range for U+1900–U+194F. `lif` is flagged
`detectorGap: true` in `script_profiles.json`. The instrument cannot report a script it cannot name, so the row is
judged on language only.

Why the old rule would have caught it: the ladder refused it on `dualBound` and `abstention`. That refusal was lucky
rather than principled — those gates measure something else — but the ladder did not promote it and `sev-v2` did.

## What changed in the rule because of this analysis

A fifth verdict, `rejected-for-noncompliance`: for an explicit-script tag, the delivered text must be in the tag's
script for more than half of its rows. Read from the translations, not from the verdict — no judge call, no instrument
change. Rule sha is now `4de5d9e87a214d9d…`; revisions r2–r4 are listed inside the rule file.

Re-scored corpus after the gate: **1** `would-certify-if-confirmed` (`tt-Latn`), **1** `rejected-for-noncompliance`
(`lif-Limb`), 51 inconclusive, 61 no-worthwhile-benefit, 38 rejected-for-harm.

## Consequence for the blind check — the earlier claim is withdrawn

One hour ago I reported that `sev-v2` "generalises", because it promoted `lif-Limb`, a configuration never examined by
hand. That promotion does not survive the compliance gate. Corrected statement:

> **Blind generalisation is not demonstrated on this corpus.** Zero blind configurations clear both endpoints *and*
> script compliance. This is not proof that the rule was hindsight-fitted — it is an absence of evidence — but the rule
> may not be called validated, and any report that says otherwise is quoting a promotion that a five-minute read of the
> delivered text destroys.

That is the useful outcome of this analysis, and it is a better one than the tidier table.

## Corpus-wide, in one line

Of 144 configurations with stored translations, **56** deliver the tag's named script in fewer than half their rows.
Most are bare tags where a second script is legitimate (`sr` Latin, `ku` Latin) and are not defects; the explicit-script
tags among them are, and `lif-Limb` is one. Script fidelity is currently a *measurement* nobody was taking, not a
property the corpus has.

## Recommendation

1. **Confirm `tt-Latn` only** if you want to spend. It is the single cell with a compliant script, a large drop and a
   clean structure profile.
2. **Do not confirm `lif-Limb` under this tag.** Either measure `lif-Deva` (which is what 12b actually produces, and
   whose `ms15` attempt failed as "no usable attempt"), or fix the instrument with a U+19xx range — which is a new
   instrument sha and therefore a re-judge of the affected cells, not an edit.
3. Keep the compliance gate. It cost nothing, it caught the one cell that would have wasted a confirmation round, and
   it is the only check in the pipeline that can see a script the judge cannot.
