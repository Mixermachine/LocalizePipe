# Steering judgement-gap audit — Phase 0 frozen ledger (corrected 2026-12-16)

Date: 2026-12-16
Plan: `eval/plans/2026-12-16-steering-judgement-gap.md`
Ledger: `eval/steering/steering_attempt_ledger.json` (sidecar `.sha256`; final Phase 0/1 sha256
`756fa690ffc8df9791736cbb019984ab2589fcaf6571b80e68dde84a37f30850`)
Builder: `eval/scripts/build_steering_attempt_ledger.js`
Checker: `eval/scripts/check_steering_attempt_ledger.js` — **5002 passed, 0 failed**

Revision history: the initial ledger (`edea8331…`, 863 attempts) missed the flat legacy layout. The second ledger
(`2053ddb3…`, 858 attempts) fixed that layout and candidate authoring, but a final high review found missing legacy
roots. The current ledger scans **every** steering/verdict source, applies the shipped-baseline/control exclusions to
all legacy roots, recovers directives from the steered/archive/iteration records, and dedupes attempts across roots
by `(tag, family, directive_sha256)`. Earlier frozen counts are superseded by this audit.

## Inputs

- Dataset: `eval/dataset/routing_dataset.json`, version `dsv-f8ae693e8af2b9b4`, content hash
  `f8ae693e8af2b9b4d7245d62588a3279d173a5462ed47c12d277fe2a9858cb15`, 271 languages / 108 SUPPORTED / 162
  INDETERMINATE / 1 SOURCE.
- Severity ladder: `eval/steering/severity_ladder.json`; canonical instrument declaration
  `eval/judge_instrument_declaration.json` (instrument `ec907e04beca07b5`, reviewer `openai/gpt-6.2-sol` medium).
- Custom steering instructions hash is bound in ledger inputs; shipped baseline directive is read from
  `dataset.languages[tag].suppliedDirective` with `custom_steering_instructions.json` fallback, trimmed.
- Scanned: steering verdict trees, all arms files, universal candidate pool, and legacy roots `absteer`, `elevation`,
  `elevated`, `remediated`, `salvage`, `steered`, `steered_archive` (`steered_translations_25_archive`),
  `iterations`, `smoke`, `remediated_backup` (`remediated_verdicts_backup_pre_elevation`). Meta resolved by exporter
  rule; **0 meta mismatches**; only 32 missing-meta rows are baseline replicates; 0 invalid modern verdict rows.

## Legacy root decisions

| root | rows | valid | counted | excluded / decision |
|---|---:|---:|---:|---|
| `absteer` | 43 | 43 | 19 | arm B candidate (no stored directive text, one per file); arm C 19 + N 5 controls |
| `elevation` | 88 | 88 | 14 | 74 directive texts equal the shipped baseline → baseline, not attempts |
| `elevated` | 32 | 32 | 24 | 8 Control arms (empty directive) excluded |
| `remediated` | 69 | 66 | 6 | 22 equals-shipped baseline; 8 controls; 22 copies of elevation baseline verdicts; 10 copies of absteer-B verdicts; 1 candidate translation with no valid verdict |
| `remediated_backup` | 5 | 5 | 0 | 4 verdicts attached to remediation translation attempts; 1 elevation baseline rerun (sm) |
| `salvage` | 52 | 52 | 44 | 8 equals-shipped baseline |
| `steered` | 306 | 256 | 145 | 161 equals-shipped baseline (97 small-family verdict-backed + 50 small-family no-verdict + 14 heavy baseline) |
| `steered_archive` | 61 | 60 | 60 | 1 source-language (`en`) record excluded |
| `iterations` | 72 | 72 | 67 | 5 prompts equal shipped baseline; repeated r2/r3 or cross-root prompt shas deduped |
| `smoke` | 12 | 12 | 12 | no stored directive text; per fallback rule one attempt per recorded translation/verdict file |

Ignored verdict/translation roots (explicitly not attempts): `eval/translations` + `eval/verdicts` (924 baseline
initial-run files, no steering directive), `true_baseline_*` (10 shipped baseline), `steeredshipped_*` (60 shipped
baseline), `steeredshipped_verdicts_quarantine` (quarantined second-judge copies), and `rejudge_openai_verdicts`
(4 judge-only v2 rejudge files, no directive and no translation file). Remediation verdict-only copies were mapped to
their elevation/absteer source; every one classified, none silently dropped.

## Counts

