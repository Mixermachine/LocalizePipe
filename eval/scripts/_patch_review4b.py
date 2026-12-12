import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_steering_decision.js'
s = io.open(p, encoding='utf-8').read()

anchor = """check('a language_failure baseline cannot be accepted even with a large clean-looking drop', () => {"""
assert anchor in s

block = """// Rows with real codes and real severities: the severity tests below must exercise `rowRanks`, not `index`.
function codedRows(spec, total = 44) {
  const byRow = new Map(spec.map(x => [x.r, x]));
  const rows = [];
  let C = 0, M = 0, ok = total;
  for (let r = 1; r <= total; r++) {
    const x = byRow.get(r);
    if (!x) { rows.push({ r, v: 'ok', codes: [] }); continue; }
    rows.push({ r, v: x.v, codes: x.codes.map(c => ({ code: c, source: 'judge' })) });
    if (x.v === 'critical') { C++; ok--; } else if (x.v === 'major') { M++; ok--; }
  }
  return { rows, index: { N: total, ok, C, M, m: 0, U: 0 } };
}

check('a critical to major downgrade on a ranked code registers as an improvement', () => {
  const base = codedRows([{ r: 2, v: 'critical', codes: ['meaning'] }]);
  const cand = codedRows([{ r: 2, v: 'major', codes: ['meaning'] }]);
  const arms = build('fxsevrank', { baseRows: base, candRows: cand });
  const res = run('fxsevrank', arms);
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
  const c = readDecision('fxsevrank').comparisons_detail.find(x => x.family === 'translategemma-12b');
  assert.ok(c.ladder.better >= 1, 'critical -> major on the same code must count as better');
  assert.ok(c.ladder.harmCand < c.ladder.harmBase, 'harm must fall');
});

check('a critical to major downgrade on an unreadable code registers as an improvement', () => {
  const base = codedRows([{ r: 2, v: 'critical', codes: ['wrong_language'] }]);
  const cand = codedRows([{ r: 2, v: 'major', codes: ['wrong_language'] }]);
  const arms = build('fxsevzero', { baseRows: base, candRows: cand });
  const res = run('fxsevzero', arms);
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
  const c = readDecision('fxsevzero').comparisons_detail.find(x => x.family === 'translategemma-12b');
  assert.ok(c.ladder.better >= 1, 'rank-0 codes must not clamp critical and major into the same rank');
});

check('a code with no ladder rank is not treated as clean', () => {
  const base = codedRows([]);
  const cand = codedRows([{ r: 2, v: 'critical', codes: ['not-in-the-ladder'] }]);
  const arms = build('fxunranked', { baseRows: base, candRows: cand });
  const res = run('fxunranked', arms);
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
  const c = readDecision('fxunranked').comparisons_detail.find(x => x.family === 'translategemma-12b');
  assert.ok(c.ladder.worse >= 1, 'an unranked defect must not read as an improvement');
  assert.deepStrictEqual(c.ladder.unrankedCandidate, ['not-in-the-ladder']);
});

check('pre-registration: omitting --shipping entirely is refused', () => {
  const arms = build('fxplannoship', { baseRows: rowsFor([2]), candRows: rowsFor([]) });
  const res = spawnSync(process.execPath, [
    SCRIPT, '--round=fxplannoship', `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    `--lint-record=${path.relative(ROOT, path.join(ROOT_FX, 'lint.json'))}`,
    '--rule=ladder',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  assert.strictEqual(res.status, 9, `expected exit 9, got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('pre-registration: dropping a pre-registered cell is refused', () => {
  const arms = build('fxplandrop', { baseRows: rowsFor([2]), candRows: rowsFor([]) });
  const res = spawnSync(process.execPath, [
    SCRIPT, '--round=fxplandrop', `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    `--lint-record=${path.relative(ROOT, path.join(ROOT_FX, 'lint.json'))}`,
    '--rule=ladder', '--shipping=kg:translategemma-12b',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  assert.strictEqual(res.status, 9, `expected exit 9, got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('a language_failure baseline cannot be accepted even with a large clean-looking drop', () => {"""

s = s.replace(anchor, block, 1)
s = s.replace("""  'fxsem', 'fxplanrule', 'fxplanship', 'fxplannone', 'fxnolint']) {""",
"""  'fxsem', 'fxplanrule', 'fxplanship', 'fxplannone', 'fxnolint',
  'fxsevrank', 'fxsevzero', 'fxunranked', 'fxplannoship', 'fxplandrop']) {""", 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('severity, unranked and pre-registration tests added')
