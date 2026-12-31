#!/usr/bin/env node
'use strict';
/**
 * check_planE_cells.js — provenance gate for the Plan E pilot (sc / ff / unr-Deva).
 *
 * The pilot's only claim is "this arm beat that arm on the same model, same rows, same options". Every part of that
 * sentence is a field, so every part is checked here rather than trusted from a log line:
 *
 *   - arm text matches the arms file byte for byte (A0 must be sha256("")) ;
 *   - 44 rows, none empty;
 *   - one model per family, matching the pinned map in measure_steering_arms.js;
 *   - identical options across ALL cells of a family (temperature 0, top_p 1, num_ctx 2048, num_predict 512);
 *   - gpu_fallback uniform within a family. A pair split across devices is not a measurement of the directive,
 *     it is a measurement of two devices, so a mixed family fails here.
 *
 * Usage: node eval/scripts/check_planE_cells.js [--rounds=planE-27b,planE-35b]
 * Exit codes: 0 = admissible, 1 = not, 2 = inputs unreadable.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const ARMS_FILE = path.join(ROOT, 'eval', 'steering', 'arms_planE.json');
const RUNS = path.join(ROOT, 'eval', 'runs');
const EXPECT_ROWS = 44;

const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};
// A round id is what --round takes; the directory the harness writes is `steering-<round>`.
const rounds = arg('rounds', 'planE-27b,planE-35b').split(',').map(s => s.trim()).filter(Boolean);

let arms, armsRaw;
try {
  armsRaw = fs.readFileSync(ARMS_FILE, 'utf8');
  arms = JSON.parse(armsRaw).arms;
} catch (e) {
  console.error(`cannot read ${ARMS_FILE}: ${e.message}`);
  process.exit(2);
}
const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
if (sha('') !== 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855') {
  console.error('sha256("") is not the well-known empty digest; refusing to validate A0 by it');
  process.exit(2);
}

const failures = [];
const cells = [];

for (const round of rounds) {
  const dir = path.join(RUNS, `steering-${round}`);
  if (!fs.existsSync(dir)) { failures.push(`${round}: no such round directory`); continue; }
  for (const armId of fs.readdirSync(dir)) {
    const armDir = path.join(dir, armId);
    if (!fs.statSync(armDir).isDirectory()) continue;
    for (const family of fs.readdirSync(armDir)) {
      const famDir = path.join(armDir, family);
      if (!fs.statSync(famDir).isDirectory()) continue;
      for (const file of fs.readdirSync(famDir)) {
        if (!file.endsWith('.json')) continue;
        const tag = file.replace(/\.json$/, '');
        const where = `${round}/${armId}/${family}/${tag}`;
        let cell;
        try { cell = JSON.parse(fs.readFileSync(path.join(famDir, file), 'utf8')); }
        catch (e) { failures.push(`${where}: unparseable (${e.message})`); continue; }
        const meta = cell.meta || {};
        const rowKeys = Object.keys(cell.rows || {});
        const spec = (arms[armId] || {})[tag];
        if (!spec) failures.push(`${where}: arm ${armId} has no text for ${tag} in the arms file`);
        else if (meta.directive_sha256 !== sha(spec.text || '')) {
          failures.push(`${where}: directive sha ${String(meta.directive_sha256).slice(0, 8)} != arms file ${sha(spec.text || '').slice(0, 8)}`);
        }
        if (rowKeys.length !== EXPECT_ROWS) failures.push(`${where}: ${rowKeys.length} rows, expected ${EXPECT_ROWS}`);
        const empty = rowKeys.filter(r => !String((cell.rows[r] || {}).normalized_translation || '').trim());
        if (empty.length) failures.push(`${where}: ${empty.length} rows with no translation (first ${empty[0]})`);
        cells.push({ where, round, armId, family, tag, meta });
      }
    }
  }
}

// Per (round, family): one model, one option set, one device.
const groups = new Map();
for (const c of cells) {
  const key = `${c.round}|${c.family}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(c);
}
const summarise = [];
for (const [key, list] of groups) {
  const models = [...new Set(list.map(c => c.meta.model))];
  const devices = [...new Set(list.map(c => Boolean(c.meta.gpu_fallback)))];
  const opts = [...new Set(list.map(c => JSON.stringify({
    temperature: (c.meta.options || {}).temperature,
    top_p: (c.meta.options || {}).top_p,
    num_ctx: (c.meta.options || {}).num_ctx,
    num_predict: (c.meta.options || {}).num_predict,
    num_gpu: (c.meta.options || {}).num_gpu,
  })))];
  const armsPresent = [...new Set(list.map(c => c.armId))].sort();
  if (models.length > 1) failures.push(`${key}: ${models.length} different models in one family (${models.join(', ')})`);
  if (devices.length > 1) failures.push(`${key}: gpu_fallback is not uniform (${devices.join(', ')}) — a pair split across devices is not a measurement of the directive`);
  if (opts.length > 1) failures.push(`${key}: options differ between cells: ${opts.join(' vs ')}`);
  const o = JSON.parse(opts[0] || '{}');
  if (o.temperature !== 0) failures.push(`${key}: temperature ${o.temperature}, the pilot requires 0`);
  const tags = [...new Set(list.map(c => c.tag))];
  for (const tag of tags) {
    const have = armsPresent.filter(a => list.some(c => c.tag === tag && c.armId === a));
    const want = Object.keys(arms).filter(a => (arms[a] || {})[tag]);
    const missing = want.filter(a => !have.includes(a));
    if (missing.length) failures.push(`${key}/${tag}: missing arm(s) ${missing.join(', ')} — every arm must exist before a pair is scored`);
  }
  summarise.push(`${key}: ${list.length} cells, ${tags.join('+')}, arms ${armsPresent.join('/')}, model ${models[0]}, gpu_fallback ${devices[0]}, opts ${opts.length === 1 ? 'identical' : 'DIFFERENT'}`);
}

for (const s of summarise) console.log(`      ${s}`);
console.log(`${cells.length} cell(s) across ${rounds.length} round(s)`);
if (failures.length) {
  for (const f of failures) console.log(`FAIL  ${f}`);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('ok    every cell matches its arm text, rows, model, options, and device within its family');
