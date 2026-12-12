import io

# 1) coverage: a deferral must carry a kind, not just a reason string.
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_measurement_coverage.js'
s = io.open(p, encoding='utf-8').read()
old = """    if (!d.tag || !d.family || !d.reason) fail(4, `exclusion ${JSON.stringify(d)} needs tag, family and reason`);"""
new = """    if (!d.tag || !d.family || !d.reason) fail(4, `exclusion ${JSON.stringify(d)} needs tag, family and reason`);
    // A free-text reason let "could not source strings" (a harness gap) pass as an operator deferral. The kind is what
    // distinguishes a decision from an accident.
    if (!KINDS.has(d.kind)) fail(4, `exclusion ${d.tag}/${d.family} needs kind in ${[...KINDS].join('|')} (got ${JSON.stringify(d.kind)})`);"""
assert old in s
s = s.replace(old, new, 1)
anchor = """// Declarations are read from disk, not from argv"""
assert anchor in s
s = s.replace(anchor, """const KINDS = new Set(['operator-deferral', 'blocklisted-pair', 'not-installed']);
""" + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)

# 2) guard: a guard is a (tag, family) cell, not a whole language across models.
p2 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s2 = io.open(p2, encoding='utf-8').read()
old2 = """const GUARD_TAGS = new Set(String(arg('guard', '') || '').split(',').map(x => x.trim()).filter(Boolean));"""
new2 = """// --guard takes `tag` or `tag:family`. A bare tag guards every family of that tag, which is the cross-model veto
// the plan removed; `tag:family` guards exactly one cell.
const GUARD_SPECS = String(arg('guard', '') || '').split(',').map(x => x.trim()).filter(Boolean);
const guardHit = (tag, family) => GUARD_SPECS.some(g => (g.includes(':') ? g === `${tag}:${family}` : g === tag));"""
assert old2 in s2
s2 = s2.replace(old2, new2, 1)
s2 = s2.replace("""    detail.guard = GUARD_TAGS.has(r.tag);""", """    detail.guard = guardHit(r.tag, r.family);""", 1)
io.open(p2, 'w', encoding='utf-8').write(s2)
print('coverage kind + per-cell guard')
