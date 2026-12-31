#!/usr/bin/env node
/**
 * Offline checks for generate_dashboard_v3.js. Synthetic tree, fixed clock, no provider call.
 * The page is asserted as data first (everything a reader needs is in the payload) and as a document
 * second (self-contained, deterministic, escaped).
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(__dirname, 'generate_dashboard_v3.js');
const TMP = path.join(ROOT, 'build', 'tmp', 'dashv3');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

const idx = (score, { veto = false, via = null, U = 0, wrong = 0 } = {}) => ({
  N: 44, ok: 44 - U - (veto ? 1 : 0), C: veto ? 1 : 0, M: 0, m: 0, U, score, veto, veto_source: via, uncertain_share: U / 44,
});
const verdict = (family, tag, index, extra = {}) => ({
  target_tag: tag, status: 'scored', index, verdict_schema_version: 3, prompt_version: 'v3-rows-status',
  policy_sha256: 'pol', instrument_sha256: 'i0123456789abcdef', translation_sha256: `t-${family}-${tag}`,
  wrong_language_rows: index.wrong_language_rows || 0, abstain: false,
  rows: [1, 2].map(r => ({ r, v: 'ok', codes: [], veto_source: null })),
  judge_usage: { totalTokens: 100 }, ...extra,
});

function buildTree(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  const put = (rel, obj) => {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(obj, null, 2));
  };
  put('verdicts/famA/de.json', verdict('famA', 'de', idx(9.4)));
  put('verdicts/famB/de.json', verdict('famB', 'de', idx(9.2)));
  put('verdicts/famC/de.json', verdict('famC', 'de', idx(9.1)));
  put('verdicts/famA/fr.json', verdict('famA', 'fr', idx(8.2, { veto: true, via: 'judge' })));
  put('verdicts/famB/fr.json', verdict('famB', 'fr', idx(8.0)));
  put('verdicts/famC/fr.json', verdict('famC', 'fr', idx(8.4)));
  // A whole-cell answer has no per-row records: the page must say so instead of rendering 44 blanks.
  put('verdicts/famA/aa.json', verdict('famA', 'aa', idx(0.6, { veto: true, via: 'judge', wrong: 44 }), {
    status: 'language_failure', rows: [{ r: 0, v: 'critical', codes: [{ code: 'wrong_language', evidence: null }] }],
    language_failure: { ranges: [[1, 44]], wrong: 44, untranslated: 0 },
  }));
  put('verdicts/famB/aa.json', verdict('famB', 'aa', idx(0.5, { veto: true, via: 'deterministic', wrong: 44 }), { status: 'language_failure', rows: [], language_failure: { ranges: [[1, 44]], wrong: 44, untranslated: 0 } }));
  put('verdicts/famC/aa.json', verdict('famC', 'aa', idx(0.4, { veto: true, via: 'judge', wrong: 44 }), { status: 'language_failure', rows: [], language_failure: { ranges: [[1, 44]], wrong: 44, untranslated: 0 } }));
  // Repeat verdicts are history beside the canonical cell, not replacements.
  put('verdicts/famA/de.r1.json', verdict('famA', 'de', idx(9.1)));
  // Invalid records explain a missing verdict.
  put('verdicts/_invalid/famD/de.json', { attempts: 2, reason: 'invalid_response', lastAt: '2026-12-02T00:00:00.000Z', errors: ['rows length 1 ≠ 44'] });
  // Source/target text for row rendering, plus a hostile payload.
  // A translation with no verdict at all is a missing cell, not an invisible one.
  put('translations/famC/xx.json', [{ source_text: 'Open', normalized_translation: 'Öffnen' }]);
  put('translations/famA/de.json', [
    { source_text: 'Save </script><script>alert(1)</script>', normalized_translation: 'Speichern' },
    { source_text: 'Cancel', normalized_translation: 'Abbrechen' },
  ]);
}

const TREE = path.join(TMP, 'tree');
buildTree(TREE);
const OUT1 = path.join(TMP, 'page1.html');
const OUT2 = path.join(TMP, 'page2.html');
const runBuild = (out, { gold = path.join(TREE, 'gold'), extra = [] } = {}) => spawnSync(process.execPath, [
  SCRIPT, `--verdicts=${path.relative(ROOT, path.join(TREE, 'verdicts'))}`,
  `--translations=${path.relative(ROOT, path.join(TREE, 'translations'))}`,
  `--state=${path.relative(ROOT, path.join(TREE, 'state'))}`,
  `--gold-dir=${path.relative(ROOT, gold)}`,
  `--out=${path.relative(ROOT, out)}`, '--generated-at=1764800000000', '--thresholds=eval/judge_v3_thresholds.json', ...extra,
], { cwd: ROOT, encoding: 'utf8' });

const r1 = runBuild(OUT1);
check('the page builds', r1.status === 0, (r1.stderr || r1.stdout).trim().split('\n').pop());
const html = fs.readFileSync(OUT1, 'utf8');
const payload = JSON.parse(fs.readFileSync(path.join(TMP, 'page1_data.json'), 'utf8'));

check('the page is one self-contained file', !/<link\b/i.test(html) && !/<script[^>]+src=/i.test(html));
check('the page has no external URL', !/https?:\/\//i.test(html), (html.match(/https?:\/\/[^\s"']+/i) || [''])[0]);
check('a </script> inside a translation cannot close the data block', !html.includes('alert(1)</script>'), 'escaped');

const de = payload.languages.find(l => l.tag === 'de');
check('a clean language is GREEN with its inputs', de && de.colour === 'GREEN' && de.families.length === 3, de && de.reason);
check('every language row carries veto, counts and certification',
  payload.languages.every(l => l.veto_split && Number.isFinite(l.cells_judged) && l.certification && l.certification.tier),
  JSON.stringify(payload.languages.map(l => l.certification.tier)));
check('certification is "none" without operator labels', de.certification.tier === 'none');
check('the noise floor is stated as pending', payload.meta.noise_floor === 'pending');
check('the page says the index is not a measurement', /not a measurement/.test(payload.meta.judge_derived));

const aa = payload.cells.find(c => c.tag === 'aa');
check('a whole-cell answer is labelled, not rendered as 44 blanks', aa && aa.status === 'language_failure' && aa.language_ranges, JSON.stringify(aa && aa.language_ranges));
check('row text is carried for per-row evidence',
  payload.cells.some(c => c.rows.some(r => r.source && r.target)), 'source/target present');
const famA = payload.cells.find(c => c.family === 'famA' && c.tag === 'de');
check('repeats are kept beside the canonical cell', famA.repeats.length === 1 && famA.score === 9.4, JSON.stringify(famA.repeats));

check('invalid cells are named in coverage', payload.coverage.invalid === 1 && payload.coverage.invalid_cells[0].tag === 'de', JSON.stringify(payload.coverage.invalid_cells));
check('missing cells are counted', payload.coverage.missing >= 1, String(payload.coverage.missing));

const r2 = runBuild(OUT2);
check('a fixed clock makes the build byte-identical', r2.status === 0 && fs.readFileSync(OUT2, 'utf8') === html, 'compared');

// A mixed tree is two answers, not one page.
const mixed = path.join(TMP, 'mixed');
buildTree(mixed);
const vp = path.join(mixed, 'verdicts', 'famB', 'de.json');
const v = JSON.parse(fs.readFileSync(vp, 'utf8'));
v.instrument_sha256 = 'f'.repeat(16);
fs.writeFileSync(vp, JSON.stringify(v));
const r3 = spawnSync(process.execPath, [
  SCRIPT, `--verdicts=${path.relative(ROOT, path.join(mixed, 'verdicts'))}`,
  `--translations=${path.relative(ROOT, path.join(mixed, 'translations'))}`,
  `--out=${path.relative(ROOT, path.join(TMP, 'mixed.html'))}`, '--generated-at=0',
], { cwd: ROOT, encoding: 'utf8' });
check('a mixed-instrument tree is refused', r3.status !== 0 && /mixed instruments/.test(r3.stderr), r3.stderr.trim().split('\n').pop());

// A gold sheet is the only thing that can raise certification.
const gold = path.join(TMP, 'gold');
fs.mkdirSync(gold, { recursive: true });
fs.writeFileSync(path.join(gold, 'de.score.json'), JSON.stringify({ exact_agreement: 0.93, rows_labeled: 44 }));
const OUT3 = path.join(TMP, 'page3.html');
runBuild(OUT3, { gold });
const goldPayload = JSON.parse(fs.readFileSync(path.join(TMP, 'page3_data.json'), 'utf8'));
const goldDe = goldPayload.languages.find(l => l.tag === 'de');
check('operator labels raise certification for that language only',
  goldDe.certification.tier === 'operator_validated' && goldPayload.languages.find(l => l.tag === 'fr').certification.tier === 'none',
  JSON.stringify(goldPayload.languages.map(l => [l.tag, l.certification.tier])));

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(r => !r.ok);
console.log('');
console.log(`${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
