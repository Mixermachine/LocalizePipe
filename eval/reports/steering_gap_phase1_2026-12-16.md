# Steering judgement-gap plan — Phase 1 artifacts (2026-12-16, corrected ledger, post-review)

No judge calls spent in this phase. Status: **final corrected Phase 0/1 artifacts; independent high review requested before any paid wave**.

## Corrected scope and ledger

- Ledger `eval/steering/steering_attempt_ledger.json`, sha256
  `756fa690ffc8df9791736cbb019984ab2589fcaf6571b80e68dde84a37f30850`; checker **5002 passed, 0 failed**.
- Legacy roots scanned: `absteer`, `elevation`, `elevated`, `remediated`, `salvage`, `steered`,
  `steered_archive`, `iterations`, `smoke`, `remediated_backup`. Every legacy directive equal to the shipped baseline
  is baseline (270 rows), controls/empty arms excluded, copied remediation verdicts mapped to elevation/absteer,
  cross-root duplicate directives deduped by `(tag,family,sha)`. Explicitly excluded as non-attempts: baseline
  `translations/verdicts`, `true_baseline`, `steeredshipped` + quarantine, judge-only `rejudge_openai_verdicts`.
- **968 unique attempts** = 567 proper canonical + 360 legacy-only + 41 heavy-family canonical trials; small families
  873 = 567 proper + 306 legacy-only (9b 418 / 12b 455). Heavy: 27b 55 / 35b 40.
- Working 108 = **39 zero-judged + 42 legacy-only + 27 proper canonical**; Phase 2 retrial union is unchanged:
  **81 tags / 162 cells** (same tags as originally approved). Zero-judged: `bs,ca,da,el,es,fa,fr-CA,hr,id,in,it,ja,km,
  kn,ko,li,lt,mk,mo,my,nb,ne,no,oc,pl,pt,pt-BR,pt-PT,rm,ro,ru,sm,su,sv,te,tl,tr,uk,vi`. Legacy-only: `af,ar,ar-EG,
  ar-MA,ba,be,bg,bn,co,cs,dv,et,eu,fi,gd,gl,gu,he,hi,ht,hu,hy,iw,jv,lb,lo,lv,ml,mr,mt,nl,nn,ps,sk,sl,sq,sr-ME,ta,th,
  ur,zh-CN,zh-TW`.
- Non-working 162 / 324 cells: **115 capped cells / 65 tags** (50 fully, 15 partially), **209 eligible cells / 112 tags**,
  63 zero-both tags. Eligible: 134 at 0, 45 at 1, 30 at 2 (5 without proper canonical, 25 with). **Phase 3 floor 184
  cells / 97 tags / 318 texts**; 25 no-floor cells / 19 tags; 108 baseline regen (76 carry).
- Baseline states: 187 scored / 113 language_failure / 24 not_measured; every cell/profile carries supplied directive
  sha/words and baseline state.

## Phase 2 cap exception (operator decision 2026-12-16, revised after ledger correction)

- 22 Phase 2 cells have ≥3 valid prior attempts: 10 at exactly 3 and 12 at 4–5.
- Operator decision: **extend exception to all 10 cells at exactly 3** (one final canonical attempt; total reaches 4);
  **12 cells already at 4 or 5 are closed/excluded** with `operator-deferral: attempt cap`.
- **150 active Phase 2 cells**. Exception cells in manifest `phase2CapException`: `ar-EG|12b, ar|12b, be|12b, eu|12b,
  he|12b, jv|9b, ml|12b, sk|12b, sq|12b, sr-ME|12b`. Closed: `af|12b(4), cs|9b(4), eu|9b(4), fi|9b(4), fi|12b(4),
  hu|9b(5), hu|12b(4), nl|9b(4), sl|12b(4), sq|9b(4), zh-TW|9b(4), zh-TW|12b(4)`. The five old cells now read cs/hu/nl
  >3 (closed), ml/sq at 3 (active exception). Preflight permits the exception only for working Phase 2 cells at
  exactly 3 prior attempts.

## Artifacts

| Artifact | Contents |
|---|---|
| `eval/steering/arms_gapW1..5.json` (+ `_cand`, `_base`) | Phase 2: A0 + non-empty C1 only (no empty C2); 150 active cells across 81 tag cohort |
| `eval/steering/arms_gapN1..6.json` (+ `_cand`, `_base`) | Phase 3 floor: A0 + C1/C2; 97 tags, 184 cells, 318 texts |
| `eval/runs/steering-gap*/_round_plan.json` | `ladder` contract, cohort/families/arms/shipping/holmN/fwer/armsSha/createdAt + frozen budget |
| `eval/runs/steering-gap*/_coverage_exclusions.json` | every cohort tag × 4 families omitted has recorded `operator-deferral` cause (heavy, cap, no-floor) |
| `eval/steering/steering_gap_round_manifest.json` | per-wave active cells → attempt → text/sha/words/shape/axis/target/window; warnings 0 |
| `eval/steering/steering_gap_budget_plan.json` | preflight budget allocation and revised base estimate |
| `eval/reports/steering_arms_lint_arms_gap*.json` | **11/11 pass, 468 texts, 0 rejected**; record shas match arms |

## Candidate authoring

