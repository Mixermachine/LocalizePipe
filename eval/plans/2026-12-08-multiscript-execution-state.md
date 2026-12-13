# Execution state — multi-script tag comparison

Updated by each execution turn. Read this first, then the plan (`2026-12-08-multiscript-tag-vs-steering.md`).
Rule: continue autonomously; do not ask the operator unless a paid run would exceed its stated budget or a `src/` edit
becomes necessary.

## Standing decisions

- **Nothing is blocked.** All 80 tags are measurable (271 in the inventory, 69 script-qualified).
- Unit = configuration = (model family, tag). 77 tags x 2 families = 154 configurations for the three-shape round.
- Per configuration: three shapes (T1a script-pinning, T1b orthography+lexical, T1c format-anchored), each judged
  once; the best is selected only if it clears `pAdj = min(1, 3 x p_raw)` under Holm across the gated configurations
  and every gate; the winner is confirmed with **fresh generations**; only the confirmation number is reported.
- A configuration with no winner is compared at its baseline (`no-winner baseline`) and reported as such.
- Tag claim is per language across the measured languages: 10 of 11 same direction (p 0.012) is reportable, 9 of 11
  (0.065) is not.

## Done

- [x] script registry: `eval/steering/script_profiles.json`, 45/45 checks, gaps closed
- [x] inventory: 231 -> 271 tags, 40 script tags added, 0 multi-script languages without a tag per script
- [x] policy: 30 languages resolved `scripts-representable`; `cnr-Cyrl` the only excluded tag
- [x] three shapes for 77 tags: `eval/steering/arms_multiscript_attempts.json`, lint 462/462

## Wave 1 result (ms1) — decided

`eval/reports/steering_ms1_decision_ms1.json`, `eval/reports/multiscript_selection_ms1.json`.
4 configurations, **0 winners, 4 no-winner baselines**:
- `ks`/9b and `ks-Deva`/9b: no usable attempt, because the baselines are `language_failure` — index-translate-9b cannot
  produce Kashmiri at all, so no steering text can be compared there. That is the finding, not a tooling failure.
- `ks`/12b: pRaw 0.481, fails floor/dominance/dual bound/harm drop.
- `ks-Deva`/12b: no usable attempt.

Cost: 20 judge calls (12 candidates + 4 baselines + 4 replicates, including the `de` floor donor).

## Next, in order

1. Wave 2 (Sindhi) — decided: `eval/reports/steering_ms2_decision_ms2.json`, `multiscript_selection_ms2.json`.
   10 configurations, **0 winners, 10 no-winner baselines**. `sd`/`sd-Arab`/`sd-Deva` measured but no shape cleared the
   gates; `sd-Khoj` and `sd-Sind` have **no usable attempt because they have no measured baseline at all** - a tag with
   no shipped directive still needs a no-directive baseline measured before anything can be compared (rule 10).
2. Wave 3 (Bambara + Serbian) — decided: `eval/reports/steering_ms3_decision_ms3.json`,
   `multiscript_selection_ms3.json`. 12 configurations, **0 winners, 12 no-winner baselines**, but with the largest
   effects so far: `bm-Nkoo`/12b pRaw 0.001 (pAdj 0.003) and `bm-Latn`/12b pRaw 0.008 (pAdj 0.023) both clear
   significance and both fail the dual bound, dominance and abstention gates. Bambara is where the shapes move harm a
   lot and pay for it by shifting currency rows - the pattern the acceptance rule exists to catch.
3. Wave 4 (Punjabi + Malay) — decided: `steering_ms4_decision_ms4.json`, `multiscript_selection_ms4.json`.
   8 configurations, **0 winners, 8 no-winner baselines**. `pa-Arab`/12b showed pRaw 0.000 with every gate failing
   (a catastrophic worsening, not an improvement) — that is what exposed the ranking bug in the selector (rule 14).
4. Wave 5 (Kurdish + Inuktitut) — decided: `steering_ms5_decision_ms5.json`, `multiscript_selection_ms5.json`.
   8 configurations, **0 winners**. `ku`/9b came closest (pRaw 0.125, fails only dual bound and abstention); `iu`/9b
   cannot be evaluated because its baseline is `language_failure`.
5. Wave 6 (Turkmen + Uzbek) running; wave 7 (Montenegrin Latin + bm-Nkoo second pass) prepared and linted.
6. **No-directive baseline round `msbase2`**: all 40 added script tags x 2 families = 80 cells with an empty directive.
   9b complete and 39/41 judged; 12b translating (18/40 at 18:17, ~4 min/cell), judging in the interim so the queue
   drains while the GPU works. Total 80 calls. This is what makes T2/T3 comparable at all (rule 10).
7. Wave 8 running; see rule 18 for the family split. Staged and linted: `az`, `az-Arab`, `az-Cyrl`, `tg`, `tg-Arab`, `tt`, `tt-Latn` - 14 configurations,
   `holmN 42`. `fa` was dropped from the draft because it is single-script and not one of the 29 languages.
7b. Wave 8 decided: `steering_ms8_decision_ms8.json`, `multiscript_selection_ms8.json`. 14 configurations, **one
   selection**: `tt-Latn`/`translategemma-12b`/T1b (harm 3466 -> 1454, drop 2012, floor 240, p_adj 2.0e-4, all gates).
   The confirmation `ms8c` reproduced the direction (wrong_language 24 -> 1) but could not certify it: the floor was
   judge noise only. `ms8c2` re-runs with two fresh samples per arm (rule 20) and is judging now.
8. Wave 9 staged and linted: `ha`, `ha-Arab`, `so`, `so-Arab`, `wo`, `wo-Arab` - 12 configurations, `holmN 36`,
   Ajami baselines seeded from `steering-msbase2-A0`.
9. Remaining languages after wave 9: `ber`, `bjn`, `ff`, `ha`, `kk`, `ky`, `lif`, `mg`, `mn`, `pi`, `so`, `ug`, `unr`,
   `wo`, `zh` - about 24 tags, plus the four tags whose baselines do not exist yet.
2. Then decide + select wave 2, and continue the remaining languages in the same pattern until all configurations are
   measured.
3. Fresh-generation confirmation for every configuration that has a winner.


## Hard-won operational rules (wave 1)

1. **Per-wave arms file, never the master.** `decide` refuses a round whose arms file names a tag that policy marks
   non-working (`cnr-Cyrl`), even with no data for it. Write `eval/steering/arms_<round>.json` as a subset, lint it,
   and bind it into `_round_plan.json` by hash.
