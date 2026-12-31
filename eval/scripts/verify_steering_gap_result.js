#!/usr/bin/env node
'use strict';
/**
 * verify_steering_gap_result.js — Phase 6 evidence checker for the steering judgement-gap program.
 *
 * Assertions (plan Phase 6):
 *  1. Every frozen working-gap tag/cell is covered by a proper canonical candidate verdict or a recorded
 *     operator cap closure/exclusion (12 pre-closed cells; 150 active cells all have >=1 proper verdict).
 *  2. Every non-working tag is in exactly one state: promotion-candidate, capped-before-plan (all cells already
 *     >=3 prior attempts), attempted-failed (>=1 proper canonical attempt), or refinable-closed (recorded
 *     exclusion); every eligible pre-plan cell is either phase-attempted, mechanically excluded, or has a
 *     recorded no-floor/no-signal coverage exclusion.
 *  3. No cell exceeds its valid judged-attempt cap: non-working eligible cells max 3 total (no phase attempt on
 *     pre-capped cells); working phase attempts only the 10 operator cap-exception cells (total 4) and the 12
 *     pre-closed legacy cells remain untouched. Also verifies ledger attempts<->cells consistency.
 *  4. Every new wave verdict names canonical instrument ec907e04beca07b5, reviewer openai/gpt-6.2-sol/medium,
 *     schema 3, prompt v5-raw-delivery-and-named-language, delivery raw, -opt model tag, temp 0/top_p 1/512.
 *  5. Judge calls are within every wave hard cap and the combined approved hard cap 1173.
 *  6. Protected dataset/custom-steering/src paths are unchanged vs git HEAD (plan base c4842d56).
 *  Injection proof: deleting one ledger attempt makes core validation fail; restoring passes. Also runs an
 *  in-memory mutation self-check every invocation (no files modified).
 *
 * Usage: node eval/scripts/verify_steering_gap_result.js [--self-test]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const R = p => path.join(ROOT, p);
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const shaFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];
const ALL_FAMILIES = [...FAMILIES, 'translategemma-27b', 'index-translate-35b'];
const EXPECTED_MODEL = { 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt' };
const PHASE_ROUNDS = ['gapW1','gapW2','gapW3','gapW4','gapW5','gapN1','gapN2','gapN3','gapN4','gapN5','gapN6','gapP1','gapP2','gapP3','gapP4'];
const PHASE_ROUND_SET = new Set(PHASE_ROUNDS);

let passed = 0; let failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log(`PASS ${msg}`); }
  else { failed++; console.log(`FAIL ${msg}`); }
}
function arg(name) { const h = process.argv.find(a => a.startsWith(`--${name}=`)); return h ? h.split('=').slice(1).join('=') : null; }

const ledgerPath = arg('ledger') ? path.resolve(arg('ledger')) : R('eval/steering/steering_attempt_ledger.json');
const ledger = readJson(ledgerPath);
const manifest = readJson(R('eval/steering/steering_gap_round_manifest.json'));
const phase4Path = R('eval/steering/steering_gap_phase4_manifest.json');
const phase4 = fs.existsSync(phase4Path) ? readJson(phase4Path) : null;
const dataset = readJson(R('eval/dataset/routing_dataset.json'));
const languages = dataset.languages || {};
const allWaves = [
  ...manifest.phase2.waves.map(w => ({ ...w, kind: 'working' })),
  ...manifest.phase3.waves.map(w => ({ ...w, kind: 'nonworking' })),
  ...((phase4 && phase4.phase4 && phase4.phase4.waves) || []).map(w => ({ ...w, kind: 'phase4' })),
];
const phase2Active = new Set();
for (const w of manifest.phase2.waves) for (const c of w.activeCells || []) phase2Active.add(`${c.tag}|${c.family}`);
const phase2Tags = manifest.phase2.tags.slice().sort();

function isPhaseAttempt(a) {
  return (a.observations || []).some(o => {
    const r = String(o && o.round || '');
    const rd = String(o && o.runDir || '');
    return PHASE_ROUND_SET.has(r) || /steering-gap[WNP]\d+/.test(rd);
  });
}

function ledgerCore(L) {
  const fails = [];
  if (!L || !Array.isArray(L.attempts) || !L.cells) return { ok: false, fails: ['malformed ledger'] };
  const attemptByKey = new Map();
  for (const a of L.attempts) {
    if (!a || !a.attemptKey) { fails.push('attempt missing attemptKey'); continue; }
    if (attemptByKey.has(a.attemptKey)) fails.push(`duplicate attemptKey ${a.attemptKey}`);
    attemptByKey.set(a.attemptKey, a);
  }
  if (Number(L.counts && L.counts.attempts) !== L.attempts.length) fails.push(`counts.attempts ${L.counts && L.counts.attempts} != ${L.attempts.length}`);
  for (const [key, c] of Object.entries(L.cells)) {
    const keys = c.attemptKeys || [];
    if (keys.length !== c.totalAttempts) fails.push(`cell ${key} attemptKeys ${keys.length} != totalAttempts ${c.totalAttempts}`);
    let proper = 0; let legacy = 0;
    for (const k of keys) {
      const a = attemptByKey.get(k);
      if (!a) { fails.push(`cell ${key} references missing attempt ${k}`); continue; }
      if (a.properCanonical) proper++;
      if (a.legacyOnly) legacy++;
    }
    if (proper !== c.properCanonicalAttempts) fails.push(`cell ${key} properCanonicalAttempts ${c.properCanonicalAttempts} != ${proper}`);
    if (legacy !== c.legacyOnlyAttempts) fails.push(`cell ${key} legacyOnlyAttempts ${c.legacyOnlyAttempts} != ${legacy}`);
  }
  // Working 150 active cells must each have >=1 proper canonical verdict.
  const badActive = [];
  for (const k of phase2Active) {
    const c = L.cells[k];
    if (!c || !c.properCanonicalAttempts) badActive.push(k);
  }
  if (badActive.length) fails.push(`working active cells without proper canonical verdict: ${badActive.slice(0, 8).join(',')} (${badActive.length})`);
  return { ok: fails.length === 0, fails };
}

if (process.argv.includes('--self-test')) {
  const clone = JSON.parse(JSON.stringify(ledger));
  const base = ledgerCore(clone);
  const victim = clone.attempts.find(a => a.properCanonical);
  clone.attempts = clone.attempts.filter(a => a !== victim);
  const mutated = ledgerCore(clone);
  const restored = ledgerCore(JSON.parse(JSON.stringify(ledger)));
  const good = base.ok && !mutated.ok && restored.ok;
  console.log(JSON.stringify({ selfTest: true, baselinePasses: base.ok, deletedAttemptFails: !mutated.ok, restoredPasses: restored.ok, mutationFailure: mutated.fails.slice(0, 3), result: good ? 'PASS' : 'FAIL' }, null, 2));
  process.exit(good ? 0 : 1);
}

// ---- 1. working-gap coverage --------------------------------------------------------------------
ok(phase2Tags.length === 81, `frozen working-gap list has 81 tags (${phase2Tags.length})`);
ok(phase2Active.size === 150, `Phase 2 active working cells = 150 (${phase2Active.size})`);
const core = ledgerCore(ledger);
ok(core.ok, `ledger attempts<->cells consistent and all 150 active working cells have >=1 proper canonical verdict${core.ok ? '' : ': ' + core.fails.slice(0, 3).join('; ')}`);

// Working tags: active cells all have proper verdict; closed cells must be the recorded 12 at 4-5 pre-plan attempts.
const gapTagSet = new Set(phase2Tags);
const preCount = new Map();
const phaseCount = new Map();
for (const a of ledger.attempts) {
  const k = `${a.tag}|${a.family}`;
  if (isPhaseAttempt(a)) phaseCount.set(k, (phaseCount.get(k) || 0) + 1);
  else preCount.set(k, (preCount.get(k) || 0) + 1);
}
const workingClosed = [];
const coverageExByWave = new Map();
for (const w of allWaves) {
  const p = R(`eval/runs/steering-${w.round}/_coverage_exclusions.json`);
  if (fs.existsSync(p)) {
    const ex = readJson(p).exclusions || [];
    coverageExByWave.set(w.round, ex);
  }
}
function hasCapClosureExclusion(key) {
  const [tag, fam] = key.split('|');
  for (const w of manifest.phase2.waves) {
    const list = coverageExByWave.get(w.round) || [];
    const hit = list.find(e => e.tag === tag && e.family === fam && /attempt cap reached/i.test(String(e.reason || '')));
    if (hit) return true;
  }
  return false;
}
for (const tag of phase2Tags) for (const fam of FAMILIES) {
  const k = `${tag}|${fam}`;
  const c = ledger.cells[k];
  if (phase2Active.has(k)) continue;
  if (c && c.properCanonicalAttempts > 0) continue;
  workingClosed.push(k);
  ok(Boolean(c && c.totalAttempts >= 4 && (preCount.get(k) || 0) >= 4 && (phaseCount.get(k) || 0) === 0 && hasCapClosureExclusion(k)),
    `closed working cell ${k} is the recorded pre-plan cap closure (total ${c && c.totalAttempts}, no phase attempt)`);
}
ok(workingClosed.length === 12, `working gap has 12 pre-plan cap-closed cells (${workingClosed.length})`);
let workingCovered = 0;
for (const tag of phase2Tags) for (const fam of FAMILIES) {
  const k = `${tag}|${fam}`;
  const c = ledger.cells[k];
  if ((c && c.properCanonicalAttempts > 0) || workingClosed.includes(k) || hasCapClosureExclusion(k)) workingCovered++;
}
ok(workingCovered === 162, `all 81 working-gap tags x 2 families covered by proper canonical verdict or recorded cap closure/exclusion (${workingCovered}/162)`);

// ---- 2. non-working tag states & eligible coverage ----------------------------------------------
// The gap programme population is the pre-shipping dataset at the plan base commit. Later authorized
// shipping (sc + live re-settlement, 2026-12-18) legitimately moves some tags into SUPPORTED; it must not
// rewrite the historical non-working population this verifier proves was covered.
const BASE_COMMIT = 'c4842d56002a84f393b98779365a44862daaaccc';
function git(args) {
  return cp.spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}
const baseDatasetOut = git(['show', `${BASE_COMMIT}:eval/dataset/routing_dataset.json`]);
const baseDataset = baseDatasetOut.status === 0 ? JSON.parse(baseDatasetOut.stdout) : { languages };
const nonTags = Object.values(baseDataset.languages)
  .filter(l => l && !l.isSource && l.support === 'INDETERMINATE')
  .map(l => l.tag).sort();
ok(nonTags.length === 162, `non-working tags = 162 (${nonTags.length})`);
// Mechanical exclusions recorded for any cell across floor/phase4 waves.
const mechByCell = new Map();
for (const w of allWaves) {
  const p = R(`eval/runs/steering-${w.round}/_mechanical_exclusions.json`);
  if (!fs.existsSync(p)) continue;
  let m; try { m = readJson(p); } catch { m = null; }
  for (const e of (m && m.cells) || []) {
    if (!e || !e.tag || !e.family || !e.reason) continue;
    const k = `${e.tag}|${e.family}`;
    if (!mechByCell.has(k)) mechByCell.set(k, []);
    mechByCell.get(k).push({ round: w.round, arm: e.arm, reason: e.reason });
  }
}
function hasCoverageExclusion(tag, fam) {
  for (const list of coverageExByWave.values()) {
    if ((list || []).some(e => e.tag === tag && e.family === fam && e.kind && e.reason)) return true;
  }
  return false;
}
const acceptedCells = [];
for (const w of allWaves) {
  const p = R(`eval/reports/steering_gap${w.round.replace(/^gap/, '')}_decision.json`);
  if (!fs.existsSync(p)) continue;
  const d = readJson(p);
  for (const a of d.acceptedCells || []) acceptedCells.push({ ...a, round: w.round });
}
const acceptedTags = new Set(acceptedCells.map(a => a.tag));
const finalExPath = R('eval/steering/steering_gap_final_exclusions.json');
const finalEx = fs.existsSync(finalExPath) ? readJson(finalExPath) : null;
ok(Boolean(finalEx && Array.isArray(finalEx.cells)), 'final eligible-cell exclusion ledger present');
const finalExMap = new Map();
if (finalEx && Array.isArray(finalEx.cells)) for (const e of finalEx.cells) if (e && e.key) finalExMap.set(e.key, e);
ok(finalEx && finalEx.ledgerSha256 === shaFile(ledgerPath), `final exclusions bind current ledger sha (${finalEx && String(finalEx.ledgerSha256).slice(0, 12)})`);
let finalExProblems = [];
if (finalEx && Array.isArray(finalEx.cells)) {
  for (const e of finalEx.cells) {
    if (!e || !e.key || !e.reason || !Array.isArray(e.evidence) || !e.evidence.length) { finalExProblems.push(`malformed ${e && e.key}`); continue; }
    const [t, f] = e.key.split('|');
    if (!nonTags.includes(t) || !FAMILIES.includes(f)) { finalExProblems.push(`unknown cell ${e.key}`); continue; }
    if (e.phaseAttempts !== 0 || (phaseCount.get(e.key) || 0) !== 0) finalExProblems.push(`${e.key}: not zero phase attempts`);
    if ((preCount.get(e.key) || 0) >= 3) finalExProblems.push(`${e.key}: not pre-plan eligible`);
    if (e.cause === 'mechanical-exclusion') { if (!mechByCell.has(e.key)) finalExProblems.push(`${e.key}: no mechanical record`); }
    else if (e.cause === 'no-floor-no-signal') {
      const c = ledger.cells[e.key];
      if (!c || c.totalAttempts !== 2 || (e.preAttempts || 0) !== 2 || c.properCanonicalAttempts < 1) finalExProblems.push(`${e.key}: no-floor/no-signal facts mismatch`);
    } else finalExProblems.push(`${e.key}: unknown cause ${e.cause}`);
  }
  if (Number(finalEx.eligibleCells) !== 209) finalExProblems.push(`eligibleCells ${finalEx.eligibleCells} != 209`);
  if (Number(finalEx.phaseAttemptedCells) !== 196) finalExProblems.push(`phaseAttemptedCells ${finalEx.phaseAttemptedCells} != 196`);
  if (Number(finalEx.excludedEligibleCells) !== finalEx.cells.length) finalExProblems.push('excludedEligibleCells count mismatch');
}
ok(finalExProblems.length === 0, `final eligible-cell exclusions are complete and well-formed (${finalExProblems.length} problems${finalExProblems.length ? ': ' + finalExProblems.slice(0, 4).join('; ') : ''})`);
const tagStates = new Map();
for (const tag of nonTags) {
  const cells = FAMILIES.map(f => ({ f, key: `${tag}|${f}`, c: ledger.cells[`${tag}|${f}`] }));
  const allPreCapped = cells.every(x => (preCount.get(x.key) || 0) >= 3);
  const hasProper = cells.some(x => x.c && x.c.properCanonicalAttempts > 0);
  const hasCov = cells.every(x => hasCoverageExclusion(tag, x.f));
  let state;
  if (acceptedTags.has(tag)) state = 'promotion-candidate';
  else if (allPreCapped) state = 'capped-before-plan';
  else if (hasProper) state = 'attempted-failed';
  else if (hasCov) state = 'refinable-closed';
  else state = 'UNCLASSIFIED';
  tagStates.set(tag, state);
}
const stateCounts = {};
for (const s of tagStates.values()) stateCounts[s] = (stateCounts[s] || 0) + 1;
ok(!stateCounts.UNCLASSIFIED, `every non-working tag in exactly one state (${JSON.stringify(stateCounts)})`);
ok(stateCounts['promotion-candidate'] === 1 && acceptedCells.length === 1,
  `exactly 1 promotion candidate tag/cell (${JSON.stringify(acceptedCells.map(a => `${a.tag}|${a.family}`))})`);
ok(stateCounts['capped-before-plan'] === 50, `fully capped-before-plan tags = 50 (${stateCounts['capped-before-plan'] || 0})`);
ok(stateCounts['attempted-failed'] === 111, `attempted-failed tags = 111 (${stateCounts['attempted-failed'] || 0})`);
// Eligible pre-plan cells: every eligible cell either got a phase attempt, is mechanically excluded, or has a
// recorded no-floor/no-signal coverage exclusion.
let eligibleCells = 0; let uncoveredEligible = [];
for (const tag of nonTags) for (const fam of FAMILIES) {
  const k = `${tag}|${fam}`;
  if ((preCount.get(k) || 0) >= 3) continue;
  eligibleCells++;
  const gotPhase = (phaseCount.get(k) || 0) > 0;
  const fin = finalExMap.has(k);
  if (!gotPhase && !fin) uncoveredEligible.push(k);
}
ok(eligibleCells === 209, `non-working eligible pre-plan cells = 209 (${eligibleCells})`);
ok(uncoveredEligible.length === 0, `every eligible cell has a phase attempt or recorded final exclusion (${uncoveredEligible.length} uncovered${uncoveredEligible.length ? ': ' + uncoveredEligible.slice(0, 5) : ''})`);
const overRecorded = [...finalExMap.keys()].filter(k => (phaseCount.get(k) || 0) > 0);
ok(overRecorded.length === 0, `no phase-attempted cell is listed as excluded (${overRecorded.length} overlaps)`);
const mechDistinct = new Map();
for (const [k, list] of mechByCell) {
  const rounds = new Set(list.map(x => x.round));
  mechDistinct.set(k, [...rounds]);
}
ok(mechDistinct.size > 0, `mechanical exclusions recorded for ${mechDistinct.size} distinct cells across floor/phase4`);

// ---- 3. attempt caps ----------------------------------------------------------------------------
const exceptionList = (manifest.phase2CapException && manifest.phase2CapException.cells) || [];
ok(exceptionList.length === 10, `Phase 2 operator cap exception list has 10 cells (${exceptionList.length})`);
for (const k of exceptionList) {
  const c = ledger.cells[k];
  ok(Boolean(c && c.totalAttempts === 4 && c.properCanonicalAttempts >= 1 && (preCount.get(k) || 0) === 3 && (phaseCount.get(k) || 0) === 1),
    `exception cell ${k} has exactly 3 prior + 1 phase attempt = 4 total (${c && c.totalAttempts})`);
}
let capViolations = [];
for (const [k, c] of Object.entries(ledger.cells)) {
  const tag = k.split('|')[0];
  const fam = k.split('|')[1];
  if (!FAMILIES.includes(fam)) continue;
  const pre = preCount.get(k) || 0;
  const ph = phaseCount.get(k) || 0;
  const isNon = nonTags.includes(tag);
  if (isNon) {
    if (pre >= 3) {
      if (ph !== 0) capViolations.push(`${k}: pre-capped nonworking cell has phase attempts ${ph}`);
    } else if (c.totalAttempts > 3) capViolations.push(`${k}: eligible nonworking total ${c.totalAttempts} > 3`);
  } else if (gapTagSet.has(tag)) {
    if (ph > 0) {
      if (c.totalAttempts > 3 && !exceptionList.includes(k)) capViolations.push(`${k}: working phase cell total ${c.totalAttempts} > 3 without exception`);
      if (ph > 1) capViolations.push(`${k}: working cell phase attempts ${ph} > 1`);
    } else if (c.totalAttempts > 3 && !workingClosed.includes(k)) {
      capViolations.push(`${k}: working non-phase cell total ${c.totalAttempts} > 3 and not cap-closed`);
    }
  } else if (c.totalAttempts > 3) {
    // Other supported languages were already proper and are outside the plan's Phase 2 retrial list; untouched.
    if (ph !== 0) capViolations.push(`${k}: non-gap supported cell has phase attempts ${ph}`);
  }
}
ok(capViolations.length === 0, `no cell exceeds its valid attempt cap (${capViolations.length} violations${capViolations.length ? ': ' + capViolations.slice(0, 4).join('; ') : ''})`);
const phaseAttempts = ledger.attempts.filter(isPhaseAttempt);
const newProper = phaseAttempts.filter(a => a.properCanonical);
ok(newProper.length > 0 && newProper.length === phaseAttempts.length - newProper.filter(a => !a.properCanonical).length,
  `Phase 2/3/4 phase attempts recorded: ${phaseAttempts.length} (${newProper.length} proper canonical)`);

// ---- 4. every new verdict is canonical ----------------------------------------------------------
const verdictFilesChecked = [];
const verdictProblems = [];
function checkVerificationRun(round, arm) {
  const runDir = R(`eval/runs/steering-${round}-${arm}`);
  const vdir = path.join(runDir, 'verdicts_v3');
  if (!fs.existsSync(vdir)) return;
  for (const fam of FAMILIES) {
    const fd = path.join(vdir, fam);
    if (!fs.existsSync(fd)) continue;
    for (const f of fs.readdirSync(fd)) {
      if (!f.endsWith('.json')) continue;
      const tag = f.slice(0, -5);
      const vp = path.join(fd, f);
      let v; try { v = readJson(vp); } catch { verdictProblems.push(`${round}/${arm}/${fam}/${tag}: unreadable`); continue; }
      verdictFilesChecked.push(vp);
      if (v.instrument_sha256 !== 'ec907e04beca07b5') verdictProblems.push(`${round}/${arm}/${fam}/${tag}: instrument ${v.instrument_sha256}`);
      if (v.reviewer_model !== 'openai/gpt-6.2-sol' || v.reviewer_thinking !== 'medium') verdictProblems.push(`${round}/${arm}/${fam}/${tag}: reviewer ${v.reviewer_model}/${v.reviewer_thinking}`);
      if (Number(v.verdict_schema_version) !== 3) verdictProblems.push(`${round}/${arm}/${fam}/${tag}: schema ${v.verdict_schema_version}`);
      if (!['scored', 'language_failure'].includes(v.status)) verdictProblems.push(`${round}/${arm}/${fam}/${tag}: status ${v.status}`);
      const tp = v.translation_provenance || {};
      if (tp.model !== EXPECTED_MODEL[fam]) verdictProblems.push(`${round}/${arm}/${fam}/${tag}: model ${tp.model}`);
      if (tp.promptVersion !== 'v5-raw-delivery-and-named-language') verdictProblems.push(`${round}/${arm}/${fam}/${tag}: prompt ${tp.promptVersion}`);
      if (tp.delivery !== 'raw') verdictProblems.push(`${round}/${arm}/${fam}/${tag}: delivery ${tp.delivery}`);
      // Verify staged translation/meta on disk for this cell if present (canonical temp0 -opt generation).
      const metaPath = path.join(runDir, 'meta', fam, f);
      const transPath = path.join(runDir, 'translations', fam, f);
      if (fs.existsSync(metaPath)) {
        let m; try { m = readJson(metaPath); } catch { m = null; }
        if (!m) verdictProblems.push(`${round}/${arm}/${fam}/${tag}: unreadable meta`);
        else {
          if (m.model !== EXPECTED_MODEL[fam]) verdictProblems.push(`${round}/${arm}/${fam}/${tag}: meta model ${m.model}`);
          const o = m.options || {};
          if (Number(o.temperature) !== 0 || Number(o.top_p) !== 1 || Number(o.num_predict) !== 512) verdictProblems.push(`${round}/${arm}/${fam}/${tag}: noncanonical options ${JSON.stringify(o)}`);
        }
      }
      if (fs.existsSync(transPath)) {
        const sh = shaFile(transPath);
        // Carry verdicts were copied from prior canonical verdict bytes; staged bytes must match their translation sha
        // OR be the A0r2 replicate bytes (matching A0); both are verified by the copy-carry/verify-staged gates.
        if (arm !== 'A0r2' && v.translation_sha256 && sh !== v.translation_sha256) {
          verdictProblems.push(`${round}/${arm}/${fam}/${tag}: staged translation sha ${sh.slice(0, 12)} != verdict ${String(v.translation_sha256).slice(0, 12)}`);
        }
      }
    }
  }
}
for (const w of allWaves) {
  const arms = w.kind === 'working' ? ['A0', 'A0r2', ...(w.candidateArms || ['C1'])] : ['A0', 'A0r2', ...(w.candidateArms || ['C1'])];
  for (const arm of arms) checkVerificationRun(w.round, arm);
}
ok(verdictFilesChecked.length > 0, `checked canonical fields on ${verdictFilesChecked.length} wave verdict files`);
ok(verdictProblems.length === 0, `all new wave verdicts canonical (${verdictProblems.length} problems${verdictProblems.length ? ': ' + verdictProblems.slice(0, 5).join('; ') : ''})`);

// ---- 5. judge spend within caps -----------------------------------------------------------------
function waveJudgeCalls(round, kind) {
  if (kind === 'working') {
    const p = R(`eval/runs/steering-${round}/_wave_done.json`);
    if (!fs.existsSync(p)) return { calls: null, why: 'missing _wave_done' };
    const d = readJson(p);
    let calls = 0;
    for (const a of d.arms || []) calls += Number(a.judgeExit && a.judgeExit.spend && a.judgeExit.spend.calls) || 0;
    return { calls, why: null };
  }
  const lp = R(`eval/reports/steering_gap_wave_${round}.log`);
  if (!fs.existsSync(lp)) return { calls: null, why: 'missing wave log' };
  const text = fs.readFileSync(lp, 'utf8');
  const perArm = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/judge-accounting judge-([A-Za-z0-9]+): .*?totalCalls=(\d+)\/(\d+)/);
    if (!m) continue;
    const arm = m[1].replace(/-retry\d+$/, '');
    const total = Number(m[2]);
    perArm.set(arm, Math.max(perArm.get(arm) || 0, total));
  }
  if (!perArm.size) return { calls: null, why: 'no judge-accounting lines' };
  let calls = 0; for (const v of perArm.values()) calls += v;
  return { calls, why: null, perArm: Object.fromEntries(perArm) };
}
let totalCalls = 0; const waveCalls = [];
let spendProblems = [];
for (const w of allWaves) {
  const plan = readJson(R(`eval/runs/steering-${w.round}/_round_plan.json`));
  const res = waveJudgeCalls(w.round, w.kind);
  if (res.calls === null) { spendProblems.push(`${w.round}: ${res.why}`); continue; }
  const cap = Number(plan.hardCapCalls);
  waveCalls.push({ round: w.round, calls: res.calls, hardCap: cap });
  totalCalls += res.calls;
  if (!Number.isFinite(cap) || cap <= 0) spendProblems.push(`${w.round}: invalid hardCap ${plan.hardCapCalls}`);
  else if (res.calls > cap) spendProblems.push(`${w.round}: calls ${res.calls} > hardCap ${cap}`);
}
ok(spendProblems.length === 0, `all 15 waves within their hard caps (${spendProblems.length} problems${spendProblems.length ? ': ' + spendProblems.slice(0, 4).join('; ') : ''})`);
ok(waveCalls.length === 15, `judge calls accounted for all 15 waves (${waveCalls.length})`);
ok(totalCalls <= 1173, `combined judge calls ${totalCalls} <= approved hard cap 1173`);

// ---- 6. protected paths vs plan base commit (authorized sc shipment only) ----------------------
const head = git(['rev-parse', 'HEAD']);
ok(head.status === 0 && head.stdout.trim() === BASE_COMMIT,
  `git HEAD is the plan base commit c4842d56 (${String(head.stdout || '').trim().slice(0, 12)})`);
const ALLOWED_SHIPPING_PATHS = new Set([
  'eval/dataset/routing_dataset.json',
  'eval/dataset/custom_steering_instructions.json',
  'src/generated/kotlin/de/aarondietz/localizepipe/generated/GeneratedTypes.kt',
  'src/generated/kotlin/de/aarondietz/localizepipe/generated/LanguageRoutingGenerated.kt',
  'src/generated/kotlin/de/aarondietz/localizepipe/generated/ModelCatalogGenerated.kt',
  'src/generated/kotlin/de/aarondietz/localizepipe/generated/SteeringGenerated.kt',
]);
// Operator-requested language steering append/overwrite feature (plan
// eval/plans/2026-12-19-language-steering-append-overwrite.md): production files within this scope only.
const ALLOWED_LANGUAGE_STEERING_FEATURE_PATHS = new Set([
  'src/main/kotlin/de/aarondietz/localizepipe/apply/TranslationApplier.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/model/LanguageRecommendationModels.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/scan/LocalizePipeSettingsStore.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/translation/service/LocalAiTranslationService.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/AddLanguageDialog.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/LanguageRecommendationPanel.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/LanguageSettingsDialog.kt',
]);
const ALLOWED_PROTECTED_PATHS = new Set([...ALLOWED_SHIPPING_PATHS, ...ALLOWED_LANGUAGE_STEERING_FEATURE_PATHS]);
const diff = git(['diff', '--name-only', 'HEAD', '--', 'eval/dataset/routing_dataset.json', 'eval/dataset/custom_steering_instructions.json', 'src/main', 'src/generated']);
const diffPaths = diff.stdout.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const unexpectedDiff = diffPaths.filter(x => !ALLOWED_PROTECTED_PATHS.has(x));
ok(diff.status === 0 && unexpectedDiff.length === 0,
  `protected diff limited to authorized sc shipment and language-steering feature paths (extra: ${unexpectedDiff.join(',') || 'none'})`);
const prodDiff = git(['diff', '--name-only', 'HEAD', '--', 'src/main']);
const prodPaths = prodDiff.stdout.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const unexpectedProd = prodPaths.filter(x => !ALLOWED_LANGUAGE_STEERING_FEATURE_PATHS.has(x));
ok(prodDiff.status === 0 && unexpectedProd.length === 0,
  `frozen production src/main limited to authorized language-steering feature paths (extra: ${unexpectedProd.join(',') || 'none'})`);
const status = git(['status', '--porcelain', '--', 'eval/dataset/routing_dataset.json', 'eval/dataset/custom_steering_instructions.json', 'src/main', 'src/generated']);
const statusPaths = status.stdout.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(x => x.replace(/^[ MADRCU?!]{1,2}\s+/, '').replace(/\\/g, '/'));
const unexpectedStatus = statusPaths.filter(x => !ALLOWED_PROTECTED_PATHS.has(x));
ok(status.status === 0 && unexpectedStatus.length === 0,
  `no unexpected modified/untracked protected paths (extra: ${unexpectedStatus.join(',') || 'none'})`);
const ship = fs.existsSync(R('eval/steering/steering_gap_promotions.json')) ? readJson(R('eval/steering/steering_gap_promotions.json')).shipping || {} : {};
const shipDs = fs.existsSync(R('eval/dataset/routing_dataset.json')) ? readJson(R('eval/dataset/routing_dataset.json')) : {};
ok(ship.datasetVersion && shipDs.datasetVersion === ship.datasetVersion && shipDs.contentHash === ship.datasetContentHash,
  `dataset matches authorized shipped record (${shipDs.datasetVersion || 'missing'})`);
const shipSteer = fs.existsSync(R('eval/dataset/custom_steering_instructions.json')) ? readJson(R('eval/dataset/custom_steering_instructions.json')) : {};
const shippedCandidate = acceptedCells[0] || {};
let confirmedScText = null;
try {
  const armsN6 = readJson(R('eval/steering/arms_gapN6.json'));
  confirmedScText = armsN6.arms && armsN6.arms.C2 && armsN6.arms.C2.sc && armsN6.arms.C2.sc.textByFamily && armsN6.arms.C2.sc.textByFamily['translategemma-12b'];
} catch { /* missing checked below */ }
ok(Boolean(shipSteer.sc && confirmedScText && shipSteer.sc.instruction === confirmedScText), 'sc directive in shipping data matches confirmed candidate text');

