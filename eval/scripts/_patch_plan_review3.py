import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\plans\2026-12-05-steering-improvement-program.md'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)


# ---- finding 11: the cohort table must be the pre-registered one.
rep("""| 6 | `an` | INDETERMINATE | 5 / 30 | 24 / 17 |
| 7 | `mg` | INDETERMINATE | 17 / 6 | 9 / 15 |
| 8 | `cv` | **SUPPORTED** | 18 / 5 | 6 / 17 |""",
"""| 6 | `rn` | INDETERMINATE | 23 / 1 | 8 / 18 |
| 7 | `bo` | INDETERMINATE | 19 / 2 | 11 / 11 |
| 8 | `an` | INDETERMINATE | 5 / 30 | 24 / 17 |

`se` also scores 29 and loses the tie-break on tag order (`an` < `se`) — deterministic, and quoted here so it is a
recorded decision rather than an omission. It is the less useful of the two cells (12b 20 C / 1 ok against `an`'s
5 C / 30 ok), so the tie rule costs headroom; that is noted, not hidden.""",
    'cohort table')

rep("""Excluded, with the reason that excluded them: `kg`, `ho`, `sa`, `ks-Deva`, `bjn-Arab`, `hoc-Wara`, `bm-Nkoo`
(the product refuses them: `RED_FLOOR`), `kr` (0 usable rows in both families), and the blocklisted pairs
(`12b x hoc-Wara`, `12b x bm-Nkoo`).""",
"""Excluded, with the reason that excluded them: `kg`, `ho`, `sa`, `ks-Deva`, `bjn-Arab`, `hoc-Wara`, `bm-Nkoo`
(`RED_FLOOR` in the shipping dataset), `kr` (0 usable rows in both families), `sd-Deva`, `ms-Arab`, `pa-Arab`,
`xsr-Tibt`, `nd`, `fa-AF` (9b is `language_failure`, so the pair cannot be compared), and the blocklisted pairs
(`12b x hoc-Wara`, `12b x bm-Nkoo`). `mg` (26) and `cv` (24) are simply below the cut and are recorded here so the
screen is reproducible.""",
    'excluded list')

# ---- finding 12: multiplicity width is 32, not 16.
rep("""`expectedFalsePassesUnderNull = 0.05 x holmN` is published in the decision file before any candidate is read.
`holmN` here is 16 gated comparisons (2 arms x 8 tags), i.e. **0.80 expected false accepts** - stated so a lone pass
is not mistaken for a discovered effect. The cost is explicit: at 16 comparisons a 21-vs-9 split cannot pass
(0.043 x 16 = 0.68); only `sa`-class effects can. A one-arm round (8 comparisons) is the alternative, and that is a
scope decision, not a rule change.""",
"""Multiplicity is published as two different numbers, because they answer different questions:

- `familywiseFalseAcceptProbabilityUnderGlobalNull: 0.05` - what Holm actually controls, for any width;
- `expectedFalsePassesWithoutMultiplicityControl = 0.05 x holmN` - what we would expect if the correction were dropped.

`holmN` is **32 gated comparisons** (2 arms x 8 tags x 2 families), so the uncorrected expectation is **1.60**, and
the per-test threshold at alpha = 0.05 is about **0.0016**. The consequence is stated plainly: a 21-vs-9 split
(0.043 x 32 = 1.37) cannot pass; only `sa`-class effects can. A one-arm round (16 comparisons) is the alternative,
and that is a scope decision, not a rule change.""",
    'multiplicity numbers')

# ---- finding 17: confirmation calls are not consumed by the ladder rule.
rep("""Calls per language: 2 baselines + 2 replicate cells + 2 arms x 2 families + 2 confirmations = **10 calls**.
Cohort of 8: **80 calls, about $2.30** at $0.029/cell. Base 80, retry ceiling 50 % (40), **hard cap 120 calls
(~$3.50)**; exceeding it stops the round and reports.""",
"""Calls per language: 2 baselines + 2 replicate cells + 4 arm cells = **8 calls** under `--rule=ladder`, which does not
consume confirmation. Cohort of 8: **64 calls, about $1.86** at $0.029/cell. If a cell ever moves to `--rule=clear`
it needs 2 confirmation calls, so the budgeted ceiling is 80 base with 16 confirmation calls available, retry
allowance 50 % (40), **hard cap 120 calls (~$3.50)**; exceeding it stops the round and reports.""",
    'budget confirmation')

# ---- finding 17: suite counts
rep("""Existing suites stay green: instrument 111/111, pool 32/32, console 35/35, decisions 16/16, dashboard 17/17,""",
"""Existing suites stay green: instrument 111/111, pool 36/36, console 35/35, decisions 20/20, dashboard 17/17,""",
    'suite counts section 8')

rep("""- Re-litigating the acceptance rules; both are implemented and tested (15/15).""",
"""- Re-litigating the acceptance rules; both are implemented and tested (20/20), including the pre-registration
  refusals.""",
    'suite counts section 11.8')

io.open(p, 'w', encoding='utf-8').write(s)
print('plan corrected: cohort, multiplicity, budget, suite counts')
