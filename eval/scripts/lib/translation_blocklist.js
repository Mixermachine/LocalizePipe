#!/usr/bin/env node
/**
 * The translation blocklist: a reviewed policy file plus the code that reads it.
 *
 * The policy is data (`eval/translation_blocklist.json`), never a derived report, because a report is regenerated and
 * a policy is not. Every entry carries the exact generations that justify it, keyed by translation sha, so the claim
 * "no generation ever produced a usable row" can be re-checked against the verdicts instead of believed.
 *
 * Deliberate constraints:
 *  - the unit is (model family, language tag); a language blocked on one model may be fine on another;
 *  - generations are counted by translation sha, never by verdict-directory count: staged and carried verdicts reuse a
 *    single translation, and counting them would manufacture the four failures the rule needs;
 *  - an operational failure (host startup, VRAM, network, token-repeat abort) is not a capability finding and never
 *    contributes to a block;
 *  - a completed cell is always reused, blocked or not: the blocklist stops work that has not happened yet, it does not
 *    delete evidence that exists.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const DEFAULT_FILE = path.join(ROOT, 'eval', 'translation_blocklist.json');
const DECISIONS = new Set(['blocked']);
const THRESHOLD = 4;

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** Parse `--allow-blocked=a:tag,b:tag` into a set of `family:tag` keys. */
function parseOverrides(value) {
  const out = new Set();
  if (!value) return out;
  for (const raw of String(value).split(',')) {
    const item = raw.trim();
    if (!item) continue;
    const [family, tag, ...rest] = item.split(':');
    if (!family || !tag || rest.length) throw new Error(`malformed override "${item}"; expected family:tag`);
    out.add(`${family}:${tag}`);
  }
  return out;
}

function validate(manifest, file) {
  const problems = [];
  const where = path.relative(ROOT, file);
  if (!manifest || typeof manifest !== 'object') throw new Error(`${where}: not an object`);
  if (!manifest.ruleVersion) problems.push('ruleVersion is missing');
  if (!Array.isArray(manifest.blocked)) problems.push('blocked must be an array');
  if (!Array.isArray(manifest.watch)) problems.push('watch must be an array');
  const seen = new Set();
  for (const [listName, list] of [['blocked', manifest.blocked || []], ['watch', manifest.watch || []]]) {
    for (const entry of list) {
      const key = `${entry.family}:${entry.tag}`;
      if (!entry.family || !entry.tag) problems.push(`${listName}: entry without family/tag`);
      if (seen.has(key)) problems.push(`${listName}: duplicate pair ${key}`);
      seen.add(key);
      if (listName === 'blocked') {
        if (entry.decision && !DECISIONS.has(entry.decision)) problems.push(`${key}: unknown decision "${entry.decision}"`);
        if (!Array.isArray(entry.evidence) || entry.evidence.length < THRESHOLD) {
          problems.push(`${key}: blocked on fewer than ${THRESHOLD} recorded generations`);
        }
        for (const e of entry.evidence || []) {
          if (!/^[0-9a-f]{64}$/.test(String(e.translationSha256 || ''))) problems.push(`${key}: evidence without a translation sha`);
          if (!e.run) problems.push(`${key}: evidence without a run`);
        }
        if (!(Number(entry.maxOkEver) === 0)) problems.push(`${key}: blocked although a generation produced ${entry.maxOkEver} usable rows`);
      } else {
        if (!entry.reason) problems.push(`${key}: watch entry without a reason`);
      }
    }
  }
  if (problems.length) throw new Error(`${where}: ${problems.slice(0, 6).join('; ')}${problems.length > 6 ? ` (+${problems.length - 6})` : ''}`);
  return manifest;
}

function load(file = DEFAULT_FILE) {
  if (!fs.existsSync(file)) throw new Error(`no blocklist at ${path.relative(ROOT, file)}`);
  const sha256 = sha256File(file);
  const manifest = validate(JSON.parse(fs.readFileSync(file, 'utf8')), file);
  const blocked = new Map();
  for (const entry of manifest.blocked) blocked.set(`${entry.family}:${entry.tag}`, entry);
  const watch = new Map();
  for (const entry of manifest.watch) watch.set(`${entry.family}:${entry.tag}`, entry);
  return {
    file, sha256, manifest, blocked, watch, ruleVersion: manifest.ruleVersion,
    /** 'blocked' | 'watch' | 'allowed' for one (family, tag). */
    classify(family, tag, overrides = new Set()) {
      const key = `${family}:${tag}`;
      if (overrides.has(key)) return 'override';
      if (blocked.has(key)) return 'blocked';
      if (watch.has(key)) return 'watch';
      return 'allowed';
    },
    /** Split a list of {family, tag} into scheduled and blocked, never silently. */
    partition(cells, overrides = new Set()) {
      const scheduled = [], skipped = [];
      for (const cell of cells) {
        const verdict = this.classify(cell.family, cell.tag, overrides);
        if (verdict === 'blocked') skipped.push({ ...cell, blocklisted: true, reason: (blocked.get(`${cell.family}:${cell.tag}`) || {}).reason || null });
        else scheduled.push({ ...cell, blocklistVerdict: verdict });
      }
      return { scheduled, skipped };
    },
  };
}

/** Refuse a blocklist whose evidence does not appear in the verdicts it cites. */
function auditAgainstVerdicts(list, runsDir) {
  const problems = [];
  for (const entry of list.manifest.blocked) {
    for (const e of entry.evidence) {
      const file = path.join(runsDir, e.run, 'verdicts_v3', entry.family, `${entry.tag}.json`);
      if (!fs.existsSync(file)) { problems.push(`${entry.family}:${entry.tag}: cited run ${e.run} has no verdict`); continue; }
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (v.translation_sha256 !== e.translationSha256) problems.push(`${entry.family}:${entry.tag}: ${e.run} translation sha does not match the citation`);
      const i = v.index || {};
      if (Number(i.ok) !== 0) problems.push(`${entry.family}:${entry.tag}: ${e.run} produced ${i.ok} usable rows`);
    }
  }
  return problems;
}

module.exports = { load, parseOverrides, auditAgainstVerdicts, sha256File, DEFAULT_FILE, THRESHOLD };
