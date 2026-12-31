#!/usr/bin/env node
/**
 * Calibration evidence for a v3 routing score. Advisory: it measures, it does not decide.
 *
 * The first plan proposed `score = 10 × (1 − harm / (44 × 100))` and reused the 6 / 7.5 / 9 tier bounds. Measured on
 * the same data that formula puts the median cell at 9.73, so almost every language becomes EXCELLENT while v2's
 * `overall_score` had a median of 5.08. This script computes the numbers a mapping has to be judged against, using
 * only verdicts already on disk.
 *
 * Rules it enforces:
 *  - a cell is scoreable only when `status === 'scored'` and `index.N === rows.length`: a `language_failure` verdict
 *    carries one synthetic row and would otherwise score 10;
 *  - the denominator is `index.N`, never a literal 44;
 *  - only one instrument hash per language, as everywhere else in this repo.
 *
 * Usage: node eval/scripts/analyse_routing_score_calibration.js [--run=regen-2026-12-04]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const RUN = arg('run', 'regen-2026-12-04');
const VERDICTS = path.join(ROOT, 'eval', 'runs', RUN, 'verdicts_v3');
const DATASET = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const LADDER = path.join(ROOT, 'eval', 'steering', 'severity_ladder.json');
const OUT = path.join(ROOT, 'eval', 'reports', `routing_score_calibration_${RUN}.json`);

const ladder = JSON.parse(fs.readFileSync(LADDER, 'utf8'));
const byCode = new Map();
for (const r of ladder.rank) for (const c of r.codes || []) byCode.set(c, r.rank);
const cost = rank => Number(ladder.cost[String(rank)] ?? 0);
const MAX_HARM_RATE = cost(0);

function ranks(v) {
  const m = new Map();
  for (const row of v.rows || []) {
    if (row.v === 'language_failure') continue;
    let worst = 4;
    for (const c of row.codes || []) {
      const rk = byCode.get(c && c.code);
      if (rk !== undefined && rk < worst) worst = rk;
    }
    m.set(Number(row.r), worst);
  }
  return m;
}

const cells = [];
const refused = { notScored: 0, rowMismatch: 0 };
for (const family of fs.readdirSync(VERDICTS)) {
  const dir = path.join(VERDICTS, family);
  if (!fs.statSync(dir).isDirectory() || family.startsWith('_')) continue;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json') || file.includes('.different-')) continue;
    const v = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (v.status !== 'scored') { refused.notScored++; continue; }
    const r = ranks(v);
    const N = Number((v.index && v.index.N) || 0);
    if (!N || N !== r.size) { refused.rowMismatch++; continue; }
    const H = [0, 0, 0, 0, 0];
    for (const [, rk] of r) H[rk]++;
    const harmRate = H.reduce((s, n, rk) => s + n * cost(rk), 0) / (N * MAX_HARM_RATE);
    cells.push({
      tag: file.replace(/\.json$/, ''), family,
      instrument: v.instrument_sha256 || null,
      policy: v.policy_sha256 || null,
      N, H,
      harmRate: Number(harmRate.toFixed(4)),
      naiveScore: Number((10 * (1 - harmRate)).toFixed(2)),
      unreadable: H[0],
    });
  }
}

const quantile = (arr, q) => {
  const a = arr.slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const i = Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))));
  return a[i];
};

// v2 reference distribution: what the table's current scores actually look like.
const ds = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
const v2Scores = [];
for (const l of Object.values(ds.languages)) {
  for (const c of Object.values(l.cells || {})) if (c.selected && Number.isFinite(Number(c.selected.score))) v2Scores.push(Number(c.selected.score));
}

const naive = cells.map(c => c.naiveScore);
const report = {
  run: RUN,
  at: new Date().toISOString(),
  cellsScored: cells.length,
  refused,
  naive: {
    formula: 'score = 10 × (1 − harm / (N × cost0))',
    median: quantile(naive, 0.5),
    p25: quantile(naive, 0.25),
    shareAtLeast9: Number((naive.filter(s => s >= 9).length / naive.length).toFixed(3)),
    shareBelow6: Number((naive.filter(s => s < 6).length / naive.length).toFixed(3)),
  },
  v2Reference: {
    cells: v2Scores.length,
    median: quantile(v2Scores, 0.5),
    p25: quantile(v2Scores, 0.25),
    shareAtLeast9: Number((v2Scores.filter(s => s >= 9).length / v2Scores.length).toFixed(3)),
    shareBelow6: Number((v2Scores.filter(s => s < 6).length / v2Scores.length).toFixed(3)),
  },
  // Quantile-matched mapping: v3 harm rank → v2 score at the same percentile. Deterministic, and honest about being a
  // calibration rather than a measurement.
  quantileMatch: [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map(q => ({
    q,
    harmRate: quantile(cells.map(c => c.harmRate), q),
    v2Score: quantile(v2Scores, 1 - q),
  })),
  unreadableByCell: {
    cellsWithAnyUnreadable: cells.filter(c => c.unreadable > 0).length,
    shareOfCells: Number((cells.filter(c => c.unreadable > 0).length / cells.length).toFixed(3)),
  },
  policyShas: [...new Set(cells.map(c => c.policy))],
  instrumentShas: [...new Set(cells.map(c => c.instrument))],
  worstNaiveScores: cells.slice().sort((a, b) => a.naiveScore - b.naiveScore).slice(0, 8).map(c => ({ tag: c.tag, family: c.family, score: c.naiveScore, H: c.H })),
  bestNaiveScores: cells.slice().sort((a, b) => b.naiveScore - a.naiveScore).slice(0, 8).map(c => ({ tag: c.tag, family: c.family, score: c.naiveScore, H: c.H })),
};


// ------------------------------------------------------------------ what a candidate mapping would do to support
// The first plan asserted "47 SUPPORTED languages would be demoted". That number was never computed; it is computed
// here, for a range of veto thresholds, so the plan states a measurement instead of a guess.
const TIERS = { EXCELLENT: 9, GOOD: 7.5, ACCEPTABLE: 6 };
function tierOf(score, vetoed) {
  if (vetoed) return 'NOT_RECOMMENDED';
  if (score >= TIERS.EXCELLENT) return 'EXCELLENT';
  if (score >= TIERS.GOOD) return 'GOOD';
  if (score >= TIERS.ACCEPTABLE) return 'ACCEPTABLE';
  return 'NOT_RECOMMENDED';
}
const tierRank = t => (t === 'EXCELLENT' ? 3 : t === 'GOOD' ? 2 : t === 'ACCEPTABLE' ? 1 : 0);

// v2 scores, sorted, to quantile-match against.
const v2Sorted = v2Scores.slice().sort((a, b) => a - b);
// Quantile match: `q` is the share of cells this cell is at least as good as, so a low harm rate must land at a HIGH
// quantile. Getting this backwards demotes every good language, which is exactly what the first run of this script did.
const matchScore = harmRate => {
  const atLeastAsGood = cells.filter(c => c.harmRate >= harmRate).length;
  const q = cells.length ? atLeastAsGood / cells.length : 0;
  const idx = Math.min(v2Sorted.length - 1, Math.max(0, Math.round(q * (v2Sorted.length - 1))));
  return Number(v2Sorted[idx].toFixed(2));
};

const byTag = new Map();
for (const c of cells) {
  if (!byTag.has(c.tag)) byTag.set(c.tag, []);
  byTag.get(c.tag).push(c);
}

const supportChanges = {};
for (const threshold of [0, 0.1, 0.25, 0.5]) {
  const perLanguage = {};
  for (const l of Object.values(ds.languages)) {
    const list = byTag.get(l.tag) || [];
    if (!list.length) continue;
    const instruments = new Set(list.map(x => x.instrument));
    if (instruments.size > 1) { perLanguage[l.tag] = { mixedInstrument: true }; continue; }
    const tiers = list.map(c => tierOf(matchScore(c.harmRate), (c.unreadable / c.N) > threshold));
    const bestTier = tiers.length ? tiers.sort((a, b) => tierRank(b) - tierRank(a))[0] : null;
    const v3Support = list.length < 4 ? 'INDETERMINATE' : (tierRank(bestTier) >= 1 ? 'SUPPORTED' : 'UNSUPPORTED_LOCAL');
    perLanguage[l.tag] = { v2: l.support, v3: v3Support, bestTier, cells: list.length };
  }
  const changed = Object.entries(perLanguage).filter(([, x]) => !x.mixedInstrument && x.v2 !== x.v3);
  supportChanges[String(threshold)] = {
    comparable: Object.values(perLanguage).filter(x => !x.mixedInstrument).length,
    mixedInstrument: Object.values(perLanguage).filter(x => x.mixedInstrument).length,
    changed: changed.length,
    demoted: changed.filter(([, x]) => x.v2 === 'SUPPORTED' && x.v3 !== 'SUPPORTED').length,
    promoted: changed.filter(([, x]) => x.v2 !== 'SUPPORTED' && x.v3 === 'SUPPORTED').length,
    demotedSample: changed.filter(([, x]) => x.v2 === 'SUPPORTED' && x.v3 !== 'SUPPORTED').slice(0, 10).map(([t]) => t),
    promotedSample: changed.filter(([, x]) => x.v2 !== 'SUPPORTED' && x.v3 === 'SUPPORTED').slice(0, 10).map(([t]) => t),
  };
}

report.supportChanges = supportChanges;
report.matchScoreSpread = {
  best: matchScore(0),
  median: matchScore(0.0398),
  worst: matchScore(0.8034),
};
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + String.fromCharCode(10));
console.log(JSON.stringify({ supportChanges: report.supportChanges, matchScoreSpread: report.matchScoreSpread }, null, 2));

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  cellsScored: report.cellsScored,
  refused: report.refused,
  naive: report.naive,
  v2Reference: report.v2Reference,
  quantileMatch: report.quantileMatch,
  cellsWithAnyUnreadable: report.unreadableByCell,
  policyShas: report.policyShas,
  instrumentShas: report.instrumentShas,
}, null, 2));
console.log(`wrote ${path.relative(ROOT, OUT)}`);
