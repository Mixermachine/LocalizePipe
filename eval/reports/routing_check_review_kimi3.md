1. **High — compared-language membership is still not re-derived or checked for uniqueness.**  
   `check_routing_opportunity.js:109-123` validates each row and the row count, but never compares `d.rows.map(r => r.tag)` with the instrument-pure set derived from verdicts. This mutation passes all 14 checks: `lu` and `mni-Mtei` both have default/best masses `25/22`, gap `3`, and lie outside the rendered top 40; fold rows remain untouched.

   Exact mutation-harness patch:
   ```diff
   +// M31: replace a compared language with a duplicate having identical masses.
   +add('m31-duplicate-compared-language', () => {
   +  const d = clone(baseJson);
   +  const i = d.rows.findIndex(r => r.tag === 'mni-Mtei');
   +  d.rows[i] = clone(d.rows.find(r => r.tag === 'lu'));
   +  return d;
   +});
   +
    // M5: a null bound with the sums zeroed — the shape that passes every `Math.abs(NaN - x) > tol` comparison.
   ```
   Thus a language can silently disappear from the ranked corpus while the bound, count, markdown, and narratives remain unchanged.

2. **Medium — exclusion gaps and reasons remain self-attested.**  
   At `check_routing_opportunity.js:307-327`, the “expected” gaps come from the two fold exclusion arrays, not from `d.rows`/verdicts. Changing both folds and both markdown renderings together escapes. Reasons are likewise checked only for non-emptiness.

   Exact mutation-harness patch:
   ```diff
   +// M32: the same fabricated exclusion gap in both folds and both renderings.
   +add('m32-exclusion-gap-collusion', () => {
   +  const d = clone(baseJson);
   +  for (const fold of [d.validated, d.validatedSwap]) {
   +    const e = fold.excluded.find(x => x.tag === 'iu-Latn');
   +    if (e) e.gap = 999;
   +  }
   +  return d;
   +}, () => baseMd
   +  .replaceAll('iu-Latn (gap 11)', 'iu-Latn (gap 999)')
   +  .replace('| iu-Latn | 11 |', '| iu-Latn | 999 |'));
   +
    // M8: the artefact reads as an achieved result while keeping its disclaimer.
   ```

3. **Medium — narrative “reconciliation” is substring presence, not claim reconciliation.**  
   `check_routing_opportunity.js:399-407` requires only six tokens somewhere in each document. Fold counts and agreement claims can be falsified while every required token remains elsewhere. For example, this misleading plan mutation still passes 14/14:
   ```diff
   -| fold agreement | 85 routed by either · 40 by both · same family in 70/129 |
   +| fold agreement | 85 routed by either · 85 by both · same family in 129/129 |
   ```
   The same exposure applies to the night report’s fold-agreement table and prose. The current published figures themselves agree with the artefact; the defect is that the new guard does not defend them against regression.

**ready-with-fixes**
