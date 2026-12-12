#!/usr/bin/env node
'use strict';
/**
 * The shipping hold, checked.
 *
 * An accepted per-model directive is not the same thing as a released one. `eval/steering/shipping_hold.json` names
 * texts that are measured and productised but withheld, and production reads only the dataset. This check fails when
 * the two disagree in either direction: a held text that leaked into the dataset (someone shipped without releasing),
 * or a released text that is missing from it (someone released without shipping).
 *
 *   node eval/scripts/check_shipping_hold.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const HOLD = path.join(ROOT, 'eval', 'steering', 'shipping_hold.json');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const GENERATED = path.join(ROOT, 'src', 'generated', 'kotlin', 'de', 'aarondietz', 'localizepipe', 'generated', 'SteeringGenerated.kt');

const problems = [];
const checks = [];
const ok = (name, detail) => checks.push({ name, outcome: detail });
const bad = (name, detail) => problems.push({ name, detail });

if (!fs.existsSync(HOLD)) {
  bad('hold file', 'eval/steering/shipping_hold.json is missing: a hold that cannot be read is not a hold');
} else {
  const hold = JSON.parse(fs.readFileSync(HOLD, 'utf8'));
  const dataset = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const generated = fs.existsSync(GENERATED) ? fs.readFileSync(GENERATED, 'utf8') : '';

  for (const [tag, entry] of Object.entries(hold.entries || {})) {
    const byFamily = (entry.instructionByFamily) || {};
    for (const [familyId, spec] of Object.entries(byFamily)) {
      const live = dataset[tag] && dataset[tag].instructionByFamily && dataset[tag].instructionByFamily[familyId];
      const released = typeof entry.releasedAt === 'string' && entry.releasedAt.trim().length > 0;

      if (!released && live) {
        bad(`${tag}/${familyId}`, 'held text is live in the dataset: that is a shipment without a release. '
          + 'Set releasedAt in shipping_hold.json if the release is intended, or remove the dataset entry.');
        continue;
      }
      if (released && !live) {
        bad(`${tag}/${familyId}`, 'release is recorded but the dataset does not carry the text: the release did not ship');
        continue;
      }
      if (released && live && String(live.text) !== String(spec.text)) {
        bad(`${tag}/${familyId}`, 'dataset text differs from the released text');
        continue;
      }
      if (released && live && !generated.includes(String(spec.text).replace(/\s+/g, ' ').slice(0, 40))) {
        bad(`${tag}/${familyId}`, 'released text is not in the generated Kotlin: regenerate SteeringGenerated.kt');
        continue;
      }
      ok(`${tag}/${familyId}`, released ? 'released and shipped' : 'held, not shipped');
    }
  }

  if (!Object.keys(hold.entries || {}).length) bad('hold file', 'the hold lists no entries at all');
}

for (const c of checks) console.log(`ok   ${c.name}: ${c.outcome}`);
for (const p of problems) console.error(`FAIL ${p.name}: ${p.detail}`);
console.log(`\n${checks.length} ok, ${problems.length} failed`);
process.exit(problems.length ? 1 : 0);
