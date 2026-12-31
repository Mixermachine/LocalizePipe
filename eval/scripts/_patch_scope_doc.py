import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()
anchor = " * Usage:\n"
assert anchor in s
banner = """ * ---------------------------------------------------------------------------------------------------------
 * THIS RULE NEVER SCOPES MEASUREMENT. IT ONLY DECIDES WHAT SHIPS.
 *
 * A rule decides which *already measured* candidate the product may use. It must never decide how much gets
 * measured. Measuring fewer models because the rule gates fewer comparisons is backwards: the rule is a filter
 * on evidence, and a filter cannot be allowed to shrink the evidence supply.
 *
 * This is not a style note. On the is/cnr night (2026-12-07) the shipping-family gate inside this file was read
 * as permission to measure Icelandic on 2 of 4 models; is/27b had a translation on disk and needed exactly one
 * judgement, and is/35b was dropped because the harness could not source its strings. The night had unused
 * budget and unused hours. The rule was correct; the inference from the rule to the measurement plan was the
 * error, and it is the error this banner exists to prevent.
 *
 * Operationally:
 *   - --shipping marks a comparison gated or diagnostic. Diagnostic is a DECISION status, never a measurement
 *     instruction.
 *   - Coverage is checked by check_measurement_coverage.js, a separate gate that cannot be satisfied by a rule
 *     argument. A family that is deliberately not measured must be declared there, with a reason.
 *   - If a family cannot be measured for a mechanical reason (missing baseline cell), fixing the harness is the
 *     work. Deleting the cell from the plan is not.
 * ---------------------------------------------------------------------------------------------------------
 *
"""
s = s.replace(anchor, banner + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('banner added')
