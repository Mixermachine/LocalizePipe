#!/usr/bin/env node
/**
 * pool_v3.js — the v3 instrument's pool-side rules, as pure functions.
 *
 * judge_pool.js is 1300 lines of console, panel and process supervision, and almost none of it is about
 * the instrument. Porting v3 in place would mean editing that file in six places at once with no way to
 * test a single rule on its own — which is how the earlier attempt-key and invalid-response bugs were born.
 *
 * So the decisions live here: what counts as already judged, how an attempt is keyed, what a stored
 * manifest permits, what a v3 verdict must contain before it is written, and how a simulated verdict
 * differs from a real one. The pool calls these; the suite checks these without a panel, a child process
 * or a provider.
 *
 * Nothing here reads or writes files except through the paths it is given, and nothing here calls a model.
 */

const crypto = require('crypto');
const judgeV3 = require('./judge_v3');

const SCHEMA_VERSION = 3;
const PROMPT_VERSION = 'v3-rows-status';

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The exact bytes are what a provider sees, so the hash must be of the exact bytes. */
function promptSha256(prompt) {
  return typeof prompt === 'string' && prompt.length ? sha256(prompt) : null;
}

// ------------------------------------------------------------------ identity of one attempt

/**
 * Lifetime accounting is per input, not per cell: the translation's sha identifies the text, and the
 * instrument's sha identifies the questions asked about it. Keying on both is what makes a threshold
 * change a new question rather than a resumption of answers to the old one.
 */
function attemptKey({ family, tag, translationSha, instrumentSha, replicate }) {
  if (!family || !tag) throw new Error('attemptKey: family and tag are required');
  const text = String(translationSha || 'nosha').slice(0, 12);
  const instrument = String(instrumentSha || 'noinst').slice(0, 8);
  // A replicate is the same translation asked the same question a second time, to measure judge noise.
  // Without this component the second judgement is indistinguishable from the first and resume will
  // skip it or repeat it, depending on which side of the check you look at.
  const rep = replicate === undefined || replicate === null || replicate === '' ? '' : `~r${replicate}`;
  return `${family}/${tag}@${text}#${instrument}${rep}`;
}

/** The v2 key, still needed so a pool upgrading mid-run can find its own history. */
function legacyKey({ family, tag, translationSha }) {
  return `${family}/${tag}@${String(translationSha || 'nosha').slice(0, 12)}`;
}

/**
 * A stored legacy key matches a new key when it is the new key's prefix up to the `#`. Prefix matching is
 * deliberately one-directional: a legacy entry may serve a new key, but a new entry must never be matched
 * by a legacy lookup, or --unblock on an old key would clear a run that was never attempted.
 */
function keyMatchesLegacy(storedKey, wantedLegacy) {
  if (typeof storedKey !== 'string' || typeof wantedLegacy !== 'string') return false;
  return storedKey === wantedLegacy || storedKey.startsWith(`${wantedLegacy}#`);
}

/** Exact key first, then the legacy prefix — otherwise every pre-upgrade blocked cell is re-judged. */
function lookupBlocked(store, key, legacy) {
  if (!store || typeof store !== 'object') return null;
  if (store[key]) return store[key];
  if (!legacy) return null;
  for (const [storedKey, value] of Object.entries(store)) {
    if (keyMatchesLegacy(storedKey, legacy)) return value;
  }
  return null;
}

// ------------------------------------------------------------------ true or false: was this judged?

/**
 * Why a verdict may not be counted as "already judged".
 *
 * The v2 pool counted a cell as judged when a verdict existed with a reviewer model and a matching
 * translation sha (`judge_pool.js:415-427`). Under v3 that is wrong in three separate ways, and each one
 * has a different consequence:
 *
 *   - a verdict from another instrument answers different questions, so skipping it silently leaves the
 *     cell unanswered while the summary reports a complete run;
 *   - a v2 verdict has no row labels at all; treating it as judged would mix instruments inside one tree;
 *   - a verdict with no schema is older than the current shape, and its index was computed elsewhere.
 *
 * The caller decides what to do with each answer. This function only refuses to call them all "judged".
 */
