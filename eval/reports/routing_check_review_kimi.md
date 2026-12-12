1. **High — (a)(b) Held-out selection remains self-attested.** Exact mutation: `d.validated.rows.find(r => r.tag === 'aa').selectionHalf = 'odd'; d.validated.rows.find(r => r.tag === 'aa').selectionGap = 999;` escapes. `check_routing_opportunity.js:151` only checks the supplied gap against the margin; neither field is recomputed from verdict halves. Additionally, the positive-delta invariant at line 149 is implied by the preceding delta identity, and line 152 is unreachable after the routed/chosen consistency assertion.

2. **High — (c) Zero routed languages causes a spurious failure and an unsupported claim.** With both fold nets legitimately `0`, line 207 searches markdown for `"0"` and inevitably reports that the fold sum was quoted. Thus a sufficiently large margin can fail solely because nothing routed. Simultaneously, the writer’s unconditional “real effect” sentence (`analyse_routing_opportunity.js:320`) survives because line 209 skips the test when both sign tests are null.

3. **Medium — (a)(b) Sign-test probabilities are not verified.** Exact mutation: `d.validated.signTest.p = 0.5;` escapes, leaving markdown’s original `1.75e-10` stale. Line 162 checks only that p is within `[0,1]`; it never recomputes the binomial tail or reconciles the rendered p-value.

4. **Medium — (a)(b) Truncation checking fails open.** Exact mutation: delete every rendered ranked-language row from the markdown while retaining the caption and header. This escapes because lines 220–224 reject only excess rows or rows beyond the claimed cutoff; they never require the first `claimed` rows to appear or `rendered === claimed`.

5. **Medium — (a)(b) Single-family languages disappear without disclosure.** The writer silently skips them at `analyse_routing_opportunity.js:83`, while including them in `languagesTotal`. Exact mutation: `d.languagesTotal += 1;` escapes, simulating one omitted single-family language. The one-sided partition check at line 80 and lack of markdown reconciliation for `languagesTotal` permit unexplained missing languages.

ready-with-fixes
