#!/usr/bin/env node
/**
 * check_pool_v3.js — the pool's v3 rules, without a panel, a child process or a provider.
 *
 * Each check names the failure it prevents. A green run here means the rules are right; it says nothing
 * about whether the pool calls them, which is what the wiring checks in check_judge_pool_console.js and the
 * one-call landing check exist for.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const pool = require('./lib/pool_v3');
const judgeV3 = require('./lib/judge_v3');

const ROOT = path.resolve(__dirname, '..', '..');
let pass = 0;
const failures = [];
function check(name, fn) {
  try { fn(); pass++; } catch (e) { failures.push(`${name}: ${e.message}`); }
}

const INSTR_A = 'a'.repeat(64);
const INSTR_B = 'b'.repeat(64);

// ------------------------------------------------------------------ identity
check('attempt key separates instrument revisions', () => {
  const k1 = pool.attemptKey({ family: 'f1', tag: 'de', translationSha: 'c'.repeat(64), instrumentSha: INSTR_A });
  const k2 = pool.attemptKey({ family: 'f1', tag: 'de', translationSha: 'c'.repeat(64), instrumentSha: INSTR_B });
  assert.notStrictEqual(k1, k2);
  assert.strictEqual(k1, `f1/de@${'c'.repeat(12)}#${'a'.repeat(8)}`);
});

check('attempt key is stable for identical inputs', () => {
  const args = { family: 'f2', tag: 'ja', translationSha: 'd'.repeat(64), instrumentSha: INSTR_A };
  assert.strictEqual(pool.attemptKey(args), pool.attemptKey({ ...args }));
});

check('attempt key refuses a cell without family or tag', () => {
  assert.throws(() => pool.attemptKey({ family: '', tag: 'de' }));
});

check('legacy key has no instrument suffix', () => {
  assert.strictEqual(pool.legacyKey({ family: 'f1', tag: 'de', translationSha: 'c'.repeat(64) }), `f1/de@${'c'.repeat(12)}`);
});

// ------------------------------------------------------------------ replicate identity
// The steering program judges the same translation twice to measure judge noise. Before this, the second
// judgement had the same identity as the first: resume skipped it or repeated it, and either way the noise
// floor was measured on one sample.
check('attempt key separates replicates of one translation', () => {
  const base = { family: 'f1', tag: 'de', translationSha: 'c'.repeat(64), instrumentSha: INSTR_A };
  const k0 = pool.attemptKey(base);
  const k1 = pool.attemptKey({ ...base, replicate: 1 });
  const k2 = pool.attemptKey({ ...base, replicate: 2 });
  assert.notStrictEqual(k1, k2);
  assert.notStrictEqual(k1, k0);
  assert.strictEqual(k1, `${k0}~r1`);
});

check('a missing replicate keeps the unreplicated key', () => {
  const base = { family: 'f1', tag: 'de', translationSha: 'c'.repeat(64), instrumentSha: INSTR_A };
  assert.strictEqual(pool.attemptKey(base), pool.attemptKey({ ...base, replicate: null }));
  assert.strictEqual(pool.attemptKey(base), pool.attemptKey({ ...base, replicate: '' }));
});

check('resume refuses a verdict from a different replicate', () => {
  const verdict = {
    verdict_schema_version: 3, rows: [{ r: 1, v: 'ok' }], index: { N: 1 },
    translation_sha256: 'c'.repeat(64), instrument_sha256: INSTR_A,
    policy_sha256: 'p'.repeat(64), replicate: 1,
  };
  const args = { verdict, translationSha: 'c'.repeat(64), instrumentSha: INSTR_A, policySha: 'p'.repeat(64) };
  assert.strictEqual(pool.resumeDecision({ ...args, replicate: 1 }), 'judged');
  assert.strictEqual(pool.resumeDecision({ ...args, replicate: 2 }), 'different-replicate');
  assert.strictEqual(pool.resumeDecision({ ...args, replicate: null }), 'different-replicate');
});

check('an unreplicated verdict is not resumed as a replicate', () => {
  const verdict = {
    verdict_schema_version: 3, rows: [{ r: 1, v: 'ok' }], index: { N: 1 },
    translation_sha256: 'c'.repeat(64), instrument_sha256: INSTR_A, policy_sha256: 'p'.repeat(64),
  };
  const args = { verdict, translationSha: 'c'.repeat(64), instrumentSha: INSTR_A, policySha: 'p'.repeat(64) };
  assert.strictEqual(pool.resumeDecision(args), 'judged');
  assert.strictEqual(pool.resumeDecision({ ...args, replicate: 1 }), 'different-replicate');
});

// ------------------------------------------------------------------ blocked store
check('legacy blocked cell is still found after the key change', () => {
  const legacy = pool.legacyKey({ family: 'f1', tag: 'de', translationSha: 'c'.repeat(64) });
  const store = { [legacy]: { reason: 'budget' } };
  const hit = pool.lookupBlocked(store, `${legacy}#${'a'.repeat(8)}`, legacy);
  assert.ok(hit, 'a pre-upgrade blocked cell must not be re-judged');
  assert.strictEqual(hit.reason, 'budget');
});

check('a new key is not matched by an unrelated legacy key', () => {
  const store = { 'f9/de@ffffffffffff#aaaaaaaa': { reason: 'x' } };
  assert.strictEqual(pool.lookupBlocked(store, 'f1/de@cccccccccccc#aaaaaaaa', 'f1/de@cccccccccccc'), null);
});

check('prefix match does not cross families or tags', () => {
  assert.strictEqual(pool.keyMatchesLegacy('f1/deu@cccccccccccc#a', 'f1/de@cccccccccccc'), false);
  assert.strictEqual(pool.keyMatchesLegacy('f10/de@cccccccccccc#a', 'f1/de@cccccccccccc'), false);
});

// ------------------------------------------------------------------ resume
const goodVerdict = {
  verdict_schema_version: 3,
  rows: [{ row: 1, label: 'ok' }],
  index: { C: 0, M: 0, m: 0, U: 0 },
  translation_sha256: 'e'.repeat(64),
  instrument_sha256: INSTR_A,
  policy_sha256: 'f'.repeat(64),
};
const sha = 'e'.repeat(64);
const policySha = 'f'.repeat(64);

check('a matching v3 verdict counts as judged', () => {
  assert.strictEqual(pool.resumeDecision({ verdict: goodVerdict, translationSha: sha, instrumentSha: INSTR_A, policySha }), 'judged');
});

check('a v2 verdict is not judged under v3', () => {
  const v2 = { overall_score: 7, reviewer_model: 'x', translation_sha256: sha };
  assert.strictEqual(pool.resumeDecision({ verdict: v2, translationSha: sha, instrumentSha: INSTR_A }), 'wrong-schema');
});

check('another instrument is refused even when the text is identical', () => {
  const other = { ...goodVerdict, instrument_sha256: INSTR_B };
  assert.strictEqual(pool.resumeDecision({ verdict: other, translationSha: sha, instrumentSha: INSTR_A }), 'different-instrument');
});

check('a changed translation is refused', () => {
  const stale = { ...goodVerdict, translation_sha256: '0'.repeat(64) };
  assert.strictEqual(pool.resumeDecision({ verdict: stale, translationSha: sha, instrumentSha: INSTR_A }), 'stale-translation');
});

check('a changed policy is refused', () => {
  const other = { ...goodVerdict, policy_sha256: '9'.repeat(64) };
  assert.strictEqual(pool.resumeDecision({ verdict: other, translationSha: sha, instrumentSha: INSTR_A, policySha }), 'different-policy');
});

check('a truncated verdict is not judged', () => {
  const truncated = { ...goodVerdict, rows: [] };
  assert.strictEqual(pool.resumeDecision({ verdict: truncated, translationSha: sha, instrumentSha: INSTR_A }), 'incomplete');
});

check('an absent verdict is not judged', () => {
  assert.strictEqual(pool.resumeDecision({ verdict: null }), 'absent');
});

// ------------------------------------------------------------------ manifest
const manifest = pool.buildManifest({ instrumentSha: INSTR_A, policySha, promptVersion: 'v3-rows-status', thresholdsSha: 't1', minorCredit: 0.5 });

check('a manifest records identity but not the clock as identity', () => {
  assert.strictEqual(manifest.schema, 3);
  assert.strictEqual(pool.manifestMismatch(manifest, { ...manifest, createdAt: 'other' }), null);
});

check('a changed instrument is a mismatch', () => {
  assert.strictEqual(pool.manifestMismatch(manifest, { ...manifest, instrumentSha: INSTR_B }), 'instrumentSha');
});

check('a changed threshold set is a mismatch', () => {
  assert.strictEqual(pool.manifestMismatch(manifest, { ...manifest, thresholdsSha: 't2' }), 'thresholdsSha');
});

check('a missing manifest is refused rather than assumed compatible', () => {
  assert.strictEqual(pool.manifestMismatch(null, manifest), 'missing');
});

check('an incomplete manifest cannot be built', () => {
  assert.throws(() => pool.buildManifest({ instrumentSha: INSTR_A }));
});

// ------------------------------------------------------------------ outcomes and exits
check('a malformed answer becomes invalid at the attempt limit, not failed', () => {
  assert.strictEqual(pool.poolOutcome({ ok: false, errors: ['row 3 missing'], attempts: 3, maxAttempts: 3 }), 'invalid');
  assert.strictEqual(pool.poolOutcome({ ok: false, errors: ['row 3 missing'], attempts: 1, maxAttempts: 3 }), 'retry');
});

check('a throttled call is not an invalid answer', () => {
  assert.strictEqual(pool.poolOutcome({ ok: false, throttled: true, attempts: 3, maxAttempts: 3 }), 'throttled');
});

check('a transport failure without parse errors stays failed', () => {
  assert.strictEqual(pool.poolOutcome({ ok: false, errors: [], attempts: 3, maxAttempts: 3 }), 'failed');
});

check('invalid cells are not a clean exit', () => {
  assert.strictEqual(pool.exitCode({ done: 10, failed: 0, invalid: 1, blocked: 0, target: 10 }), 3);
});

check('a lost lock outranks every other outcome', () => {
  assert.strictEqual(pool.exitCode({ done: 0, failed: 3, invalid: 3, blocked: 3, stopped: 'lost the allowance lock', target: 10 }), 4);
});

check('an unfinished target is a failure, not a success', () => {
  assert.strictEqual(pool.exitCode({ done: 8, failed: 0, invalid: 0, blocked: 0, target: 10 }), 1);
});

check('a complete clean run exits 0', () => {
  assert.strictEqual(pool.exitCode({ done: 10, failed: 0, invalid: 0, blocked: 0, target: 10 }), 0);
});

// ------------------------------------------------------------------ verdict assembly
const POLICY = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'judge_policy_v3.json'), 'utf8'));
const THRESHOLDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'judge_v3_thresholds.json'), 'utf8'));
const thresholdArgs = {
  minorCredit: Number.isFinite(THRESHOLDS.minor_credit) ? THRESHOLDS.minor_credit : 0.5,
  criticalVetoShare: Number.isFinite(THRESHOLDS.critical_veto_share) ? THRESHOLDS.critical_veto_share : 0,
};

function fixture(status, labels) {
  const rows = labels.map((label, i) => ({ row: i + 1, label }));
  const parsed = { status, rows, warnings: [], languageRows: status === 'language_failure' ? { wrong: labels.length, untranslated: 0, uncertain: 0 } : null };
  const merged = labels.map((label, i) => ({
    r: i + 1, v: label,
    severity: label === 'ok' ? 'none' : (label === 'uncertain' ? 'uncertain' : 'critical'),
    uncertain: label === 'uncertain',
    veto: label === 'critical', veto_source: label === 'critical' ? 'judge' : null,
    codes: label === 'critical' ? [{ code: 'wrong_language', source: 'judge' }] : [],
  }));
  const index = judgeV3.indexOf(merged, labels.length, thresholdArgs);
  return { parsed, merged, index };
}

check('a verdict carries the instrument and prompt identity', () => {
  const { parsed, merged, index } = fixture('ok', ['ok', 'ok']);
  const v = pool.buildV3Verdict({
    tag: 'de', family: 'f1', job: { rows: [{ row: 1 }, { row: 2 }], sha256: sha },
    parsed, merged, index, slotIssues: [], thresholds: thresholdArgs,
    judgeId: 'm/x', judgeThinking: 'high', usage: { total: 10 },
    promptSha: 'p'.repeat(64), instrumentSha: INSTR_A, policySha,
  });
  assert.strictEqual(v.verdict_schema_version, 3);
  assert.strictEqual(v.instrument_sha256, INSTR_A);
  assert.strictEqual(v.prompt_sha256, 'p'.repeat(64));
  assert.strictEqual(v.simulated, false);
  assert.strictEqual(v.defect_counts.uncertain, 0);
});

check('counts come from row labels, not from the model summary', () => {
  const { parsed, merged, index } = fixture('ok', ['critical', 'ok', 'ok', 'ok']);
  const v = pool.buildV3Verdict({
    tag: 'de', family: 'f1', job: { rows: [], sha256: sha }, parsed, merged, index,
    slotIssues: [], thresholds: thresholdArgs, judgeId: 'm', judgeThinking: 'high',
    instrumentSha: INSTR_A, policySha,
  });
  assert.strictEqual(v.index.C, 1);
  assert.strictEqual(v.wrong_language_rows, 1);
});

check('a language_failure keeps its ranges instead of losing them', () => {
  const { parsed, merged, index } = fixture('language_failure', ['critical', 'critical']);
  const v = pool.buildV3Verdict({
    tag: 'av', family: 'f1', job: { rows: [], sha256: sha }, parsed, merged, index,
    slotIssues: [], thresholds: thresholdArgs, judgeId: 'm', judgeThinking: 'high',
    instrumentSha: INSTR_A, policySha,
  });
  assert.ok(v.language_rows, 'the ranges are the evidence for a whole-cell failure');
  assert.strictEqual(v.wrong_language_rows, 2);
});

check('a simulated verdict is identifiable from the file alone', () => {
  const v = pool.simulateV3Verdict({ tag: 'de', family: 'f1', job: { rows: [{ row: 1 }, { row: 2 }], sha256: sha }, thresholds: thresholdArgs, instrumentSha: INSTR_A, policySha });
  assert.strictEqual(pool.isSimulated(v), true);
  assert.strictEqual(v.verdict_schema_version, 3);
});

check('a real verdict is not mistaken for a simulated one', () => {
  const { parsed, merged, index } = fixture('ok', ['ok']);
  const v = pool.buildV3Verdict({
    tag: 'de', family: 'f1', job: { rows: [{ row: 1 }], sha256: sha }, parsed, merged, index,
    slotIssues: [], thresholds: thresholdArgs, judgeId: 'm', judgeThinking: 'high',
    instrumentSha: INSTR_A, policySha,
  });
  assert.strictEqual(pool.isSimulated(v), false);
});

check('prompt sha is stable and refuses an empty prompt', () => {
  assert.strictEqual(pool.promptSha256('abc'), pool.promptSha256('abc'));
  assert.notStrictEqual(pool.promptSha256('abc'), pool.promptSha256('abd'));
  assert.strictEqual(pool.promptSha256(''), null);
});

// ------------------------------------------------------------------ report
if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`\n${pass}/${pass + failures.length} checks passed`);
  process.exit(1);
}
console.log(`${pass}/${pass} checks passed`);
