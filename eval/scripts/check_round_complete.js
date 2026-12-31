#!/usr/bin/env node
'use strict';
/**
 * Refuse to judge a round that is not completely staged.
 *
 * Two reviewers of the C2 plan found the same silent failure: `stage_steering_arm_runs.js` refuses cells that exist and
 * are short, but it never notices a tag that was never written, and both launchers ended on `echo`, so a partial round
 * produced `exit 0` and a table that looked finished. This gate compares the staged cell count with the round's own arm
 * file, and with the expected per-side count, before any judge call is spent.
 *
 *   node eval/scripts/check_round_complete.js --round=planC2 --arms=A0,S1 --expect=84
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const argOf = (n, d) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const ROUND = argOf('round');
const ARMS = argOf('arms', 'A0,S1').split(',').map(s => s.trim()).filter(Boolean);
const EXPECT = Number(argOf('expect', '0')) || null;
const FAMILY = argOf('family', 'translategemma-12b');
// A round may share one arms file across several launches (planE measures 27b and 35b from arms_planE.json), so the
// file is nameable instead of being derived from the round id. The default keeps every existing invocation working.
const ARMS_FILE = argOf('arms-file', `arms_${ROUND}.json`);
// One arms file may cover several launches (planE measures 27b and 35b from arms_planE.json), so a launch declares the
// tags it actually measured instead of the gate demanding the whole file. Duplicating the file per family would put two
// copies of the same text one edit away from disagreeing with each other.
const TAGS = argOf('tags', '').split(',').map(s => s.trim()).filter(Boolean);
if (!ROUND) { console.error('no --round'); process.exit(2); }

const armsDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'steering', ARMS_FILE), 'utf8'));
// A tag that cannot be generated at all must be DECLARED, not silently missing (rule 25). The declaration lives in the
// round's own _coverage_exclusions.json, and the gate subtracts exactly those (tag, arm) pairs from what it demands.
const exclusionsPath = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_coverage_exclusions.json');
const exclusions = fs.existsSync(exclusionsPath) ? (JSON.parse(fs.readFileSync(exclusionsPath, 'utf8')).exclusions || []) : [];
// Only exclusions for THIS family may excuse a cell. A round declares the other three families as deferrals for every
// tag; treating those as arm exclusions marked all 123 tags as excused and the gate reported "arm S1 has no tags".
const familyExclusions = exclusions.filter(e => !e.family || e.family === FAMILY);
const excludedFor = arm => new Set(familyExclusions.filter(e => e.arm === arm || e.arm === 'both').map(e => e.tag));
const problems = [];
const mechPath = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, '_mechanical_exclusions.json');
const mechCells = fs.existsSync(mechPath) ? ((JSON.parse(fs.readFileSync(mechPath, 'utf8')).cells) || []) : [];
if (exclusions.length) console.log(`declared exclusions in round ${ROUND}: ${exclusions.map(e => e.tag + '/' + e.arm).join(', ')}`);
let total = 0;
for (const arm of ARMS) {
  const excluded = excludedFor(arm);
  const allTags = Object.keys((armsDoc.arms || {})[arm] || {}).filter(t => !TAGS.length || TAGS.includes(t));
  const mechForArm = new Set(mechCells.filter(e => e && e.arm === arm && e.family === FAMILY).map(e => e.tag));
  const tags = allTags.filter(t => !excluded.has(t) && !mechForArm.has(t));
  if (!tags.length) { problems.push(`arm ${arm} has no tags in ${ARMS_FILE}`); continue; }
  if (excluded.size) console.log(`${arm}: ${excluded.size} declared exclusion(s) not required: ${[...excluded].join(',')}`);
  if (mechForArm.size) console.log(`${arm}: ${mechForArm.size} mechanical exclusion(s) not required: ${[...mechForArm].join(',')}`);
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`, 'translations', FAMILY);
  const have = new Set(fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '')) : []);
  const missing = tags.filter(t => !have.has(t));
  // A cell that exists but is short, and a cell whose meta was never written, both passed the first version of this
  // gate: it only listed the directory. A reviewer refused it for that. Stage writes translations first, then meta, so a
  // crash between the two would otherwise be judged with translation_provenance: null.
  const short = [], noMeta = [];
  for (const t of tags) {
    if (!have.has(t)) continue;
    let rows = null;
    try { const v = JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), 'utf8')); rows = Array.isArray(v) ? v.length : (Array.isArray(v.rows) ? v.rows.length : null); } catch { rows = -1; }
    if (rows !== 44) short.push(`${t}:${rows === -1 ? 'unparseable' : rows + ' rows'}`);
    const metaPath = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`, 'meta', FAMILY, `${t}.json`);
    if (!fs.existsSync(metaPath)) noMeta.push(t);
  }
  if (short.length) problems.push(`${arm} has ${short.length} cell(s) that are not 44 rows: ${short.slice(0, 5).join(', ')}`);
  if (noMeta.length) problems.push(`${arm} has no meta for ${noMeta.length}: ${noMeta.slice(0, 6).join(',')}`);
  console.log(`${arm}: ${have.size}/${tags.length} staged${missing.length ? ' - missing ' + missing.join(',') : ''}${short.length ? ' - short ' + short.join(',') : ''}${noMeta.length ? ' - no meta ' + noMeta.join(',') : ''}`);
  total += have.size;
  if (missing.length) problems.push(`${arm} missing ${missing.length}: ${missing.slice(0, 6).join(',')}${missing.length > 6 ? '…' : ''}`);
}
// The gate counts what is ON DISK. It used to subtract declared exclusions, which conflated two different things: a cell
// that was never generated (a staging gap) and a cell that was generated but cannot be scored (a judge refusal). Only the
// first belongs here, so the caller now states the per-arm count it expects and the gate checks exactly that.
if (EXPECT && total !== EXPECT * ARMS.length) problems.push(`staged ${total} cells, expected ${EXPECT * ARMS.length} (${EXPECT} per arm)`);

// The reviewer's "same bug one layer up": every gate above compares a round with its own arms file. Nothing compared the
// UNION of rounds with the shipped dataset, so a directive added after the arms files were generated would be covered by
// no round while every gate passed. This check is the one that would have caught the five missing tags on its own.
if (process.argv.includes('--union')) {
  const rounds = (argOf('rounds', 'planC,planC2,planC2b') || '').split(',').filter(Boolean);
  const shipped = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'), 'utf8')));
  const union = new Set();
  for (const r of rounds) {
    const f = path.join(ROOT, 'eval', 'steering', `arms_${r}.json`);
    if (!fs.existsSync(f)) { problems.push(`round ${r} has no arms file`); continue; }
    for (const t of Object.keys((JSON.parse(fs.readFileSync(f, 'utf8')).arms || {}).A0 || {})) union.add(t);
  }
  const uncovered = shipped.filter(t => !union.has(t));
  console.log(`union of ${rounds.join('+')}: ${union.size} tags; shipped ${shipped.length}; uncovered ${uncovered.length}`);
  if (uncovered.length) problems.push(`no round covers ${uncovered.length} shipped tag(s): ${uncovered.slice(0, 10).join(',')}`);
}
if (problems.length) {
  console.error(`round ${ROUND} is NOT complete - refusing to judge:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(3);
}
console.log(`round ${ROUND} complete: ${total} cells across ${ARMS.join('+')}`);
