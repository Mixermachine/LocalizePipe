#!/usr/bin/env node
'use strict';
/**
 * run_steering_gap_phase5.js — Phase 5 fresh confirmation draw D1 for the single accepted candidate.
 * Runs inside a visible titled console via run_steering_gap_phase5.bat. Zero shipping.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const R = p => path.join(ROOT, p);
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const shaFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const { quantities } = require('./lib/v3_tier');
const { TIER_RANK } = require('./lib/tier_rule');
const LOG = R('eval/reports/steering_gap_phase5.log');
fs.mkdirSync(path.dirname(LOG), { recursive: true });
function log(msg) { const line = `[${new Date().toISOString()}] ${msg}`; console.log(line); fs.appendFileSync(LOG, line + '\n'); }
function nodeRun(label, script, args, { allowFail = false } = {}) {
  log(`STEP ${label}: node ${script} ${args.join(' ')}`);
  const t = Date.now();
  const r = spawnSync(process.execPath, [R(script), ...args], { cwd: ROOT, stdio: 'inherit', env: process.env });
  const secs = ((Date.now() - t) / 1000).toFixed(1);
  log(`END ${label}: exit=${r.status} secs=${secs}`);
  if (r.status !== 0 && !allowFail) { log(`FAIL ${label}: exit ${r.status}`); process.exit(r.status || 1); }
  return r.status || 0;
}
const plan = readJson(R('eval/steering/steering_gap_phase5_confirmation_plan.json'));
const candFile = readJson(R('eval/steering/steering_gap_promotion_candidates.json'));
const cand = candFile.candidates.find(c => c.tag === plan.candidate.tag && c.family === plan.candidate.family);
if (!cand) { console.error('refusing: plan candidate not in candidate list'); process.exit(2); }
const ROUND = plan.execution.confirmationRound;
const ARM = plan.execution.confirmationArm;
log(`START Phase 5 confirmation ${ROUND}/${ARM} ${cand.tag}|${cand.family}; candidate sha ${cand.directiveSha256}; judge budget base 1 / hard cap 2; local generation hard cap 88 strings`);
if (fs.existsSync(R('eval/reports/judge.lock'))) { log('FAIL stale judge.lock'); process.exit(4); }
nodeRun('instrument-check', 'eval/scripts/check_judge_v3_instrument.js', []);
nodeRun('judge-health', 'eval/scripts/check_judge_health.js', ['--hours=3', '--prefix=steering-gap'], { allowFail: true });

// 1. Fresh independent generation (local, no judge calls).
nodeRun('fresh-generation', 'eval/scripts/measure_steering_arms.js', [
  `--round=${ROUND}`, '--arms-file=eval/steering/arms_gapC1.json',
  `--families=${cand.family}`, `--targets=${cand.tag}`,
]);
const layoutPath = R(`eval/runs/steering-${ROUND}/${ARM}/${cand.family}/${cand.tag}.json`);
if (!fs.existsSync(layoutPath)) { log(`FAIL layout missing ${path.relative(ROOT, layoutPath)}`); process.exit(3); }
const layout = readJson(layoutPath);
const rowsCount = Object.keys(layout.rows || {}).length;
if (rowsCount !== 44) { log(`FAIL fresh layout rows ${rowsCount} != 44`); process.exit(3); }
log(`fresh layout complete: ${path.relative(ROOT, layoutPath)} rows=${rowsCount} model=${layout.meta && layout.meta.model} options=${JSON.stringify(layout.meta && layout.meta.options)}`);

// 2. Stage fresh translation to judge input.
nodeRun('stage-D1', 'eval/scripts/stage_steering_arm_runs.js', [`--round=${ROUND}`, `--arms=${ARM}`]);
const runId = `steering-${ROUND}-${ARM}`;
const stagedT = R(`eval/runs/${runId}/translations/${cand.family}/${cand.tag}.json`);
if (!fs.existsSync(stagedT)) { log('FAIL staged fresh translation missing'); process.exit(3); }
const stagedSha = shaFile(stagedT);
log(`fresh staged translation sha256 ${stagedSha}`);

// 3. Canonical confirmation verdict (base 1 call; one mechanical retry within hard cap 2 if invalid).
let judgeUsed = 0; let rc = 0; let invalid = false;
for (let attempt = 0; attempt < 2; attempt++) {
  const maxCalls = 2 - judgeUsed;
  if (maxCalls <= 0) break;
  rc = nodeRun(attempt === 0 ? 'judge-D1' : 'judge-D1-retry', 'eval/scripts/judge_pool.js', [
    `--run=${runId}`, '--instrument=v3', '--judge=openai/gpt-6.2-sol', '--thinking=medium',
    '--workers=2', `--max-calls=${maxCalls}`,
  ], { allowFail: true });
  let exitDoc = null; try { exitDoc = readJson(R(`eval/runs/${runId}/judge_pool_exit.json`)); } catch { /* ignore */ }
  judgeUsed += Number(exitDoc && exitDoc.spend && exitDoc.spend.calls) || 0;
  log(`judge-accounting D1 attempt ${attempt + 1}: rc=${rc} calls=${exitDoc && exitDoc.spend && exitDoc.spend.calls} totalUsed=${judgeUsed} hardCap=2`);
  if (rc === 0) { invalid = false; break; }
  invalid = true;
  if (judgeUsed >= 2) break;
  log('mechanical invalid confirmation response; retrying once within hard cap');
}
if (rc !== 0) {
  const res = { at: new Date().toISOString(), phase: 5, candidate: { tag: cand.tag, family: cand.family }, status: 'MECHANICAL_EXCLUSION', judgeCallsUsed: judgeUsed, invalidResponses: invalid, note: 'Confirmation verdict could not be obtained after budgeted retry; no promotion, no attempt fabricated.' };
  fs.writeFileSync(R('eval/reports/steering_gap_phase5_confirmation_result.json'), JSON.stringify(res, null, 2) + '\n');
  log('confirmation mechanical failure; exiting nonzero'); process.exit(1);
}
const freshVerdictPath = R(`eval/runs/${runId}/verdicts_v3/${cand.family}/${cand.tag}.json`);
if (!fs.existsSync(freshVerdictPath)) { log('FAIL fresh verdict missing after judge exit0'); process.exit(3); }
function validateCanonical(v) {
  const bad = [];
  if (v.instrument_sha256 !== 'ec907e04beca07b5') bad.push('instrument');
  if (v.reviewer_model !== 'openai/gpt-6.2-sol' || v.reviewer_thinking !== 'medium') bad.push('reviewer');
  if (Number(v.verdict_schema_version) !== 3) bad.push('schema');
  const tp = v.translation_provenance || {};
  if (tp.model !== 'translategemma:12b-opt') bad.push('model');
  if (tp.promptVersion !== 'v5-raw-delivery-and-named-language') bad.push('prompt');
  if (tp.delivery !== 'raw') bad.push('delivery');
  return bad;
}
const origVerdictPath = R(cand.candidateVerdictPath);
const origTransPath = R(cand.translationPath);
const origV = readJson(origVerdictPath); const freshV = readJson(freshVerdictPath);
const badFresh = validateCanonical(freshV); if (badFresh.length) { log('FAIL fresh verdict noncanonical: ' + badFresh.join(',')); process.exit(4); }
if (freshV.translation_sha256 !== stagedSha) { log('FAIL fresh verdict translation sha != staged bytes'); process.exit(4); }

