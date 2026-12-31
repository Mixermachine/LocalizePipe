Baseline re-verified (repo untouched; probes ran on throwaway copies in `eval/reports/`, all deleted): `check_routing_opportunity.js` **12/12**, `mutate_routing_checks.js` **14/14 caught + control passes** (M1/M2b/M3/M5/M8/M9/M11/M12/M14/M15/M16/M17/M18, M13). I then attacked the suite directly — every escape below was **empirically confirmed** to pass 12/12.

**1. High — (a) The fold table's `routed` / `improved` / `worsened` / `tied` are never derived from `fold.rows`.** `check_routing_opportunity.js:196` only asserts `improved + worsened + tied === routed` — three filters summed against one stored field — while the sign-test block (line 186) recomputes `better`/`worse` from rows. The two blocks are never cross-checked, so a consistent lie passes. Escapes (12/12 both ways):
```
patch A (json):  d.validated.routed = 10; d.validated.improved = 10; d.validated.worsened = 0; d.validated.tied = 0;
patch B (md):    summarize_routing…md: "| 1 (even→odd) | 129 | 8 | 75 | 53 | 6 | 16 |" → "| 1 (even→odd) | 129 | 8 | 175 | 153 | 6 | 16 |"
```
Rendered table then claims 175 routed/153 better for fold 1 while the stored rows say 75/53 and the sign test says 53 vs 6. Fix: assert `fold.routed === rows.filter(r=>r.routed).length` and each of `improved/worsened/tied` against `rows.filter(r=>r.routed && sign(delta)===…)`, and require `fold.improved === fold.signTest.better`.

**2. High — (a) The rendered sign-test p and rendered per-language gaps are free text; `md.includes(String(n))` is a substring test.** Line 208/212 reconciles only 8 headline numbers and the artefact's own `signTest.p` (M15 caught). The md cells are unpinned. Escapes:
```
md: "53 vs 6, p = 1.75e-10" → "53 vs 6, p = 0.90"        (fold rendered as insignificant)
md: "- iu-Latn (gap 11)"   → "- iu-Latn (gap 0)"          (exclusion rationale falsified)
```
Only a total disappearance of a headline number is caught (36.6 → 3.6 was caught solely because `36.6` left the file). Fix: parse the fold table and require each rendered cell to equal the artefact field, and the sign test rendered as `better + " vs " + worse + ", p = " + p.toExponential(2)`; same for each `- ${tag} (gap ${gap})` line.

**3. Medium — (a) The joint per-fold agreement counts are unverified, and they carry the load-bearing sentence.** `sameFamilyChosen`, `routedBothFolds`, `routedEitherFold` appear in `md:30` ("the same family is chosen in 70 of 129… only 40 by both") and decide whether the reader believes choices are unstable, but nothing recomputes them. Escape:
```
patch: d.joint.sameFamilyChosen = 129; d.joint.routedBothFolds = 85; d.joint.routedEitherFold = 85;
```
The md then renders "85 routed by either fold, only 85 by both, same family chosen in 129 of 129" immediately followed by the writer's unconditional "The folds agree on the total, not on the individual choices" — a self-contradiction the suite blesses. Fix: recompute all three from `heldOut`/`heldOutSwap` keyed by tag (the data is in the artefact).

**4. Medium — (a) The cohort partition is a sum, not a partition; a language can be reassigned or dropped invisibly.** `check…js:80` checks only `pure + mixed + noDefault + single === total`. Membership of `excludedNoDefault` and `singleFamily` — both re-derivable from the verdict tree (`families` count per tag, presence of the default) — is never checked, and `d.rows.length` is never tied to `languagesInstrumentPure` or to the caption's denominator. Two escapes:
```
patch A: d.excludedNoDefault = ['pi']; d.singleFamily = { count: 1, languages: ['fj'] };   // fj has 2 families, no default
patch B: d.rows = d.rows.filter(r => !(r.defaultJ === 0 && r.bestJ === 0));
         d.cleanUnderPostHocBest = d.rows.filter(r => r.bestJ === 0).length;   // 130 rows vs "top 40 of 137"
```
Patch A passes because `md.includes(String(1))` is trivially true; the md still prints "single family: 0 (none)". Patch B passes because `caption[2]` ("of 137") is captured at line 232 and never compared with `d.rows.length`. Fix: derive `singleFamily`/`excludedNoDefault` sets from the verdict tree and require equality; assert `d.rows.length === d.languagesInstrumentPure === Number(caption[2])`.

**5. Medium — (b)/(c) Four tautologies, one fail-open detector, and three legitimate-run breakages.**
- Tautologies (cannot fail on data): `/never add/` on `d.joint.note` (`:216`) and `/never be added/` in md (`:217`) match the writer's own literals; `/not shippable/` (`:245`), `/not an achieved result/` + `/upper bound/…/optimistic by construction/` (`:222-223`) are emitted unconditionally by both writer branches; `improved+worsened+tied===routed` (finding 1).
- Fail-open: the unqualified-claim guard is a 6-phrase lexicon (`:225`). Confirmed escape: append `Routing removes 36.6 % of critical rows in the fleet this quarter.` — "removes" is absent from `deliver|saves|fewer criticals in production|will remove|has achieved`, so 12/12 pass. A statement-form check (any sentence containing a number + %/criticals outside the sanctioned upper-bound lines) is needed, not more lexicon.
- (c) Legitimate future runs that fail:
  - **Fold-sum substring collision.** `:210` `md.includes(String(foldSum))` — a run with nets `11 + 11` fails "markdown quotes the sum of the two folds" because line 23 always renders "Each fold scores **22** of the 44 rows". Any small non-zero sum collides.
  - **Nothing scorable (all cells `language_failure`, or no default anywhere).** `d.rows = []` makes `:191` `bound vs default` throw `bound null != NaN` and `:215` `joint … != NaN` (both divide by zero); confirmed empirically. The writer already models this shape (`boundVsDefault = null`, `meanPerLanguageOverFullRows = null`).
  - **One instrument in the fleet.** `:100` `if (!(d.mixedInstrument.count >= 1)) throw 'the purity filter is inert'` turns a clean single-instrument run into a failure, and `:98`'s `md.includes(String(single))` fails whenever `singleFamily.count` happens not to appear elsewhere in the md.
  - Fine as-is: margin 1 → `perHalf=1`, margin 4 → `perHalf=2` (no assertion breaks); ties skipped correctly for `bestFamily`; **zero routed** is now handled properly — nothing-routed fold returns before the sum guard, and the `foldSum !== 0` guard removes the spurious zero-sum trip (Kimi-2's fix verified).

ready-with-fixes
