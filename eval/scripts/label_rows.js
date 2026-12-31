#!/usr/bin/env node
/**
 * Operator labelling sheet for one cell, and the scorer for the sheet that comes back.
 *
 * The sheet is a tab-separated file: one line per row, with the judge's own columns left blank. The
 * operator fills `status` (`ok` | `minor` | `major` | `critical` | `uncertain`) and, for a defect, `code`
 * from the fixed vocabulary. Blank is not `ok`: an unfilled row is an unlabelled row, and the scorer says
 * so instead of counting it as agreement.
 *
 * The score file is what lets a language say `operator_validated`. Nothing else can: agreement between
 * two models is recorded beside it, never instead of it.
 *
 *   node eval/scripts/label_rows.js --family=translategemma-27b --tag=de
 *   node eval/scripts/label_rows.js --family=translategemma-27b --tag=de --score=eval/pilot/v3/gold/de.tsv
 */
const fs = require('fs');
const path = require('path');
const runState = require('./lib/run_state');
const judgeV3 = require('./lib/judge_v3');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const arg = (name, dflt = null) => {
  const hit = args.find(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return dflt;
  const eq = hit.indexOf('=');
  return eq === -1 ? true : hit.slice(eq + 1);
};

const RUN = arg('run', 'regen-2026-12-01');
const FAMILY = arg('family', 'translategemma-27b');
const TAG = arg('tag', 'de');
const TRANS = path.resolve(ROOT, arg('translations', path.join('eval', 'runs', RUN, 'translations')));
const VERDICTS = path.resolve(ROOT, arg('verdicts', path.join('eval', 'runs', RUN, 'verdicts_v3')));
const GOLD = path.resolve(ROOT, arg('gold-dir', path.join('eval', 'pilot', 'v3', 'gold')));
const SCORE = arg('score', null);

const CODES = judgeV3.CODES.join('|');
const STATUSES = judgeV3.STATUSES.join('|');
const clean = (s) => String(s == null ? '' : s).replace(/[\t\r\n]+/g, ' ').trim();

const transFile = path.join(TRANS, FAMILY, `${TAG}.json`);
if (!fs.existsSync(transFile)) { console.error(`no translations at ${path.relative(ROOT, transFile)}`); process.exit(1); }
const rows = runState.readJson(transFile) || [];
const verdictFile = path.join(VERDICTS, FAMILY, `${TAG}.json`);
const verdict = fs.existsSync(verdictFile) ? runState.readJson(verdictFile) : null;

// ---------------------------------------------------------------- scoring a returned sheet
if (SCORE) {
  const file = path.resolve(ROOT, SCORE);
  if (!fs.existsSync(file)) { console.error(`no sheet at ${SCORE}`); process.exit(1); }
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.length && !l.startsWith('#'));
  const header = lines.shift().split('\t');
  const col = (name) => header.indexOf(name);
  for (const need of ['row', 'status', 'code']) {
    if (col(need) === -1) { console.error(`sheet has no "${need}" column`); process.exit(1); }
  }
  const labelled = lines.map(l => l.split('\t')).filter(c => clean(c[col('status')]) !== '');
  const unlabelled = lines.length - labelled.length;
  if (!labelled.length) { console.error('the sheet has no labelled rows'); process.exit(1); }

  const judgeStatus = new Map();
  for (const r of (verdict && Array.isArray(verdict.rows) ? verdict.rows : [])) judgeStatus.set(Number(r.r), r.v);
  if (!judgeStatus.size) { console.error(`no per-row verdict to compare at ${path.relative(ROOT, verdictFile)}`); process.exit(1); }

  const agree = { exact: 0, severity: 0, judgeStricter: 0, judgeLooser: 0 };
  const disagreements = [];
  const rank = { ok: 0, minor: 1, major: 2, critical: 3, uncertain: -1 };
  for (const c of labelled) {
    const row = Number(c[col('row')]);
    const human = clean(c[col('status')]).toLowerCase();
    const judge = judgeStatus.get(row);
    if (!(row in Object.fromEntries([...judgeStatus]))) continue;
    if (human === 'uncertain' || judge === 'uncertain') { agree.severity++; continue; }
    if (human === judge) { agree.exact++; agree.severity++; continue; }
    if ((rank[judge] ?? 0) > (rank[human] ?? 0)) agree.judgeStricter++;
    else if ((rank[judge] ?? 0) < (rank[human] ?? 0)) agree.judgeLooser++;
    disagreements.push({ row, human, judge, code: clean(c[col('code')]) || null });
  }

  const score = {
    family: FAMILY,
    tag: TAG,
    rows_labeled: labelled.length,
    rows_unlabelled: unlabelled,
    rows_compared: labelled.length,
    exact_agreement: Number((agree.exact / labelled.length).toFixed(4)),
    severity_agreement: Number((agree.severity / labelled.length).toFixed(4)),
    judge_stricter: agree.judgeStricter,
    judge_looser: agree.judgeLooser,
    disagreements: disagreements.slice(0, 44),
    instrument_sha256: verdict ? verdict.instrument_sha256 : null,
    translation_sha256: verdict ? verdict.translation_sha256 : null,
    labelled_by: 'operator',
    labelled_at: new Date().toISOString(),
    note: 'Agreement is a diagnostic of this cell, not certification of the judge. Uncertain on either side is counted as agreement because it asserts nothing.',
  };
  fs.mkdirSync(GOLD, { recursive: true });
  fs.writeFileSync(path.join(GOLD, `${TAG}.score.json`), JSON.stringify(score, null, 2) + '\n');
  console.log(`${path.relative(ROOT, path.join(GOLD, `${TAG}.score.json`))}`);
  console.log(`exact ${(score.exact_agreement * 100).toFixed(1)}%  severity ${(score.severity_agreement * 100).toFixed(1)}%  judge stricter ${score.judge_stricter}  looser ${score.judge_looser}  unlabelled ${unlabelled}`);
  process.exit(0);
}

// ---------------------------------------------------------------- writing the sheet
fs.mkdirSync(GOLD, { recursive: true });
const out = path.join(GOLD, `${TAG}.tsv`);
if (fs.existsSync(out) && !args.includes('--overwrite')) {
  console.error(`${path.relative(ROOT, out)} exists — --overwrite to replace it (an existing sheet may have work in it)`);
  process.exit(1);
}
const lines = [
  `# ${FAMILY}/${TAG} — label every row, blank is not "ok"`,
  `# status: ${STATUSES} · codes: ${CODES}`,
  ['row', 'id', 'source', 'target', 'status', 'code', 'note'].join('\t'),
];
for (let i = 0; i < rows.length; i++) {
  lines.push([i + 1, rows[i].id || '', clean(rows[i].source_text), clean(rows[i].normalized_translation), '', '', ''].join('\t'));
}
fs.writeFileSync(out, lines.join('\n') + '\n');
console.log(`${path.relative(ROOT, out)}  ${rows.length} row(s)`);
console.log(`fill status/code, then: node eval/scripts/label_rows.js --family=${FAMILY} --tag=${TAG} --score=${path.relative(ROOT, out)}`);