// 4. Script-delivery audit on both original and fresh translation bytes.
const profiles = readJson(R('eval/steering/script_profiles.json')).profiles;
const prof = profiles[cand.tag] || profiles[cand.tag.split('-')[0]];
const expected = (prof && prof.expectedScripts) || [];
const SCRIPT_RES = {
  Latin: /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g,
  Cyrillic: /[\u0400-\u04FF\u0500-\u052F]/g,
  Devanagari: /[\u0900-\u097F]/g, Bengali: /[\u0980-\u09FF]/g, Gurmukhi: /[\u0A00-\u0A7F]/g,
  Arabic: /[\u0600-\u06FF\u0750-\u077F]/g, Ethiopic: /[\u1200-\u137F]/g, Han: /[\u4E00-\u9FFF]/g,
};
function dominantScript(text) {
  let best = null;
  for (const [name, re] of Object.entries(SCRIPT_RES)) {
    const n = (String(text).match(re) || []).length;
    if (n && (!best || n > best.n)) best = { name, n };
  }
  return best ? best.name : 'none';
}
function auditScript(transPath) {
  const arr = readJson(transPath);
  const rows = Array.isArray(arr) ? arr : Object.values(arr.rows || {});
  let ok = 0;
  for (const r of rows) {
    const dom = dominantScript(r.normalized_translation || r.raw_translation || '');
    if (expected.includes(dom)) ok++;
  }
  const rate = rows.length ? ok / rows.length : 0;
  return { expectedScripts: expected, rows: rows.length, okRows: ok, rate, pass: rows.length === 44 && rate > 0.5 };
}
const auditOrig = auditScript(origTransPath);
const auditFresh = auditScript(stagedT);
const scriptAudit = { status: (auditOrig.pass && auditFresh.pass) ? 'pass' : 'fail', original: auditOrig, confirmation: auditFresh };

