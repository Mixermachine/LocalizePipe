# Open decisions and pending actions — 2026-12-07

Written so the night's conclusions survive without the console they were reached in. Nothing here is a
measurement; each item says what is decided, what it costs to act, and what blocks it.

## 1. `cnr-Cyrl` — decided non-working locally (no code change yet)

**Decision.** Do not route `cnr-Cyrl`; exclude it from local runs; keep it as a candidate for an online LLM later.

**Recorded in** `eval/language_status.json` (`status: non-working`, `excludeFromRuns: true`,
`cloudOnlyCandidate: true`), which is read by:

| consumer | effect |
|---|---|
| `translate_all_cells.js` | skips the language before claims and retries |
| `check_measurement_coverage.js` | reports `excluded`, not a coverage gap |
| `decide_steering_arms.js` | refuses to decide it (`--allow-excluded` to override) |
| `export_routing_dataset.js` | would emit `UNSUPPORTED_LOCAL`, `isCloudOnly: true`, `bestFamily: null` |

**Evidence** (instrument `ec907e04`, cell `cnr-Cyrl`/`index-translate-35b`, harm = severity-ladder cost):

| configuration | ok | critical | harm |
|---|---|---|---|
| no directive | 33 | 1 | 42 |
| shipped 47-word directive | 29 | 0 | **53** |
| rewrite, lint clean | 30 | 5 `wrong_language` | — |
| Ijekavian as a rule | 30 | 0 | 43 |

**Pending, on purpose:**
- `LanguageRoutingGenerated.kt` is **untouched**. Tonight's only `src/` change on disk is the earlier `sa`
  promotion (`SteeringGenerated.kt`), authorised separately.
- `eval/dataset/routing_dataset.json` is **untouched**: regenerating it produced a 267-line diff (verdict growth
  since the last export), and that regeneration belongs to `.pi/plans/2026-12-06-routing-dataset-v3-ingestion.md`,
  where the veto semantics are still an open operator decision. The export code is ready; the data is not pushed.
- To act later: regenerate the dataset, then the Kotlin; run `LanguageRoutingTest`, `RoutingSnapshotTest`,
  `PromptTemplateTest`.

## 2. Icelandic — measured on 2 of 4 families

**State.** `is`/9b 6.59 (22 ok, 1 critical, 1 abstention); `is`/12b 5.11; `is`/27b old instrument only (5.91);
`is`/35b never translated, never judged.

**Coverage gate is red on purpose:** `node .pi/scripts/check_measurement_coverage.js --round=phase3b` exits 5 with
`is/index-translate-35b` and `is/translategemma-27b` undeclared. No exclusions file was written, because every gap
is "not measured because scope was narrowed", not a cause.

**To close it (4 calls):**
1. re-judge `is`/27b from the existing translation — 1 call;
2. harness fallback so a cell with no baseline can source strings from the corpus, then translate `is`/35b
   (44 free strings) and judge — 1 call;
3. replicate pairs for both — 2 calls, needed only if a decision (not just a rating) is wanted.

## 3. Icelandic quality — untouched work

Nothing this night addressed the six `major` rows on `is`/9b; every arm chased the single critical. If 6.59 is
below the shipping bar, the next round should target majors, on all four families, per AGENTS.md §4.

## 4. Rule and harness (done, for the record)

- `--rule=clear` (row-level defect clearing, confirmation in a second judgement), 15/15 checks.
- Holm family is the number of comparisons a round gates, not a hard-coded 48.
- `--shipping` gates decisions only; `--arm-round` reuses baselines across rounds.
- `seed_round_from_translations.js`; linter single-word corpus check; `textByFamily` per-model directives.
- `check_measurement_coverage.js` — a coverage gate that a rule flag cannot satisfy.

## 5. Known loose ends

- `run_steering_finish.bat` arm-passing is broken (never exercised tonight).
- `judge_pool.js --dry` is still not a real flag; a "dry" run once spent 2 calls.
- Killing a console PID does not kill its node child — a stale `measure` wrote rev-1 cells and the
  directive-freeze check caught it. Kill the node process, not the window.
