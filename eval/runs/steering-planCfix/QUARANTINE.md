# QUARANTINE — verdicts produced under a rejected instrument

The eight verdicts in `steering-planCfix-A0/verdicts_v3` and `steering-planCfix-S1/verdicts_v3` were produced while
`judge_v3.js` carried a `format_markup` source-anchoring change. That change was reviewed, then **reverted** to keep
`ec907e04beca07b5` canonical, so these verdicts carry instrument `fbeb18725d15bb72`, which is not the instrument of record.

They are kept only as the record of that experiment:

- **never pool them** with any `ec907e04` table;
- they never formed a complete pair (see the round's `_invalid/` directory), so no tag was scored from them;
- the design they tested is written up in `eval/scripts/lib/judge_v3.INSTRUMENT-TODO.md`.

Deleting this directory changes no result.