function resumeDecision({ verdict, translationSha, instrumentSha, policySha, replicate, acceptedInstruments, acceptedPoliciesIn } = {}) {
  if (!verdict || typeof verdict !== 'object') return 'absent';
  const wantRep = replicate === undefined || replicate === null || replicate === '' ? null : String(replicate);
  const haveRep = verdict.replicate === undefined || verdict.replicate === null || verdict.replicate === '' ? null : String(verdict.replicate);
  if (wantRep !== haveRep) return 'different-replicate';
  const schema = Number(verdict.verdict_schema_version);
  if (schema !== SCHEMA_VERSION) return 'wrong-schema';
  if (!Array.isArray(verdict.rows) || verdict.rows.length === 0 || !verdict.index) return 'incomplete';
  if (!translationSha || verdict.translation_sha256 !== translationSha) return 'stale-translation';
  // A declared superset: the tree may hold verdicts from an older instrument that differs only in what it
  // accepted (parser tolerances), not in what it asked. The caller passes the accepted set explicitly.
  const accepted = acceptedInstruments && acceptedInstruments.size
    ? acceptedInstruments
    : new Set(instrumentSha ? [instrumentSha] : []);
  if (!verdict.instrument_sha256 || !accepted.has(verdict.instrument_sha256)) return 'different-instrument';
  // The policy is part of the same upgrade: the currency severity changed, the questions did not.
  if (policySha && verdict.policy_sha256) {
    const acceptedPolicies = acceptedPoliciesIn || (acceptedInstruments && acceptedInstruments.policies) || null;
    const ok = acceptedPolicies && acceptedPolicies.size
      ? acceptedPolicies.has(verdict.policy_sha256)
      : verdict.policy_sha256 === policySha;
    if (!ok) return 'different-policy';
  }
  return 'judged';
}

/**
 * The manifest is written once per tree. Its whole purpose is that a resumed run cannot silently inherit
 * answers produced under different questions, so a missing or unreadable manifest is a refusal, not a
 * warning: an empty tree is the only case where "no manifest" is legitimate, and the caller knows that.
 */
function buildManifest({ instrumentSha, policySha, promptVersion, thresholdsSha, minorCredit }) {
  const fields = { instrumentSha, policySha, promptVersion: promptVersion || PROMPT_VERSION, thresholdsSha, minorCredit };
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === '') throw new Error(`buildManifest: ${k} is required`);
  }
  return { ...fields, schema: SCHEMA_VERSION, createdAt: new Date().toISOString() };
}

/** Returns null when compatible, or the name of the first field that differs. */
function manifestMismatch(stored, current) {
  if (!stored || typeof stored !== 'object') return 'missing';
  for (const key of ['schema', 'instrumentSha', 'policySha', 'promptVersion', 'thresholdsSha', 'minorCredit']) {
    if (String(stored[key]) !== String(current[key])) return key;
  }
  return null;
}

// ------------------------------------------------------------------ outcome classification

/**
 * The pool's supervisor has three outcomes today: done, throttled, failed. v3 needs a fourth, because a
 * model that answers in prose has not failed — it gave an unusable answer, and the difference matters:
 * `failed` blocks the cell and exits non-zero, while `invalid` is retried, recorded, and reported.
 * Merging them is how a whole run would be declared broken by one malformed answer.
 */
function poolOutcome({ ok, errors, throttled, attempts, maxAttempts }) {
  if (ok) return 'done';
  if (throttled) return attempts < maxAttempts ? 'retry' : 'throttled';
  if (Array.isArray(errors) && errors.length) return attempts < maxAttempts ? 'retry' : 'invalid';
  return attempts < maxAttempts ? 'retry' : 'failed';
}

/** Exit codes: invalid cells are evidence of a bad run, so they must not exit 0 as if complete. */
function exitCode({ done, failed, invalid, stopped, blocked, target }) {
  if (stopped === 'lost the allowance lock') return 4;
  if (failed > 0) return 2;
  if (invalid > 0) return 3;
  if (blocked > 0) return 1;
  if (typeof target === 'number' && done < target) return 1;
  return 0;
}

// ------------------------------------------------------------------ the verdict itself

/**
 * Assemble the v3 verdict. Every number a colour later depends on is computed here from row labels, never
 * taken from the model: the model's own summary is kept in `judge_self_report` for diagnosis and is not
 * read by anything that decides.
 */
