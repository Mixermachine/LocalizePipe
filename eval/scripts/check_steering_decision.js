#!/usr/bin/env node
/**
 * Tests for the acceptance rule. A rule that has never been shown to say "no" is a formality.
 *
 * Each scenario builds a small synthetic verdict pair in build/tmp, runs decide_steering_arms.js against it,
 * and asserts the decision — including the cases that must fail: abstention dressed as improvement, a win in
 * one family only, a cell whose rows cannot be paired, and a replicate judged from different translations.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const KEEP = !!process.env.KEEP_FX;   // debugging affordance: keep the fixture trees to inspect a refusal
const ROOT_FX = path.join(ROOT, 'build', 'tmp', 'steering_fx');
const INSTR = 'a'.repeat(16);
const POLICY = 'b'.repeat(64);
const SCRIPT = path.join(ROOT, 'eval', 'scripts', 'decide_steering_arms.js');
const FAMILIES = ['translategemma-12b', 'translategemma-27b'];

let pass = 0;
const failures = [];
function check(name, fn) {
  try { fn(); pass++; } catch (e) { failures.push(`${name}: ${e.message}`); }
}
const assert = require('assert');
const crypto = require('crypto');
// The gate reads words and the directive sha from the arms file, so the fixture must use the same text it
// declares; a hard-coded word count would make gate 7 fail for the wrong reason.
const A1_TEXT = 'Write the language in its standard script with everyday interface vocabulary.';
const A0_TEXT = '';
const MODEL = { 'translategemma-12b': 'translategemma:12b-opt', 'translategemma-27b': 'translategemma:27b' };
const wc = t => (String(t || '').trim() ? String(t).trim().split(/\s+/).filter(Boolean).length : 0);
const CORPUS = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json'), 'utf8'));
const sha256File = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

/** A staged tree the decision rule can bind to: complete rows, real ids, non-empty answers. */
function writeTranslations(round, arm, family, tag, tagText) {
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`, 'translations', family);
  fs.mkdirSync(dir, { recursive: true });
  const rows = CORPUS.map((row, i) => ({
    id: row.id, source_text: row.text, context: row.context || '',
    raw_translation: `${tagText}-${i + 1}`, normalized_translation: `${tagText}-${i + 1}`,
  }));
  const file = path.join(dir, `${tag}.json`);
  fs.writeFileSync(file, JSON.stringify(rows, null, 2));
  const metaDir = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`, 'meta', family);
  fs.mkdirSync(metaDir, { recursive: true });
  const text = arm === 'A1' ? A1_TEXT : A0_TEXT;
  fs.writeFileSync(path.join(metaDir, `${tag}.json`), JSON.stringify({
    model: MODEL[family], axis: arm === 'A1' ? 'script-language' : 'baseline-none',
    words: wc(text), directive_sha256: crypto.createHash('sha256').update(text).digest('hex'),
    round, arm, delivery: 'raw',
  }, null, 2));
  return sha256File(file);
}

function rowsFor(jRows, total = 44, extra = {}) {
  const rows = [];
  for (let r = 1; r <= total; r++) {
    rows.push(jRows.includes(r)
      ? { r, v: 'critical', codes: [{ code: 'wrong_language', source: 'judge', evidence: 'x' }], veto_source: 'judge' }
      : { r, v: 'ok', codes: [] });
  }
  return { rows, index: { N: total, ok: total - jRows.length, C: jRows.length, M: 0, m: 0, U: 0, ...extra } };
}

