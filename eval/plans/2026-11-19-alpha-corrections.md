---
title: "Alpha corrections: data-driven severity families, honest caveat, directive archaeology"
status: draft
created: "2026-11-19T09:42:45.904Z"
updated: "2026-11-19T09:44:14.816Z"
type: fix
---

# Alpha corrections (items 1, 2, 5; decisions on 3 and 4)

Scope decided by the operator on 2026-11-19. No code is written until this plan is approved.

## Decisions already fixed

- **Item 3 — explicit user choice wins.** `GPU_PREFERRED` keeps sending `num_gpu: 999` and may override a
  machine profile that pins `num_gpu: 0`. If a user picks a configuration that cannot run, that is their
  call. The *default* must stay good, and `AUTO` already sends no placement at all, so a tuned profile
  applies untouched. **No behaviour change; document only.** No warning dialog, no silent correction.
- **Item 2 — the harness caveat is internal, not user-facing.** The dialog exists to explain a language
  verdict; it is not a place to narrate evaluation methodology. Remove it from the UI and keep the
  provenance in the plan, code comments and commit trail.
- **Item 1 — ties are order-independent, and equal quality always runs the smaller model.** An explicit
  comparator decides equal scores, so catalog declaration order can never move a winner. The rule applies
  to routing as well as severity, and it is currently violated there (see Phase 1). A golden snapshot over
  all 231 languages catches drift.
- **Item 6 — untracked `eval/` directories stay untracked.** Out of scope.
- **Temperature stays fixed** in every request (reproducible output is a product decision), even when a
  Modelfile sets one.
- **Item 4 is decided.** Stall detection, 10 minutes of no new verdict file, exit non-zero with no summary, per directory. Details in Phase 4.

---

## Phase 1 — Severity derives its families from the catalog (item 1)

**Why:** `Severity.kt` hardcodes `ALL_FAMILIES` in five places (`:187`, `:191`, `:229`, `:236`, `:265`).
Every other part of the routing layer treats `ModelCatalogGenerated` as the authority. A fifth family, a
deprecated family or a test fixture family would be silently ignored by the RED/upgrade machinery while
being fully visible to routing. This is the one point of Argon's architecture review that survives.

**Work:**
1. One derivation point in `Severity.kt`: the catalog's families where `evaluated && !deprecated`, as ids.
   Membership is a provable no-op — the catalog holds exactly four such families, and the fifth entry
   (`translategemma-4b`) is both `evaluated = false` and `deprecated = true`.
2. Replace all five `ALL_FAMILIES` uses, and rename `allFourMeasured` to something that stays true when a
   fifth family exists.
3. **Ties become order-independent** (operator decision). Equal scores resolve by, in order:
   a. tier rank, higher wins;
   b. smaller `storageGb` — the cheaper model to run on the machine;
   c. `familyId` lexical order, purely for determinism.
   No outcome may depend on list position.
4. **Golden snapshot** (operator decision): a checked-in map of all 231 languages to the family the
   derivation selects, produced once after the change and reviewed before it is committed. Any future
   catalog change that moves a winner fails the build until a person accepts it.
5. **The same rule must hold in routing, and it currently does not.** `ModelRouting.effectiveModel`
   tie-breaks on `.thenByDescending { it.first.storageGb }` — bigger wins — while the comment directly
   above it claims "the SMALLEST family". The comment is right and the code is wrong. Equal tier and score
   must resolve to the smaller model: ascending `storageGb`, then ascending `runtimeGb`, then `familyId`.
6. **Golden snapshot covers routing too**: the derived severity list for all 231 languages *and* the chosen
   family for each mode and language, so a tie-break change cannot slip through unnoticed.
7. Leave `MODES` / `RoutingMode.familyIds` untouched: those are policy, this is inventory.

8. **`bestFamily` gets the same tie-break — approved.** `eval/scripts/export_routing_dataset.js` ranks by
   tier, score, then `familyId`, so on a tie it can name the bigger model while routing runs the smaller
   one. The sort becomes tier desc, score desc, `storageGb` asc, `familyId` asc.
9. **`bestFamily` stays global on purpose, and must not be made mode-aware.** It is not decorative:
   `Severity.kt:242` uses it to choose which *other-mode* family to name in `RED_MODE_CAPPED`, which is
   exactly the cross-mode question it answers. Mode scoping lives in `RoutingMode.familyIds` —
   `SMALL_HYBRID` is `[12b, 9b]`, so the heavy families are never candidates there and the
   smaller-model rule can only choose among the mode's own families. Making `bestFamily` mode-scoped
   would break the one message that depends on it being global.
10. **Say which is which in the dialog.** "Best measured" is across all models; the mode-scoped choice is
    what routing does. Label it so a small-hybrid user is not told a 35B is the best answer for them.

**Data-pipeline consequences of item 8 (this is a shipped-data change):**
- Re-run `export_routing_dataset.js`, which bumps `datasetVersion`; regenerate the Kotlin tables and
  re-verify.
- The `hi` claim (`verify_routing_contract.js`: bestFamily is 9B, never 27B) must still hold; the `be`
  anchor that expects `index-translate-35b` may move to the smaller family and would then be re-pinned
  deliberately.
