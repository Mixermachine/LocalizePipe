import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()

def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)

# ---- finding 1: provenance must resolve the per-family text, or a textByFamily arm hashes the empty string.
rep("""  const spec = (armsPack.arms[arm] && armsPack.arms[arm][tag]) || null;
  const text = spec ? String(spec.text || '') : '';""",
"""  const spec = (armsPack.arms[arm] && armsPack.arms[arm][tag]) || null;
  // A per-family directive is the direction of travel (§11): the judged bytes for this cell come from
  // textByFamily[family] when it exists, and only then from the flat text. Reading `text` alone hashed the empty
  // string for every per-model arm, which failed provenance and axis delta and silently refused the best cells.
  const text = spec ? String((spec.textByFamily && spec.textByFamily[family]) || spec.text || '') : '';""",
    'provenance per-family text')

# ---- finding 10: the ladder must keep the dual bound that §6.2 requires.
rep("""      floorMeasured: selfFlip[family].floorMeasured === true && selfFlip[family].harmFloorMeasured === true,""",
"""      floorMeasured: selfFlip[family].floorMeasured === true && selfFlip[family].harmFloorMeasured === true,
          // §6.2: the 129 ambiguous currency rows must not move from ok to uncertain under a candidate. The ladder
          // rule stored boundsOk and then never gated on it, so a candidate could be accepted by shifting them.
          dualBound: boundsOk === true,""",
    'ladder dualBound gate')

# recompute() must agree with the new gate
rep("""    && Object.values(r.gate7).every(Boolean);
}""",
"""    && (r.ladder ? r.ladder.gates.dualBound === true : true)
    && Object.values(r.gate7).every(Boolean);
}
""",
    'recompute dualBound')

io.open(p, 'w', encoding='utf-8').write(s)
print('patched: per-family provenance, ladder dual bound')