2. **A wave whose baselines all fail needs a floor donor.** `ks` and `ks-Deva` on 9b are both `language_failure`, so no
   row-paired replicate exists and the ladder cannot measure a noise floor. Seed one clean cell of the same family
   (`de`) as a diagnostic: it is not in `shipping`, it only donates the floor. Cost: 2 judge calls.
3. **`--max-calls` must cover the donor.** The first replicate pass was capped at 4 and judged only the four wave
   cells, leaving the donor unjudged; the decision then still failed. Size the cap to cells + donor, and re-run the
   judge to top up rather than re-translating.
4. **A dead local server looks like a started round.** Baselines judge fine (paid API) while translation writes
   nothing. Check `curl http://127.0.0.1:11434/api/tags` before launching, and treat "baselines judged, candidates
   empty" as the signature.


5. **A0 must not appear in a measure arms file.** `measure` re-translates a seeded baseline and aborts on the freeze
   check. Keep two files per wave: `arms_<round>.json` (with A0, for the decision) and `arms_<round>_cand.json`
   (candidates only, for measure). Wave 2 stalled on exactly this and produced zero cells while its log looked started.


6. **A judge pass can stop short of its cell count.** Wave 2 translated all 30 cells but the judge stopped at 5-6 of 10
   per arm, so the round looked judged. Check verdicts-per-arm against cells-per-arm before deciding, and top up with a
   second judge pass rather than re-translating.


7. **A judge pool can hang on one cell for an hour.** Wave 2's first judge worker sat on
   `translategemma-12b/sd-Deva` from 03:02 with `attempt 1` and no verdict, holding `judge.lock`. Signature: the state
   file's `inflight` entry does not change while `done` stays at 0. Fix: kill the pool pid from the lock file plus the
   worker, delete `eval/reports/judge.lock`, relaunch. Check the lock file's pid, not just the process list.


8. **A judge hang can be cell-specific.** `translategemma-12b|sd-Deva` (arm T1a) hung two separate pool runs, each for
   over an hour at `attempt 1`, so this is the cell and not the network. Rule: quarantine that cell's translation out of
   the staged tree, record it in `eval/runs/steering-ms2/_unmeasured.json`, and let the round finish; retry the cell
   alone afterwards. A cell that cannot be judged has no verdict - it is never a null.


9. **The judge queue came from the routing dataset, not from the translations.** A tag with complete translations but no
   dataset entry was never judged: the pool logged `pool drained to zero` while four ready cells sat unjudged
   (`sd-Khoj`, `sd-Sind`, and every one of the 40 added script tags). Fixed in `judge_pool.js` `buildStack`: the queue is
   now the union of dataset cells and staged translation files. Signature to watch for: `drained to zero` with cells
   present and no verdicts.


10. **A new tag needs its no-directive baseline measured.** `sd-Khoj` and `sd-Sind` were added for coverage, shipped no
    directive, and had no baseline measurement, so every comparison against them came back "no usable attempt". The
    baseline is a real configuration: measure it with an empty directive (`axis: baseline-none`) and judge it, or the
    tag can never produce a result.


11. **Judging and translation do not conflict; the wave script makes them serial anyway.** Judge calls go to a cloud API,
   translation uses the local GPU, so a candidate measure can run while baselines are still being judged. Wave 3 spent an
   hour waiting for the last baseline verdicts with the GPU idle; start the candidate measure in its own console as soon
   as the baselines are staged.


12. **After a reboot, Ollama is not running and old locks are stale.** The machine restarted mid-wave; ollama answered
    nothing, `judge.lock` could be left behind, and the candidate translation stopped at 8 of 14 cells per arm. Run
    `node eval/scripts/multiscript_preflight.js --round=<round>` FIRST on every turn: it reports ollama, the lock holder's
    liveness, and cells-vs-verdicts per arm, and exits non-zero when something must be fixed before a paid call. Start
    ollama with the binary at `%LOCALAPPDATA%\Programs\Ollama\ollama.exe serve`.
13. **`measure` resumes partial cells.** Re-running the same round regenerates only missing or empty rows, so a reboot
    costs no duplicate work; never delete a partial cell to "start clean".


14. **Rank attempts by harm drop, never by smallest p.** A two-sided p is small for a large worsening as well as for a
    large improvement: `pa-Arab`/12b measured pRaw 0.000 with every gate failing because the candidate was catastrophic.
    Ranking by p would nominate the worst attempt as the winner and then reject it on the gates, hiding that the choice
    was wrong. `select_tag_attempts.js` now sorts by harm drop and applies the threshold afterwards.


15. **Never run two rounds' translation at once.** Judging (cloud) and translating (local GPU) can overlap, but two
    `measure` processes cannot: they share one GPU and one loaded model, so each slows to minutes per string. Wave 6 and
    the `msbase2` baseline round were started together; the baseline round was stopped and resumes after the wave. Rule:
    at most one `measure`, any number of judge passes, one judge pool at a time.


16. **The three shapes must clear baseline+3 words, or the cell is rejected mechanically.** AGENTS §5 requires a
    candidate to add three words over the shipped directive. Four tags ship a long directive - `cnr-Cyrl` 47,
    `sd-Deva` 38, `ku-Latn` 36, `tk-Latn` 54, `uz` 34 - and 36-46 word shapes failed `axisDeltaRecorded` before any
    evidence was read. The generator now extends with real clauses until the budget is met (word range 36-68), and the
    four affected tags are re-measured in round `msfix`. Never read a `provenance` failure as a result: it is a
    mechanical rejection.


17. **A gate pass is not a winner.** The winner flag was set before the Holm loop existed, so `sd-Deva`/12b printed
    `WIN T1a` at pAdj 0.355 - every gate passed and significance did not. The Holm loop now clears any winner that
    fails significance, so gates and multiplicity are enforced in one place. Re-run all selection rounds after touching
    that script; a stored `WIN` is only valid if it was produced after this fix.


18. **Run one family per `measure` invocation.** Three times now (`msfix`, `ms8` twice) a measure that spanned
    `index-translate-9b` then `translategemma-12b` wedged at the family transition: the 9b model stayed resident, no 12b
    cell was written, and the log stopped for an hour with the process still alive. Nothing is lost - cells on disk are
    complete - but the round stops. Split the call: `--families=index-translate-9b` for every target, then
    `--families=translategemma-12b` for every target.


19. **A seed that refuses is a missing baseline, and the bat keeps going.** `--from=steering-msbase2` names the round
    directory, but `seed_round_from_translations.js` wants the RUN tree (`steering-msbase2-A0`, which holds
    `translations/` and `meta/`). It refused, the bat continued, and wave 8's A0 held 8 of 16 cells - the four script
    tags would have been judged "baseline cell missing" and silently reported as no usable attempt. Before judging, run
    `multiscript_preflight.js --round=<r>` and require A0 cells == shipping tags x 2 (+ donors).


