import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_steering_decision.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)


# The decision script now refuses an unregistered round, so every fixture must pre-register itself exactly as a
# real round does: rule, families, cohort, arms hash, holmN. That is the point of the enforcement.
rep("""function build(round, { baseRows, candRows, replicateRows, secondFamilySame = true, candStatus, baseStatus, candLanguageRows, replicateTranslation }) {""",
    """function writeRoundPlan(round, { rule = 'ladder', shipping = [] } = {}) {
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${round}`);
  fs.mkdirSync(dir, { recursive: true });
  const armsPath = path.join(ROOT_FX, `arms_${round}.json`);
  const plan = {
    round,
    rule,
    families: FAMILIES,
    cohort: ['kg'],
    arms: ['A1'],
    shipping,
    holmN: 2,                       // one arm x one tag x two families
    armsSha256: sha256File(armsPath),
    createdAt: new Date().toISOString(),
    fixture: true,
  };
  fs.writeFileSync(path.join(dir, '_round_plan.json'), JSON.stringify(plan, null, 2) + '\\n');
}

function build(round, { baseRows, candRows, replicateRows, secondFamilySame = true, candStatus, baseStatus, candLanguageRows, replicateTranslation }, planOpts = {}) {""",
    'writeRoundPlan helper')

rep("""  const arms = armsFile(round, tags);
  writeSample(round, FAMILIES.flatMap(f => [`${f}|kg`, `${f}|ho`]));
  return arms;""",
    """  const arms = armsFile(round, tags);
  writeRoundPlan(round, planOpts);
  writeSample(round, FAMILIES.flatMap(f => [`${f}|kg`, `${f}|ho`]));
  return arms;""",
    'build writes the plan')

# The clear scenarios must pre-register the rule they use.
rep("""  const arms = build('fxclear', { baseRows, candRows: rowsFor([]) });""",
    """  const arms = build('fxclear', { baseRows, candRows: rowsFor([]) }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });""",
    'fxclear plan')
rep("""  const arms = build('fxclearmajor', { baseRows, candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } } });""",
    """  const arms = build('fxclearmajor', { baseRows, candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } } }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });""",
    'fxclearmajor plan')
rep("""  const arms = build('fxclearnew', { baseRows, candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } } });""",
    """  const arms = build('fxclearnew', { baseRows, candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } } }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });""",
    'fxclearnew plan')
rep("""  const arms = build('fxclearconf', { baseRows: rowsFor([2, 4]), candRows: rowsFor([]) });""",
    """  const arms = build('fxclearconf', { baseRows: rowsFor([2, 4]), candRows: rowsFor([]) }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });""",
    'fxclearconf plan')
rep("""  const arms = build('fxclearguard', {
    baseRows,
    candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } },
  });""",
    """  const arms = build('fxclearguard', {
    baseRows,
    candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } },
  }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });""",
    'fxclearguard plan')

io.open(p, 'w', encoding='utf-8').write(s)
print('fixtures pre-register their rounds')
