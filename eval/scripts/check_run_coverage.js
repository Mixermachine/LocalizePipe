#!/usr/bin/env node
/**
 * check_run_coverage.js — did the workers actually cover the corpus?
 *
 * A worker reports success over the work it did. With two fronts that is not the same thing as a
 * complete corpus: stop a worker and the other still exits 0 while half the queue was never touched.
 * This compares the run directory against the dataset's own cell universe, so a gap is a failure
 * rather than a footnote.
 *
 * It also checks the two things that silently invalidate a corpus: a different temperature and a
 * different prompt version. Both are recorded per cell, so both are checkable.
 *
 * Usage: node eval/scripts/check_run_coverage.js --run=regen-2026-12-01 [--temperature=0]
 */

const fs = require('fs');
const path = require('path');
const { PROMPT_VERSION } = require('./lib/translate_prompt');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };

const WORKERS_FILE = path.join(ROOT, 'eval', 'workers.json');
const workers = fs.existsSync(WORKERS_FILE) ? JSON.parse(fs.readFileSync(WORKERS_FILE, 'utf8')) : {};

const RUN_ID = arg('run', workers.run || 'regen-2026-12-01');
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN_ID);
const TRANS = path.join(RUN_ROOT, 'translations');
const META = path.join(RUN_ROOT, 'meta');
const CORPUS = path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');

const expectedTemp = arg('temperature', workers.temperature != null ? String(workers.temperature) : null);
const tempWanted = expectedTemp === null ? null : Number(expectedTemp);

const corpus = JSON.parse(fs.readFileSync(CORPUS, 'utf8'));
const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));

// The family set comes from the dataset, not from a literal list here: a renamed or added family must
// change the denominator, not silently vanish from it.
const families = new Set();
for (const lang of Object.values(ds.languages)) {
  for (const f of Object.keys(lang.cells || {})) families.add(f);
}

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }

function stateOf(family, tag) {
  const arr = readJson(path.join(TRANS, family, `${tag}.json`));
  const meta = readJson(path.join(META, family, `${tag}.json`));
  if (!arr || !meta) return { state: 'missing' };
  const rowsOk = Array.isArray(arr) && arr.length === corpus.length
    && arr.every((t, i) => t && t.id === corpus[i].id
      && t.source_text === corpus[i].text
      && String(t.normalized_translation || '').trim());
  if (!rowsOk) return { state: 'partial', meta };
  if (meta.promptVersion !== PROMPT_VERSION) return { state: `stale-prompt(${meta.promptVersion})`, meta };
  if (tempWanted !== null) {
    // options: null is UNPROVEN, not a pass (same rule as runState.cellState).
    if (!meta.options || typeof meta.options.temperature !== 'number') return { state: 'temperature-unrecorded', meta };
    if (Number(meta.options.temperature) !== tempWanted) return { state: `wrong-temperature(${meta.options.temperature})`, meta };
  }
  return { state: 'complete', meta };
}

// A blocked pair is not translated, not passed and not failed. Coverage therefore has two different answers, and
// saying only one of them would be a lie in one direction or the other.
const blocklistLib = require('./lib/translation_blocklist');
let blocklist = null;
try { blocklist = blocklistLib.load(arg('blocklist', blocklistLib.DEFAULT_FILE)); } catch (e) {
  console.error(`blocklist unreadable: ${e.message}`);
  process.exit(2);
}

const rows = [];
let expectedTotal = 0, completeTotal = 0, problemTotal = 0, blockedTotal = 0, blockedComplete = 0;
const byWorker = {};
const byTag = {};
const blockedPending = [];