function writeVerdict(arm, family, tag, opts) {
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${opts.round}-${arm}`, 'verdicts_v3', family);
  fs.mkdirSync(dir, { recursive: true });
  const body = {
    status: opts.status || 'scored',
    rows: opts.rows,
    index: opts.index,
    language_rows: opts.languageRows || null,
    instrument_sha256: INSTR,
    policy_sha256: POLICY,
    translation_sha256: opts.translation || writeTranslations(opts.round, arm, family, tag, opts.tagText || 'x'),
    verdict_schema_version: 3,
    reviewer_model: 'openai/gpt-6.2-sol',
    reviewer_thinking: 'medium',
  };
  fs.writeFileSync(path.join(dir, `${tag}.json`), JSON.stringify(body, null, 2));
}

function lintRecord(armsPath) {
  const p = path.join(ROOT_FX, 'lint.json');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  // The record binds to these exact bytes; an edited arms file loses its approval.
  fs.writeFileSync(p, JSON.stringify({
    file: path.relative(ROOT, armsPath), rejected: [], textsChecked: 2, wordMax: 70,
    arms_sha256: sha256File(armsPath),
  }, null, 2));
  return p;
}

function writeSample(round, cells) {
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${round}-A0r2`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '_replicate_sample.json'), JSON.stringify({ perFamily: 4, cells }, null, 2));
}

function armsFile(round, tags, axis = 'script-language') {
  const p = path.join(ROOT_FX, `arms_${round}.json`);
  const arms = { arms: { A0: {}, A1: {} } };
  for (const tag of tags) {
    arms.arms.A0[tag] = { text: A0_TEXT, axis: 'baseline-none' };
    arms.arms.A1[tag] = { text: A1_TEXT, axis };
  }
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(arms, null, 2));
  lintRecord(p);
  return p;
}

function writeRoundPlan(round, { rule = 'ladder', shipping = ['kg:translategemma-12b', 'kg:translategemma-27b'] } = {}) {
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
  fs.writeFileSync(path.join(dir, '_round_plan.json'), JSON.stringify(plan, null, 2) + '\n');
}

function build(round, { baseRows, candRows, replicateRows, secondFamilySame = true, candStatus, baseStatus, candLanguageRows, replicateTranslation }, planOpts = {}) {
  const tags = ['kg'];
  for (const family of FAMILIES) {
    const baseSha = writeTranslations(round, 'A0', family, 'kg', 'base');
    // The replicate tree must exist: a verdict is bound to the bytes it judged, and the replicate judged
    // the same bytes as the baseline or it is not a replicate.
    writeTranslations(round, 'A0r2', family, 'kg', 'base');
    writeVerdict('A0', family, 'kg', { round, ...baseRows, status: baseStatus, translation: baseSha });
    writeVerdict('A0r2', family, 'kg', { round, ...(replicateRows || baseRows), translation: replicateTranslation || baseSha })
    if (family === FAMILIES[0] || secondFamilySame) {
      writeVerdict('A1', family, 'kg', { round, ...candRows, status: candStatus, languageRows: candLanguageRows });
    }
  }
  // A floor needs two paired cells; add a quiet second cell so scenarios test gates, not the floor rule.
  for (const family of FAMILIES) {
    const sha = writeTranslations(round, 'A0', family, 'ho', 'floor');
    writeTranslations(round, 'A0r2', family, 'ho', 'floor');
    writeTranslations(round, 'A1', family, 'ho', 'floor');
    writeVerdict('A0', family, 'ho', { round, ...rowsFor([2, 4, 6, 8]), translation: sha });
    writeVerdict('A0r2', family, 'ho', { round, ...rowsFor([2, 4, 6, 8]), translation: sha });
    writeVerdict('A1', family, 'ho', { round, ...rowsFor([2, 4, 6, 8]) });
  }
  const arms = armsFile(round, tags);
  writeRoundPlan(round, planOpts);
  writeSample(round, FAMILIES.flatMap(f => [`${f}|kg`, `${f}|ho`]));
  return arms;
}

function addFloorCell(round, families = FAMILIES) {
  writeSample(round, families.flatMap(f => [`${f}|kg`, `${f}|ho`, `${f}|sa`]));
  for (const family of families) {
    for (const tag of ['ho', 'sa']) {
      const sha = writeTranslations(round, 'A0', family, tag, 'floor');
      writeTranslations(round, 'A0r2', family, tag, 'floor');
      writeTranslations(round, 'A1', family, tag, 'floor');
      writeVerdict('A0', family, tag, { round, ...rowsFor([2, 4, 6, 8]), translation: sha });
      writeVerdict('A0r2', family, tag, { round, ...rowsFor([2, 4, 6, 8]), translation: sha });
      writeVerdict('A1', family, tag, { round, ...rowsFor([2, 4, 6, 8]) });
    }
  }
}

