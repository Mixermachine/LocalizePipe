#!/usr/bin/env node
'use strict';
/**
 * check_steering_gap_promotions.js — pre-Phase 5 / Phase 5 promotion evidence checker.
 *
 * Validates the exact promotion candidate list (`eval/steering/steering_gap_promotion_candidates.json`) against the
 * completed decision, arms/lint, ledger attempt, canonical candidate/baseline verdicts and derived rating rule.
 * If `eval/steering/steering_gap_promotions.json` exists (only after separately approved Phase 5 confirmation), it
 * requires each confirmed entry to name a full canonical verdict pair on candidate bytes (two independent verdicts,
 * or three with settlement on split), passing delivery/script audit, a ledger attempt, lint record and rating checks.
 * No confirmation is synthesized here; absence of the promotions file is valid and reports the pending candidates.
 *
 * Usage: node eval/scripts/check_steering_gap_promotions.js [--self-test]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const R = p => path.join(ROOT, p);
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const shaFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const shaText = s => crypto.createHash('sha256').update(String(s == null ? '' : s), 'utf8').digest('hex');
const { quantities } = require('./lib/v3_tier');
const { TIER_RANK } = require('./lib/tier_rule');
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];
const EXPECTED_MODEL = { 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt' };

function canonicalVerdict(v, family) {
  const why = [];
  if (!v || typeof v !== 'object') return ['unreadable verdict'];
  if (!['scored', 'language_failure'].includes(v.status)) why.push(`status ${v.status}`);
  if (v.instrument_sha256 !== 'ec907e04beca07b5') why.push(`instrument ${v.instrument_sha256}`);
  if (v.reviewer_model !== 'openai/gpt-6.2-sol' || v.reviewer_thinking !== 'medium') why.push(`reviewer ${v.reviewer_model}/${v.reviewer_thinking}`);
  if (Number(v.verdict_schema_version) !== 3) why.push(`schema ${v.verdict_schema_version}`);
  const tp = v.translation_provenance || {};
  if (tp.model !== EXPECTED_MODEL[family]) why.push(`model ${tp.model}`);
  if (tp.promptVersion !== 'v5-raw-delivery-and-named-language') why.push(`prompt ${tp.promptVersion}`);
  if (tp.delivery !== 'raw') why.push(`delivery ${tp.delivery}`);
  return why;
}
function validateCandidate(c, ledger) {
  const why = [];
  const armsPath = R(c.armsFile || '');
  if (!fs.existsSync(armsPath)) return ['missing arms file'];
  const arms = readJson(armsPath);
  const spec = arms.arms && arms.arms[c.arm] && arms.arms[c.arm][c.tag];
  if (!spec) return ['arms spec missing'];
  const text = String((spec.textByFamily && spec.textByFamily[c.family]) || '');
  if (!text || text !== c.candidateText) why.push('candidate text differs from arms');
  if (shaText(text) !== c.directiveSha256) why.push('directive sha mismatch');
  if (text.trim().split(/\s+/).filter(Boolean).length !== Number(c.words)) why.push('words mismatch');
  if (c.words > 70) why.push('over 70 words');
  const lintRel = c.lintRecord || `eval/reports/steering_arms_lint_arms_${c.round}.json`;
  const lintPath = R(lintRel);
  if (!fs.existsSync(lintPath)) why.push('lint record missing');
  else {
    const lint = readJson(lintPath);
    if (lint.arms_sha256 !== shaFile(armsPath)) why.push('lint record sha != arms');
    if ((lint.rejected || []).length) why.push('lint record has rejected texts');
  }
  const vp = R(c.candidateVerdictPath || '');
  const bp = R(c.baselineVerdictPath || '');
  if (!fs.existsSync(vp)) why.push('candidate verdict missing');
  if (!fs.existsSync(bp)) why.push('baseline verdict missing');
  if (why.length) return why;
  const cv = readJson(vp); const bv = readJson(bp);
  why.push(...canonicalVerdict(cv, c.family).map(x => `cand ${x}`));
  why.push(...canonicalVerdict(bv, c.family).map(x => `base ${x}`));
  const trans = R(c.translationPath || '');
  if (!fs.existsSync(trans)) why.push('candidate translation missing');
  else {
    if (shaFile(trans) !== cv.translation_sha256) why.push('candidate translation sha != verdict');
    if (c.translationSha256 && c.translationSha256 !== cv.translation_sha256) why.push('declared translation sha mismatch');
  }
  const cq = quantities(cv), bq = quantities(bv);
  if (cq.harm !== c.candidate.harm || bq.harm !== c.baseline.harm) why.push('harm ratio mismatch');
  if (cq.tier !== c.candidate.derivedTier || bq.tier !== c.baseline.derivedTier) why.push('derived tier mismatch');
  if (!(TIER_RANK[cq.tier] > TIER_RANK[bq.tier])) why.push('candidate tier not improved');
  if (cq.script_fidelity < 9 || cq.placeholder_markup_integrity < 7) why.push('rating bar screenshot not met');
  const decPath = R(c.acceptedInDecision || '');
  if (!fs.existsSync(decPath)) why.push('decision file missing');
  else {
    const d = readJson(decPath);
    if (!(d.acceptedCells || []).some(a => a.tag === c.tag && a.family === c.family && a.arm === c.arm)) why.push('not in acceptedCells');
    const det = (d.comparisons_detail || []).find(x => x.tag === c.tag && x.family === c.family && x.arm === c.arm);
    if (!det || !det.accepted || !det.gates || Object.values(det.gates).some(v => v !== true)) why.push('decision gates not all true');
    else if (det.pAdj !== c.paired.pAdj || det.ladder.harmDrop !== c.paired.harmDrop) why.push('paired summary mismatch');
  }
  // Ledger attempt with matching directive sha and proper canonical verdict observation.
  const lc = ledger.cells[`${c.tag}|${c.family}`];
  if (!lc) why.push('ledger cell missing');
  else {
    let found = false;
    for (const ak of lc.attemptKeys || []) {
      const a = ledger.attempts.find(x => x.attemptKey === ak);
      if (!a || !a.properCanonical || a.directiveSha !== c.directiveSha256) continue;
      if ((a.observations || []).some(o => o.verdict && o.verdict.valid && o.verdict.status === cv.status && Number(o.verdict.harm) === cq.harm)) found = true;
    }
    if (!found) why.push('no matching proper canonical ledger attempt');
  }
  return why;
}
function validateConfirmed(p, candidatesByName, ledger) {
  const why = [];
  const cand = candidatesByName.get(`${p.tag}|${p.family}`);
  if (!cand) return ['confirmed promotion not in candidate list'];
  const conf = p.confirmation || {};
  const verdicts = conf.verdicts || [];
  if (!Array.isArray(verdicts) || verdicts.length < 2) return ['confirmation requires at least original + second canonical verdict (or third on split)'];
  const settlement = conf.settlement || p.settlement || {};
  if (settlement.status !== 'SETTLED' || settlement.confirmed !== true) why.push(`settlement not SETTLED/confirmed (${JSON.stringify(settlement)})`);
  let canonicalCount = 0; const paths = new Map();
  for (const item of verdicts) {
    const vp = R(typeof item === 'string' ? item : item && item.verdictPath || '');
    if (!fs.existsSync(vp)) { why.push(`confirmation verdict missing ${vp}`); continue; }
    paths.set(vp, item);
    const v = readJson(vp);
    const bad = canonicalVerdict(v, p.family);
    if (bad.length) { why.push(`confirmation verdict ${path.basename(vp)}: ${bad.join(', ')}`); continue; }
    canonicalCount++;
    const q = quantities(v);
    const outcomePass = v.status === 'scored' && TIER_RANK[q.tier] >= TIER_RANK['ACCEPTABLE'] && q.script_fidelity >= 9 && q.placeholder_markup_integrity >= 7;
    if (!outcomePass) why.push(`confirmation verdict ${v.runDir || path.basename(vp)} does not pass promotion bar (status=${v.status}, tier=${q.tier}, script=${q.script_fidelity})`);
    // For a fresh confirmation verdict, bind it to the candidate directive and fresh canonical generation bytes.
    if (item && item.role === 'confirmation') {
      const metaPath = item.metaPath ? R(item.metaPath) : null;
      if (!metaPath || !fs.existsSync(metaPath)) why.push('confirmation meta missing');
      else {
        const m = readJson(metaPath);
        if (m.directive_sha256 !== p.directiveSha256) why.push('confirmation meta directive sha mismatch');
        if (m.model !== EXPECTED_MODEL[p.family]) why.push('confirmation meta model');
        const o = m.options || {};
        if (Number(o.temperature) !== 0 || Number(o.top_p) !== 1 || Number(o.num_predict) !== 512) why.push('confirmation meta noncanonical options');
      }
      const trPath = item.translationPath ? R(item.translationPath) : null;
      if (!trPath || !fs.existsSync(trPath)) why.push('confirmation translation file missing');
      else if (shaFile(trPath) !== v.translation_sha256) why.push('confirmation translation bytes sha != verdict');
      if (item.translationSha256 && item.translationSha256 !== v.translation_sha256) why.push('confirmation declared translation sha mismatch');
    }
  }
  if (paths.size < 2) why.push('confirmation verdicts do not represent two independent files');
  if (canonicalCount < 2) why.push('fewer than two canonical confirmation verdicts');
  const tshas = new Set([...paths.values()].map(x => x && x.translationSha256).filter(Boolean));
  if (tshas.size < 2) why.push('fresh confirmation does not have a distinct independent translation sha');
  if (!p.scriptAudit || p.scriptAudit.status !== 'pass') why.push('script/delivery audit not passed');
  else {
    if (!p.scriptAudit.original || p.scriptAudit.original.pass !== true || p.scriptAudit.original.rate <= 0.5) why.push('original script audit row check failed');
    if (!p.scriptAudit.confirmation || p.scriptAudit.confirmation.pass !== true || p.scriptAudit.confirmation.rate <= 0.5) why.push('confirmation script audit row check failed');
  }
  why.push(...validateCandidate(cand, ledger));
  return why;
}

const candidatesPath = R('eval/steering/steering_gap_promotion_candidates.json');
const ledgerPath = R('eval/steering/steering_attempt_ledger.json');
let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; console.log(`PASS ${msg}`); } else { failed++; console.log(`FAIL ${msg}`); } }
if (!fs.existsSync(candidatesPath)) { console.error('refusing: missing promotion candidate list'); process.exit(2); }
const candidates = readJson(candidatesPath);
const ledger = readJson(ledgerPath);
const cands = candidates.candidates || [];
const byKey = new Map(cands.map(c => [`${c.tag}|${c.family}`, c]));

if (process.argv.includes('--self-test')) {
  const bad = JSON.parse(JSON.stringify(cands[0]));
  bad.candidateText += ' mutated';
  const fails = validateCandidate(bad, ledger);
  const good = validateCandidate(cands[0], ledger);
  let confGood = true, confMutatedFails = true, confFailures = [];
  if (fs.existsSync(R('eval/steering/steering_gap_promotions.json'))) {
    const promos = readJson(R('eval/steering/steering_gap_promotions.json'));
    const p0 = promos.promotions && promos.promotions[0];
    if (p0) {
      const cg = validateConfirmed(p0, byKey, ledger);
      confGood = cg.length === 0;
      const badP = JSON.parse(JSON.stringify(p0));
      // remove all but one confirmation verdict and corrupt settlement -> must fail
      badP.confirmation.verdicts = [badP.confirmation.verdicts[0]];
      badP.confirmation.settlement = { status: 'unsettled', confirmed: false };
      confFailures = validateConfirmed(badP, byKey, ledger);
      confMutatedFails = confFailures.length > 0;
    }
  }
  const res = good.length === 0 && fails.length > 0 && confGood && confMutatedFails;
  console.log(JSON.stringify({ selfTest: true, candidatePasses: good.length === 0, mutatedCandidateFails: fails.length > 0, confirmationPasses: confGood, mutatedConfirmationFails: confMutatedFails, failures: fails.slice(0, 3), confirmationFailures: confFailures.slice(0, 3), result: res ? 'PASS' : 'FAIL' }, null, 2));
  process.exit(res ? 0 : 1);
}

const promosPath = R('eval/steering/steering_gap_promotions.json');
const promosExists = fs.existsSync(promosPath);
ok(candidates.ledgerSha256 === shaFile(ledgerPath), 'candidate list binds current ledger sha256');
ok(cands.length > 0, `candidate list has ${cands.length} entry`);
for (const c of cands) {
  const why = validateCandidate(c, ledger);
  ok(why.length === 0, `candidate ${c.tag}|${c.family} (${c.round}/${c.arm}) validated${why.length ? ': ' + why.slice(0, 4).join('; ') : ''}`);
  const promoted = c.confirmation && c.confirmation.status === 'confirmed';
  ok(promosExists ? promoted : !promoted, `candidate ${c.tag}|${c.family} confirmation state matches promotions file (${promoted ? 'confirmed' : 'pending'})`);
  const auditPass = !!(c.scriptAudit && c.scriptAudit.status === 'pass');
  ok(promosExists ? auditPass : !auditPass, `candidate ${c.tag}|${c.family} script audit state matches promotions file`);
}
if (promosExists) {
  const promos = readJson(promosPath);
  const shaSide = R('eval/steering/steering_gap_promotions.json.sha256');
  ok(fs.existsSync(shaSide) && fs.readFileSync(shaSide, 'utf8').trim().split(/\s+/)[0] === shaFile(promosPath), 'promotions file sha sidecar matches');
  const list = promos.promotions || [];
  ok(list.length > 0, `confirmed promotions list has ${list.length} entries`);
  for (const p of list) {
    const why = validateConfirmed(p, byKey, ledger);
    ok(why.length === 0, `confirmed promotion ${p.tag}|${p.family} validated${why.length ? ': ' + why.slice(0, 5).join('; ') : ''}`);
  }
  console.log(`CONFIRMED_PROMOTIONS ${list.length}`);
} else {
  console.log('PENDING_PHASE5: no steering_gap_promotions.json exists; no candidate is confirmed or shipped');
}
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