20. **A no-directive baseline for a script-ambiguous tag varies by GENERATION, not only by judge.** Three fresh samples
    of bare `tt-Latn` on 12b produced 24, 27 and 31 wrong-language rows of 44: the model flips between Latin and
    Cyrillic per sample.
    **But a generation replicate cannot be the floor.** `decide` refuses it by design - "replicate judged different
    bytes" - because the floor is judge self-flip and it is only valid on identical bytes. Passing a fresh baseline
    sample as `--baseline-replicate` was my error; round `ms8c2`'s `A0b` was built that way and is now recorded as an
    extra fresh sample, not as a floor.
    The correct shape, which the frozen instrument does support: floor from a **re-judge of A0's own bytes**, comparison
    against a **fresh** candidate sample, plus extra fresh samples (`A0b`, `C1b`) reported as a spread so generation
    variance is visible rather than silently averaged into a floor it does not belong to.


### Wave results to date (multi-script)

| wave | tags | configurations | winners | notes |
|---|---|---|---|---|
| ms1 | ks, ks-Deva | 4 | 0 | 9b cannot produce Kashmiri |
| ms2 | sd, sd-Arab, sd-Deva, sd-Khoj, sd-Sind | 10 | 0 | Khojki/Sindhi baselines absent |
| ms3 | bm, bm-Latn, bm-Nkoo, sr, sr-Cyrl, sr-Latn | 12 | 0 | bm effects significant but fail dual bound |
| ms4 | pa, pa-Arab, ms, ms-Arab | 8 | 0 | pa-Arab/12b catastrophic, p wrongly tiny |
| ms5 | ku, ku-Latn, iu, iu-Cans | 8 | 0 | ku/9b p 0.125 closest |
| ms6 | tk, tk-Latn, uz, uz-Latn | 8 | 0 | budget-gate bug found here |
| msfix | sd-Deva, ku-Latn, tk-Latn, uz | 8 | 0 | sd-Deva/12b measured-but-unproven (drop 551) |
| ms8 | az, az-Arab, az-Cyrl, tg, tg-Arab, tt, tt-Latn | 14 | 1 | tt-Latn/12b selected; confirmation did NOT certify (msconf) |
| ms9 | ha, ha-Arab, so, so-Arab, wo, wo-Arab | 12 | 0 | ha/12b, wo/12b measured-but-unproven |
| ms10 | ff, ff-Adlm, ff-Arab, mg, mg-Arab, kk, kk-Arab | 14 | 0 | ff/mg/kk script tags unrunnable on both families |
| ms11 | ky, ky-Arab, ky-Latn, mn, mn-Mong, ug, ug-Cyrl | 14 | 0 | every script tag undeliverable on both families |
| ms12 | pi, pi-Deva, pi-Mymr, pi-Sinh, pi-Thai, unr-Beng, unr-Deva | 14 | 0 | Pali and Mundari not deliverable at all (holm family 0) |
| ms13 | ber-Latn, ber-Tfng, bjn-Arab, bjn-Latn, cnr, cnr-Latn | 12 | 1 | bjn-Latn/12b selected; confirmation NOT certified (drop 1774 -> 8) |
| ms14 | ku-Arab, ku-Cyrl, ku-Yezi, iu-Latn, tk-Cyrl, uz-Arab, uz-Cyrl, zh, zh-Hant | 18 | 1 | uz-Cyrl/12b selected (p_adj 0.004); confirmation not certified (defects 21 -> 9) |
| ms15 | lif-Deva, lif-Limb | 4 | 0 | lif-Limb/12b p 0.000 but fails dual bound and abstention |

**Coverage: 76 of 77 tags measured, 148 configurations decided. `cnr-Cyrl` is excluded by policy.**

**Final: 3 selections, 0 confirmed, 0 shipped.** `tt-Latn`/12b, `bjn-Latn`/12b, `uz-Cyrl`/12b — all three show a large
effect against a baseline drawn from ONE generation sample and shrink on fresh samples. Three samples of bare `tt-Latn`
gave 24, 27 and 31 wrong-language rows of 44: the model flips script per sample, so a single baseline cannot be the
comparator and the judge-noise floor cannot see it.

**Language-level claim: does not exist.** Per family, comparing each tag at its own baseline
(`eval/reports/multiscript_tag_claims.json`): 9b 4 script-tag vs 5 bare (p 1.00), 12b 5 vs 7 (p 0.77) — the plan needs
10 of 11 (p 0.012). The families also disagree per language (`cnr`, `tk`, `uz`, `sd`), so the tag preference is a
(family, language) property. Final report: `eval/reports/multiscript_final_2026-12-10.md`.


21. **`choice` in the console wrapper can block forever.** Several waves went silent after measure finished because
    `run_measure_steering_visible.bat` ended with `choice /c 0q /t 20`, which waits for a keypress when the spawned
    window has no interactive stdin. The stage/judge steps that followed never ran, and nothing was logged, so it looked
    like a stalled measurement. The wrapper now ends with `timeout /t 20 /nobreak`, which needs no input.


22. **"call budget exhausted" means the PASS spent its `--max-calls`, not that the judge worked.** `judge_pool.js:913`
    stops with that reason whether the pass produced 20 verdicts or none, so a relaunch with a fresh `--max-calls`
    silently re-buys the same empty answers. On 2026-12-10 the reviewer stopped answering at 09:22 UTC and ~47 calls
    went into three relaunches that each looked like normal completion.
23. **Judge health is read from the ledger, decided on refusals, and enforced before each pass.** `check_judge_health.js`
    reads `eval/reports/judge_usage.jsonl` (append-only, one row per attempt), because `judge_pool.state.json` is a
    snapshot that a relaunch overwrites - on 12-10 `ms14-T1c` showed 3 ok / 213 invalid attempts in the ledger while its
    state file showed 16 calls. A run is unhealthy when it has >=3 attempts and no verdict, or >=5% of attempts are
    *refusals* (no assistant content at all), or >=80% of >=24 attempts produced nothing.
    Rejections are NOT refusals: a hard cell is retried and re-rejected, which is why healthy history sits near 50%
    attempts per verdict (phase2a A0: 16 verdicts / 33 attempts, 0 refusals). A first draft used that ratio and
    false-positived on 3 of 6 historical passes.
    The check runs **inside `run_judge_steering_visible.bat`, before `judge_pool.js`** - a preflight at wave start
    cannot see a fault that begins two hours into the wave, which is exactly what happened. A pass with no attempts in
    the window reports UNKNOWN, never health: a green light derived from no evidence is what allowed the outage.
    `multiscript_preflight.js` checks globally (an outage is not round-local) and reports the round's own slice only as
    context.