- **968 unique counted attempts** (`counts.countedRows` 1,076; dedupe by `(tag, family, directive_sha256)` when text
  exists, one per legacy candidate arm/file where no text exists).
  - **567** proper canonical attempts (`-opt`, prompt v5, temperature 0, canonical instrument/reviewer/medium).
  - **360** legacy-only attempts (294 small-family text/arm attempts + 12 smoke + 54 heavy steered; after dedupe).
  - Remaining **41** attempts are heavy-family canonical trials already present in modern runs (28 `27b` + 13 `35b`).
  - By family: 9b 418, 12b 455 (small total 873 = 567 proper + 306 legacy-only); heavy: 27b 55, 35b 40.
  - Cross-root duplicate directives collapse (10 cross-source cells, e.g. ckb9b salvage=remediated; fi/hu/nl/he/sk/lv
    steered=iterations; cnr-Latn/sk repeated iteration rounds; plus repeated r2/r3 prompt shas).
- Ignored rows (recorded, not counted): settlement/measurement trees 1,302; baseline axes 661; missing-meta
  replicates 32; control-paraphrase 3; equals-shipped legacy directives 270; legacy controls 12 empty + 4 with
  shipped text + absteer C 19 / N 5; no-valid-verdict 1; source-language 1; duplicate elevation/absteer copies 32;
  attached backup verdicts 4; elevation baseline rerun 1.
- Candidate pool: **2,078 entries** = arms 1,677 (non-baseline, excludes current gap-plan arms), universal 61,
  legacy candidate texts 14+24+7+44+145+60+46 = 340 (deduped). Pool excludes every directive equal to its own shipped
  baseline and all heavy/gap self-references.
- Cells and `population.nonWorking.tagProfiles` carry `suppliedDirective`, directive sha/words, `baselineState`
  (`scored` / `language_failure` / `not_measured`), tier and source run. Non-working states: **187 scored / 113
  language_failure / 24 not_measured**.

## Working languages (108 SUPPORTED)

| class | count | meaning |
|---|---:|---|
| zero judged candidate attempts | **39** | `bs,ca,da,el,es,fa,fr-CA,hr,id,in,it,ja,km,kn,ko,li,lt,mk,mo,my,nb,ne,no,oc,pl,pt,pt-BR,pt-PT,rm,ro,ru,sm,su,sv,te,tl,tr,uk,vi` |
| legacy-only (judged attempts, none proper canonical) | **42** | `af,ar,ar-EG,ar-MA,ba,be,bg,bn,co,cs,dv,et,eu,fi,gd,gl,gu,he,hi,ht,hu,hy,iw,jv,lb,lo,lv,ml,mr,mt,nl,nn,ps,sk,sl,sq,sr-ME,ta,th,ur,zh-CN,zh-TW` |
| proper canonical already | **27** | not re-tried: `az,ckb,cnr,cnr-Cyrl,cnr-Latn,cy,de,fr,is,kk,ku-Latn,ms,or,pa,sd,sd-Arab,sd-Sind,si,so,sr,sr-Cyrl,sr-Latn,tg,tk,tk-Latn,zh,zh-Hant` |
| **Phase 2 retrial scope** | **81** | 39 zero + 42 legacy-only; 162 cells; same 81-tag union as originally approved |

## Non-working languages (162 INDETERMINATE, 324 small-family cells)

| total attempts | cells |
|---:|---:|
| 0 | 134 |
| 1 | 45 |
| 2 | 30 |
| 3 | 83 |
| 4 | 14 |
| 5 | 8 |
| 6 | 4 |
| 7 | 1 |
| 8 | 2 |
| 9 | 2 |
| 11 | 1 |

- **Capped at ≥3: 115 cells across 65 tags** (50 fully capped, 15 partially capped).
- **Eligible (<3): 209 cells across 112 tags** — 63 tags have zero attempts on both families.
- Eligible detail: 134 cells at 0 → need 2; 45 at 1 → need 1; 5 at 2 with zero proper canonical → need 1; 25 cells
  at 2 with ≥1 proper canonical → no floor attempt (third only on improvement signal).
- **Phase 3 floor: 184 cells / 97 tags / 318 candidate texts** (134×2 + 50×1 + 24 replicate calls); 25 no-floor cells
  across 19 tags; 108 baseline-regeneration cells (76 carry).

## Phase 2 cap exception (operator decision 2026-12-16, revised)

The corrected ledger changes the prior five-cell exception. Phase 2 has **22 cells already at ≥3 valid attempts**:
10 at exactly 3 and 12 at 4 or 5.

