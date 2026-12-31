#!/usr/bin/env node
'use strict';
/**
 * score_planE.js — the Plan E pilot verdict: candidate vs empty baseline, with a paraphrase control.
 *
 * Three arms exist for a reason, and the verdict is only meaningful if all three are read:
 *
 *   C1 vs A0   the question being asked: does the directive beat no directive?
 *   C0 vs A0   the control for "any prompt change perturbs this tag". If C0 moves as much as C1, the finding is
 *              about perturbation, not about this wording, and this script says so instead of publishing the C1 number.
 *   C1 vs C0   the wording's own contribution, net of that perturbation.
 *
 * Units are the programme's: ladder harm via lib/severity_rank.js (never a re-implemented formula), rank-0 rows, and
 * dominance. The 335 band is the judge's noise floor — for a `keep` it must be beaten, and dominance must hold.
 *
 * Usage:
 *   node eval/scripts/score_planE.js --round=planE-27b --family=translategemma-27b
 *   node eval/scripts/score_planE.js --round=planE-27b --family=translategemma-27b --write
 * Exit codes: 0 = scored (whatever the verdicts say), 1 = a cell is missing or unscored, 2 = inputs unreadable.
 */
const fs = require('fs');
const path = require('path');
const { loadLadder, rowRanks, harmOf, dominanceOk } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const BAND = 335;
const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};

const ROUND = arg('round');
const FAMILY = arg('family');
const WRITE = process.argv.includes('--write');
if (!ROUND || !FAMILY) {
  console.error('refusing: --round and --family are both required');
  process.exit(2);
}

const LADDER = loadLadder(path.join(ROOT, 'eval', 'steering', 'severity_ladder.json'));

const verdictPath = (arm, tag) => path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${arm}`, 'verdicts_v3', FAMILY, `${tag}.json`);

function readCell(arm, tag) {
  const p = verdictPath(arm, tag);
  if (!fs.existsSync(p)) return { error: `no verdict at ${path.relative(ROOT, p)}` };
  let v;
  try { v = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return { error: `unparseable: ${e.message}` }; }
  if (v.status !== 'scored') return { error: `status ${v.status}, nothing to score` };
  const ranks = rowRanks(v, null, LADDER);
  if (!ranks.size) return { error: 'no rankable rows' };
  const H = [0, 0, 0, 0, 0];
  let rank0 = 0;
  for (const [, r] of ranks) { H[r]++; if (r === 0) rank0++; }
  let wrong = 0;
  for (const row of v.rows || []) for (const c of row.codes || []) if (c.code === 'wrong_language') { wrong++; break; }
  return { harm: harmOf(H, LADDER.costOf), H, rank0, wrong, rows: ranks.size, ranks, instrument: v.instrument_sha256 };
}

const tags = fs.readdirSync(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-C1`, 'translations', FAMILY))
  .filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '')).sort();

const failures = [];
const results = [];
for (const tag of tags) {
  const cells = {};
  for (const arm of ['A0', 'C0', 'C1']) {
    const c = readCell(arm, tag);
    if (c.error) { failures.push(`${arm}/${tag}: ${c.error}`); continue; }
    cells[arm] = c;
  }
  if (Object.keys(cells).length !== 3) continue;
  if (new Set(['A0', 'C0', 'C1'].map(a => cells[a].instrument)).size > 1) {
    failures.push(`${tag}: arms were judged on more than one instrument (${['A0', 'C0', 'C1'].map(a => String(cells[a].instrument).slice(0, 8)).join(', ')})`);
    continue;
  }
  if (new Set(['A0', 'C0', 'C1'].map(a => cells[a].rows)).size > 1) {
    failures.push(`${tag}: arms cover different row counts (${['A0', 'C0', 'C1'].map(a => cells[a].rows).join(', ')})`);
    continue;
  }
  const pair = (x, y) => ({
    harmDrop: cells[x].harm - cells[y].harm,
    wrongDrop: cells[x].wrong - cells[y].wrong,
    rank0Delta: cells[y].rank0 - cells[x].rank0,
    dominance: dominanceOk(cells[x].H, cells[y].H),
  });
  const primary = pair('A0', 'C1');
  const control = pair('A0', 'C0');
  const net = pair('C0', 'C1');

  // The verdict is the conservative reading: a candidate only counts when it beats the baseline beyond the band,
  // dominance holds, AND it beats the control by a margin that is not itself noise.
  let verdict;
  if (primary.harmDrop > BAND && primary.dominance && net.harmDrop > BAND && net.dominance) {
    verdict = 'wording-works';
  } else if (control.harmDrop > BAND && Math.abs(primary.harmDrop - control.harmDrop) <= BAND) {
    verdict = 'perturbation-only';
  } else if (Math.abs(primary.harmDrop) <= BAND) {
    verdict = 'no-effect';
  } else if (primary.harmDrop < -BAND) {
    verdict = 'worse';
  } else {
    verdict = 'undetermined';
  }
  results.push({
    tag, verdict, primary, control, net,
    harm: { A0: cells.A0.harm, C0: cells.C0.harm, C1: cells.C1.harm },
    wrong: { A0: cells.A0.wrong, C0: cells.C0.wrong, C1: cells.C1.wrong },
    rank0: { A0: cells.A0.rank0, C0: cells.C0.rank0, C1: cells.C1.rank0 },
    rows: cells.A0.rows,
    instrument: String(cells.A0.instrument).slice(0, 16),
  });
}

console.log(`round ${ROUND}, family ${FAMILY}, ${results.length} tag(s), band ${BAND}`);
console.log('tag          verdict            harm A0 -> C1 (drop)   C0    | wrong A0/C0/C1 | rank0 A0/C0/C1 | dom(C1 vs base / vs C0)');
for (const r of results) {
  console.log(
    `${r.tag.padEnd(12)} ${r.verdict.padEnd(18)} ${String(r.harm.A0).padStart(5)} -> ${String(r.harm.C1).padStart(5)} (${String(r.primary.harmDrop).padStart(5)})  ${String(r.harm.C0).padStart(5)} | ` +
    `${String(r.wrong.A0).padStart(2)}/${String(r.wrong.C0).padStart(2)}/${String(r.wrong.C1).padStart(2)} | ` +
    `${String(r.rank0.A0).padStart(2)}/${String(r.rank0.C0).padStart(2)}/${String(r.rank0.C1).padStart(2)} | ` +
    `${r.primary.dominance ? 'ok' : 'FAIL'} / ${r.net.dominance ? 'ok' : 'FAIL'}`);
}

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'reports', `planE_${ROUND}_${FAMILY}.json`);
  fs.writeFileSync(out, JSON.stringify({
    round: ROUND, family: FAMILY, band: BAND,
    note: 'C1 is the candidate, C0 a same-length paraphrase control, A0 empty. A verdict of perturbation-only means any prompt change moved the tag as much as this wording did.',
    results,
  }, null, 2) + '\n');
  console.log(`\nwritten: ${path.relative(ROOT, out)}`);
}

if (failures.length) {
  for (const f of failures) console.log(`FAIL  ${f}`);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('ok    every tag has all three arms, on one instrument and one row set');