function buildV3Verdict({ tag, family, job, parsed, merged, index, slotIssues, policy, thresholds, judgeId, judgeThinking, usage, promptSha, promptVersion, instrumentSha, policySha, simulated, languageConfidence }) {
  if (!parsed || !Array.isArray(merged) || !index) throw new Error('buildV3Verdict: parsed, merged and index are required');
  const unknown = judgeV3.takeUnknownIssueTypes();
  if (unknown.length) throw new Error(`unknown deterministic finding type(s) ${unknown.join(', ')}`);
  // Counted per affected row, not per claim: a row may legitimately carry two findings of one code, and a
  // total that exceeds the row count reads as duplication to anyone using it.
  const codeTotals = {};
  for (const row of merged) {
    const seen = new Set();
    for (const c of row.codes || []) {
      const k = `${c.code}:${c.source}`;
      if (seen.has(k)) continue;
      seen.add(k);
      codeTotals[k] = (codeTotals[k] || 0) + 1;
    }
  }
  const detCritical = merged.filter(r => r.veto_source === 'deterministic' || r.veto_source === 'both').length;
  const judgeCritical = merged.filter(r => r.veto_source === 'judge' || r.veto_source === 'both').length;
  const languageFailure = parsed.status === 'language_failure';
  const wrongLanguageRows = languageFailure
    ? ((parsed.languageRows && (parsed.languageRows.wrong + parsed.languageRows.untranslated)) || 0)
    : merged.filter(r => (r.codes || []).some(c => ['wrong_language', 'untranslated'].includes(c.code))).length;
  const gate = judgeV3.scriptGateCell(tag, job.rows || []);
  return {
    target_tag: tag,
    status: parsed.status,
    rows: merged,
    index,
    defect_counts: { critical: index.C, major: index.M, minor: index.m, uncertain: index.U },
    code_totals: codeTotals,
    wrong_language_rows: wrongLanguageRows,
    language_rows: languageFailure ? (parsed.languageRows || null) : null,
    judge_warnings: parsed.warnings || [],
    veto_sources: languageFailure
      ? { judge_rows: index.C, deterministic_rows: detCritical }
      : { judge_rows: judgeCritical, deterministic_rows: detCritical },
    veto_source: languageFailure ? (detCritical > 0 ? 'both' : 'judge') : index.veto_source,
    deterministic_findings: slotIssues || [],
    script_gate: gate,
    abstain: gate.failed === true,
    minor_credit: thresholds.minorCredit,
    single_form_rows: (job.rows || []).filter(r => r.singleForm).map(r => r.row),
    sampling: { temperature: null, uncontrolled: true },
    simulated: Boolean(simulated),
    timestamp: new Date().toISOString(),
    judge_usage: usage || null,
    // The CLI's resume gate requires these two; a pool verdict without them is re-judged as unreadable.
    language_confidence: languageConfidence != null ? languageConfidence : null,
    translation_provenance: (job && job.provenance) || null,
    reviewer_model: simulated ? `simulated/${judgeId}` : judgeId,
    reviewer_thinking: judgeThinking,
    eval_model_slug: family,
    prompt_version: promptVersion || PROMPT_VERSION,
    prompt_sha256: promptSha || null,
    verdict_schema_version: SCHEMA_VERSION,
    policy_sha256: policySha,
    instrument_sha256: instrumentSha,
    translation_sha256: (job && job.sha256) || null,
  };
}

/**
 * A simulated verdict exists so the panel, the reconciler and the page can be exercised at full size
 * without spending anything. It must therefore be *identifiable*, and identifiable from the file alone:
 * a marker that only the writing process knows is not a marker.
 */
function simulateV3Verdict({ tag, family, job, thresholds, instrumentSha, policySha }) {
  const n = (job.rows || []).length;
  // `indexOf` reads `r` (row) and `v` (severity) — the same compact shape mergeRows produces.
  const rows = (job.rows || []).map(r => ({ r: r.row, v: 'ok', codes: [], veto: false, veto_source: null }));
  const index = judgeV3.indexOf(rows, n, { minorCredit: thresholds.minorCredit, criticalVetoShare: thresholds.criticalVetoShare });
  return buildV3Verdict({
    tag, family, job: { ...job, rows },
    parsed: { status: 'ok', rows, warnings: [] },
    merged: rows, index, slotIssues: [], thresholds,
    judgeId: 'simulate', judgeThinking: 'none', usage: null,
    promptSha: null, instrumentSha, policySha, simulated: true,
  });
}

/** True for any verdict written by --simulate. A mixed tree is rejected by the reports as well. */
function isSimulated(verdict) {
  return Boolean(verdict && (verdict.simulated === true || String(verdict.reviewer_model || '').startsWith('simulated/')));
}

module.exports = {
  SCHEMA_VERSION, PROMPT_VERSION,
  sha256, promptSha256,
  attemptKey, legacyKey, keyMatchesLegacy, lookupBlocked,
  resumeDecision, buildManifest, manifestMismatch,
  poolOutcome, exitCode,
  buildV3Verdict, simulateV3Verdict, isSimulated,
};
