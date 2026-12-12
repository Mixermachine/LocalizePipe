import io

# M13: assert the behaviours the code now claims, and the pre-registration refusals.
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_steering_decision.js'
s = io.open(p, encoding='utf-8').read()

anchor = """check('a language_failure baseline cannot be accepted even with a large clean-looking drop', () => {"""
assert anchor in s

block = """check('a one-family pass leaves acceptedTargets empty while acceptedCells names the cell', () => {
  const arms = build('fxsem', {
    baseRows: rowsFor([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]),
    candRows: rowsFor([2, 4, 6, 8]),
    secondFamilySame: false,
  });
  const res = run('fxsem', arms);
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
  const d = readDecision('fxsem');
  assert.deepStrictEqual(d.acceptedTargets, [], 'a language-level pass requires every gated family');
  assert.deepStrictEqual(d.acceptedCellList, ['A1/kg/translategemma-12b'], 'the cell is the decision');
});

check('pre-registration: a rule that disagrees with the round plan is refused', () => {
  const arms = build('fxplanrule', { baseRows: rowsFor([2]), candRows: rowsFor([]) }, { rule: 'ladder' });
  const res = spawnSync(process.execPath, [
    SCRIPT, '--round=fxplanrule', `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    `--lint-record=${path.relative(ROOT, path.join(ROOT_FX, 'lint.json'))}`,
    '--rule=clear', '--shipping=kg:translategemma-12b,kg:translategemma-27b',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  assert.strictEqual(res.status, 9, `expected exit 9, got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('pre-registration: shipping a cell the plan never registered is refused', () => {
  const arms = build('fxplanship', { baseRows: rowsFor([2]), candRows: rowsFor([]) }, { rule: 'ladder', shipping: ['kg:translategemma-12b'] });
  const res = spawnSync(process.execPath, [
    SCRIPT, '--round=fxplanship', `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    `--lint-record=${path.relative(ROOT, path.join(ROOT_FX, 'lint.json'))}`,
    '--rule=ladder', '--shipping=kg:translategemma-12b,kg:translategemma-27b',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  assert.strictEqual(res.status, 9, `expected exit 9, got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('pre-registration: a missing round plan is refused', () => {
  const arms = build('fxplannone', { baseRows: rowsFor([2]), candRows: rowsFor([]) });
  fs.rmSync(path.join(ROOT, 'eval', 'runs', 'steering-fxplannone', '_round_plan.json'), { force: true });
  const res = run('fxplannone', arms);
  assert.strictEqual(res.status, 9, `expected exit 9, got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('a missing lint record is refused instead of silently refusing every cell', () => {
  const arms = build('fxnolint', { baseRows: rowsFor([2, 4]), candRows: rowsFor([]) });
  const res = spawnSync(process.execPath, [
    SCRIPT, '--round=fxnolint', `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    '--lint-record=build/tmp/steering_fx/does_not_exist.json',
    '--rule=ladder', '--shipping=kg:translategemma-12b,kg:translategemma-27b',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  assert.strictEqual(res.status, 2, `expected exit 2, got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('a language_failure baseline cannot be accepted even with a large clean-looking drop', () => {"""

s = s.replace(anchor, block, 1)

# cleanup must include the new rounds
s = s.replace("""if (!KEEP) for (const r of ['fxlfaccept', 'fxmcredit', 'fxnofloor', 'fxbogus', 'fxclear', 'fxclearmajor', 'fxclearnew', 'fxclearconf', 'fxclearguard']) {""",
"""if (!KEEP) for (const r of ['fxlfaccept', 'fxmcredit', 'fxnofloor', 'fxbogus', 'fxclear', 'fxclearmajor', 'fxclearnew', 'fxclearconf', 'fxclearguard',
  'fxsem', 'fxplanrule', 'fxplanship', 'fxplannone', 'fxnolint']) {""", 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('decision tests extended')
