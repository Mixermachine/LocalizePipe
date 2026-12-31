import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)


# ---- rank-0 boundary: a major unreadable row is better than a critical one, and that has to be visible.
rep("""      const adjusted = severity === 'critical' ? Math.max(0, codeRank - 1)
        : severity === 'major' ? codeRank
          : Math.min(4, codeRank + 1);""",
"""      // Rank 0 codes clamp, so critical and major were identical and a critical->major downgrade in an unreadable
      // row produced no rank change at all. The operator order says such a downgrade IS an improvement (§7c-A), so a
      // major rank-0 defect occupies rank 1.
      const adjusted = severity === 'critical' ? Math.max(0, codeRank - 1)
        : severity === 'major' ? (codeRank === 0 ? 1 : codeRank)
          : Math.min(4, codeRank + 1);""",
    'rank-0 major boundary')

# ---- brevity guard: invert the row that actually inherits omission, never a global counter.
rep("""    const rb = rowRanks(b.v), rc = rowRanks(c.v);""",
"""    const unrankedB = new Set(), unrankedC = new Set();
    const rb = rowRanks(b.v, unrankedB), rc = rowRanks(c.v, unrankedC);
    const rowsByCodes = (v) => {
      const m = new Map();
      for (const row of v.rows || []) m.set(Number(row.r), new Set(((row.codes || []).map(c => String(c.code)))));
      return m;
    };
    const codesB = rowsByCodes(b.v), codesC = rowsByCodes(c.v);""",
    'row code maps')

rep("""        // Brevity guard: newly inheriting omission/truncation is not an improvement. Without this, "output less" buys
        // an unreadable -> form transfer for free.
        if (rankC === 3 && rankB !== 3) { better = Math.max(0, better - 1); suppressed++; }""",
"""        // Brevity guard: newly inheriting omission or truncation is not an improvement. It used to decrement a global
        // `better` counter for every form-ranked row, which could cancel an unrelated improvement on another row and
        // counted an ok->form regression as nothing. Now the guard acts on the row that inherited the omission and
        // records it as a regression for that row.
        const inherited = ['omission', 'truncation', 'untranslated']
          .some(code => (codesC.get(row) || new Set()).has(code) && !(codesB.get(row) || new Set()).has(code));
        if (inherited && rankC > rankB) {
          better--;
          worse++;
          suppressed++;
        }""",
    'per-row brevity guard')

rep("""        dominanceOk, better, worse, brevitySuppressed: suppressed,""",
"""        dominanceOk, better, worse, brevitySuppressed: suppressed,
        unrankedBaseline: [...unrankedB], unrankedCandidate: [...unrankedC],""",
    'unranked reporting')

io.open(p, 'w', encoding='utf-8').write(s)

# ---- lint rejection keys must keep the family.
p2 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s2 = io.open(p2, encoding='utf-8').read()
old2 = """const lintRejected = new Set((lintPack.rejected || []).map(r => `${r.armId}|${r.tag}`));"""
new2 = """// A rejection may name one family (a per-family text) or none (the whole arm/tag).
const lintRejected = new Set((lintPack.rejected || []).flatMap(r => (r.family
  ? [`${r.armId}|${r.tag}|${r.family}`, `${r.armId}|${r.tag}`]
  : [`${r.armId}|${r.tag}`])));"""
assert old2 in s2, 'lintRejected anchor'
s2 = s2.replace(old2, new2, 1)
io.open(p2, 'w', encoding='utf-8').write(s2)
print('rank-0 boundary, per-row brevity guard, lint family keys')