for (const family of [...families].sort()) {
  let expected = 0, complete = 0;
  const problems = [];
  for (const [tag, lang] of Object.entries(ds.languages)) {
    if (lang.isSource) continue;
    if (!lang.cells || !lang.cells[family]) continue;
    expected++;
    const { state, meta } = stateOf(family, tag);
    if (state !== 'complete' && blocklist.classify(family, tag) === 'blocked') {
      blockedTotal++;
      blockedPending.push(`${family} x ${tag}`);
      continue;
    }
    if (state === 'complete') {
      complete++;
      const w = meta?.worker || 'single';
      byWorker[w] = (byWorker[w] || 0) + 1;
      const m = meta?.model || '?';
      byTag[m] = (byTag[m] || 0) + 1;
    } else if (state !== 'missing') {
      problems.push(`${tag}: ${state}`);
    }
  }
  expectedTotal += expected;
  completeTotal += complete;
  problemTotal += problems.length;
  rows.push({ family, expected, complete, problems });
}

// A zero denominator would otherwise print "COMPLETE" over an empty corpus.
const nonSource = Object.values(ds.languages).filter(l => !l.isSource).length;
const implied = nonSource * families.size;
if (!expectedTotal || expectedTotal !== implied) {
  console.error(`cell universe mismatch: dataset implies ${implied} cells (${nonSource} languages x ${families.size} families) but the scan counted ${expectedTotal}`);
  process.exit(1);
}

for (const r of rows) {
  const missing = r.expected - r.complete;
  console.log(`${r.family.padEnd(20)} ${String(r.complete).padStart(3)}/${String(r.expected).padEnd(3)} complete   missing=${missing}${r.problems.length ? `   problems=${r.problems.length}` : ''}`);
  for (const p of r.problems.slice(0, 5)) console.log(`    ${p}`);
  if (r.problems.length > 5) console.log(`    ... ${r.problems.length - 5} more`);
}

console.log('');
const unblocked = expectedTotal - blockedTotal;
console.log(`TOTAL ${completeTotal}/${expectedTotal} (${(completeTotal / expectedTotal * 100).toFixed(1)}%)`);
if (blockedTotal) {
  const schedulingPct = unblocked ? (completeTotal / unblocked * 100) : 100;
  console.log(`scientific coverage:   ${completeTotal}/${expectedTotal} (blocked cells stay incomplete on purpose)`);
  console.log(`scheduling coverage:   ${completeTotal}/${unblocked} of unblocked cells (${schedulingPct.toFixed(1)}%)`);
  console.log(`blocked by policy:     ${blockedTotal} cell(s) — ${blockedPending.slice(0, 6).join(', ')}${blockedPending.length > 6 ? `, +${blockedPending.length - 6}` : ''}`);
}
console.log(`by worker: ${Object.entries(byWorker).map(([w, n]) => `${w}=${n}`).join(', ') || 'none'}`);
console.log(`by model tag: ${Object.entries(byTag).map(([m, n]) => `${m}=${n}`).join(', ') || 'none'}`);
console.log(`prompt version expected: ${PROMPT_VERSION}${tempWanted !== null ? `   temperature expected: ${tempWanted}` : ''}`);

if (blockedTotal && completeTotal + blockedTotal >= expectedTotal) {
  // Printing a bare COMPLETE here would claim a corpus that was deliberately not attempted.
  console.log(`\nSCHEDULING COMPLETE — every unblocked cell is present.`);
  console.log(`CORPUS INCOMPLETE — ${blockedTotal} cell(s) intentionally blocked by policy; scientific coverage stays ${completeTotal}/${expectedTotal}.`);
  process.exit(problemTotal ? 1 : 0);
}
if (completeTotal < expectedTotal) {
  console.log(`\nINCOMPLETE — ${expectedTotal - completeTotal} cell(s) not translated${problemTotal ? `, ${problemTotal} with a problem` : ''}.`);
  process.exit(1);
}
if (problemTotal) {
  console.log(`\nPROBLEMS — every cell is present but ${problemTotal} carry a different prompt or temperature.`);
  process.exit(1);
}
console.log('\nCOMPLETE — every cell in the dataset has a translation under the current prompt and temperature.');
