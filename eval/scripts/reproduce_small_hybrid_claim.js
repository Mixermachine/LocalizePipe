#!/usr/bin/env node
'use strict';
/**
 * reproduce_small_hybrid_claim.js — G.4 of the SHIP RUNBOOK: one command reproduces the delivery claim.
 *
 * It runs, in order, the gates the claim is allowed to rest on, then re-derives the table from the settled
 * evidence and compares its content hash with the committed shipping dataset. Zero provider calls.
 *
 * Steps:
 *   1. rating rule         check_rating_rule.js (cuts, knockout, instrument, shipping dataset follows the rule)
 *   2. v3 source           check_v3_source.js (declared instrument/rating/knockout; no 0-10 score)
 *   3. judge instrument    check_judge_effort.js --quiet (declaration vs disk vs verdicts)
 *   4. decisions           check_operator_decisions.js (none lost, none pending)
 *   5. red set             record_red_set.js --check (recorded counts + sha match the table)
 *   6. unmeasured targets  check_unmeasured_targets.js
 *   7. coverage            check_measurement_coverage.js --round=<round>
 *   8. table reproduces    export_routing_dataset.js --include-v3 → the v3 candidate contentHash must equal the
 *                          shipping dataset's contentHash
 *   9. contract            verify_routing_contract.js (settlement bijection, support/best, directives)
 *  10. generated Kotlin    generate_routing_kotlin.js --check
 *  11. summary             review_shipping_dataset.js (table, tiers, exclusions, directive identity)
 *
 * Usage: node eval/scripts/reproduce_small_hybrid_claim.js [--round=sweep-1]
 * Exit 0 only when every step passes. Any drift fails.
 */
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const ROUND = arg('round', 'sweep-1');

const steps = [];
function run(name, script, args = []) {
  process.stdout.write(`\n=== ${name} ===\n`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'eval', 'scripts', script), ...args], {
    cwd: ROOT, stdio: 'inherit',
  });
  const ok = r.status === 0;
  steps.push({ name, ok });
  if (!ok) {
    console.log(`\nSTEP FAILED: ${name} (exit ${r.status})`);
    summarize();
    process.exit(1);
  }
}
function summarize() {
  console.log('\n=== summary ===');
  for (const s of steps) console.log(`${s.ok ? 'ok  ' : 'FAIL'} ${s.name}`);
}

run('rating rule', 'check_rating_rule.js');
run('v3 source', 'check_v3_source.js');
run('judge instrument', 'check_judge_effort.js', ['--quiet']);
run('operator decisions', 'check_operator_decisions.js');
run('red set', 'record_red_set.js', ['--check']);
run('unmeasured targets', 'check_unmeasured_targets.js');
run('measurement coverage', 'check_measurement_coverage.js', [`--round=${ROUND}`]);

// 8. table reproduces from the settled evidence
process.stdout.write('\n=== table reproduces (export --include-v3) ===\n');
{
  const r = spawnSync(process.execPath, [path.join(ROOT, 'eval', 'scripts', 'export_routing_dataset.js'), '--include-v3'], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) { console.log('STEP FAILED: export'); summarize(); process.exit(1); }
  const shipping = require(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json'));
  const candidate = require(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.v3.json'));
  if (shipping.contentHash !== candidate.contentHash) {
    console.log(`FAIL the table does not reproduce: shipping ${String(shipping.contentHash).slice(0, 12)} != regenerated ${String(candidate.contentHash).slice(0, 12)}`);
    summarize(); process.exit(1);
  }
  console.log(`reproduced ${candidate.datasetVersion} (contentHash ${String(candidate.contentHash).slice(0, 12)})`);
  steps.push({ name: 'table reproduces', ok: true });
}

run('routing contract', 'verify_routing_contract.js');
run('generated Kotlin', 'generate_routing_kotlin.js', ['--check']);

process.stdout.write('\n=== claim summary ===\n');
spawnSync(process.execPath, [path.join(ROOT, 'eval', 'scripts', 'review_shipping_dataset.js')], { cwd: ROOT, stdio: 'inherit' });

summarize();
console.log('\nclaim reproduces: ok');
