import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\plans\2026-12-05-steering-improvement-program.md'
s = io.open(p, encoding='utf-8').read()
idx = s.index("## 11. Scope now: per-LLM steering")
head = s[:idx]

new = """## 11. Scope now: per-LLM steering for `index-translate-9b` and `translategemma-12b`

Operator decision (2026-12-08). This plan optimises **the two small models** - `index-translate:9b-opt` and
`translategemma:12b-opt` - because those are what a developer is most likely to have on disk. `27b` and `35b` get
their own plan later, with the same machinery.

Revised after review pass 1 (deepseek-v4.1-flash:high, verdict *not-ready*). Five blockers were raised; four are
fixed in code or in this section, and the fifth is a product prerequisite named in §11.7 rather than pretended away.

### 11.1 The unit of a decision is the (arm, tag, model) cell

The judge rates each cell on its own. There is no comparison between models anywhere in the instrument, so there
must not be one in the decision either. Implemented, not asserted:

- `decide_steering_arms.js` now emits **`acceptedCells`** - `[{arm, tag, family}]` - as the decision. A per-model
  text is accepted or refused on its own cell, against its own baseline and its own replicate floor.
- `--shipping` is repeatable per tag (`--shipping=is:translategemma-27b,is:index-translate-35b`), so one tag may
  have several gated models. `acceptedTargets` (a language passing on *all* families) is reported, never gated.
- Consequence, stated: a language may carry a good 12b text and no 9b text, or the reverse. Both are ordinary
  outcomes. The model that runs is chosen later, by routing.

### 11.2 Per-model directives, and the cell-level provenance that was broken

Every arm is `textByFamily` - one text per target family, from **that family's own critical rows**. Measured three
times that this is direction, not preference:

| case | the model the text was written for | the same text on another model |
|---|---|---|
| `kg` | 12b harm -77 % | 9b: more broken strings |
| `is` | 27b 5.91 -> 7.16, 0 criticals | 35b: 6.82 -> 6.48, new critical |
| `is` (A_FULL) | 9b 22 -> 24 ok, +2 criticals | 35b: worse (`is_four_family_2026-12-07.md`) |

Review blocker that mattered: `decide_steering_arms.js` read `spec.text` only, so a `textByFamily` arm hashed the
empty string, failed `provenancePresent` and `axisDeltaRecorded`, and was refused **mechanically** - which is what
happened to all four `A_PM` comparisons on 2026-12-07 (`gate7.provenancePresent: false`) while they carried the
night's best results. Fixed: provenance resolves `textByFamily[family] ?? text`, per family, for candidate and
baseline. Verified after the fix: `gate7.provenancePresent: true`, `axisDeltaRecorded: true`.

### 11.3 Coverage: 27b/35b are deferred, and a deferral must say why

Measured here: `index-translate-9b`, `translategemma-12b` - A0, A0 replicate, candidate arms, confirmation.
Not measured here: `translategemma-27b`, `index-translate-35b`.

The deferral is recorded in `eval/runs/steering-<round>/_coverage_exclusions.json` with a `kind`, and the coverage
gate requires one of `operator-deferral` | `blocklisted-pair` | `not-installed`. A free-text "could not source
strings" is a harness gap and is refused - that was the exact failure that silently dropped `is`/35b once.

### 11.4 Cohort: reachable languages, re-screened

Review blocker 4 was decisive: `kg`, `ho`, `sa`, `ks-Deva`, `bjn-Arab`, `hoc-Wara`, `bm-Nkoo` are
`UNSUPPORTED_LOCAL` in `eval/dataset/routing_dataset.json`, every family `NOT_RECOMMENDED`, so `SeverityEvaluator`
returns `RED_FLOOR` and `LocalAiTranslationService` refuses each row for a default user. A winning text there
reaches nobody. The cohort is re-screened to languages the plugin will actually translate.

Screen: `support in {SUPPORTED, INDETERMINATE}`, **both** in-scope families scored, ranked by total criticals, from
`routing_dataset.json` plus the best available verdict per cell (live instrument preferred).

| order | target | support | 12b C / ok | 9b C / ok |
|---|---|---|---|---|
| 1 | `nr` | INDETERMINATE | 13 / 12 | 33 / 2 |
| 2 | `io` | INDETERMINATE | 9 / 14 | 32 / 7 |
| 3 | `bh` | INDETERMINATE | 10 / 13 | 26 / 12 |
| 4 | `dz` | INDETERMINATE | 22 / 2 | 14 / 10 |
| 5 | `os` | INDETERMINATE | 18 / 2 | 14 / 8 |
| 6 | `an` | INDETERMINATE | 5 / 30 | 24 / 17 |
| 7 | `mg` | INDETERMINATE | 17 / 6 | 9 / 15 |
| 8 | `cv` | **SUPPORTED** | 18 / 5 | 6 / 17 |

Excluded, with the reason that excluded them: `kg`, `ho`, `sa`, `ks-Deva`, `bjn-Arab`, `hoc-Wara`, `bm-Nkoo`
(the product refuses them: `RED_FLOOR`), `kr` (0 usable rows in both families), and the blocklisted pairs
(`12b x hoc-Wara`, `12b x bm-Nkoo`).

**`sa` is the reference, not a target.** `sa`/12b was accepted on the corrected rule once its lint record existed
(`eval/reports/steering_phase2f_decision_ladder_sa_lint.json`: harm 2507 -> 566, pAdj 0.00055, holmN 1,
`acceptedCells: ["A3/sa/translategemma-12b"]`). It is the only accepted cell so far and it is already the shipped
text. §7d's "1 acceptance" is conditional on that lint record and is corrected here.

### 11.5 Acceptance: one rule per round, declared before measuring

"Choose a rule per cell" is unenforceable while `RULE` is one global flag. So the round declares one rule, writes it
down, and the decision records it:

- `eval/runs/steering-<round>/_round_plan.json` names the rule, arms, cohort and `holmN`, written before translation.
- `decide` stores `rule` in the decision JSON and **refuses** to re-decide the same round under a different rule
  unless a distinct `--out-suffix` keeps both files. Verified: exit 8, old rule named in the message.
- **This cohort uses `--rule=ladder` for every cell.** Every target carries 5-33 criticals across 44 rows, so none is
  near-ceiling; `clear` belongs to cells with <= 6 stable criticals, which this cohort does not have.
- **Cells whose baseline is `language_failure` get no rule at all.** One synthetic row means `rowRanks` and
  `rowVerdicts` are empty and neither rule can accept anything. They are reported as undecidable and go to the
  translation/blocklist lane, not to a steering arm.
- `--rule=ladder` now also gates the **dual bound** (§6.2), which it previously stored and ignored.

### 11.6 Budget, reconciled

Calls per language: 2 baselines + 2 replicate cells + 2 arms x 2 families + 2 confirmations = **10 calls**.
Cohort of 8: **80 calls, about $2.30** at $0.029/cell. Base 80, retry ceiling 50 % (40), **hard cap 120 calls
(~$3.50)**; exceeding it stops the round and reports.

`expectedFalsePassesUnderNull = 0.05 x holmN` is published in the decision file before any candidate is read.
`holmN` here is 16 gated comparisons (2 arms x 8 tags), i.e. **0.80 expected false accepts** - stated so a lone pass
is not mistaken for a discovered effect. The cost is explicit: at 16 comparisons a 21-vs-9 split cannot pass
(0.043 x 16 = 0.68); only `sa`-class effects can. A one-arm round (8 comparisons) is the alternative, and that is a
scope decision, not a rule change.

### 11.7 Product prerequisite, named

`custom_steering_instructions.json` holds one instruction per language; `SteeringGenerated.directive(tag)` has no
family dimension. A per-model win cannot ship until:

1. the dataset gains `instructionByFamily`, with `instruction` as the language-level fallback;
2. the generator emits it and `directive(tag, family)` resolves family -> language;
3. `LocalAiTranslationService.resolveInstructions` takes the family, which `ModelRouting.familyForTag(modelForRow)`
   already provides at the call site;
4. `LanguageEvidenceReport` and `LanguageRecommendationModels` read the fallback;
5. tests `LanguageRoutingTest` (entry count) and `SteeringInjectionTest` (pair iteration) are updated, plus a guard
   that a family text is never returned for another family.

That is ~5 files and a `src/` write. **It is a prerequisite plan, not a task of this plan.** This plan produces the
evidence and stops at a dataset-level candidate.

### 11.8 Deliberately out of scope

- `27b` and `35b` (own plan, own baselines, own texts).
- Any cross-model comparison, ranking, veto or "no family worse" clause.
- `src/` edits, including the Kotlin of §11.7.
- Re-litigating the acceptance rules; both are implemented and tested (15/15).
- `cnr-Cyrl`: excluded by policy in `eval/language_status.json`.
"""

io.open(p, 'w', encoding='utf-8').write(head + new)
print('section 11 rewritten (rev 2 after review 1)')
