# Languages no model could translate — `regen-2026-12-04`

2026-12-06T11:38:41.525Z. Evidence from verdicts only; no new translation and no new judgement.

**Blocking is a coverage decision, not a quality decision.** A language enters the strict list only when every family failed *and* every steering arm that ever ran on it also produced zero usable rows. Anything weaker stays on a watchlist, because a language one model can partly translate is coverage worth keeping.

- languages examined: **230** (over 22 steering runs)
- no family produced a usable row in this run: **17**
- of those, every steering arm also failed: **16**
  - confidently failed (abstention share ≤ 0.25, output was wrong): **14**
  - judge declined (abstention share > 0.25): **2** — no usable rows, but **not evidence the model cannot translate**
- of those, steering did produce rows: **1** (not blocked — the prompt found a way)
- partially translatable but at least half the families failed: **25** (watchlist)

## Block candidates — output was confidently wrong

| language | families failing | best family | rows ok | critical | abstain share | steering best ok |
|---|---|---|---|---|---|---|
| ae | 2/4 | index-translate-35b | 0 | 44 | 0 | never ran |
| bm | 1/3 | index-translate-9b | 0 | 41 | 0.068 | never ran |
| bm-Nkoo | 3/4 | index-translate-35b | 0 | 44 | 0 | 0 |
| hoc-Wara | 3/4 | index-translate-35b | 0 | 39 | 0.114 | 0 |
| ii | 4/4 | index-translate-35b | 0 | 43 | 0.023 | never ran |
| iu | 2/4 | index-translate-35b | 0 | 38 | 0.136 | never ran |
| iu-Cans | 2/4 | index-translate-35b | 0 | 37 | 0.159 | never ran |
| iu-Latn | 3/4 | index-translate-35b | 0 | 37 | 0.136 | never ran |
| ki | 2/4 | index-translate-35b | 0 | 42 | 0.045 | never ran |
| kr | 1/4 | index-translate-35b | 0 | 43 | 0.023 | never ran |
| lif-Limb | 3/4 | index-translate-35b | 0 | 42 | 0.045 | never ran |
| mni-Mtei | 2/4 | index-translate-35b | 0 | 44 | 0 | never ran |
| ng | 2/4 | index-translate-35b | 0 | 37 | 0.159 | never ran |
| sg | 2/4 | index-translate-35b | 0 | 37 | 0.159 | never ran |

## Judged undetermined — do not block on this evidence

| language | families failing | best family | critical | abstain share |
|---|---|---|---|---|
| oj | 0/4 | index-translate-35b | 18 | 0.432 |
| za | 1/4 | index-translate-35b | 20 | 0.545 |

## Failed here, but a steering arm produced rows

| language | best ok under steering | evidence |
|---|---|---|
| bjn-Arab | 3 | steering-phase2a-A1/translategemma-12b |

## Watchlist (partially translatable, at least half the families failed)

| language | families failing | best family | rows ok |
|---|---|---|---|
| aa | 2/4 | translategemma-27b | 1 |
| ee | 2/4 | translategemma-12b | 1 |
| ho | 2/4 | index-translate-35b | 1 |
| hz | 2/4 | translategemma-27b | 1 |
| kj | 2/4 | translategemma-27b | 1 |
| mh | 2/4 | index-translate-35b | 1 |
| pi | 3/3 | translategemma-27b | 1 |
| to | 2/4 | translategemma-12b | 1 |
| ab | 2/4 | translategemma-27b | 2 |
| grt-Latn | 2/4 | index-translate-9b | 2 |
| sat-Latn | 3/4 | index-translate-35b | 2 |
| ve | 2/4 | index-translate-9b | 2 |
| vo | 2/4 | translategemma-12b | 2 |
| av | 2/4 | translategemma-27b | 3 |
| ce | 2/4 | translategemma-27b | 3 |
| ks-Deva | 4/4 | translategemma-12b | 3 |
| kv | 2/4 | translategemma-27b | 3 |
| unr-Deva | 3/4 | translategemma-27b | 4 |
| ks | 3/4 | translategemma-12b | 5 |
| sd-Deva | 3/4 | translategemma-12b | 5 |
| ch | 2/4 | translategemma-27b | 6 |
| cu | 3/4 | translategemma-27b | 6 |
| ms-Arab | 2/4 | translategemma-27b | 6 |
| sa | 3/4 | translategemma-12b | 6 |
| tn | 2/4 | translategemma-27b | 7 |
