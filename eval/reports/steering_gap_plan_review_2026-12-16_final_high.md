Partial output before timeout:
**VERDICT: READY**

**MATERIAL findings:** none.

**Non-material notes (verified against current files):**
1. `eval/scripts/build_steering_attempt_ledger.js:248` — `countedForCap` is not coerced to boolean: `(directiveSha || noTextCandidate)` returns the 64-char hash for legacy text rows. 360 legacy `verdictRows`/`attempt.observations` carry a string instead of `true`. Truthiness preserves all counts (968 attempts, checker 5002/0) and no current consumer uses strict `=== true`; recommend `Boolean(...)` at next ledger rebuild.
2. `eval/reports/steering_gap_phase1_2026-12-16.md:62` and `steering_gap_audit_2026-12-16.md:143` say “all candidate texts 22–57 words”; actual max is 70 (`ar|9b`, `ar|12b` = 70; `lv` = 61). All are inside the enforced `max(20, base+3)..70` windows (0 preflight violations; 304 zero-baseline texts are 22–29). Report wording only. Plan line 121 still cites old checker count 4990/0 vs actual 5002/0.
3. `eval/scripts/build_steering_gap_rounds.js:753` slices `attemptKeys` to 3 for exclusion reasons, so 16 exclusions on 4–6-attempt cells state the correct total but list only 3 keys; full keys remain in `ledger.cells[*].attemptKeys`.
4. `eval/scripts/decide_steering_arms.js:496-531` — for 8 asymmetric C2 tags in gapN1/N4/N5/N6, the C2 arm exists at tag level but not for the need-1 family, so decide will emit a spurious `candidate cell missing` comparison and set `provisional:true`. Conservative only: p=1, not accepted, Holm N unchanged.
5. `eval/reports/steering_gapW1.dry.log` is stale (old 17-cell/46-word build); current preflight passes. Dry logs are not consumed by the runner.
6. 11 modern counted candidate attempts (`bjn-Latn`, `sa`, `tt-Latn`, `uz-Cyrl` small cells; `cnr-Cyrl` heavy) have directive text equal to the current shipped directive because those historical candidate arms were later shipped. They are retained by recorded candidate axis, consistent with the documented legacy-only baseline-equality guard. If global text-equ