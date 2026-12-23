# Steering evidence prephase — what worked and what did not

Date: 2026-12-16
Cost: 0 judge calls; read-only synthesis of existing reports and decision files.
Purpose: constrain candidate authoring in `eval/plans/2026-12-16-steering-judgement-gap.md` before Phase 0/1 spend.

## 1. What steering worked on

| Issue / mechanism | Evidence | Reading |
|---|---|---|
| **Abstract format-token rule** (preserve placeholders, markup, specifiers, ICU syntax character-for-character; no literal printf examples) | `ab_steering_hygiene_report.md` / `ab_steering_adoption_matrix.md`: 9 of 18 adopted Arm B; large gains for `hi` (8.24→9.25), `ta` (8.03→9.43), `sk` (7.96→8.70), `jv` (5.96→7.44), `lv`, `ar-EG`; Arm N (omitting format guidance) caused catastrophic slot loss (`nl` 9 broken slots, `sk` knockout) | **Works** as a baseline clause for new directives. **Format guidance must not be omitted.** Regressions in `nl/cs/sl/gu/mr/bn` mean it is not universal and must be tested per cell |
| **Language / script anchor** (name the target language, script, standard variety, expected letters) | `planC_shipped_directives_2026-11-11`: `sa` 2957→1283, `bh` 2329→1265, `ug` 3725→1554, `crh-Latn` 2770→1175 on 12b vs empty; `ladder_r1_r3`: accepted `an`/9b `A_LANG` 2200→1218 (pAdj 0.049, all gates); `all_shipped_directives_2026-12-11`: 22 keeps with real excess over chance (expected 2.3, observed 22) | **Works when the baseline fails by wrong language / script identity and the model can produce the language.** Keep texts short and positive; test script delivery separately |
| **Explicit morphology / orthography specification** | `sc_three_rounds_2026-12-13`: R1 naming Logudorese base, articles/gender/plurals cut wrong-language 5→0, harm 832→477; R2 adding “preserve content words” cut meaning 10→7; R3 “draw each word from Sardinian usage” reached harm 164, critical 1 | **Conditional.** Real mechanism, but it trades: morphology raised meaning 4→10; content-word preservation reintroduced Spanish/Italian rows; R3 paid in register/meaning. R3 was **withdrawn** after identical bytes judged 164 vs 448. Do not over-specify without a control/confirmation |
| **Completeness / structural steering** | `phase5a_small_models_2026-12-08`: `os`/9b `A_MEAN` harm 1347→630 (16 better/5 worse) but failed dual bound and abstention; `A_CUR` fixed dual bound and kept harm 1347→1014 (p 0.078, power only); `bh`/9b `A_MEAN` 2538→2005 failed dual bound/abstention. `rule_usefulness_verdict.md`: one accepted improvement (`sa`) after removing shape-histogram gates; dominance and abstention remain real guards | **Conditional / plausible.** Opposite to wrong-language: useful where scored output omits or distorts content; beware moving clean/currency rows to uncertain; needs enough power |
| **Per-model texts** | Repeated six times: `an`/9b `A_LANG` wins, same text fails on `an`/12b; `bh`/9b A_MEAN −533 vs `bh`/12b +1948; `is_four_family`: different critical rows per family; `phase5a_small_models_2026-12-08` | **A directive is a property of `(tag, family)`**, never a language-level transfer. Write/test per cell |
| **Rescuing wholesale language failure** | `planD_9b_2026-12-12`: `bjn-Latn`, `nr`, `sa` have `language_failure` with empty prompt on 9b and complete steered output; `all_shipped_directives`: keeps sit on harm 833–3725 (8–37/44 unreadable rows) | **Works as rescue, not as paired improvement.** A `language_failure` baseline has one synthetic row and cannot be row-paired; judge the candidate on its own tier + delivered script |

## 2. What did not work, or cannot be claimed

