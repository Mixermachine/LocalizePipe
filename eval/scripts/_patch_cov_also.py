import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_measurement_coverage.js'
s = io.open(p, encoding='utf-8').read()

old = """const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
if (!fs.existsSync(roundDir)) fail(2, `no measurement round at ${path.relative(ROOT, roundDir)}`);

// tags -> families measured
const measured = new Map();
for (const arm of fs.readdirSync(roundDir)) {
  const armDir = path.join(roundDir, arm);
  if (!fs.statSync(armDir).isDirectory()) continue;
  for (const family of fs.readdirSync(armDir)) {
    const famDir = path.join(armDir, family);
    if (!fs.statSync(famDir).isDirectory()) continue;
    for (const f of fs.readdirSync(famDir)) {
      if (!f.endsWith('.json')) continue;
      const tag = f.replace(/\.json$/, '');
      if (!measured.has(tag)) measured.set(tag, new Set());
      measured.get(tag).add(family);
    }
  }
}"""
new = """// Coverage is a property of the language across the programme, not of one directory. A cell measured in an earlier
// round still covers its family; requiring it again in this round would make the gate a reason to re-buy judgements.
const ROUNDS = [ROUND, ...String(arg('also', '') || '').split(',').map(x => x.trim()).filter(Boolean)];
const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
if (!fs.existsSync(roundDir)) fail(2, `no measurement round at ${path.relative(ROOT, roundDir)}`);

// tags -> families measured
const measured = new Map();
for (const round of ROUNDS) {
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${round}`);
  if (!fs.existsSync(dir)) { console.error(`note: round ${round} not found, ignored`); continue; }
  for (const arm of fs.readdirSync(dir)) {
    const armDir = path.join(dir, arm);
    if (!fs.statSync(armDir).isDirectory()) continue;
    for (const family of fs.readdirSync(armDir)) {
      const famDir = path.join(armDir, family);
      if (!fs.statSync(famDir).isDirectory()) continue;
      for (const f of fs.readdirSync(famDir)) {
        if (!f.endsWith('.json')) continue;
        const tag = f.replace(/\.json$/, '');
        if (!measured.has(tag)) measured.set(tag, new Set());
        measured.get(tag).add(family);
      }
    }
  }
}"""
assert old in s, 'rounds anchor'
s = s.replace(old, new, 1)
s = s.replace("console.log(`round ${ROUND}: ${measured.size} tags × ${FLEET.length} families`);",
              "console.log(`round ${ROUND}${ROUNDS.length > 1 ? ` (+ ${ROUNDS.slice(1).join(', ')})` : ''}: ${measured.size} tags × ${FLEET.length} families`);", 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('coverage reads across rounds')
