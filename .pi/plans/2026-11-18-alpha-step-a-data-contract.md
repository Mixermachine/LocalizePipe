---
title: "Alpha Step A — Data contract & provenance"
status: draft
created: "2026-11-18T13:42:33.460Z"
type: feature
---

# Step A — Data contract & provenance

**Parent**: [alpha index](2026-11-18-alpha-routing-and-supplied-steering.md) · **Status: implemented, commit outstanding** · **Touches `src/`: no** · **Quota: none**

## Objective

Produce the one committed, deterministic dataset every later step generates from, with provenance strong enough to answer "which run measured this cell, under which directive and prompt?".

## Depends on

Nothing. This is the root of the chain.

## Scope

### Implemented (exporter v2, verified)

- **A-1 Stamps and identity.** Per cell: source run, generation, score, stored tier, derived tier, sub-scores, knockout + reason, stamp, reviewer model, prompt template id. Top-level `datasetVersion` + `contentHash` over the full payload.
- **A-2 Single tier rule.** `deriveTier(score, subScores, knockout)` implementing A4. The judge's `storedTier` is retained only for the discrepancy report (currently **27 cells**).
- **A-3 Mechanical precedence (P0-3/D13).** `steered` is the only eligible non-base source for directive tags; `base` only for tags that ship no directive; `remediated`, `salvage`, `elevation`, `elevated`, `absteer` are **audited variants, never selected**. **48** cells where a discarded variant outranks the selection are listed in the report.
- **A-4 Derived language fields.** `support`, `bestFamily`, `minSufficientFamily`, `aliasOf`, `isSource`, `per-cell evidence`.
- **A-5 Frozen allowlist (D18/P0-8).** Verified read-only; generation exits non-zero on any new negative-priming directive. Regex deliberately excludes bare "without" (6 false positives on `cs`, `et`, `sk`, `th`, `zh`, `zh-CN`).
- **A-6 Quota reality (P0-9).** **220** cells unmeasured; recorded as data, never as a score.
- **A-7 Judge cohort enforced in the exporter (supersedes the 2026-11-18 refresh).** The 15 former-P1 tags *were* measured under the shipped configuration on 2026-11-18 (15:15–17:50), but by `opencode-go/glm-5.3`. The exporter now selects only cells graded by the baseline reviewer and **quarantines** the rest: `ELIGIBLE_REVIEWERS` plus a deterministic report at `.pi/eval_reports/quarantined_judge_cells.md` (rewritten every run, including when the cohort empties). Result: the 60 cells remain `not_measured` and the measurement set is unchanged at **704/924**. **Exception, stated explicitly:** a `null` reviewer is treated as *eligible*, because those 10 cells are a recorded provenance gap (`provenance: 'unstamped'`, listed by `.pi/scripts/audit_provenance.js`), not a second judge — dropping them would silently change the baseline. The 60 translations are intact in `.pi/eval_steeredshipped_translations/`, so the fix costs judge quota only, no GPU time.
- **A-11 Cross-judge evidence (why the cohort rule exists).** The cohort rule rests on **non-comparability, not on demonstrated judge error**. An earlier draft of this plan claimed `de`/`index-translate-35b` was "a demonstrable false knockout" because a token sweep found 0/44 defects. **That claim was wrong and is withdrawn** (gate review 4, finding C1). Reading the stored translations shows real defects the token sweep could not see: `dialog_discard_confirm` normalises to a ~1,148-character **English chain-of-thought dump** instead of German, `btn_discard`'s clean `Entwurf verwerfen` is only the sanitised tail of a ~900-character leak, `paywall_subscription_pricing` drops the literal `$` from `$%s`, and `fmt_search_results` loses its closing quote. The judge's `placeholder_markup_integrity 3` / `script_fidelity 6` are therefore **defensible**, and a token-multiset audit is too narrow to adjudicate output quality. What remains true: the two judges share **no language**, so no offset between them is measurable, and 60 cells cannot be mixed into a dataset where the other 902 were graded by a different reviewer. Quarantine stands on that ground alone; it is a stability decision pending re-judge, not an accusation.
- **A-12 Directive-text provenance gap (new, blocking for honesty of D6).** `custom_steering_instructions.json` was rewritten on 2026-11-18 13:37 (positive canonical phrasing) for **9 tags**: `ar-EG`, `ar-MA`, `sk`, `lv`, `ta`, `zh-CN`, `hi`, `ml`, `jv`. Every selected cell for those tags is a `steered` run stamped **2026-11-11 / 2026-11-12** — i.e. measured against the *previous* directive text — while the export publishes the *new* text as `suppliedDirective`. **The `previous_instruction` breadcrumb is broken:** for 8 of the 9 tags it was recorded *after* the overwrite, so it equals the current instruction and the old wording survives only in git (`ta` is the only tag that retains it). Nothing in a cell recorded which text was sent, so the dataset implied a shipped-configuration match that did not exist. **Now implemented:** every selected cell carries `directiveHash` (sha256 of the directive text in force), `directiveProvenance` (`no-directive` / `measured_under_current_text` / `measured_before_rewrite`) and `provenance` (`stamped` / `unstamped`). **27 cells across the 9 tags are flagged `measured_before_rewrite`**; the popup must not claim a shipped-configuration match for them. `jv/index-translate-9b` is both flagged and unstamped.

## Outstanding

