import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()
old = """comparisons.forEach((r) => {
  r.holmN = holmN;
  const i = pIndex.get(r);"""
new = """comparisons.forEach((r) => {
  // The clear rule decided this comparison row by row; carrying a Holm-adjusted p it never computed would
  // overwrite that decision with undefined.
  if (RULE === 'clear') { r.holmN = null; r.pAdj = null; return; }
  r.holmN = holmN;
  const i = pIndex.get(r);"""
assert old in s, 'anchor'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('pAdj loop guarded for clear')