24. **Under-counted spend made the budget meaningless.** A failed dispatch reset `calls` without reporting the paid
    messages it had sent, and `ERROR_KINDS` had no `invalid`, so the pool's invalid-answer branch was unreachable
    (`state.invalid` empty in 143/143 passes) and every unparseable answer was charged as `content` and retried. Both
    are fixed: failures report `messages` and are charged, and an `invalid` answer is counted and blocks the cell after
    `MAX_JUDGED` unusable answers instead of being retried forever.

25. **A coverage declaration in the wrong schema is an undeclared gap.** `check_measurement_coverage.js` wants one entry
    per (tag, family) with a `kind` from its allowed set; the first generation of these files used `cells: [...]`, which
    it rejects. Every round's exclusions were therefore *invalid*, and AGENTS §4's "recorded decision with a cause" was
    satisfied only on paper. `_normalise_coverage_exclusions.js` now rewrites all 16 rounds into the accepted shape, the
    checker gained `instrument-limit` (cells the judge cannot score), and it no longer reads `_quarantine/` as tags
    (a quarantined file named `T1a-sd-Deva.json` had been counted as a language called `T1a-sd-Deva`).
    Result: 16/16 rounds "coverage complete".


26. **Two scripts, two verdicts, and the report is what people read.** `select_tag_attempts.js` gated on a 7-item subset
    that omitted `significant`, and quoted the binary row McNemar while the rule decides on a rank-move sign test
    (`decide_steering_arms.js:879`). It therefore published WIN for `bjn-Latn` (ladder p 0.061) and `uz-Cyrl`
    (`significant: false`) and refused `tt-Latn`, which the decision had accepted. Consequences corrected on 2026-12-10:
    "0 certified" was false (`tt-Latn` was accepted), the published p values were the wrong statistic, and the three
    shipped texts split as 1 accepted / 2 operator-only.
    Fixes: the selector now reads `ladder.gates`, `ladder.pRaw` and the decision's own `acceptedCells`;
    `check_selection_consistency.js` fails when a report contradicts its decision file; all 15 selection reports were
    regenerated. Lesson: when one file holds two gate sets, name them apart (`gates` vs `gatesLegacyBinary`) or a reader
    will pick the wrong one - I did, twice.


27. **A rule that promotes only the cells it was fitted to is not a rule.** sev-v2 was re-scored over 152 stored
    configurations with a pre-declared blind split (7 seen, 145 blind). It promoted one cell from each group: `tt-Latn`
    (seen) and `lif-Limb` (blind, 3205 harm drop, 3.5x MDES on a script system that never entered the analysis). Two
    revisions were made after seeing the first output and are recorded in the rule file rather than folded away:
    r2 (a margin-0 safety bound demanded a 4-row drop and rejected 143/160 for arithmetic) and r3 (a -1 harm change on
    a +-200 noise cell read as "rejected-for-harm"). Lesson: publish the revision history of a rule, because the
    temptation is to present only the version that produced the tidy table.


28. **The judge can only refuse a script it can name.** `lif-Limb`/12b was promoted by sev-v2 on a 3205 harm drop while
    delivering Devanagari in 36 of 44 rows; its own directive says "Use Limbu letters throughout". `judge_v3.js`
    `SCRIPT_RANGES` has no U+19xx block, and `script_profiles.json` already flags `lif` with `detectorGap: true` - the
    gap was documented and still not consulted. Repair is a measurement, not an instrument change: an explicit-script tag
    must deliver its script in a majority of rows, read from the translations. That is now verdict
    `rejected-for-noncompliance` (rule r4). Consequence: the only blind promotion was withdrawn and the rule's blind
    generalisation is *not demonstrated*; the earlier "rule generalises" claim is retracted in the report. Lesson: before
    any confirmation spend, read the delivered text of the promotion, not only its harm number.


29. **One cell is certified, and it cost nothing.** `tt-Latn`/12b/T1b is certified under sev-v2 from two fresh generation
    pairs that were already stored in `ms8c` and `ms8c2` (drops 1606 and 1718, mean 1662, sd 79, sigma 240, MDES 475,
    99% LCB 1225). Rank-0 rows fell in both pairs, dominance holds in both, script 43/44 Latin. Record
    `eval/steering/certifications.json`, re-derived by `check_certifications.js` (16/16). The lesson is the cheap one:
    before funding a confirmation round, list what has already been generated - the round had been run and judged and
    nobody had paired it.
30. **A cell-level `language_failure` verdict makes a tag unmeasurable.** `lif-Deva` A0 (no directive, Nepali in
    Devanagari) is judged as a **one-row** `language_failure` cell, while the identical output under `lif-Limb` is judged
    as 44 scored rows with `wrong_language` 31. Because a `language_failure` baseline may not be an acceptance path, all
    six `lif-Deva` comparisons are inadmissible ("language_failure cell cannot be row-paired") - and no amount of
    spending fixes it. The workable combination is the bare `lif` tag (CLDR admits Deva and Limb) with the 42-word
    directive that already produced real Limbu words in Devanagari. Round `lif1` is prepared and dry-run clean: 88 rows,
    88 judge calls when funded. Not launched.


31. **A certification is only as good as the floor of its own round.** `tt-Latn` was certified on 2026-12-10 using the
    selection round's floor (240) and retracted the same day: the rounds that produced its confirmation pairs store
    954 and 370, because the floor is `2 x mean judge self-flip` and the self-flip differs per round (90 / 477 / 185).
    At 954 the 99% LCB is -76. Picking the friendliest floor always yields a certification, so the floor must come from
    the confirming round and `harmFloorMeasured` must be true. `check_certifications.js` now records retractions and
    holds zero certifications.
32. **A 1-row pairing is not a measurement.** 72 of the 152 re-scored configurations pair fewer than 40 rows, because
    their baseline verdict is a whole-cell `language_failure`. Scoring them produced 47 "no-worthwhile-benefit" verdicts
    whose own definition says more rows would not help - false at n=1. The re-score now refuses <40 paired rows and
    reports them as `inadmissible-baseline`. **Decidable configurations: 80, not 152.** Every published proportion of
    the multi-script programme must be read against 80.
33. **The routing and steering tables disagree in both directions.** `routing_dataset.json` has 231 languages while
    `all_supported_targets.json` has 271 (40 tags added for script coverage on 2026-12-08 and never exported);
    `bjn-Latn` is `UNSUPPORTED_LOCAL` with `suppliedDirective: null` and only base-run cells, yet the product injects its
    directive because `resolveInstructions` reads `SteeringGenerated` by tag, independent of routing. 37 of the 123
    shipped directives have no steered 12b measurement. This is the cheapest real gap in the programme: zero calls.


