import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()

old = """  round: ROUND, baseline: BASELINE,"""
new = """  // The rule is part of the record. Without it a second invocation with the other rule overwrote the first and no
  // reader could tell which rule produced an acceptance.
  rule: RULE,
  round: ROUND, baseline: BASELINE,"""
assert old in s
s = s.replace(old, new, 1)

# Refuse a silent rule switch on the same round + suffix.
anchor = """const summary = {"""
new2 = """// A round decided under one rule may not be silently re-decided under another: that is how a candidate gets
// "declared before measuring" in a plan and chosen after measuring in practice.
{
  const suffix = arg('out-suffix', '');
  const prior = path.join(ROOT, 'eval', 'reports', `steering_${ROUND}_decision${suffix ? `_${suffix}` : ''}.json`);
  if (fs.existsSync(prior)) {
    const old = readJson(prior);
    if (old && old.rule && old.rule !== RULE) {
      fail(8, `${path.relative(ROOT, prior)} was decided with --rule=${old.rule}, this run is --rule=${RULE}`
        + ' — use a distinct --out-suffix and keep both files, or re-run with the rule the round declared');
    }
  }
}

const summary = {"""
assert anchor in s
s = s.replace(anchor, new2, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('rule recorded and rule-switch refused')
