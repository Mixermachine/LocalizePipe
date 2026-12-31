import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)


# --- A: a -opt suffix is a profile, not a different model. The family identity is what must match.
rep("""    modelMatches: Boolean(meta) && meta.model === MODEL_BY_FAMILY[family],""",
    """    // `-opt` is a running profile of the same weights (the plan forbids separating GPU and local runs). Comparing
    // raw tags failed every cell whose translation came from the base tag, which is most of the corpus.
    modelMatches: Boolean(meta) && String(meta.model || '').replace(/-opt$/, '') === String(MODEL_BY_FAMILY[family] || '').replace(/-opt$/, ''),""",
    'modelMatches tolerant of -opt')

# --- B: pick the winning arm per (tag, family) from the measured comparisons, where the effect size lives.
rep("""const selectedByCell = new Map();
for (const t of targets) {
  for (const f of t.families) {
    if (!f.accepted) continue;
    const key = `${t.tag}|${f.family}`;
    const best = selectedByCell.get(key);
    if (!best || (f.drop || 0) > (best.drop || 0)) selectedByCell.set(key, { arm: t.arm, tag: t.tag, family: f.family, drop: f.drop });
  }
}""",
    """const selectedByCell = new Map();
for (const r of comparisons) {
  if (!r.accepted || r.diagnostic) continue;
  const key = `${r.tag}|${r.family}`;
  // The effect size lives on the comparison, not on the target's family summary: comparing a field the summary does
  // not carry made the first accepted arm win regardless of effect.
  const effect = RULE === 'ladder' ? Number((r.ladder && r.ladder.harmDrop) || 0) : Number(r.drop || 0);
  const words = Number((r.wordsForComparison !== undefined ? r.wordsForComparison : r.words) || 0);
  const best = selectedByCell.get(key);
  if (!best || effect > best.effect || (effect === best.effect && words < best.words)) {
    selectedByCell.set(key, { arm: r.arm, tag: r.tag, family: r.family, effect, words });
  }
}""",
    'selection by measured effect')

rep("""  acceptedCellList: acceptedCells.map(c => `${c.arm}/${c.tag}/${c.family}`),""",
    """  acceptedCellList: acceptedCells.map(c => `${c.arm}/${c.tag}/${c.family}`),""",
    'noop')

# --- C: acceptedTargets must mean "every gated family passed", which is what the name says.
rep("""  acceptedTargets: targets.filter(t => t.selected).map(t => `${t.arm}/${t.tag}`),""",
    """  // A language-level pass means every gated family passed. It is reported for readers of older artefacts; the
  // decision is acceptedCells. Deriving it from `selected` made it mean "any family passed".
  acceptedTargets: targets.filter(t => t.families.length > 0 && t.families.every(f => f.accepted === true)).map(t => `${t.arm}/${t.tag}`),""",
    'acceptedTargets semantics')

# --- D: the multiplicity statement was statistically wrong. Holm bounds the chance of ANY false accept at 0.05.
rep("""  expectedFalsePassesUnderNull: Number((0.05 * holmN).toFixed(2)),""",
    """  // Holm controls the family-wise error rate: at most 0.05 probability of any false acceptance, whatever holmN is.
  // The old 0.05 x holmN figure is the expectation WITHOUT multiplicity control and described a different procedure.
  familywiseFalseAcceptProbabilityUnderGlobalNull: 0.05,
  expectedFalsePassesWithoutMultiplicityControl: Number((0.05 * holmN).toFixed(2)),""",
    'FWER naming')

io.open(p, 'w', encoding='utf-8').write(s)
print('decide: model match, selection by effect, target semantics, FWER naming')