34. **At temperature 0 the baseline is a constant, so "independent pairs" do not exist.** ms8c-A0, ms8c2-A0, ms8d-A0 and
    ms8e-A0 all hash `5a2e2ba7a85d`; only ms8c2-A0b and msconf-A0 differ, and both were produced under different
    conditions. The four tt-Latn pairs are four CANDIDATE draws against one baseline state, so the across-pair sd of 192
    is candidate-side variance. `check_certifications.js` refuses it (3 distinct baselines for 4 pairs) and
    `certifications.json` holds zero certifications with a `pendingScope` block. Consequence for planning: more pairs of
    the same kind cannot settle it; either declare the deterministic-baseline scope, or obtain a unit that varies
    (a different 44-row sample, or temperature > 0 replication, which is a different condition from production).
35. **A baseline that the judge returns as a 1-row `language_failure` cannot be paired, and cannot be fixed by re-judging.**
    62 of the 72 inadmissible configurations are that shape (8 have no verdict at all, 2 pair fewer than 40 rows). Because
    generation is at temperature 0, regenerating the empty-directive baseline reproduces the same bytes and the same
    verdict. The repair is a TUNED baseline directive per tag (the `arms_lif1.json` construction), not another pass.
36. **Spending without changing the design buys attempts, not evidence.** The 176-call round produced one usable pair,
    then ms8e-A0 burned 5 attempts on `invalid v3 response: row 35: evidence "$" is not in the target row`, and the
    health guard stopped it. 93 of 176 calls were spent; 83 stay unspent because the fourth pair already cleared the
    gate. Lesson: check whether the existing data already answers the question before funding a fifth draw.


37. **A row-level interval on a fixed 44-row corpus is not sampling error.** `rescore_multiscript.js` still computed
    `max(floor, sd_row*sqrt(44))` with 2.80*z - the interval sev-v2 rejects by name - so every `mdes`/`lcb` it printed
    for the last day was from the retired rule. It rewarded heterogeneity, not quality: a 20-row cosmetic sweep
    cleared the band while three fixed unreadable rows did not. Now it screens against the ONLY replication the corpus
    owns, the judge re-reading identical bytes (`eval/steering/judge_noise.json`: n=343, mean|d| 132, sigma_hat 165,
    q95 335), and labels the result `screened-in` at n=1. Screening is not a verdict.
38. **A baseline regime is a pooling boundary.** A tuned ("minimal directive") baseline is a different stimulus from the
    empty one. Harm from the two may never be pooled or compared across cells; the tuned baseline gets its own arm id
    (`B1`), its own `baselineRegime` stamp, and every decision that uses it says so. Without this, swapping the baseline
    silently changes what "improvement" means across the corpus.


39. **Standing review rule (operator, 2026-12-10): every script change gets at least two independent
    `deepseek-v4.1-flash:high` reviewers, and every analysis of results gets two as well.** Script changes include
    harness edits under `eval/scripts/`, generator changes and any new analysis script; "analysis of results" includes any
    report that states a verdict, a ranking or a coverage claim. Reviews are recorded with their verdicts in the reply,
    and a reviewer claim is adopted only after it is reproduced against the files. This rule exists because three
    reviews on 2026-12-10 caught a retired interval still printing as MDES, a control tag that does not exist in the
    corpus, and a classifier that filed unproducible scripts in the wrong tier twice.


40. **A tier name must not collide with an arm name.** The classifier's tiers were called T1a/T1b - the same strings as
    the steering arms - so `candidate.arm` in the scope file could mean either. Tiers are now words: `comparable`,
    `language-defect`, `script-unproducible`, `unmeasurable`.
41. **The 72 inadmissible cells cannot support a minimal-vs-shipped comparison.** With admission defined as "the
    reference arm gets the language right", only 1 of 72 qualifies. Across the 18 cells with any reference, wrong_language
    counts run 2, 6, 7, 8, 13, 19, 22, 23, 26, 28, 30, 31x4, 32x2, 33 - and the judge's own flip rate is ~1.3 rows per
    cell. The rest are cells where the candidate itself fails the language. Plan A therefore spends 0 calls: it publishes
    a defect list, closes 12 by registry, and leaves the night's budget to C, the only workstream touching shipped text.
    Two reviews each caught a version of this (fifteen before that), and the lesson is that an admission rule decides
    what the analysis can mean - not a label on the rows it excludes.
42. **A fix can be worse than the defect.** The re-score's unknown-round handling was "fixed" by pushing into the array
    being iterated: reproduced runaway growth on a 3-item input. The follow-up review caught it because it executed the
    path instead of reading it. Any code path that only triggers on data that does not exist yet must be exercised with a
    synthetic input before it is believed.


43. **Autonomy for the night (operator, 2026-12-10): continue, do not stop to ask.** An hourly nudge
    (`night-run-continue`, interval 1h) wakes the session to advance the ladder. The agent continues the next unfinished
    wave without requesting input, except when (a) a wave needs spend that was not already authorised, (b) the action is
    destructive or irreversible, or (c) two waves disagree about which is next. Long work is launched in a visible titled
    console and observed; the shell never blocks and never sleeps. Every nudge records one short paragraph: what was
    found, what was started, the PID, the next checkpoint.


44. **Dominance had four implementations, one of them clamped.** `rescore_multiscript.js` wrapped each payment term in
    `Math.max(0, Hb[j]-Hc[j])`, which forgives the case where a worse rank got worse; `decide_steering_arms.js:622` and
    `:935` and the new lib function are identical and faithful to the ladder text. Blast radius measured by re-running
    the re-score: 8 cells moved from `inconclusive` to `rejected-for-harm`. No stored decision changed, because the
    deciding rule was never clamped. Dominance now exists once (lib/severity_rank.js); one report claim that rescore
    "runs the same code as decide" was false (it imported only ranking and harm) and is corrected.
45. **A return value is not covered by a syntax check.** `score_planC.js` computed harm on both sides and never returned
    `drop`, so `undefined >= BAND` and `undefined <= -BAND` were both false: every cell would have been labelled
    `undetermined`, with the reason "harm change undefined is inside the band". The script ran clean. Fixing it also
    exposed a second instance of the same class - `return { dominanceOk }` rebound the key to the imported function, so
    the field held a function and JSON dropped it, making every structure check silently pass. Both were caught by
    reviewers, not by the run. Answer: a `--selftest` that drives every branch with synthetic scores, run before any
    wave that spends calls.


