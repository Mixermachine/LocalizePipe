#!/usr/bin/env node
'use strict';
/**
 * Coverage gate: did the round measure the models, or did it measure the models the decision rule wanted?
 *
 * The acceptance rule (`decide_steering_arms.js`) answers "may the product use this candidate?". It has no
 * business answering "which models do we test?". When it was allowed to, a night with unused budget and unused
 * hours measured Icelandic on two of four families, and one of the skipped families needed a single judgement.
 *
 * So coverage is a separate gate with its own exit code, and it cannot be satisfied by passing a rule flag:
 *
 *   node eval/scripts/check_measurement_coverage.js --round=phase3b
 *   node eval/scripts/check_measurement_coverage.js --round=phase3b --declare=is:translategemma-27b=<reason>
 *
 * Exit 0 only when every tag found in the round was measured on every family in the fleet, or when the missing
 * (tag, family) pair is declared with a reason in `eval/runs/steering-<round>/_coverage_exclusions.json`.
 * A declaration is a written decision with a cause; a silent gap is the failure mode this exists to catch.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function arg(name, dflt) {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`));
  return hit === undefined ? dflt : hit.slice(name.length + 3);
}

function fail(code, msg) {
  console.error(`refusing: ${msg}`);
  process.exit(code);
}

const ROUND = arg('round', null);
if (!ROUND) fail(2, 'no --round (the measurement round, e.g. phase3b)');

// The fleet is read from the worker configuration rather than hard-coded, so adding a model cannot silently
// shrink "all families" to "the families I remembered".
const workers = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'workers.json'), 'utf8'));
const families = new Set();
// workers.json groups families under machines; the family ids are the keys a round is measured by.
for (const machine of Object.values(workers.workers || {})) {
  for (const fam of machine.families || []) if (fam && fam.id) families.add(fam.id);
}
if (!families.size) fail(2, 'could not read any family from eval/workers.json');
const FLEET = [...families].sort();

// Coverage is a property of the language across the programme, not of one directory. A cell measured in an earlier
// round still covers its family; requiring it again in this round would make the gate a reason to re-buy judgements.
const ROUNDS = [ROUND, ...String(arg('also', '') || '').split(',').map(x => x.trim()).filter(Boolean)];
const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
if (!fs.existsSync(roundDir)) fail(2, `no measurement round at ${path.relative(ROOT, roundDir)}`);

// tags -> families measured
const measured = new Map();
for (const round of ROUNDS) {
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${round}`);
  if (!fs.existsSync(dir)) { console.error(`note: round ${round} not found, ignored`); continue; }
  for (const arm of fs.readdirSync(dir)) {
    const armDir = path.join(dir, arm);
    if (!fs.statSync(armDir).isDirectory()) continue;
    // `_quarantine` holds cells pulled out of a run for a recorded reason; their filenames can carry the arm name
    // (T1a-sd-Deva.json), which the checker read as a tag and reported as a coverage gap. It is not a measurement.
    if (arm.startsWith('_')) continue;
    for (const family of fs.readdirSync(armDir)) {
      const famDir = path.join(armDir, family);
      if (!fs.statSync(famDir).isDirectory()) continue;
      for (const f of fs.readdirSync(famDir)) {
        if (!f.endsWith('.json')) continue;
        const tag = f.replace(/\.json$/, '');
        if (!measured.has(tag)) measured.set(tag, new Set());
        measured.get(tag).add(family);
      }
    }
  }
}
if (!measured.size) fail(3, `no measured cells under ${path.relative(ROOT, roundDir)}`);

const KINDS = new Set([
  'operator-deferral',   // a person decided not to measure it (scope, cost)
  'blocklisted-pair',    // policy marks the pair unusable (cnr-Cyrl)
  'not-installed',       // the model is not on this host
  'instrument-limit',    // measured, but the judge cannot score it (Tifinagh, mixed-script evidence)
]);
// Declarations are read from disk, not from argv: a reason must survive the console it was typed in.
const declared = new Map();
const declPath = path.join(roundDir, '_coverage_exclusions.json');
if (fs.existsSync(declPath)) {
  const parsed = JSON.parse(fs.readFileSync(declPath, 'utf8'));
  for (const d of parsed.exclusions || []) {
    if (!d.tag || !d.family || !d.reason) fail(4, `exclusion ${JSON.stringify(d)} needs tag, family and reason`);
    // A free-text reason let "could not source strings" (a harness gap) pass as an operator deferral. The kind is what
    // distinguishes a decision from an accident.
    if (!KINDS.has(d.kind)) fail(4, `exclusion ${d.tag}/${d.family} needs kind in ${[...KINDS].join('|')} (got ${JSON.stringify(d.kind)})`);
    declared.set(`${d.tag}|${d.family}`, d.reason);
  }
}
// A reason typed on the command line is accepted for a first look, and the file is what a decision is made from.
// Inline declarations are for a first look only. They must name a kind, because a bare reason is exactly the
// "could not source strings" bypass this gate exists to close.
const inline = String(arg('declare', '') || '').split(',').map(x => x.trim()).filter(Boolean);
for (const spec of inline) {
  const eq = spec.indexOf('=');
  const key = eq < 0 ? null : spec.slice(0, eq);
  const value = eq < 0 ? '' : spec.slice(eq + 1);
  const colon = value.indexOf(':');
  const kind = colon < 0 ? null : value.slice(0, colon).trim();
  const reason = colon < 0 ? '' : value.slice(colon + 1).trim();
  if (!key || !reason || !KINDS.has(kind)) {
    fail(4, `--declare entry "${spec}" is tag:family=<kind>:<reason>, kind in ${[...KINDS].join('|')}`);
  }
  // The lookup key is `tag|family`; storing `tag:family` made every inline declaration a no-op.
  declared.set(String(key).replace(':', '|'), reason);
}

const languageStatus = require('./lib/language_status').load();
const gaps = [];
const outOfScope = [];
for (const [tag, fams] of [...measured].sort()) {
  for (const family of FLEET) {
    if (fams.has(family)) continue;
    const key = `${tag}|${family}`;
    // An excluded language is not a coverage gap: measuring it is what the policy forbids.
    if (languageStatus.excluded.has(tag)) { outOfScope.push(key); continue; }
    gaps.push({ tag, family, declared: declared.get(key) || null });
  }
}

for (const key of outOfScope) console.log(`  excluded ${key}: language marked non-working (eval/language_status.json)`);
const undeclared = gaps.filter(g => !g.declared);
console.log(`round ${ROUND}${ROUNDS.length > 1 ? ` (+ ${ROUNDS.slice(1).join(', ')})` : ''}: ${measured.size} tags × ${FLEET.length} families`);
for (const g of gaps) {
  console.log(`  ${g.declared ? 'declared' : 'GAP     '} ${g.tag}/${g.family}${g.declared ? `: ${g.declared}` : ''}`);
}
if (undeclared.length) {
  console.error(`\n${undeclared.length} undeclared coverage gaps. A family not measured is a decision that needs a reason.`);
  console.error('Write eval/runs/steering-' + ROUND + '/_coverage_exclusions.json or pass --declare=tag:family=<kind>:<reason>.');
  process.exit(5);
}
console.log(`\ncoverage complete: every measured tag covers ${FLEET.length} families, or its gap is declared with a reason`);
