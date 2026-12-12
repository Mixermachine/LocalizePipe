#!/usr/bin/env node
/**
 * Checks for the translation blocklist and the code that enforces it.
 *
 * The blocklist exists so GPU time is not spent on a (model, language) pair that has never produced a usable row. The
 * danger it introduces is the mirror image of that saving: a block that is wrong, stale, or silently swallowed turns
 * "we chose not to try" into "this language fails", and nobody notices because no call was made. Every check below
 * defends one of those failure modes.
 *
 * Usage: node eval/scripts/check_translation_blocklist.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const bl = require('./lib/translation_blocklist');

const ROOT = path.resolve(__dirname, '..', '..');
let pass = 0, fail = 0;
function check(name, fn) {
  try {
    const detail = fn();
    pass++;
    console.log(`  ok  ${name}${typeof detail === 'string' ? ` — ${detail}` : ''}`);
  } catch (e) {
    fail++;
    console.log(`  FAIL ${name} — ${e.message}`);
  }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'blocklist-'));
const manifestPath = path.join(ROOT, 'eval', 'translation_blocklist.json');
const raw = fs.readFileSync(manifestPath, 'utf8');
const writeCopy = (mutate) => {
  const copy = JSON.parse(raw);
  mutate(copy);
  const file = path.join(tmp, `m-${Math.random().toString(16).slice(2)}.json`);
  fs.writeFileSync(file, JSON.stringify(copy, null, 2));
  return file;
};
const expectThrow = (file, re) => {
  let threw = null;
  try { bl.load(file); } catch (e) { threw = e; }
  assert.ok(threw, 'expected a refusal');
  if (re) assert.ok(re.test(threw.message), `refusal did not mention ${re}: ${threw.message}`);
};

console.log('translation blocklist checks');

const list = (() => { try { return bl.load(); } catch (e) { return { error: e.message }; } })();

check('the manifest loads and validates', () => {
  assert.ok(!list.error, list.error || '');
  return `${list.manifest.blocked.length} blocked · ${list.manifest.watch.length} watch · sha ${list.sha256.slice(0, 12)}`;
});

check('every blocked pair carries at least four recorded generations', () => {
  for (const e of list.manifest.blocked) {
    assert.ok(Array.isArray(e.evidence) && e.evidence.length >= bl.THRESHOLD, `${e.family}:${e.tag} has ${e.evidence && e.evidence.length}`);
  }
  return `${list.manifest.blocked.reduce((s, e) => s + e.evidence.length, 0)} generations cited`;
});

check('every cited generation exists in the verdicts and produced no usable row', () => {
  const problems = bl.auditAgainstVerdicts(list, path.join(ROOT, 'eval', 'runs'));
  assert.deepStrictEqual(problems, [], problems.slice(0, 3).join('; '));
  return 'evidence reconciles with verdicts';
});

check('evidence is keyed by translation sha, not by verdict-directory count', () => {
  for (const e of list.manifest.blocked) {
    const shas = new Set(e.evidence.map(x => x.translationSha256));
    assert.strictEqual(shas.size, e.evidence.length, `${e.family}:${e.tag} cites the same translation twice`);
    assert.ok(e.qualifyingGenerations >= shas.size, `${e.family}:${e.tag} claims more generations than it cites`);
  }
  return 'no duplicated translation counted twice';
});

check('a blocked pair that ever produced a usable row is refused', () => {
  const file = writeCopy(m => { m.blocked[0].maxOkEver = 5; });
  expectThrow(file, /produced .* usable rows/);
  return 'maxOkEver > 0 refused';
});

check('a block with fewer than four generations is refused', () => {
  const file = writeCopy(m => { m.blocked[0].evidence = m.blocked[0].evidence.slice(0, 3); });
  expectThrow(file, /fewer than 4/);
  return 'short evidence refused';
});

check('a duplicate pair is refused', () => {
  const file = writeCopy(m => { m.blocked.push(JSON.parse(JSON.stringify(m.blocked[0]))); });
  expectThrow(file, /duplicate pair/);
  return 'duplicate refused';
});

check('evidence without a translation sha is refused', () => {
  const file = writeCopy(m => { m.blocked[0].evidence[0].translationSha256 = 'not-a-sha'; });
  expectThrow(file, /translation sha/);
  return 'malformed evidence refused';
});

check('a watch entry is never skipped as blocked', () => {
  for (const [key] of list.watch) {
    const [family, tag] = key.split(':');
    assert.notStrictEqual(list.classify(family, tag), 'blocked', `${key} is watched but classified blocked`);
  }
  return `${list.watch.size} watched pairs stay schedulable`;
});

check('an explicit override beats the block, and nothing else does', () => {
  const [key] = [...list.blocked.keys()];
  const [family, tag] = key.split(':');
  assert.strictEqual(list.classify(family, tag), 'blocked');
  assert.strictEqual(list.classify(family, tag, bl.parseOverrides(`${family}:${tag}`)), 'override');
  assert.throws(() => bl.parseOverrides('nonsense'), /malformed override/);
  return 'override is explicit and validated';
});

check('partition never silently drops a cell', () => {
  const cells = [...list.blocked.keys(), ...list.watch.keys()].map(k => { const [family, tag] = k.split(':'); return { family, tag }; });
  const { scheduled, skipped } = list.partition(cells);
  assert.strictEqual(scheduled.length + skipped.length, cells.length);
  assert.strictEqual(skipped.length, list.blocked.size);
  for (const s of skipped) assert.strictEqual(s.blocklisted, true);
  return `${scheduled.length} scheduled · ${skipped.length} skipped`;
});

check('the manifest hash changes when the policy changes', () => {
  const file = writeCopy(m => { m.blocked[0].reason = 'edited'; });
  assert.notStrictEqual(bl.sha256File(file), list.sha256);
  return 'a stale snapshot is detectable';
});

check('the runner consults the blocklist before planning', () => {
  const src = fs.readFileSync(path.join(ROOT, 'eval', 'scripts', 'translate_all_cells.js'), 'utf8');
  const gate = src.indexOf('blocklistLib.load');
  const queue = src.indexOf('= buildQueue(cells, familyOrder)');
  assert.ok(gate > 0, 'the runner never loads the blocklist');
  assert.ok(queue > gate, 'the blocklist is applied after the queue is built, so blocked cells would still be scheduled');
  assert.ok(/blocklistedCallsAvoided/.test(src), 'the summary does not record the avoided work');
  return 'loaded before planning, recorded in the summary';
});

check('coverage reports blocked cells separately and never as complete', () => {
  const src = fs.readFileSync(path.join(ROOT, 'eval', 'scripts', 'check_run_coverage.js'), 'utf8');
  assert.ok(/blocklistLib\.load/.test(src), 'coverage ignores the blocklist');
  assert.ok(/SCHEDULING COMPLETE/.test(src) && /CORPUS INCOMPLETE/.test(src), 'coverage has no blocked-aware verdict');
  assert.ok(/remaining incomplete|scientific coverage/i.test(src), 'coverage does not state that a blocked cell stays incomplete');
  assert.ok(/blockedTotal/.test(src), 'coverage never counts blocked cells');
  return 'two measures reported';
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);
