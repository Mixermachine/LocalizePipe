1. **High — unsupported universal claim remains.** `steering_compensation_sensitivity.md` says every arm failed the cleanliness clause, but only **76/88** comparisons failed `abstentionAndCompensationBothBounds`; **12 passed**. Abstention also contributes to failures, so the universal causal wording is unsupported. Replace it with: “76/88 comparisons failed the priced clause; all 88 failed at least two independent gates, and none passes the complete rule at any tested weight.” Emit `pricedGateFailures: 76` so this statement is reproducible.

2. **Medium — `failsOnlyCompensation` is logically wrong for accepted rows.** `rows.filter(r => r.otherGatesPass).length` also counts rows passing both the independent and priced clauses. Use `rows.filter(r => r.otherGatesPass && !r.passesIf[0]).length`. The current value happens to remain zero.

3. **Medium — empty or duplicate round selections can still publish false censuses.** `--rounds=` produces a successful zero-comparison report; repeated rounds double-count rows. Before loading, require `ROUNDS.length > 0` and `new Set(ROUNDS).size === ROUNDS.length`, failing otherwise.

4. **Medium — the whitelist does not enforce the complete gate schema.** Extra keys fail, but a missing priced gate can still yield `wouldPassUnderCreditWeight` entries; missing independent gates are misreported as observed failures. Require `Object.keys(c.gates)` to equal exactly `[...INDEPENDENT_GATES, PRICED_GATE]` as a set, rejecting missing as well as unknown keys.

5. **Low-Medium — bound diagnostics remain incomplete.** Credit headroom exists only in JSON, while neither artefact records per-bound `U` comparisons; consequently the Markdown’s `no` still cannot be attributed to credit versus abstention. Emit per-bound baseline/candidate `U` or `abstentionPass`, and print per-bound headroom and abstention status in the Markdown.

6. **Low — DeepSeek finding 3’s provenance portion is incomplete.** No `decideSha256` is recorded. Add it explicitly as the **current** decision-script hash, alongside each decision’s stored `identity.instrument`/`identity.policy`; do not present the current hash as proof of which version generated historical decisions.

ready-with-fixes