- Per-family defect profiles drive shape, target, word window and text; families with differing profiles get distinct
  texts (no cross-family copies), matching profiles share one text. Shapes: Phase 2 terminology-register 113,
  orthography-morphology 20, abstract-format 7, completeness-structure 2, language-script-anchor 8; Phase 3
  terminology-register 167, language-script-anchor 102, abstract-format 33, completeness-structure 16. Targets:
  Phase 2 meaning 108, grammar 20, register 5, format 7, omission 2, script 8; Phase 3 script 191, meaning 108,
  omission 19.
- Harvest from the corrected pool: **3 cells** (`kg|9b`, `hoc-Wara|9b`, `sa|9b`, all old phase arms, verified unjudged
  on those cells); **465 fresh texts** (150 Phase 2 + 315 Phase 3). Pool skips: negative priming 71, shape mismatch
  11, over compact/ceiling window 45, shorter than baseline+3 7. Baseline-equal legacy texts never enter the pool and
  current gap arms are excluded as self-pool.
- Zero-baseline texts **304** (56 + 248), all **22–29 words**; all candidate texts are within `max(20,baseline+3)..70` (or 20–30 compact window for zero/short baselines); max 70 (`ar` 9b/12b), 304 zero-baseline texts 22–29. No extenders, repeated sentences,
  negatives/arrows/quoting, legacy/unknown names, or script-pin on known-undeliverable cells. Sole shape override:
  `pi-Mymr|12b` (terminology-register, plain `Pali`); `ber-Tfng|9b` completeness-structure, plain `Tamazight`.
- `abstract-format` maps to harness axis `structural` → `omission` in decide; ladder gates do not use
  `targetedFalls`/`secondaryCodesDoNotRise`; per-family `shapeByFamily`/`axisByFamily`/`profileAxis`/`targetDefect`
  recorded; arm-level axis is the primary family's axis when profiles differ (reporting only).

## Baseline and budget (frozen by preflight)

- All active carry cells validated against canonical source verdicts (instrument `ec907e04beca07b5`, reviewer
  `openai/gpt-6.2-sol` medium, schema 3, prompt v5 raw, `-opt` model, translation sha, directive sha); carry stage
  writes A0 `_manifest.json` before copying verdicts. New active set: 150 Phase 2 (94 carry / 56 regen) + 184 Phase 3
  floor (76 carry / 108 regen).
- Phase 2: base **226** (150 candidate + 20 replicate + 56 baseline), hard cap **273** unchanged.
- Phase 3 floor: base **450** (318 + 24 + 108), hard cap **552** unchanged. Third-attempt reserve ≤232/348. Combined
  Phase 2+3 revised floor base 676; max base with reserve ≤908; hard cap **1,173** unchanged.
- Per-wave base/hard/maxCallsByRun frozen in round plans by `preflight_steering_gap_wave.js --write-budget`
  (`ok:true`, 0 errors). Phase 2 waves 44/53, 45/57, 50/57, 49/59, 38/47; Phase 3 waves 78/96, 75/92, 71/87, 74/91,
  78/95, 74/91; each `maxCallsByRun` sums to its hard cap.

## Harness fixes carried forward

- Ledger builder scans all legacy roots, trims/matches shipped baseline with custom fallback, maps remediation copies,
  excludes source `en`, and binds custom steering sha.
- Checker validates no counted row equals shipped baseline, pool has no own-baseline entries, all ten legacy roots are
  summarized, plus existing row/cell/profile/pool checks (5002 checks).
- Builder writes per-family texts; preflight validates decide contract, budgets, cap exception at exactly 3, word
  windows, names/script-pins, provenance, baseline carry, exclusions, frozen counts, existing verdict-tree guard.
- `measure_steering_arms.js` skips unassigned family arms; runner refuses headless and uses visible titled console
  (`run_steering_gap_wave.bat` / `--window`).
- Phase 2 candidate arms omit empty C2.

## Verification run

- `check_steering_attempt_ledger.js`: **5002 passed, 0 failed** (plus injection proofs in audit).
- `check_judge_v3_instrument.js`: 111/111 offline; no provider calls.
- Accounted root totals: legacyByRoot rows match checker; 468 candidate texts lint-checked, 0 rejected; lints 11/11.
- Preflight `--write-budget`: ok true, 0 errors; totals base **676**, hard **825** (+348 third reserve = 1,173);
  `maxCallsByRun` sums equal hard caps.
- Dry runs: gapW1 baseline/candidate and gapN1 candidate dry runs exit 0, nothing sent; no paid `steering-gap*` rows
  in judge usage yet; no `verdicts_v3` trees under gap run dirs.
- No changes to dataset, custom steering, `src/`, instrument/policy/prompt/threshold/ladder; only harness script edits
  documented above (`measure_steering_arms.js` family skip, ledger/checker, gap builders/finalizers/preflight/runner).

## Known limitations

- Replicate floor is 2 baseline cells per family per wave (20 Phase 2 / 24 Phase 3); a sampled failure can weaken
  `floorMeasured`; decide fails loudly if zero pairs. `holmN` includes unassigned C2 combos at p=1.
- Mechanical failures stop runner; preflight refuses any existing verdict tree/done marker, so a partial wave needs
  operator inspection/archival before a fresh preflight; unchanged hard cap applies.
