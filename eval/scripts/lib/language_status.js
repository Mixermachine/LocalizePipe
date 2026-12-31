#!/usr/bin/env node
/**
 * Language status: the policy file that says a language is not shipped from local models.
 *
 * Why this is separate from the acceptance rule and from the routing dataset:
 *  - the acceptance rule answers "may this candidate be used?", never "is this language supported?";
 *  - the routing dataset is *derived* (regenerated from verdicts), so writing a decision into it would be
 *    overwritten the next time it is generated;
 *  - a policy is data and survives regeneration. This file is the policy.
 *
 * Current use: `cnr-Cyrl` is marked `non-working` by operator decision (2026-12-07) after four candidate
 * directives all measured at or worse than an empty baseline on the live instrument, and the shipped directive
 * measured 11 severity-harm points worse than no directive. It must not be routed, and it must not be measured
 * again until someone re-opens it deliberately. It may still be offered through online LLMs later, which is why
 * the status is `non-working` (local) rather than `unsupported-language`.
 *
 * The file is policy, so it is read, not computed. Editing it is a decision and belongs in a commit message.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const DEFAULT_FILE = path.join(ROOT, 'eval', 'language_status.json');

/** Statuses that mean "do not route and do not measure". */
const NON_WORKING = new Set(['non-working', 'unsupported-local']);

function load(file = DEFAULT_FILE) {
  if (!fs.existsSync(file)) return { file, version: null, statuses: {}, excluded: new Set(), sha256: null };
  const raw = fs.readFileSync(file);
  const parsed = JSON.parse(raw.toString('utf8'));
  const statuses = parsed.statuses || {};
  const excluded = new Set();
  for (const [tag, entry] of Object.entries(statuses)) {
    if (!entry || typeof entry !== 'object') continue;
    if (!NON_WORKING.has(entry.status)) continue;
    if (entry.excludeFromRuns === false) continue;
    excluded.add(tag);
  }
  return {
    file,
    version: parsed.version || null,
    statuses,
    excluded,
    sha256: require('crypto').createHash('sha256').update(raw).digest('hex'),
  };
}

/** Why a tag is excluded, for a log line that a reader can act on. */
function reasonFor(status, tag) {
  const entry = status.statuses[tag];
  if (!entry) return null;
  return entry.reason || entry.status;
}

function isExcluded(status, tag) {
  return Boolean(status && status.excluded.has(tag));
}

module.exports = { load, isExcluded, reasonFor, NON_WORKING, DEFAULT_FILE };
