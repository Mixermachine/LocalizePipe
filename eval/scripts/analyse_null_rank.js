#!/usr/bin/env node
'use strict';
/**
 * Where does each directional verdict sit in the judge's OWN null distribution?
 *
 * The band (q95 = 335) says "bigger than 95% of identical-byte re-judgements". That is a screening threshold, not a
 * statement about any single tag. This script answers the sharper question a reader actually has: for THIS tag, how many
 * of the 343 identical-byte pairs moved at least as far, in the same direction?
 *
 * It changes no verdict and gates nothing. It is a robustness column beside the table, because the null is fat-tailed
 * (sd 427, max 3419 = 10.2x the band) and several noise-driven cells will otherwise look like the largest effects.
 *
 *   node eval/scripts/analyse_null_rank.js [--write]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadLadder, rowRanks, harmOf } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const WRITE = process.argv.includes('--write');
const ladder = loadLadder();
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

function harmOfCell(p) {
  const map = rowRanks(JSON.parse(fs.readFileSync(p, 'utf8')), null, ladder);
  const h = [0, 0, 0, 0, 0];
  for (const v of map.values()) h[v]++;
  return { harm: harmOf(h, ladder.costOf), r0: h[0], rows: map.size };
}

// Null pairs: same bytes judged twice. Only those are evidence about the judge, not about any directive.
const nullDeltas = [];
const runs = fs.readdirSync(path.join(ROOT, 'eval', 'runs'));
for (const run of runs) {
  if (!/-A0$/.test(run)) continue;
  const round = run.replace(/-A0$/, '');
  const a = path.join(ROOT, 'eval', 'runs', run), b = path.join(ROOT, 'eval', 'runs', `${round}-A0r2`);
  if (!fs.existsSync(path.join(a, 'translations')) || !fs.existsSync(path.join(b, 'translations'))) continue;
  for (const family of fs.readdirSync(path.join(a, 'translations'))) {
    for (const f of fs.readdirSync(path.join(a, 'translations', family))) {
      const t1 = path.join(a, 'translations', family, f), t2 = path.join(b, 'translations', family, f);
      const v1 = path.join(a, 'verdicts_v3', family, f), v2 = path.join(b, 'verdicts_v3', family, f);
      if (!fs.existsSync(t2) || !fs.existsSync(v1) || !fs.existsSync(v2)) continue;
      if (sha(t1) !== sha(t2)) continue;                       // identical bytes only
      // Only COMPARABLE cells belong in the null. A cell with 0 rows on one side is a judge refusal that flipped to a
      // language_failure verdict; those flips produced the largest "deltas" (max 3419) and are not judge jitter. Pooling
      // them understates every share. A reviewer flagged the direction of this; the count they gave was wrong (121
      // zero-row pairs, max |d| 3419, not 119 single-row pairs at 0), so the filter is by row count, not by their number.
      const a1 = harmOfCell(v1), a2 = harmOfCell(v2);
      if (a1.rows !== 44 || a2.rows !== 44) continue;
      nullDeltas.push(a2.harm - a1.harm);
    }
  }
}
if (nullDeltas.length < 100) { console.error(`only ${nullDeltas.length} identical-byte pairs - refusing`); process.exit(2); }

// Two-sided null on |delta|: how often does the judge move this far with no text change at all?
const abs = nullDeltas.map(Math.abs).sort((x, y) => x - y);
const atLeast = d => abs.filter(x => x >= Math.abs(d)).length;

const report = { generatedAt: new Date().toISOString(), nullPairs: nullDeltas.length, rows: [] };
for (const round of ['planC', 'planC2', 'planC2b']) {
  const f = path.join(ROOT, 'eval', 'reports', `${round}_shipped_directives.json`);
  if (!fs.existsSync(f)) continue;
  for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).rows) {
    if (r.verdict !== 'keep' && r.verdict !== 'revert') continue;
    // One-sided: a keep competes only with null pairs that improved by at least as much, a revert only with those that
    // worsened. Comparing a one-sided verdict against a two-sided null overstates p by roughly a factor of two.
    const n = r.drop < 0 ? nullDeltas.filter(x => x <= r.drop).length : nullDeltas.filter(x => x >= r.drop).length;
    report.rows.push({
      round, tag: r.tag, verdict: r.verdict, drop: r.drop,
      nullPairsAsLarge: n,
      nullShare: Number((n / nullDeltas.length).toFixed(4)),
      // "indistinguishable" means: the judge alone moves at least this far in more than 1% of identical-byte pairs.
      indistinguishableFromNoise: n / nullDeltas.length > 0.01,
    });
  }
}
report.rows.sort((a, b) => b.nullShare - a.nullShare);
report.expectedFalseKeepsAmong123 = Number((nullDeltas.filter(x => x <= -335).length / nullDeltas.length * 123).toFixed(1));
report.expectedFalseRevertsAmong123 = Number((nullDeltas.filter(x => x >= 335).length / nullDeltas.length * 123).toFixed(1));
report.observed = {
  keep: report.rows.filter(r => r.verdict === 'keep').length,
  revert: report.rows.filter(r => r.verdict === 'revert').length,
};

const flagged = report.rows.filter(r => r.indistinguishableFromNoise);
console.log(`null pairs: ${nullDeltas.length} | directional verdicts: ${report.rows.length}`);
console.log(`expected by chance among 123: ${report.expectedFalseKeepsAmong123} keeps, ${report.expectedFalseRevertsAmong123} reverts`);
console.log(`observed: ${report.observed.keep} keeps, ${report.observed.revert} reverts`);
console.log(`inside the judge's own reach (>=1% of null pairs move this far the same way): ${flagged.length}`);
for (const r of report.rows.slice(0, 8)) {
  console.log(`  ${r.tag.padEnd(10)} ${r.verdict.padEnd(7)} drop ${String(r.drop).padStart(5)} · ${r.nullPairsAsLarge} of ${nullDeltas.length} null pairs reach it (${(r.nullShare * 100).toFixed(2)}%)`);
}
if (WRITE) fs.writeFileSync(path.join(ROOT, 'eval', 'reports', 'null_rank_2026-12-12.json'), JSON.stringify(report, null, 2) + String.fromCharCode(10));
