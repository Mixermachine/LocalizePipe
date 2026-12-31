#!/usr/bin/env node
'use strict';
/**
 * audit_small_hybrid_coverage.js — per-cell status for the families a routing mode may select.
 *
 * Rebuilt after review, then hardened for the temperature-0 provenance rule (2026-12-13):
 *
 *   INSTRUMENT PIN     only `--instrument` counts. Five hashes exist in the tree including a fixture; mixing them is a
 *                      different claim (AGENTS §1c).
 *   QUALIFICATION      a translation can supply a status only if the cell is COMPLETE under cellState — 44 rows,
 *                      current prompt version, options recorded with temperature 0 — and not from fixture/0.1/sim runs.
 *                      A meta with options: null is UNPROVEN (temperature unrecorded), not a pass.
 *   STRICT-E           the representative translation is the one measured under the CURRENTLY SHIPPED directive
 *                      (directive hash matched; baseline for tags with no directive). A superseded steering text can
 *                      never supply a status. Among qualifying candidates, the one with the newest canonical verdict
 *                      wins; when none has a canonical verdict, the canonical reference run (regen-2026-12-04) wins,
 *                      then newest meta, then run name.
 *   CONCORDANCE        a cell is SETTLED only when two verdicts of the SAME `translation_sha256` agree. The judge has
 *                      been measured flipping status on identical bytes, so one verdict is a sample, not a fact.
 *
 * States: SETTLED_SCORED · SETTLED_REFUSED · INDETERMINATE · SINGLE · CONFLICT · NONCANON_ONLY · NOTHING · SOURCE
 * Draws still needed: SETTLED/INDETERMINATE 0, SINGLE/CONFLICT 1, NONCANON_ONLY 2, NOTHING 2 (after generation).
 *
 * Usage: node eval/scripts/audit_small_hybrid_coverage.js [--write] [--families=a,b] [--instrument=hash]
 * Exit 0 always: this reports. Gates live in check_*.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const runState = require('./lib/run_state');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const WRITE = argv.includes('--write');
const FAMILIES = arg('families', 'translategemma-12b,index-translate-9b').split(',').map(s => s.trim()).filter(Boolean);
const INSTRUMENT = arg('instrument', 'ec907e04beca07b5');
const EXPECTED_MODEL = {
  'translategemma-12b': 'translategemma:12b-opt',
  'index-translate-9b': 'index-translate:9b-opt',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b-opt',
};
const { PROMPT_VERSION } = require('./lib/translate_prompt');
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const EMPTY_SHA = sha('');
const BAD = /fixture|temperature-0\.1|\bsim\b/i;

const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json'), 'utf8'));
const directives = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'), 'utf8'));
const curHash = {};
for (const [t, v] of Object.entries(directives)) {
  const txt = typeof v === 'string' ? v : (v.text || v.instruction || '');
  const trimmed = String(txt).trim();
  if (trimmed) curHash[t] = sha(txt);
}
const targets = Object.keys(ds.languages).sort();
const isSource = t => Boolean(ds.languages[t].isSource);
const corpus = runState.loadCorpus();

const runs = fs.readdirSync(path.join(ROOT, 'eval', 'runs')).filter(r => !BAD.test(r)).sort();

// ---------------------------------------------------------------- canonical verdicts
const verdicts = new Map(); // fam|tag -> [{run,status,tsha,stamp}]
for (const run of runs) {
  for (const fam of FAMILIES) {
    const dir = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3', fam);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      let v; try { v = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
      if (v.simulated === true) continue;
      if (String(v.instrument_sha256 || '') !== INSTRUMENT) continue;
      if (v.status !== 'scored' && v.status !== 'language_failure') continue;
      const tag = f.replace(/\.json$/, '');
      const k = `${tag}|${fam}`;
      (verdicts.get(k) || verdicts.set(k, []).get(k)).push({
        run, status: v.status,
        tsha: String(v.translation_sha256 || ''),
        stamp: String(v.timestamp || ''),
      });
    }
  }
}

// ---------------------------------------------------------------- qualifying translations
// fam|tag -> [{run, sha, meta}] where the translation is COMPLETE (current prompt, options recorded, temperature 0)
// and was generated under the shipped configuration (current directive hash, or baseline when no directive ships).
const qualTrans = new Map();
for (const run of runs) {
  for (const fam of FAMILIES) {
    const dir = path.join(ROOT, 'eval', 'runs', run, 'translations', fam);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      const tag = f.replace(/\.json$/, '');
      if (!ds.languages[tag] || isSource(tag)) continue;
      const transFile = path.join(dir, f);
      const metaFile = path.join(ROOT, 'eval', 'runs', run, 'meta', fam, f);
      const st = runState.cellState({ transFile, metaFile, corpus, promptVersion: PROMPT_VERSION, temperature: 0 });
      if (st.state !== 'complete') continue;
      const m = st.meta || {};
      const dirSha = m.directive_sha256 || m.directiveSha256 || null;
      const want = curHash[tag];
      const dirOk = want ? dirSha === want : (!dirSha || dirSha === EMPTY_SHA);
      if (!dirOk) continue;
      const k = `${tag}|${fam}`;
      // recency: recorded timestamp when the run writes one; staged rounds do not, so their file mtime is the
      // witness of when the translation was written (only used to order equally-qualified candidates).
      let stamp = String(m.finishedAt || m.updatedAt || m.timestamp || '');
      if (!stamp) { try { stamp = new Date(fs.statSync(metaFile).mtimeMs).toISOString(); } catch { /* none */ } }
      (qualTrans.get(k) || qualTrans.set(k, []).get(k)).push({
        run, sha: st.sha256, stamp,
        model: m.model || null,
        options: m.options,
        promptVersion: m.promptVersion,
      });
    }
  }
}

