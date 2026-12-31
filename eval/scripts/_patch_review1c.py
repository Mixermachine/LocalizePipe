import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()
old = """  acceptedTargets: targets.filter(t => t.selected).map(t => `${t.arm}/${t.tag}`),"""
new = """  // Language-level list kept for readers of older reports; the decision itself is `acceptedCells`.
  acceptedTargets: targets.filter(t => t.selected).map(t => `${t.arm}/${t.tag}`),
  acceptedCellList: acceptedCells.map(c => `${c.arm}/${c.tag}/${c.family}`),"""
assert old in s
s = s.replace(old, new, 1)
old2 = """md.push(`Accepted targets: ${summary.acceptedTargets.join(', ') || 'none'}`);"""
new2 = """md.push(`Accepted cells: ${summary.acceptedCellList.join(', ') || 'none'}`);"""
assert old2 in s
s = s.replace(old2, new2, 1)
io.open(p, 'w', encoding='utf-8').write(s)

# test: the unit of acceptance is now the (arm, tag, family) cell, so a one-family win IS accepted —
# and the absent family must still be reported.
p2 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_steering_decision.js'
s2 = io.open(p2, encoding='utf-8').read()
old3 = """  const d = readDecision('fxonefam');
  assert.deepStrictEqual(d.acceptedTargets, []);
  const missing = d.targets[0].families.find(f => f.family === FAMILIES[1]);
  assert.ok(missing && missing.invalid, 'the absent family must be reported, not ignored');"""
new3 = """  const d = readDecision('fxonefam');
  // A per-model text is decided on its own cell: a win on one family is an accepted CELL even when the other family
  // was never measured. What must not happen is the absent family going unreported.
  assert.deepStrictEqual(d.acceptedCellList, ['A1/kg/translategemma-12b']);
  const missing = d.targets[0].families.find(f => f.family === FAMILIES[1]);
  assert.ok(missing && missing.invalid, 'the absent family must be reported, not ignored');"""
assert old3 in s2
s2 = s2.replace(old3, new3, 1)
io.open(p2, 'w', encoding='utf-8').write(s2)
print('acceptedCellList + one-family test updated')
