#!/usr/bin/env node
'use strict';
/**
 * preflight_steering_gap_wave.js — Phase 1/launch preflight for one steering judgement-gap wave (0 judge calls).
 *
 * Validates: arms/round-plan/decide contract, lint records, candidate cells and word windows, baseline coverage and
 * carry verdict provenance, replicate inputs, exclusions, frozen pre-wave ledger counts, attempt caps, and the
 * pre-registered per-wave budget. `--write-budget` freezes the computed budget fields into every round plan.
 *
 * Usage:
 *   node eval/scripts/preflight_steering_gap_wave.js --write-budget
 *   node eval/scripts/preflight_steering_gap_wave.js --round=gapW1
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d = null) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const shaFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const shaText = s => crypto.createHash('sha256').update(String(s == null ? '' : s), 'utf8').digest('hex');
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];
const ALL_FAMILIES = ['index-translate-9b', 'translategemma-12b', 'translategemma-27b', 'index-translate-35b'];
const EXPECTED_MODEL = { 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt' };
const KNOWN_AXES = new Set(['script-language', 'script', 'script+completeness-per-model', 'grammar', 'structural+meaning-per-model', 'register', 'terminology', 'meaning', 'structural', 'omission', 'baseline', 'baseline-none']);
const SHAPE_AXIS = { 'abstract-format': 'structural', 'language-script-anchor': 'script-language', 'orthography-morphology': 'grammar', 'terminology-register': 'terminology', 'completeness-structure': 'omission' };
const DEFECT_FOR_SHAPE = { 'abstract-format': 'format', 'language-script-anchor': 'script', 'orthography-morphology': 'grammar', 'terminology-register': 'meaning', 'completeness-structure': 'omission' };
const MANIFEST_PATH = path.join(ROOT, 'eval', 'steering', 'steering_gap_round_manifest.json');
const BUDGET_PATH = path.join(ROOT, 'eval', 'steering', 'steering_gap_budget_plan.json');
const manifest = readJson(MANIFEST_PATH);
const ledger = readJson(path.join(ROOT, 'eval', 'steering', 'steering_attempt_ledger.json'));
const custom = readJson(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'));
const languageStatus = require('./lib/language_status').load();
const suppliedText = tag => (custom[tag] && custom[tag].instruction ? String(custom[tag].instruction) : '');
const wc = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const armsA0Spec = (pack, tag) => pack && pack.arms && pack.arms.A0 && pack.arms.A0[tag];

const onlyRound = arg('round');
const writeBudget = process.argv.includes('--write-budget');
const resumeExisting = process.argv.includes('--resume');
const PHASE4_MANIFEST_PATH = path.join(ROOT, 'eval', 'steering', 'steering_gap_phase4_manifest.json');
const phase4Manifest = isFile(PHASE4_MANIFEST_PATH) ? readJson(PHASE4_MANIFEST_PATH) : null;
const phase4Waves = phase4Manifest && phase4Manifest.phase4 && Array.isArray(phase4Manifest.phase4.waves)
  ? phase4Manifest.phase4.waves.map(w => ({ ...w, kind: 'phase4', phase4: true, p2Index: -1 })) : [];
const waves = [...manifest.phase2.waves.map(w => ({ ...w, kind: 'working', p2Index: manifest.phase2.waves.findIndex(x => x.round === w.round) })), ...manifest.phase3.waves.map(w => ({ ...w, kind: 'nonworking', p2Index: -1 })), ...phase4Waves];
if (onlyRound && !waves.some(w => w.round === onlyRound)) {
  console.error(`refusing: unknown round ${onlyRound}`);
  process.exit(2);
}
const targetRounds = onlyRound ? new Set([onlyRound]) : new Set(waves.map(w => w.round));
const errors = [];
const waveInfo = [];

function validCarryVerdict(c) {
  if (!c.verdictSource) return 'missing verdictSource';
  const p = path.join(ROOT, c.verdictSource);
  if (!isFile(p)) return `missing carry verdict ${c.verdictSource}`;
  let v; try { v = readJson(p); } catch { return 'unreadable carry verdict'; }
  if (v.translation_sha256 !== c.translationSha256) return 'carry verdict translation sha mismatch';
  if (v.instrument_sha256 !== 'ec907e04beca07b5') return 'carry verdict instrument';
  if (v.reviewer_model !== 'openai/gpt-6.2-sol' || v.reviewer_thinking !== 'medium') return 'carry verdict reviewer';
  if (Number(v.verdict_schema_version) !== 3) return 'carry verdict schema';
  const tp = v.translation_provenance || {};
  if (tp.model !== EXPECTED_MODEL[c.family]) return `carry verdict model ${tp.model}`;
  if (tp.promptVersion !== 'v5-raw-delivery-and-named-language') return `carry verdict prompt ${tp.promptVersion}`;
  if (tp.delivery !== 'raw') return `carry verdict delivery ${tp.delivery}`;
  if (!['scored', 'language_failure'].includes(v.status)) return `carry verdict status ${v.status}`;
  return null;
}
function expectedNeedFromBefore(total, proper) {
  if (total === 0) return 2;
  if (total === 1) return 1;
  if (total === 2 && proper === 0) return 1;
  return 0;
}
function computeMaxCalls(info) {
  const extra = info.hardCap - info.base;
  const baselineExtra = Math.floor(extra * info.baselineCalls / info.base);
  const replicateExtra = Math.min(1, extra - baselineExtra);
  const candidateExtra = extra - baselineExtra - replicateExtra;
  const out = { A0: info.baselineCalls + baselineExtra, A0r2: info.replicateCalls + replicateExtra };
  if (info.c2Calls > 0) {
    const c1Extra = Math.floor(candidateExtra * info.c1Calls / info.candidateCalls);
    out.C1 = info.c1Calls + c1Extra;
    out.C2 = info.c2Calls + (candidateExtra - c1Extra);
  } else {
    out.C1 = info.c1Calls + candidateExtra;
    out.C2 = 0;
  }
  return out;
}

// ---- first pass: compute raw facts and budgets --------------------------------------------------
for (const wave of waves) {
  const round = wave.round;
  const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${round}`);
  const armsRel = `eval/steering/arms_${round}.json`;
  const armsPath = path.join(ROOT, armsRel);
  const armsCandPath = path.join(ROOT, 'eval', 'steering', `arms_${round}_cand.json`);
  const armsBasePath = path.join(ROOT, 'eval', 'steering', `arms_${round}_base.json`);
  const planPath = path.join(roundDir, '_round_plan.json');
  const runtimePath = path.join(roundDir, '_baseline_plan_runtime.json');
  const lintPath = path.join(ROOT, 'eval', 'reports', `steering_arms_lint_arms_${round}.json`);
  const exPath = path.join(roundDir, '_coverage_exclusions.json');
  const facts = {
    round, kind: wave.kind, phase4: Boolean(wave.phase4), p2Index: wave.p2Index, tags: wave.tags.length, activeCells: wave.activeCells.length,
    candidateCalls: 0, c1Calls: 0, c2Calls: 0, baselineCalls: 0, replicateCalls: 4,
    carryCells: 0, regenCells: 0, exclusions: 0,
  };
  const rt = isFile(runtimePath) ? readJson(runtimePath) : null;
  facts.baselineCalls = rt && Array.isArray(rt.regenCells) ? rt.regenCells.length : 0;
  facts.carryCells = rt && Array.isArray(rt.carryCells) ? rt.carryCells.length : 0;
  facts.regenCells = facts.baselineCalls;
  for (const cell of wave.activeCells) {
    const need = Number(cell.need || 0);
    facts.candidateCalls += need;
    if (need >= 1) facts.c1Calls++;
    if (need >= 2) facts.c2Calls++;
  }
  facts.base = facts.candidateCalls + facts.baselineCalls + facts.replicateCalls;
  waveInfo.push(facts);
}

const p2 = waveInfo.filter(w => w.kind === 'working').sort((a, b) => a.p2Index - b.p2Index);
const p3 = waveInfo.filter(w => w.kind === 'nonworking');
const p4 = waveInfo.filter(w => w.kind === 'phase4');
const phase2caps = [53, 57, 57, 59, 47];
if (p2.map(w => w.base).reduce((a, b) => a + b, 0) !== 226) errors.push('Phase 2 base calls do not sum to pre-registered revised 226 (150 active cells + 20 replicate + 56 baseline regen)');
if (phase2caps.reduce((a, b) => a + b, 0) !== 273) errors.push('internal Phase 2 cap allocation error');
for (let i = 0; i < p2.length; i++) p2[i].hardCap = phase2caps[i];
function allocateProportional(bases, total) {
  const sum = bases.reduce((a, b) => a + b, 0);
  const raw = bases.map(b => b * total / sum);
  const caps = raw.map(x => Math.floor(x));
  let rem = total - caps.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => ({ i, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < rem; k++) caps[order[k % order.length].i]++;
  return caps;
}
if (p3.map(w => w.base).reduce((a, b) => a + b, 0) !== 450) errors.push('Phase 3 floor base calls do not sum to pre-registered revised 450 (318 candidate + 24 replicate + 108 baseline regen)');
const p3Caps = allocateProportional(p3.map(w => w.base), 552);
for (let i = 0; i < p3.length; i++) p3[i].hardCap = p3Caps[i];
if (p4.length) {
  const p4base = p4.reduce((a, w) => a + w.base, 0);
  if (p4base > 232) errors.push(`Phase 4 third-attempt base calls ${p4base} exceed reserve 232`);
  const p4Caps = allocateProportional(p4.map(w => w.base), 348);
  for (let i = 0; i < p4.length; i++) p4[i].hardCap = p4Caps[i];
}
for (const w of waveInfo) w.maxCallsByRun = computeMaxCalls(w);

// ---- second pass: validate requested wave(s) ----------------------------------------------------
for (const wave of waves) {
  if (!targetRounds.has(wave.round)) continue;
  const round = wave.round;
  const err = msg => errors.push(`${round}: ${msg}`);
  const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${round}`);
  const armsRel = `eval/steering/arms_${round}.json`;
  const armsPath = path.join(ROOT, armsRel);
  const armsCandPath = path.join(ROOT, 'eval', 'steering', `arms_${round}_cand.json`);
  const armsBasePath = path.join(ROOT, 'eval', 'steering', `arms_${round}_base.json`);
  const planPath = path.join(roundDir, '_round_plan.json');
  const runtimePath = path.join(roundDir, '_baseline_plan_runtime.json');
  const lintPath = path.join(ROOT, 'eval', 'reports', `steering_arms_lint_arms_${round}.json`);
  const exPath = path.join(roundDir, '_coverage_exclusions.json');
  if (!isFile(armsPath) || !isFile(planPath) || !isFile(runtimePath) || !isFile(lintPath) || !isFile(exPath) || !isFile(armsCandPath) || !isFile(armsBasePath)) {
    err('missing one of arms/plan/runtime/lint/coverage/arms_cand/arms_base');
    continue;
  }
  const arms = readJson(armsPath);
  const armsCand = readJson(armsCandPath);
  const armsBase = readJson(armsBasePath);
  const plan = readJson(planPath);
  const rt = readJson(runtimePath);
  const lint = readJson(lintPath);
  const info = waveInfo.find(w => w.round === round);
  const armsSha = shaFile(armsPath);

  // plan contract read by decide_steering_arms.js
  if (plan.rule !== 'ladder') err(`plan.rule ${plan.rule} != ladder`);
  if (!Array.isArray(plan.families) || JSON.stringify([...plan.families].sort()) !== JSON.stringify([...FAMILIES].sort())) err('plan.families != both shipping families');
  if (!Array.isArray(plan.cohort) || JSON.stringify(plan.cohort.slice().sort()) !== JSON.stringify(wave.tags.slice().sort())) err('plan.cohort != manifest tags');
  if (!Number.isFinite(Number(plan.holmN))) err('plan.holmN not finite');
  if (Number(plan.fwer) !== 0.05) err('plan.fwer != 0.05');
  if (plan.armsFile !== armsRel) err(`plan.armsFile ${plan.armsFile} != ${armsRel}`);
  if (plan.armsSha256 !== armsSha) err('plan.armsSha256 != current arms file');
  if (!plan.createdAt) err('plan.createdAt missing');
  if (!Array.isArray(plan.arms) || !plan.arms.length) err('plan.arms missing');
  if (!Array.isArray(plan.shipping) || !plan.shipping.length) err('plan.shipping missing');

  // arms keys / non-empty candidate arms match plan.arms exactly
  const armsKeys = Object.keys(arms.arms || {});
  if (!armsKeys.includes('A0')) err('arms missing A0');
  const candidateArmIds = armsKeys.filter(a => a !== 'A0');
  if (JSON.stringify(candidateArmIds.slice().sort()) !== JSON.stringify((plan.arms || []).slice().sort())) err(`arms non-baseline keys [${candidateArmIds}] != plan.arms [${plan.arms}]`);
  for (const a of candidateArmIds) if (!Object.keys(arms.arms[a] || {}).length) err(`empty arm ${a} present in arms file`);
  const candKeys = Object.keys(armsCand.arms || {});
  if (JSON.stringify(candKeys.slice().sort()) !== JSON.stringify((plan.arms || []).slice().sort())) err(`arms_cand keys [${candKeys}] != plan.arms`);
  if (Object.keys(armsBase.arms || {}).some(k => k !== 'A0')) err('arms_base has non-baseline arm');
  for (const a of candidateArmIds) {
    if (JSON.stringify(armsCand.arms[a]) !== JSON.stringify(arms.arms[a])) err(`arms_cand.${a} differs from main arms`);
  }

  // shipping / cohort / holmN / decide contract
  const activeKeys = wave.activeCells.map(c => `${c.tag}|${c.family}`).sort();
  const planShipping = (plan.shipping || []).map(x => x.replace(':', '|')).sort();
  if (JSON.stringify(activeKeys) !== JSON.stringify(planShipping)) err('plan.shipping != manifest active cells');
  const expectedHolm = candidateArmIds.length * activeKeys.length;
  if (Number(plan.holmN) !== expectedHolm) err(`plan.holmN ${plan.holmN} != ${expectedHolm}`);
  const plannedTags = [...new Set(Object.values(arms.arms).flatMap(per => Object.keys(per || {})))].sort();
  if (JSON.stringify(plannedTags) !== JSON.stringify(wave.tags.slice().sort())) err('armed tag union != cohort');

  // A0 specs match current shipped/empty directives; candidate arm coverage exact
  const expectedCandKeys = new Set();
  for (const cell of wave.activeCells) {
    const need = Number(cell.need || 0);
    if (wave.kind === 'working' && need !== 1) err(`Phase 2 active ${cell.tag}|${cell.family} need ${need} != 1`);
    const before = cell.totalAttemptsBefore; const beforeProper = cell.properCanonicalBefore;
    const expNeed = expectedNeedFromBefore(before, beforeProper);
    if (wave.kind === 'nonworking' && need !== expNeed) err(`Phase 3 active ${cell.tag}|${cell.family} need ${need} != frozen schedule ${expNeed}`);
    if (wave.kind === 'phase4') {
      if (need !== 1) err(`Phase 4 active ${cell.tag}|${cell.family} need ${need} != 1`);
      if (!cell.signal) err(`Phase 4 active ${cell.tag}|${cell.family} missing pre-registered improvement signal`);
      if (Number(before) >= 3) err(`Phase 4 active ${cell.tag}|${cell.family} already at ${before} prior attempts`);
    }
    if (need >= 1) expectedCandKeys.add(`C1|${cell.tag}|${cell.family}`);
    if (need >= 2) expectedCandKeys.add(`C2|${cell.tag}|${cell.family}`);
  }
  for (const tag of wave.tags) {
    const spec = arms.arms.A0 && arms.arms.A0[tag];
    if (!spec) { err(`A0 missing for ${tag}`); continue; }
    const text = suppliedText(tag);
    if (String(spec.text || '') !== text) err(`A0/${tag} text != shipped directive`);
    if (Number(spec.words) !== wc(text)) err(`A0/${tag} words != ${wc(text)}`);
    if (String(spec.axis || '') !== (text ? 'baseline' : 'baseline-none')) err(`A0/${tag} axis wrong`);
  }
  const actualCandKeys = new Set();
  const manifestProvByArmCell = new Map();
  for (const cell of wave.activeCells) {
    for (const [att, prov] of Object.entries(cell.candidates || {})) {
      const armId = att === 'attempt1' ? 'C1' : (att === 'attempt2' ? 'C2' : null);
      if (armId) manifestProvByArmCell.set(`${armId}|${cell.tag}|${cell.family}`, prov);
    }
  }
  for (const armId of candidateArmIds) {
    for (const [tag, spec] of Object.entries(arms.arms[armId] || {})) {
      if (!spec || !spec.textByFamily || typeof spec.textByFamily !== 'object') { err(`${armId}/${tag} missing textByFamily`); continue; }
      if (!KNOWN_AXES.has(spec.axis)) err(`${armId}/${tag} unknown axis ${spec.axis}`);
      if (spec.axis === 'baseline' || spec.axis === 'baseline-none') err(`${armId}/${tag} baseline axis in candidate`);
      if (!spec.provenance || typeof spec.provenance !== 'object') err(`${armId}/${tag} missing provenance record`);
      if (!spec.shapeByFamily || typeof spec.shapeByFamily !== 'object') err(`${armId}/${tag} missing shapeByFamily`);
      if (!spec.axisByFamily || typeof spec.axisByFamily !== 'object') err(`${armId}/${tag} missing axisByFamily`);
      for (const [fam, text] of Object.entries(spec.textByFamily)) {
        actualCandKeys.add(`${armId}|${tag}|${fam}`);
        const shapeForCell = spec.shapeByFamily && spec.shapeByFamily[fam];
        if (!shapeForCell || !Object.prototype.hasOwnProperty.call(SHAPE_AXIS, shapeForCell)) err(`${armId}/${tag}/${fam} missing/unknown shapeByFamily`);
        if (spec.axisByFamily && shapeForCell && spec.axisByFamily[fam] !== SHAPE_AXIS[shapeForCell]) err(`${armId}/${tag}/${fam} axisByFamily != shape axis`);
        const baseW = wc(suppliedText(tag));
        const minAllowed = baseW + 3;
        const compact = (baseW === 0 || minAllowed <= 30);
        const lo = compact ? Math.max(20, minAllowed) : minAllowed;
        const hi = compact ? 30 : 70;
        const w = wc(text);
        if (!text || !String(text).trim()) err(`${armId}/${tag}/${fam} empty text`);
        if (w < lo || w > hi) err(`${armId}/${tag}/${fam} words ${w} outside window ${lo}-${hi} (base ${baseW})`);
        if (wc(text) > 70) err(`${armId}/${tag}/${fam} over 70 words`);
        if (shaText(text) === shaText(suppliedText(tag))) err(`${armId}/${tag}/${fam} equals baseline directive`);
        if (/\bOther script\b|\bOther letters\b|\(Legacy|Legacy Tag/i.test(text)) err(`${armId}/${tag}/${fam} unresolved legacy/unknown name`);
        const sentences = String(text).split(/(?<=[.!?])\s+/).map(x => x.trim().toLowerCase()).filter(Boolean);
        if (new Set(sentences).size !== sentences.length) err(`${armId}/${tag}/${fam} contains a repeated sentence`);
        const und = new Set(manifest.undeliverableCells || []);
        if (und.has(`${tag}|${fam}`) && /\b(script|letters|alphabet)\b/i.test(text)) err(`${armId}/${tag}/${fam} script-pins a known-undeliverable cell`);
        if (shapeForCell === 'language-script-anchor' && !/\b(script|letters|alphabet)\b/i.test(text)) err(`${armId}/${tag}/${fam} script anchor lacks a script clause`);
        if (shapeForCell && shapeForCell !== 'language-script-anchor' && /\bscript\b/i.test(text)) err(`${armId}/${tag}/${fam} non-script shape mentions script`);
        const prov = spec.provenance && spec.provenance[fam];
        if (!prov) err(`${armId}/${tag}/${fam} missing per-family provenance`);
        else {
          if (prov.playbookShape !== shapeForCell) err(`${armId}/${tag}/${fam} provenance shape != shapeByFamily`);
          const dom = prov.baselineDominantDefect;
          const expectedTarget = (dom && !['none', 'not_measured'].includes(dom)) ? dom : DEFECT_FOR_SHAPE[shapeForCell];
          if (prov.targetDefect !== expectedTarget) err(`${armId}/${tag}/${fam} provenance targetDefect ${prov.targetDefect} != ${expectedTarget}`);
          if (prov.directiveSha !== shaText(text)) err(`${armId}/${tag}/${fam} provenance sha != text`);
          if (Number(prov.words) !== w) err(`${armId}/${tag}/${fam} provenance words != text words`);
          const mp = manifestProvByArmCell.get(`${armId}|${tag}|${fam}`);
          if (!mp) err(`${armId}/${tag}|${fam} missing manifest provenance`);
          else {
            if (mp.directiveSha !== shaText(text) || Number(mp.words) !== w || mp.playbookShape !== shapeForCell || mp.targetDefect !== expectedTarget) {
              err(`${armId}|${tag}|${fam} manifest provenance disagrees with arms text/shape/defect`);
            }
          }
        }
      }
      // If the two family profiles differ, texts must not be cross-family copies; if same shape, share is allowed.
      const provEntries = Object.entries(spec.provenance || {});
      const profileKeys = new Set(provEntries.map(([, p]) => `${p.playbookShape}|${p.baselineDominantDefect}`));
      if (provEntries.length > 1 && profileKeys.size > 1) {
        const texts = Object.values(spec.textByFamily || {});
        if (new Set(texts).size !== texts.length) err(`${armId}/${tag} profiles differ but family texts are identical (cross-family copy)`);
      }
    }
  }
  for (const k of expectedCandKeys) if (!actualCandKeys.has(k)) err(`missing candidate cell ${k}`);
  for (const k of actualCandKeys) if (!expectedCandKeys.has(k)) err(`unexpected candidate cell ${k}`);
  for (const cell of wave.activeCells) {
    const any = candidateArmIds.some(a => arms.arms[a] && arms.arms[a][cell.tag] && arms.arms[a][cell.tag].textByFamily && arms.arms[a][cell.tag].textByFamily[cell.family]);
    if (!any) err(`shipped cell ${cell.tag}|${cell.family} has no assigned candidate arm`);
    if (require('./lib/language_status').isExcluded(languageStatus, cell.tag)) err(`tag ${cell.tag} excluded by language_status`);
  }

  // lint record binds current arms bytes; no rejected texts; count matches texts
  if (lint.arms_sha256 !== armsSha) err('lint record sha != current arms file');
  if ((lint.rejected || []).length) err(`lint record has ${lint.rejected.length} rejected texts`);
  const textCount = candidateArmIds.reduce((n, a) => n + Object.values(arms.arms[a] || {}).reduce((m, s) => m + Object.keys((s && s.textByFamily) || {}).length, 0), 0);
  if (Number(lint.textsChecked) !== textCount) err(`lint textsChecked ${lint.textsChecked} != arms candidate texts ${textCount}`);

  // runtime baseline plan and frozen pre-wave ledger counts / attempt caps
  if (rt.round !== round) err(`runtime round ${rt.round} != ${round}`);
  if ((rt.errors || []).length) err(`runtime errors: ${JSON.stringify(rt.errors)}`);
  const activeSet = new Set(activeKeys);
  const carryKeys = (rt.carryCells || []).map(c => `${c.tag}|${c.family}`);
  const regenKeys = (rt.regenCells || []).map(c => `${c.tag}|${c.family}`);
  const mechanicalKeys = (rt.mechanicalCells || []).map(c => `${c.tag}|${c.family}`);
  const runtimeKeys = new Set([...carryKeys, ...regenKeys, ...mechanicalKeys]);
  for (const k of activeKeys) if (!runtimeKeys.has(k)) err(`active cell ${k} missing from runtime baseline plan`);
  for (const k of runtimeKeys) if (!activeSet.has(k)) err(`runtime cell ${k} not active`);
  const baseTags = Object.keys((armsBase.arms && armsBase.arms.A0) || {}).sort();
  const regenTags = [...new Set((rt.regenCells || []).map(c => c.tag))].sort();
  if (JSON.stringify(baseTags) !== JSON.stringify(regenTags)) err(`arms_base A0 tags [${baseTags}] != runtime regen tags [${regenTags}]`);
  for (const tag of baseTags) {
    if (JSON.stringify(armsA0Spec(armsBase, tag)) !== JSON.stringify(armsA0Spec(arms, tag))) err(`arms_base A0 spec differs for ${tag}`);
  }
  for (const c of rt.carryCells || []) {
    const bad = validCarryVerdict(c);
    if (bad) err(`carry cell ${c.tag}|${c.family} invalid: ${bad}`);
  }
  // baseline actions in manifest must agree with runtime and regen counts
  for (const cell of wave.activeCells) {
    const key = `${cell.tag}|${cell.family}`;
    const action = cell.baseline && cell.baseline.action;
    if (action === 'carry' && !carryKeys.includes(key)) err(`baseline action carry missing in runtime.carryCells: ${key}`);
    if (action === 'generate' && !regenKeys.includes(key)) err(`baseline action generate missing in runtime.regenCells: ${key}`);
    if (action === 'mechanical-exclusion' && !mechanicalKeys.includes(key)) err(`baseline action mechanical-exclusion missing in runtime.mechanicalCells: ${key}`);
    if (action === 'carry' && regenKeys.includes(key)) { /* carry bytes with missing verdict may also be judged */ }
  }
  for (const cell of wave.activeCells) {
    const k = `${cell.tag}|${cell.family}`;
    const lc = ledger.cells && ledger.cells[k];
    if (!lc) { err(`ledger has no cell ${k}`); continue; }
    if (lc.totalAttempts !== cell.totalAttemptsBefore || lc.properCanonicalAttempts !== cell.properCanonicalBefore) {
      err(`cell ${k} changed since Phase 1 freeze (was ${cell.totalAttemptsBefore}/${cell.properCanonicalBefore}, now ${lc.totalAttempts}/${lc.properCanonicalAttempts}) — wave already run or ledger drift`);
    }
    const need = Number(cell.need || 0);
    if (lc.totalAttempts + need > 3) {
      const capExc = manifest.phase2CapException;
      const exc = wave.kind === 'working' && capExc && Array.isArray(capExc.cells) && capExc.cells.includes(k)
        && typeof capExc.operatorApproval === 'string' && capExc.operatorApproval.trim().length > 0
        && capExc.cells.every(x => x.endsWith('|index-translate-9b') || x.endsWith('|translategemma-12b'))
        && lc.totalAttempts === 3;
      if (!exc) err(`cell ${k} would exceed 3 valid judged attempts (${lc.totalAttempts} + ${need}); no recorded operator exception at exactly 3 prior attempts (working Phase 2 only)`);
    }
  }
  // refuse to launch a wave that already has any verdict files / done marker (unless explicitly --resume)
  if (isFile(path.join(roundDir, '_wave_done.json'))) err('wave already marked done');
  for (const arm of ['A0', 'A0r2', ...candidateArmIds]) {
    if (resumeExisting) break;
    const vdir = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`, 'verdicts_v3');
    if (isDir(vdir)) {
      const files = [];
      const walk = d => { for (const ent of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, ent.name); if (ent.isDirectory()) walk(p); else if (ent.name.endsWith('.json')) files.push(p); } };
      walk(vdir);
      if (files.length) err(`verdict tree already has ${files.length} JSON file(s) for ${arm}; refuse relaunch/re-spend`);
    }
  }

  // exclusions cover every omitted cohort tag x 4 families
  const ex = readJson(exPath);
  const exMap = new Map();
  for (const e of ex.exclusions || []) exMap.set(`${e.tag}|${e.family}`, e);
  let expectedEx = 0;
  for (const tag of wave.tags) {
    for (const fam of ALL_FAMILIES) {
      const k = `${tag}|${fam}`;
      const active = activeSet.has(k);
      const e = exMap.get(k);
      if (active && e) err(`active cell ${k} has an exclusion`);
      if (!active) {
        expectedEx++;
        if (!e) err(`no exclusion for omitted cell ${k}`);
        else if (!e.kind || !e.reason) err(`exclusion ${k} missing kind/reason`);
      }
    }
  }
  if ((ex.exclusions || []).length !== expectedEx) err(`exclusion count ${(ex.exclusions || []).length} != expected ${expectedEx}`);
  for (const k of exMap.keys()) {
    const [tag, fam] = k.split('|');
    if (!wave.tags.includes(tag) || !ALL_FAMILIES.includes(fam)) err(`exclusion for out-of-cohort ${k}`);
  }

  // budget fields frozen in plan must equal the computed pre-registration (skipped only before --write-budget seeds them)
  const budgetSeeded = plan.baseCalls !== undefined && plan.hardCapCalls !== undefined && plan.maxCallsByRun && plan.budget && plan.budget.baseCalls !== undefined;
  if (!writeBudget || budgetSeeded) {
    if (Number(plan.baseCalls) !== info.base) err(`plan.baseCalls ${plan.baseCalls} != ${info.base}`);
    if (Number(plan.hardCapCalls) !== info.hardCap) err(`plan.hardCapCalls ${plan.hardCapCalls} != ${info.hardCap}`);
    if (JSON.stringify(plan.maxCallsByRun) !== JSON.stringify(info.maxCallsByRun)) err(`plan.maxCallsByRun ${JSON.stringify(plan.maxCallsByRun)} != ${JSON.stringify(info.maxCallsByRun)}`);
    const budget = plan.budget || {};
    if (Number(budget.baseCalls) !== info.base || Number(budget.hardCapCalls) !== info.hardCap) err('plan.budget base/hard mismatch');
    if (Number(budget.candidateCalls) !== info.candidateCalls || Number(budget.baselineCalls) !== info.baselineCalls || Number(budget.replicateCalls) !== info.replicateCalls) err('plan.budget call breakdown mismatch');
    if (JSON.stringify(budget.maxCallsByRun) !== JSON.stringify(info.maxCallsByRun)) err('plan.budget.maxCallsByRun mismatch');
  }
  if (Object.values(info.maxCallsByRun).reduce((a, b) => a + b, 0) !== info.hardCap) err('maxCallsByRun sum != hardCap');
}

// ---- budget output ------------------------------------------------------------------------------
const summary = {
  generatedAt: new Date().toISOString(),
  generator: 'eval/scripts/preflight_steering_gap_wave.js',
  approvedCeilings: {
    phase2: { base: 182, hardCap: 273 },
    phase3Floor: { base: 368, hardCap: 552 },
    phase3Third: { base: 232, hardCap: 348 },
    phase3Combined: { base: 600, hardCap: 900 },
    combinedPhase2And3: { base: 782, hardCap: 1173 },
  },
  revisedEstimate: {
    reason: 'Corrected Phase 0 ledger + operator decision 2026-12-16 (exception extended to retrial cells at exactly 3 prior attempts; cells already at 4 or 5 closed): Phase 2 150 active cells (94 carry / 56 regenerate, 12 capped cells excluded); Phase 3 floor 184 cells / 318 texts (76 carry / 108 regenerate). Regenerated baseline cells need one canonical judge call each; approved hard caps unchanged.',
    phase2: { base: p2.reduce((a, w) => a + w.base, 0), hardCap: 273, baselineJudgeCalls: p2.reduce((a, w) => a + w.baselineCalls, 0), candidateJudgeCalls: p2.reduce((a, w) => a + w.candidateCalls, 0), replicateJudgeCalls: p2.reduce((a, w) => a + w.replicateCalls, 0) },
    phase3Floor: { base: p3.reduce((a, w) => a + w.base, 0), hardCap: 552, baselineJudgeCalls: p3.reduce((a, w) => a + w.baselineCalls, 0), candidateJudgeCalls: p3.reduce((a, w) => a + w.candidateCalls, 0), replicateJudgeCalls: p3.reduce((a, w) => a + w.replicateCalls, 0) },
    phase3ThirdHardCapReserve: 348,
    combinedPhase2And3MaxBase: p2.reduce((a, w) => a + w.base, 0) + p3.reduce((a, w) => a + w.base, 0) + 232,
    combinedPhase2And3HardCap: 1173,
  },
  waves: waveInfo.map(w => ({
    round: w.round, kind: w.kind, tags: w.tags, activeCells: w.activeCells,
    candidateCalls: w.candidateCalls, baselineCalls: w.baselineCalls, replicateCalls: w.replicateCalls,
    baseCalls: w.base, hardCapCalls: w.hardCap, maxCallsByRun: w.maxCallsByRun,
    carryCells: w.carryCells, regenCells: w.regenCells, exclusions: w.exclusions,
  })),
  errors,
};
if (writeBudget) {
  if (errors.length) {
    console.error(JSON.stringify({ ok: false, errors }, null, 2));
    process.exit(1);
  }
  for (const w of waveInfo) {
    if (onlyRound && !targetRounds.has(w.round)) continue;
    const planPath = path.join(ROOT, 'eval', 'runs', `steering-${w.round}`, '_round_plan.json');
    const plan = readJson(planPath);
    plan.baseCalls = w.base;
    plan.hardCapCalls = w.hardCap;
    plan.maxCallsByRun = w.maxCallsByRun;
    plan.budget = {
      baseCalls: w.base, hardCapCalls: w.hardCap,
      candidateCalls: w.candidateCalls, baselineCalls: w.baselineCalls, replicateCalls: w.replicateCalls,
      maxCallsByRun: w.maxCallsByRun,
      approvedOriginalBase: w.kind === 'working' ? 182 : (w.kind === 'phase4' ? 232 : 368),
      approvedHardCap: w.kind === 'working' ? 273 : (w.kind === 'phase4' ? 348 : 552),
      note: 'Hard cap unchanged from operator approval; base estimate includes the Phase 0 canonical baseline regeneration calls omitted from the original estimate. Third-attempt waves carry their own round plans under the remaining Phase 3 hard cap (348).',
    };
    fs.writeFileSync(planPath, JSON.stringify(plan, null, 2) + '\n');
  }
  fs.writeFileSync(BUDGET_PATH, JSON.stringify(summary, null, 2) + '\n');
}
console.log(JSON.stringify({
  ok: errors.length === 0,
  errors,
  totalBase: waveInfo.reduce((a, w) => a + w.base, 0),
  totalHardCap: waveInfo.reduce((a, w) => a + w.hardCap, 0),
  waves: waveInfo.filter(w => targetRounds.has(w.round)).map(w => ({
    round: w.round, kind: w.kind, tags: w.tags, activeCells: w.activeCells,
    candidateCalls: w.candidateCalls, baselineCalls: w.baselineCalls, replicateCalls: w.replicateCalls,
    base: w.base, hardCap: w.hardCap, maxCallsByRun: w.maxCallsByRun,
  })),
}, null, 2));
if (errors.length) process.exit(1);
