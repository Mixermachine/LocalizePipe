#!/usr/bin/env node
'use strict';
/**
 * Turn a selection report into a confirmation round.
 *
 * A winner selected from three shapes is a maximum, and a maximum is biased upward. The plan therefore confirms each
 * winner on FRESH GENERATIONS before any claim is made: same text, same tag, same model, new sample. That is the only
 * number that may be reported.
 *
 * This script writes the confirmation round's inputs; it does not measure or judge. One arm (`C1`) carries every
 * winner, keyed by tag, with the text the selection report says won.
 *
 *   node eval/scripts/make_confirmation_round.js --from=eval/reports/multiscript_selection_ms2.json \
 *        --round=ms2c [--write]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};
const WRITE = process.argv.includes('--write');
const FROM = arg('from', null);
const ROUND = arg('round', null);
const FAMILIES = String(arg('families', 'index-translate-9b,translategemma-12b')).split(',');

if (!FROM || !ROUND) { console.error('need --from=<selection report> --round=<round id>'); process.exit(2); }

const selection = JSON.parse(fs.readFileSync(path.resolve(ROOT, FROM), 'utf8'));
const master = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'steering', 'arms_multiscript_attempts.json'), 'utf8'));

const winners = (selection.selected || []).filter(s => s.winner);
if (!winners.length) {
  console.log('no winners in the selection report: nothing to confirm, and that is a result, not a task');
  process.exit(0);
}

const arms = { A0: {}, C1: {} };
const shipping = [];
for (const w of winners) {
  const spec = master.arms[w.winner] && master.arms[w.winner][w.tag];
  if (!spec) { console.error(`refusing: ${w.winner}/${w.tag} not found in the master arms file`); process.exit(2); }
  arms.C1[w.tag] = { axis: spec.axis, text: spec.text, textByFamily: spec.textByFamily };
  arms.A0[w.tag] = { text: '', axis: 'baseline-none', words: 0 };
  shipping.push(`${w.tag}:${w.family}`);
}

const armsFile = path.join(ROOT, 'eval', 'steering', `arms_${ROUND}.json`);
const candFile = path.join(ROOT, 'eval', 'steering', `arms_${ROUND}_cand.json`);
const cand = { note: `Confirmation candidates for ${ROUND}: winners only, fresh generations.`, arms: { C1: arms.C1 } };

const plan = {
  round: ROUND, rule: 'ladder', createdAt: new Date().toISOString(),
  cohort: [...new Set(winners.map(w => w.tag))],
  families: [...new Set(winners.map(w => w.family))],
  arms: ['C1'], shipping, holmN: winners.length, fwer: 0.05,
  confirmationOf: FROM,
  note: 'Confirmation round: the selected text is regenerated with a fresh sample and judged again. Only this number '
    + 'may be reported; the selection p-value is not evidence.',
};

console.log(`winners to confirm: ${winners.length}`);
for (const w of winners) console.log(`  ${w.family.padEnd(20)} ${w.tag.padEnd(9)} ${w.winner}  (selected pRaw ${w.pRaw})`);

if (WRITE) {
  fs.writeFileSync(armsFile, JSON.stringify({ note: plan.note, arms }, null, 2) + '\n');
  fs.writeFileSync(candFile, JSON.stringify(cand, null, 2) + '\n');
  plan.armsFile = path.relative(ROOT, armsFile);
  plan.armsSha256 = crypto.createHash('sha256').update(fs.readFileSync(armsFile)).digest('hex');
  const dir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '_round_plan.json'), JSON.stringify(plan, null, 2) + '\n');
  console.log(`wrote ${path.relative(ROOT, armsFile)} and the round plan (holmN ${plan.holmN})`);
} else {
  console.log('dry: add --write');
}
