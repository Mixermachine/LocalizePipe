#!/usr/bin/env node
'use strict';
/**
 * prepare_steering_gap_baselines.js — Phase 1 baseline preparation for one gap wave (0 judge calls).
 *
 * Reads eval/steering/steering_gap_round_manifest.json for the round.
 *   - carry-opt cells: find the selected translation bytes by sha256 and write them into the measure layout
 *     eval/runs/steering-<round>/A0/<family>/<tag>.json; record the source verdict to copy after staging.
 *   - regenerate/missing cells: list them by family so the baseline measure pass can generate them from the
 *     shipped directive (or empty when none). arms_<round>_base.json already carries the A0 specs.
 * Writes eval/runs/steering-<round>/_baseline_plan_runtime.json and _baseline_carry_verdicts.json.
 *
 * Usage: node eval/scripts/prepare_steering_gap_baselines.js --round=gapW1
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d = null) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const ROUND = arg('round');
if (!ROUND) { console.error('refusing: no --round'); process.exit(2); }
const MANIFEST = path.join(ROOT, 'eval', 'steering', 'steering_gap_round_manifest.json');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const CUSTOM = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const shaOfBuf = b => crypto.createHash('sha256').update(b).digest('hex');
const shaText = s => shaOfBuf(Buffer.from(String(s == null ? '' : s), 'utf8'));
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

const manifest = readJson(MANIFEST);
const wave = [...manifest.phase2.waves, ...manifest.phase3.waves].find(w => w.round === ROUND);
if (!wave) { console.error(`refusing: round ${ROUND} not in manifest`); process.exit(2); }
const dataset = readJson(DATASET);
const custom = readJson(CUSTOM);
const languages = dataset.languages;
const INVEST = { 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt' };
const supplied = tag => (custom[tag] && custom[tag].instruction ? String(custom[tag].instruction) : '');

// Locate selected translation files by tag/family, scanning only relevant directories once.
const wanted = new Map(); // "fam|tag" -> array of paths
const wantedTags = new Set(wave.activeCells.map(c => c.tag));
function scanTranslations(dir, depth = 0) {
  if (depth > 6 || !isDir(dir)) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const ent of entries) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (['meta', 'verdicts_v3', 'verdicts', 'sim_verdicts_v3', 'sim_verdicts'].includes(ent.name)) continue;
      scanTranslations(p, depth + 1);
    } else if (ent.name.endsWith('.json')) {
      const tag = ent.name.slice(0, -5);
      if (!wantedTags.has(tag)) continue;
      const parent = path.basename(path.dirname(p));
      if (parent !== 'index-translate-9b' && parent !== 'translategemma-12b') continue;
      // accept only measure-layout / staged-array trees, not meta/verdict (skipped above)
      const key = `${parent}|${tag}`;
      if (!wanted.has(key)) wanted.set(key, []);
      wanted.get(key).push(p);
    }
  }
}
scanTranslations(path.join(ROOT, 'eval', 'runs'));

function findTranslation(family, tag, wantedSha) {
  const paths = (wanted.get(`${family}|${tag}`) || []).slice().sort((a, b) => {
    const pref = p => p.includes('steering-sweep-1') ? 0 : p.includes(`${ROUND}`) ? 2 : 1;
    return pref(a) - pref(b) || a.localeCompare(b);
  });
  for (const p of paths) {
    try {
      const buf = fs.readFileSync(p);
      if (shaOfBuf(buf) === wantedSha) return { path: p, buf };
    } catch { /* ignore */ }
  }
  return null;
}

function findSourceVerdict(sourceRun, family, tag, wantedSha) {
  const run = String(sourceRun || '').replace(/^v3:/, '');
  const candidates = [
    path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3', family, `${tag}.json`),
    path.join(ROOT, 'eval', 'runs', `steering-${run}`, 'verdicts_v3', family, `${tag}.json`),
  ];
  for (const p of candidates) {
    if (!isFile(p)) continue;
    try {
      const v = readJson(p);
      if (v.translation_sha256 !== wantedSha) continue;
      if (v.instrument_sha256 !== 'ec907e04beca07b5') continue;
      if (v.reviewer_model !== 'openai/gpt-6.2-sol' || v.reviewer_thinking !== 'medium') continue;
      return p;
    } catch { /* ignore */ }
  }
  return null;
}

function rowsToMeasureLayout(parsed, meta) {
  const arr = Array.isArray(parsed) ? parsed : (parsed.rows ? Object.keys(parsed.rows).sort((a, b) => Number(a) - Number(b)).map(k => parsed.rows[k]) : null);
  if (!Array.isArray(arr) || arr.length !== 44) return null;
  const rows = {};
  for (let i = 0; i < arr.length; i++) {
    const r = arr[i];
    const raw = String(r.raw_translation || r.translation || '');
    const norm = String(r.normalized_translation || raw);
    if (!r.id || !r.source_text || !norm.trim()) return null;
    rows[i] = {
      id: r.id, source_text: r.source_text, context: r.context || '',
      raw_translation: raw, normalized_translation: norm,
      arm: 'A0', directive_sha256: meta.directive_sha256,
      carried_from: meta.carried_from || null,
      prompt_sha256: r.prompt_sha256 || null,
      delivery: 'raw',
    };
  }
  return { meta, rows };
}

const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
fs.mkdirSync(roundDir, { recursive: true });
const runtime = {
  round: ROUND, at: new Date().toISOString(),
  carryCells: [], regenCells: [], missingCells: [], byFamily: { 'index-translate-9b': [], 'translategemma-12b': [] },
  errors: [],
  carryVerdicts: {},
};
const armsBasePath = path.join(ROOT, 'eval', 'steering', `arms_${ROUND}_base.json`);
let armsBase = readJson(armsBasePath);
let armsBaseChanged = false;

