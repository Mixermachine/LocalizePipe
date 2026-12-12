---
title: "Repair the steering decision path: one statistic, two endpoints, offline re-score"
status: done
created: "2026-12-10T14:18:02.351Z"
type: fix
---

# Repair the steering decision path

Three phases, **zero judge calls**. Nothing here spends money; the confirmation round is a separate, paused decision at
the end.

Context and evidence: `eval/plans/2026-12-10-severity-aware-decision-rule.md` (proposal, currently **rejected as written**),
`eval/steering/severity_ladder.json` (weights 100/10/3/1/0, dominance), and the two reviews summarised in the session log.

Facts established before writing this plan (verified, not assumed):

- `decide_steering_arms.js:879` gates on a **rank-move sign test** (`binomialTwoSided(l.better, l.worse)`); the binary
  row McNemar is a different statistic stored in the same file.
- `r.ladder.gates` is the deciding gate set; `r.gates` is a second, still-computed set. Reading the wrong one caused two
  wrong statements in this programme's reports.
- `select_tag_attempts.js` gates on a 7-item subset that **omits `significant`** and re-derives p from the binary
  statistic. It published `WIN` for `bjn-Latn` and `uz-Cyrl` while their decision files say `accepted: false`, and it
  published no winner for `tt-Latn` while `steering_ms8_decision_ms8.json` `acceptedCells` contains it.

---

## Phase 1 — One statistic, one gate set — ✅ DONE (2026-12-10)

**Goal:** a configuration's verdict must be identical whether it is read from a decision file or a selection report.

1. `select_tag_attempts.js`
   - Take gates from the rule that decided: `r.ladder.gates` when `rule=ladder`, never `r.gates`.
   - Take `p` from the same place: `ladder.pRaw` / `ladder.p`, not the binary `pRaw`.
   - Add `significant` to the required set so significance is checked, not re-inferred.
   - Read `accepted`/`acceptedCells` from the decision file rather than recomputing a verdict; the report may add
     selection detail, it may not overrule the decision.
2. `decide_steering_arms.js`
   - Emit the deciding gate set once, under one key, and delete or clearly rename the unused one so a reader cannot pick
     the wrong object. If `r.gates` must stay for backward comparison, name it `gatesLegacyBinary`.
3. Cross-check between the two verdicts — **done as a separate script**, not a case in `check_steering_decision.js`
   (deviation, recorded): `eval/scripts/check_selection_consistency.js` walks every stored selection report, finds the
   decision file that backs it, and fails when a winner is absent from `acceptedCells` or when an accepted cell is not
   that report's winner. A separate script was chosen because the mapping report → decision file is a filesystem
   convention (newest `steering_<round>_decision_*.json`), which does not belong inside a fixture-based unit suite.
4. **Corrected artefacts** (not in the original draft, needed once the verdicts changed): `operator_releases.json`,
   `multiscript_winners.json` and `multiscript_final_2026-12-10.md` each carry the corrected split — `tt-Latn` accepted
   by the rule, `bjn-Latn` and `uz-Cyrl` shipped on operator decision only.

**Verification**
- `node eval/scripts/select_tag_attempts.js --round=<r> ...` for every round; compare winners to `acceptedCells`; expect
  **0 mismatches**.
- `node eval/scripts/check_steering_decision.js` → all pass, including the three new fixtures.
- Re-run the multi-script selections already on disk and confirm exactly one material change: `bjn-Latn` and `uz-Cyrl`
  lose `WIN`, `tt-Latn` keeps it.

⏸️ Pause: if any round's `acceptedCells` cannot be reproduced from stored verdicts, stop and report — that would mean a
decision file is not a function of its evidence.

---

## Phase 2 — Rewrite the rule (two endpoints, confirmation-only inference) — ✅ DONE

**Goal:** a rule that can certify a real improvement and cannot certify a catastrophic trade.

Replace the rejected `sev-v1` text with `sev-v2`:

1. **Two co-primary endpoints.**
   - *Safety:* count of rank-0 rows (`wrong_language`, `untranslated`, `not_translation`) must not rise. Non-inferiority
     with margin 0 on the paired difference, judged on the upper confidence bound.
   - *Benefit:* weighted harm drop, lower confidence bound must exceed `max(judgeFlipFloor, MDES)`.
2. **Structure preservation.** Keep the ladder's `dominance` clause unchanged, and add **rank ≤ 1 must not rise**: a
   candidate may not buy unreadable-row reductions with a rise in meaning rows.
3. **Estimate, not permutation-gate.** Primary statistic: paired difference of weighted harm at the **generation** level
   (mean over replicate generations per side), σ from a pre-declared prior (published CV from stored replicates) with the
   judge-flip σ as a lower bound. Sign-flip permutation is retained as a *reported consistency statistic* (with
   `n_eff = rows with |Δharm| ≥ 10`), never as the gate.
