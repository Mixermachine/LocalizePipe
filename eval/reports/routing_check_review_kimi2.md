1. **High — (a) The bound still trusts the writer’s `families.*.J`, not the verdict tree** (`check_routing_opportunity.js:127-136`). Confirmed **13/13** with fabricated default criticals and a changed headline:
   ```js
   // JSON
   const r = d.rows.find(r => r.tag === 'aa');
   r.families['translategemma-12b'].J = 42;
   r.defaultJ = 42; r.secondJ = 38; r.gap = 26; r.gainVsDefault = 30;
   d.sumDefaultJ = 1667; d.boundVsDefault = 37.0;
   ```
   ```js
   // Markdown
   md = md.replace('Critical rows under the default: **1657**',
                   'Critical rows under the default: **1667**')
     .replace('**36.6 %**', '**37.0 %**')
     .replace('| aa | 4916a343 | translategemma-27b | 12 | 32 | 32 | 20 | yes |',
              '| aa | 4916a343 | translategemma-27b | 12 | 38 | 42 | 26 | yes |');
   ```

2. **High — (a) Ranked-table contents remain unparsed** (`check_routing_opportunity.js:329-343`). Only row count, instrument-hash shape, and truncation are checked. Confirmed **13/13**:
   ```js
   md = md.replace(
     '| aa | 4916a343 | translategemma-27b | 12 | 32 | 32 | 20 | yes |',
     '| aa | 4916a343 | translategemma-12b | 32 | 12 | 32 | -20 | no |'
   );
   ```
   Additionally, `d.validated.excluded.find(e => e.tag === 'iu-Latn').gap = 999` escapes because the fold-2 entry overwrites fold 1 in the exclusion-gap `Map` at lines 296-297.

3. **High — (a)(b) The percentage guard still has a one-word bypass** (`check_routing_opportunity.js:317`). Any production claim containing “estimate” is sanctioned. Confirmed **13/13**:
   ```js
   md += '\nThis estimate proves routing removes 99 % of critical rows in production.\n';
   ```
   The disclaimer assertions at lines 309-312—`not an achieved result`, `upper bound` plus `optimistic by construction`, `never be added`, and `not shippable`—remain tautological for writer-generated output. Likewise, `mixed-instrument exclusion is disclosed with a count` always succeeds on writer output because the writer unconditionally emits both the heading and count; the global `md.includes(String(count))` does not reconcile that sentence.

4. **Medium — (c) Neither narrative document is covered.** The checker never opens §7b-sexies or the night report, so none of their sentences is defended. This includes the plan’s “91 of 230 languages mix…”, “They agree on the total…”, “What the data supports is a direction…”, and regression-history/degenerate-corpus claims; and the night report’s “705 cells written of 920 planned”, “Closed: 911 of 920”, audit-clean, failure-class, and dual-hardware-profile assertions.

not-ready
