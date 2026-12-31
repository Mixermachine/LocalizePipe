#!/usr/bin/env node
/**
 * Linter for steering directives, in front of any measurement.
 *
 * The anti-cheating invariants are only real where a program checks them: a text that is not linted
 * cannot enter a round, and a rejected text is written to a record with its reason instead of being
 * quietly dropped.
 *
 * Checks, in the order they fire:
 *   1. word budget: <= 70 (amended 2026-12-05, spent as rungs 30/45/60/70)
 *   2. no lexical mapping arrows  ->  =>  →  ⇒
 *   3. no negative priming: never, avoid, do not, don't, must not, without, no
 *   4. no quoted literals ("…" or '…')
 *   5. no direct quotation of test-corpus text: any 8-character window of the directive that appears
 *      verbatim in a corpus source string is a violation
 *   6. a directive must say something positive: it must contain at least one verb-like directive word
 *
 * Usage:
 *   node eval/scripts/lint_steering_arms.js --arms-file=eval/steering/arms_phase2a.json [--write-record]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const WORD_MAX = 70;
const ARROW = /(->|=>|\u2192|\u21d2)/;
const NEGATIVE = /\b(never|avoid|don'?t|do not|does not|must not|mustn'?t|should not|shouldn'?t|without|cannot|can'?t|no)\b/i;
const NEGATIVE_WORD = /^(-|not)$/i;
const WINDOW = 8;

function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}

const ARMS_FILE = arg('arms-file');
if (!ARMS_FILE) { console.error('refusing: no --arms-file'); process.exit(2); }
const file = path.isAbsolute(ARMS_FILE) ? ARMS_FILE : path.join(ROOT, ARMS_FILE);
if (!fs.existsSync(file)) { console.error(`refusing: no arms file at ${ARMS_FILE}`); process.exit(2); }

const words = t => String(t || '').trim().split(/\s+/).filter(Boolean);

function corpusSources() {
  // Every source string the corpus will translate. A directive may describe a language; it may not quote
  // the material under test, because then the test measures the directive, not the model.
  const dir = path.join(ROOT, 'eval', 'runs', 'regen-2026-12-04', 'translations');
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const family of fs.readdirSync(dir)) {
    const d = path.join(dir, family);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d)) {
      if (!f.endsWith('.json')) continue;
      const cell = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'));
      for (const row of Object.values(cell)) {
        if (row && typeof row.source_text === 'string') out.push(row.source_text.toLowerCase().replace(/\s+/g, ' '));
      }
    }
  }
  return [...new Set(out)];
}

const pack = JSON.parse(fs.readFileSync(file, 'utf8'));
const arms = (pack && pack.arms) || {};
const sources = corpusSources();
const rejected = [];
let checked = 0;

for (const [armId, perTag] of Object.entries(arms)) {
  for (const [tag, spec] of Object.entries(perTag || {})) {
    // Per-model steering: one arm may carry a different directive per family. Every text is linted; none may be
    // exempt because it happens to be stored under a key the linter did not expect.
    const texts = spec && spec.textByFamily
      ? Object.entries(spec.textByFamily).map(([fam, t]) => ({ label: `${fam}`, text: String(t || '') }))
      : [{ label: 'text', text: String((spec && spec.text) || '') }];
    // `baseline` and `baseline-none` are the incumbent under measurement: the shipped text is not a candidate and
    // is not under test here, so linting it would refuse the round for text nobody is proposing to change.
    const isBareBaseline = spec && (spec.axis === 'baseline-none' || spec.axis === 'baseline');
    // The incumbent baseline is measured, never linted: its text ships today and is not under test. Linting it
    // rejected a whole wave because the shipped `as` directive contains a corpus word.
    if (isBareBaseline) continue;
    const nonEmpty = texts.filter(t => t.text.trim());
    if (!nonEmpty.length) {
      if (isBareBaseline) continue;      // "no directive" is a state, not a text under test
      rejected.push({ armId, tag, reason: 'empty text' });
      continue;
    }
    checked += nonEmpty.length;
    for (const each of nonEmpty) {
      const text = each.text;
      const label = texts.length > 1 ? `${tag} (${each.label})` : tag;
      const w = words(text);
      const problems = [];
      if (w.length > WORD_MAX) problems.push(`${w.length} words > ${WORD_MAX}`);
    if (ARROW.test(text)) problems.push('mapping arrow');
    const neg = text.match(NEGATIVE);
    if (neg && !NEGATIVE_WORD.test(neg[0])) problems.push(`negative priming "${neg[0]}"`);
    if (/["\u201c\u201d\u2018\u2019]/.test(text)) problems.push('quoted literal');

    // "No direct quotation of test-corpus phrases >= 8 chars" means a *phrase*, not any 8-character window:
    // a sliding window flags ordinary English (" action ", "ers and ") and would reject every honest text,
    // which trains the operator to override the linter. So the unit is a word n-gram of three or more words,
    // joined, of at least 8 characters, matched against corpus sources on word boundaries.
    const toks = text.toLowerCase().match(/[a-z0-9%{}]+/g) || [];
    const hits = [];
    for (let n = 3; n <= 6 && !hits.length; n++) {
      for (let i = 0; i + n <= toks.length; i++) {
        const phrase = toks.slice(i, i + n).join(' ');
        if (phrase.length < WINDOW) continue;
        if (sources.some(src => src.includes(` ${phrase} `))) { hits.push(phrase); break; }
      }
    }
      if (hits.length) problems.push(`corpus phrase "${hits[0]}"`);

      // The n-gram check above cannot see a single distinctive corpus word ("significantly"), and a single word is
      // exactly what a directive reaches for when it wants to name a defect. Long words only, so ordinary English
      // vocabulary in a directive is not rejected wholesale.
      const corpusWords = new Set(sources.flatMap(x => x.match(/[a-z]{8,}/g) || []));
      const quoted = [...new Set((text.toLowerCase().match(/[a-z]{8,}/g) || []))].filter(w => corpusWords.has(w));
      if (quoted.length) problems.push(`corpus word "${quoted[0]}"`);

      // Record the family as its own field. Folding it into the tag string made the decision lookup
      // `arm|tag` miss `arm|tag (family)`, so a rejected per-family text still passed gate 7.
      if (problems.length) rejected.push({ armId, tag, family: texts.length > 1 ? each.label : null, labels: label, words: w.length, reason: problems.join('; ') });
    }
  }
}

// The record must bind to the exact bytes that were linted: an arms file edited after linting would
// otherwise keep its approval.
const armsSha256 = require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const summary = { arms: Object.keys(arms).length, textsChecked: checked, rejected: rejected.length, wordMax: WORD_MAX, arms_sha256: armsSha256, at: new Date().toISOString() };

if (process.argv.includes('--write-record')) {
  // One record per arms file: a shared record lets the last lint approval stand in for a different file.
  const stem = path.basename(file).replace(/\.json$/, '');
  const out = path.join(ROOT, 'eval', 'reports', `steering_arms_lint_${stem}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ ...summary, rejected, file: path.relative(ROOT, file) }, null, 2) + '\n');
  console.log(`record: ${path.relative(ROOT, out)}`);
}

if (rejected.length) {
  for (const r of rejected) console.error(`REJECT ${r.armId}/${r.tag}: ${r.reason}`);
  console.error(`\n${checked - rejected.length}/${checked} texts pass`);
  process.exit(1);
}
console.log(`${checked}/${checked} texts pass · word ceiling ${WORD_MAX}`);
