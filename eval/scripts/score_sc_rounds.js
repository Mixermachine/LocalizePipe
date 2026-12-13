#!/usr/bin/env node
'use strict';
/**
 * score_sc_rounds.js — compare LLM-authored steering texts for Sardinian (`sc`) on one family.
 *
 * The three reference arms are the ones measured in planE-27b (A0 empty, C0 paraphrase, C1 current best). Each
 * round is a single cell judged on the same instrument and the same 44 rows, so the comparison is like-for-like
 * and the only thing that differs is the text.
 *
 * What it refuses to do:
 *   - compare arms judged on different instruments, or with different row counts;
 *   - print a "better" verdict for a difference smaller than the band without saying so;
 *   - hide the code composition behind the harm total. C1 got the language right (1 wrong-language row) and the
 *     grammar wrong (12 rows), and a total alone cannot tell those apart.
 *
 * Usage:
 *   node eval/scripts/score_sc_rounds.js [--family=translategemma-27b] [--write]
 * Exit codes: 0 = scored, 1 = a cell is missing or unscored, 2 = inputs unreadable.
 */
const fs = require('fs');
const path = require('path');
const { loadLadder, rowRanks, harmOf, dominanceOk } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const BAND = 335;
const arg = (n, d) => { const h = process.argv.slice(2).find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const FAMILY = arg('family', 'translategemma-27b');
const WRITE = process.argv.includes('--write');
const L = loadLadder(path.join(ROOT, 'eval', 'steering', 'severity_ladder.json'));
const TAG = 'sc';

// label -> run directory (relative to eval/runs)
const REFERENCES = {
  A0: 'steering-planE-27b-A0',
  C0: 'steering-planE-27b-C0',
  C1: 'steering-planE-27b-C1',
};
function discoverRounds() {
  const runs = path.join(ROOT, 'eval', 'runs');
  const out = {};
  for (const d of fs.readdirSync(runs)) {
    const m = /^steering-sc-(r\d[b]*)-(.+)$/.exec(d);
    if (m) out[m[1].toUpperCase() + ':' + m[2]] = d;
  }
  return out;
}

function cell(runDir, label) {
  const p = path.join(ROOT, 'eval', 'runs', runDir, 'verdicts_v3', FAMILY, `${TAG}.json`);
  if (!fs.existsSync(p)) return { label, error: `no verdict (${path.relative(ROOT, p)})` };
  let v;
  try { v = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return { label, error: `unparseable: ${e.message}` }; }
  if (v.status !== 'scored') return { label, error: `status ${v.status}` };
  const ranks = rowRanks(v, null, L);
  if (!ranks.size) return { label, error: 'no rankable rows' };
  const H = [0, 0, 0, 0, 0];
  let rank0 = 0;
  for (const [, r] of ranks) { H[r]++; if (r === 0) rank0++; }
  const codes = {};
  let critical = 0;
  for (const row of v.rows || []) {
    if (String(row.v) === 'critical') critical++;
    for (const c of row.codes || []) codes[c.code] = (codes[c.code] || 0) + 1;
  }
  const wrong = (v.rows || []).filter(r => (r.codes || []).some(c => c.code === 'wrong_language')).length;
  const grammar = (v.rows || []).filter(r => (r.codes || []).some(c => c.code === 'grammar')).length;
  return {
    label, harm: harmOf(H, L.costOf), H, rank0, rows: ranks.size, codes, critical, wrong, grammar,
    instrument: String(v.instrument_sha256 || '').slice(0, 16),
  };
}

const failures = [];
const refs = {};
for (const [label, dir] of Object.entries(REFERENCES)) {
  const c = cell(dir, label);
  if (c.error) failures.push(`${label}: ${c.error}`); else refs[label] = c;
}
const rounds = Object.entries(discoverRounds()).map(([label, dir]) => {
  const c = cell(dir, label);
  if (c.error) failures.push(`${label}: ${c.error}`);
  return c;
}).filter(c => !c.error);

const all = [...Object.values(refs), ...rounds];
if (new Set(all.map(c => c.instrument)).size > 1) failures.push(`arms judged on different instruments: ${[...new Set(all.map(c => c.instrument))].join(', ')}`);
if (new Set(all.map(c => c.rows)).size > 1) failures.push(`arms cover different row counts: ${[...new Set(all.map(c => c.rows))].join(', ')}`);

const A0 = refs.A0, C1 = refs.C1;
const fmt = n => String(n).padStart(4);
console.log(`sc on ${FAMILY} — band ${BAND}, ${all.length} arm(s)\n`);
console.log('arm       harm  rank0  wrong  grammar  critical  dominant-vs-A0  drop-vs-A0  drop-vs-C1');
for (const c of all) {
  const vsA0 = A0 ? dominanceOk(c.H, A0.H) : null;
  const dropA0 = A0 ? A0.harm - c.harm : null;
  const dropC1 = C1 ? C1.harm - c.harm : null;
  console.log(
    `${String(c.label).padEnd(9)} ${fmt(c.harm)}  ${String(c.rank0 + '/' + c.rows).padStart(5)}  ${String(c.wrong).padStart(5)}  ${String(c.grammar).padStart(7)}  ${String(c.critical).padStart(8)}  ${String(vsA0 === null ? '-' : vsA0 ? 'yes' : 'NO').padStart(15)}  ${String(dropA0 === null ? '-' : dropA0).padStart(10)}  ${String(dropC1 === null ? '-' : dropC1).padStart(10)}`,
  );
}

// Named residual codes, because the total hides which defect moved.
for (const c of all) {
  const top = Object.entries(c.codes).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} ${n}`).join(', ');
  console.log(`  ${String(c.label).padEnd(9)} ${top}`);
}

// The adoption question this tool exists to answer, stated rather than implied.
const best = all.filter(c => c.label !== 'A0' && c.label !== 'C0').sort((a, b) => a.harm - b.harm)[0];
if (best) {
  const gain = C1 && best.label !== 'C1' ? C1.harm - best.harm : 0;
  console.log(`\nbest arm: ${best.label} at harm ${best.harm} (${best.rank0} rank-0 rows, ${best.wrong} wrong-language)`);
  if (C1 && best.label !== 'C1') {
    console.log(gain > BAND
      ? `  ${gain} better than C1: beyond the band, so a certified improvement.`
      : `  ${gain} better than C1: INSIDE the band (${BAND}), so a preference, not a certified improvement.`);
  }
}

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'reports', `sc_rounds_${FAMILY}.json`);
  fs.writeFileSync(out, JSON.stringify({
    tag: TAG, family: FAMILY, band: BAND,
    note: 'A0 empty, C0 paraphrase control, C1 the text to beat; every other arm is one LLM-authored round. Choice between rounds is by rank-0 rows then critical rows then grammar; only a harm gain beyond the band versus C1 is a certified improvement.',
    arms: all.map(c => ({ label: c.label, harm: c.harm, rank0: c.rank0, rows: c.rows, wrong: c.wrong, grammar: c.grammar, critical: c.critical, codes: c.codes, instrument: c.instrument })),
  }, null, 2) + '\n');
  console.log(`\nwritten: ${path.relative(ROOT, out)}`);
}

if (failures.length) {
  for (const f of failures) console.log(`FAIL  ${f}`);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
