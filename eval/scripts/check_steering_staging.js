#!/usr/bin/env node
/**
 * Tests for the staging step. Staging is where a measurement either becomes judgeable or silently becomes a
 * partial tree, so each refusal is tested rather than assumed:
 *
 *   - a complete cell stages as a 44-element array with provenance beside it
 *   - an empty answer is refused (it would be judged as a real answer, inventing a critical)
 *   - a foreign row id or source is refused
 *   - a cell with 43 rows is refused
 *   - re-staging different bytes is refused without --restage
 *   - a requested arm with no output directory is refused
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const ROUND = 'fxstage';
const ROUND_DIR = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
const SCRIPT = path.join(ROOT, 'eval', 'scripts', 'stage_steering_arm_runs.js');
const CORPUS = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json'), 'utf8'));

let pass = 0;
const failures = [];
const assert = require('assert');
function check(name, fn) {
  try { fn(); pass++; } catch (e) { failures.push(`${name}: ${e.message}`); }
}

function cell({ count = CORPUS.length, emptyRow = null, foreignRow = null } = {}) {
  const rows = {};
  for (let i = 0; i < count; i++) {
    const id = foreignRow === i ? 'not-the-corpus-id' : CORPUS[i].id;
    const source = foreignRow === i ? 'a different source string entirely' : CORPUS[i].text;
    const text = emptyRow === i ? '' : `answer-${i + 1}`;
    rows[i] = { id, source_text: source, context: CORPUS[i].context || '', raw_translation: text, normalized_translation: text, prompt_sha256: 'p'.repeat(64) };
  }
  return { meta: { model: 'translategemma:12b-opt', axis: 'script-language', words: 22, directive_sha256: 'd'.repeat(64), options: { temperature: 0 } }, rows };
}

function writeCell(arm, family, tag, body) {
  const dir = path.join(ROUND_DIR, arm, family);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${tag}.json`), JSON.stringify(body, null, 2));
}

function stage(extra = []) {
  return spawnSync(process.execPath, [SCRIPT, `--round=${ROUND}`, ...extra], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
}

fs.rmSync(ROUND_DIR, { recursive: true, force: true });
for (const arm of ['A0', 'A1']) fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`), { recursive: true, force: true });

check('a complete cell stages as an array with provenance', () => {
  writeCell('A0', 'translategemma-12b', 'kg', cell());
  const res = stage(['--arms=A0']);
  assert.strictEqual(res.status, 0, res.stderr || res.stdout);
  const staged = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-A0`, 'translations', 'translategemma-12b', 'kg.json'), 'utf8'));
  assert.ok(Array.isArray(staged), 'staged cell must be an array: the judge calls forEach on it');
  assert.strictEqual(staged.length, 44);
  assert.strictEqual(staged[0].id, CORPUS[0].id);
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-A0`, 'meta', 'translategemma-12b', 'kg.json'), 'utf8'));
  assert.strictEqual(meta.axis, 'script-language');
  assert.strictEqual(meta.words, 22);
});

check('an empty answer is refused', () => {
  writeCell('A1', 'translategemma-12b', 'kg', cell({ emptyRow: 7 }));
  const res = stage(['--arms=A1']);
  assert.strictEqual(res.status, 3, `expected refusal (3), got ${res.status}`);
  assert.ok(/empty translation/.test(res.stdout), res.stdout);
});

check('a foreign row id is refused', () => {
  writeCell('A1', 'translategemma-12b', 'kg', cell({ foreignRow: 3 }));
  const res = stage(['--arms=A1']);
  assert.strictEqual(res.status, 3, `expected refusal (3), got ${res.status}`);
});

check('a 43-row cell is refused', () => {
  writeCell('A1', 'translategemma-12b', 'kg', cell({ count: 43 }));
  const res = stage(['--arms=A1']);
  assert.strictEqual(res.status, 3, `expected refusal (3), got ${res.status}`);
  assert.ok(/not row-complete/.test(res.stdout), res.stdout);
});

check('re-staging different bytes is refused without --restage', () => {
  writeCell('A0', 'translategemma-12b', 'kg', cell());
  const changed = cell();
  changed.rows[0].normalized_translation = 'a different answer for row one';
  writeCell('A0', 'translategemma-12b', 'kg', changed);
  const res = stage(['--arms=A0']);
  assert.strictEqual(res.status, 3, `expected refusal (3), got ${res.status}`);
  assert.ok(/different bytes/.test(res.stdout), res.stdout);
});

check('a requested arm with no output is refused', () => {
  const res = stage(['--arms=ZZ']);
  assert.strictEqual(res.status, 3, `expected refusal (3), got ${res.status}`);
  assert.ok(/no output directory/.test(res.stdout), res.stdout);
});

fs.rmSync(ROUND_DIR, { recursive: true, force: true });
for (const arm of ['A0', 'A1', 'ZZ']) fs.rmSync(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`), { recursive: true, force: true });

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`\n${pass}/${pass + failures.length} checks passed`);
  process.exit(1);
}
console.log(`${pass}/${pass} checks passed`);
