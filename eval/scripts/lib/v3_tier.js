'use strict';
/**
 * v3_tier.js — turn a v3 verdict into the quantities the FINAL RATING RULE consumes (operator, 2026-12-13).
 *
 * v3 records per-row codes and severities, not the v2 sub-scores. This module is the declared bridge. It is
 * deliberately explicit about what it does NOT do: it does not invent a script or placeholder measurement, it derives
 * them from evidence v3 already records (`script_gate`, `language_rows`, `code_totals`, `deterministic_findings`).
 *
 * There is NO 0-10 score. The rating is `harmRate = harm / (N x 100)` where harm comes from severity_rank.js — the
 * single ladder implementation — never recomputed here. The tier comes from tier_rule.js (the single rule). The old
 * quantile anchors (code-only ranking, mixed-instrument fit) and the naive 10*(1-harmRate) score are gone; they were
 * measured and rejected in the 2026-12-13 review.
 */
const path = require('path');
const { loadLadder, rowRanks, harmOf } = require('./severity_rank');
const { deriveTierFromHarmRate } = require('./tier_rule');

const LADDER_PATH = path.resolve(__dirname, '..', '..', 'steering', 'severity_ladder.json');

// Codes whose presence is a markup/placeholder integrity defect. The list is declared, not inferred, because a
// knockout that silently varies with the judge's vocabulary is not a rule.
const PLACEHOLDER_CODES = new Set([
  'missing', 'added-token', 'added-tag', 'tag-mismatch', 'tag-count-mismatch', 'reordered',
  'placeholder', 'format_markup', 'positional-index-mismatch', 'positional-conversion-mismatch',
  'icu-structure-mismatch',
]);

const clamp10 = x => Math.max(0, Math.min(10, x));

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
 * The quantities the final rating rule consumes, from one v3 verdict.
 * @param {object} v a v3 verdict
 * @param {object} [ladder] preloaded ladder
 * @returns {{N:number, harm:number, harmRate:number, script_fidelity:number, placeholder_markup_integrity:number,
 *            knockout:boolean, tier:string}}
 */
function quantities(v, ladder) {
  const L = ladder || loadLadder(LADDER_PATH);
  const N = (v.index && v.index.N) || (v.rows || []).length || 44;
  const cost0 = L.costOf(0) || 100;
  // A whole-cell language failure has no rankable rows, so a rank-based rate would read the absence of rows as
  // perfection. It is the worst possible outcome, not the best: harmRate 1, script 0, knockout true.
  if (v.status === 'language_failure') {
    const sub = { script_fidelity: 0, placeholder_markup_integrity: placeholderIntegrity(v) };
    return {
      N, harm: N * cost0, harmRate: 1,
      ...sub,
      knockout: true,
      tier: deriveTierFromHarmRate(1, sub, true),
    };
  }
  const ranks = rowRanks(v, null, L);
  const counts = [0, 0, 0, 0, 0];
  for (const [, r] of ranks) counts[r]++;
  const harm = harmOf(counts, L.costOf);
  const harmRate = harm / (N * cost0);
  const sub = { script_fidelity: scriptFidelity(v), placeholder_markup_integrity: placeholderIntegrity(v) };
  const knockout = false;
  return {
    N, harm, harmRate,
    ...sub,
    knockout,
    tier: deriveTierFromHarmRate(harmRate, sub, knockout),
  };
}

module.exports = { quantities, scriptFidelity, placeholderIntegrity, PLACEHOLDER_CODES };