| Failure mode | Evidence | Consequence for this plan |
|---|---|---|
| **Capability-bound meaning/reading failures** | `planE_2026-12-13`: `ff` candidate made harm worse 1693→2415 (rank-0 15→23); `unr-Deva` candidate 977 vs control 502 (control beat it); `sc` paraphrase control beat candidate (441 vs 595 from empty; candidate net only 204, inside band); `sc` fixed misreadings (`Close`→`A curtzu`, `item`→article, price row) across three unrelated texts | Wording cannot fix a source-reading/lexical-capability failure. Still spend the operator-required attempts where eligible, but set expectation and stop at cap; record capability-bound diagnosis |
| **Undeliverable scripts on a family** | `multiscript_final_2026-12-10`: no usable baseline on either family for `pi-Deva/Mymr/Sinh/Thai`, `unr-Beng/Deva`, and script tags `bjn-Arab`, `kk-Arab`, `mg-Arab`, `ff-Adlm`, `ff-Arab`, `so-Arab`, `ha-Arab`, `tg-Arab`, `ug-Cyrl`, `sd-Khoj`, `sd-Sind`, `iu-Latn`, `ku-Arab/Cyrl/Yezi`, `uz-Arab`, `tt-Latn(9b)`, `tk-Cyrl(9b)`, `az-Arab`; `script_tags_2026-12-10`: 22 tags no family can produce; `lif-Limb`: 3205 harm drop while delivering Devanagari 36/44 rows (rejected noncompliance) | Script tags are often a routing fact, not a steering opportunity. Always verify delivered script from translation bytes; never accept a harm drop without it |
| **Longer directives / length ladder** | `2026-12-05-steering-improvement-program.md` §7b-bis: phase2c 30/45/60/70 word rungs did not pay; `phase2c` added no accepted cell; no length rung survived control; AGENTS §5: extra words must be earned in measured rungs 30→45→60→70, compact 20–30 for new languages | Start compact (20–30 words), hard ceiling 70. Do not pad directives or add multiple clauses hoping for a win |
| **Negative priming / lexical mappings / corpus quoting** | AGENTS §5; `lint_steering_arms.js` rejects arrows, negative priming, quoted literals, corpus phrases ≥8 chars and long corpus words | Never author or let through such text; lint record is required |
| **Near-clean baselines** | `planC_shipped_directives`: 8 keeps but "every keep sits on a catastrophic baseline"; `mo` example one-sided risk; 2 reverts (`io`, `nr`); `all_shipped_directives`: 88 of 123 undetermined, 5 reverts with 5.1 expected by chance; `planD`: 106/123 undetermined, 3 reverts expected by chance; `phase5a` five sub-0.05 effects mostly fail dominance/dual bound; `an`/12b transport fails | On already-working/clean cells, a change is one-sided risk. Our Phase 2 trials must be judged with the same gates and no assumption that a change helps |
| **One-draw / sub-band comparisons and judge noise** | Noise q95 band = 335; `sc` identical bytes 164 vs 448 (284 swing); `planE`: 13 of 20 byte-identical rows judged differently across arms; judge re-judges ~65% of rows differently; `all_shipped_directives`: 22 keeps real as a group but individual labels not significant after multiplicity; revert labels indistinguishable from chance | One verdict per candidate is a screen, not proof. Deltas under 335 cannot be claimed. Promotion needs confirmation and script audit. Do not build candidate text from one noisy row |
| **Per-model transfer / cross-family veto** | `multiscript_final`: families disagree on tag preference (`cnr`, `tk`, `uz`, `sd`); language-level claim absent; `an`/`bh`/`is` asymmetries | Never compare models to choose one; decide each cell separately. Never copy a winning 9b directive to 12b without measuring it there |
| **Shipped-directive status** | `planC/D`: no directive is certified; 3 of 18 testable 12b keeps replicated on 9b (`crh-Latn`, `ku-Latn`, `ia`); `io`, `nr`, `as`, `mt`, `la` worse on one pair; `ji`, `uz-Latn`, `yi` 9b reverts | "Keep" means "rescues an empty prompt", not "validated". Candidate attempts must not treat shipped text as known-good or known-bad |

## 3. Playbook for Phase 1 candidate authoring

Use only evidence-backed shapes; record the chosen shape and target defect in the arms/manifest.

1. **`abstract-format`** — preserve tokens/placeholders/markup/currency/ICU syntax exactly; abstract rule, not
   printf examples. Default for any cell with placeholder, format or markup defects.
2. **`language-script-anchor`** — concise target language + script/variety + standard orthography clause. First
   choice where baseline is `language_failure` or wrong-language-dominant. Verify delivered script.
3. **`orthography-morphology`** — articles, agreement, plurals, standard forms. Only where grammar/orthography codes
   dominate; watch meaning/register trade (the `sc` R1/R3 lesson).
4. **`terminology-register`** — standard UI/interface terms and concise button imperatives. Use for
   terminology/register defects; avoid locking content words unless the defect is meaning substitution.
5. **`completeness-structure`** — translate every string and keep placeholders/markup; use where omission/truncation
   codes dominate. Verify no new abstention (uncertain rows).

**Do not use** length-padding rungs, negative/mapping clauses, corpus quotations, generic “translate well” prose,
script-pinning on a known undeliverable `(tag, family)`, or a directive copied across families without its own
measurement. If the baseline defect is a fixed source-reading error (the `sc`/`ff` class), still run the operator's
required attempts with the best remaining shape, but classify it as capability-bound after the evidence comes in.

**Evaluation implications:** screen each candidate on canonical `harm`, dominance (`wrong_language > meaning >
grammar > omission/format > ok`), abstention, floor and significance; report bar-crossing/rescue separately for
`language_failure` baselines; verify delivered script on translation bytes; never claim a delta inside the 335 band.

## Sources

`ab_steering_hygiene_report.md`, `ab_steering_adoption_matrix.md`, `rule_usefulness_verdict.md`,
`steering_compensation_sensitivity.md`, `planC_shipped_directives_2026-12-11.md`, `all_shipped_directives_2026-12-11.md`,
`planD_9b_2026-12-12.md`, `phase5a_small_models_2026-12-08.md`, `ladder_r1_r3_2026-12-08.md`,
`multiscript_final_2026-12-10.md`, `planE_2026-12-13.md`, `sc_three_rounds_2026-12-13.md`,
`script_tags_2026-12-10.md`, `is_four_family_2026-12-07.md`, `steering_focus_review_kimi.md`,
`2026-12-05-steering-improvement-program.md` §7b-bis/§11, `eval/steering/severity_ladder.json`.
