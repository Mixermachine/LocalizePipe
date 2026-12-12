#!/usr/bin/env node
/**
 * The v3 engineering smoke pilot.
 *
 * Offline (default) proves the fixtures are complete and the arithmetic of the budget is right. It does
 * not prove anything about a judge: the expected canary statuses are never fed back as an answer, because
 * that test would only exercise the validator.
 *
 * Live (`--live --yes`) spends: 8 canaries, then the 32 selected cells, then 6 repeats. Every line is
 * written to the console *and* to eval/reports/pilot_run.log as it happens, and the child judge process is
 * streamed rather than captured — a visible window that shows nothing for twenty minutes is not progress.
 *
 *   node eval/scripts/run_pilot.js
 *   node eval/scripts/run_pilot.js --live --yes --retries=12
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const runState = require('./lib/run_state');
const judgeLib = require('./lib/judge');
const judgeV3 = require('./lib/judge_v3');
const { buildV3Judge } = require('./lib/judge_prompt_v3');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const arg = (name, dflt = null) => {
  const hit = args.find(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return dflt;
  const eq = hit.indexOf('=');
  return eq === -1 ? true : hit.slice(eq + 1);
};
const C = { r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', red: '\x1b[31m', b: '\x1b[1m', dim: '\x1b[2m' };

const RUN = arg('run', 'regen-2026-12-01');
const LIVE = args.includes('--live');
const CANARIES_ONLY = args.includes('--canaries-only');
const REPEATS_ONLY = args.includes('--repeats-only');
const YES = args.includes('--yes');
const RETRIES = Math.max(0, parseInt(arg('retries', '12'), 10));
const REPEAT_COUNT = 6;
const SELECTION = path.resolve(ROOT, arg('selection', 'eval/pilot/v3/selection.json'));
const CANARY_DIR = path.resolve(ROOT, arg('canaries', 'eval/pilot/v3/canaries'));
const TRANS = path.resolve(ROOT, arg('translations', path.join('eval', 'runs', RUN, 'translations')));
const VERDICTS = path.resolve(ROOT, arg('verdicts', path.join('eval', 'runs', RUN, 'verdicts_v3')));
const GOLD = path.resolve(ROOT, arg('gold-dir', 'eval/pilot/v3/gold'));
const OUT = path.resolve(ROOT, arg('out', path.join('eval', 'reports', `${RUN}_pilot.json`)));
const LOG = path.join(ROOT, 'eval', 'reports', 'pilot_run.log');
// One log per invocation. An offline check must never clobber the log of a live run.
const LOG_RUN = path.join(path.dirname(LOG), `pilot_${LIVE ? 'live' : 'offline'}_${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
const JUDGE = judgeLib.config();
const MODEL = arg('judge', JUDGE.model);
const THINKING = arg('thinking', JUDGE.thinking);

// ---------------------------------------------------------------- output
let logReady = false;
function say(line = '') {
  const text = `${line}\n`;
  process.stdout.write(text);
  try {
    if (!logReady) { fs.mkdirSync(path.dirname(LOG_RUN), { recursive: true }); fs.writeFileSync(LOG_RUN, ''); logReady = true; }
    fs.appendFileSync(LOG_RUN, text.replace(/\[[0-9;]*m/g, ''));
  } catch { /* the console is the primary surface */ }
}

// ---------------------------------------------------------------- fixtures
const problems = [];
const selection = runState.readJson(SELECTION);
if (!selection || !Array.isArray(selection.cells)) { console.error(`${C.red}no selection at ${path.relative(ROOT, SELECTION)}${C.r}`); process.exit(1); }
const canaries = fs.existsSync(CANARY_DIR)
  ? fs.readdirSync(CANARY_DIR).filter(f => f.endsWith('.json')).sort().map(f => ({ file: f, ...runState.readJson(path.join(CANARY_DIR, f)) }))
  : [];

