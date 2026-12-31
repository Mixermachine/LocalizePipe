#!/usr/bin/env node
'use strict';
/**
 * sweep_settlement.js — stage every unsettled cell so the judge can re-judge the SAME bytes.
 *
 * Reads the audit (`eval/reports/small_hybrid_coverage.json`), which since 2026-12-13 only counts a translation
 * that is QUALIFIED: complete under cellState (44 rows, current prompt, options recorded, temperature 0) and
 * STRICT-E (current shipped directive, or baseline for tags with no directive). The audit names the representative
 * translation by run and sha256; this script finds that exact file, checks the sha, and copies it BYTE-FOR-BYTE
 * into draw arms.
 *
 * Draws per state:
 *   SINGLE, CONFLICT       1 draw   (a second verdict on the same bytes, or a third on a disagreement)
 *   NONCANON_ONLY          2 draws  (no canonical verdict on the qualified bytes yet)
 *   NOTHING                skipped  — no qualified translation exists; needs generation first
 *   INDETERMINATE          skipped  — a 2-1 split survived; never a capability verdict
 *
 * Usage:
 *   node eval/scripts/sweep_settlement.js --round=sweep-1 [--cap=1011] [--dry=1] [--keep]
 *   then run the emitted eval/scripts/run_sweep_judge.bat
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const runState = require('./lib/run_state');
const { PROMPT_VERSION } = require('./lib/translate_prompt');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const ROUND = arg('round', 'sweep-1');
const CAP = Number(arg('cap', '1011'));
const DRY = arg('dry', '') === '1';
const AUDIT = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');

if (!fs.existsSync(AUDIT)) { console.error('run the audit first'); process.exit(2); }
const audit = JSON.parse(fs.readFileSync(AUDIT, 'utf8'));
const corpus = runState.loadCorpus();

const DRAWS = { SINGLE: 1, CONFLICT: 1, NONCANON_ONLY: 2 };
const BAD = /fixture|temperature-0\.1|\bsim\b/i;
const RUNS = fs.readdirSync(path.join(ROOT, 'eval', 'runs')).filter(r => !BAD.test(r)).sort();
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);

/** Locate the exact qualified translation the audit named (sha-verified) and its meta. */
function findQualified(tag, fam, prov) {
  if (!prov || !prov.translationSha256) return null;
  const order = prov.run ? [prov.run, ...RUNS.filter(r => r !== prov.run)] : RUNS;
  for (const run of order) {
    const transFile = path.join(ROOT, 'eval', 'runs', run, 'translations', fam, `${tag}.json`);
    const metaFile = path.join(ROOT, 'eval', 'runs', run, 'meta', fam, `${tag}.json`);
    if (!fs.existsSync(transFile) || !fs.existsSync(metaFile)) continue;
    if (sha(transFile) !== prov.translationSha256) continue;
    const st = runState.cellState({ transFile, metaFile, corpus, promptVersion: PROMPT_VERSION, temperature: 0 });
    if (st.state !== 'complete') continue;
    return { transFile, metaFile, run, digest: prov.translationSha256 };
  }
  return null;
}

const wanted = [];
for (const rec of audit.perTag) {
  for (const [fam, f] of Object.entries(rec.families)) {
    const draws = DRAWS[f.state];
    if (!draws) continue;
    wanted.push({ tag: rec.tag, fam, state: f.state, draws, prov: f.provenance || null });
  }
}
wanted.sort((a, b) => `${a.tag}/${a.fam}`.localeCompare(`${b.tag}/${b.fam}`));

// Fresh stage: clear the old draw arms so a cell that is no longer staged cannot be judged from a stale file.
if (!DRY) {
  for (const arm of ['S1', 'S2', 'meta']) {
    const d = path.join(roundDir, arm);
    if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
  }
}

const manifest = [];
const unstaged = [];
let calls = 0;
for (const w of wanted) {
  const src = findQualified(w.tag, w.fam, w.prov);
  if (!src) { unstaged.push({ ...w, why: 'qualified translation not found by sha' }); continue; }
  calls += w.draws;
  if (calls > CAP) { console.error(`budget exceeded: ${calls} > cap ${CAP} at ${w.tag}/${w.fam}`); process.exit(2); }
  if (!DRY) {
    for (let d = 1; d <= w.draws; d++) {
      const arm = d === 1 ? 'S1' : 'S2';
      const to = path.join(roundDir, arm, w.fam, `${w.tag}.json`);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(src.transFile, to);
      if (sha(to) !== src.digest) { console.error(`copy altered sha: ${w.tag}/${w.fam}`); process.exit(2); }
    }
    const md = path.join(roundDir, 'meta', w.fam, `${w.tag}.json`);
    fs.mkdirSync(path.dirname(md), { recursive: true });
    fs.copyFileSync(src.metaFile, md);
  }
  manifest.push({ tag: w.tag, family: w.fam, state: w.state, draws: w.draws, sourceRun: src.run, translationSha256: src.digest });
}

const planned = manifest.reduce((n, m) => n + m.draws, 0);
const perState = {};
for (const m of manifest) { perState[m.state] = perState[m.state] || { cells: 0, calls: 0 }; perState[m.state].cells++; perState[m.state].calls += m.draws; }
const unstagedByState = {};
for (const u of unstaged) unstagedByState[u.state] = (unstagedByState[u.state] || 0) + 1;
// Cells with no stage at all: NOTHING (needs generation) and INDETERMINATE (settled outcome), plus anything unstaged.
const notStaged = audit.perTag.flatMap(rec => Object.entries(rec.families)
  .filter(([, f]) => ['NOTHING', 'INDETERMINATE'].includes(f.state))
  .map(([fam, f]) => ({ tag: rec.tag, family: fam, state: f.state })));

if (!DRY) {
  fs.mkdirSync(roundDir, { recursive: true });
  fs.writeFileSync(path.join(roundDir, '_sweep_manifest.json'), JSON.stringify({
    at: new Date().toISOString(), round: ROUND, instrument: audit.instrument,
    purpose: 'settlement sweep: re-judge the QUALIFIED strict-E representative bytes under the canonical instrument',
    plannedCalls: planned, ceilingCalls: CAP, perState,
    correlation: { S1: 'draw 1', S2: 'draw 2 (same bytes)' },
    notStaged: notStaged.sort((a, b) => `${a.tag}/${a.family}`.localeCompare(`${b.tag}/${b.family}`)),
    unstaged,
    cells: manifest,
  }, null, 2) + '\n');
}

console.log(`sweep ${ROUND}: ${manifest.length} cells staged, ${planned} calls planned (ceiling ${CAP})${DRY ? ' [dry]' : ''}`);
for (const [k, v] of Object.entries(perState)) console.log(`  ${k.padEnd(15)} ${String(v.cells).padStart(3)} cells  ${String(v.calls).padStart(4)} calls`);
const bySrc = {};
for (const m of manifest) bySrc[`${m.state}@${m.sourceRun}`] = (bySrc[`${m.state}@${m.sourceRun}`] || 0) + 1;
for (const [k, v] of Object.entries(bySrc).sort()) console.log(`    source ${k.padEnd(50)} ${v}`);
console.log(`  not staged: ${notStaged.length} (${JSON.stringify(notStaged.reduce((a, x) => { a[x.state] = (a[x.state] || 0) + 1; return a; }, {}))})`);
if (unstaged.length) {
  console.log(`  UNSTAGED (audit named a representative that could not be found): ${unstaged.length} ${JSON.stringify(unstagedByState)}`);
  for (const u of unstaged.slice(0, 10)) console.log(`    ${u.tag}/${u.fam} ${u.state}: ${u.why}`);
}
