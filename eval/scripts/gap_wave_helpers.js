#!/usr/bin/env node
'use strict';
/**
 * gap_wave_helpers.js — small offline gate/helper commands for executing one steering judgement-gap wave.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const shaFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const shaText = s => crypto.createHash('sha256').update(String(s == null ? '' : s), 'utf8').digest('hex');
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];
const EXPECTED_MODEL = { 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt' };
const manifest = readJson(path.join(ROOT, 'eval', 'steering', 'steering_gap_round_manifest.json'));
const p4path = path.join(ROOT, 'eval', 'steering', 'steering_gap_phase4_manifest.json');
const p4manifest = isFile(p4path) ? readJson(p4path) : null;
const p4waves = p4manifest && p4manifest.phase4 && Array.isArray(p4manifest.phase4.waves) ? p4manifest.phase4.waves : [];
const custom = readJson(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'));
const supplied = tag => (custom[tag] && custom[tag].instruction ? String(custom[tag].instruction) : '');
function waveOf(round) {
  return [...manifest.phase2.waves.map(w => ({ ...w, kind: 'working' })), ...manifest.phase3.waves.map(w => ({ ...w, kind: 'nonworking' })), ...p4waves.map(w => ({ ...w, kind: 'phase4' }))].find(w => w.round === round);
}
function roundOf(name) {
  const m = String(name).match(/^gap[WNP]\d+$/);
  return m ? m[0] : null;
}
const ROUND = arg('round');
const wave = ROUND ? waveOf(ROUND) : null;
if (cmd && cmd !== '--help' && !wave && cmd !== 'max-calls') {
  console.error(`refusing: unknown round ${ROUND}`);
  process.exit(2);
}

function activeCells(w = wave) { return w.activeCells.map(c => ({ tag: c.tag, family: c.family, need: Number(c.need) })); }
function expectedArmCells(round, w, arm) {
  const out = [];
  if (arm === 'A0') { for (const c of activeCells(w)) out.push({ tag: c.tag, family: c.family }); return out; }
  if (arm === 'A0r2') {
    const samplePath = path.join(ROOT, 'eval', 'runs', `steering-${round}-A0r2`, '_replicate_sample.json');
    if (!isFile(samplePath)) return [];
    const s = readJson(samplePath);
    for (const k of s.cells || []) {
      const i = k.indexOf('|');
      if (i > 0) out.push({ family: k.slice(0, i), tag: k.slice(i + 1) });
    }
    return out;
  }
  const idx = arm === 'C1' ? 1 : 2;
  for (const c of activeCells(w)) if (c.need >= idx) out.push({ tag: c.tag, family: c.family });
  return out;
}
function expectedText(round, arm, tag, family) {
  if (arm === 'A0' || arm === 'A0r2') return supplied(tag);
  const arms = readJson(path.join(ROOT, 'eval', 'steering', `arms_${round}.json`));
  const spec = arms.arms[arm] && arms.arms[arm][tag];
  if (!spec) return null;
  return String((spec.textByFamily && spec.textByFamily[family]) || spec.text || '');
}
function expectedAxis(round, arm, tag) {
  const arms = readJson(path.join(ROOT, 'eval', 'steering', `arms_${round}.json`));
  if (arm === 'A0' || arm === 'A0r2') return specifiedAxis(arms.arms.A0 && arms.arms.A0[tag], tag);
  const spec = arms.arms[arm] && arms.arms[arm][tag];
  return spec ? spec.axis : null;
}
function specifiedAxis(spec, tag) {
  if (!spec) return null;
  return spec.axis || (supplied(tag) ? 'baseline' : 'baseline-none');
}

function verifyStaged(round, w, arm) {
  const cells = expectedArmCells(round, w, arm);
  const problems = [];
  if (!cells.length) problems.push('no expected cells');
  const runRoot = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`);
  const mechPath = path.join(ROOT, 'eval', 'runs', `steering-${round}`, '_mechanical_exclusions.json');
  let mech = [];
  if (isFile(mechPath)) { try { mech = (readJson(mechPath).cells || []).filter(e => e && e.arm === arm && e.tag && e.family && e.reason); } catch { mech = []; } }
  const skippedMechanical = [];
  // replicate bytes must equal A0
  if (arm === 'A0r2') {
    for (const c of cells) {
      if (mech.find(e => e.tag === c.tag && e.family === c.family)) { skippedMechanical.push({ family: c.family, tag: c.tag, arm, reason: mech.find(e => e.tag === c.tag && e.family === c.family).reason }); continue; }
      const p = path.join(runRoot, 'translations', c.family, `${c.tag}.json`);
      const base = path.join(ROOT, 'eval', 'runs', `steering-${round}-A0`, 'translations', c.family, `${c.tag}.json`);
      if (!isFile(base) || !isFile(p)) { problems.push(`${c.family}|${c.tag}: replicate or A0 bytes missing`); continue; }
      if (!fs.readFileSync(base).equals(fs.readFileSync(p))) problems.push(`${c.family}|${c.tag}: replicate bytes differ from A0`);
    }
  }
  let ok = 0;
  for (const c of cells) {
    const me = mech.find(e => e.tag === c.tag && e.family === c.family);
    if (me) { const tpMe = path.join(runRoot, 'translations', c.family, `${c.tag}.json`); if (!isFile(tpMe)) { skippedMechanical.push({ family: c.family, tag: c.tag, arm, reason: me.reason }); continue; } }
    const tp = path.join(runRoot, 'translations', c.family, `${c.tag}.json`);
    const mp = path.join(runRoot, 'meta', c.family, `${c.tag}.json`);
    if (!isFile(tp)) { problems.push(`${c.family}|${c.tag}: translation missing`); continue; }
    if (!isFile(mp)) { problems.push(`${c.family}|${c.tag}: meta missing`); continue; }
    let arr, meta;
    try { arr = readJson(tp); meta = readJson(mp); } catch (e) { problems.push(`${c.family}|${c.tag}: unreadable json`); continue; }
    let rows;
    if (Array.isArray(arr)) rows = arr;
    else if (arr && arr.rows) rows = Object.keys(arr.rows).sort((a, b) => Number(a) - Number(b)).map(k => arr.rows[k]);
    else rows = null;
    if (!rows || rows.length !== 44) { problems.push(`${c.family}|${c.tag}: rows ${rows ? rows.length : 'none'} != 44`); continue; }
    const badRow = rows.findIndex(r => !r || !r.id || !r.source_text || !String(r.normalized_translation || '').trim());
    if (badRow >= 0) { problems.push(`${c.family}|${c.tag}: row ${badRow} missing id/source/normalized`); continue; }
    const text = expectedText(round, arm, c.tag, c.family);
    if (text === null) { problems.push(`${c.family}|${c.tag}: no arms text definition`); continue; }
    const textSha = shaText(text);
    const words = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
    const expectedModel = EXPECTED_MODEL[c.family];
    const expectedAxisV = expectedAxis(round, arm, c.tag);
    if (meta.model !== expectedModel) problems.push(`${c.family}|${c.tag}: meta model ${meta.model} != ${expectedModel}`);
    if (meta.round !== round) problems.push(`${c.family}|${c.tag}: meta round ${meta.round} != ${round}`);
    if (arm === 'A0r2') { if (!['A0', 'A0r2'].includes(meta.arm)) problems.push(`${c.family}|${c.tag}: replicate meta arm ${meta.arm}`); }
    else if (meta.arm !== arm) problems.push(`${c.family}|${c.tag}: meta arm ${meta.arm} != ${arm}`);
    if (meta.directive_sha256 !== textSha) problems.push(`${c.family}|${c.tag}: meta sha ${String(meta.directive_sha256).slice(0, 8)} != ${textSha.slice(0, 8)}`);
    if (Number(meta.words) !== words) problems.push(`${c.family}|${c.tag}: meta words ${meta.words} != ${words}`);
    if (String(meta.axis || '') !== String(expectedAxisV || '')) problems.push(`${c.family}|${c.tag}: meta axis ${meta.axis} != ${expectedAxisV}`);
    if (meta.promptVersion !== 'v5-raw-delivery-and-named-language') problems.push(`${c.family}|${c.tag}: promptVersion ${meta.promptVersion}`);
    if (meta.delivery !== 'raw') problems.push(`${c.family}|${c.tag}: delivery ${meta.delivery}`);
    if (!meta.options || Number(meta.options.temperature) !== 0 || Number(meta.options.top_p) !== 1 || Number(meta.options.num_predict) !== 512) {
      problems.push(`${c.family}|${c.tag}: options ${JSON.stringify(meta.options)} not temp0/top_p1/512`);
    }
    ok++;
  }
  console.log(JSON.stringify({ round, arm, expected: cells.length, ok, skippedMechanical, problems: problems.slice(0, 40), problemCount: problems.length }, null, 2));
  return problems.length === 0;
}

function verifyVerdicts(round, w, arm) {
  const cells = expectedArmCells(round, w, arm);
  const runRoot = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`);
  const mechPath = path.join(ROOT, 'eval', 'runs', `steering-${round}`, '_mechanical_exclusions.json');
  let mech = [];
  if (isFile(mechPath)) {
    try { mech = (readJson(mechPath).cells || []).filter(e => e && e.arm === arm && e.tag && e.family && e.reason); } catch { mech = []; }
  }
  const findMech = c => mech.find(e => e.tag === c.tag && e.family === c.family);
  const problems = [];
  const counts = {};
  const statuses = {};
  const skippedMechanical = [];
  let ok = 0;
  for (const c of cells) {
    const tp = path.join(runRoot, 'translations', c.family, `${c.tag}.json`);
    const vp = path.join(runRoot, 'verdicts_v3', c.family, `${c.tag}.json`);
    const me = findMech(c);
    if (me && (!isFile(tp) || !isFile(vp))) { skippedMechanical.push({ family: c.family, tag: c.tag, arm, reason: me.reason }); continue; }
    if (!isFile(tp)) { problems.push(`${c.family}|${c.tag}: translation missing`); continue; }
    if (!isFile(vp)) { problems.push(`${c.family}|${c.tag}: verdict missing`); continue; }
    const stagedSha = shaFile(tp);
    let v;
    try { v = readJson(vp); } catch { problems.push(`${c.family}|${c.tag}: unreadable verdict`); continue; }
    if (v.translation_sha256 !== stagedSha) { problems.push(`${c.family}|${c.tag}: translation_sha mismatch`); continue; }
    if (v.instrument_sha256 !== 'ec907e04beca07b5') { problems.push(`${c.family}|${c.tag}: instrument ${v.instrument_sha256}`); continue; }
    if (v.reviewer_model !== 'openai/gpt-6.2-sol' || v.reviewer_thinking !== 'medium') { problems.push(`${c.family}|${c.tag}: reviewer ${v.reviewer_model}/${v.reviewer_thinking}`); continue; }
    if (!['scored', 'language_failure'].includes(v.status)) { problems.push(`${c.family}|${c.tag}: status ${v.status}`); continue; }
    if (Number(v.verdict_schema_version) !== 3) { problems.push(`${c.family}|${c.tag}: verdict schema ${v.verdict_schema_version}`); continue; }
    const policySha = shaFile(path.join(ROOT, 'eval', 'judge_policy_v3.json'));
    if (v.policy_sha256 !== policySha) { problems.push(`${c.family}|${c.tag}: policy ${String(v.policy_sha256).slice(0, 8)} != ${policySha.slice(0, 8)}`); continue; }
    const tpProv = v.translation_provenance || {};
    if (tpProv.model !== EXPECTED_MODEL[c.family]) { problems.push(`${c.family}|${c.tag}: verdict provenance model ${tpProv.model}`); continue; }
    if (tpProv.promptVersion !== 'v5-raw-delivery-and-named-language') { problems.push(`${c.family}|${c.tag}: verdict provenance prompt ${tpProv.promptVersion}`); continue; }
    if (tpProv.delivery !== 'raw') { problems.push(`${c.family}|${c.tag}: verdict provenance delivery ${tpProv.delivery}`); continue; }
    counts[c.family] = (counts[c.family] || 0) + 1;
    statuses[v.status] = (statuses[v.status] || 0) + 1;
    ok++;
  }
  console.log(JSON.stringify({ round, arm, expected: cells.length, ok, counts, statuses, skippedMechanical, problems: problems.slice(0, 40), problemCount: problems.length }, null, 2));
  return problems.length === 0;
}

if (cmd === 'regen-tags') {
  const fam = arg('family');
  const rt = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_baseline_plan_runtime.json'));
  console.log([...new Set(rt.byFamily[fam] || [])].sort().join(','));
} else if (cmd === 'active-tags') {
  const fam = arg('family');
  console.log([...new Set(activeCells().filter(c => c.family === fam).map(c => c.tag))].sort().join(','));
} else if (cmd === 'arm-tags') {
  const arm = arg('arm'); const fam = arg('family');
  if (arm === 'A0' || arm === 'A0r2') {
    console.log([...new Set(activeCells().filter(c => c.family === fam).map(c => c.tag))].sort().join(','));
  } else {
    const arms = readJson(path.join(ROOT, 'eval', 'steering', `arms_${ROUND}.json`));
    console.log(Object.entries(arms.arms[arm] || {}).filter(([, spec]) => spec && spec.textByFamily && Object.prototype.hasOwnProperty.call(spec.textByFamily, fam)).map(([tag]) => tag).sort().join(','));
  }
} else if (cmd === 'max-calls') {
  const runName = arg('run');
  const plan = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json'));
  const n = plan.maxCallsByRun && plan.maxCallsByRun[runName];
  if (n === undefined || n === null) { console.error(`no max-calls for ${runName}`); process.exit(1); }
  console.log(String(n));
} else if (cmd === 'candidates') {
  const plan = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json'));
  console.log((plan.arms || []).join(','));
} else if (cmd === 'shipping') {
  const plan = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json'));
  console.log((plan.shipping || []).join(','));
} else if (cmd === 'holm-n') {
  const plan = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json'));
  console.log(String(plan.holmN));
} else if (cmd === 'verify-staged') {
  const arm = arg('arm');
  process.exit(verifyStaged(ROUND, wave, arm) ? 0 : 1);
} else if (cmd === 'verify-verdicts') {
  const arm = arg('arm');
  process.exit(verifyVerdicts(ROUND, wave, arm) ? 0 : 1);
} else if (cmd === 'mark-done') {
  const cells = activeCells();
  const arms = [];
  const plan = readJson(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_round_plan.json'));
  let allOk = true;
  for (const arm of ['A0', 'A0r2', ...(plan.arms || [])]) {
    const cellsA = expectedArmCells(ROUND, wave, arm);
    const runRoot = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`);
    const mechPath = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_mechanical_exclusions.json');
    let mech = [];
    if (isFile(mechPath)) { try { mech = (readJson(mechPath).cells || []).filter(e => e && e.arm === arm && e.tag && e.family && e.reason); } catch { mech = []; } }
    let verdicts = 0; const statuses = {}; const skippedMechanical = [];
    for (const c of cellsA) {
      const vp = path.join(runRoot, 'verdicts_v3', c.family, `${c.tag}.json`);
      if (!isFile(vp)) {
        const me = mech.find(e => e.tag === c.tag && e.family === c.family);
        if (me) { skippedMechanical.push(`${c.family}|${c.tag}`); continue; }
        allOk = false; continue;
      }
      const v = readJson(vp);
      if (v.translation_sha256 !== shaFile(path.join(runRoot, 'translations', c.family, `${c.tag}.json`))) { allOk = false; continue; }
      verdicts++; statuses[v.status] = (statuses[v.status] || 0) + 1;
    }
    const exitPath = path.join(runRoot, 'judge_pool_exit.json');
    const exit = isFile(exitPath) ? readJson(exitPath) : null;
    arms.push({ arm, expected: cellsA.length, verdicts, statuses, skippedMechanical, judgeExit: exit ? { code: exit.code, reason: exit.reason, done: exit.done, failed: exit.failed, blocked: exit.blocked, pending: exit.pending, spend: exit.spend } : null });
  }
  const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
  const decisions = fs.readdirSync(roundDir).filter(f => f.startsWith('decisions_') || f.startsWith('decision_')).sort();
  const done = { round: ROUND, kind: wave.kind, at: new Date().toISOString(), activeCells: cells.length, arms, decisions, allVerdictsVerified: allOk };
  fs.writeFileSync(path.join(roundDir, '_wave_done.json'), JSON.stringify(done, null, 2) + '\n');
  console.log(JSON.stringify(done, null, 2));
  process.exit(allOk ? 0 : 1);
} else {
  console.error('usage: gap_wave_helpers.js <regen-tags|active-tags|arm-tags|max-calls|candidates|shipping|holm-n|verify-staged|verify-verdicts|mark-done> ...');
  process.exit(2);
}
