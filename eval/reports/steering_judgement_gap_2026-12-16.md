# Steering judgement-gap programme — final report (2026-12-16 plan)

Generated from live ledger and checkers after completion of all 15 waves; updated 2026-12-18 after Phase 5 confirmation (**SETTLED**, 1 confirmation judge call). **Post-plan update (2026-12-18):** after this plan closed, the operator separately authorized live small-hybrid re-settlement and shipment of the confirmed `sc|translategemma-12b` directive; shipping dataset is now `dsv-95bc0487be8adf33` and the protected dataset/directive/generated Kotlin were intentionally updated for that shipment (see `eval/reports/small_hybrid_delivery_2026-12-13.md`). Final ledger sha256: `2f4a11a50b85583387c6a2cef355ea6540ab054273b5fe55c4ecd1e54f002b3c` (1,527 attempts). Plan base commit: `c4842d56`. Zero dataset, `custom_steering_instructions.json`, `src/main` or `src/generated` changes.

## Outcome summary

- **All Phase 2 (working-language), Phase 3 (non-working floor) and Phase 4 (signal-only third-attempt) waves complete**: 15 waves, all `_wave_done.json` present, all coverage checkers exit 0, all mark-done/verify-verdict gates exit 0, ledger checker **9,474 passed / 0 failed**.
- **Phase 2/3/4 total judge calls: 841 / approved hard cap 1,173** (Phase 2: 226 / 273; Phase 3: 481 / 552; Phase 4: 134 / 348). Plus **Phase 5 confirmation: 1 / separate hard cap 2** (base 1; no retry, ~$0.032276). Grand total **842 canonical judge calls**, all within their hard caps. No wave exceeded its frozen hard cap. Actual calls exceeded the base estimate in Phase 3/4 due to budgeted invalid-response retries and baseline/judge mechanical traffic, remaining under the approved hard ceilings.
- **Accepted ladder winners in decisions: 1 cell** — `gapN6` C2 `sc|translategemma-12b` (harm 3320 -> 510, drop 2810, Holm pAdj 0.0001204, all ladder gates pass). All other 14 decisions recorded 0 accepted; mechanically excluded cells/missing baselines enter their wave decision as invalid comparisons at p = 1 and no accepted target was claimed without every ladder gate. **Phase 5 confirmation settled the single candidate as confirmed** (fresh independent D1 PASS, script audit pass); **at plan close no shipping occurred**; a later separately authorized shipment (2026-12-18) then applied the confirmed `sc` directive and live re-settled dataset `dsv-95bc0487be8adf33`.
- **Final ledger**: 1,527 attempts = **1,126 proper small-family canonical attempts** + **360 legacy-only attempts** + **41 heavy-family canonical trials** (heavy families were never part of gap measurement). Live ledger post-wave population: working 108 = 0 zero-judged / 3 legacy-only (`fi`, `hu`, `zh-TW`, both cells capped historically) / 105 proper canonical; non-working 162 tags / 324 cells, 222 capped cells / 139 capped tags, 102 eligible cells (remainder closed after floor/third-attempt rules).
- **Phase 4 effect**: 107 pre-registered signal cells (82 tags) were attempted once each; **104 new valid candidate attempts** consumed (FIFO cap: 3 cells remained without a consumed attempt because translation/judge failed mechanically after one retry: `gapP2/C1 ss|12b`, `gapP3/C1 ber-Tfng|9b`, `gapP3/C1 dz|12b`); no cell exceeded its cap; 3 cells were eligible-signal but had no valid new attempt and are recorded at their mechanical exclusion.
- **No eligible cell is silently untried**: 209 pre-plan eligible non-working cells = 196 phase-attempted + 13 recorded in `eval/steering/steering_gap_final_exclusions.json` (4 mechanical exclusions: `ber-Tfng|9b`, `dz|12b`, `ik|9b`, `ts|12b`; 9 no-floor/no-signal closures: `bh|12b`, `bo|12b`, `ga|12b`, `kk-Arab|9b`, `mg-Arab|9b`, `nr|9b`, `nr|12b`, `ug-Cyrl|12b`, `wo-Arab|9b`). 16 distinct cells have recorded mechanical exclusions across 29 wave/arm records.

## Initial frozen counts (corrected ledger, pre-wave)

- Working 108 tags = **39 zero-judged gap + 42 legacy-only re-trial + 27 already proper canonical**; re-trial union = 81 tags / 162 cells. Operator cap decision: 150 active Phase 2 cells (10 cells at exactly 3 prior valid attempts received one final canonical attempt; 12 cells at 4-5 prior attempts were closed and excluded: `af|12b, cs|9b, eu|9b, fi|9b, fi|12b, hu|9b, hu|12b, nl|9b, sl|12b, sq|9b, zh-TW|9b, zh-TW|12b`).
- Non-working 162 tags / 324 cells: **115 capped cells / 65 tagged cells** (50 fully capped, 15 partial) and **209 eligible cells / 112 tags**; eligible distribution 134 at 0, 45 at 1, 30 at 2 (5 without proper canonical), 25 no-floor cells / 19 tags. Phase 3 floor: 184 cells / 97 tags / 318 fresh texts; 15 eligible tags zero-floor. Heavy families (27b/35b) unmeasured by operator deferral.

## Executed attempts, calls, failures, retries and exclusions by wave