- `audit_provenance.js` gaps must not increase; the contract verifier must stay at 23 pass / 4 warn / 0 fail.

**Risk:** the comparator may disagree with today's winner for a tied language — `be` is the known case,
where 27B and 35B both score 8.44. Whatever the comparator picks becomes the snapshot, and the anchor
assertions in `SeverityTest` are re-pinned deliberately, with the change named in the commit message
rather than absorbed silently.

**Verification:**
- Derived ids equal the current four, asserted directly, so the derivation is provably a no-op before it
  starts guarding against a fifth family.
- Golden snapshot test over all 231 languages.
- `./gradlew.bat test --tests "*SeverityTest" --tests "*ModePolicyTest" --tests "*LanguageRoutingTest" --no-build-cache --rerun-tasks`
- Full suite `--no-build-cache --rerun-tasks` (a cached green is not trustworthy in this repo).

## Phase 2 — Harness provenance leaves the UI (item 2, revised)

**Why:** This phase was originally "rewrite the caveat so it tells the truth". Operator decision: **do not
show it at all.** It is internal evaluation data, and the evidence dialog exists to explain a language
verdict, not to narrate how the scores were produced. A caveat nobody asked for is noise in the one place
the user went looking for a decision.

**Work:**
1. Remove `HARNESS_CAVEAT` from `LanguageEvidenceReport.html` and from the rendered fields of `Report`. No
   replacement sentence; the section disappears.
2. Record the fact where it is useful: the plan's D16 note, the code comment explaining why the constant
existed, and the commit trail. Auditable, just not on screen.
3. Tests: drop assertions on the caveat sentence; assert that the dialog renders no harness or
   provenance-methodology text, so it cannot creep back in later as "helpful context".

**Verification:** `./gradlew.bat test --tests "*LanguageEvidenceReportTest" --no-build-cache --rerun-tasks`, then the full suite.

## Phase 3 — Recover the eight lost directive texts (item 5)

**Why:** A-12 records that eight directive breadcrumbs were lost in a rewrite; the pre-rewrite text exists
only in git. The generated `SteeringGenerated` ships 119 directives; a lost one means a language ships
with no supplied steering even though one was once written.

**Work:**
1. Extract the pre-rewrite directives from `afa9a37` and enumerate them.
2. Diff against `eval/`'s current directive set and the export's `directives` map. Produce a written
   report first: which languages, which destinations, whether each lost text is recoverable verbatim.
3. Only after the report, decide per language: restore, or record as deliberately dropped. Restoring
   changes the dataset, so it also changes `datasetVersion` and the generated tables.

**Verification (report step):** `node eval/scripts/audit_provenance.js`, `node eval/scripts/verify_routing_contract.js`.
**Verification (if anything is restored):** `node eval/scripts/generate_routing_kotlin.js --check` must be
byte-identical after regeneration, contract verifier must stay at 23 pass / 4 warn / 0 fail, provenance
gaps must not increase, full suite green.

**Result (2026-11-19): nine, not eight.** No directive tags were dropped; nine instructions were rewritten
in place — `sk`, `ar-MA`, `lv`, `zh-CN`, `ar-EG`, `hi`, `jv`, `ta`, `ml` — and those nine languages carry
exactly **27** cells with `directiveProvenance = measured_before_rewrite`, the same 27 the plan already
tracked. The report is `eval/reports/lost_directives_report.md`: old text, new text, and the old wording
with no counterpart in the new.

⏸️ **PAUSE — Phase 3 stops after the report.** Restoring a directive edits evaluation data; the operator
decides then, not now.

## Phase 4 — Steering watcher: stall detection (item 4) — DECIDED

`watch_and_run_steering.js` polls `while (true)` for 231 verdict files per directory with no exit
condition, no stall detection and no partial-result path, so a judge run that dies leaves it spinning
indefinitely.

**Operator decisions (2026-11-19):**

1. **Trigger: stall detection**, not a wall-clock cap. A slow judge keeps running; a dead one is caught.
2. **Threshold: 10 minutes** with no new verdict file. A *new file* is progress — the count increasing,
   not the directory merely being touched.
3. **On giving up: exit non-zero, no summary.** Nothing is written that could later be mistaken for a
   completed run. The failure is the signal; a resume decision is made by a person, not by a file.
4. **Scope: per directory.** Each directory gets its own 10-minute stall budget, so one stuck directory
   cannot starve the rest. The clock resets on entering each directory.

**Work:**
1. Track per directory: expected count, observed count, and the timestamp of the last observed increase.
2. Replace `while (true)` with a loop that exits when the directory is complete or stalled; stall prints
   the directory, the observed/expected counts and the idle duration before exiting non-zero.
3. Keep the existing rolling progress output; add the idle time to it so a stall is visible while it is
   happening, not only after.
4. Threshold is a flag with a 10-minute default, so the stall path can be exercised in a minute rather
   than requiring a ten-minute test.
5. Do not write any summary file on the stall path.

**Verification:**
- `node --check eval/scripts/watch_and_run_steering.js` (this file was part of the migration sweep; a syntax
  error here is silent until run).