- **A-8 Commit the artifacts (P0-6) — still outstanding.** Untracked and required: `routing_dataset.json`, `directive_lint_allowlist.json`, `p0_tier_derivation_diff.md`, `quarantined_judge_cells.md`, `provenance_audit.md`, `unstamped_cells.json`, `export_routing_dataset.js`, `verify_routing_contract.js`, `audit_provenance.js`, `generate_dashboard.js` is modified, and `custom_steering_instructions.json` is modified but uncommitted. **Commit split decided:** the steering rewrite goes in its own commit (it is an input change that predates this work and A-12 exists because of it), and the dataset + tooling go in a second commit that references the first. Committing them together would bury the directive change inside a "data contract" commit.
- **A-9 Dashboard derives from the export (D7) — DONE.** `generate_dashboard.js` now takes selection, score, tier and knockout from `routing_dataset.json`; verdict files only supply prose for the already-chosen cell. Each row carries `evidence`, `judge`, `selected_run`, `support` and `dataset_version`. The old generator preferred `remediated > steered > base`, i.e. it could report a discarded variant as shipped: correcting that moved **44 categories and 24 tiers**. Two states were added so absence never renders as a quality verdict: `not_measured` (15 languages with no measurement) and `indeterminate` (38 measured-RED with an unmeasured heavy family, incl. `kr`, `am`). Final taxonomy matches the export: `cloud_only` 75 = `UNSUPPORTED_LOCAL`, `indeterminate` 38, `not_measured` 15, `small_viable` 86, `heavy_required` 16, source 1.
- **A-10 Directive length — RESOLVED 2026-11-18.** The 65-word ceiling in `AGENTS.md` #4 is **guidance, not a hard invariant**: not to be exceeded by default, and a significant measured gain may justify an exception after review. Live lengths (`ar` 65, `lv` 56, `tk-Latn` 54, `crh-Latn` 52, `cnr-Cyrl` 47, `et` 46) need no grandfathering clause and no gate enforces a limit; `directiveWords` stays reported.

## Files

`.pi/scripts/export_routing_dataset.js` · `.pi/scripts/verify_routing_contract.js` · `.pi/scripts/audit_provenance.js` · `.pi/scripts/generate_dashboard.js` · `.pi/eval_dataset/routing_dataset.json` · `.pi/eval_dataset/directive_lint_allowlist.json` · `.pi/eval_dataset/unstamped_cells.json` · `.pi/eval_reports/p0_tier_derivation_diff.md` · `.pi/eval_reports/quarantined_judge_cells.md` · `.pi/eval_reports/provenance_audit.md`

## Acceptance criteria

- [ ] `node .pi/scripts/verify_routing_contract.js --regenerate` passes: **23 pass, 0 fail, 3 warn**, exit 0 (verified at `dsv-9ac729aa9e6b612a`). The 3 warns are the recorded gaps below, not silent passes.
- [ ] Two consecutive exporter runs produce byte-identical `routing_dataset.json` **and** `directive_lint_allowlist.json`, and match the committed artifacts.
- [ ] `directive_lint_allowlist.json` carries the **current** `datasetVersion`; a missing or malformed allowlist is a hard failure (exit 4) rather than a silent bootstrap of the current offenders, and the guard runs **before** the dataset is written.
- [ ] The `stats` block is fully recomputed from the cells and compared, because `contentHash` covers only `tierRule`/`modelCatalog`/`languages` (a documented limit, not an oversight).
- [ ] Selection precedence is live: the selected candidate carries `priority` and the verifier requires the highest eligible priority to win — a discarded variant can never be selected.
- [ ] `evidence` agrees with the verdict files on disk in both directions: no eligible file left unselected, no `measured` cell without an eligible file.
- [ ] Every selected cell carries `stamp` and `reviewerModel`, **or** is recorded as `provenance: 'unstamped'`. Currently **10** cells are recorded; `.pi/scripts/audit_provenance.js` exits 0 because 0 gaps are *unrecorded*.
- [ ] `ar` / 12B resolves to `steered 9.06 EXCELLENT`, not the 8.23 variant, **and** `ar`'s directive is byte-identical to the 65-word control snapshot (D14).
- [ ] Coverage matches: **704/924 measured; 220 pending; 196/216/146/146 per family** (231 basis).
- [ ] Every non-baseline-judge cell is quarantined, never selected, and listed in `quarantined_judge_cells.md`, which is rewritten every run (including when the cohort is empty). **Stated exception:** a `null` reviewer stays eligible, because those cells are a recorded provenance gap rather than a second judge; the criterion is that a cell from a *foreign* reviewer can never become `measured`.
- [ ] Every selected cell records the **directive text it was measured with** (`directiveHash`), `directiveProvenance` and `provenance`. **27 cells** across the 9 rewritten tags are flagged `measured_before_rewrite` and must not claim a shipped-configuration match. The breadcrumb is known to be lossy: 8 of those 9 tags lost their old text, so provenance cannot be reconstructed from the steering file.
- [ ] Dashboard regenerated **from the export** and its category counts reproduce the export's support partition (`cloud_only` 75 = `UNSUPPORTED_LOCAL`, `indeterminate` 38, `not_measured` 15). Verdict content **changed** where the old dashboard had preferred a discarded variant — 44 categories and 24 tiers corrected — so "unchanged" was the wrong expectation and is withdrawn.
## Rollback

Delete the generated artifacts and restore the previous dashboard generator from git; no production code is involved.