| Wave | Kind | Tags | Active cells | Candidate texts | Baseline carry/regen | A0r2 replicate | Judge calls / hard cap | Retry runs | Mechanical exclusion records | Accepted |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `gapW1` | working | 17 | 32 | 32 | 24/8 | 4 | 44 / 53 | 0 | 0 | 0 |
| `gapW2` | working | 17 | 29 | 29 | 17/12 | 4 | 45 / 57 | 0 | 0 | 0 |
| `gapW3` | working | 17 | 34 | 34 | 22/12 | 4 | 50 / 57 | 0 | 0 | 0 |
| `gapW4` | working | 17 | 31 | 31 | 17/14 | 4 | 49 / 59 | 0 | 0 | 0 |
| `gapW5` | working | 13 | 24 | 24 | 14/10 | 4 | 38 / 47 | 0 | 0 | 0 |
| `gapN1` | nonworking | 16 | 30 | 53 | 9/21 | 4 | 83 / 96 | 1 | 1 | 0 |
| `gapN2` | nonworking | 16 | 31 | 53 | 13/18 | 4 | 77 / 92 | 2 | 4 | 0 |
| `gapN3` | nonworking | 16 | 31 | 53 | 17/14 | 4 | 80 / 87 | 2 | 4 | 0 |
| `gapN4` | nonworking | 16 | 30 | 53 | 13/17 | 4 | 78 / 91 | 1 | 5 | 0 |
| `gapN5` | nonworking | 16 | 31 | 53 | 10/21 | 4 | 87 / 95 | 1 | 4 | 0 |
| `gapN6` | nonworking | 17 | 31 | 53 | 14/17 | 4 | 76 / 91 | 0 | 2 | 1 |
| `gapP1` | phase4 | 20 | 27 | 27 | 27/0 | 4 | 35 / 86 | 1 | 0 | 0 |
| `gapP2` | phase4 | 21 | 27 | 27 | 25/0 | 4 | 32 / 86 | 1 | 3 | 0 |
| `gapP3` | phase4 | 21 | 27 | 27 | 23/2 | 4 | 36 / 92 | 2 | 6 | 0 |
| `gapP4` | phase4 | 20 | 26 | 26 | 26/0 | 4 | 31 / 84 | 0 | 0 | 0 |

Notes: `gapW1`–`gapW5` each completed in a visible console; W1–W5 judge calls include baseline judgment for regenerated canonical cells, A0r2 replicate cells and candidate arms. `gapN1`–`gapN6` used C1/C2 arms where the attempt schedule needed 2 floor texts (53 candidate texts per wave = 318 total); Phase 3 baseline split 76 carried / 108 regenerated (200 baseline calls including carried verdicts). `gapP1`–`gapP4` each got one fresh C1 text per signal cell (107 texts; `gapP3` regenerated 2 zero-floor baseline layouts `dz` and `pi`, both recorded mechanical when generation/judging failed persistently). Retry counts are logged one-retry invalid-v3 mechanical retries; all retries attempted within wave allowance. `A0r2` judged 4 calls in every wave except `gapP3` (5) and `gapN6` (6 logged, internal retry overhead; wave total still under hard cap).

### Mechanical / instrument exclusions recorded (no judged attempt consumed)

29 wave/arm records across 16 distinct cells. Recorded in each wave's `_mechanical_exclusions.json`; valid paid verdicts preserved. Types: baseline translation stalls (repeat-limit/timeout or persistent invalid v3 judge response), candidate translation stalls, and candidate judge invalid-response rejections after the one budgeted mechanical retry.

