import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\plans\2026-12-05-steering-improvement-program.md'
s = io.open(p, encoding='utf-8').read()
marker = "## 11. Refined scope (2026-12-08)"
idx = s.index(marker)
head = s[:idx]

new = """## 11. Scope now: per-LLM steering for `index-translate-9b` and `translategemma-12b` only

Operator decision (2026-12-08). This plan optimises **the two small models** — `index-translate:9b-opt` and
`translategemma:12b-opt` — because those are what a developer is most likely to have on disk. `27b` and `35b` are
**not** part of this plan; they get their own plan later, with the same machinery.

### 11.1 What the judge does, and what this plan therefore does not do

The judge rates **each cell independently**. There is no comparison between models anywhere in the instrument, and
there must not be one in this plan either. Concretely:

- every candidate is accepted or refused **on its own cell**, against its own baseline, with its own replicate
  floor. Nothing is accepted or refused because another model did better or worse;
- a language may end up with a good 9b text and no 12b text, or the reverse, or both, or neither. All four are
  ordinary outcomes and none of them is a "veto" of the other;
- the model that actually runs is chosen **later, at execution time, by routing**. This plan does not choose it and
  does not need to.

This replaces the earlier tier-A/tier-B framing, which invented a cross-model veto. That was a foot gun: it would
have refused a 9b text because a 12b cell disliked a *different* text, which is a comparison the judge never makes.

### 11.2 Coverage, and how 27b/35b are accounted for

Measured in this plan: `index-translate-9b`, `translategemma-12b` — A0, A0 replicate, every candidate arm.

Not measured in this plan: `translategemma-27b`, `index-translate-35b`. This is a **deferral, not a gap and not a
veto**. It is declared, with a reason, in `eval/runs/steering-<round>/_coverage_exclusions.json`, and
`check_measurement_coverage.js` accepts a declared deferral while refusing a silent one (AGENTS §4). When those
models are optimised, they are optimised as their **own** targets: their own baselines, their own texts, their own
decisions. They are never used to justify or block a 9b/12b result.

### 11.3 A directive is a property of one model and one language

Measured three times, always the same shape: the same text that helps one model hurts another.

| case | the model the text was written for | the same text on a different model |
|---|---|---|
| `kg` | 12b harm −77 % | 9b: more broken strings |
| `is` | 27b 5.91 → 7.16, 0 criticals | 35b: 6.82 → 6.48, new critical |
| `cnr-Latn` | 35b 7.16 → 8.52, 0 criticals | 12b: 9 criticals |

So every arm is written as `textByFamily`, one text per target family, from **that family's own critical rows**.
The harness already supports it (`measure_steering_arms.js` freezes each text by sha,
`lint_steering_arms.js` lints every text separately). "No text on this model" is a legal arm value and is the right
answer wherever a text fails.

**Product dependency, stated plainly:** `custom_steering_instructions.json` holds one instruction per language.
Until it holds one per `(language, model family)` with a language-level fallback — and the generated Kotlin resolves
it — none of this plan's wins can ship. That is a `src/` decision. This plan produces the evidence; it does not
perform the change.

### 11.4 Cohort, ordered by what 9b and 12b can actually move

| order | target | why here |
|---|---|---|
| 1 | `kg` | largest measured per-model drop (12b −77 %); needs its 9b cell measured |
| 2 | `ho` | second largest on 12b; 9b has no baseline yet |
| 3 | `sa` | already promoted (A3); its 9b/12b cells are the reference for a shipped entry |
| 4 | `sd-Deva` | 38-word entry exists and still fails — the case most likely to be text-limited |
| 5 | `ks-Deva` | script defect, no entry |
| 6 | `bjn-Arab` | script defect, no entry |
| 7 | `hoc-Wara` | 12b is blocklisted for it (`eval/translation_blocklist.json`), so only 9b can be optimised |
| 8 | `bm-Nkoo` | 12b is blocklisted for it; only 9b can be optimised |

### 11.5 Acceptance, one cell at a time

Each candidate is decided on its own cell. No clause refers to another model, and no result is conditioned on one.

- **`--rule=clear`** (row-level) where the cell is near-ceiling: every stable critical must reach `ok`, no new
  critical, no new major, `ok` up, abstention not up beyond the replicate's own flipping, score not down, and a
  second judgement confirming each cleared row.
- **`--rule=ladder`** (severity harm, corrected over the comparisons the round gates) where the cell still carries
  many defects and a real effect exists.
- The rule for each cell is declared **before** measuring and written in the round report.

### 11.6 Budget

Per language: 2 baselines (9b, 12b) + 2 replicate cells + 2 arms × 2 families = **8 judge calls**.
For the 8-language cohort: **64 calls**, ≈ **$1.86** at the observed $0.029/cell. Base 64, retry ceiling 50 % (32),
hard cap **96 calls ≈ $2.80**; exceeding it stops the round and reports. Translations are local and free.

### 11.7 Deliberately out of scope

- `27b` and `35b`: their own plan, their own baselines, their own texts.
- Any cross-model comparison, ranking, veto or "no family worse" clause.
- Any `src/` change, including the Kotlin the per-model format will need.
- Re-litigating the acceptance rules. Both are implemented and tested (15/15).
- `cnr-Cyrl`: excluded by policy in `eval/language_status.json`.
"""
io.open(p, 'w', encoding='utf-8').write(head + new)
print('section 11 rewritten')
