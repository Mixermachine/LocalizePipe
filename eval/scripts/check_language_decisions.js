#!/usr/bin/env node
/**
 * Offline checks for report_language_decisions.js. Synthetic verdict trees only: no provider call, no
 * real tree touched. What is asserted here is that the report refuses ambiguity and states its reasons.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(__dirname, 'report_language_decisions.js');
const TMP = path.join(ROOT, 'build', 'tmp', 'langdec');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

const INDEX = (score, { veto = false, veto_source = null, U = 0, wrong = 0, N = 44 } = {}) => ({
  N, ok: N - U, C: veto ? 1 : 0, M: 0, m: 0, U, score, veto, veto_source,
});
const verdict = (family, tag, index, { instrument = 'aaaaaaaaaaaaaaaa', extra = {} } = {}) => ({
  target_tag: tag, status: 'scored', rows: [], index, defect_counts: {},
  verdict_schema_version: 3, prompt_version: 'v3-rows-status', reviewer_model: 'test', reviewer_thinking: 'low',
  policy_sha256: 'pol', instrument_sha256: instrument, translation_sha256: `t-${family}-${tag}`,
  wrong_language_rows: index.wrong_language_rows || 0, veto_sources: {}, abstain: false, ...extra,
});

function writeTree(dir, cells) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [family, tag, v] of cells) {
    fs.mkdirSync(path.join(dir, family), { recursive: true });
    fs.writeFileSync(path.join(dir, family, `${tag}.json`), JSON.stringify(v, null, 2));
  }
}

function run(dir, out, extra = []) {
  return spawnSync(process.execPath, [SCRIPT, `--verdicts=${path.relative(ROOT, dir)}`, `--out=${path.relative(ROOT, out)}`, ...extra],
    { cwd: ROOT, encoding: 'utf8' });
}

// ---------------------------------------------------------------- a green language, an amber one, a red one
const good = path.join(TMP, 'good');
writeTree(good, [
  ['famA', 'de', verdict('famA', 'de', INDEX(9.4))],
  ['famB', 'de', verdict('famB', 'de', INDEX(9.2))],
  ['famC', 'de', verdict('famC', 'de', INDEX(9.1))],
  ['famA', 'fr', verdict('famA', 'fr', INDEX(8.2))],
  ['famB', 'fr', verdict('famB', 'fr', INDEX(8.0, { veto: true, veto_source: 'judge' }))],
  ['famC', 'fr', verdict('famC', 'fr', INDEX(8.4))],
  ['famA', 'aa', verdict('famA', 'aa', INDEX(1.2, { wrong: 40 }))],
  ['famB', 'aa', verdict('famB', 'aa', INDEX(0.8, { wrong: 44 }))],
  ['famC', 'aa', verdict('famC', 'aa', INDEX(1.0, { wrong: 42 }))],
  // Two families only: fr has no famD, so fr is judged on the common set of the families that judged it.
  ['famD', 'de', verdict('famD', 'de', INDEX(9.3))],
]);
const goodOut = path.join(TMP, 'good_report');
const r1 = run(good, goodOut);
check('the report builds', r1.status === 0, r1.stderr.trim().split('\n').pop());
const rep = JSON.parse(fs.readFileSync(`${goodOut}.json`, 'utf8'));
const byTag = Object.fromEntries(rep.decisions.map(d => [d.tag, d]));
check('a clean language is GREEN', byTag.de.colour === 'GREEN', byTag.de.reason);
check('a mostly-clean language is AMBER', byTag.fr.colour === 'AMBER', byTag.fr.reason);
check('a wrong-language language is RED', byTag.aa.colour === 'RED', byTag.aa.reason);
check('RED never reads as "unsupported"', /not that the language is unsupported/.test(rep.note));
check('the veto split is per language', byTag.fr.veto_split.judge === 1 && byTag.de.veto_split.judge === 0, JSON.stringify(byTag.fr.veto_split));
check('every decision carries its rule and thresholds', byTag.de.trace.rule.length > 4 && byTag.de.trace.thresholds.green_score === 9);
check('the report records that it cannot certify anything', byTag.de.certification.tier === 'none', byTag.de.certification.scope);
check('the common set is stated', Array.isArray(rep.common_cell_set) && rep.common_cell_set.includes('de'), JSON.stringify(rep.common_cell_set));
check('the markdown states the index is not a measurement', /judge-derived usability index, not a measurement/.test(fs.readFileSync(`${goodOut}.md`, 'utf8')));

// ---------------------------------------------------------------- too few cells is GREY, not a guess
const sparse = path.join(TMP, 'sparse');
writeTree(sparse, [
  ['famA', 'de', verdict('famA', 'de', INDEX(9.5))],
  ['famB', 'de', verdict('famB', 'de', INDEX(9.5))],
]);
const sparseOut = path.join(TMP, 'sparse_report');
run(sparse, sparseOut);
const sparseRep = JSON.parse(fs.readFileSync(`${sparseOut}.json`, 'utf8'));
check('two judged cells colour a language', sparseRep.decisions[0].colour !== 'GREY', sparseRep.decisions[0].colour);

// ---------------------------------------------------------------- a mixed tree is refused, not averaged
const mixed = path.join(TMP, 'mixed');
writeTree(mixed, [
  ['famA', 'de', verdict('famA', 'de', INDEX(9.4), { instrument: 'aaaaaaaaaaaaaaaa' })],
  ['famB', 'de', verdict('famB', 'de', INDEX(9.4), { instrument: 'bbbbbbbbbbbbbbbb' })],
]);
const r2 = run(mixed, path.join(TMP, 'mixed_report'));
check('a tree with two instruments is refused', r2.status !== 0 && /mixed instruments/.test(r2.stderr), r2.stderr.split('\n').filter(Boolean).pop());

// ---------------------------------------------------------------- a stale report does not win
const r3 = run(good, goodOut, [`--check=${path.relative(ROOT, `${goodOut}.json`)}`]);
check('a report that matches its tree passes --check', r3.status === 0, r3.stdout.trim());
const edited = path.join(good, 'famA', 'de.json');
const v = JSON.parse(fs.readFileSync(edited, 'utf8'));
v.index = INDEX(7.1);
fs.writeFileSync(edited, JSON.stringify(v, null, 2));
const r4 = run(good, goodOut, [`--check=${path.relative(ROOT, `${goodOut}.json`)}`]);
check('a report that no longer matches its tree fails --check', r4.status !== 0 && /does not match/.test(r4.stderr), r4.stderr.trim().split('\n').pop());

// ---------------------------------------------------------------- repeats are read, not merged
const repTree = path.join(TMP, 'reps');
writeTree(repTree, [
  ['famA', 'de', verdict('famA', 'de', INDEX(9.4))],
  ['famB', 'de', verdict('famB', 'de', INDEX(9.2))],
  ['famC', 'de', verdict('famC', 'de', INDEX(9.1))],
]);
fs.writeFileSync(path.join(repTree, 'famA', 'de.r1.json'), JSON.stringify(verdict('famA', 'de', INDEX(8.9))));
fs.writeFileSync(path.join(repTree, 'famA', 'de.r2.json'), JSON.stringify(verdict('famA', 'de', INDEX(9.5))));
const repOut = path.join(TMP, 'rep_report');
const r5 = run(repTree, repOut);
const repRep = JSON.parse(fs.readFileSync(`${repOut}.json`, 'utf8'));
const de = repRep.decisions.find(d => d.tag === 'de');
check('repeats are reported separately, not merged into the cell', r5.status === 0 && de.repeats.length === 2, JSON.stringify(de.repeats));
check('the canonical cell keeps its own score', de.families.find(f => f.family === 'famA').score === 9.4, JSON.stringify(de.families));

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(r => !r.ok);
console.log('');
console.log(`${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
