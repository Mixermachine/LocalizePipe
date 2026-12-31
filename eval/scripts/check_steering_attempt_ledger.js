#!/usr/bin/env node
'use strict';
/**
 * check_steering_attempt_ledger.js — verifies the frozen steering attempt ledger.
 *
 * Checks:
 *   1. .sha256 sidecar matches the ledger bytes
 *   2. dataset content hash / declaration hashes match the frozen plan-base source files (after authorized
 *      shipping the ledger remains historical evidence, so its inputs are read from the base commit)
 *   3. every count and population list recomputes from verdictRows and attempts
 *   4. every counted row has an attemptKey, every uncounted row does not, and attempt keys are unique
 *   5. properCanonical is true only for -opt + prompt v5 + temperature 0 + canonical instrument/reviewer/schema
 *   6. the candidate pool judgedOn/unjudgedOn flags match the attempt set
 *   7. cells cover all 270 non-source tags x 2 small families and agree with attempts
 *
 * Options: --ledger=<path> [--sidecar=<path>] [--quiet]
 * Exit 0 on pass, 1 on failure.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET_PATH = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const LADDER_PATH = path.join(ROOT, 'eval', 'steering', 'severity_ladder.json');
const INSTRUMENT_DECL = path.join(ROOT, 'eval', 'judge_instrument_declaration.json');
const CUSTOM_INSTRUCTIONS_PATH = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const SMALL_FAMILIES = ['index-translate-9b', 'translategemma-12b'];

function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const BASE_COMMIT = 'c4842d56002a84f393b98779365a44862daaaccc';
function frozenFile(rel, fallback) {
  const r = cp.spawnSync('git', ['show', `${BASE_COMMIT}:${rel}`], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  if (r.status === 0 && r.stdout && r.stdout.length) return Buffer.from(r.stdout);
  return fs.readFileSync(fallback);
}
const LEDGER_PATH = path.resolve(arg('ledger', path.join(ROOT, 'eval', 'steering', 'steering_attempt_ledger.json')));
const SIDECAR_PATH = path.resolve(arg('sidecar', LEDGER_PATH + '.sha256'));
const QUIET = process.argv.includes('--quiet');
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));

function baselineStateOf(cell) {
  if (!cell || !cell.selected) return 'not_measured';
  const sel = cell.selected;
  if (sel.v3 && sel.v3.status === 'language_failure') return 'language_failure';
  if (sel.knockout && String(sel.knockoutReason || '').includes('language_failure')) return 'language_failure';
  return 'scored';
}
function suppliedDirectiveOf(language, tag) {
  const raw = language && language.suppliedDirective;
  if (typeof raw === 'string' && raw.trim()) return { suppliedDirective: true, directiveSha256: crypto.createHash('sha256').update(raw.trim(), 'utf8').digest('hex'), directiveWords: raw.trim().split(/\s+/).filter(Boolean).length };
  if (raw && typeof raw === 'object') {
    const t = raw.instruction || raw.steering || raw.text || '';
    if (typeof t === 'string' && t.trim()) return { suppliedDirective: true, directiveSha256: crypto.createHash('sha256').update(t.trim(), 'utf8').digest('hex'), directiveWords: t.trim().split(/\s+/).filter(Boolean).length };
  }
  if (tag) {
    try {
      const custom = JSON.parse(frozenFile('eval/dataset/custom_steering_instructions.json', CUSTOM_INSTRUCTIONS_PATH).toString('utf8'));
      const c = custom && custom[tag];
      const t = typeof c === 'string' ? c : (c && (c.instruction || c.steering || c.text)) || '';
      if (typeof t === 'string' && t.trim()) return { suppliedDirective: true, directiveSha256: crypto.createHash('sha256').update(t.trim(), 'utf8').digest('hex'), directiveWords: t.trim().split(/\s+/).filter(Boolean).length };
    } catch { /* fall through */ }
  }
  return { suppliedDirective: false, directiveSha256: null, directiveWords: 0 };
}

let failed = 0; let passed = 0;
function ok(cond, msg) {
  if (cond) { passed++; if (!QUIET) console.log(`PASS  ${msg}`); }
  else { failed++; console.log(`FAIL  ${msg}`); }
}
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

