#!/usr/bin/env node
'use strict';
/**
 * sweep_settlement.js — stage every unsettled cell so the judge can re-judge the SAME bytes.
 *
 * The operator authorised the full sweep on 2026-12-13: 696 calls planned, ceiling 1011 (worst case where every
 * draw needs a third). A cell is a (tag, family) pair; this script reads the audit, decides how many draws each
 * state needs under the concordance rule, and copies the representative translation BYTE-FOR-BYTE into draw arms.
 *
 * Draws per state:
 *   SINGLE, CONFLICT, INDETERMINATE   1 draw   (CONFLICT is a disagreement between two verdicts; a third breaks it)
 *   NONCANON_ONLY                     2 draws  (two canonical verdicts of the old-ruler bytes)
 *   NOTHING                             2 draws (never judged; bytes exist in an earlier run)
 *
 * A cell with no translation anywhere is NOT staged — it needs generation, not a judgement.
 *
 * Usage:
 *   node eval/scripts/sweep_settlement.js --round=sweep-1 [--cap=1011] [--dry=1]
 *   then run the emitted eval/scripts/run_sweep_judge.bat
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const ROUND = arg('round', 'sweep-1');
const CAP = Number(arg('cap', '1011'));
const DRY = arg('dry', '') === '1';
const AUDIT = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');

if (!fs.existsSync(AUDIT)) { console.error('run the audit first'); process.exit(2); }
const audit = JSON.parse(fs.readFileSync(AUDIT, 'utf8'));

const DRAWS = { SINGLE: 1, CONFLICT: 1, INDETERMINATE: 1, NONCANON_ONLY: 2, NOTHING: 2 };
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const RUNS = fs.readdirSync(path.join(ROOT, 'eval', 'runs'));

const BAD = /fixture|temperature-0\.1|\bsim\b/i;

function translationFor(tag, fam, prov) {
  // 1. the run the audit names
  if (prov && prov.run) {
    for (const c of [path.join('translations', fam, `${tag}.json`), path.join('S1', fam, `${tag}.json`)]) {
      const p = path.join(ROOT, 'eval', 'runs', prov.run, c);
      if (fs.existsSync(p)) return { file: p, run: prov.run };
    }
  }
  // 2a. the run whose NON-canonical verdict named this cell is the evidence being replaced
  for (const run of RUNS.filter(r => !BAD.test(r))) {
    const v = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3', fam, `${tag}.json`);
    if (!fs.existsSync(v)) continue;
    let inst = null;
    try { inst = JSON.parse(fs.readFileSync(v, 'utf8')).instrument_sha256 || null; } catch { continue; }
    if (inst && inst !== audit.instrument) {
      const p = path.join(ROOT, 'eval', 'runs', run, 'translations', fam, `${tag}.json`);
      if (fs.existsSync(p)) return { file: p, run };
    }
  }
  // 2b. the run whose verdict named this cell
  for (const run of RUNS.filter(r => !BAD.test(r))) {
    const v = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3', fam, `${tag}.json`);
    if (!fs.existsSync(v)) continue;
    const p = path.join(ROOT, 'eval', 'runs', run, 'translations', fam, `${tag}.json`);
    if (fs.existsSync(p)) return { file: p, run };
  }
  // 3. any run that holds the translation, preferring the December canonical-era run
  const order = [...new Set(['regen-2026-12-04', ...RUNS.filter(r => !BAD.test(r))])];
  for (const run of order) {
    const p = path.join(ROOT, 'eval', 'runs', run, 'translations', fam, `${tag}.json`);
    if (fs.existsSync(p)) return { file: p, run };
  }
  return null;
}

const wanted = [];
for (const rec of audit.perTag) {
  for (const [fam, f] of Object.entries(rec.families)) {
    const draws = DRAWS[f.state];
    if (!draws) continue;
    if (f.state === 'NOTHING' && rec.families[fam].provenance) { /* still try */ }
    wanted.push({ tag: rec.tag, fam, state: f.state, draws, prov: f.provenance || null });
  }
}
wanted.sort((a, b) => `${a.tag}/${a.fam}`.localeCompare(`${b.tag}/${b.fam}`));

const manifest = [];
const missing = [];
let calls = 0;
for (const w of wanted) {
  const src = translationFor(w.tag, w.fam, w.prov);
  if (!src) { missing.push(w); continue; }
  calls += w.draws;
  if (calls > CAP) { console.error(`budget exceeded: ${calls} > cap ${CAP} at ${w.tag}/${w.fam}`); process.exit(2); }
  const digest = sha(src.file);
  const metaSrc = path.join(ROOT, 'eval', 'runs', src.run, 'meta', w.fam, `${w.tag}.json`);
  if (!DRY) {
    for (let d = 1; d <= w.draws; d++) {
      const arm = d === 1 ? 'S1' : 'S2';
      const to = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, arm, w.fam, `${w.tag}.json`);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(src.file, to);
      if (sha(to) !== digest) { console.error(`copy altered sha: ${w.tag}/${w.fam}`); process.exit(2); }
    }
    if (fs.existsSync(metaSrc)) {
      const md = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, 'meta', w.fam, `${w.tag}.json`);
      fs.mkdirSync(path.dirname(md), { recursive: true });
      if (!fs.existsSync(md)) fs.copyFileSync(metaSrc, md);
    }
  }
  manifest.push({ tag: w.tag, family: w.fam, state: w.state, draws: w.draws, sourceRun: src.run, translationSha256: digest });
}

const planned = manifest.reduce((n, m) => n + m.draws, 0);
const perState = {};
for (const m of manifest) { perState[m.state] = perState[m.state] || { cells: 0, calls: 0 }; perState[m.state].cells++; perState[m.state].calls += m.draws; }

if (!DRY) {
  const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
  fs.mkdirSync(roundDir, { recursive: true });
  fs.writeFileSync(path.join(roundDir, '_sweep_manifest.json'), JSON.stringify({
    at: new Date().toISOString(), round: ROUND, instrument: audit.instrument,
    purpose: 'settlement sweep: re-judge existing translation bytes under the canonical instrument',
    plannedCalls: planned, ceilingCalls: CAP, perState, missing: missing.map(m => `${m.tag}/${m.fam}`), cells: manifest,
  }, null, 2) + '\n');
}

console.log(`sweep ${ROUND}: ${manifest.length} cells staged, ${planned} calls planned (ceiling ${CAP})${DRY ? ' [dry]' : ''}`);
for (const [k, v] of Object.entries(perState)) console.log(`  ${k.padEnd(15)} ${String(v.cells).padStart(3)} cells  ${String(v.calls).padStart(4)} calls`);
const bySrc = {};
for (const m of manifest) bySrc[`${m.state}@${m.sourceRun}`] = (bySrc[`${m.state}@${m.sourceRun}`] || 0) + 1;
for (const [k, v] of Object.entries(bySrc).sort()) console.log(`    source ${k.padEnd(46)} ${v}`);
console.log(`  not stageable (no translation anywhere): ${missing.length}`);
for (const m of missing) console.log(`    ${m.tag}/${m.fam} ${m.state}`);