46. **A literal unicode escape in a regex takes exactly four hex digits.** A range written for Khojki (U+11200) parses as
    U+1120 followed by the character "0", so every astral script - Khojki, Sindhi U+112B0, Adlam U+1E900, Yezidi
    U+10E80 - was measured with a broken range in `classify_planA.js`, and `sd-Khoj`/`sd-Sind` were reported as
    delivering their script when they deliver Arabic-script Sindhi (measured: 0 %). Build astral ranges from
    `String.fromCodePoint` and match with the `u` flag. Any script check written with literal escapes should be re-read.
47. **A language-only gate cannot certify script deliverability.** `wrong_language` is rank 0; `script` is rank 2. The
    judge scored `sd-Khoj`/`sd-Sind` at 0/44 wrong_language while the model wrote no Khojki and no Sindhi at all. Script
    has to be measured from the delivered text (dominant script per row), never inferred from the language verdict.
48. **My own analysis was refuted twice in one hour, both times by checking rather than reasoning.** "0 of 72 carry
    shipped text" was false (6 do); the `script-unproducible` set was hardcoded and half wrong. Both were caught by
    reviewers who ran the data instead of reading my prose.


49. **One malformed cell aborted a whole judging plan.** `judge_pool` exits non-zero when any cell fails, and the
    launcher chain treats that as "stop": A0 finished 35/37, one cell (`tt`) returned "no JSON in judge output" after
    three attempts, and the bat aborted before the steered side started. The health guard was not the cause (it exited 0,
    UNKNOWN). A wave should stop when a pass produces ZERO verdicts, not when one cell does. Until the launcher is fixed,
    the remainder is launched per side rather than as a chain.
50. **Plan C's first table.** 39 shipped-but-unmeasured directives, one generation pair each, both sides under
    prompt v5 / 12b-opt: keep 8 (`sa`, `li`, `bjn-Latn`, `bh`, `os`, `rw`, `rm`, `an`), revert 8 (`ky`, `am`, `mo`, `ig`,
    `mn`, `dv`, `io`, `nr`), undetermined 18, not-measured 5 (`dz`, `tt` base failed; `xsr-Tibt` steered missing;
    `tt-Latn`, `uz-Cyrl` have no base side in this round). All 8 reverts lack a revert line, so none is actionable yet.


51. **A safety gate of "must not rise at all" fires on a fifth of unchanged cells.** On the 343 identical-byte
    re-judgements, rank-0 moves up by >=1 row in **21.9%** of pairs; |dRank0| mean 1.33, q95 3, max 34. Gating at
    `delta > 0` therefore manufactured 6 of Plan C's first 8 reverts (rank-0 rises of 1-3 rows with harm inside the band).
    The gate is now `delta > q95Rows` (3), read from eval/steering/judge_noise.json, and the first table re-scored from
    8 reverts to **2** (io, nr: harm -352/-356 and +4 rank-0 rows each). Two reviewers reached this independently; one of
    their supporting numbers did not reproduce (they reported mean|dHarm| 103 and sd 269; the store gives 132.0 and 427.5
    on exactly 343 pairs), so the gate uses the measured values, not the review's.
52. **Plan C's table, final for the night.** keep 8 (sa 5.0x, li 4.0x, bjn-Latn 3.8x, bh 3.2x, os 2.0x, rw 2.0x, rm
    1.4x, an 1.4x), revert 2 (io, nr), undetermined 24 (including bo/ti/my where a large drop fails dominance by one
    row), not-measured 5. Every keep sits on a catastrophic baseline, so "keep" means "the text rescues an empty prompt",
    not "the text is good". No text may be edited: 8 of the 10 actionable tags have no revert line, and the dataset +
    SteeringGenerated.kt are uncommitted drift (HEAD 119 tags, worktree 123).


53. **A revert record must name the text it restores, and that text must exist somewhere durable.** `eval/steering/
    reverts.json` now carries one entry per actionable Plan C tag (8 keep, 2 revert): `textBefore` from the worktree and
    from HEAD where it exists, both sha256-stamped, the dataset version, the evidence block (`pairs: 1`), and a rollback
    command. Two tags (`sa`, `bjn-Latn`) have text in the worktree that is **not in version control** (HEAD holds 119
    tags, the worktree 123), so their measured text cannot be restored from git today. `decidedBy`/`decidedAt` stay null:
    an agent may record a revert, only the operator may decide one.


54. **Verify that the text measured is the text shipped, after the fact and by hash.** Plan C's staging meta records
    `directive_sha256` at generation time; comparing it with the hash of `custom_steering_instructions.json` today is one
    command and proves the 10 actionable verdicts are about the text in the product. All 10 matched. This check belongs
    in every future round: a dataset edit between generation and judging silently invalidates the number, and nothing in
    the pipeline refuses it (the judge only checks that the verdict matches the translation bytes).


55. **A judge call is one whole cell, not one row - my call accounting was wrong by 44x.** Every ledger entry proves
    it: a single response carries all rows (the `xsr-Tibt` rejection lists "row 37 … row 44"). recon-2026-12-04 holds 962
    `ok` entries for 909 verdicts; planC holds ~86 entries per side for 35-37 cells. So planC did **not** spend 2,992
    calls: it spent roughly **90**, and all-time recorded judge calls are **7,524**, not the six figures implied by
    multiplying cells by 44. Every earlier estimate built on "44 calls per cell" is inflated 44x, and the 84 unmeasured
    directives cost **~168 calls**, not 7,392 - they fit inside the existing authorisation.
56. **The night's own evidence is untracked.** `git status` reports `?? eval/steering/` - zero files tracked. Every
    record written tonight (reverts.json, certifications.json, judge_noise.json, the decisions, the sha pins) exists only
    on disk, and `sa`/`bjn-Latn`'s measured text exists only as an uncommitted edit. A `git clean -fd` or a `checkout`
    of the dataset would delete text and evidence together.
57. **A rollback command must be tag-scoped.** The first version of reverts.json carried
    `git checkout <commit> -- eval/dataset/custom_steering_instructions.json`, which is file-scoped: running it on `io`
    or `nr` would have reverted all four uncommitted tags and destroyed the only copy of `sa`/`bjn-Latn`. Rollbacks are
    now per-tag (restore that tag from HEAD, else delete it, then regenerate the Kotlin table).
58. **Script delivery was already in the control, so it is not a property of the directive.** On the empty baseline the
    model already delivers sa 41/44 Devanagari, bh 42/44, os 37/44 Cyrillic; the directives move those to 42, 42 and 36.
    Only `bjn-Latn` of the eight keeps carries a script subtag at all. "The keep delivers its script" is therefore an
    empty statement, and `os` gets one row worse.