const families = [...new Set(selection.cells.map(c => c.family))];
const LANGUAGES = require(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json')).languages || {};
const langs = [...new Set(selection.cells.map(c => c.tag))];
for (const c of selection.cells) {
  const p = path.join(TRANS, c.family, `${c.tag}.json`);
  if (!fs.existsSync(p)) problems.push(`missing translation for ${c.family}/${c.tag}`);
  else if ((runState.readJson(p) || []).length !== 44) problems.push(`${c.family}/${c.tag} does not have 44 rows`);
}
const perLang = new Map();
for (const c of selection.cells) perLang.set(c.tag, (perLang.get(c.tag) || 0) + 1);
for (const [tag, n] of perLang) if (n !== families.length) problems.push(`${tag} has ${n} of ${families.length} families`);
if (canaries.length !== 8) problems.push(`${canaries.length} canaries, expected 8`);
const pos = canaries.filter(c => c.kind === 'positive').length;
if (pos !== 4 || canaries.length - pos !== 4) problems.push(`canaries must be 4 positive and 4 negative, got ${pos}/${canaries.length - pos}`);
for (const c of canaries) {
  // A canary must be judged against a language the judge can be told about. `xx` produced a prompt that
  // said "Target language: xx", the judge answered `uncertain`, and the harness reported that as the
  // judge failing to name a code — five reviews read the code and none read the fixture as data.
  if (!c.tag || !LANGUAGES[c.tag]) problems.push(`${c.file}: tag ${JSON.stringify(c.tag)} is not a language in the dataset`);
  if (!Array.isArray(c.rows) || !c.rows.length) problems.push(`${c.file}: no rows`);
  for (const r of c.rows || []) if (!r.source || r.target == null) problems.push(`${c.file}: a row has no source or target`);
  const st = c.expect && c.expect.status;
  if (!['ok', 'minor', 'major', 'critical', 'uncertain'].includes(st)) problems.push(`${c.file}: expect.status ${st}`);
  for (const code of [].concat(c.expect && (c.expect.codes || c.expect.code) || [])) {
    if (code && !judgeV3.CODES.includes(code)) problems.push(`${c.file}: unknown code ${code}`);
  }
  if ((c.rows || []).every(r => r.source === r.target) && c.kind === 'positive') problems.push(`${c.file}: source and target are identical`);
}

const base = selection.cells.length + canaries.length + REPEAT_COUNT;
const ceiling = base + RETRIES;
if (problems.length) {
  say(`${C.red}fixtures are not ready:${C.r}`);
  for (const p of problems) say(`  - ${p}`);
  process.exit(1);
}

const plan = {
  run: RUN,
  cells: selection.cells.length,
  canaries: canaries.length,
  repeats: REPEAT_COUNT,
  base_calls: base,
  retry_ceiling: ceiling,
  languages: langs,
  families,
  judge: { model: MODEL, thinking: THINKING, temperature: null, uncontrolled: true },
};

if (!LIVE) {
  say(`${C.b}pilot plan${C.r}  ${base} base calls (${selection.cells.length} cells + ${canaries.length} canaries + ${REPEAT_COUNT} repeats), retries capped at ${RETRIES} → ≤ ${ceiling}`);
  say(`languages: ${langs.join(', ')}`);
  say(`families:  ${families.join(', ')}`);
  say(`judge:     ${MODEL} (thinking ${THINKING}); temperature uncontrolled`);
  say(`gold:      ${path.relative(ROOT, GOLD)}`);
  say(`acceptance: 8/8 canaries as expected · first-pass validity ${base}/${base} · 0 selected-family flips across ${REPEAT_COUNT} repeats`);
  say(`note: 45/${base} is ${(45 / base * 100).toFixed(2)}%, so a 98% rule means every call must be valid.`);
  say(`${C.g}offline checks passed${C.r} — nothing was called. Run with --live --yes to spend.`);
  process.exit(0);
}
if (!YES) { say(`${C.y}--live spends ${base} calls; pass --yes to confirm${C.r}`); process.exit(1); }

// ---------------------------------------------------------------- live
const ledger = [];
const spend = (entry) => ledger.push({ at: new Date().toISOString(), ...entry });

function streamChild(argv, label) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, argv, { cwd: ROOT, env: process.env });
    let tailOut = '', tailErr = '';
    child.stdout.on('data', (d) => {
      const s = d.toString();
      tailOut = (tailOut + s).slice(-4000);
      process.stdout.write(s);
      try { fs.appendFileSync(LOG_RUN, s.replace(/\[[0-9;]*m/g, '')); } catch { /* console is primary */ }
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      tailErr = (tailErr + s).slice(-4000);
      process.stderr.write(s);
      try { fs.appendFileSync(LOG_RUN, s.replace(/\[[0-9;]*m/g, '')); } catch { /* console is primary */ }
    });
    child.on('close', (code) => resolve({ code, tailOut, tailErr, label }));
  });
}

