import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()
old = "const allArms = [BASELINE, BASELINE_REPLICATE, ...CANDIDATES];"
new = """// Confirmation arms are staged trees too: they must pass the same identity checks as any other, and they must be
// visible to the tree loader or the clear rule reports "arm not staged" for a tree that exists on disk.
const CONFIRM_TREES = CONFIRM_ARMS.map(a => `${a}r2`);
const allArms = [BASELINE, BASELINE_REPLICATE, ...CANDIDATES, ...CONFIRM_TREES];"""
assert old in s, 'anchor allArms'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('confirm arms loaded')
