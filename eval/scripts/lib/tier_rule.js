'use strict';
/**
 * tier_rule.js — the ONE implementation of "score + knockouts -> tier".
 *
 * Two implementations of one rule is the defect this programme has already paid for twice: a second copy in a
 * re-score script (severity_rank.js exists to prevent it) and a second copy in a checker (`verify_routing_contract.js`
 * re-implemented deriveTier, and drifted from it unnoticed for weeks). This module is the single source; the exporter
 * and every checker import it.
 *
 * The rule is the SHIPPING rule, not a noise floor: `score >= 6.0` with `script >= 9.0` and `ph >= 7.0`
 * (AGENTS: the 335 band is the judge's noise floor and is never a shipping bar).
 */

const TIER_BOUNDS = { EXCELLENT: 9.0, GOOD: 7.5, ACCEPTABLE: 6.0 };
const KNOCKOUT = { script: 9.0, placeholder: 7.0 };

/**
 * @param {number|null} score 0-10 overall score, or null when the cell could not be scored
 * @param {{script_fidelity?:number, placeholder_markup_integrity?:number}|null} sub sub-scores, 0-10
 * @param {boolean} knockout hard veto from any source (deterministic, judge, or a whole-cell language failure)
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

const TIER_RANK = { EXCELLENT: 4, GOOD: 3, ACCEPTABLE: 2, NOT_RECOMMENDED: 1, NOT_EVALUATED: 0 };

module.exports = { TIER_BOUNDS, KNOCKOUT, TIER_RANK, deriveTier };