function run(round, arms) {
  lintRecord(arms);
  return spawnSync(process.execPath, [
    SCRIPT, `--round=${round}`, `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    `--lint-record=${path.relative(ROOT, path.join(ROOT_FX, 'lint.json'))}`,
    '--shipping=kg:translategemma-12b,kg:translategemma-27b',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
}

function readDecision(round) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'reports', `steering_${round}_decision.json`), 'utf8'));
}

// ------------------------------------------------------------------ scenarios
fs.rmSync(ROOT_FX, { recursive: true, force: true });
for (const r of ['fxwin', 'fxabstain', 'fxonefam', 'fxunpair', 'fxident']) {
  fs.rmSync(path.join(ROOT, 'eval', 'reports', `steering_${r}_decision.json`), { force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'reports', `steering_${r}_decision.md`), { force: true });
}

check('a real improvement in both families is accepted', () => {
  const arms = build('fxwin', {
    baseRows: rowsFor([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]),
    candRows: rowsFor([2, 4, 6, 8]),
  });
  const res = run('fxwin', arms);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const d = readDecision('fxwin');
  assert.deepStrictEqual(d.acceptedTargets, ['A1/kg']);
  assert.strictEqual(d.inconsistentAccepted, 0);
});

check('abstention dressed as improvement is rejected', () => {
  const cand = rowsFor([2, 4, 6, 8]);
  cand.index.U = 12;            // the judge declined on the rows it no longer calls critical
  cand.index.ok = cand.index.ok - 12;
  const arms = build('fxabstain', {
    baseRows: rowsFor([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]),
    candRows: cand,
  });
  const res = run('fxabstain', arms);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const d = readDecision('fxabstain');
  assert.deepStrictEqual(d.acceptedTargets, [], 'a rising U with falling criticals must not be accepted');
});

check('a win in one family only is not a target win', () => {
  const arms = build('fxonefam', {
    baseRows: rowsFor([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]),
    candRows: rowsFor([2, 4, 6, 8]),
    secondFamilySame: false,
  });
  const res = run('fxonefam', arms);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const d = readDecision('fxonefam');
  // A per-model text is decided on its own cell: a win on one family is an accepted CELL even when the other family
  // was never measured. What must not happen is the absent family going unreported.
  assert.deepStrictEqual(d.acceptedCellList, ['A1/kg/translategemma-12b']);
  const missing = d.targets[0].families.find(f => f.family === FAMILIES[1]);
  assert.ok(missing && missing.invalid, 'the absent family must be reported, not ignored');
});

check('a one-family pass leaves acceptedTargets empty while acceptedCells names the cell', () => {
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

// Rows with real codes and real severities: the severity tests below must exercise `rowRanks`, not `index`.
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

check('a language_failure baseline cannot be accepted even with a large clean-looking drop', () => {
  // The case the fix exists for: baseline failed outright, candidate scores with a huge J drop. Without a
  // paired test there is no significance, and a label must not supply one.
  const arms = build('fxlfaccept', {
    // no floor cell yet; added below before running
    baseRows: { rows: [{ r: 1, v: 'language_failure', codes: [], evidence: null }], index: { N: 44, ok: 0, C: 40, M: 0, m: 0, U: 0 } },
    baseStatus: 'language_failure',
    candRows: rowsFor([2, 4, 6, 8]),
    candLanguageRows: { wrong: 36, untranslated: 4 },
  });
  addFloorCell('fxlfaccept');
  // A second distinct quiet tag, so the floor is measured (>= 2 pairs) and the rejection cannot come from
  // floorMeasured=false instead of the rule under test.
  const res = run('fxlfaccept', arms);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const d = readDecision('fxlfaccept');
  assert.deepStrictEqual(d.acceptedTargets, [], 'a language_failure baseline must not be an acceptance path');
  const cmp = d.comparisons_detail.find(c => c.family === FAMILIES[0] && c.tag === 'kg');
  assert.ok(cmp.invalid && /language_failure/.test(cmp.invalid), JSON.stringify(cmp.invalid));
  assert.strictEqual(cmp.gates.significant, false);
  assert.strictEqual(cmp.gates.floorMeasured, true, 'the floor must be measured, or this test proves nothing');
});

check('a critical to major transfer is credited as improvement (7c-A)', () => {
  // Operator decision: a critical that became major is an improvement, so major is credited at full weight.
  const cand = rowsFor([]);
  cand.index.M = 16;
  cand.index.ok = cand.index.ok - 16;
  const arms = build('fxmcredit', {
    baseRows: rowsFor([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]),
    candRows: cand,
  });
  const res = run('fxmcredit', arms);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const d = readDecision('fxmcredit');
  assert.deepStrictEqual(d.acceptedTargets, ['A1/kg'], 'a transfer into majors must be credited, per 7c-A');
  const cmp = d.comparisons_detail.find(c => c.family === FAMILIES[0] && c.tag === 'kg');
  // `abstentionAndCompensationBothBounds` belongs to the binary-row gate set, which now lives under
  // gatesLegacyBinary (state rule 26); the ladder expresses the same claim as `abstention` plus `dualBound`.
  assert.strictEqual(cmp.gatesLegacyBinary.abstentionAndCompensationBothBounds, true, 'credit must come from the major count');
  assert.strictEqual(cmp.gates.abstention, true, 'the deciding gate set must also allow it');
});

check('a critical to major transfer with rising abstention is still refused', () => {
  // 7c-A credits majors; it does not license the judge abstaining on the rows it used to call critical.
  const cand = rowsFor([]);
  cand.index.M = 16;
  cand.index.U = cand.index.U + 4;
  cand.index.ok = cand.index.ok - 20;
  const arms = build('fxmcredit-u', {
    baseRows: rowsFor([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]),
    candRows: cand,
  });
  const res = run('fxmcredit-u', arms);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const d = readDecision('fxmcredit-u');
  assert.deepStrictEqual(d.acceptedTargets, [], 'a transfer that raises U must not be accepted');
  const cmp = d.comparisons_detail.find(c => c.family === FAMILIES[0] && c.tag === 'kg');
  assert.strictEqual(cmp.gatesLegacyBinary.abstentionAndCompensationBothBounds, false);
});

check('a family with no replicate pair is refused, not assumed', () => {
  const arms = build('fxnofloor', {
    baseRows: rowsFor([2, 4, 6, 8]),
    candRows: rowsFor([2]),
  });
  // Remove the replicate verdict for the second family only.
  fs.rmSync(path.join(ROOT, 'eval', 'runs', 'steering-fxnofloor-A0r2', 'verdicts_v3', FAMILIES[1]), { recursive: true, force: true });
  const res = run('fxnofloor', arms);
  assert.strictEqual(res.status, 4, `expected refusal (4), got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('a language_failure cell cannot be row-paired and blocks acceptance', () => {
  const arms = build('fxunpair', {
    baseRows: rowsFor([2, 4, 6, 8, 10, 12, 14, 16]),
    candRows: { rows: [{ r: 1, v: 'language_failure', codes: [], evidence: null }], index: { N: 44, ok: 0, C: 40, M: 0, m: 0, U: 0 } },
    candStatus: 'language_failure',
    candLanguageRows: { wrong: 34, untranslated: 6 },
  });
  const res = run('fxunpair', arms);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const d = readDecision('fxunpair');
  assert.deepStrictEqual(d.acceptedTargets, []);
  const cmp = d.comparisons_detail.find(c => c.family === FAMILIES[0]);
  assert.ok(cmp.invalid, 'the comparison must be recorded as invalid');
  assert.strictEqual(cmp.accepted, false, 'an invalid comparison must never be accepted');
});

check('a replicate that judged different translations is refused outright', () => {
  const arms = build('fxident', {
    baseRows: rowsFor([2, 4, 6, 8]),
    candRows: rowsFor([2]),
    replicateTranslation: 'd'.repeat(64),
  });
  const res = run('fxident', arms);
  // Either refusal is correct: a replicate of different bytes is caught by the translation binding (5) or by
  // the replicate identity check (4). What matters is that it does not proceed.
  assert.ok([4, 5].includes(res.status), `expected refusal (4 or 5), got ${res.status}: ${res.stdout}${res.stderr}`);
});

// ------------------------------------------------------------------ clear rule (near-ceiling cells)
// The clear rule is the one the is/cnr shipping plan uses, and it must be tested as a rule, not as a fall-through.
function runClean(round, arms, extra = []) {
  lintRecord(arms);
  return spawnSync(process.execPath, [
    SCRIPT, `--round=${round}`, `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    `--lint-record=${path.relative(ROOT, path.join(ROOT_FX, 'lint.json'))}`,
    '--rule=clear', '--shipping=kg:translategemma-12b', ...extra,
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
}

/** Judge the same bytes a second time as the confirmation arm, marking `clearedRows` ok. */
function writeConfirmation(round, family, tag, clearedRows, extraOk = 0) {
  const sha = writeTranslations(round, 'A1r2', family, tag, 'candidate');
  const rows = [];
  for (let r = 1; r <= 44; r++) rows.push({ r, v: clearedRows.includes(r) ? 'ok' : 'ok', codes: [] });
  const index = { N: 44, ok: 44, C: 0, M: 0, m: 0, U: 0, score: 8 };
  writeVerdict('A1r2', family, tag, { round, rows: { rows, index }.rows, index, translation: sha });
  return extraOk;
}

check('an unknown --rule is refused instead of falling through to another rule', () => {
  const arms = build('fxbogus', { baseRows: rowsFor([2, 4]), candRows: rowsFor([]) });
  const res = spawnSync(process.execPath, [
    SCRIPT, `--round=fxbogus`, `--arms-file=${path.relative(ROOT, arms)}`,
    '--baseline=A0', '--baseline-replicate=A0r2', '--candidates=A1',
    `--lint-record=${path.relative(ROOT, path.join(ROOT_FX, 'lint.json'))}`, '--rule=clearish',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  assert.strictEqual(res.status, 2, `expected exit 2, got ${res.status}: ${res.stdout}${res.stderr}`);
});

check('clear: stable criticals cleared to ok, with no losses, passes', () => {
  const baseRows = rowsFor([2, 4]);
  const arms = build('fxclear', { baseRows, candRows: rowsFor([]) }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });
  writeConfirmation('fxclear', 'translategemma-12b', 'kg', [2, 4]);
  const res = runClean('fxclear', arms, ['--confirm=A1']);
  assert.strictEqual(res.status, 0, `status=${res.status} ` + res.stdout + res.stderr);
  const d = readDecision('fxclear');
  const c = d.comparisons_detail.find(x => x.family === 'translategemma-12b');
  assert.deepStrictEqual(c.clear.cleared, [2, 4], 'every stable critical must be named as cleared');
  assert.strictEqual(c.accepted, true, 'a fully cleared cell with no losses must pass');
});

check('clear: a critical converted to major is not cleared', () => {
  const baseRows = rowsFor([2, 4]);
  const cand = rowsFor([4]);                    // row 2 no longer critical...
  const rows = cand.rows.map(r => (r.r === 2 ? { r: 2, v: 'major', codes: [{ code: 'meaning', source: 'judge' }] } : r));
  const arms = build('fxclearmajor', { baseRows, candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } } }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });
  writeConfirmation('fxclearmajor', 'translategemma-12b', 'kg', [4]);
  const res = runClean('fxclearmajor', arms, ['--confirm=A1']);
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
  const c = readDecision('fxclearmajor').comparisons_detail.find(x => x.family === 'translategemma-12b');
  assert.strictEqual(c.accepted, false, 'major is not a cleared defect');
  assert.ok(c.clear.notCleared.includes(2), 'the row that became major must be reported as not cleared');
});

check('clear: a new major on a previously ok row refuses the round for that cell', () => {
  const baseRows = rowsFor([2]);
  const cand = rowsFor([]);
  const rows = cand.rows.map(r => (r.r === 9 ? { r: 9, v: 'major', codes: [{ code: 'grammar', source: 'judge' }] } : r));
  const arms = build('fxclearnew', { baseRows, candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } } }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });
  writeConfirmation('fxclearnew', 'translategemma-12b', 'kg', [2]);
  const res = runClean('fxclearnew', arms, ['--confirm=A1']);
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
  const c = readDecision('fxclearnew').comparisons_detail.find(x => x.family === 'translategemma-12b');
  assert.strictEqual(c.accepted, false);
  assert.deepStrictEqual(c.clear.newMajor, [9], 'a row that was ok in both baselines may not become major');
});

check('clear: without a second judgement the claim is unconfirmed, not accepted', () => {
  const arms = build('fxclearconf', { baseRows: rowsFor([2, 4]), candRows: rowsFor([]) }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });
  const res = runClean('fxclearconf', arms);
  assert.strictEqual(res.status, 0, res.stdout + res.stderr);
  const c = readDecision('fxclearconf').comparisons_detail.find(x => x.family === 'translategemma-12b');
  assert.strictEqual(c.accepted, false, 'one judgement of the fixed rows is a coin flip');
  assert.strictEqual(c.clear.confirmation, 'pending: pass --confirm=<arm>');
});

check('clear: a guard tag that loses ok rows refuses the whole round', () => {
  // The guard is the same tag here, deliberately: the point is that a guard failure stops the round with exit 6 even
  // when the cleared-defect claim itself is true.
  const baseRows = rowsFor([2]);
  const cand = rowsFor([]);
  const rows = cand.rows.map(r => (r.r === 9 ? { r: 9, v: 'major', codes: [{ code: 'grammar', source: 'judge' }] } : r));
  const arms = build('fxclearguard', {
    baseRows,
    candRows: { rows, index: { ...cand.index, M: 1, ok: cand.index.ok - 1 } },
  }, { rule: 'clear', shipping: ['kg:translategemma-12b'] });
  writeConfirmation('fxclearguard', 'translategemma-12b', 'kg', [2]);
  const res = runClean('fxclearguard', arms, ['--confirm=A1', '--guard=kg']);
  assert.strictEqual(res.status, 6, `expected guard refusal (6), got ${res.status}: ${res.stdout}${res.stderr}`);
  assert.ok(/guard kg\/translategemma-12b regressed/.test(res.stderr + res.stdout), 'the refusal must name the guard cell');
});

for (const r of ['fxwin', 'fxabstain', 'fxonefam', 'fxunpair', 'fxlfaccept', 'fxmcredit', 'fxnofloor']) {
  fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${r}-A0`), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${r}-A0r2`), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${r}-A1`), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'reports', `steering_${r}_decision.json`), { force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'reports', `steering_${r}_decision.md`), { force: true });
}
if (!KEEP) for (const r of ['fxlfaccept', 'fxmcredit', 'fxnofloor', 'fxbogus', 'fxclear', 'fxclearmajor', 'fxclearnew', 'fxclearconf', 'fxclearguard',
  'fxsem', 'fxplanrule', 'fxplanship', 'fxplannone', 'fxnolint',
  'fxsevrank', 'fxsevzero', 'fxunranked', 'fxplannoship', 'fxplandrop']) {
  fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${r}-A0`), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${r}-A0r2`), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${r}-A1`), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'reports', `steering_${r}_decision.json`), { force: true });
  fs.rmSync(path.join(ROOT, 'eval', 'reports', `steering_${r}_decision.md`), { force: true });
}
fs.rmSync(path.join(ROOT, 'eval', 'runs', 'steering-fxident-A0'), { recursive: true, force: true });
fs.rmSync(path.join(ROOT, 'eval', 'runs', 'steering-fxident-A0r2'), { recursive: true, force: true });
fs.rmSync(path.join(ROOT, 'eval', 'runs', 'steering-fxident-A1'), { recursive: true, force: true });

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`\n${pass}/${pass + failures.length} checks passed`);
  process.exit(1);
}
console.log(`${pass}/${pass} checks passed`);