function main() {
  if (!fs.existsSync(LEDGER_PATH)) { console.log(`FAIL  ledger missing: ${LEDGER_PATH}`); process.exit(1); }
  const raw = fs.readFileSync(LEDGER_PATH);
  const L = JSON.parse(raw.toString('utf8'));

  // 1. sidecar
  ok(fs.existsSync(SIDECAR_PATH), 'sidecar exists');
  if (fs.existsSync(SIDECAR_PATH)) {
    const side = fs.readFileSync(SIDECAR_PATH, 'utf8').trim().split(/\s+/)[0];
    ok(side === sha(raw), 'sidecar sha matches ledger bytes');
  }

  // 2. source hashes
  const datasetRaw = frozenFile('eval/dataset/routing_dataset.json', DATASET_PATH);
  const dataset = JSON.parse(datasetRaw.toString('utf8'));
  ok(L.inputs && L.inputs.datasetSha256 === sha(datasetRaw), 'dataset source sha matches ledger input');
  ok(L.inputs && L.inputs.datasetVersion === (dataset.datasetVersion || null), 'datasetVersion matches ledger');
  ok(L.inputs && L.inputs.datasetContentHash === (dataset.contentHash || null), 'dataset contentHash matches ledger');
  ok(L.inputs && L.inputs.ladderSha256 === sha(fs.readFileSync(LADDER_PATH)), 'severity ladder sha matches ledger');
  if (fs.existsSync(INSTRUMENT_DECL)) {
    ok(L.inputs && L.inputs.instrumentDeclarationSha256 === sha(fs.readFileSync(INSTRUMENT_DECL)), 'instrument declaration sha matches ledger');
  }
  ok(L.inputs && L.inputs.customSteeringSha256 === sha(frozenFile('eval/dataset/custom_steering_instructions.json', CUSTOM_INSTRUCTIONS_PATH)), 'custom steering sha matches ledger (base commit)');

  // 3. row / attempt reconciliation
  const rows = Array.isArray(L.verdictRows) ? L.verdictRows : [];
  const counted = rows.filter(r => r.countedForCap);
  const uncounted = rows.filter(r => !r.countedForCap);
  ok(Array.isArray(L.verdictRows) && L.counts.rows === rows.length, `counts.rows ${L.counts.rows} equals verdictRows ${rows.length}`);
  ok(L.counts.countedRows === counted.length, `counts.countedRows ${L.counts.countedRows} equals counted rows ${counted.length}`);
  ok(counted.every(r => typeof r.attemptKey === 'string' && r.attemptKey.length > 0), 'every counted row has an attemptKey');
  ok(uncounted.every(r => r.attemptKey === null || r.attemptKey === undefined), 'no uncounted row has an attemptKey');
  ok(counted.every(r => r.role === 'candidate'), 'every counted row has role candidate');
  ok(counted.every(r => r.verdict && r.verdict.valid === true), 'every counted row has a valid verdict');
  ok(uncounted.every(r => r.role !== 'candidate' || Boolean(r.excludedReason)), 'every uncounted candidate row names an excludedReason');
  // No counted legacy row may carry the shipped baseline directive (or belong to the source-language tag).
  const languagesPre = dataset.languages || {};
  const baselineShaByTag = {};
  for (const tag of Object.keys(languagesPre)) baselineShaByTag[tag] = suppliedDirectiveOf(languagesPre[tag], tag).directiveSha256;
  const countedBaselineRows = counted.filter(r => r.stream === 'legacy' && r.directiveSha && baselineShaByTag[r.tag] && r.directiveSha === baselineShaByTag[r.tag]);
  ok(countedBaselineRows.length === 0, `no counted legacy row equals its shipped baseline directive (${countedBaselineRows.length} violations)`);
  ok(counted.every(r => r.tag !== 'en'), 'no counted attempt targets the source tag en');

  const attemptMap = new Map();
  for (const r of counted) {
    if (!attemptMap.has(r.attemptKey)) attemptMap.set(r.attemptKey, []);
    attemptMap.get(r.attemptKey).push(r);
  }
  const attempts = Array.isArray(L.attempts) ? L.attempts : [];
  ok(L.counts.attempts === attemptMap.size, `counts.attempts ${L.counts.attempts} equals unique attempt keys ${attemptMap.size}`);
  ok(attempts.length === attemptMap.size, `attempts array length ${attempts.length} equals unique attempt keys ${attemptMap.size}`);
  const attemptKeys = new Set(attempts.map(a => a.attemptKey));
  ok(attemptKeys.size === attempts.length, 'attempt keys unique in attempts array');
  ok(attemptMap.size === attemptKeys.size && [...attemptMap.keys()].every(k => attemptKeys.has(k)), 'attempts array equals grouped counted rows');

  let properAttempts = 0; let legacyOnlyAttempts = 0;
  for (const a of attempts) {
    const obs = Array.isArray(a.observations) ? a.observations : [];
    const expectedProper = obs.some(o => o.properCanonical === true);
    const expectedLegacyOnly = !obs.some(o => o.stream !== 'legacy');
    if (a.properCanonical) properAttempts++;
    if (a.legacyOnly) legacyOnlyAttempts++;
    if (expectedProper !== Boolean(a.properCanonical)) {
      ok(false, `attempt ${a.attemptKey} properCanonical disagrees with observations`);
    }
    if (expectedLegacyOnly !== Boolean(a.legacyOnly)) {
      ok(false, `attempt ${a.attemptKey} legacyOnly disagrees with observations`);
    }
    for (const o of obs) {
      if (!o.properCanonical) continue;
      ok(o.model === ({ 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt', 'translategemma-27b': 'translategemma:27b', 'index-translate-35b': 'index-translate:35b-opt' }[a.family]),
        `proper attempt ${a.attemptKey} uses expected model tag`);
      ok(o.promptVersion === 'v5-raw-delivery-and-named-language', `proper attempt ${a.attemptKey} uses prompt v5`);
      ok(o.verdict && o.verdict.instrument === 'ec907e04beca07b5', `proper attempt ${a.attemptKey} uses canonical instrument`);
      ok(o.verdict && o.verdict.reviewer === 'openai/gpt-6.2-sol' && o.verdict.thinking === 'medium', `proper attempt ${a.attemptKey} uses canonical reviewer/medium`);
    }
  }
  ok(L.counts.properCanonicalAttempts === properAttempts, `counts.properCanonicalAttempts ${L.counts.properCanonicalAttempts} equals ${properAttempts}`);
  ok(L.counts.legacyOnlyAttempts === legacyOnlyAttempts, `counts.legacyOnlyAttempts ${L.counts.legacyOnlyAttempts} equals ${legacyOnlyAttempts}`);

  // Row-level properCanonical validation (uses options/temperature stored on row)
  for (const r of counted.filter(x => x.properCanonical)) {
    ok(r.model === ({ 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt', 'translategemma-27b': 'translategemma:27b', 'index-translate-35b': 'index-translate:35b-opt' }[r.family]),
      `proper row ${r.runDir}/${r.family}/${r.tag} uses expected model tag`);
    ok(r.promptVersion === 'v5-raw-delivery-and-named-language', `proper row ${r.runDir}/${r.family}/${r.tag} uses prompt v5`);
    ok(r.options && Number(r.options.temperature) === 0, `proper row ${r.runDir}/${r.family}/${r.tag} uses temperature 0`);
    ok(r.verdict.instrument === 'ec907e04beca07b5' && r.verdict.reviewer === 'openai/gpt-6.2-sol' && r.verdict.thinking === 'medium' && r.verdict.schema === 3,
      `proper row ${r.runDir}/${r.family}/${r.tag} uses canonical instrument/reviewer/schema`);
  }

  // Ignored-reason counts
  const ignored = {};
  for (const r of uncounted) { const k = r.excludedReason || r.role || 'other'; ignored[k] = (ignored[k] || 0) + 1; }
  ok(eq(Object.fromEntries(Object.entries(ignored).sort()), Object.fromEntries(Object.entries(L.counts.ignored || {}).sort())),
    'counts.ignored matches uncounted rows');

  // Legacy counts
  const expectedLegacyRoots = ['absteer', 'elevation', 'elevated', 'remediated', 'salvage', 'steered', 'steered_archive', 'iterations', 'smoke', 'remediated_backup'];
  ok(expectedLegacyRoots.every(root => L.counts.legacyByRoot && L.counts.legacyByRoot[root]), 'legacyByRoot covers every scanned legacy root');
  for (const [root, c] of Object.entries(L.counts.legacyByRoot || {})) {
    const rr = rows.filter(r => r.source === `legacy:${root}`);
    const byReason = {};
    for (const r of rr) if (!r.countedForCap) { const k = r.excludedReason || r.role || 'other'; byReason[k] = (byReason[k] || 0) + 1; }
    const exp = {
      rows: rr.length,
      valid: rr.filter(r => r.verdict && r.verdict.valid).length,
      countedForCap: rr.filter(r => r.countedForCap).length,
      controls: rr.filter(r => r.role === 'control').length,
      baseline: rr.filter(r => r.role === 'baseline').length,
      ignored: rr.filter(r => !r.countedForCap && r.role !== 'baseline' && r.role !== 'control').length,
      excludedReasons: Object.fromEntries(Object.entries(byReason).sort()),
    };
    ok(eq(Object.fromEntries(Object.entries(c).sort()), Object.fromEntries(Object.entries(exp).sort())), `legacyByRoot.${root} matches rows`);
  }

  // 4. cells and population
  const languages = dataset.languages || {};
  const nonSource = Object.keys(languages).filter(t => languages[t] && !languages[t].isSource).sort();
  const supported = nonSource.filter(t => languages[t].support === 'SUPPORTED');
  const indet = nonSource.filter(t => languages[t].support === 'INDETERMINATE');
  const cellKeysExpected = [];
  for (const t of nonSource) for (const f of SMALL_FAMILIES) cellKeysExpected.push(`${t}|${f}`);
  const cellKeysActual = Object.keys(L.cells || {}).sort();
  ok(eq(cellKeysExpected.sort(), cellKeysActual), 'cells cover all non-source tags x 2 small families');
  const cellKey = (t, f) => `${t}|${f}`;
  let cellFailures = 0;
  for (const t of nonSource) {
    for (const f of SMALL_FAMILIES) {
      const c = L.cells[cellKey(t, f)];
      const list = attempts.filter(a => a.tag === t && a.family === f);
      const lang = languages[t] || {};
      const dirInfo = suppliedDirectiveOf(lang, t);
      const cellObj = lang.cells && lang.cells[f];
      const exp = {
        tag: t, family: f, support: languages[t].support,
        totalAttempts: list.length,
        properCanonicalAttempts: list.filter(a => a.properCanonical).length,
        legacyOnlyAttempts: list.filter(a => a.legacyOnly).length,
        capped: list.length >= 3,
        eligibleForPhase3: languages[t].support === 'INDETERMINATE' && list.length < 3,
        suppliedDirective: dirInfo.suppliedDirective,
        directiveSha256: dirInfo.directiveSha256,
        directiveWords: dirInfo.directiveWords,
        baselineState: baselineStateOf(cellObj),
        baselineTier: cellObj && cellObj.selected ? (cellObj.selected.derivedTier || null) : null,
        baselineRun: cellObj && cellObj.selected ? (cellObj.selected.sourceRun || null) : null,
        attemptKeys: list.map(a => a.attemptKey).sort(),
      };
      const got = c ? { ...c, attemptKeys: (c.attemptKeys || []).slice().sort() } : null;
      if (!eq(exp, got)) {
        cellFailures++;
        if (cellFailures <= 5) console.log(`  cell mismatch ${t}|${f}`);
      }
    }
  }
  ok(cellFailures === 0, `all cell summaries agree with attempts (${cellFailures} mismatches)`);

  const working = supported.map(tag => {
    const list = SMALL_FAMILIES.flatMap(f => attempts.filter(a => a.tag === tag && a.family === f));
    return { tag, totalAttempts: list.length, properCanonicalAttempts: list.filter(a => a.properCanonical).length };
  });
  const zero = working.filter(x => x.totalAttempts === 0).map(x => x.tag).sort();
  const legacyOnly = working.filter(x => x.totalAttempts > 0 && x.properCanonicalAttempts === 0).map(x => x.tag).sort();
  const proper = working.filter(x => x.properCanonicalAttempts > 0).map(x => x.tag).sort();
  const W = L.population.working;
  ok(W.total === supported.length, `working.total ${W.total} equals dataset SUPPORTED ${supported.length}`);
  ok(eq(W.zeroJudged, zero), `working.zeroJudged matches ${zero.length} tags`);
  ok(eq(W.legacyOnly, legacyOnly), `working.legacyOnly matches ${legacyOnly.length} tags`);
  ok(eq(W.properCanonical, proper), `working.properCanonical matches ${proper.length} tags`);
  ok(eq(W.retrialForPhase2, [...zero, ...legacyOnly].sort()), 'working.retrialForPhase2 equals zeroJudged + legacyOnly');

  const nwCells = indet.flatMap(t => SMALL_FAMILIES.map(f => L.cells[cellKey(t, f)]));
  const capped = nwCells.filter(c => c.capped);
  const eligible = nwCells.filter(c => !c.capped);
  const fullyCapped = indet.filter(t => SMALL_FAMILIES.every(f => L.cells[cellKey(t, f)].capped)).sort();
  const partiallyCapped = indet.filter(t => SMALL_FAMILIES.some(f => L.cells[cellKey(t, f)].capped) && SMALL_FAMILIES.some(f => !L.cells[cellKey(t, f)].capped)).sort();
  const eligibleTags = indet.filter(t => SMALL_FAMILIES.some(f => !L.cells[cellKey(t, f)].capped)).sort();
  const zeroBoth = indet.filter(t => SMALL_FAMILIES.every(f => L.cells[cellKey(t, f)].totalAttempts === 0)).sort();
  const dist = {};
  for (const c of nwCells) dist[String(c.totalAttempts)] = (dist[String(c.totalAttempts)] || 0) + 1;
  const NW = L.population.nonWorking;
  ok(L.population.indeterminate.total === indet.length, `indeterminate.total ${L.population.indeterminate.total} equals dataset ${indet.length}`);
  ok(NW.totalTags === indet.length && NW.totalCells === nwCells.length, 'nonWorking totals match dataset');
  ok(NW.cappedCells === capped.length, `nonWorking.cappedCells ${NW.cappedCells} equals ${capped.length}`);
  ok(NW.eligibleCells === eligible.length, `nonWorking.eligibleCells ${NW.eligibleCells} equals ${eligible.length}`);
  ok(NW.cappedTags === fullyCapped.length + partiallyCapped.length, 'nonWorking.cappedTags equals fully+partially capped tags');
  ok(eq(NW.fullyCappedTags, fullyCapped), `nonWorking.fullyCappedTags matches ${fullyCapped.length}`);
  ok(eq(NW.partiallyCappedTags, partiallyCapped), `nonWorking.partiallyCappedTags matches ${partiallyCapped.length}`);
  ok(eq(NW.eligibleTags, eligibleTags), `nonWorking.eligibleTags matches ${eligibleTags.length}`);
  ok(eq(NW.zeroAttemptTagsBoth, zeroBoth), `nonWorking.zeroAttemptTagsBoth matches ${zeroBoth.length}`);
  ok(eq(Object.fromEntries(Object.entries(NW.cellsByTotalAttempts || {}).sort()), Object.fromEntries(Object.entries(dist).sort())), 'nonWorking.cellsByTotalAttempts matches cells');
  const expectedProfiles = indet.map(tag => {
    const lang = languages[tag] || {};
    const dirInfo = suppliedDirectiveOf(lang, tag);
    const states = {};
    for (const f of SMALL_FAMILIES) states[f] = baselineStateOf(lang.cells && lang.cells[f]);
    return { tag, suppliedDirective: dirInfo.suppliedDirective, directiveSha256: dirInfo.directiveSha256, directiveWords: dirInfo.directiveWords, baselineState: states, baselineStates: SMALL_FAMILIES.map(f => states[f]) };
  });
  ok(Array.isArray(NW.tagProfiles) && eq(NW.tagProfiles, expectedProfiles), 'nonWorking.tagProfiles matches dataset supplied-directive and baseline state per tag');
  const stateCounts = nwCells.reduce((acc, c) => { acc[c.baselineState] = (acc[c.baselineState] || 0) + 1; return acc; }, {});
  const reportedStateCounts = NW.tagProfiles.reduce((acc, p) => { for (const f of SMALL_FAMILIES) { const s = p.baselineState[f]; acc[s] = (acc[s] || 0) + 1; } return acc; }, {});
  ok(eq(JSON.stringify(stateCounts), JSON.stringify(reportedStateCounts)), 'cell baselineState counts equal nonWorking.tagProfiles state counts');

  // 5. candidate pool flags
  const pool = Array.isArray(L.candidatePool) ? L.candidatePool : [];
  ok(L.counts.candidatePoolEntries === pool.length, `candidatePoolEntries ${L.counts.candidatePoolEntries} equals pool length ${pool.length}`);
  let poolFailures = 0;
  for (const e of pool) {
    const fams = e.families || [];
    const judged = fams.filter(f => attemptKeys.has(`sha:${e.tag}|${f}|${e.directiveSha}`)).sort();
    const unjudged = fams.filter(f => !judged.includes(f)).sort();
    if (!eq(judged, (e.judgedOn || []).slice().sort()) || !eq(unjudged, (e.unjudgedOn || []).slice().sort())) {
      poolFailures++;
      if (poolFailures <= 5) console.log(`  pool mismatch ${e.source}/${e.tag}/${e.directiveSha.slice(0, 8)}`);
    }
  }
  ok(poolFailures === 0, `candidatePool judgedOn/unjudgedOn flags match attempts (${poolFailures} mismatches)`);
  const poolBaseline = pool.filter(e => baselineShaByTag[e.tag] && e.directiveSha === baselineShaByTag[e.tag]);
  ok(poolBaseline.length === 0, `candidatePool contains no entry equal to its own tag shipped baseline (${poolBaseline.length} violations)`);

  // 6. all row tags/families are known
  const unknownTags = [...new Set(rows.map(r => r.tag).filter(t => !languages[t]))];
  ok(unknownTags.length === 0, `every row tag exists in dataset (${unknownTags.slice(0, 5).join(',') || 'none'})`);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main();