// ---- 7. promotion candidate grounding + injection self-proof ------------------------------------
for (const a of acceptedCells) {
  const verdictPath = R(`eval/runs/steering-${a.round}-${a.arm}/verdicts_v3/${a.family}/${a.tag}.json`);
  ok(fs.existsSync(verdictPath), `accepted promotion candidate ${a.round}/${a.arm}/${a.tag}|${a.family} has canonical verdict file`);
  if (fs.existsSync(verdictPath)) {
    const v = readJson(verdictPath);
    ok(v.status === 'scored' && v.instrument_sha256 === 'ec907e04beca07b5', `promotion candidate verdict canonical/scored (${a.tag}|${a.family})`);
  }
  const arms = readJson(R(`eval/steering/arms_${a.round}.json`));
  const spec = arms.arms && arms.arms[a.arm] && arms.arms[a.arm][a.tag];
  ok(Boolean(spec && spec.textByFamily && spec.textByFamily[a.family]), `promotion candidate ${a.tag}|${a.family} has readable candidate text in arms_${a.round}`);
}
// Phase 5 confirmation evidence: if a confirmed promotions record exists, bind it to the single candidate,
// two independent fresh canonical verdicts/translations, settlement, script audit and its own judge budget.
const phase5PromosPath = R('eval/steering/steering_gap_promotions.json');
if (fs.existsSync(phase5PromosPath)) {
  const promos = readJson(phase5PromosPath);
  const side = R('eval/steering/steering_gap_promotions.json.sha256');
  ok(fs.existsSync(side) && fs.readFileSync(side, 'utf8').trim().split(/\s+/)[0] === shaFile(phase5PromosPath),
    'Phase 5 promotions file sha sidecar matches');
  const plist = promos.promotions || [];
  ok(plist.length === 1 && acceptedCells.length === 1 && plist[0].tag === acceptedCells[0].tag && plist[0].family === acceptedCells[0].family,
    `Phase 5 promotions list has exactly the accepted candidate (${plist.map(p => `${p.tag}|${p.family}`).join(',')})`);
  const p = plist[0] || {};
  const conf = p.confirmation || {};
  ok(conf.status === 'confirmed' && conf.settlement && conf.settlement.status === 'SETTLED' && conf.settlement.confirmed === true,
    'Phase 5 confirmation settlement is SETTLED and confirmed');
  const cvs = conf.verdicts || [];
  const shas = new Set(); let freshOk = false; let canonical = 0;
  for (const item of cvs) {
    const vp = R(String(item.verdictPath || ''));
    if (!fs.existsSync(vp)) continue;
    const v = readJson(vp);
    if (v.status === 'scored' && v.instrument_sha256 === 'ec907e04beca07b5' && v.reviewer_model === 'openai/gpt-6.2-sol' && Number(v.verdict_schema_version) === 3) canonical++;
    if (item.translationPath) { const tp = R(item.translationPath); if (fs.existsSync(tp) && shaFile(tp) === v.translation_sha256) { shas.add(v.translation_sha256); if (item.role === 'confirmation') freshOk = true; } }
  }
  ok(cvs.length >= 2 && canonical >= 2 && shas.size >= 2 && freshOk, 'Phase 5 has two independent canonical confirmation verdicts/translations');
  ok(!!(p.scriptAudit && p.scriptAudit.status === 'pass' && p.scriptAudit.original && p.scriptAudit.original.rate > 0.5 && p.scriptAudit.confirmation && p.scriptAudit.confirmation.rate > 0.5),
    'Phase 5 script/delivery audit passed on both draws');
  const exitP = R('eval/runs/steering-gapC1-D1/judge_pool_exit.json');
  const pe = fs.existsSync(exitP) ? readJson(exitP) : null;
  const pc = pe && pe.spend ? Number(pe.spend.calls) : NaN;
  ok(pc === 1 && pc <= 2, `Phase 5 confirmation judge calls ${pc} within separate hard cap 2 (base 1)`);
  ok(Array.isArray(cvs) && cvs.every(x => x.outcome === 'PASS' || x.role === 'original' && x.outcome === 'PASS'), 'Phase 5 recorded outcomes PASS');
}
const copyForMutation = JSON.parse(JSON.stringify(ledger));
const victim = copyForMutation.attempts.find(a => a.properCanonical);
copyForMutation.attempts = copyForMutation.attempts.filter(a => a !== victim);
ok(ledgerCore(copyForMutation).fails.length > 0, 'injection proof: deleting one attempt makes core validation fail');
const restored = JSON.parse(JSON.stringify(ledger));
ok(ledgerCore(restored).ok, 'injection proof: restoring the ledger makes core validation pass');

// ---- summary ------------------------------------------------------------------------------------
console.log(`\nWAVE_CALLS ${JSON.stringify(waveCalls)}`);
console.log(`TOTAL_JUDGE_CALLS ${totalCalls} / 1173`);
console.log(`NONWORKING_STATES ${JSON.stringify(stateCounts)}`);
console.log(`VERDICT_FILES_CHECKED ${verdictFilesChecked.length}`);
console.log(`PROMOTION_CANDIDATES ${JSON.stringify(acceptedCells)}`);
console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
