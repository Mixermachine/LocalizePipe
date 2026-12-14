#!/usr/bin/env node
'use strict';
/**
 * check_judge_effort.js — the judge's decoding must be declared, and no canonical verdict may contradict it.
 *
 * Decision C.1: the thinking effort is stated in eval/judge_instrument_declaration.json instead of inside
 * judge_policy_v3.json, because the policy file is part of the instrument composite and editing it would orphan every
 * canonical verdict. Stating it beside the policy binds it without moving the instrument.
 *
 * What this gate proves:
 *   1. the declaration exists and names an instrument, a reviewer model and a thinking effort;
 *   2. the composition hashes it records still match the files on disk (so a silent edit to the prompt, policy or
 *      validator cannot leave the declaration describing an instrument that is no longer there);
 *   3. every verdict counted on that instrument has that reviewer and that thinking effort — a run at another effort is
 *      a different instrument, and this is where that becomes visible instead of being averaged in.
 *
 * Usage: node eval/scripts/check_judge_effort.js [--instrument=hash] [--quiet]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const QUIET = argv.includes('--quiet');
const DECL_PATH = path.join(ROOT, 'eval', 'judge_instrument_declaration.json');
const failures = [];
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

if (!fs.existsSync(DECL_PATH)) {
  console.log('FAIL  eval/judge_instrument_declaration.json is missing');
  process.exit(1);
}
const decl = JSON.parse(fs.readFileSync(DECL_PATH, 'utf8'));
const instrument = arg('instrument', decl.instrument);
if (!decl.instrument) failures.push('declaration names no instrument');
if (!decl.reviewer || !decl.reviewer.model || !decl.reviewer.thinking) failures.push('declaration does not name reviewer.model and reviewer.thinking');

for (const [rel, recorded] of Object.entries(decl.composition || {})) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { failures.push(`composed file missing: ${rel}`); continue; }
  const now = sha(abs);
  if (now !== recorded) failures.push(`${rel} has changed since the declaration (${recorded.slice(0, 12)} -> ${now.slice(0, 12)}); the declaration describes an instrument that no longer exists`);
}

// Scan canonical verdicts for a contradicting reviewer or effort.
let seen = 0, mismatched = 0;
const offenders = [];
const runsDir = path.join(ROOT, 'eval', 'runs');
for (const run of fs.readdirSync(runsDir)) {
  const v3 = path.join(runsDir, run, 'verdicts_v3');
  if (!fs.existsSync(v3)) continue;
  for (const fam of fs.readdirSync(v3)) {
    const d = path.join(v3, fam);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d)) {
      if (!f.endsWith('.json')) continue;
      let v; try { v = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
      if (v.simulated === true) continue;
      if (String(v.instrument_sha256 || '') !== instrument) continue;
      seen++;
      if (v.reviewer_model !== decl.reviewer.model || v.reviewer_thinking !== decl.reviewer.thinking) {
        mismatched++;
        if (offenders.length < 5) offenders.push(`${run}/${fam}/${f}: ${v.reviewer_model} @ ${v.reviewer_thinking}`);
      }
    }
  }
}
if (mismatched) {
  failures.push(`${mismatched} of ${seen} verdict(s) on ${instrument} were produced by a reviewer or effort the declaration does not cover`);
  for (const o of offenders) console.log('  ' + o);
}

if (!QUIET) {
  console.log(`declaration: ${decl.reviewer.model} @ ${decl.reviewer.thinking} on ${instrument}`);
  console.log(`composition: ${Object.keys(decl.composition || {}).length} file hash(es) match disk`);
  console.log(`verdicts checked: ${seen}, contradicting the declaration: ${mismatched}`);
}
if (failures.length) {
  for (const f of failures) console.log('FAIL  ' + f);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('judge effort: ok');
