#!/usr/bin/env node
'use strict';
/**
 * The severity ladder as executable analysis policy, in ONE place.
 *
 * These functions were copied inside `decide_steering_arms.js`. Copying them again into a re-score script would have
 * recreated exactly the defect this programme already paid for: two implementations of one rule, disagreeing on the
 * corpus, with the report being the one people read (state rule 26). The re-score and the decision now call the same
 * code.
 *
 * The ladder is analysis policy, not judge instrumentation: `eval/judge_policy_v3.json` is bound by sha into every
 * stored verdict, so ranking codes there would fork the instrument that produced the evidence.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..', '..');

function loadLadder(file) {
  const p = file || path.join(ROOT, 'eval', 'steering', 'severity_ladder.json');
  if (!fs.existsSync(p)) throw new Error(`no severity ladder at ${p}`);
  const raw = fs.readFileSync(p, 'utf8');
  const j = JSON.parse(raw);
  const byCode = new Map();
  for (const r of j.rank) for (const c of r.codes || []) byCode.set(c, r.rank);
  const cost = j.cost || {};
  const costOf = rank => Number(cost[String(rank)] ?? 0);
  return {
    json: j, sha256: crypto.createHash('sha256').update(raw).digest('hex'),
    byCode, costOf, version: j.ladderVersion,
    harmOf: counts => harmOf(counts, costOf),
  };
}

/**
 * Worst ladder rank per row, with the row's own severity folded in.
 *
 * Without severity a `critical` meaning row and a `major` meaning row both ranked 1, so the transfer §7c-bis declares
 * an improvement (critical -> major, same code) produced harmDrop = 0 and was refused. A code with no ladder rank was
 * skipped entirely, so replacing a ranked defect by an unranked one counted as an improvement.
 *
 * Ranking: critical = codeRank - 1 (clamped 0), major = codeRank, minor/ok = codeRank + 1 (clamped 4). An unranked
 * code is the worst outcome and is reported, never silently ignored.
 */
function rowRanks(v, unrankedOut, ladder) {
  const m = new Map();
  if (v.status === 'language_failure') return m;
  for (const row of v.rows || []) {
    if (row.v === 'language_failure') continue;
    let worst = 4;
    for (const c of row.codes || []) {
      const codeRank = c && c.code ? ladder.byCode.get(c.code) : undefined;
      if (codeRank === undefined) {
        if (unrankedOut) unrankedOut.add(String((c && c.code) || 'unknown'));
        worst = 0;
        continue;
      }
      const severity = String(row.v || '');
      // Rank 0 codes clamp, so critical and major were identical and a critical->major downgrade in an unreadable
      // row produced no rank change at all. The operator order says such a downgrade IS an improvement (§7c-A), so a
      // major rank-0 defect occupies rank 1.
      const adjusted = severity === 'critical' ? Math.max(0, codeRank - 1)
        : severity === 'major' ? (codeRank === 0 ? 1 : codeRank)
          : Math.min(4, codeRank + 1);
      if (adjusted < worst) worst = adjusted;
    }
    if (String(row.v) === 'critical' && !(row.codes || []).length) worst = 0;
    m.set(Number(row.r), worst);
  }
  return m;
}
const harmOf = (counts, costOf) => counts.reduce((s, n, rank) => s + n * costOf(rank), 0);

function binomialTwoSided(b, c) {
  const n = b + c;
  if (n === 0) return 1;
  const logFact = x => { let s = 0; for (let i = 2; i <= x; i++) s += Math.log(i); return s; };
  const k = Math.min(b, c);
  const ln = logFact(n);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(ln - logFact(i) - logFact(n - i) - n * Math.log(2));
  return Math.min(1, 2 * tail);
}

function holm(pvals) {
  const m = pvals.length;
  if (!m) return [];
  const order = pvals.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const adj = new Array(m).fill(1);
  let running = 0;
  order.forEach((entry, rank) => {
    running = Math.max(running, Math.min(1, entry.p * (m - rank)));
    adj[entry.i] = running;
  });
  return adj;
}


/**
 * Ladder dominance, in ONE place and with the ladder's own formula:
 *   for every rank k: H_cand[k] <= H_base[k] + sum_{j<k}(H_base[j] - H_cand[j])
 * No max(0,...) clamp: the text does not have one, and clamping relaxes the rule exactly when a worse rank got
 * worse. This file previously held none of the three implementations in the repo - decide_steering_arms.js:622,
 * decide_steering_arms.js:935 (which slices Hc instead of Hb) and rescore_multiscript.js:132 (which clamps) - so the
 * same cell could be dominant in one script and not in another. Callers should move here; the divergence is recorded
 * in the state file rather than silently "fixed" in a place that would change stored decisions.
 */
function dominanceOk(Hb, Hc) {
  return [0, 1, 2, 3, 4].every(k => {
    let paid = 0;
    for (let j = 0; j < k; j++) paid += Hb[j] - Hc[j];
    return Hc[k] <= Hb[k] + paid;
  });
}

module.exports = { loadLadder, rowRanks, harmOf, binomialTwoSided, holm, dominanceOk };