4. **Confirmation-only inference.** Discovery p's are exploratory and may not certify. Certification is decided on the
   confirmation round alone, with Holm over the frozen finalists (`k` fixed before calls; `k ≤ 5` → α per finalist
   ≤ 0.01 to keep FWER ≈ 0.05).
5. **Four verdicts, all closeable.** `certified` / `rejected-for-harm` / `no-worthwhile-benefit` (upper bound below MDES)
   / `inconclusive` (observed drop < MDES; one re-entry allowed, only with a larger n, never by re-peeking).
6. **Versioning.** `rule-version: sev-v2`, sha of the rule file stored in every decision; verdicts across rule versions
   and across instrument shas are never pooled.

**Verification**
- The rule text states, for each of the four verdicts, the exact numeric condition and the stored field that carries it.
- Worked examples in the rule text use only *pre-existing* numbers, and the doc says so explicitly (no hindsight fit).
- A short "why not" section keeps the rejected `sev-v1` alternatives with the reason each was dropped (max floor, 2×,
  permutation gate, top-k as gate, CV 0.09 as a constant).

**Result:** `eval/steering/decision_rule_sev2.json` written, sha `8cdc7900b37e2da6…` stored in
`decision_rule_sev2.sha256`. Four verdicts with numeric conditions and named fields; `whyNot` carries six rejected
alternatives including the two the first re-score invented and then withdrew (`revisionNote` r2/r3).

⏸️ Pause for operator: adopting `sev-v2` changes what "certified" means. It must be approved before Phase 3 output is
used to spend.

---

## Phase 3 — Offline re-score, including a blind check — ✅ DONE

**Goal:** know what the new rule says about all 160 stored configurations *before* paying for one call.

1. `eval/scripts/rescore_multiscript.js` (read-only): for every stored configuration, recompute from `verdicts_v3` —
   weighted harm on both sides, rank-0 counts, rank histogram, dominance, `n_eff`, and the two endpoint statistics.
   Output `eval/reports/multiscript_rescore_sev2.json` with the rule sha.
2. Classify under `sev-v2` using the error bars named in Phase 2, and list: would-certify / inconclusive / rejected.
3. **Blind check.** Split the 160 into `seen` (the seven configurations examined by hand: `tt-Latn`, `bjn-Latn`,
   `uz-Cyrl`, `wo`, `mg`, `sd-Deva`, `ha`) and `blind` (the other 153). Report the two groups separately. The rule must
   earn agreement on `blind`, not only on `seen`; if the only configurations it promotes are the `seen` ones, the rule is
   hindsight-fitted and is rejected.
4. Negative controls that must hold: `pa-Arab`/12b (harm worsened) is `rejected-for-harm`; every `language_failure`
   baseline is `inconclusive`, never `no-worthwhile-benefit`; the three operator-shipped entries keep `certified: false`
   regardless of what the re-score says.
5. Publish MDES per cell so "inconclusive" carries a number (flash's 36 %-of-baseline figure for a single fresh pair is
   the starting point and must be recomputed from the corpus, not quoted).

**Verification**
- `node eval/scripts/rescore_multiscript.js` writes the report; document the sha of the rule it applied.
- Every promoted configuration traces to a stored verdict file and prints its two endpoint numbers.
- The blind-check section states how many promotions came from `blind` and names them.

**Result:** `eval/reports/multiscript_rescore_sev2.json` + `multiscript_rescore_sev2_2026-12-10.md`.

- 152 configurations (160 report rows minus 8 superseded duplicate keys).
- `would-certify-if-confirmed` **1**: `tt-Latn`/12b (2012, LCB 1390, MDES 888, rank-0 34→13, Latin 43/44).
  `lif-Limb`/12b was promoted in the first pass (3205, LCB 2564, rank-0 36→4) and **withdrawn after the promotions
  analysis**: it delivers Devanagari in 36 of 44 rows while its tag names Limbu and its directive says "Use Limbu
  letters throughout". See `eval/reports/promotions_analysis_2026-12-10.md`.
- `inconclusive` 51 · `no-worthwhile-benefit` 61 · `rejected-for-harm` 38.
- **Blind check: not demonstrated.** After the compliance gate, zero blind configurations clear both endpoints. The
  earlier claim that the rule generalised rested on `lif-Limb` and is retracted in the report.
- Negative controls hold: `pa-Arab`/12b is `rejected-for-harm` (rank-0 10→35); `ha`/9b likewise.
- Six of the seven hand-examined cells are **inconclusive**, not rejected — the difference that matters: large drop,
  wide interval means buy rows, not discard a language.

⏸️ Pause for operator: with the re-score in hand, decide whether to fund a confirmation round (indicative 124 calls per
the reviewer's design) and for which finalists.

---

## Definition of done

- One statistic, one gate set, no contradiction between decision files and selection reports (Phase 1 checks green).
- `sev-v2` documented and approved, with every verdict numerically defined and the rejected alternatives justified.
- A re-score over all 160 configurations, with a blind-check result that either validates the rule or kills it, and no
  paid call made to get there.
