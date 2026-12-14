#!/usr/bin/env node
'use strict';
/**
 * check_rating_rule.js — the small-hybrid rating rule must be the one the operator decided, in ONE place.
 *
 * Operator decision (2026-12-13, score-mapping-v3 / d-knockout):
 *   NO 0-10 score. harmRate = harm / (N x 100) from the severity ladder, lower is better.
 *   NOT_RECOMMENDED if language_failure, script_fidelity < 9.0 or placeholder_markup_integrity < 7.0;
 *   otherwise EXCELLENT <= 0.0231, GOOD <= 0.0687, ACCEPTABLE <= 0.1205, above 0.1205 NOT_RECOMMENDED.
 *   The blunt knockout is language-failure ONLY (the any-critical-row veto was rejected).
 *
 * What this gate proves:
 *   1. tier_rule.js carries exactly those cuts and knockouts;
 *   2. the cut boundaries classify the way the decision says (including the exact boundary values);
 *   3. v3_tier.js has no 0-10 score and its knockout fires on language_failure only;
 *   4. the instrument the exporter defaults to is the declared canonical instrument, recomputed from the
 *      instrument composition on disk (prompt + policy + verifier + thresholds + credit);
 *   5. if the shipping dataset declares v3Source, every selected cell's tier follows the harmRate rule and no
 *      selected v3 cell carries a 0-10 score.
 *
 * Injection self-test: `--inject=cut|knockout|instrument` runs the same verification against a mutated copy and
 * must FAIL. A checker that cannot fail is not a checker.
 *
 * Usage: node eval/scripts/check_rating_rule.js [--inject=cut|knockout|instrument] [--quiet]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const QUIET = argv.includes('--quiet');
const INJECT = (argv.find(a => a.startsWith('--inject=')) || '').slice('--inject='.length) || null;

const EXPECTED = {
  HARM_RATE_BOUNDS: { EXCELLENT: 0.0231, GOOD: 0.0687, ACCEPTABLE: 0.1205 },
  KNOCKOUT: { script: 9.0, placeholder: 7.0 },
  TIER_BOUNDS: { EXCELLENT: 9.0, GOOD: 7.5, ACCEPTABLE: 6.0 },
};

const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

function recomputeInstrument() {
  const judgeLib = require('./lib/judge.js');
  const pool = require('./lib/pool_v3.js');
  const thresholds = readJson(path.join(ROOT, 'eval', 'judge_v3_thresholds.json')) || {};
  const mc = Number.isFinite(thresholds.minor_credit) ? thresholds.minor_credit : 0.5;
  const parts = [
    'v3', pool.PROMPT_VERSION, judgeLib.DEFAULTS.model, judgeLib.DEFAULTS.thinking,
    sha(path.join(ROOT, 'eval', 'judge_policy_v3.json')),
    sha(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_prompt_v3.js')),
    sha(path.join(ROOT, 'eval', 'scripts', 'lib', 'judge_v3.js')),
    sha(path.join(ROOT, 'eval', 'scripts', 'lib', 'token_slots.js')),
    sha(path.join(ROOT, 'eval', 'judge_v3_thresholds.json')),
    `minor_credit=${mc}`,
  ];
  return crypto.createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16);
}

/** A synthetic v3 verdict with `codes` on each row (default: all clean). */
function syntheticVerdict({ status = 'scored', rows = 44, codes = [], severity = 'critical' } = {}) {
  return {
    status,
    index: { N: rows, veto: codes.length > 0 },
    rows: Array.from({ length: rows }, (_, i) => ({
      r: i + 1,
      v: i < codes.length ? severity : 'ok',
      codes: i < codes.length ? codes.slice(i, i + 1).map(code => ({ code })) : [],
    })),
    code_totals: codes.reduce((acc, c) => { acc[`${c}:x`] = (acc[`${c}:x`] || 0) + 1; return acc; }, {}),
    deterministic_findings: [],
    script_gate: { applicable: false },
    language_rows: {},
  };
}

