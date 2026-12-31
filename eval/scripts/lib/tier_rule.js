'use strict';
/**
 * tier_rule.js — the ONE implementation of "rating -> tier".
 *
 * Two rating regimes exist in this programme, and both live here so the exporter and every checker import the same
 * constants instead of restating them:
 *
 *  - v3 small-hybrid (operator decision 2026-12-13, FINAL RATING RULE): NO 0-10 score.
 *      harmRate = harm / (N x 100), from the severity ladder (severity_rank.js), LOWER IS BETTER.
 *      NOT_RECOMMENDED when the cell is a language_failure, script_fidelity < 9.0 or placeholder_markup_integrity < 7.0;
 *      otherwise EXCELLENT <= 0.0231, GOOD <= 0.0687, ACCEPTABLE <= 0.1205, above 0.1205 NOT_RECOMMENDED.
 *      The cuts are the rebuilt quantile anchors' 9.0 / 7.5 / 6.0 equivalents in harm units (6.0 <=> 0.1205,
 *      7.5 <=> 0.0687, 9.0 <=> 0.0231), a declared repricing in harm units, not an externally validated quality scale.
 *  - v2 legacy: a 0-10 score with bounds 9.0 / 7.5 / 6.0, kept for the historical dataset and its gates.
 *
 * The knockout is NOT a restatement of the score: for the small-hybrid tier it is language-failure ONLY. The
 * any-critical-row veto was measured (~120 languages move regardless of score) and rejected by the operator.
 */

const TIER_BOUNDS = { EXCELLENT: 9.0, GOOD: 7.5, ACCEPTABLE: 6.0 };
const HARM_RATE_BOUNDS = { EXCELLENT: 0.0231, GOOD: 0.0687, ACCEPTABLE: 0.1205 };
const KNOCKOUT = { script: 9.0, placeholder: 7.0 };

/**
 * Legacy v2: 0-10 score (higher is better) + sub-scores + knockout -> tier.
 * @param {number|null} score 0-10 overall score, or null when the cell could not be scored
 * @param {{script_fidelity?:number, placeholder_markup_integrity?:number}|null} sub sub-scores, 0-10
 * @param {boolean} knockout hard veto from any source
 */
function deriveTier(score, sub, knockout) {
  if (typeof score !== 'number') return 'NOT_EVALUATED';
  const script = sub && typeof sub.script_fidelity === 'number' ? sub.script_fidelity : 10;
  const ph = sub && typeof sub.placeholder_markup_integrity === 'number' ? sub.placeholder_markup_integrity : 10;
  if (knockout || script < KNOCKOUT.script || ph < KNOCKOUT.placeholder) return 'NOT_RECOMMENDED';
  if (score >= TIER_BOUNDS.EXCELLENT) return 'EXCELLENT';
  if (score >= TIER_BOUNDS.GOOD) return 'GOOD';
  if (score >= TIER_BOUNDS.ACCEPTABLE) return 'ACCEPTABLE';
  return 'NOT_RECOMMENDED';
}

/**
 * v3 small-hybrid FINAL RATING RULE: harmRate (lower is better) + sub-scores + language-failure knockout -> tier.
 * @param {number|null} harmRate harm / (N x 100); null/undefined when the cell has no evidence
 * @param {{script_fidelity?:number, placeholder_markup_integrity?:number}|null} sub sub-scores, 0-10
 * @param {boolean} knockout language-failure veto (the only blunt knockout the operator adopted)
 */
function deriveTierFromHarmRate(harmRate, sub, knockout) {
  if (typeof harmRate !== 'number' || !Number.isFinite(harmRate)) return 'NOT_EVALUATED';
  const script = sub && typeof sub.script_fidelity === 'number' ? sub.script_fidelity : 10;
  const ph = sub && typeof sub.placeholder_markup_integrity === 'number' ? sub.placeholder_markup_integrity : 10;
  if (knockout || script < KNOCKOUT.script || ph < KNOCKOUT.placeholder) return 'NOT_RECOMMENDED';
  if (harmRate <= HARM_RATE_BOUNDS.EXCELLENT) return 'EXCELLENT';
  if (harmRate <= HARM_RATE_BOUNDS.GOOD) return 'GOOD';
  if (harmRate <= HARM_RATE_BOUNDS.ACCEPTABLE) return 'ACCEPTABLE';
  return 'NOT_RECOMMENDED';
}

const TIER_RANK = { EXCELLENT: 4, GOOD: 3, ACCEPTABLE: 2, NOT_RECOMMENDED: 1, NOT_EVALUATED: 0 };

module.exports = {
  TIER_BOUNDS, HARM_RATE_BOUNDS, KNOCKOUT, TIER_RANK,
  deriveTier, deriveTierFromHarmRate,
};
