'use strict';
/**
 * v3_tier.js — turn a v3 verdict into the quantities `deriveTier` consumes.
 *
 * v3 records per-row codes and severities, not the v2 sub-scores. This module is the declared bridge. It is
 * deliberately explicit about what it does NOT do: it does not invent a script or placeholder measurement, it derives
 * them from evidence v3 already records (`script_gate`, `language_rows`, `code_totals`, `deterministic_findings`).
 *
 * TWO score mappings exist, both measured, and the plan's D decision is to show them side by side rather than pick:
 *   naive     score = 10 × (1 − harm / (N × cost0))          median 9.6, 72.6 % of cells >= 9 (generous)
 *   quantile  piecewise-linear over harmRate -> v2 score,    reproduces the v2 distribution (median 5.09)
 * Harm itself comes from severity_rank.js — the single ladder implementation — never recomputed here.
 */
const path = require('path');
const { loadLadder, rowRanks, harmOf } = require('./severity_rank');

const LADDER_PATH = path.resolve(__dirname, '..', '..', 'steering', 'severity_ladder.json');

// Anchors recorded by analyse_routing_score_calibration.js (regen-2026-12-04), harmRate -> v2 score.
const QUANTILE_ANCHORS = [
  [0.0011, 10], [0.0075, 8.89], [0.0143, 7.91], [0.0398, 5.09],
  [0.1107, 1.5], [0.3464, 1], [0.8034, 1],
];

// Codes whose presence is a markup/placeholder integrity defect. The list is declared, not inferred, because a
// knockout that silently varies with the judge's vocabulary is not a rule.
const PLACEHOLDER_CODES = new Set([
  'missing', 'added-token', 'added-tag', 'tag-mismatch', 'tag-count-mismatch', 'reordered',
  'placeholder', 'format_markup', 'positional-index-mismatch', 'positional-conversion-mismatch',
  'icu-structure-mismatch',
]);

const clamp10 = x => Math.max(0, Math.min(10, x));

function scoreNaive(harmRate) {
  return clamp10(10 * (1 - harmRate));
}

/** Piecewise-linear interpolation over the recorded anchors; flat at both ends. */
function scoreQuantile(harmRate) {
  const a = QUANTILE_ANCHORS;
  if (harmRate <= a[0][0]) return a[0][1];
  if (harmRate >= a[a.length - 1][0]) return a[a.length - 1][1];
  for (let i = 1; i < a.length; i++) {
    const [x0, y0] = a[i - 1];
    const [x1, y1] = a[i];
    if (harmRate <= x1) {
      const t = (harmRate - x0) / (x1 - x0 || 1);
      return Math.round((y0 + t * (y1 - y0)) * 100) / 100;
    }
  }
  return a[a.length - 1][1];
}

/**
 * Script fidelity, derived from what v3 records.
 *   language_failure              -> 0   (the whole cell is the wrong language)
 *   script_gate.applicable        -> 10 × (1 − failing rows / rows)
 *   otherwise                     -> 10 × (1 − wrong-language+untranslated rows / N)
 * A cell with no evidence of language drift scores 10, which is what the v2 sub-score meant.
 */
function scriptFidelity(v) {
  const N = (v.index && v.index.N) || (v.rows || []).length || 44;
  if (v.status === 'language_failure') return 0;
  const g = v.script_gate;
  if (g && g.applicable && typeof g.rows_failing === 'number') {
    return clamp10(10 * (1 - g.rows_failing / (g.row_count || N)));
  }
  const lr = v.language_rows || {};
  const bad = (lr.wrong || v.wrong_language_rows || 0) + (lr.untranslated || 0);
  return clamp10(10 * (1 - bad / N));
}

/** Placeholder/markup integrity: declared defect codes, as a share of rows. */
function placeholderIntegrity(v) {
  const N = (v.index && v.index.N) || (v.rows || []).length || 44;
  let defects = 0;
  for (const [key, count] of Object.entries(v.code_totals || {})) {
    const code = key.split(':')[0];
    if (PLACEHOLDER_CODES.has(code)) defects += Number(count) || 0;
  }
  // Deterministic findings are evidence in their own right even when no judge code was raised.
  const det = new Set();
  for (const f of v.deterministic_findings || []) {
    for (const issue of f.issues || []) if (PLACEHOLDER_CODES.has(issue.type)) det.add(f.row);
  }
  defects = Math.max(defects, det.size);
  return clamp10(10 * (1 - defects / N));
}

/**
 * @param {object} v a v3 verdict
 * @param {'naive'|'quantile'} mode
 * @param {object} [ladder] preloaded ladder
 */
function quantities(v, mode, ladder) {
  const L = ladder || loadLadder(LADDER_PATH);
  const N = (v.index && v.index.N) || (v.rows || []).length || 44;
  const cost0 = L.costOf(0) || 100;
  // A whole-cell language failure has no rankable rows, so a rank-based score would read the absence of rows as
  // perfection and score it 10. It is the worst possible outcome, not the best: score 0, harmonic rate 1.
  if (v.status === 'language_failure') {
    return {
      mode, N, harm: N * cost0, harmRate: 1, score: 0,
      script_fidelity: 0,
      placeholder_markup_integrity: placeholderIntegrity(v),
      veto: true,
    };
  }
  const ranks = rowRanks(v, null, L);
  const counts = [0, 0, 0, 0, 0];
  for (const [, r] of ranks) counts[r]++;
  const harm = harmOf(counts, L.costOf);
  const harmRate = harm / (N * cost0);
  const score = mode === 'quantile' ? scoreQuantile(harmRate) : scoreNaive(harmRate);
  return {
    mode, N, harm, harmRate,
    score,
    script_fidelity: scriptFidelity(v),
    placeholder_markup_integrity: placeholderIntegrity(v),
    // v3's own veto is `any critical row` (veto_share_threshold 0) plus a whole-cell language failure. It is NOT
    // the v2 script/ph knockout and must not be presented as one.
    veto: Boolean(v.index && v.index.veto) || v.status === 'language_failure',
  };
}

module.exports = { quantities, scoreNaive, scoreQuantile, scriptFidelity, placeholderIntegrity, QUANTILE_ANCHORS, PLACEHOLDER_CODES };
