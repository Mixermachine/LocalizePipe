#!/usr/bin/env node
'use strict';
/**
 * finalize_steering_gap_baselines.js — two offline steps for one gap wave:
 *   --stage=copy-carry-verdicts   after stage_steering_arm_runs.js --arms=A0, before judging baseline:
 *                                 copy valid canonical source verdicts whose sha matches staged baseline bytes.
 *   --stage=replicate-sample      after baseline verdicts exist, before judging A0r2:
 *                                 choose 2 scored baseline cells per family (fallback: any), copy A0/A0r2 bytes
 *                                 byte-identically, and write eval/runs/steering-<round>-A0r2/_replicate_sample.json.
 * No judge calls.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d = null) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const ROUND = arg('round');
const STAGE = arg('stage');
if (!ROUND || !['copy-carry-verdicts', 'replicate-sample'].includes(STAGE)) {
  console.error('usage: --round=<round> --stage=copy-carry-verdicts|replicate-sample');
  process.exit(2);
}
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const shaFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const shaText = s => crypto.createHash('sha256').update(String(s == null ? '' : s), 'utf8').digest('hex');
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];
const EXPECTED_MODEL = { 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt' };
const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
const a0Run = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-A0`);
const runtime = readJson(path.join(roundDir, '_baseline_plan_runtime.json'));
const manifest = readJson(path.join(ROOT, 'eval', 'steering', 'steering_gap_round_manifest.json'));
const p4path = path.join(ROOT, 'eval', 'steering', 'steering_gap_phase4_manifest.json');
const p4manifest = isFile(p4path) ? readJson(p4path) : null;
const p4waves = p4manifest && p4manifest.phase4 && Array.isArray(p4manifest.phase4.waves) ? p4manifest.phase4.waves : [];
const wave = [...manifest.phase2.waves, ...manifest.phase3.waves, ...p4waves].find(w => w.round === ROUND);
if (!wave) { console.error(`round ${ROUND} not in manifest`); process.exit(2); }
const custom = readJson(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'));
const poolV3 = require('./lib/pool_v3');
const judgeLib = require('./lib/judge');
const runState = require('./lib/run_state');
const supplied = tag => (custom[tag] && custom[tag].instruction ? String(custom[tag].instruction) : '');

function validCanonicalVerdict(v, family, stagedSha, tag) {
  if (!v || v.translation_sha256 !== stagedSha) return 'translation sha mismatch';
  if (v.instrument_sha256 !== 'ec907e04beca07b5') return 'instrument';
  if (v.reviewer_model !== 'openai/gpt-6.2-sol' || v.reviewer_thinking !== 'medium') return 'reviewer';
  const tp = v.translation_provenance;
  if (!tp) return 'missing translation_provenance';
  if (tp.model !== EXPECTED_MODEL[family]) return `provenance model ${tp.model}`;
  if (tp.promptVersion !== 'v5-raw-delivery-and-named-language') return `promptVersion ${tp.promptVersion}`;
  if (tp.delivery !== 'raw') return `delivery ${tp.delivery}`;
  return null;
}

function verdictManifestCurrent() {
  const policyPath = path.join(ROOT, 'eval', 'judge_policy_v3.json');
  const thresholdsPath = path.join(ROOT, 'eval', 'judge_v3_thresholds.json');
  const raw = readJson(thresholdsPath) || {};
  const minorCredit = Number.isFinite(raw.minor_credit) ? raw.minor_credit : 0.5;
  const policySha = shaFile(policyPath);
  const thresholdsSha = shaFile(thresholdsPath);
  // Same identity as judge_pool.js: prompt + parser + verifier + thresholds + credit.
  const instrumentSha = crypto.createHash('sha256').update([
    'v3',
    poolV3.PROMPT_VERSION,
    judgeLib.DEFAULTS.model,
    judgeLib.DEFAULTS.thinking,
    policySha,
    shaFile(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_prompt_v3.js')),
    shaFile(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_v3.js')),
    shaFile(path.join(ROOT, 'eval', 'scripts', 'lib', 'token_slots.js')),
    thresholdsSha,
    `minor_credit=${minorCredit}`,
  ].join('|')).digest('hex').slice(0, 16);
  return { instrumentSha, policySha, promptVersion: poolV3.PROMPT_VERSION, thresholdsSha, minorCredit };
}
function ensureVerdictManifest(outDir) {
  const current = verdictManifestCurrent();
  const manifestPath = path.join(outDir, '_manifest.json');
  const built = poolV3.buildManifest(current);
  if (isFile(manifestPath)) {
    const mismatch = poolV3.manifestMismatch(readJson(manifestPath), built);
    if (mismatch) {
      console.error(`refusing: existing verdict manifest in ${path.relative(ROOT, outDir)} mismatches current instrument (${mismatch})`);
      process.exit(5);
    }
    return built;
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(built, null, 2) + '\n');
  return built;
}

if (STAGE === 'copy-carry-verdicts') {
  ensureVerdictManifest(path.join(a0Run, 'verdicts_v3'));
  const transRoot = path.join(a0Run, 'translations');
  const outRoot = path.join(a0Run, 'verdicts_v3');
  const sourceMap = readJson(path.join(roundDir, '_baseline_carry_verdicts.json'));
  const copied = []; const rejected = []; const pending = [];
  const activeSet = new Set(wave.activeCells.map(c => `${c.tag}|${c.family}`));
  const mechPath = path.join(roundDir, '_mechanical_exclusions.json');
  const mechCells = isFile(mechPath) ? ((readJson(mechPath).cells) || []).filter(e => e && e.arm === 'A0' && e.tag && e.family && e.reason) : [];
  const skippedMechanical = [];
  // Every active cell needs either a valid carried verdict or pending judge
  for (const cell of wave.activeCells) {
    const key = `${cell.tag}|${cell.family}`;
    const stagedPath = path.join(transRoot, cell.family, `${cell.tag}.json`);
    if (!isFile(stagedPath)) {
      const me = mechCells.find(e => e.tag === cell.tag && e.family === cell.family);
      if (me) { skippedMechanical.push({ cell: key, reason: me.reason }); continue; }
      pending.push({ cell: key, why: 'staged A0 translation missing (baseline generation or staging incomplete)' });
      continue;
    }
    const stagedSha = shaFile(stagedPath);
    const dstVerdict = path.join(outRoot, cell.family, `${cell.tag}.json`);
    if (isFile(dstVerdict)) {
      try {
        const v = readJson(dstVerdict);
        if (v.translation_sha256 === stagedSha && validCanonicalVerdict(v, cell.family, stagedSha, cell.tag) === null) continue;
      } catch { /* fall through to replace */ }
    }
    const srcRel = sourceMap[key];
    if (!srcRel) { pending.push({ cell: key, why: 'no carried verdict source' }); continue; }
    const srcPath = path.join(ROOT, srcRel);
    if (!isFile(srcPath)) { pending.push({ cell: key, why: `carry verdict source missing ${srcRel}` }); continue; }
    let v;
    try { v = readJson(srcPath); } catch { pending.push({ cell: key, why: 'carry verdict unreadable' }); continue; }
    const bad = validCanonicalVerdict(v, cell.family, stagedSha, cell.tag);
    if (bad) {
      rejected.push({ cell: key, source: srcRel, why: bad });
      pending.push({ cell: key, why: `carry verdict rejected: ${bad}` });
      continue;
    }
    fs.mkdirSync(path.dirname(dstVerdict), { recursive: true });
    fs.writeFileSync(dstVerdict, JSON.stringify({ ...v, carried_from: `steering-${ROUND}-A0-source:${srcRel}` }, null, 2) + '\n');
    copied.push({ cell: key, source: srcRel });
  }
  const summary = { at: new Date().toISOString(), round: ROUND, stage: STAGE, carried: copied.length, pending: pending.length, skippedMechanical, rejected };
  fs.writeFileSync(path.join(roundDir, '_baseline_carry_stage_result.json'), JSON.stringify({ ...summary, pending, copied }, null, 2) + '\n');
  console.log(JSON.stringify({ round: ROUND, stage: STAGE, carried: copied.length, pending: pending.length, skippedMechanical: skippedMechanical.length, rejected, pendingCells: pending.map(p => `${p.cell}: ${p.why}`) }, null, 2));
  if (pending.some(p => p.why.includes('missing (baseline generation or staging incomplete)'))) process.exit(1);
} else {
  // ---- replicate-sample ---------------------------------------------------------------------
  const sampleCells = (manifest[wave.kind === 'working' ? 'phase2' : 'phase3'].waves.find(w => w.round === ROUND) || {}).replicateSample;
  const transFrom = path.join(a0Run, 'translations');
  const metaFrom = path.join(a0Run, 'meta');
  const verFrom = path.join(a0Run, 'verdicts_v3');
  const repRun = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-A0r2`);
  const samplePath = path.join(repRun, '_replicate_sample.json');
  if (isFile(samplePath)) {
    console.error(`refusing: replicate sample already exists at ${path.relative(ROOT, samplePath)} (recorded before judging; never re-pick)`);
    process.exit(2);
  }
  const chosen = [];
  for (const family of FAMILIES) {
    const activeTags = wave.activeCells.filter(c => c.family === family).map(c => c.tag).sort();
    const scored = [];
    const any = [];
    for (const tag of activeTags) {
      const tp = path.join(transFrom, family, `${tag}.json`);
      const vp = path.join(verFrom, family, `${tag}.json`);
      if (!isFile(tp) || !isFile(vp)) continue;
      try {
        const v = readJson(vp);
        if (v.translation_sha256 !== shaFile(tp)) continue;
        any.push(tag);
        // row-paired means a normal scored answer with rows object
        if (v.status === 'scored' && v.rows && Object.keys(v.rows).length > 0) scored.push(tag);
      } catch { /* ignore */ }
    }
    // deterministic: first two scored; fill from any if fewer than two
    const pick = [];
    for (const t of scored) { if (pick.length < 2) pick.push(t); }
    for (const t of any) { if (pick.length < 2 && !pick.includes(t)) pick.push(t); }
    if (pick.length < 2) { console.error(`refusing: fewer than 2 baseline cells for ${family} (found ${pick.length})`); process.exit(1); }
    for (const t of pick) chosen.push(`${family}|${t}`);
  }
  chosen.sort();
  fs.mkdirSync(path.join(repRun, 'translations'), { recursive: true });
  fs.mkdirSync(path.join(repRun, 'meta'), { recursive: true });
  const copied = [];
  for (const key of chosen) {
    const [family, tag] = key.split('|');
    const srcT = path.join(transFrom, family, `${tag}.json`);
    const dstT = path.join(repRun, 'translations', family, `${tag}.json`);
    fs.mkdirSync(path.dirname(dstT), { recursive: true });
    fs.copyFileSync(srcT, dstT);
    if (!fs.readFileSync(srcT).equals(fs.readFileSync(dstT))) { console.error(`copy mismatch ${key}`); process.exit(1); }
    const srcM = path.join(metaFrom, family, `${tag}.json`);
    const dstM = path.join(repRun, 'meta', family, `${tag}.json`);
    fs.mkdirSync(path.dirname(dstM), { recursive: true });
    if (isFile(srcM)) fs.copyFileSync(srcM, dstM);
    copied.push(key);
  }
  fs.writeFileSync(samplePath, JSON.stringify({
    at: new Date().toISOString(), round: ROUND, requestedPerFamily: { 'index-translate-9b': 2, 'translategemma-12b': 2 },
    deliveredPerFamily: Object.fromEntries(FAMILIES.map(f => [f, chosen.filter(k => k.startsWith(f + '|')).length])),
    cells: chosen, selectionRule: 'first two scored baseline cells per family in sorted tag order; fewer than two falls back to any canonical baseline verdict in sorted order',
  }, null, 2) + '\n');
  console.log(JSON.stringify({ round: ROUND, stage: STAGE, sample: samplePath.replace(/\\/g, '/'), cells: chosen }, null, 2));
}