| Wave | Arm | Cell | Type / evidence |
|---|---|---|---|
| `gapN1` | A0 | `fj|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 response on baseline generation cell: judge_pool validator repeatedly got a row fragment (status undefined) instead of a top-lev... |
| `gapN2` | A0 | `ab|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 responses on baseline generation cell after retry: judge returned repeated evidence strings not present verbatim in target rows ... |
| `gapN2` | C1 | `cr|index-translate-9b` | candidate translation/verdict — Mechanical candidate translation failure: index-translate:9b-opt repeatedly aborted row 3 with token repeat limit reached (3 attempts per invocation, ... |
| `gapN2` | C2 | `kv|translategemma-12b` | candidate translation/verdict — Mechanical candidate translation failure: translategemma:12b-opt repeatedly aborted row 11 with token repeat limit reached (3 attempts per invocation,... |
| `gapN2` | C1 | `ab|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 judge verdict after retry: judge returned evidence strings absent from target rows (rows 23,25,44); initial judge + 1 budgeted r... |
| `gapN3` | A0 | `grt-Beng|translategemma-12b` | baseline translation/verdict — Mechanical baseline translation failure: translategemma:12b-opt repeatedly aborted row 30 with token repeat limit reached (3 attempts per invocation, ... |
| `gapN3` | C1 | `ts|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 judge verdict after retry on C1 candidate: judge returned evidence strings absent from target rows; initial C1 judge + budgeted ... |
| `gapN3` | C1 | `xsr-Tibt|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 judge verdict after retry on C1 candidate: judge returned evidence strings absent from target rows; initial C1 judge + budgeted ... |
| `gapN3` | C2 | `ts|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 judge verdict after retry on C2 candidate: judge returned evidence strings absent from target rows (25,37,43,44); initial C2 jud... |
| `gapN4` | A0 | `ik|index-translate-9b` | baseline translation/verdict — Mechanical baseline translation failure: index-translate:9b-opt repeatedly aborted row 15 with token repeat limit reached (3 attempts per invocation o... |
| `gapN4` | C1 | `ik|index-translate-9b` | candidate translation/verdict — Mechanical candidate translation failure: index-translate:9b-opt repeatedly aborted row 15 with token repeat limit reached (3 attempts per invocation ... |
| `gapN4` | C2 | `ik|index-translate-9b` | candidate translation/verdict — Mechanical candidate translation failure: index-translate:9b-opt repeatedly aborted row 15 with token repeat limit reached (3 attempts per invocation ... |
| `gapN4` | C2 | `ak|index-translate-9b` | candidate translation/verdict — Mechanical candidate translation failure: index-translate:9b-opt repeatedly aborted row 24 with token repeat limit reached (3 attempts per invocation ... |
| `gapN4` | C1 | `ty|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 judge verdict after retry on C1 candidate: judge returned malformed response (status undefined / row fragment) on all validator ... |
| `gapN5` | A0 | `rhg-Latn|index-translate-9b` | baseline translation/verdict — Mechanical baseline translation failure: index-translate:9b-opt repeatedly aborted row 22 with token repeat limit reached (3 attempts per invocation o... |
| `gapN5` | A0 | `ss|translategemma-12b` | baseline translation/verdict — Mechanical baseline translation failure: translategemma:12b-opt repeatedly aborted row 15 with token repeat limit reached (3 attempts per invocation o... |
| `gapN5` | C1 | `rhg-Latn|index-translate-9b` | candidate translation/verdict — Mechanical candidate translation failure: index-translate:9b-opt repeatedly aborted row 22 with token repeat limit reached (3 attempts per invocation ... |
| `gapN5` | C2 | `na|translategemma-12b` | candidate translation/verdict — Mechanical candidate translation failure: translategemma:12b-opt repeatedly aborted row 43 with token repeat limit reached (3 attempts per invocation ... |
| `gapN6` | A0 | `ber-Tfng|index-translate-9b` | baseline translation/verdict — Mechanical baseline translation failure: index-translate:9b-opt repeatedly aborted row 1 with timeout/token repeat limit reached (3 attempts per invoc... |
| `gapN6` | C1 | `ber-Tfng|index-translate-9b` | candidate translation/verdict — Mechanical candidate translation failure: index-translate:9b-opt repeatedly aborted row 1 with timeout/token repeat limit reached (3 attempts per invo... |
| `gapP2` | A0 | `fj|translategemma-12b` | judge/verdict invalid v3 — Mechanical/instrument baseline exclusion carried forward from steering-gapN1: Mechanical invalid v3 response on baseline generation cell: judge_pool v... |
| `gapP2` | A0 | `ss|translategemma-12b` | baseline translation/verdict — Mechanical/instrument baseline exclusion carried forward from steering-gapN5: Mechanical baseline translation failure: translategemma:12b-opt repeated... |
| `gapP2` | C1 | `ss|translategemma-12b` | candidate translation/verdict — Mechanical candidate translation failure: translategemma:12b-opt repeatedly aborted row 15 with token repeat limit reached (3 attempts per invocation;... |
| `gapP3` | A0 | `ab|translategemma-12b` | judge/verdict invalid v3 — Mechanical/instrument baseline exclusion carried forward from steering-gapN2: Mechanical invalid v3 responses on baseline generation cell after retry:... |
| `gapP3` | A0 | `ber-Tfng|index-translate-9b` | baseline translation/verdict — Mechanical/instrument baseline exclusion carried forward from steering-gapN6: Mechanical baseline translation failure: index-translate:9b-opt repeated... |
| `gapP3` | A0 | `pi|translategemma-12b` | baseline translation/verdict — Mechanical baseline translation failure: translategemma:12b-opt repeatedly aborted row 16 (3 attempts per invocation; initial baseline measure and res... |
| `gapP3` | A0 | `dz|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 judge response on regenerated baseline cell after one budgeted retry: judge_pool returned malformed/invalid v3 answer for dz bas... |
| `gapP3` | C1 | `ber-Tfng|index-translate-9b` | baseline translation/verdict — Mechanical candidate translation failure: index-translate:9b-opt repeatedly aborted row 1 with token repeat limit/timeout (3 attempts per invocation; ... |
| `gapP3` | C1 | `dz|translategemma-12b` | judge/verdict invalid v3 — Mechanical invalid v3 judge response on candidate cell after one budgeted retry: judge_pool returned malformed/invalid v3 answers for C1 dz (evidence ... |

## Final per-tag outcomes — working gap (81 tags)

Cell notation: `T` total ledger attempts / `P` proper canonical attempts; `base` baseline state; best scored harm/tier among valid proper canonical candidate verdicts (or language_failure). Pre-plan closed cells show historical legacy count and no phase attempt.

| Tag | index-translate-9b | translategemma-12b |
|---|---|---|
| `af` | T3/P1, base=scored, best scored h=423 (ACCEPTABLE) | closed pre-plan cap (T4, legacy 4) |
| `ar` | T3/P1, base=scored, best scored h=24 (EXCELLENT) | T4/P1, base=scored, best scored h=244 (GOOD) |
| `ar-EG` | T3/P1, base=scored, best scored h=102 (GOOD) | T4/P1, base=scored, best scored h=340 (ACCEPTABLE) |
| `ar-MA` | T3/P1, base=scored, best scored h=112 (GOOD) | T3/P1, base=scored, best scored h=234 (GOOD) |
| `ba` | T3/P1, base=scored, best scored h=588 (NOT_RECOMMENDED) | T3/P1, base=scored, best scored h=1500 (NOT_RECOMMENDED) |
| `be` | T3/P1, base=scored, best scored h=161 (GOOD) | T4/P1, base=scored, best scored h=446 (ACCEPTABLE) |
| `bg` | T2/P1, base=scored, best scored h=37 (EXCELLENT) | T1/P1, base=scored, best scored h=318 (ACCEPTABLE) |
| `bn` | T2/P1, base=scored, best scored h=134 (GOOD) | T2/P1, base=scored, best scored h=251 (GOOD) |
| `bs` | T1/P1, base=scored, best scored h=120 (GOOD) | T1/P1, base=scored, best scored h=369 (ACCEPTABLE) |
| `ca` | T1/P1, base=scored, best scored h=5 (EXCELLENT) | T1/P1, base=scored, best scored h=257 (GOOD) |
| `co` | T3/P1, base=scored, best scored h=213 (GOOD) | T3/P1, base=scored, best scored h=120 (GOOD) |
| `cs` | closed pre-plan cap (T4, legacy 4) | T3/P1, base=scored, best scored h=326 (ACCEPTABLE) |
| `da` | T1/P1, base=scored, best scored h=24 (EXCELLENT) | T1/P1, base=scored, best scored h=227 (GOOD) |
| `dv` | T2/P1, base=scored, best scored h=546 (NOT_RECOMMENDED) | T2/P1, base=scored, best scored h=1467 (NOT_RECOMMENDED) |
| `el` | T1/P1, base=scored, best scored h=22 (EXCELLENT) | T1/P1, base=scored, best scored h=160 (GOOD) |
| `es` | T1/P1, base=scored, best scored h=2 (EXCELLENT) | T1/P1, base=scored, best scored h=122 (GOOD) |
| `et` | T2/P1, base=scored, best scored h=222 (GOOD) | T3/P1, base=scored, best scored h=165 (GOOD) |
| `eu` | closed pre-plan cap (T4, legacy 4) | T4/P1, base=scored, best scored h=985 (NOT_RECOMMENDED) |
| `fa` | T1/P1, base=scored, best scored h=48 (EXCELLENT) | T1/P1, base=scored, best scored h=260 (GOOD) |
| `fi` | closed pre-plan cap (T4, legacy 4) | closed pre-plan cap (T4, legacy 4) |
| `fr-CA` | T1/P1, base=scored, best scored h=125 (GOOD) | T1/P1, base=scored, best scored h=111 (GOOD) |
| `gd` | T2/P1, base=scored, best scored h=671 (NOT_RECOMMENDED) | T2/P1, base=scored, best scored h=1873 (NOT_RECOMMENDED) |
| `gl` | T2/P1, base=scored, best scored h=13 (EXCELLENT) | T2/P1, base=scored, best scored h=124 (GOOD) |
| `gu` | T2/P1, base=scored, best scored h=108 (GOOD) | T1/P1, base=scored, best scored h=378 (ACCEPTABLE) |
| `he` | T3/P1, base=scored, best scored h=269 (GOOD) | T4/P1, base=scored, best scored h=168 (GOOD) |
| `hi` | T3/P1, base=scored, best scored h=29 (EXCELLENT) | T2/P1, base=scored, best scored h=226 (GOOD) |
| `hr` | T1/P1, base=scored, best scored h=16 (EXCELLENT) | T1/P1, base=scored, best scored h=256 (GOOD) |
| `ht` | T2/P1, base=scored, best scored h=154 (GOOD) | T2/P1, base=scored, best scored h=733 (NOT_RECOMMENDED) |
| `hu` | closed pre-plan cap (T5, legacy 5) | closed pre-plan cap (T4, legacy 4) |
| `hy` | T2/P1, base=scored, best scored h=378 (ACCEPTABLE) | T2/P1, base=scored, best scored h=709 (NOT_RECOMMENDED) |
| `id` | T1/P1, base=scored, best scored h=13 (EXCELLENT) | T1/P1, base=scored, best scored h=225 (GOOD) |
| `in` | T1/P1, base=scored, best scored h=12 (EXCELLENT) | T1/P1, base=scored, best scored h=114 (GOOD) |
| `it` | T1/P1, base=scored, best scored h=14 (EXCELLENT) | T1/P1, base=scored, best scored h=238 (GOOD) |
| `iw` | T2/P1, base=scored, best scored h=237 (GOOD) | T2/P1, base=scored, best scored h=236 (GOOD) |
| `ja` | T1/P1, base=scored, best scored h=13 (EXCELLENT) | T1/P1, base=scored, best scored h=221 (GOOD) |
| `jv` | T4/P1, base=scored, best scored h=232 (GOOD) | T2/P1, base=scored, best scored h=665 (NOT_RECOMMENDED) |
| `km` | T1/P1, base=scored, best scored h=144 (GOOD) | T1/P1, base=scored, best scored h=993 (NOT_RECOMMENDED) |
| `kn` | T1/P1, base=scored, best scored h=236 (GOOD) | T1/P1, base=scored, best scored h=957 (NOT_RECOMMENDED) |
| `ko` | T1/P1, base=scored, best scored h=1 (EXCELLENT) | T1/P1, base=scored, best scored h=262 (GOOD) |
| `lb` | T2/P1, base=scored, best scored h=338 (ACCEPTABLE) | T2/P1, base=scored, best scored h=687 (NOT_RECOMMENDED) |
| `li` | T1/P1, base=language_failure, language_failure | T1/P1, base=scored, best scored h=791 (NOT_RECOMMENDED) |
| `lo` | T2/P1, base=scored, best scored h=502 (ACCEPTABLE) | T2/P1, base=scored, best scored h=595 (NOT_RECOMMENDED) |
| `lt` | T1/P1, base=scored, best scored h=155 (GOOD) | T1/P1, base=scored, best scored h=643 (NOT_RECOMMENDED) |
| `lv` | T3/P1, base=scored, best scored h=25 (EXCELLENT) | T3/P1, base=scored, best scored h=528 (ACCEPTABLE) |
| `mk` | T1/P1, base=scored, best scored h=317 (ACCEPTABLE) | T1/P1, base=scored, best scored h=350 (ACCEPTABLE) |
| `ml` | T3/P1, base=scored, best scored h=245 (GOOD) | T4/P1, base=scored, best scored h=736 (NOT_RECOMMENDED) |
| `mo` | T1/P1, base=scored, best scored h=20 (EXCELLENT) | T1/P1, base=scored, best scored h=217 (GOOD) |
| `mr` | T2/P1, base=scored, best scored h=231 (GOOD) | T1/P1, base=scored, best scored h=375 (ACCEPTABLE) |
| `mt` | T2/P1, base=scored, best scored h=536 (NOT_RECOMMENDED) | T2/P1, base=scored, best scored h=685 (NOT_RECOMMENDED) |
| `my` | T1/P1, base=scored, best scored h=503 (ACCEPTABLE) | T1/P1, base=scored, best scored h=1203 (NOT_RECOMMENDED) |
| `nb` | T1/P1, base=scored, best scored h=202 (GOOD) | T1/P1, base=scored, best scored h=135 (GOOD) |
| `ne` | T1/P1, base=scored, best scored h=222 (GOOD) | T1/P1, base=scored, best scored h=578 (NOT_RECOMMENDED) |
| `nl` | closed pre-plan cap (T4, legacy 4) | T3/P1, base=scored, best scored h=216 (GOOD) |
| `nn` | T2/P1, base=scored, best scored h=119 (GOOD) | T2/P1, base=scored, best scored h=151 (GOOD) |
| `no` | T1/P1, base=scored, best scored h=107 (GOOD) | T1/P1, base=scored, best scored h=132 (GOOD) |
| `oc` | T1/P1, base=scored, best scored h=323 (ACCEPTABLE) | T1/P1, base=scored, best scored h=566 (NOT_RECOMMENDED) |
| `pl` | T1/P1, base=scored, best scored h=20 (EXCELLENT) | T1/P1, base=scored, best scored h=142 (GOOD) |
| `ps` | T2/P1, base=scored, best scored h=582 (NOT_RECOMMENDED) | T2/P1, base=scored, best scored h=1230 (NOT_RECOMMENDED) |
| `pt` | T1/P1, base=scored, best scored h=1 (EXCELLENT) | T1/P1, base=scored, best scored h=28 (EXCELLENT) |
| `pt-BR` | T1/P1, base=scored, best scored h=1 (EXCELLENT) | T1/P1, base=scored, best scored h=19 (EXCELLENT) |
| `pt-PT` | T1/P1, base=scored, best scored h=4 (EXCELLENT) | T1/P1, base=scored, best scored h=18 (EXCELLENT) |
| `rm` | T1/P1, base=scored, best scored h=237 (GOOD) | T1/P1, base=scored, best scored h=801 (NOT_RECOMMENDED) |
| `ro` | T1/P1, base=scored, best scored h=13 (EXCELLENT) | T1/P1, base=scored, best scored h=33 (EXCELLENT) |
| `ru` | T1/P1, base=scored, best scored h=215 (GOOD) | T1/P1, base=scored, best scored h=255 (GOOD) |
| `sk` | T2/P1, base=scored, best scored h=61 (EXCELLENT) | T4/P1, base=scored, best scored h=459 (ACCEPTABLE) |
| `sl` | T2/P1, base=scored, best scored h=38 (EXCELLENT) | closed pre-plan cap (T4, legacy 4) |
| `sm` | T1/P1, base=scored, best scored h=314 (ACCEPTABLE) | T1/P1, base=scored, best scored h=1883 (NOT_RECOMMENDED) |
| `sq` | closed pre-plan cap (T4, legacy 4) | T4/P1, base=scored, best scored h=457 (ACCEPTABLE) |
| `sr-ME` | T2/P1, base=scored, best scored h=153 (GOOD) | T4/P1, base=scored, best scored h=75 (EXCELLENT) |
| `su` | T1/P1, base=scored, best scored h=321 (ACCEPTABLE) | T1/P1, base=scored, best scored h=773 (NOT_RECOMMENDED) |
| `sv` | T1/P1, base=scored, best scored h=8 (EXCELLENT) | T1/P1, base=scored, best scored h=123 (GOOD) |
| `ta` | T2/P1, base=scored, best scored h=141 (GOOD) | T3/P1, base=scored, best scored h=257 (GOOD) |
| `te` | T1/P1, base=scored, best scored h=445 (ACCEPTABLE) | T1/P1, base=scored, best scored h=486 (ACCEPTABLE) |
| `th` | T2/P1, base=scored, best scored h=117 (GOOD) | T1/P1, base=scored, best scored h=466 (ACCEPTABLE) |
| `tl` | T1/P1, base=scored, best scored h=203 (GOOD) | T1/P1, base=scored, best scored h=261 (GOOD) |
| `tr` | T1/P1, base=scored, best scored h=125 (GOOD) | T1/P1, base=scored, best scored h=545 (NOT_RECOMMENDED) |
| `uk` | T1/P1, base=scored, best scored h=124 (GOOD) | T1/P1, base=scored, best scored h=139 (GOOD) |
| `ur` | T2/P1, base=scored, best scored h=228 (GOOD) | T2/P1, base=scored, best scored h=496 (ACCEPTABLE) |
| `vi` | T1/P1, base=scored, best scored h=13 (EXCELLENT) | T1/P1, base=scored, best scored h=117 (GOOD) |
| `zh-CN` | T3/P1, base=scored, best scored h=2 (EXCELLENT) | T3/P1, base=scored, best scored h=34 (EXCELLENT) |
| `zh-TW` | closed pre-plan cap (T4, legacy 4) | closed pre-plan cap (T4, legacy 4) |

## Final per-tag outcomes — non-working (162 tags)

State partition (exactly one per tag): **capped-before-plan 50**, **attempted-failed 111**, **refinable-closed 0**, **promotion-candidate 1**. Cell notation T/P/pre = total valid attempts / proper canonical attempts / pre-plan attempts. A tag is capped-before-plan when all its cells already had >=3 pre-plan attempts; attempted-failed when it has >=1 proper canonical attempt and no accepted promotion candidate; refinable-closed is reserved for eligible tags with no proper attempt and a recorded coverage exclusion (0 here); promotion-candidate requires an accepted ladder comparison from a decision.

| Tag | State | index-translate-9b | translategemma-12b | Notes |
|---|---|---|---|---|
| `aa` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ab` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 mech[gapN2/A0,gapN2/C1,gapP3/A0] |  |
| `ae` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ak` | attempted-failed | T1/P1/pre0 mech[gapN4/C2] | T3/P3/pre0 |  |
| `am` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `an` | attempted-failed | T3/P3/pre2 | T3/P3/pre2 |  |
| `as` | capped-before-plan | T4/P0/pre4 | T3/P1/pre3 |  |
| `av` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ay` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `az-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `az-Cyrl` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ber-Latn` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ber-Tfng` | attempted-failed | T1/P1/pre1 mech[gapN6/A0,gapN6/C1,gapP3/A0,gapP3/C1] | T3/P3/pre2 | index-translate-9b:mechanical-exclusion |
| `bh` | attempted-failed | T3/P3/pre3 | T2/P2/pre2 | translategemma-12b:no-floor-no-signal |
| `bi` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `bjn-Arab` | capped-before-plan | T4/P3/pre4 | T9/P8/pre9 |  |
| `bjn-Latn` | capped-before-plan | T4/P3/pre4 | T4/P3/pre4 |  |
| `bm` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `bm-Latn` | capped-before-plan | T4/P3/pre4 | T4/P3/pre4 |  |
| `bm-Nkoo` | capped-before-plan | T4/P3/pre4 | T9/P8/pre9 |  |
| `bo` | attempted-failed | T3/P3/pre2 | T2/P2/pre2 | translategemma-12b:no-floor-no-signal |
| `br` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `ccp-Cakm` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ccp-Latn` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `ce` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `ch` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `cr` | attempted-failed | T1/P1/pre0 mech[gapN2/C1] | T3/P3/pre0 |  |
| `crh-Cyrl` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `crh-Latn` | attempted-failed | T3/P1/pre2 | T3/P1/pre2 |  |
| `cu` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `cv` | attempted-failed | T3/P1/pre2 | T3/P1/pre3 |  |
| `dz` | attempted-failed | T3/P2/pre3 | T2/P1/pre2 mech[gapP3/A0,gapP3/C1] | translategemma-12b:mechanical-exclusion |
| `ee` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `eo` | attempted-failed | T3/P1/pre2 | T3/P1/pre2 |  |
| `fa-AF` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `ff` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ff-Adlm` | attempted-failed | T3/P3/pre3 | T3/P3/pre2 |  |
| `ff-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `fj` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 mech[gapN1/A0,gapP2/A0] |  |
| `fo` | attempted-failed | T3/P2/pre1 | T3/P2/pre1 |  |
| `fy` | attempted-failed | T2/P1/pre1 | T3/P2/pre1 |  |
| `ga` | attempted-failed | T2/P1/pre1 | T2/P1/pre2 | translategemma-12b:no-floor-no-signal |
| `gn` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `grt-Beng` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 mech[gapN3/A0] |  |
| `grt-Latn` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `gv` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `ha` | capped-before-plan | T4/P3/pre4 | T3/P2/pre3 |  |
| `ha-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ho` | attempted-failed | T3/P3/pre1 | T6/P6/pre6 |  |
| `hoc-Deva` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `hoc-Wara` | attempted-failed | T3/P3/pre0 | T5/P5/pre5 |  |
| `hz` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ia` | attempted-failed | T3/P2/pre2 | T3/P2/pre1 |  |
| `ie` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `ig` | attempted-failed | T3/P2/pre1 | T3/P3/pre0 |  |
| `ii` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `ik` | attempted-failed | T0/P0/pre0 mech[gapN4/A0,gapN4/C1,gapN4/C2] | T3/P3/pre0 | index-translate-9b:mechanical-exclusion |
| `io` | attempted-failed | T3/P3/pre2 | T3/P3/pre2 |  |
| `iu` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `iu-Cans` | capped-before-plan | T4/P3/pre4 | T4/P3/pre4 |  |
| `iu-Latn` | capped-before-plan | T4/P3/pre4 | T4/P3/pre4 |  |
| `ji` | attempted-failed | T3/P3/pre1 | T3/P3/pre1 |  |
| `ka` | attempted-failed | T3/P2/pre1 | T3/P2/pre1 |  |
| `kg` | attempted-failed | T2/P2/pre1 | T6/P6/pre6 |  |
| `ki` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `kj` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `kk-Arab` | attempted-failed | T2/P2/pre2 | T3/P3/pre3 | index-translate-9b:no-floor-no-signal |
| `kl` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `kr` | attempted-failed | T3/P2/pre1 | T3/P2/pre1 |  |
| `ks` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ks-Deva` | capped-before-plan | T3/P3/pre3 | T8/P8/pre8 |  |
| `ku` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ku-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ku-Cyrl` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ku-Yezi` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `kv` | attempted-failed | T2/P2/pre0 | T1/P1/pre0 mech[gapN2/C2] |  |
| `kw` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ky` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ky-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ky-Latn` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `la` | attempted-failed | T3/P2/pre1 | T2/P1/pre1 |  |
| `lg` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `lif-Deva` | attempted-failed | T3/P3/pre3 | T3/P3/pre2 |  |
| `lif-Limb` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ln` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `lu` | attempted-failed | T2/P2/pre1 | T3/P3/pre1 |  |
| `mg` | capped-before-plan | T3/P3/pre3 | T4/P4/pre4 |  |
| `mg-Arab` | attempted-failed | T2/P2/pre2 | T3/P3/pre2 | index-translate-9b:no-floor-no-signal |
| `mh` | attempted-failed | T3/P3/pre0 | T2/P2/pre0 |  |
| `mi` | capped-before-plan | T3/P0/pre3 | T3/P1/pre3 |  |
| `mn` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `mn-Mong` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `mni-Beng` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `mni-Mtei` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ms-Arab` | capped-before-plan | T6/P3/pre6 | T5/P3/pre5 |  |
| `na` | attempted-failed | T3/P3/pre1 | T2/P2/pre0 mech[gapN5/C2] |  |
| `nd` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ndc-Latn` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `ndc-ZW` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ng` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `nr` | attempted-failed | T2/P2/pre2 | T2/P2/pre2 | index-translate-9b:no-floor-no-signal; translategemma-12b:no-floor-no-signal |
| `nv` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `ny` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `oj` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `om` | attempted-failed | T3/P2/pre1 | T2/P1/pre1 |  |
| `os` | attempted-failed | T3/P3/pre3 | T3/P3/pre2 |  |
| `pa-Arab` | capped-before-plan | T6/P3/pre6 | T5/P3/pre5 |  |
| `pi` | attempted-failed | T3/P3/pre3 | T3/P3/pre2 mech[gapP3/A0] |  |
| `pi-Deva` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `pi-Mymr` | attempted-failed | T3/P3/pre3 | T2/P2/pre1 |  |
| `pi-Sinh` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `pi-Thai` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `qu` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `rhg-Latn` | attempted-failed | T1/P1/pre0 mech[gapN5/A0,gapN5/C1] | T3/P3/pre0 |  |
| `rhg-Rohg` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `rn` | attempted-failed | T3/P3/pre2 | T3/P3/pre2 |  |
| `rw` | attempted-failed | T3/P3/pre0 | T3/P3/pre0 |  |
| `sa` | attempted-failed | T3/P3/pre1 | T5/P5/pre5 |  |
| `sat-Latn` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `sat-Olck` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `sc` | promotion-candidate | T2/P2/pre1 | T3/P3/pre0 | PROMOTION CANDIDATE gapN6/C2/translategemma-12b |
| `sd-Deva` | capped-before-plan | T5/P4/pre5 | T11/P10/pre11 |  |
| `sd-Khoj` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `se` | attempted-failed | T3/P3/pre0 | T2/P2/pre1 |  |
| `sg` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `sn` | attempted-failed | T3/P2/pre2 | T2/P1/pre1 |  |
| `so-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ss` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 mech[gapN5/A0,gapP2/A0,gapP2/C1] |  |
| `st` | attempted-failed | T3/P2/pre1 | T2/P2/pre1 |  |
| `sw` | attempted-failed | T3/P2/pre1 | T2/P1/pre1 |  |
| `sw-KE` | attempted-failed | T3/P2/pre1 | T3/P2/pre1 |  |
| `sw-TZ` | attempted-failed | T3/P2/pre1 | T3/P2/pre1 |  |
| `tg-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `ti` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `tk-Cyrl` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `tn` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `to` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `ts` | attempted-failed | T2/P2/pre0 | T0/P0/pre0 mech[gapN3/C1,gapN3/C2] | translategemma-12b:mechanical-exclusion |
| `tt` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `tt-Latn` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `tw` | attempted-failed | T2/P2/pre1 | T3/P3/pre0 |  |
| `ty` | attempted-failed | T2/P2/pre0 | T1/P1/pre0 mech[gapN4/C1] |  |
| `ug` | capped-before-plan | T4/P3/pre4 | T5/P4/pre5 |  |
| `ug-Cyrl` | attempted-failed | T3/P3/pre3 | T2/P2/pre2 | translategemma-12b:no-floor-no-signal |
| `unr-Beng` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `unr-Deva` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `uz` | capped-before-plan | T5/P4/pre5 | T5/P4/pre5 |  |
| `uz-Arab` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `uz-Cyrl` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `uz-Latn` | capped-before-plan | T7/P3/pre7 | T8/P3/pre8 |  |
| `ve` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `vo` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `wa` | attempted-failed | T2/P2/pre0 | T3/P3/pre0 |  |
| `wo` | capped-before-plan | T3/P3/pre3 | T3/P3/pre3 |  |
| `wo-Arab` | attempted-failed | T2/P2/pre2 | T3/P3/pre3 | index-translate-9b:no-floor-no-signal |
| `xh` | attempted-failed | T3/P2/pre1 | T2/P2/pre1 |  |
| `xsr-Deva` | attempted-failed | T2/P2/pre0 | T2/P2/pre0 |  |
| `xsr-Tibt` | attempted-failed | T2/P2/pre0 | T1/P1/pre0 mech[gapN3/C1] |  |
| `yi` | attempted-failed | T3/P3/pre1 | T2/P2/pre0 |  |
| `yo` | attempted-failed | T2/P1/pre1 | T2/P1/pre1 |  |
| `za` | attempted-failed | T3/P3/pre1 | T3/P3/pre0 |  |
| `zu` | attempted-failed | T2/P1/pre1 | T2/P1/pre1 |  |

## Promotion candidate list and required approval

Decisions across all 15 waves produced **one accepted ladder cell**:

- **`sc | translategemma-12b`** — wave `gapN6`, arm **C2**, 24-word candidate text (sha256 `e7c7fe9dfe3954476db2dc061c7abd1c0cacdaa9edb65104f6f9aa45b3d8da01`): “Render natural standard Sardinian app text with concise action labels, familiar Sardinian terms for settings and alerts, and a consistent polite tone across dialogs.”
  - Baseline verdict: harm 3320, derived tier NOT_RECOMMENDED, script fidelity 2.5, placeholder integrity 9.55; candidate verdict: harm 510, derived tier ACCEPTABLE, harmRate 0.115909, script fidelity 9.77, placeholder integrity 10.0.
  - Paired ladder: harmDrop 2810, floorHarm 810, better 32 / worse 4, row-paired McNemar p 3.725e-9, Holm-adjusted p 0.0001204, planned family 62 comparisons; all ladder gates pass (evaluable, floorMeasured, dualBound, dominance, harmDrop, abstention, significant, provenance).
  - Canonical verdict: `eval/runs/steering-gapN6-C2/verdicts_v3/translategemma-12b/sc.json` (instrument ec907e04beca07b5, reviewer openai/gpt-6.2-sol/medium, schema 3, -opt model, temp 0); translation: `eval/runs/steering-gapN6-C2/translations/translategemma-12b/sc.json`; arms: `eval/steering/arms_gapN6.json`; decision: `eval/reports/steering_gapN6_decision.json`. Candidate canonical tier is ACCEPTABLE with script fidelity >= 9.0 and placeholder integrity >= 7.0 (bar-crossing/rescue evidence), but paired acceptance rests on the ladder gates above.
  - Target-level `sc` is **not** accepted on both families: `acceptedTargets: []`; only the `translategemma-12b` cell passed.

### Phase 5 confirmation (completed 2026-12-18)

The operator's repeated instruction to continue the plan without stopping, after the exact one-candidate list was produced (with prior quota/retry instruction), was recorded as approval for the exact one-candidate Phase 5 confirmation spend (no shipping). Pre-registration: `eval/steering/steering_gap_phase5_confirmation_plan.json`.

- **Candidate:** `sc|translategemma-12b`, gapN6/C2, 24-word text sha `e7c7fe9dfe3954476db2dc061c7abd1c0cacdaa9edb65104f6f9aa45b3d8da01`. Outcome rule pre-registered: PASS iff `scored`, derived tier >= ACCEPTABLE, script fidelity >=9.0, placeholder integrity >=7.0; two-draw agreement settles, disagreement requires one third fresh draw, persistent split is unsettled/INDETERMINATE (never a capability verdict).
- **Budget:** base 1 fresh generation (44 local strings) + 1 canonical judge call; retry ceiling +1 fresh generation + judge only on split/mechanical invalid response; hard cap 2 judge calls / 88 local strings. **Used 1 judge call (~$0.032276), 44 local strings; no retry.** Visible-console runner PID 10028, watcher completed exit 0.
- **Fresh independent generation D1 (`gapC1/D1`):** `eval/runs/steering-gapC1/D1/translategemma-12b/sc.json` completed 44/44 rows in 153.9 s (local, `translategemma:12b-opt`, temp 0, top_p 1, num_ctx 2048, num_predict 512, raw delivery, directive sha `e7c7fe9d…`). Staged to `eval/runs/steering-gapC1-D1/translations/translategemma-12b/sc.json` (translation sha `7ed4fb20e6f9067f76ef0ca7f0de77341ae78ffe4c42c2fff03caafc7023d192`, distinct from original `e0829b0c…`).
- **Fresh canonical confirmation verdict:** `eval/runs/steering-gapC1-D1/verdicts_v3/translategemma-12b/sc.json` — `scored`, harm **414**, harmRate 0.094091, derived tier **ACCEPTABLE**, script fidelity **10.0**, placeholder integrity **10.0**, instrument `ec907e04beca07b5`, reviewer `openai/gpt-6.2-sol`/medium, schema 3, canonical model/prompt/options. Original `gapN6/C2` verdict was PASS (harm 510, ACCEPTABLE, script 9.77, placeholder 10.0).
- **Settlement:** both independent generations PASS -> **SETTLED, confirmed**. No third draw was triggered.
- **Script/delivery audit:** pass on both draws against expected `sc` profile script `Latin`: original 44/44 rows Latin (rate 1.0), confirmation 44/44 rows Latin (rate 1.0); threshold >50%.
- **Promotion record:** `eval/steering/steering_gap_promotions.json` (sha256 `55380d08c50b087b8b6ac911533830c0b48ad54ade51c5e785b01f98d3c916b0`, sidecar `.sha256`), bound to live ledger sha `2f4a11a5…` and arms/lint `arms_gapN6.json`; `steering_gap_promotion_candidates.json` updated to confirmed. `check_steering_gap_promotions.js` reports **8 passed / 0 failed**, `CONFIRMED_PROMOTIONS 1`; `--self-test` passes including confirmation mutation; literal file mutation (`SETTLED` -> `unsettled`) fails checker (exit 1), exact restore passes (exit 0). Confirmation evidence: `eval/reports/steering_gap_phase5_confirmation_result.json`, `eval/reports/steering_gap_phase5.log`, `eval/reports/steering_gapC1.log`.
- **No shipping at plan close:** this plan ended at confirmed promotion record. On 2026-12-18 the operator separately authorized shipping `sc` after live re-settlement; see `eval/reports/small_hybrid_delivery_2026-12-13.md` for the shipped state.

## Verification evidence

- `eval/scripts/verify_steering_gap_result.js` (injection-proven, updated for Phase 5): **62 passed / 0 failed** on real records; includes Phase 5 promotions sidecar, single-candidate binding, SETTLED/confirmed settlement, two independent canonical confirmation verdicts/translations, script audit and 1/2 confirmation budget checks; `--self-test` passes. Literal mutation tests: deleting one ledger attempt fails (exit 1), exact restore passes; promotion mutation (`SETTLED` -> `unsettled`) fails `check_steering_gap_promotions.js` (exit 1), exact restore passes (exit 0). Phase 5 verify log: `eval/reports/steering_gap_phase5_verify_result.log`.
- `eval/scripts/check_steering_attempt_ledger.js`: **9,474 passed / 0 failed** (all 10 legacy roots scanned; attempts/cells/candidate pool consistency).
- All 15 wave coverage checkers (`check_measurement_coverage.js --round=...`) exit 0; all 15 `verify-verdicts`/`mark-done` gates exit 0 (mechanical exclusions included); all 15 wave `_wave_done.json` present.
- `eval/steering/steering_gap_final_exclusions.json`: binds final ledger sha; 209 eligible cells = 196 phase-attempted + 13 recorded exclusions (4 mechanical, 9 no-floor/no-signal), no overlap and no silent gap.
- Protected paths: `git rev-parse HEAD` = `c4842d56002a84f393b98779365a44862daaaccc`; `git diff` and `git status --porcelain` over `eval/dataset/routing_dataset.json`, `eval/dataset/custom_steering_instructions.json`, `src/main`, `src/generated` are empty.
- `eval/scripts/check_steering_gap_promotions.js`: **8 passed / 0 failed**, `CONFIRMED_PROMOTIONS 1`; `--self-test` passes (mutating candidate text fails; removing confirmation verdicts / unsettling confirmation fails). Confirmed candidate `sc|translategemma-12b` validated against live ledger, arms and unique confirmation evidence; no shipping authorization implied.
- Arm lints: 15/15 arms files linted, all candidate texts pass with 0 rejected; 468 Phase 0/1 texts and 107 Phase 4 fresh texts were separately linted (see plan log); every wave plan has frozen `baseCalls`/`hardCapCalls` and `maxCallsByRun`.