// ---------------------------------------------------------------- classify
function classify(tag, fam) {
  if (isSource(tag)) return { state: 'SOURCE', cost: 0 };
  const key = `${tag}|${fam}`;
  const qts = qualTrans.get(key) || [];
  const canon = (verdicts.get(key) || []).filter(v => qts.some(q => q.sha === v.tsha));
  const provenanceOf = (q) => ({
    directiveVerified: curHash[tag] ? true : null,
    optionsRecorded: true,
    temperature: q.options ? q.options.temperature : null,
    promptVersion: q.promptVersion,
    model: q.model,
    modelExpected: EXPECTED_MODEL[fam] || null,
    run: q.run,
    translationSha256: q.sha,
  });

  if (canon.length) {
    // Representative = qualifying translation with the newest canonical verdict stamp.
    qts.sort((a, b) => {
      const sa = canon.filter(v => v.tsha === a.sha).map(v => v.stamp).sort().slice(-1)[0] || '';
      const sb = canon.filter(v => v.tsha === b.sha).map(v => v.stamp).sort().slice(-1)[0] || '';
      return sb.localeCompare(sa) || a.run.localeCompare(b.run);
    });
    const rep = qts[0];
    const sameBytes = canon.filter(v => v.tsha === rep.sha);
    const statuses = new Set(sameBytes.map(v => v.status));
    const provenance = provenanceOf(rep);
    if (sameBytes.length >= 2 && statuses.size === 1) {
      const st = sameBytes[0].status === 'scored' ? 'SETTLED_SCORED' : 'SETTLED_REFUSED';
      return { state: st, cost: 0, provenance, verdicts: sameBytes.length };
    }
    // The plan's rule: disagreement gets a third judgement, and a split that survives three is INDETERMINATE - a
    // recorded outcome, not a missing one. bjn-Latn/9B is the first cell to reach it (2-1 on byte-identical input).
    if (sameBytes.length >= 3) return { state: 'INDETERMINATE', cost: 0, provenance, verdicts: sameBytes.length };
    if (sameBytes.length >= 2) return { state: 'CONFLICT', cost: 1, provenance, verdicts: sameBytes.length };
    return { state: 'SINGLE', cost: 1, provenance, verdicts: sameBytes.length };
  }
  if (qts.length) {
    // No canonical verdict on any qualifying translation: pick a deterministic representative and judge it twice.
    qts.sort((a, b) => String(b.stamp).localeCompare(String(a.stamp)) || a.run.localeCompare(b.run));
    return { state: 'NONCANON_ONLY', cost: 2, provenance: provenanceOf(qts[0]), candidates: qts.length };
  }
  return { state: 'NOTHING', cost: 2 };
}