for (const cell of wave.activeCells) {
  const { tag, family } = cell;
  const base = cell.baseline;
  const sel = languages[tag] && languages[tag].cells && languages[tag].cells[family] && languages[tag].cells[family].selected;
  if (base.action === 'carry' && sel && sel.v3) {
    const wantedSha = sel.v3.translationSha256;
    const found = findTranslation(family, tag, wantedSha);
    const dirSha = shaText(supplied(tag));
    const selectedDirSha = sel.v3.directiveSha256 || (supplied(tag) ? shaText(supplied(tag)) : null);
    const expectedDirSha = supplied(tag) ? shaText(supplied(tag)) : null;
    const dirOk = supplied(tag) ? selectedDirSha === expectedDirSha : (selectedDirSha === null || selectedDirSha === shaText(''));
    const verdictSource = findSourceVerdict(base.sourceRun, family, tag, wantedSha);
    if (!found) {
      runtime.errors.push({ tag, family, why: 'carry translation bytes not found by sha', wantedSha });
      runtime.byFamily[family].push(tag);
      runtime.regenCells.push({ tag, family, why: 'carry bytes missing' });
      // include in base generation arms
      if (!armsBase.arms.A0[tag]) armsBase.arms.A0[tag] = { text: supplied(tag), axis: supplied(tag) ? 'baseline' : 'baseline-none', words: supplied(tag).trim() ? supplied(tag).trim().split(/\s+/).length : 0 };
      armsBaseChanged = true;
      continue;
    }
    if (!dirOk) {
      runtime.errors.push({ tag, family, why: 'carry baseline directive sha mismatch', expectedDirSha, selectedDirSha });
    }
    let parsed;
    try { parsed = JSON.parse(found.buf.toString('utf8')); } catch { parsed = null; }
    const baselineMeta = {
      model: INVEST[family],
      axis: supplied(tag) ? 'baseline' : 'baseline-none',
      words: supplied(tag).trim() ? supplied(tag).trim().split(/\s+/).length : 0,
      directive_sha256: supplied(tag) ? shaText(supplied(tag)) : shaText(''),
      round: ROUND, arm: 'A0', promptVersion: 'v5-raw-delivery-and-named-language',
      delivery: 'raw', gpu_fallback: false,
      options: { temperature: 0, top_p: 1, num_ctx: 2048, num_predict: 512 },
      carried_from: sel.sourceRun,
    };
    const layout = parsed ? rowsToMeasureLayout(parsed, baselineMeta) : null;
    if (!layout) {
      runtime.errors.push({ tag, family, why: 'carry translation not convertible to 44-row measure layout', path: found.path });
      runtime.byFamily[family].push(tag);
      runtime.regenCells.push({ tag, family, why: 'carry layout failed' });
      if (!armsBase.arms.A0[tag]) armsBase.arms.A0[tag] = { text: supplied(tag), axis: supplied(tag) ? 'baseline' : 'baseline-none', words: supplied(tag).trim() ? supplied(tag).trim().split(/\s+/).length : 0 };
      armsBaseChanged = true;
      continue;
    }
    const outDir = path.join(roundDir, 'A0', family);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${tag}.json`), JSON.stringify(layout, null, 2) + '\n');
    runtime.carryCells.push({
      tag, family, translationSha256: wantedSha, sourceRun: sel.sourceRun,
      translationFoundAt: path.relative(ROOT, found.path),
      verdictSource: verdictSource ? path.relative(ROOT, verdictSource) : null,
      directiveShaOk: dirOk,
    });
    if (verdictSource) runtime.carryVerdicts[`${tag}|${family}`] = path.relative(ROOT, verdictSource);
    else {
      // bytes can be carried, but a baseline verdict is needed from the judge; record so judge runs for this cell
      runtime.regenCells.push({ tag, family, why: 'carry bytes found but canonical source verdict not found; judge baseline needed' });
    }
  } else {
    const why = base.reason || (base.status === 'missing' ? 'no selected baseline cell' : 'not carry-opt');
    runtime.byFamily[family].push(tag);
    runtime.regenCells.push({ tag, family, why });
    if (!armsBase.arms.A0[tag]) {
      armsBase.arms.A0[tag] = { text: supplied(tag), axis: supplied(tag) ? 'baseline' : 'baseline-none', words: supplied(tag).trim() ? supplied(tag).trim().split(/\s+/).length : 0 };
      armsBaseChanged = true;
    }
  }
}
if (armsBaseChanged) fs.writeFileSync(armsBasePath, JSON.stringify(armsBase, null, 2) + '\n');
fs.writeFileSync(path.join(roundDir, '_baseline_plan_runtime.json'), JSON.stringify(runtime, null, 2) + '\n');
fs.writeFileSync(path.join(roundDir, '_baseline_carry_verdicts.json'), JSON.stringify(runtime.carryVerdicts, null, 2) + '\n');
console.log(JSON.stringify({
  round: ROUND,
  activeCells: wave.activeCells.length,
  carryCells: runtime.carryCells.length,
  carryWithVerdict: Object.keys(runtime.carryVerdicts).length,
  regenCells: runtime.regenCells.length,
  regenTagsByFamily: {
    'index-translate-9b': [...new Set(runtime.byFamily['index-translate-9b'])].sort(),
    'translategemma-12b': [...new Set(runtime.byFamily['translategemma-12b'])].sort(),
  },
  errors: runtime.errors,
}, null, 2));
if (runtime.errors.length) process.exit(1);