function verify(opts = {}) {
  const failures = [];
  const rule = require('./lib/tier_rule.js');
  const v3 = require('./lib/v3_tier.js');
  const bounds = opts.bounds || rule.HARM_RATE_BOUNDS;
  const knockout = opts.knockout || rule.KNOCKOUT;
  const tierBounds = opts.tierBounds || rule.TIER_BOUNDS;
  const instrument = opts.instrument || recomputeInstrument();

  // 1. constants
  for (const [name, want] of Object.entries(EXPECTED)) {
    const got = name === 'HARM_RATE_BOUNDS' ? bounds : name === 'KNOCKOUT' ? knockout : tierBounds;
    for (const k of Object.keys(want)) {
      if (!got || got[k] !== want[k]) failures.push(`${name}.${k} is ${got && got[k]}, expected ${want[k]}`);
    }
  }
  if (Object.keys(knockout || {}).some(k => !(k in EXPECTED.KNOCKOUT))) {
    failures.push(`unexpected knockout key(s): ${Object.keys(knockout).join(', ')}`);
  }

  // 2. boundary behaviour of the ONE rule
  const cases = [
    [0, 'EXCELLENT'], [0.0231, 'EXCELLENT'], [0.0232, 'GOOD'],
    [0.0687, 'GOOD'], [0.0688, 'ACCEPTABLE'],
    [0.1205, 'ACCEPTABLE'], [0.1206, 'NOT_RECOMMENDED'], [1, 'NOT_RECOMMENDED'],
  ];
  for (const [hr, want] of cases) {
    const got = rule.deriveTierFromHarmRate(hr, {}, false);
    if (got !== want) failures.push(`deriveTierFromHarmRate(${hr}) = ${got}, expected ${want}`);
  }
  if (rule.deriveTierFromHarmRate(null, {}, false) !== 'NOT_EVALUATED') failures.push('a null harmRate must be NOT_EVALUATED');
  if (rule.deriveTierFromHarmRate(0, { script_fidelity: 8.99 }, false) !== 'NOT_RECOMMENDED') failures.push('script_fidelity < 9.0 must knock out');
  if (rule.deriveTierFromHarmRate(0, { placeholder_markup_integrity: 6.99 }, false) !== 'NOT_RECOMMENDED') failures.push('placeholder_markup_integrity < 7.0 must knock out');
  if (rule.deriveTierFromHarmRate(0, { script_fidelity: 9.0, placeholder_markup_integrity: 7.0 }, false) !== 'EXCELLENT') failures.push('script 9.0 / placeholder 7.0 must NOT knock out');
  if (rule.deriveTierFromHarmRate(0, {}, true) !== 'NOT_RECOMMENDED') failures.push('knockout true must be NOT_RECOMMENDED');

  // If the operator's cuts drifted, the literal boundary expectations above are what fails.

  // 3. no 0-10 score survives; knockout is language-failure only
  for (const gone of ['scoreNaive', 'scoreQuantile', 'QUANTILE_ANCHORS']) {
    if (gone in v3 || gone in rule) failures.push(`${gone} must not exist (the rejected 0-10 score mapping)`);
  }
  const lf = v3.quantities(syntheticVerdict({ status: 'language_failure', rows: 44 }));
  if ('score' in lf) failures.push('quantities() must not return a 0-10 score');
  if (lf.knockout !== true || lf.tier !== 'NOT_RECOMMENDED' || lf.harmRate !== 1) failures.push('language_failure must be knockout=true, harmRate=1, NOT_RECOMMENDED');
  const crit = v3.quantities(syntheticVerdict({ rows: 44, codes: ['unreadable'], severity: 'critical' }));
  if (crit.knockout !== false) failures.push('a critical row must NOT set the knockout (language-failure only)');
  if (crit.tier !== rule.deriveTierFromHarmRate(crit.harmRate, { script_fidelity: crit.script_fidelity, placeholder_markup_integrity: crit.placeholder_markup_integrity }, false)) {
    failures.push('quantities().tier disagrees with deriveTierFromHarmRate');
  }
  const clean = v3.quantities(syntheticVerdict({ rows: 44 }));
  if (clean.harmRate !== 0 || clean.tier !== 'EXCELLENT' || clean.knockout !== false) failures.push('a clean scored cell must be harmRate 0, EXCELLENT');
  if ('score' in clean) failures.push('quantities() must not return a 0-10 score on a scored cell');

  // 4. instrument: declaration vs recomputation vs exporter default
  const decl = readJson(path.join(ROOT, 'eval', 'judge_instrument_declaration.json')) || {};
  if (!decl.instrument) failures.push('judge_instrument_declaration.json names no instrument');
  const exporterSrc = fs.readFileSync(path.join(ROOT, 'eval', 'scripts', 'export_routing_dataset.js'), 'utf8');
  const m = exporterSrc.match(/v3arg\('v3-instrument',\s*'([0-9a-f]+)'\)/);
  const exporterInstrument = m ? m[1] : null;
  if (!exporterInstrument) failures.push('export_routing_dataset.js has no default v3-instrument literal');
  if (opts.instrument && opts.instrument !== decl.instrument) failures.push(`recomputed instrument ${opts.instrument} != declared ${decl.instrument}`);
  if (exporterInstrument !== instrument) failures.push(`exporter default instrument ${exporterInstrument} != declared/recomputed ${instrument}`);
  if (decl.instrument && instrument !== decl.instrument && !opts.instrument) failures.push(`recomputed instrument ${instrument} != declared ${decl.instrument}`);

  // 5. shipping dataset, when it declares the v3 source
  const ds = readJson(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json'));
  if (ds && ds.v3Source) {
    const s = ds.v3Source;
    if (s.instrument !== instrument) failures.push(`shipping dataset instrument ${s.instrument} != ${instrument}`);
    if (s.rating !== 'harmRate') failures.push(`shipping dataset rating is ${s.rating}, expected harmRate`);
    if (s.knockout !== 'language_failure') failures.push(`shipping dataset knockout is ${s.knockout}, expected language_failure`);
    for (const k of Object.keys(EXPECTED.HARM_RATE_BOUNDS)) {
      if (!s.harmRateBounds || s.harmRateBounds[k] !== EXPECTED.HARM_RATE_BOUNDS[k]) {
        failures.push(`shipping dataset harmRateBounds.${k} is ${s.harmRateBounds && s.harmRateBounds[k]}`);
      }
    }
    let checked = 0, bad = 0, scored = 0;
    for (const [tag, l] of Object.entries(ds.languages || {})) {
      for (const [fam, c] of Object.entries(l.cells || {})) {
        const sel = c.selected;
        if (!sel) continue;
        if (sel.harmRate === undefined && sel.score !== undefined) { scored++; if (bad < 5) failures.push(`${tag}/${fam}: selected cell carries a 0-10 score`); continue; }
        if (sel.knockout !== true && sel.knockout !== false) { bad++; continue; }
        const want = rule.deriveTierFromHarmRate(sel.harmRate, sel.subScores || {}, sel.knockout);
        checked++;
        if (want !== sel.derivedTier) {
          bad++;
          if (bad <= 5) failures.push(`${tag}/${fam}: stored ${sel.derivedTier} but harmRate ${sel.harmRate} gives ${want}`);
        }
      }
    }
    if (bad) failures.push(`${bad} of ${checked} selected cell(s) do not follow the harmRate rule`);
    if (scored) failures.push(`${scored} selected cell(s) carry a 0-10 score instead of harmRate`);
    if (!QUIET) console.log(`shipping dataset: v3Source ${s.rating}/${s.knockout} on ${s.instrument}; ${checked} selected cells follow the rule`);
  } else if (!QUIET) {
    console.log('shipping dataset: does not declare v3Source yet (pre-promotion)');
  }

  return failures;
}

let opts = {};
if (INJECT === 'cut') {
  const rule = require('./lib/tier_rule.js');
  // Inject a drifted cut: the checker must catch it.
  opts = { bounds: { ...rule.HARM_RATE_BOUNDS, EXCELLENT: 0.03 } };
} else if (INJECT === 'knockout') {
  const rule = require('./lib/tier_rule.js');
  opts = { knockout: { ...rule.KNOCKOUT, placeholder: 7.5 } };
} else if (INJECT === 'instrument') {
  opts = { instrument: 'ffffffffffffffff' };
} else if (INJECT) {
  console.error(`unknown --inject=${INJECT} (use cut|knockout|instrument)`);
  process.exit(2);
}

const failures = verify(opts);
if (INJECT) {
  if (failures.length) {
    console.log(`inject=${INJECT}: rejected as expected (${failures.length} failure(s)): ${failures[0]}`);
    process.exit(0);
  }
  console.log(`FAIL: inject=${INJECT} was NOT detected — the checker cannot fail`);
  process.exit(1);
}
if (!QUIET) {
  const rule = require('./lib/tier_rule.js');
  console.log(`rating rule: harmRate cuts ${JSON.stringify(rule.HARM_RATE_BOUNDS)}, knockout ${JSON.stringify(rule.KNOCKOUT)}`);
  console.log(`instrument: ${recomputeInstrument()} (declared ${(readJson(path.join(ROOT, 'eval', 'judge_instrument_declaration.json')) || {}).instrument})`);
}
if (failures.length) {
  for (const f of failures) console.log('FAIL  ' + f);
  console.log(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log('rating rule: ok');