- **Operator decision (plan_question, after corrected ledger):** extend the exception to **all 10 cells at exactly
  three valid attempts**; each gets one final canonical candidate attempt (total reaches 4). Cells already at 4 or 5
  are closed and excluded. The 3-attempt cap remains absolute for Phase 3 non-working cells.
- Active Phase 2 cells: **150** (162 − 12 excluded). Exception cells (10, recorded in
  `steering_gap_round_manifest.json.phase2CapException`): `ar-EG|12b, ar|12b, be|12b, eu|12b, he|12b, jv|9b, ml|12b,
  sk|12b, sq|12b, sr-ME|12b`.
- Closed cells (12, `operator-deferral: attempt cap`): `af|12b (4), cs|9b (4), eu|9b (4), fi|9b (4), fi|12b (4),
  hu|9b (5), hu|12b (4), nl|9b (4), sl|12b (4), sq|9b (4), zh-TW|9b (4), zh-TW|12b (4)`.
- The old five cells now read: `cs|9b 4`, `hu|9b 5`, `nl|9b 4` (closed, >3), `ml|12b 3`, `sq|12b 3` (active exception).

## Frozen budget consequences and Phase 2/3 amendments

- Phase 2 active 150 cells: 94 carry / **56 regenerate** baseline judge calls (the 12 excluded cells are all
  carryable). Base **226** (150 candidate + 20 replicate + 56 baseline), hard cap **273** unchanged.
- Phase 3 floor 184 cells / 318 texts: 76 carry / **108 regenerate** baseline judge calls + 24 replicate calls = base
  **450**, hard cap **552** unchanged.
- Third-attempt reserve (signal cells only, total below 3): **≤232 base / ≤348 hard cap** (≤208 cells + ≤24 replicate).
- Combined Phase 2 + 3 floor revised base **676**, max base with third reserve **≤908**, combined hard cap **1,173**
  unchanged (Phase 2 273 + Phase 3 combined 900). Per-wave plans and `steering_gap_budget_plan.json` are frozen by
  preflight.

## Candidate pool and Phase 1 authoring (0 judge calls)

- Harvest from the corrected pool: **0 Phase 2 + 3 Phase 3** cells reused (`kg|9b`, `hoc-Wara|9b`, `sa|9b` from
  legacy phase arms; all verified unjudged on those cells). All other **465** candidate texts (150 + 315) are freshly
  authored. Pool skips: negative priming 71, outside compact/ceiling window 45, shorter than baseline+3 7, shape
  mismatch 11; baseline-equal directives never enter the pool.
- Per-family defect profiles: each active `(tag,family)` gets its own shape, target defect, word window and text.
  Phase 2 150 cells: terminology-register 113, orthography-morphology 20, abstract-format 7, completeness-structure 2,
  language-script-anchor 8; targets meaning 108, grammar 20, register 5, format 7, omission 2, script 8. Phase 3 318
  cells: terminology-register 167, language-script-anchor 102, abstract-format 33, completeness-structure 16; targets
  script 191, meaning 108, omission 19. Differing family profiles carry distinct texts (no cross-family copies);
  same profile shares one text. Sole override `pi-Mymr|12b` (undeliverable, terminology-register, plain `Pali`);
  `ber-Tfng|9b` completeness-structure, plain `Tamazight`.
- Zero-baseline texts: **304** (56 Phase 2 + 248 Phase 3), all 22–29 words; all texts within allowed windows (max 70; 304 zero-baseline texts 22–29). No generic extenders, no repeated sentences, no legacy/unknown names, no
  script-pinning on known-undeliverable cells.
- Final arms lint: **11/11 files pass, 468 candidate texts checked, 0 rejected**; every lint record sha equals its
  current arms file.

## Checker injection proof

1. Edited `counts.attempts` +1 with stale sidecar → failed sidecar hash and count recomputation (exit 1).
2. Refreshed sidecar after edit → failed `counts.attempts 969 equals unique attempt keys 968` (exit 1).
3. Edited one cell summary (`aa|index-translate-9b`) and refreshed sidecar → failed `cell mismatch aa|index-translate-9b`
   and population distributions (exit 1).
4. Restored → **5002 passed, 0 failed**, exit 0.
5. Added guards: any legacy counted row equal to its shipped baseline fails; any candidate pool entry equal to its
   own shipped baseline fails; legacy root summaries must cover all ten roots; source tag `en` is never counted.