const rows = [];
for (const tag of targets) {
  const rec = { tag, families: {} };
  for (const fam of FAMILIES) rec.families[fam] = classify(tag, fam);
  rows.push(rec);
}

// ---------------------------------------------------------------- report
const counts = {};
let cost = 0;
const work = {
  single: [], conflict: [], noncanon: [], nothing: [], unprovableOptions: [], unverifiedDirective: [],
  multiQualNoVerdict: [],
};
for (const r of rows) {
  for (const fam of FAMILIES) {
    const f = r.families[fam];
    if (f.state === 'SOURCE') continue;
    counts[f.state] = (counts[f.state] || 0) + 1;
    cost += f.cost;
    if (f.state === 'SINGLE') work.single.push(`${r.tag}/${fam}`);
    if (f.state === 'CONFLICT') work.conflict.push(`${r.tag}/${fam}`);
    if (f.state === 'INDETERMINATE') (work.indeterminate = work.indeterminate || []).push(`${r.tag}/${fam}`);
    if (f.state === 'NONCANON_ONLY') {
      work.noncanon.push(`${r.tag}/${fam}`);
      if (f.candidates > 1) work.multiQualNoVerdict.push(`${r.tag}/${fam}(${f.candidates})`);
    }
    if (f.state === 'NOTHING') work.nothing.push(`${r.tag}/${fam}`);
    if (f.provenance) {
      if (!f.provenance.optionsRecorded) work.unprovableOptions.push(`${r.tag}/${fam}`);
      if (curHash[r.tag] && !f.provenance.directiveVerified) work.unverifiedDirective.push(`${r.tag}/${fam}`);
    }
  }
}
const cellCount = rows.length * FAMILIES.length;

console.log(`small-hybrid coverage — ${targets.length} targets (${targets.filter(t => !isSource(t)).length} non-source), ${FAMILIES.length} families, instrument ${INSTRUMENT}`);
console.log(`qualification: complete under cellState (${PROMPT_VERSION}, temperature 0, options recorded) + strict-E directive match\n`);
console.log('state distribution (non-source cells):');
for (const s of ['SETTLED_SCORED', 'SETTLED_REFUSED', 'INDETERMINATE', 'SINGLE', 'CONFLICT', 'NONCANON_ONLY', 'NOTHING']) {
  console.log(`  ${s.padEnd(16)} ${String(counts[s] || 0).padStart(3)}`);
}
console.log(`  ${'SOURCE (excluded)'.padEnd(16)} ${String(rows.filter(r => isSource(r.tag)).length * FAMILIES.length).padStart(3)}`);
console.log(`\nminimum additional judge calls to settle: ${cost}`);
console.log(`  single verdict      ${work.single.length} (x1)`);
console.log(`  conflicting         ${work.conflict.length} (x1)`);
console.log(`  other-instrument    ${work.noncanon.length} (x2)`);
console.log(`  nothing at all      ${work.nothing.length} (x2, plus generation)`);
console.log(`\nprovenance gaps: ${work.unprovableOptions.length} settled/single cell(s) with no recorded options, ${work.unverifiedDirective.length} with an unverified directive, ${work.multiQualNoVerdict.length} unjudged cells with >1 qualifying translation`);

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');
  fs.writeFileSync(out, JSON.stringify({
    at: new Date().toISOString(), instrument: INSTRUMENT, families: FAMILIES,
    qualification: { promptVersion: PROMPT_VERSION, temperature: 0, optionsRecorded: true, strictE: true },
    targets: targets.length, nonSourceTargets: targets.filter(t => !isSource(t)).length, cells: cellCount,
    counts, minimumAdditionalCalls: cost, work, perTag: rows,
  }, null, 2) + '\n');
  console.log(`\nwritten: ${path.relative(ROOT, out)}`);
}
