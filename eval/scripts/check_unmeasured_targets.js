#!/usr/bin/env node
'use strict';
/**
 * check_unmeasured_targets.js — keeps eval/steering/unmeasured_targets.json true.
 *
 * Some targets in the routing dataset have never been measured on any family. They are not failing languages:
 * they have no score at all. The failure this gate exists to catch is the SILENT one — a target that is simply
 * absent, later read as "measured and found bad" by anyone who does not check. So the record must be:
 *
 *   - complete: every never-measured target is in it, with a cause;
 *   - honest: every entry still has zero measured families. Once a tag is measured, the entry must go, because a
 *     record that outlives its truth is worse than no record;
 *   - well-formed: the entry's parent and script match the tag it claims to describe.
 *
 * Usage:
 *   node eval/scripts/check_unmeasured_targets.js
 *   node eval/scripts/check_unmeasured_targets.js --list
 *
 * Exit codes: 0 = the record matches reality, 1 = it does not, 2 = inputs unreadable.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const STEERING = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const RECORD = path.join(ROOT, 'eval', 'steering', 'unmeasured_targets.json');

const ARGS = new Set(process.argv.slice(2));
const LIST = ARGS.has('--list');

function readJson(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`cannot read ${what} at ${file}: ${e.message}`);
    process.exit(2);
  }
}

const dataset = readJson(DATASET, 'routing dataset');
const steering = readJson(STEERING, 'steering instructions');
const record = readJson(RECORD, 'unmeasured-targets record');

const languages = dataset.languages || {};
const directiveTags = new Set(Object.keys(steering));

// What the dataset actually says today. "Measured" means a selected cell on any family: a ledger entry without a
// selected cell records an attempt, not a measurement.
const measuredFamilies = l => Object.values(l.cells || {}).filter(c => c && c.selected).length;
const actual = new Set();
for (const [tag, l] of Object.entries(languages)) {
  if (l.isSource) continue;
  if (directiveTags.has(tag)) continue;
  if (measuredFamilies(l) === 0) actual.add(tag);
}

const failures = [];
const entries = Array.isArray(record.entries) ? record.entries : [];
if (!entries.length) failures.push('the record has no entries');

const seen = new Set();
for (const e of entries) {
  const where = `entry ${e && e.tag ? e.tag : '(no tag)'}`;
  if (!e || !e.tag) { failures.push(`${where}: no tag`); continue; }
  if (seen.has(e.tag)) failures.push(`${where}: listed twice`);
  seen.add(e.tag);

  if (!languages[e.tag]) { failures.push(`${where}: not in the dataset`); continue; }
  const got = measuredFamilies(languages[e.tag]);
  if (got !== 0) {
    failures.push(`${where}: recorded as never measured but now has ${got} measured famil${got === 1 ? 'y' : 'ies'} — remove the entry, the record may not outlive its truth`);
  }
  const [parent, script] = e.tag.split('-');
  if (e.parent !== parent) failures.push(`${where}: parent '${e.parent}' != '${parent}'`);
  if (script && e.script !== script) failures.push(`${where}: script '${e.script}' != '${script}'`);
  // A plain language tag can be never-measured too (sc: every canonical cell INDETERMINATE). The record covers it;
  // `script` is null then, not missing.
  if (!e.cause) failures.push(`${where}: no cause`);
}

for (const tag of actual) {
  if (!seen.has(tag)) failures.push(`${tag}: never measured but NOT in the record — a silent gap`);
}
for (const tag of seen) {
  if (!actual.has(tag)) failures.push(`${tag}: in the record but not in the never-measured set`);
}

if (LIST) {
  for (const e of entries) console.log(`${String(e.tag).padEnd(12)} ${String(e.parent).padEnd(6)} ${String(e.script).padEnd(5)} ${e.cause}`);
}

console.log(`never-measured targets: dataset ${actual.size}, record ${entries.length}, decision '${record.decision || '(none)'}'`);
if (failures.length) {
  for (const f of failures) console.log(`FAIL  ${f}`);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('ok    the record matches the dataset: every never-measured target is recorded with a cause, and none has been measured since');