- Stall path: point it at a fixture directory that never gains files, with the flag set to 1 minute,
  confirm a non-zero exit, the diagnostic line, and that no summary was written.
- Normal path: a directory that is already complete exits immediately with status 0 and unchanged output.
- Full-suite and script checks from the other phases are unaffected; this file is tooling only.

**Implemented (2026-11-19) — one nuance the decision did not cover.** The VRAM policy runs one model at a
time, so for most of a run three of the four directories are idle *by design*. A literal per-directory
rule would have fired on them immediately. A directory therefore only counts as stalled once it has
started producing (`count > 0`) and is not yet complete; queued models are never blamed. That leaves one
hole the per-directory rule cannot see — the active model finishes and nothing starts the next one, where
every directory is either complete or un-started — so the supervisor also exits when *no* directory has
advanced for the same window. That is a stall check, not a wall-clock ceiling: a slow but progressing run
never trips it.
Added for testability: `--stall-minutes=N` (fractional allowed), `--probe` (one status line, exit 0, never
launches), and `LP_VERDICTS_DIR` as a fixture seam. Verified: a started-but-idle directory exits 1 naming
it and writes no summary; a completed-plus-queued set exits 1 through the no-progress fallback with the
full status line; `node --check` clean.

## Phase 5 — Model plan in the tool window, cost-ordered batches (added 2026-11-19)

Requested after Phase 1–4: show the LLM grouping in the UI, with each group's state next to it, and
order the batches by cost.

**Behaviour change — batch order.** `planExecution` used to emit batches alphabetically by tag, which
could put the 22 GB model first and make the user wait through the longest load for nothing. Batches are
now ordered by `costGb` (the larger of storage and runtime), then storage, then tag. Residency is
unaffected: batches never overlap, and every boundary still unloads.

**New state.** `BatchPhase` (WAITING / LOADING / GENERATING / DONE) and `BatchState` describe one model's
slice of a run. `ExecutionPlan` now carries `batches` and a row→batch map, and the service publishes the
full list on each transition: all WAITING up front, LOADING when a batch's first row is reached,
GENERATING on the first streamed token, DONE at the unload boundary.

**UI.** The tool window renders one line per batch under the status area — `1/2 · index-translate:9b —
Loading · 120 row(s)` with the languages beneath, greyed once done — and the status line reads
`Translating — index-translate:9b: Loading (1/2)` instead of a bare "Translating", which during a
15–40 s load was indistinguishable from a hang.

**Verified live** (opt-in `BatchLifecycleLiveTest`, real daemon): the published sequence was
`9b=WAITING|12b=WAITING`, `9b=LOADING`, `9b=GENERATING`, `9b=DONE`, `12b=LOADING`, `12b=GENERATING`,
`12b=DONE` — cheapest first, one model generating at a time, every phase observed.

**Revised shape (operator request, same day).** The flat block of labels was too wide and showed
languages as a truncated string. It is now a three-level tree above the table: model (expanded) ->
language (collapsed) -> the translations still needing work. Models are what the user waits for, so
they open; 231 expanded languages would be a wall of text. Selecting a translation selects that row in
the table and refreshes the details card. Expansion state is remembered per model (tracked as
*collapsed*, so collapsing everything stays collapsed) and per language (tracked as *expanded*).
The tree rebuilds only when something it shows changes — comparing a signature of phases and pending
per locale-status counts — because the tool window repaints on every streamed token.

Measured at 360 px: 7 visible rows, right edge 279, nothing blank. Outputs:
`build/tmp/model-plan-tree.txt` and `build/tmp/model-plan-tree.png`.

**Preview without an IDE.** The panel needs the IntelliJ platform, so it cannot be instantiated in a
test — but the strings it renders come from `ModelPlanView`, shared by the panel and the test. The test
lays the block out at 460 px and measures what the layout assigns, paints it headlessly, and checks the
pixel bounding box: three batches measure 30 px each (90 px total) and paint inside 318 x 89 of the
460 px column. Outputs for inspection: `build/tmp/model-plan-preview.txt` and
`build/tmp/model-plan-preview.png`.

**Still not verified:** the platform look. `JBLabel` under the user's theme, Darcula colours, HiDPI
scaling and the greyed DONE state are not represented by a plain `JLabel` preview.

## Out of scope, recorded so it is not mistaken for done

- Gemini-judge-bound work: Step G's 30-language gate; P1's 15 languages including `de` and `fr`; the 60
  quarantined cells; re-measuring the index families under a correct harness.
- The ten unstamped cells (needs the original run's metadata).
- Untracked `eval/` directories (operator decision: leave).
- VRAM awareness in `feasibility()`. Profiles improved the answer; a profile-less heavy model can still be
  called feasible and then rescued by the spill-over retry.

## Order and shape

Phase 1, then Phase 2 (both small, both make shipped behaviour honest), then Phase 3's report, then Phase 4.
Phases 1, 2 and 4 are one commit each; Phase 3's report is a file under `eval/` or `.pi/`, not a commit to
`src/`. Nothing starts until the operator approves.