// 5. Outcome classification, rating rule, settlement check.
function rating(v) {
  const q = quantities(v);
  const pass = v.status === 'scored' && TIER_RANK[q.tier] >= TIER_RANK['ACCEPTABLE']
    && q.script_fidelity >= 9 && q.placeholder_markup_integrity >= 7;
  return { status: v.status, harm: q.harm, harmRate: q.harmRate, derivedTier: q.tier, scriptFidelity: q.script_fidelity, placeholderIntegrity: q.placeholder_markup_integrity, outcome: pass ? 'PASS' : 'FAIL' };
}
const rOrig = rating(origV); const rFresh = rating(freshV);
let settlement;
if (rOrig.outcome === rFresh.outcome) settlement = { status: 'SETTLED', agree: true, confirmed: rOrig.outcome === 'PASS' && rFresh.outcome === 'PASS' && scriptAudit.status === 'pass' };
else settlement = { status: 'SPLIT_THIRD_DRAW_REQUIRED', agree: false, confirmed: false };
const result = {
  at: new Date().toISOString(), phase: 5, candidate: { tag: cand.tag, family: cand.family, directiveSha256: cand.directiveSha256, text: cand.candidateText, words: cand.words },
  original: { verdictPath: cand.candidateVerdictPath, translationPath: cand.translationPath, translationSha256: origV.translation_sha256, ...rOrig },
  confirmation: { round: ROUND, arm: ARM, runId, verdictPath: path.relative(ROOT, freshVerdictPath), translationPath: path.relative(ROOT, stagedT), layoutPath: path.relative(ROOT, layoutPath), translationSha256: stagedSha, ...rFresh },
  scriptAudit, settlement, judgeCallsUsed: judgeUsed,
  note: settlement.status === 'SETTLED' ? (settlement.confirmed ? 'Candidate confirmed by two independent generations and canonical verdicts plus script audit; promotion record may be written (no shipping).' : 'Two draws settled but candidate not confirmed (outcome FAIL or script audit failed); no promotion.') : 'Draws disagree; third fresh draw required within pre-registered hard cap (2 judge calls / 88 local strings).',
};
fs.writeFileSync(R('eval/reports/steering_gap_phase5_confirmation_result.json'), JSON.stringify(result, null, 2) + '\n');
log(`RESULT ${JSON.stringify({ settlement: settlement.status, confirmed: settlement.confirmed, orig: rOrig.outcome, fresh: rFresh.outcome, freshHarm: rFresh.harm, freshTier: rFresh.derivedTier, scriptAudit: scriptAudit.status, judgeCallsUsed: judgeUsed })}`);
log('DONE Phase 5 D1 confirmation runner');