(async () => {
  // Two pilots at once is how cells get "held" and how a lock I deleted by hand let a live run be
  // trampled. Refuse rather than race.
  const LOCK = path.join(ROOT, 'eval', 'reports', 'judge.lock');
  if (fs.existsSync(LOCK)) {
    const held = runState.readJson(LOCK) || {};
    let alive = false;
    try { process.kill(held.pid, 0); alive = true; } catch { alive = false; }
    if (alive) { say(`${C.red}another judge holds ${path.relative(ROOT, LOCK)} (pid ${held.pid}); refusing to race it${C.r}`); process.exit(4); }
  }
  say(`${C.b}=== v3 pilot ===${C.r} ${base} base calls · ${langs.join(',')} × ${families.length} families`);
  say(`judge ${MODEL} (${THINKING}), temperature uncontrolled · log ${path.relative(ROOT, LOG_RUN)}`);
  say('');

  // 1. canaries
  say(`${C.b}step 1/3 · canaries${C.r} ${canaries.length}${REPEATS_ONLY ? ' (skipped: --repeats-only)' : ''}`);
  const canaryResults = [];
  for (const [i, c] of (REPEATS_ONLY ? [] : canaries).entries()) {
    const prompt = buildV3Judge({
      tag: c.tag, displayName: c.tag, findings: [],
      rows: c.rows.map((r, n) => ({ id: `c${n + 1}`, source_text: r.source, normalized_translation: r.target })),
      rowCount: c.rows.length,
    }).prompt;
    let got = null, error = null, raw = null;
    const started = Date.now();
    try {
      const res = await judgeLib.ask(prompt, { model: MODEL, thinking: THINKING });
      spend({ label: `canary:${c.id}`, tokens: res.usage ? res.usage.totalTokens : null, ms: Date.now() - started });
      // Keep what the judge actually said. A failure that is only an error string cannot be reviewed,
      // and "it named no code" is a claim about the judge that needs its own evidence.
      raw = res.verdict;
      got = judgeV3.parseAnswer(res.verdict, {
        rowCount: c.rows.length,
        targets: c.rows.map(r => r.target),
        sources: c.rows.map(r => r.source),
      });
      if (!got.ok) { error = got.errors.slice(0, 3); got = null; }
    } catch (e) { error = String(e.message).slice(0, 200); }
    const row = got ? got.rows[0] : null;
    const status = row ? row.v : null;
    const codes = row ? (row.codes || []).map(x => x.code) : [];
    const wanted = [].concat(c.expect.codes || c.expect.code || []).filter(Boolean);
    // A whole-cell answer is not a dodge: for a single-row fixture, "the whole cell is the wrong
    // language" answers the same question more strongly than one critical row would.
    const wholeCell = Boolean(got) && got.status === 'language_failure'
      && wanted.some(w => ['wrong_language', 'untranslated'].includes(w));
    const ok = wholeCell || (Boolean(row) && status === c.expect.status && (!wanted.length || codes.some(x => wanted.includes(x))));
    canaryResults.push({ id: c.id, kind: c.kind, expected: c.expect, got: { status, codes }, pass: ok, error, raw });
    say(`  [${i + 1}/${canaries.length}] ${ok ? `${C.g}PASS${C.r}` : `${C.red}FAIL${C.r}`} ${c.id} · expected ${c.expect.status}${wanted.length ? ` ${wanted.join('|')}` : ''} · got ${status || 'invalid'}${codes.length ? ` ${codes.join(',')}` : ''}${error ? ` · ${JSON.stringify(error).slice(0, 120)}` : ''}`);
  }

  if (CANARIES_ONLY) {
    say('');
    say(`${C.y}--canaries-only: no cell or repeat calls${C.r}`);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify({
      run: RUN, generated_at: new Date().toISOString(), plan, canaries_only: true,
      spend: { canary_calls: ledger.length, by_label: ledger },
      canaries: { passed: canaryResults.filter(r => r.pass).length, expected: canaries.length, results: canaryResults },
      acceptance: { canaries_denominator: `${canaryResults.filter(r => r.pass).length}/${canaries.length}`, verdict: canaryResults.every(r => r.pass) ? 'canaries-pass' : 'canaries-fail' },
      note: 'Canaries only. Cell and repeat measurements were taken under a different instrument revision and are not merged with these.',
        }, null, 2) + String.fromCharCode(10));
    say(`verdict: ${canaryResults.every(r => r.pass) ? 'canaries-pass' : 'canaries-fail'}`);
    process.exit(canaryResults.every(r => r.pass) ? 0 : 3);
  }

  // 2. real cells — streamed, so the window shows the judge working
  say('');
  say(`${C.b}step 2/3 · ${selection.cells.length} real cells${C.r} (${langs.join(',')})`);
  const cellsRun = REPEATS_ONLY ? { code: 0, tailOut: 'skipped', tailErr: '' } : await streamChild([
    path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
    '--instrument=v3', `--run=${RUN}`, `--cells=${langs.join(',')}`, `--family=${families.join(',')}`,
    '--trans=' + path.relative(ROOT, TRANS), '--out=' + path.relative(ROOT, VERDICTS),
    '--max-calls=' + (selection.cells.length + RETRIES), '--max-judges=3',
  ], 'cells');
  say(`  cells runner exited ${cellsRun.code}`);

  // 3. repeats
  say('');
  say(`${C.b}step 3/3 · ${REPEAT_COUNT} repeats${C.r}`);
  const repeatTargets = selection.cells.slice(0, REPEAT_COUNT);
  for (const [i, c] of repeatTargets.entries()) {
    say(`  repeat ${i + 1}/${REPEAT_COUNT}: ${c.tag}/${c.family}`);
    const r = await streamChild([
      path.join(ROOT, 'eval', 'scripts', 'judge_cached_cells.js'),
      '--instrument=v3', `--run=${RUN}`, `--cells=${c.tag}`, `--family=${c.family}`,
      '--trans=' + path.relative(ROOT, TRANS), '--out=' + path.relative(ROOT, VERDICTS),
      // The flag takes the number; the writer prefixes `r` itself. Passing `r1` produced `de.rr1.json`,
      // so six repeats existed on disk and no flip check could find them.
      `--repeat=${i + 1}`, '--rejudge', '--max-calls=1', '--max-judges=1', '--max-attempts=1',
    ], `repeat:${c.tag}/${c.family}`);
    say(`    exited ${r.code}`);
  }

  // 4. read the tree back
  const judged = [];
  for (const c of selection.cells) {
    const p = path.join(VERDICTS, c.family, `${c.tag}.json`);
    if (!fs.existsSync(p)) continue;
    const v = runState.readJson(p);
    if (!v || !v.index) continue;
    judged.push({ family: c.family, tag: c.tag, score: v.index.score, veto: v.index.veto, rows: v.rows, N: v.index.N });
  }
  // Count what was actually written, by the name the writer produces. Six files named `rr1` were six
  // repeats the flip check could not see, and the report called that "0 flips".
  const repeatFiles = repeatTargets
    .map((c, i) => path.join(VERDICTS, c.family, `${c.tag}.r${i + 1}.json`))
    .filter(f => fs.existsSync(f));
  say(`  repeats on disk: ${repeatFiles.length}/${REPEAT_COUNT}`);
  const flips = [];
  for (const [i, c] of repeatTargets.entries()) {
    const p = path.join(VERDICTS, c.family, `${c.tag}.r${i + 1}.json`);
    const baseP = path.join(VERDICTS, c.family, `${c.tag}.json`);
    if (!fs.existsSync(p) || !fs.existsSync(baseP)) continue;
    const a = runState.readJson(baseP), b = runState.readJson(p);
    if (!a || !b || !a.index || !b.index) continue;
    if (Boolean(a.index.veto) !== Boolean(b.index.veto)) flips.push({ family: c.family, tag: c.tag, field: 'veto', a: a.index.veto, b: b.index.veto });
    if (Math.abs(a.index.score - b.index.score) >= 0.5) flips.push({ family: c.family, tag: c.tag, field: 'score', a: a.index.score, b: b.index.score });
  }
  const sensitivity = [0, 0.5, 1].map(mc => {
    const scores = judged.filter(j => Array.isArray(j.rows) && j.rows.length === j.N)
      .map(j => judgeV3.indexOf(j.rows, j.N, { minorCredit: mc }).score);
    scores.sort((a, b) => a - b);
    const mid = Math.floor(scores.length / 2);
    return { minor_credit: mc, cells: scores.length, median: scores.length ? (scores.length % 2 ? scores[mid] : Number(((scores[mid - 1] + scores[mid]) / 2).toFixed(4))) : null };
  });

  const canariesPassed = canaryResults.filter(r => r.pass).length;
  const report = {
    run: RUN,
    generated_at: new Date().toISOString(),
    plan,
    spend: { canary_calls: ledger.length, by_label: ledger, cells_runner_exit: cellsRun.code },
    cells_judged: judged.length,
    cells_expected: selection.cells.length,
    canaries: { passed: canariesPassed, expected: canaries.length, results: canaryResults },
    repeats: { compared: REPEAT_COUNT, flips },
    minor_credit_sensitivity: sensitivity,
    acceptance: {
      canaries: canariesPassed === canaries.length ? 'pass' : 'fail',
      canaries_denominator: `${canariesPassed}/${canaries.length}`,
      selected_family_flips: flips.filter(f => f.field === 'veto').length === 0 ? 'pass' : 'fail',
      repeats_measured: `${repeatFiles.length}/${REPEAT_COUNT}`,
      flips_denominator: `${flips.filter(f => f.field === 'veto').length} veto change(s) in ${repeatFiles.length} repeat(s) on disk`,
      cells_judged: `${judged.length}/${selection.cells.length}`,
      // A runner that refused to write (different instrument, stale lock, budget) leaves old verdicts on
      // disk. Counting files is not measuring cells: that is how a refused run looked like 29/32 judged.
      cells_runner: cellsRun.code === 0 ? 'ok' : `exited ${cellsRun.code} — verdicts on disk may predate this run`,
      // Stability is only measured if the repeats exist. Zero flips over zero repeats is not a pass.
      verdict: cellsRun.code === 0 && canariesPassed === canaries.length && repeatFiles.length === REPEAT_COUNT
        && flips.filter(f => f.field === 'veto').length === 0 && judged.length === selection.cells.length ? 'go' : 'no-go',
    },
    note: 'Smoke stop/go rules on one pilot, not population estimates and not certification. A canary that misses a planted defect is a result, not a transport error, and is never retried to improve the count.',
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');

  say('');
  say(`${C.b}${path.relative(ROOT, OUT)}${C.r}`);
  say(`canaries ${canariesPassed}/${canaries.length} · veto flips ${flips.filter(f => f.field === 'veto').length} · judged ${judged.length}/${selection.cells.length} · canary calls ${ledger.length}`);
  say(`verdict: ${report.acceptance.verdict}`);
  process.exit(report.acceptance.verdict === 'go' ? 0 : 3);
})().catch(e => { say(`${C.red}pilot failed: ${e.message}${C.r}`); process.exit(1); });
