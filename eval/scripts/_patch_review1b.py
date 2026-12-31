import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()

def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)

# ---- finding 2a: shipping may name several families for one tag (one per model), not one.
rep("""const SHIPPING = new Map(String(arg('shipping', '') || '').split(',')
  .map(x => x.trim()).filter(Boolean)
  .map(x => { const i = x.indexOf(':'); if (i < 0) fail(2, `--shipping entry "${x}" is not tag:family`); return [x.slice(0, i), x.slice(i + 1)]; }));""",
"""// --shipping may name several families for the same tag: the unit of a decision is the (arm, tag, family) cell,
// not the language. One family per tag forced the artefact to mean "works on both models", which is the cross-model
// veto the plan removed.
const SHIPPING = new Map();
for (const entry of String(arg('shipping', '') || '').split(',').map(x => x.trim()).filter(Boolean)) {
  const i = entry.indexOf(':');
  if (i < 0) fail(2, `--shipping entry "${entry}" is not tag:family`);
  const tag = entry.slice(0, i), family = entry.slice(i + 1);
  if (!SHIPPING.has(tag)) SHIPPING.set(tag, new Set());
  SHIPPING.get(tag).add(family);
}""",
    'shipping multi-family')

rep("""const isGated = (c) => SHIPPING.size === 0 || SHIPPING.get(c.tag) === c.family;""",
"""const isGated = (c) => SHIPPING.size === 0 || Boolean(SHIPPING.get(c.tag) && SHIPPING.get(c.tag).has(c.family));""",
    'isGated set membership')

# ---- finding 2b: the primary artefact is the accepted CELL, not the accepted language.
rep("""const selectedByTag = new Map();
for (const t of targets.filter(x => x.accepted)) {
  const best = selectedByTag.get(t.tag);
  if (!best || t.totalDrop > best.totalDrop || (t.totalDrop === best.totalDrop && t.words < best.words)) {
    selectedByTag.set(t.tag, t);
  }
}
for (const t of targets) {
  if (!t.accepted) { t.selected = false; continue; }
  t.selected = selectedByTag.get(t.tag) === t;
  if (!t.selected) t.unselectedBecause = `another arm for ${t.tag} had a larger drop (rule: one arm per target per round)`;
}""",
"""// One arm per (tag, family) cell: a per-model text wins or loses on its own cell, and a second arm for the same
// cell is the only thing that can displace it.
const selectedByCell = new Map();
for (const t of targets) {
  for (const f of t.families) {
    if (!f.accepted) continue;
    const key = `${t.tag}|${f.family}`;
    const best = selectedByCell.get(key);
    if (!best || (f.drop || 0) > (best.drop || 0)) selectedByCell.set(key, { arm: t.arm, tag: t.tag, family: f.family, drop: f.drop });
  }
}
const acceptedCells = [...selectedByCell.values()];
for (const t of targets) {
  // Language-level acceptance is reported, never gated: it is true only when every gated family passed, which is a
  // fact about coverage, not a condition a per-model text has to meet.
  t.selected = t.families.some(f => f.accepted === true);
  if (!t.selected) t.unselectedBecause = 'no gated cell passed';
}""",
    'acceptedCells')

rep("""  shipping: Object.fromEntries(SHIPPING),""",
"""  shipping: Object.fromEntries([...SHIPPING].map(([tag, fams]) => [tag, [...fams].sort()])),
  acceptedCells,
  acceptedCellCount: acceptedCells.length,""",
    'summary acceptedCells')

io.open(p, 'w', encoding='utf-8').write(s)
print('patched: multi-family shipping + acceptedCells')
