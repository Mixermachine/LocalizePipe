#!/usr/bin/env node
'use strict';
/**
 * check_operator_decisions.js — the decisions file may not lose a decision.
 *
 * eval/steering/operator_decisions_*.json is where an operator ruling is written down. Nothing consumed it, so
 * nothing would notice an entry being deleted, blanked, or left without the words it is made of. Every decision
 * here costs somebody a measurement or a language, and a record that can vanish silently is not a record.
 *
 * What is asserted:
 *   - every decided entry has an id, a decision, and a reason of some kind (why / basis / recorded_reason);
 *   - ids are unique across all files that match the glob, and no id appears in both decided and pending;
 *   - pending entries carry `operator_words` or an explicit `question` — the two fields that make them answerable;
 *   - the specific decisions this repository depends on are still present, by id.
 *
 * Usage: node eval/scripts/check_operator_decisions.js [--list]
 * Exit codes: 0 = fine, 1 = a decision is missing or malformed, 2 = inputs unreadable.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const DIR = path.join(ROOT, 'eval', 'steering');
const LIST = process.argv.includes('--list');

// Ids the plans cite by name. If one of these disappears, the plan that cites it silently stops being true.
const REQUIRED = ['cnr-not-recovered'];

let files;
try {
  files = fs.readdirSync(DIR).filter(f => /^operator_decisions_.*\.json$/.test(f)).sort();
} catch (e) {
  console.error(`cannot read ${DIR}: ${e.message}`);
  process.exit(2);
}
if (!files.length) {
  console.error(`no operator_decisions_*.json in ${DIR}`);
  process.exit(2);
}

const failures = [];
const seenIds = new Map();
let decided = 0;
let pending = 0;

for (const file of files) {
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
  } catch (e) {
    failures.push(`${file}: unparseable (${e.message})`);
    continue;
  }
  for (const section of ['decided', 'pending']) {
    const list = doc[section];
    if (list === undefined) continue;
    if (!Array.isArray(list)) { failures.push(`${file}.${section}: not an array`); continue; }
    for (const entry of list) {
      const id = entry && entry.id;
      if (!id) { failures.push(`${file}.${section}: an entry has no id`); continue; }
      if (seenIds.has(id)) failures.push(`${id}: appears twice (${seenIds.get(id)} and ${file}.${section})`);
      else seenIds.set(id, `${file}.${section}`);

      if (section === 'decided') {
        decided++;
        if (!entry.decision) failures.push(`${id}: no decision text`);
        const reason = entry.why || entry.basis || entry.recorded_reason;
        if (!reason) failures.push(`${id}: no reason (why / basis / recorded_reason)`);
        if (entry.decision && String(entry.decision).trim().length < 15) {
          failures.push(`${id}: decision text is too short to act on`);
        }
      } else {
        pending++;
        if (!entry.operator_words && !entry.question) failures.push(`${id}: pending without operator_words or question`);
      }
      if (LIST) console.log(`${section.padEnd(7)} ${String(id).padEnd(28)} ${String(entry.decision || entry.question || '').slice(0, 90)}`);
    }
  }
}

for (const id of REQUIRED) {
  if (!seenIds.has(id)) failures.push(`${id}: a decision this repository's plans cite by name is missing`);
}

console.log(`${files.length} file(s): ${decided} decided, ${pending} pending`);
if (failures.length) {
  for (const f of failures) console.log(`FAIL  ${f}`);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('ok    every decision has an id, a text and a reason, and none has been lost');
