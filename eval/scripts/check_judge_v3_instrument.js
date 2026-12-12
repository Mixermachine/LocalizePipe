#!/usr/bin/env node
/**
 * check_judge_v3_instrument.js — proof that the v3 instrument is the instrument the plan describes.
 *
 * No provider call: every case is either a pure function or a canned answer fed through the real write
 * path with `--dry-answer`.
 *
 * Usage: node eval/scripts/check_judge_v3_instrument.js
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const runState = require('./lib/run_state');
const judgeV3 = require('./lib/judge_v3');
const { buildV3Judge } = require('./lib/judge_prompt_v3');

const ROOT = runState.ROOT;


// ---------------------------------------------------------------- fixture run
// These checks used the live `regen-2026-12-01` run, so any change to the prompt builder or its version
// string made every cell look incomplete and the whole suite failed for a reason unrelated to the check.
// A copy with the *current* builder identity is written once, so the checks exercise the instrument
// rather than the age of a run.
const FIXTURE_RUN = '_check_v3_fixture';
function fixtureRun() {
  const fs2 = require('fs');
  const path2 = require('path');
  const src = path2.join(ROOT, 'eval', 'runs', 'regen-2026-12-01');
  const dst = path2.join(ROOT, 'eval', 'runs', FIXTURE_RUN);
  if (fs2.existsSync(dst)) fs2.rmSync(dst, { recursive: true, force: true });
  fs2.mkdirSync(dst, { recursive: true });
  const { PROMPT_VERSION } = require('./lib/translate_prompt');
  const builder = require('crypto').createHash('sha256').update(fs2.readFileSync(path2.join(ROOT, 'eval', 'scripts', 'lib', 'translate_prompt.js'))).digest('hex');
  for (const part of ['translations', 'meta']) {
    const from = path2.join(src, part);
    if (!fs2.existsSync(from)) continue;
    fs2.cpSync(from, path2.join(dst, part), { recursive: true });
  }
  const metaRoot = path2.join(dst, 'meta');
  const walk = (dir) => {
    for (const e of fs2.readdirSync(dir, { withFileTypes: true })) {
      const full = path2.join(dir, e.name);
      if (e.isDirectory()) { walk(full); continue; }
      if (!e.name.endsWith('.json')) continue;
      const m = JSON.parse(fs2.readFileSync(full, 'utf8'));
      m.promptVersion = PROMPT_VERSION;
      m.promptBuilderSha256 = builder;
      m.delivery = 'raw';
      fs2.writeFileSync(full, JSON.stringify(m, null, 2));
    }
  };
  if (fs2.existsSync(metaRoot)) walk(metaRoot);
  return dst;
}
const FIXTURE = fixtureRun();
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };

// ---------------------------------------------------------------- index properties
const allOf = (v, n = 44) => Array.from({ length: n }, (_, i) => ({ r: i + 1, v }));
{
  const ok = judgeV3.indexOf(allOf('ok'), 44);
  check('all-ok scores 10', Math.abs(ok.score - 10) < 1e-9, String(ok.score));
  const minor = judgeV3.indexOf(allOf('minor'), 44);
  check('all-minor scores 5', Math.abs(minor.score - 5) < 1e-9, String(minor.score));
  const crit = judgeV3.indexOf(allOf('critical'), 44);
  check('all-critical scores 0 and vetoes', crit.score === 0 && crit.veto, `${crit.score}, veto=${crit.veto}`);
  const major = judgeV3.indexOf(allOf('major'), 44);
  check('all-major scores 0 without a veto', major.score === 0 && !major.veto, `${major.score}, veto=${major.veto}`);
  const one = judgeV3.indexOf([{ r: 1, v: 'minor' }, ...allOf('ok').slice(1)], 44);
  check('one minor scores below all-ok', one.score < ok.score, `${one.score} < ${ok.score}`);
  // The plan's two hand-checks, built row by row so every r is distinct.
  const fromCounts = (C, M, m, U = 0, n = 44) => {
    const rows = [];
    let r = 1;
    for (let i = 0; i < C; i++) rows.push({ r: r++, v: 'critical' });
    for (let i = 0; i < M; i++) rows.push({ r: r++, v: 'major' });
    for (let i = 0; i < m; i++) rows.push({ r: r++, v: 'minor' });
    for (let i = 0; i < U; i++) rows.push({ r: r++, v: 'uncertain' });
    while (r <= n) rows.push({ r: r++, v: 'ok' });
    return rows;
  };
  const de = judgeV3.indexOf(fromCounts(1, 3, 4), 44);
  check('de (C1/M3/m4) scores 8.64', Math.abs(de.score - 8.64) < 0.005, String(de.score));
  const aa = judgeV3.indexOf(fromCounts(35, 7, 2), 44);
  check('aa (C35/M7/m2) scores 0.23', Math.abs(aa.score - 0.23) < 0.005, String(aa.score));
  // Double counting: the same row twice must be an error, not a longer numerator.
  let threw = false;
  try { judgeV3.indexOf([{ r: 1, v: 'critical' }, { r: 1, v: 'critical' }], 44); } catch { threw = true; }
  check('a duplicated row is refused by the index', threw);
  // Over-subscription: more rows than the cell must throw rather than produce a negative remainder.
  let threw2 = false;
  try { judgeV3.indexOf(allOf('minor', 45), 44); } catch { threw2 = true; }
  check('more rows than N is refused', threw2);
  check('no input can exceed 10', [ok, minor, crit, major, one, de, aa].every(x => x.score <= 10));
  check('counts always sum to N', [ok, minor, crit, major, de, aa].every(x => x.C + x.M + x.m + x.U + x.ok === x.N));
  // The minor credit is data, so the pilot can vary it.
  const noCredit = judgeV3.indexOf(fromCounts(0, 0, 10), 44, { minorCredit: 0 });
  const fullCredit = judgeV3.indexOf(fromCounts(0, 0, 10), 44, { minorCredit: 1 });
  // 10 minor + 34 ok: credit 0 → 34/44 of 10 = 7.73; credit 1 → 44/44 = 10.
  check('minor credit is a parameter, not a constant', Math.abs(noCredit.score - 7.73) < 0.01 && Math.abs(fullCredit.score - 10) < 0.01, `${noCredit.score} / ${fullCredit.score}`);
}

// ---------------------------------------------------------------- schema validation
const targets = Array.from({ length: 44 }, (_, i) => `row ${i + 1} text`);
const good = {
  status: 'scored',
  rows: Array.from({ length: 44 }, (_, i) => (i === 23
    ? { r: 24, v: 'critical', code: 'currency_or_number', evidence: 'row 24 text' }
    : { r: i + 1, v: 'ok' })),
};
{
  const r = judgeV3.parseAnswer(good, { rowCount: 44, targets });
  check('a well-formed answer parses', r.ok, r.ok ? '' : r.errors.join('; '));

  const missingRow = judgeV3.parseAnswer({ ...good, rows: good.rows.slice(0, 43) }, { rowCount: 44, targets });
  check('a missing row is rejected', !missingRow.ok, missingRow.errors[0]);

  const dup = judgeV3.parseAnswer({ ...good, rows: [...good.rows.slice(0, 43), good.rows[0]] }, { rowCount: 44, targets });
  check('a duplicate row is rejected', !dup.ok, dup.errors[0]);

  const badEnum = judgeV3.parseAnswer({ ...good, rows: good.rows.map((x, i) => (i === 0 ? { r: 1, v: 'terrible' } : x)) }, { rowCount: 44, targets });
  check('an unknown status is rejected', !badEnum.ok, badEnum.errors[0]);

  const badCode = judgeV3.parseAnswer({ ...good, rows: good.rows.map((x, i) => (i === 0 ? { r: 1, v: 'major', code: 'style', evidence: 'row 1' } : x)) }, { rowCount: 44, targets });
  check('an unknown code is rejected', !badCode.ok, badCode.errors[0]);

  // One invented span is a doubt about one row: the row is demoted to `uncertain` and the other 43 survive.
  // Two invented spans mean the judge is mislabelling rows, and then the whole answer is rejected.
  const invented = judgeV3.parseAnswer({ ...good, rows: good.rows.map((x, i) => (i === 0 ? { r: 1, v: 'major', code: 'meaning', evidence: 'this text is not in the row' } : x)) }, { rowCount: 44, targets });
  check('one invented span demotes its row instead of the answer', invented.ok && invented.rows.some(r => r.r === 1 && r.v === 'uncertain'), JSON.stringify(invented.errors || []));
  const invented2 = judgeV3.parseAnswer({ ...good, rows: good.rows.map((x, i) => (i <= 1 ? { r: i + 1, v: 'major', code: 'meaning', evidence: 'this text is not in the row' } : x)) }, { rowCount: 44, targets });
  check('two invented spans reject the answer', !invented2.ok, (invented2.errors || [])[0]);

  const okWithCode = judgeV3.parseAnswer({ ...good, rows: good.rows.map((x, i) => (i === 0 ? { r: 1, v: 'ok', code: 'meaning' } : x)) }, { rowCount: 44, targets });
  check('ok carrying a code is rejected', !okWithCode.ok, okWithCode.errors[0]);

  const tooManyAlso = judgeV3.parseAnswer({ ...good, rows: good.rows.map((x, i) => (i === 0 ? { r: 1, v: 'major', code: 'meaning', evidence: 'row 1', also: [{ code: 'grammar', evidence: 'row 1' }, { code: 'register', evidence: 'row 1' }, { code: 'other', evidence: 'row 1' }] } : x)) }, { rowCount: 44, targets });
  check('more than two secondary codes is rejected', !tooManyAlso.ok, tooManyAlso.errors[0]);

  // Row 37 of the corpus is placeholder-only. A format_markup finding there can only be anchored in the SOURCE, and the
  // validator used to reject the whole verdict for it. Table-driven so a future refactor cannot silently revert this.
  const src37 = 'Version %1$s available Release: %2$s';
  const tgtDropped = 'row 37 text without the second token';      // %2$s missing
  const tgtIntact = 'row 37 text %2$s keeps both %1$s tokens';
  const withSrc = (code, evidence, targetText) => judgeV3.parseAnswer(
    { ...good, rows: good.rows.map((x, i) => (i === 0 ? { r: 1, v: 'critical', code, evidence } : x)) },
    { rowCount: 44, targets: [targetText, ...targets.slice(1)], sources: [src37, ...targets.slice(1)] },
  );
  const fmtDropped = withSrc('format_markup', 'available Release: %2$s', tgtDropped);
  check('format_markup on a dropped placeholder may cite the source', fmtDropped.ok
    && (fmtDropped.warnings || []).some(w => /evidenced from the source/.test(w)), (fmtDropped.errors || []).join('; '));
  const fmtIntact = withSrc('format_markup', 'available Release: %2$s', tgtIntact);
  check('format_markup is refused when the target keeps the token', !fmtIntact.ok
    || (fmtIntact.rows || []).every(r => r.r !== 1 || r.v !== 'critical'), JSON.stringify(fmtIntact.rows && fmtIntact.rows[0]));
  const fmtProse = withSrc('format_markup', 'available Release:', tgtDropped);
  check('format_markup prose evidence still needs the target', !fmtProse.ok
    || (fmtProse.rows || []).every(r => r.r !== 1 || r.v !== 'critical'), 'prose accepted from source');
  const meaningSrc = withSrc('meaning', 'available Release: %2$s', tgtDropped);
  check('other codes may not cite the source', !meaningSrc.ok
    || (meaningSrc.rows || []).every(r => r.r !== 1 || r.v !== 'critical'), 'meaning accepted from source');
  const currencySrc = withSrc('currency_or_number', 'available %2$s', tgtDropped);
  check('currency_or_number is out of scope', !currencySrc.ok
    || (currencySrc.rows || []).every(r => r.r !== 1 || r.v !== 'critical'), 'currency accepted from source');

  const absence = judgeV3.parseAnswer({ ...good, rows: good.rows.map((x, i) => (i === 0 ? { r: 1, v: 'critical', code: 'omission' } : x)) }, { rowCount: 44, targets });
  check('a defect of absence may omit a target span', absence.ok, absence.ok ? '' : absence.errors.join('; '));
}

// ---------------------------------------------------------------- language_failure
{
  const goodFailure = {
    status: 'language_failure', rows_reviewed: 44,
    counts: { critical: 40, major: 2, minor: 1, uncertain: 1 },
    wrong_language_rows: [[1, 35]], untranslated_rows: [[36, 40]], uncertain_rows: [[41, 41]],
  };
  const ok = judgeV3.parseAnswer(goodFailure, { rowCount: 44, targets });
  check('a language_failure with counts parses', ok.ok, ok.ok ? '' : ok.errors.join('; '));
  const badCounts = judgeV3.parseAnswer({ ...goodFailure, counts: { critical: 39, major: 2, minor: 1, uncertain: 1 } }, { rowCount: 44, targets });
  check('counts that disagree with the ranges are rejected', !badCounts.ok, badCounts.errors[0]);
  const overlap = judgeV3.parseAnswer({ ...goodFailure, counts: { critical: 41, major: 2, minor: 1, uncertain: 0 }, wrong_language_rows: [[1, 36]], untranslated_rows: [[36, 40]] }, { rowCount: 44, targets });
  check('overlapping ranges are rejected', !overlap.ok, overlap.errors[0]);
}

// ---------------------------------------------------------------- merge and veto provenance
{
  // The case the plan names: the judge calls it critical, the verifier calls it major. The row is one
  // defect, and the veto came from the judge.
  const det = new Map([[24, [{ type: 'currency-detached' }]]]);
  const judgeWins = { deterministic_severity: { 'currency-detached': 'major' } };
  const rows = judgeV3.mergeRows([{ r: 24, v: 'critical', codes: [{ code: 'currency_or_number', source: 'judge' }] }], det, judgeWins);
  check('judge critical + deterministic major keeps one row', rows.length === 1 && rows[0].v === 'critical');
  check('veto_source names the judge, not both', rows[0].veto_source === 'judge', String(rows[0].veto_source));

  const detOnly = judgeV3.mergeRows([{ r: 24, v: 'ok', codes: [] }], new Map([[24, [{ type: 'missing' }]]]), null);
  check('a deterministic critical alone vetoes', detOnly[0].v === 'critical' && detOnly[0].veto_source === 'deterministic');

  const both = judgeV3.mergeRows([{ r: 24, v: 'critical', codes: [] }], new Map([[24, [{ type: 'missing' }]]]), null);
  check('two critical sources report both', both[0].veto_source === 'both');

  const policy = { deterministic_severity: { 'escaped-percent-lost': 'major' } };
  const minorDet = judgeV3.mergeRows([{ r: 3, v: 'ok', codes: [] }], new Map([[3, [{ type: 'escaped-percent-lost' }]]]), policy);
  check('the policy file decides a deterministic severity', minorDet[0].v === 'major' && !minorDet[0].veto_source);
}

// ---------------------------------------------------------------- colour precedence
{
  const cell = (score, veto, wrongLanguageRows = 0, U = 0, family = 'f') => ({ family, score, veto, C: veto ? 1 : 0, U, N: 44, wrong_language_rows: wrongLanguageRows });
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'judge_v3_thresholds.json'), 'utf8'));
  // min_cells is 1: a single good translation is enough, because at temperature 0 a passing cell is
  // reproducible rather than a lucky draw. What must not colour a language is *no* assessable cell.
  check('a single good cell is GREEN', judgeV3.colourFor({ cells: [cell(9.9, false)], thresholds: t }).colour === 'GREEN');
  // Guard for a standing instruction: 35b's cells came from two hardware profiles, and that must be an
  // annotation only. If provenance ever starts to move the colour, this fails.
  {
    const plain = cell(9.5, false);
    const annotated = Object.assign(cell(9.5, false), { provenance: { host: '127.0.0.1:11434', concurrency: 1 } });
    const a = judgeV3.colourFor({ cells: [plain], thresholds: t });
    const b = judgeV3.colourFor({ cells: [annotated], thresholds: t });
    check('translation provenance does not change the colour', a.colour === b.colour, `${a.colour} vs ${b.colour}`);
  }
  check('no assessable cell is GREY', judgeV3.colourFor({ cells: [{ family: 'A', score: 9.9, veto: false, C: 0, U: 0, N: 44, wrong_language_rows: 0, abstain: true }], thresholds: t }).colour === 'GREY');
  check('a veto plus high wrong-language share is RED', judgeV3.colourFor({ cells: [cell(5.0, true, 30), cell(5.1, true, 30), cell(5.2, true, 30)], thresholds: t }).colour === 'RED');
  check('uncertain-heavy cells are GREY', judgeV3.colourFor({ cells: [cell(9.5, false, 0, 10), cell(9.5, false, 0, 10), cell(9.5, false, 0, 10)], thresholds: t }).colour === 'GREY');
  check('a clean, high, veto-free language is GREEN', judgeV3.colourFor({ cells: [cell(9.5, false), cell(9.6, false), cell(9.4, false)], thresholds: t }).colour === 'GREEN');
  check('a good score with a veto is AMBER', judgeV3.colourFor({ cells: [cell(9.5, true), cell(9.6, false), cell(9.4, false)], thresholds: t }).colour === 'AMBER');
  // A high, veto-free score that is nevertheless >20% wrong language must be RED, not GREEN.
  check('precedence puts RED before GREEN', judgeV3.colourFor({ cells: [cell(9.5, false, 12), cell(9.6, false, 12), cell(9.4, false, 12)], thresholds: t }).colour === 'RED');
  check('precedence puts GREY before RED', judgeV3.colourFor({ cells: [cell(4.0, true, 0, 10), cell(4.0, true, 0, 10), cell(4.0, true, 0, 10)], thresholds: t }).colour === 'GREY');
  // A clean family must not be credited with another family's cells, and must not pay for its vetoes.
  const mixed = judgeV3.colourFor({ cells: [
    cell(9.6, true, 0, 0, 'A'), cell(9.5, false, 0, 0, 'A'), cell(9.4, false, 0, 0, 'A'),
    cell(8.0, false, 0, 0, 'B'), cell(8.0, false, 0, 0, 'B'), cell(8.0, false, 0, 0, 'B'),
  ], thresholds: t });
  check('a 2-veto-free family does not borrow another family record', mixed.colour === 'AMBER', `${mixed.colour}: ${mixed.reason}`);
  // min_cells counts the language's judged cells: one cell must not decide a language, three may.
  const spread = judgeV3.colourFor({ cells: [cell(9.5, false, 0, 0, 'A'), cell(9.5, false, 0, 0, 'B'), cell(9.5, false, 0, 0, 'C')], thresholds: t });
  check('three cells from three families can colour a language', spread.colour === 'GREEN', spread.reason);
  const single = judgeV3.colourFor({ cells: [cell(9.5, false, 0, 0, 'A')], thresholds: t });
  check('one good cell colours a language and says it is single-family', single.colour === 'GREEN' && /1 cell/.test(single.reason || ''), `${single.colour} ${single.reason}`);
  const abstained = judgeV3.colourFor({ cells: [
    { family: 'A', score: 9.6, veto: false, C: 0, U: 0, N: 44, wrong_language_rows: 0, abstain: true },
    { family: 'A', score: 9.6, veto: false, C: 0, U: 0, N: 44, wrong_language_rows: 0, abstain: true },
    { family: 'A', score: 9.6, veto: false, C: 0, U: 0, N: 44, wrong_language_rows: 0, abstain: true },
  ], thresholds: t });
  check('an abstaining family is GREY, not GREEN', abstained.colour === 'GREY', abstained.reason);
}

// ---------------------------------------------------------------- prompt blindness
{
  const rows = [{ source_text: 'Save changes', normalized_translation: 'Änderungen speichern' }];
  const p = buildV3Judge({ tag: 'de', displayName: 'German', rows, findings: [], rowCount: 1 }).prompt;
  check('the prompt carries no family name', !/translategemma|index-translate/.test(p));
  check('the prompt carries no evaluation-model line', !/Evaluation Model/i.test(p));
  check('the prompt carries no steering directive', !/Steering Directive/i.test(p));
  check('the prompt keeps the target language', /Target language: German/.test(p));
  check('the prompt states the deterministic checks are not proof', /not a complete correctness assessment/.test(p));
  check('the prompt fixes the code vocabulary', /wrong_language \| untranslated/.test(p));
}

// ---------------------------------------------------------------- write path, canned answer
{
  const out = path.join(ROOT, 'build', 'tmp', 'v3check');
  fs.rmSync(out, { recursive: true, force: true });
  const de = path.join(ROOT, 'eval', 'runs', FIXTURE_RUN, 'translations', 'translategemma-27b', 'de.json');
  const rows = JSON.parse(fs.readFileSync(de, 'utf8'));
  const answer = {
    status: 'scored',
    language_confidence: 9,
    rows: rows.map((row, i) => (i === 23
      ? { r: 24, v: 'critical', code: 'currency_or_number', evidence: String(row.normalized_translation).slice(0, 4) }
      : { r: i + 1, v: 'ok' })),
  };
  const ansFile = path.join(ROOT, 'build', 'tmp', 'v3_answer.json');
  fs.mkdirSync(path.dirname(ansFile), { recursive: true });
  fs.writeFileSync(ansFile, JSON.stringify(answer));

  const res = spawnSync(process.execPath, [
    path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
    '--instrument=v3', '--run=' + FIXTURE_RUN + '', '--cells=de', '--family=translategemma-27b',
    `--trans=${path.relative(ROOT, path.join(FIXTURE, 'translations'))}`,
    `--out=${path.relative(ROOT, out)}`, `--dry-answer=${path.relative(ROOT, ansFile)}`,
    '--max-judges=1', '--max-calls=5',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  const verdictPath = path.join(out, 'translategemma-27b', 'de.json');
  const verdict = fs.existsSync(verdictPath) ? JSON.parse(fs.readFileSync(verdictPath, 'utf8')) : null;
  check('the v3 write path stores a verdict', Boolean(verdict), res.stdout.trim().split('\n').pop());
  if (verdict) {
    check('the verdict carries schema 3', verdict.verdict_schema_version === 3);
    // Shipping profile: one critical row blocks the cell even in 44, and the index says so.
    check('the verdict carries the index and its veto rate',
      verdict.index && verdict.index.C === 1 && verdict.index.veto === true
      && verdict.index.critical_share > 0 && verdict.index.veto_share_threshold === 0,
      JSON.stringify(verdict.index));
    check('the verdict carries its instrument hash', typeof verdict.instrument_sha256 === 'string' && verdict.instrument_sha256.length === 16);
    check('the verdict has no v2 score fields', !('overall_score' in verdict) && !('tier' in verdict));
    check('the verdict names rows, not prose', Array.isArray(verdict.rows) && verdict.rows.length === 44);
  }
  fs.rmSync(out, { recursive: true, force: true });
}

// ---------------------------------------------------------------- canaries: the judge must catch these, and not these
{
  const marks = Array.from({ length: 44 }, (_, i) => `row ${i + 1} text`);
  const mk = (rowIndex, entry, src) => {
    const rows = marks.map((t, i) => (i === rowIndex ? entry : { r: i + 1, v: 'ok' }));
    return judgeV3.parseAnswer({ status: 'scored', rows }, { rowCount: 44, targets: marks, sources: src || marks });
  };
  check('canary: a wrong-language row is accepted as critical', mk(0, { r: 1, v: 'critical', code: 'wrong_language', evidence: 'row 1' }).ok);
  check('canary: a truncation is accepted as critical', mk(1, { r: 2, v: 'critical', code: 'truncation' }).ok);
  check('canary: a currency substitution is accepted', mk(2, { r: 3, v: 'critical', code: 'currency_or_number', evidence: 'row 3' }).ok);
  check('canary: a Cyrillic format token is accepted', mk(3, { r: 4, v: 'critical', code: 'format_markup', evidence: 'row 4' }).ok);
  // Negative canaries: correct-but-unusual text must be markable ok, and must not be forced into a defect.
  check('negative canary: legitimate reordering can be ok', mk(4, { r: 5, v: 'ok' }).ok);
  check('negative canary: a borrowed term can be ok', mk(5, { r: 6, v: 'ok' }).ok);
  check('negative canary: a mixed-script row can be ok', mk(6, { r: 7, v: 'ok' }).ok);
  // An absence is evidenced by the text that did not make it. A span that exists nowhere is invented.
  check('canary: a truncation with a fabricated span is rejected', !mk(7, { r: 8, v: 'critical', code: 'truncation', evidence: 'not anywhere' }).ok);
  check('canary: absence evidence found in the source is accepted', mk(7, { r: 8, v: 'critical', code: 'truncation', evidence: 'row 8 text' }).ok);
  check('canary: absence evidence found only in the target is accepted', mk(7, { r: 8, v: 'critical', code: 'truncation', evidence: 'row 8 text' }, marks.map(t => t.replace(/ (8) /, ' x '))).ok);
  // A claim with no usable span is dropped from the row, not used to discard the other 43 rows.
  {
    const r = mk(9, { r: 10, v: 'critical', code: 'meaning', evidence: '   ' });
    const row = r.ok ? r.rows.find(x => x.r === 10) : null;
    check('canary: a claim with no span is dropped, the row kept',
      r.ok && row && (row.codes || []).every(c => c.code !== 'meaning'),
      r.ok ? JSON.stringify(row && row.codes) : JSON.stringify(r.errors));
  }
}

// ---------------------------------------------------------------- the verifier can see type, not only position
{
  const slots = require('./lib/token_slots');
  const issues = (a, b) => slots.verifySlots(a, b).issues;
  check('verifier: a conversion change is a defect, not a pass',
    issues('Total %1$s', 'Summe %1$d').some(i => i.type === 'positional-conversion-mismatch'),
    JSON.stringify(issues('Total %1$s', 'Summe %1$d')));
  check('verifier: a legitimate reordering is still clean', issues('A %1$s B %2$s', 'A %2$s B %1$s').length === 0);
  check('verifier: an ISO currency code is bound', slots.extractSlots('Price EUR%1$s').some(s => s.value === 'EUR%1$s'));
  check('verifier: a dropped ISO currency code is detached',
    issues('Price EUR%1$s', 'Preis $%1$s').some(i => i.type === 'currency-detached'));
  check('verifier: a kept ISO currency code is clean', issues('Price EUR%1$s', 'Preis EUR%1$s').length === 0);
  check('verifier: a glyph currency still binds', issues('Price $%1$s', 'Preis %1$s').some(i => i.type === 'currency-detached'));
}

// ---------------------------------------------------------------- the invalid path is a real outcome
{
  const out = path.join(ROOT, 'build', 'tmp', 'v3invalid');
  fs.rmSync(out, { recursive: true, force: true });
  const bad = path.join(ROOT, 'build', 'tmp', 'v3_bad.json');
  fs.mkdirSync(path.dirname(bad), { recursive: true });
  fs.writeFileSync(bad, JSON.stringify({ status: 'scored', rows: [{ r: 1, v: 'ok' }] }));
  const res = spawnSync(process.execPath, [
    path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
    '--instrument=v3', '--run=' + FIXTURE_RUN + '', '--cells=de', '--family=translategemma-27b',
    `--trans=${path.relative(ROOT, path.join(FIXTURE, 'translations'))}`,
    `--out=${path.relative(ROOT, out)}`, `--dry-answer=${path.relative(ROOT, bad)}`,
    '--max-attempts=1', '--max-judges=1', '--max-calls=2',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  const invalidFile = path.join(out, '_invalid', 'translategemma-27b', 'de.json');
  const rec = fs.existsSync(invalidFile) ? JSON.parse(fs.readFileSync(invalidFile, 'utf8')) : null;
  check('a malformed answer is recorded as invalid_response, not stored as a verdict', Boolean(rec) && rec.reason === 'invalid_response');
  check('the invalid record keeps the errors and the raw answer', Boolean(rec) && Array.isArray(rec.errors) && 'raw' in rec);
  check('the run does not report a stored verdict', !fs.existsSync(path.join(out, 'translategemma-27b', 'de.json')));
  check('a malformed answer makes the run fail', res.status !== 0, `exit ${res.status}`);
  fs.rmSync(out, { recursive: true, force: true });
}

// ---------------------------------------------------------------- a test answer may not land in a real tree
{
  const res = spawnSync(process.execPath, [
    path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
    '--instrument=v3', '--cells=de', '--family=translategemma-27b', '--dry-answer=build/tmp/v3_answer.json',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 60_000 });
  check('--dry-answer without --out is refused', res.status === 1 && /explicit --out|must never write a real verdict tree/.test(res.stderr || res.stdout), `exit ${res.status}`);
  const escape = spawnSync(process.execPath, [
    path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
    '--instrument=v3', '--cells=de', '--family=translategemma-27b', '--dry-answer=build/tmp/v3_answer.json',
    '--out=eval/runs/regen-2026-12-01/verdicts_v3',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 60_000 });
  check('--dry-answer into a real verdict tree is refused even when named', escape.status === 1 && /must never write a real verdict tree/.test(escape.stderr || escape.stdout), `exit ${escape.status}`);
}

// ---------------------------------------------------------------- language_failure must earn its form
{
  const base = { status: 'language_failure', rows_reviewed: 44 };
  const noRanges = judgeV3.parseAnswer({ ...base, counts: { critical: 44, major: 0, minor: 0, uncertain: 0 } }, { rowCount: 44, targets });
  check('a language_failure without ranges is rejected', !noRanges.ok, noRanges.errors[0]);
  const belowTrigger = judgeV3.parseAnswer({
    ...base, counts: { critical: 10, major: 0, minor: 34, uncertain: 0 },
    wrong_language_rows: [[1, 10]], untranslated_rows: [], uncertain_rows: [],
  }, { rowCount: 44, targets });
  check('a language_failure below the 80% trigger is rejected', !belowTrigger.ok, belowTrigger.errors[0]);
  const badShape = judgeV3.parseAnswer({
    ...base, counts: { critical: 40, major: 0, minor: 4, uncertain: 0 },
    wrong_language_rows: { from: 1, to: 40 }, untranslated_rows: [], uncertain_rows: [],
  }, { rowCount: 44, targets });
  check('a malformed range array is an error, not a crash', !badShape.ok, badShape.errors[0]);
  const withExtras = judgeV3.parseAnswer({
    ...base, counts: { critical: 42, major: 1, minor: 1, uncertain: 0 },
    wrong_language_rows: [[1, 40]], untranslated_rows: [], uncertain_rows: [],
  }, { rowCount: 44, targets });
  check('extra criticals beyond the language rows are allowed', withExtras.ok, withExtras.ok ? '' : withExtras.errors.join('; '));
  check('the language rows are reported separately from criticals', withExtras.ok && withExtras.languageRows.wrong === 40 && withExtras.languageRows.untranslated === 0);
}

// ---------------------------------------------------------------- colour statistics that were wrong
{
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'judge_v3_thresholds.json'), 'utf8'));
  const c = (score, family, U = 0) => ({ family, score, veto: false, C: 0, U, N: 44, wrong_language_rows: 0 });
  // [6,6,10,10] must be 8, not 10: the upper-middle value would pass GREEN.
  const even = judgeV3.colourFor({ cells: [c(6, 'A'), c(6, 'A'), c(10, 'A'), c(10, 'A')], thresholds: t });
  check('an even-sized family median is the mean of the middle two', even.colour === 'AMBER', `${even.colour}: ${even.reason}`);
  // One heavily uncertain cell must not be averaged away by clean siblings.
  const diluted = judgeV3.colourFor({ cells: [c(9.6, 'A', 10), c(9.6, 'A'), c(9.6, 'A')], thresholds: t });
  check('a cell with >=10% uncertain rows makes the family abstain', diluted.colour === 'GREY', `${diluted.colour}: ${diluted.reason}`);
}

// ---------------------------------------------------------------- the passing family decides the colour
{
  const t = { green_score: 9, green_veto_free: 0.8, red_score: 7, red_wrong_language: 0.2, grey_uncertain: 0.1, min_cells: 3 };
  const c = (score, family, veto = false) => ({ family, score, veto, C: veto ? 1 : 0, N: 44, U: 0, wrong_language_rows: 0, abstain: false });
  const higherFails = judgeV3.colourFor({
    cells: [c(9.6, 'A', true), c(9.6, 'A', true), c(9.6, 'A', false), c(9.1, 'B'), c(9.1, 'B'), c(9.1, 'B')],
    thresholds: t,
  });
  check('a passing family decides the colour even when another scores higher',
    higherFails.colour === 'GREEN' && higherFails.best.family === 'B', `${higherFails.colour}: ${higherFails.reason}`);
  check('the higher-scoring failure is stated, not hidden', /A 9\.6 scored higher but did not pass/.test(higherFails.reason), higherFails.reason);

  const allRed = judgeV3.colourFor({ cells: [c(5, 'A'), c(5.5, 'A'), c(6, 'A')], thresholds: t });
  check('RED means no family passed, not that no family was tried', allRed.colour === 'RED', `${allRed.colour}: ${allRed.reason}`);

  const tie = judgeV3.colourFor({ cells: [c(9.2, 'A'), c(9.2, 'A'), c(9.2, 'A'), c(9.2, 'B'), c(9.2, 'B'), c(9.2, 'B')], thresholds: t });
  check('a tie between two passing families is resolved deterministically', tie.colour === 'GREEN' && tie.best.family === 'A', `${tie.colour}: ${tie.best && tie.best.family}`);
}

// ---------------------------------------------------------------- status x code truth table
{
  // The five statuses are not one behaviour with five names. `uncertain` asserts nothing and needs no
  // code; every other non-ok status must name a defect. These cases exist because that distinction was
  // implemented in the evidence rule and forgotten in the code rule.
  const t = ['row text'];
  const one = (entry) => judgeV3.parseAnswer({ status: 'scored', rows: [entry] }, { rowCount: 1, targets: t, sources: t });
  const withCode = (v) => one({ r: 1, v, code: 'meaning', evidence: 'row text' });

  check('status table: ok needs no code', one({ r: 1, v: 'ok' }).ok);
  check('status table: ok may not carry a code', !one({ r: 1, v: 'ok', code: 'meaning' }).ok);
  check('status table: uncertain needs no code', one({ r: 1, v: 'uncertain' }).ok);
  check('status table: uncertain may carry a code', one({ r: 1, v: 'uncertain', code: 'meaning' }).ok);
  for (const v of ['minor', 'major', 'critical']) {
    check(`status table: ${v} without a code is rejected`, !one({ r: 1, v }).ok, JSON.stringify(one({ r: 1, v }).errors));
    check(`status table: ${v} with a code is accepted`, withCode(v).ok, JSON.stringify(withCode(v).errors));
    check(`status table: ${v} rejects an unknown code`, !one({ r: 1, v, code: 'nonsense', evidence: 'row text' }).ok);
  }
  check('status table: an unknown status is rejected', !one({ r: 1, v: 'bad' }).ok);
}

// ---------------------------------------------------------------- invalid state has a budget
{
  const out = path.join(ROOT, 'build', 'tmp', 'v3attempts');
  fs.rmSync(out, { recursive: true, force: true });
  const badFile = path.join(ROOT, 'build', 'tmp', 'v3_bad2.json');
  fs.writeFileSync(badFile, JSON.stringify({ status: 'scored', rows: [{ r: 1, v: 'ok' }] }));

  const de = path.join(ROOT, 'eval', 'runs', FIXTURE_RUN, 'translations', 'translategemma-27b', 'de.json');
  const rows = JSON.parse(fs.readFileSync(de, 'utf8'));
  const goodFile = path.join(ROOT, 'build', 'tmp', 'v3_good2.json');
  fs.writeFileSync(goodFile, JSON.stringify({
    status: 'scored', language_confidence: 9, rows: rows.map((_, i) => ({ r: i + 1, v: 'ok' })),
  }));

  const runCase = (answerFile, extra = []) => spawnSync(process.execPath, [
    path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
    '--instrument=v3', '--run=' + FIXTURE_RUN + '', '--cells=de', '--family=translategemma-27b',
    `--trans=${path.relative(ROOT, path.join(FIXTURE, 'translations'))}`,
    `--out=${path.relative(ROOT, out)}`, `--dry-answer=${path.relative(ROOT, answerFile)}`,
    '--max-attempts=1', '--max-judges=1', '--max-calls=2', ...extra,
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });

  const recPath = path.join(out, '_invalid', 'translategemma-27b', 'de.json');
  const rec = () => (fs.existsSync(recPath) ? JSON.parse(fs.readFileSync(recPath, 'utf8')) : null);

  const r1 = runCase(badFile);
  check('an invalid attempt is counted, not just recorded', Boolean(rec()) && rec().attempts === 1, `exit ${r1.status}`);
  check('the invalid record carries its own provenance',
    Boolean(rec()) && Boolean(rec().firstAt) && Boolean(rec().lastAt) && 'usage' in rec()
      && Boolean(rec().translation_sha256) && /^[0-9a-f]{16}$/.test(String(rec().instrument_sha256)),
    JSON.stringify(rec() && { a: rec().attempts, t: rec().translation_sha256, i: rec().instrument_sha256 }));

  const r2 = runCase(badFile);
  check('a second attempt accumulates instead of overwriting', Boolean(rec()) && rec().attempts === 2 && rec().errors.length >= 2,
    JSON.stringify(rec() && { a: rec().attempts, e: rec().errors.length }));

  const r3 = runCase(badFile, ['--max-attempts-total=2']);
  check('an exhausted invalid cell is skipped, not retried',
    /invalid_skipped 1/.test(r3.stdout) && rec().attempts === 2, `exit ${r3.status}: ${String(r3.stdout).slice(-160)}`);
  check('an all-skipped run is not a clean run', r3.status === 3, `exit ${r3.status}`);

  // The skip above is the correct default; forcing past it is how a cell is settled.
  const r4 = runCase(goodFile, ['--max-attempts-total=9']);
  check('a valid verdict settles the invalid record',
    r4.status === 0 && !fs.existsSync(recPath) && fs.existsSync(path.join(out, 'translategemma-27b', 'de.json')),
    `exit ${r4.status}, record ${fs.existsSync(recPath)}`);
  const archivedDir = path.join(out, '_invalid', '_archived', 'translategemma-27b');
  check('the settled record is archived, not deleted',
    fs.existsSync(archivedDir) && fs.readdirSync(archivedDir).some(f => f.startsWith('de.')),
    fs.existsSync(archivedDir) ? fs.readdirSync(archivedDir).join(',') : 'no archive dir');

  // A changed translation asks a new question, so the old budget must not silence it.
  const transCopy = path.join(out, '_trans');
  fs.mkdirSync(path.join(transCopy, 'translategemma-27b'), { recursive: true });
  const modified = rows.map((r, i) => (i === 0 ? { ...r, normalized_translation: `${r.normalized_translation} (neu)` } : r));
  fs.writeFileSync(path.join(transCopy, 'translategemma-27b', 'de.json'), JSON.stringify(modified));
  const r5 = spawnSync(process.execPath, [
    path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
    '--instrument=v3', '--run=' + FIXTURE_RUN + '', '--cells=de', '--family=translategemma-27b',
    `--trans=${path.relative(ROOT, transCopy)}`, '--allow-foreign-trans',
    `--out=${path.relative(ROOT, out)}`, `--dry-answer=${path.relative(ROOT, badFile)}`,
    '--max-attempts=1', '--max-judges=1', '--max-calls=2', '--max-attempts-total=2',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  check('a changed translation starts a fresh attempt budget',
    /invalid_skipped 0/.test(r5.stdout) && Boolean(rec()) && rec().attempts === 1,
    `exit ${r5.status}: ${String(r5.stdout).slice(-160)}`);
  fs.rmSync(out, { recursive: true, force: true });
}


const failed = results.filter(r => !r.ok);
console.log('');
console.log(`${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
