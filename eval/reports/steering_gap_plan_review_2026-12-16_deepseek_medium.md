# Quick plan review — steering judgement gap

Date: 2026-12-16
Reviewer: `opencode-go/deepseek-v4.1-flash:medium` (subagent, read-only)
Subject: `eval/plans/2026-12-16-steering-judgement-gap.md`

## Verdict: not-ready (3 material findings)

Verified correct by the reviewer: dataset counts (108 SUPPORTED / 162 INDETERMINATE / 1 SOURCE), `sc` and `tk-Cyrl`
as the only fully unmeasured tags, 22 tags with 24 unmeasured shipping cells, the 34 named working-gap tags and
directive split, judge instrument declaration and composition hashes, existence and flags of the named scripts,
tier thresholds and budget arithmetic. The reviewer's own provisional attempt scan gave 107 cells / 63 tags at ≥3
attempts versus this plan's 108 cells / 61 tags.

### Findings

1. **Ledger scan misses the peer meta directory.** `eval/runs/steering-sweep-1-V1/-V2/-T-*` verdicts use meta under
   `eval/runs/<run-without-steering->/meta` (as handled by `export_routing_dataset.js:242-248`), and those metas mix
   regen-format and later-round entries (e.g. 103/265 of `sweep-1-V1/meta` have base model / null directive sha).
   Without a merge/stale rule the ledger counts are not reproducible.
2. **The 4+4 split of the eight directive tags contradicts candidate text pools.** `universal_elevation_candidates.json`
   contains candidate text for `bg,et,tl,ca,gl,pl`; `dv` has a phase5g arm text; `li` has none. The plan's
   "generated-unjudged" split was about candidate *translation* artifacts, not candidate texts, and "30 of 34" was
   ambiguous.
3. **Round-plan/replicate contract under-specified.** `decide_steering_arms.js` requires non-empty `cohort` (plus
   `families`, `arms`, `holmN`, `armsSha256`), and the replicate manifest at
   `eval/runs/steering-<round>-A0r2/_replicate_sample.json`; the plan omitted these exact requirements.

## Fixes applied to the plan

- Phase 0 now names the peer-meta lookup rule, excludes settlement/measurement-only trees from attempt counts, and
  records the provisional 107–108 cells / 61–63 tags discrepancy pending the authoritative ledger.
- The 34-language split now distinguishes candidate translation artifacts from candidate text pools; `ca,gl,pl` have
  candidate texts, `dv` has a phase5g text, `li` has none.
- Phase 1 round-plan requirements now bind `cohort`, `families`, `arms`, `shipping`, `holmN`, `armsSha256`; the
  replicate manifest path is pinned to the `-A0r2` sibling directory.
- Phase 3 planning ceiling widened to ≤220 cells / ≤116 tags (base ≤268, hard cap ≤402) so the provisional-count
  discrepancy cannot cause a cap breach before the Phase 0 ledger freezes exact numbers.