59. **A launcher that fails must not leave a window behind, and must not hide where it is.** Two defects in my own
    launchers cost the operator four windows and a lost hour: a `pause` in the failure branch waits for a keypress forever,
    and a `cd /d C:\git\...` line loses its backslashes when the file is written through bash (it prints "The system cannot
    find the path specified" and silently runs in the inherited directory instead). Both are now avoided: no `pause`, no
    `cd` line, forward slashes, and `Start-Process -WorkingDirectory` supplies the directory.
60. **A `\r` progress line buffered into a file looks exactly like a stall.** `measure_steering_arms.js` writes
    `10/7392 strings · 2651 ms/string` in place; redirected to a log the line never advances, and I killed a healthy
    generation run because of it after 60 minutes. Read progress from the timestamped per-cell lines, or from the console,
    never from the carriage-return counter.


61. **A gate that compares a stager's constant with the same constant proves nothing.** `score_planC.js` checked each
    cell's `promptVersion` against the current prompt — but `measure_steering_arms.js` never writes that field, and
    `stage_steering_arm_runs.js:117` falls back to the literal `'v5-raw-delivery-and-named-language'`. The check therefore
    compared a stamp with itself and could never see a v4 cell. What IS evidence is `meta.model` and
    `meta.directive_sha256`, both written by the measurement. The gate now says so in its own output instead of implying
    provenance it does not have.
62. **Fixing a hardcoded identifier in two places leaves it in the third.** `--round` was added to the run-directory
    helpers and the output path, but the tag universe still came from `planC_manifest.json`, so `--round=planC2` scored
    planC's 39 tags and exited 0. Both reviewers refused to merge for exactly this. The universe now comes from
    `eval/steering/arms_<round>.json`, and every scored cell must carry `meta.round === ROUND` with no `carried_from`,
    or the scorer writes nothing and exits 2. A wrong round, a stale staged directory and a mid-round partial now collapse
    into one check.


63. **"Absent" must fail a gate, and a partial round must not write.** The round assertion passed `if (meta.round && ...)`,
    so a meta with no `round` slipped through, and the loop skipped `not-measured` rows, so a mid-round run exited 0 and
    (under `--write`) produced a final-looking 84-row table. Both are now closed: absence fails, every tag is checked on
    both arms, and a write with any unscored tag is refused unless `--allow-partial` is passed explicitly. Verified:
    `--round=planC2 --write` refuses and writes nothing; `--round=planC --write` refuses on its 3 unjudgeable tags and
    writes only with `--allow-partial`.
64. **A label that contradicts the code is a defect in the label.** `promptGate` said "informational only" while a
    promptVersion mismatch still marked the cell unmeasured. The text now states what the field actually is: stager-written,
    so a mismatch is a staging error and cannot prove anything about the prompt a cell was measured under - `modelGate`
    plus the directive hashes are the real provenance.


65. **I reviewed the instrument three times and the plan never.** Plan C2 was written, launched and generating before any
    reviewer saw the plan, its arms file or its two launchers. The rule that every script change gets two reviews is not
    enough on its own: a reviewed scorer attached to an unreviewed plan still spends the calls. Plans and their launchers
    are reviewed BEFORE the first GPU minute, not after the round is half-generated.


66. **Coverage arithmetic against a plan's tag list is not coverage.** Plan C2 was defined as "123 minus 39", where 39 was
    planC's *tag list*; planC actually measured 34, so `dz`, `xsr-Tibt`, `tt`, `tt-Latn`, `uz-Cyrl` were in neither round.
    Two rounds covering 118 tags reported "84 of 84 complete". Coverage is counted against the shipped set, intersected
    with what has a scored pair - never against a list that was written before the round ran.
67. **A launcher whose last statement is `echo` always exits 0.** Both C2 launchers printed `%ERRORLEVEL%` and then
    finished with `echo done`, so a failed generation, a partial round and a drained judge pass all looked successful.
    Every launcher now captures `set RC=%ERRORLEVEL%` immediately after each node call and exits with it, and
    `check_round_complete.js` compares staged cells with the round's own arms file (exit 3) before any judge call.


68. **"aborted" is not "timeout".** Ollama answers a repetition loop with HTTP 500 `prediction aborted, token repeat limit
    reached` in ~12 s. `measure_steering_arms.js` classified any error matching /abort/i as a client timeout, so a model
    looping on a placeholder-only row was logged as "no answer within 180 s" - three attempts, each failing in twelve
    seconds. Two tags were nearly recorded as a runner wedge because of it. A 12 s failure against a 180 s limit is the
    tell: check the elapsed time against the configured timeout before believing the message.
69. **A family-scoped round must declare the families it does not measure.** `check_measurement_coverage.js --round=planC2`
    failed with 252 undeclared gaps, which is correct under rule 4: the other three families are a decision, not an
    absence. They are now declared as `operator-deferral` with a cause, and the gate reports "coverage complete".


70. **Two ways to destroy a .bat silently, both mine.** (a) bash strips backslashes when a script is written through a
    double-quoted `node -e`, so `call eval\scripts\x.bat` became `call .piscriptsx.bat` and the window closed instantly
    with nothing to read; write launchers with PowerShell single-quoted literals instead. (b) `%~dp0` already ENDS with a
    backslash, so `cd /d "%~dp0..\.."` produces `scripts\\..\..` and `cd` fails, taking every following relative path with
    it. Do not use a `cd` line at all: `Start-Process -WorkingDirectory` already supplies the directory.
71. **A drained pass is not a finished round.** Both sides of planC2 drained at 82 of 83, leaving six cells across four
    runs (planC2 A0/cy, planC2 S1/sd-Deva, planC A0/dz+tt, planC S1/dz+xsr-Tibt). Judge_pool reports "drained" for a run
    whose stack is empty, so the round counts must be checked cell by cell before scoring, not inferred from a pass exiting.


72. **I published numbers I had not checked against the files.** The combined report said planC measured 39 tags (37),
    that seven of eight exclusions shared one corpus row (three: row 37 in dz, tt, xsr-Tibt, while cy produced no JSON at
    all), that the last four keeps were marginal (five), and that spend was 380 calls (546 attempts, 7,898 all-time). A
    reviewer caught every one by opening the JSON. Round sizes and exclusion causes come from the artefacts, never from the
    narrative I wrote an hour earlier.
73. **A tag can have verdicts on both sides and still be unmeasurable.** `pa-Arab` and `sd-Deva` have `ok` verdicts on
    both arms, but the base is a `language_failure` cell (39/44 and 42/44 rows), so the row sets differ and nothing can be
    paired. "not measured" in the table therefore means "no comparable pair", not "the judge never ran".


74. **Never measure a base-tag model when an `-opt` variant is installed.** `index-translate:9b` (digest e876bc77) and
    `index-translate:9b-opt` (digest bf0c181d) are different models with different decoding settings. A verdict on the base
    tag says nothing about the model the product prefers, and a baseline carried from a base-tag run is not a baseline for
    an `-opt` generation. Operator ruling 2026-12-11; now an invariant in AGENTS.md section 3.
75. **The 228 "9b baselines" were steered cells all along.** Rebuilding each cell's prompt_sha256 showed 119 of 121
    shipped tags reproduce ONLY with the shipped directive and 2 only with the empty prompt. Three times in one night I
    stated the state of the 9b data from memory and was wrong each time; the fourth time I rebuilt the hash and was right.
    Rebundle the check: a cell's arm is proved by its prompt hash, never by the directory it sits in.
76. **A family-scoped round needs family-scoped tools.** `score_planC.js` hardcoded `translategemma-12b`, so scoring a 9b
    round would have read the 12b directories, found nothing and exited 0 with 123 not-measured cells - the third instance
    of the hardcoded-identifier defect in this harness (round, then manifest, then family). Both the scorer and the round
    gate now take `--family`, and the model gate maps family to its `-opt` label.


77. **Every single-cell verdict is inside the judge's own reach.** Ranking tonight's 27 directional verdicts against the 343
    identical-byte pairs: the largest keep (`ug`, harm 3725→1554) is reached by 5 of 343 null pairs (1.46 %), the smallest
    (`io`, -352) by 15 of 343 (4.37 %). So no individual keep is distinguishable from judge noise by magnitude alone. The
    defendable claim is aggregate: 22 keeps against ~3 expected by chance among 123 tags. The band stays a screening rule;
    it was never a per-cell discriminator and must never be presented as one.
78. **Autonomy for the 9b round.** Operator 2026-12-12: run the ladder without stopping for intermediate steps; each
    completed step gets two v4.1-flash:high reviews before the next begins; stop only on an unsolvable blocker. An hourly
    nudge (`planD-continue`) drives it.


79. **The keep column and the revert column do not mean the same thing.** Against 217 comparable identical-byte pairs,
    one-sided, chance alone predicts **2.3 keeps and 5.1 reverts** among 123 tags. Observed: **22 keeps, 5 reverts**. The
    keeps are a genuine excess; the reverts are exactly noise. Two reviewers drove the correction from a two-sided null to
    a one-sided comparable-cell null; one of their supporting figures did not reproduce (they reported 119 single-row pairs
    with max |d| 0, the store shows 121 zero-row pairs with max |d| 3419), so the filter uses row counts.
80. **A refused side is not judge jitter.** The largest "null deltas" (up to 3419) were language_failure flips where one
    judgement returned no rows at all. Pooling them into a noise estimate inflates both the spread and every share.


81. **"undetermined" can mean "nothing was measured".** Seven 9b tags were language_failure on BOTH sides, so every row was
    rank 0, harm delta was 0 by construction, and the scorer reported `undetermined` - which reads as "measured, no
    effect". The scorer now names it: both sides unreadable. A verdict word that can mean its own opposite is a defect in
    the word, not in the reader. The 12b rounds were re-run under the fix and did not move (22 / 5 / 88 / 8).
82. **State replication pre-registered, not post-hoc.** "Three tags agree across families" invites the reader to think
    three of three. The honest form is "three of the eighteen 12b keeps that could be tested on 9b replicate at the same
    band and direction". Both reviewers flagged the first phrasing; the second is now what the report says.
83. **A baseline that fails language identification is a finding.** For `bjn-Latn`, `nr` and `sa`, the empty prompt on
    `index-translate:9b-opt` returns the wrong language for 36-39 of 44 rows while the steered side is complete. There is
    no baseline to compare against, and the comparison that exists says those languages need a directive to be usable at
    all. Unmeasurable and uninformative are not the same thing.


84. **A staging gate counts what is on disk; a scorer decides what is measurable.** The round gate subtracted declared
    exclusions, which conflated a cell that was never generated (a staging gap - what it guards) with a cell that was
    generated but refused by the judge (a scoring fact). My 9b declarations made every tag look excused and the gate
    reported "arm S1 has no tags"; planC2's two generation exclusions then made it expect two fewer cells per arm than
    exist. The caller now states the per-arm count and the gate checks exactly that: planD 246, planC2 166, planC 74.
85. **`arm: 'both'` on a family-level deferral excuses every tag in that arm.** The 369 deferrals for families this round
    does not measure were written with arm 'both', so the gate excluded all 123 tags. Exclusions must be filtered by
    family before they are allowed to excuse anything.
86. **A field added to a return value must be propagated at the call site.** Moving the unreadable rule into `classify()`
    added `notMeasuredCause` to its return, but the caller destructured only `{verdict, why}`, so seven rows emitted
    `undefined`. Re-reading the emitted JSON, not the code, is what caught it - the same lesson as rule 45.
87. **A dataset edit is a `src/` change.** `generate_routing_kotlin.js:28` rewrites **four git-tracked** files under
    `src/generated/kotlin/de/aarondietz/localizepipe/generated/` from `datasetVersion`/`contentHash`, and it refuses to
    generate without them. So regenerating after any dataset edit is a committed `src/` diff that needs explicit
    operator authorisation under AGENTS §2; approval of a *scoring policy* is not that authorisation. The tier
    assertions (`SeverityTest.kt`, `LanguageRoutingTest.kt`, `RoutingSnapshotTest`) move in the same commit as the
    regenerated tables, never after.
88. **A verdict is only as good as the generation it was computed from.** `ko`/12b carries a stored `ph = 5.0` from the
    2026-11-10 generation, where `%.1f` became the format-equivalent `%1.1f`; the current generation emits `%1.f` and
    really does lose the decimal. The verdict is right about a generation it did not measure. Before calling a stored
    cell wrong, check which translation file produced it - and before trusting it, check that the file still exists.

## Notes for the next turn

- `judge.lock` is global: one judge pass at a time.
- Baselines for tags that already have verdicts are carried, never re-translated; new tags need one baseline pass.
- A stalled cell (three failed generation attempts on one row) is recorded `unmeasured` and the round continues.
- Long runs: visible titled console via `Start-Process cmd.exe /c`, watched with `bg_run`; never sleep in the agent
  shell.
- The gradle suite is **red for a missing golden**, not for a code defect: `src/test/resources/routing-snapshot.txt`
  does not exist and `RoutingSnapshotTest` throws on its absence. Fix it by running the test, copying
  `build/tmp/routing-snapshot.generated.txt` to the resource, reading the diff, then re-running.
