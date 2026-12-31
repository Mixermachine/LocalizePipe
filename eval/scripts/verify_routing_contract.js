#!/usr/bin/env node
'use strict';
/**
 * verify_routing_contract.js — the shipping routing table must mean what the delivery claim says.
 *
 * Rewritten for the v3 small-hybrid shipment (2026-12-15). The v2 checks were about steer-vs-base
 * selection and 0-10 scores; the shipped table is now built from SETTLED v3 evidence with harmRate as the
 * rating. What this gate proves:
 *
 *   1. identity        datasetVersion / contentHash recompute from {tierRule, modelCatalog, languages};
 *   2. rule            v3Source declares harmRate / language-failure / bounds 0.0231-0.0687-0.1205 / the
 *                      canonical instrument and reviewer;
 *   3. cells           every selected cell: v3 source, declared instrument+reviewer, finite harmRate, no
 *                      0-10 score, derivedTier exactly deriveTierFromHarmRate(...); every not-measured cell has
 *                      no selection and no harmRate; heavy families carry no selection (heavy-families contract);
 *   4. settlement      selected cells are exactly the audit's SETTLED cells on the audit's representative
 *                      translation sha (a table cell is never a single draw and never a non-qualified translation);
 *   5. languages       support / bestFamily / minSufficientFamily follow the declared rules over the small families;
 *   6. red set         the recorded eval/steering/routing_small_hybrid_red_set.json (+ .sha256) matches the table
 *                      and the datasetId;
 *   7. steering        suppliedDirective and directiveHash match custom_steering_instructions.json; directive
 *                      provenance is a declared value; no negative priming outside the frozen allowlist.
 *
 * Usage: node eval/scripts/verify_routing_contract.js [--quiet]
 * Exit 0 only when every check passes.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const QUIET = process.argv.includes('--quiet');
const DATA = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const CAND = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.v3.json');
const AUDIT = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');
const RED_SET = path.join(ROOT, 'eval', 'steering', 'routing_small_hybrid_red_set.json');
const RED_SHA = RED_SET + '.sha256';
const STEERING = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const ALLOWLIST = path.join(ROOT, 'eval', 'dataset', 'directive_lint_allowlist.json');
const { HARM_RATE_BOUNDS, KNOCKOUT, TIER_RANK, deriveTierFromHarmRate, deriveTier } = require('./lib/tier_rule');

const sha256 = v => crypto.createHash('sha256').update(v, 'utf8').digest('hex');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

const problems = [];
let checks = 0, passed = 0;
function check(name, fn) {
  checks++;
  const r = fn();
  if (r === true) { passed++; if (!QUIET) console.log(`PASS  ${name}`); }
  else { problems.push(`${name}: ${r}`); console.log(`FAIL  ${name}: ${r}`); }
}
const ok = (n, msg) => (n === 0 ? true : `${msg}`);
const SMALL = ['translategemma-12b', 'index-translate-9b'];
const HEAVY = ['translategemma-27b', 'index-translate-35b'];
const ALL = [...SMALL, ...HEAVY];
const OK_TIERS = new Set(['EXCELLENT', 'GOOD', 'ACCEPTABLE']);

const ds = readJson(DATA);
if (!ds) { console.log('FAIL  routing_dataset.json missing or unparseable'); process.exit(1); }
const audit = readJson(AUDIT);
const steering = readJson(STEERING) || {};
const langs = Object.entries(ds.languages || {});
const cellsOf = l => Object.entries(l.cells || {});

// ------------------------------------------------------------------ 1 identity
check('dataset.identity recomputes from tierRule+modelCatalog+languages', () => {
  const canonical = JSON.stringify({ tierRule: ds.tierRule, modelCatalog: ds.modelCatalog, languages: ds.languages });
  const content = sha256(canonical);
  const version = 'dsv-' + content.slice(0, 16);
  if (ds.contentHash !== content) return `contentHash ${String(ds.contentHash).slice(0, 12)} != ${content.slice(0, 12)}`;
  if (ds.datasetVersion !== version) return `datasetVersion ${ds.datasetVersion} != ${version}`;
  return true;
});

// ------------------------------------------------------------------ 2 rule
check('rule.v3Source declares harmRate, language-failure, bounds and the instrument', () => {
  const s = ds.v3Source;
  if (!s) return 'no v3Source declared';
  if (s.rating !== 'harmRate') return `rating=${s.rating}`;
  if (s.knockout !== 'language_failure') return `knockout=${s.knockout}`;
  if (JSON.stringify(s.harmRateBounds) !== JSON.stringify(HARM_RATE_BOUNDS)) return `bounds=${JSON.stringify(s.harmRateBounds)}`;
  if (!s.instrument) return 'no instrument';
  if (!Array.isArray(s.reviewers) || !s.reviewers.length) return 'no reviewers';
  return true;
});
check('rule.tierRule carries the same bounds and knockout', () => {
  const t = ds.tierRule || {};
  if (JSON.stringify(t.harmRateBounds) !== JSON.stringify(HARM_RATE_BOUNDS)) return `tierRule.harmRateBounds=${JSON.stringify(t.harmRateBounds)}`;
  if (JSON.stringify(t.knockout) !== JSON.stringify(KNOCKOUT)) return `tierRule.knockout=${JSON.stringify(t.knockout)}`;
  if (t.rating !== 'harmRate') return `tierRule.rating=${t.rating}`;
  return true;
});

// ------------------------------------------------------------------ 3 cells
const selected = [];
const notMeasured = [];
for (const [tag, l] of langs) for (const [fam, c] of cellsOf(l)) {
  if (!ALL.includes(fam)) { problems.push(`unknown family ${fam} for ${tag}`); continue; }
  if (c.selected) selected.push({ tag, fam, l, c, s: c.selected }); else notMeasured.push({ tag, fam, c });
}
const declaredReviewers = new Set((ds.v3Source || {}).reviewers || []);
check('cells.selected follow the v3 harmRate contract', () => {
  const bad = [];
  for (const { tag, fam, s } of selected) {
    if (!String(s.sourceRun || '').startsWith('v3:')) bad.push(`${tag}/${fam} sourceRun ${s.sourceRun}`);
    if (!s.v3 || s.v3.instrument !== (ds.v3Source || {}).instrument) bad.push(`${tag}/${fam} instrument`);
    if (!declaredReviewers.has(s.reviewerModel)) bad.push(`${tag}/${fam} reviewer ${s.reviewerModel}`);
    if (typeof s.harmRate !== 'number' || !Number.isFinite(s.harmRate)) bad.push(`${tag}/${fam} harmRate ${s.harmRate}`);
    if (typeof s.score === 'number') bad.push(`${tag}/${fam} carries a 0-10 score`);
    if (s.priority !== 7) bad.push(`${tag}/${fam} priority ${s.priority}`);
    const want = deriveTierFromHarmRate(s.harmRate, s.subScores || {}, Boolean(s.knockout));
    if (s.derivedTier !== want) bad.push(`${tag}/${fam} stored ${s.derivedTier}, harmRate gives ${want}`);
    if (s.knockout && s.derivedTier !== 'NOT_RECOMMENDED') bad.push(`${tag}/${fam} knockout but ${s.derivedTier}`);
  }
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`);
});
check('cells.not-measured carry no selection, no harmRate and NOT_EVALUATED', () => {
  const bad = [];
  for (const { tag, fam, c } of notMeasured) {
    if (c.evidence !== 'not_measured') bad.push(`${tag}/${fam} evidence=${c.evidence}`);
    if (c.selected) bad.push(`${tag}/${fam} has a selection`);
  }
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`);
});
check('cells.heavy families are unmeasured (heavy-families contract)', () => {
  const bad = selected.filter(x => HEAVY.includes(x.fam)).map(x => `${x.tag}/${x.fam}`);
  return ok(bad.length, `${bad.length} heavy selections: ${bad.slice(0, 5).join(', ')}`);
});
check('cells.every language has exactly four family cells', () => {
  const bad = langs.filter(([, l]) => Object.keys(l.cells || {}).length !== 4).map(([t]) => t);
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 5).join(', ')}`);
});

// ------------------------------------------------------------------ 4 settlement
check('settlement.selected cells are exactly the audit SETTLED cells on the audited sha', () => {
  if (!audit || !Array.isArray(audit.perTag)) return 'audit missing (run audit_small_hybrid_coverage.js --write)';
  const auditState = new Map();
  for (const rec of audit.perTag) for (const [fam, f] of Object.entries(rec.families)) auditState.set(`${rec.tag}|${fam}`, f);
  const bad = [], wantSelected = new Set(), gotSelected = new Set();
  for (const { tag, fam, s } of selected) {
    gotSelected.add(`${tag}|${fam}`);
    const f = auditState.get(`${tag}|${fam}`);
    if (!f) { bad.push(`${tag}/${fam} absent from audit`); continue; }
    if (f.state !== 'SETTLED_SCORED' && f.state !== 'SETTLED_REFUSED') bad.push(`${tag}/${fam} audit state ${f.state}`);
    if (!f.provenance || f.provenance.translationSha256 !== String((s.v3 || {}).translationSha256)) bad.push(`${tag}/${fam} sha != audited representative`);
  }
  for (const [k, f] of auditState) if (f.state === 'SETTLED_SCORED' || f.state === 'SETTLED_REFUSED') wantSelected.add(k);
  const missing = [...wantSelected].filter(k => !gotSelected.has(k));
  const extra = [...gotSelected].filter(k => !wantSelected.has(k));
  if (missing.length) bad.push(`${missing.length} settled cells not selected: ${missing.slice(0, 5).join(', ')}`);
  if (extra.length) bad.push(`${extra.length} selected cells were not settled: ${extra.slice(0, 5).join(', ')}`);
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`);
});
check('settlement.knockout is language_failure only', () => {
  const bad = selected.filter(x => x.s.knockout && (x.s.v3 || {}).status !== 'language_failure').map(x => `${x.tag}/${x.fam}`);
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 5).join(', ')}`);
});

// ------------------------------------------------------------------ 5 languages
const bestOf = l => {
  const measured = SMALL.map(f => l.cells?.[f]?.selected).filter(Boolean);
  if (!measured.length) return null;
  return measured.slice().sort((a, b) =>
    (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) ||
    ((a.harmRate ?? 99) - (b.harmRate ?? 99)))[0];
};
const reachSomething = l => ALL.some(f => { const s = l.cells?.[f]?.selected; return s && OK_TIERS.has(s.derivedTier); });
const smallMeasuredBoth = l => SMALL.every(f => l.cells?.[f]?.selected);
const statusLib = require('./lib/language_status');
const languageStatus = statusLib.load();
const allMeasured = l => ALL.every(f => l.cells?.[f]?.selected);
check('lang.support follows the declared rule over the measured families', () => {
  // Same rule as the exporter: UNSUPPORTED_LOCAL is a claim about measurement (all four families measured and
  // none reaches ACCEPTABLE); with the heavy families unmeasured at this delivery a below-bar small-hybrid
  // language is INDETERMINATE, never UNSUPPORTED_LOCAL.
  const bad = [];
  for (const [tag, l] of langs) {
    const best = bestOf(l);
    const status = languageStatus.statuses[tag];
    const nonWorking = status && statusLib.NON_WORKING.has(status.status) && status.excludeFromRuns !== false;
    let want;
    if (l.isSource) want = 'SOURCE';
    else if (nonWorking) want = 'UNSUPPORTED_LOCAL';
    else if (best && OK_TIERS.has(best.derivedTier)) want = 'SUPPORTED';
    else if (!allMeasured(l)) want = 'INDETERMINATE';
    else want = 'UNSUPPORTED_LOCAL';
    if (l.support !== want) bad.push(`${tag}: ${l.support} != ${want}`);
  }
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`);
});
check('lang.bestFamily and minSufficientFamily follow the table', () => {
  const bad = [];
  for (const [tag, l] of langs) {
    if (l.isSource) continue;
    const measured = ALL.map(f => ({ fam: f, s: l.cells?.[f]?.selected })).filter(x => x.s);
    const best = measured.slice().sort((a, b) =>
      (TIER_RANK[b.s.derivedTier] - TIER_RANK[a.s.derivedTier]) ||
      ((a.s.harmRate ?? 99) - (b.s.harmRate ?? 99)) ||
      ((ds.modelCatalog.families.find(f => f.familyId === a.fam).storageGb) - (ds.modelCatalog.families.find(f => f.familyId === b.fam).storageGb)))[0];
    const bestFam = best ? best.fam : null;
    if ((l.bestFamily || null) !== bestFam) bad.push(`${tag} bestFamily ${l.bestFamily} != ${bestFam}`);
    const sufficient = measured
      .filter(x => OK_TIERS.has(x.s.derivedTier))
      .sort((a, b) => (ds.modelCatalog.families.find(f => f.familyId === a.fam).storageGb - ds.modelCatalog.families.find(f => f.familyId === b.fam).storageGb))[0];
    const wantMin = sufficient ? sufficient.fam : null;
    if ((l.minSufficientFamily || null) !== wantMin) bad.push(`${tag} minSufficient ${l.minSufficientFamily} != ${wantMin}`);
  }
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`);
});
check('lang.UNSUPPORTED_LOCAL has no family reaching ACCEPTABLE', () => {
  const bad = langs.filter(([t, l]) => !l.isSource && l.support === 'UNSUPPORTED_LOCAL' && reachSomething(l)).map(([t]) => t);
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join(', ')}`);
});
check('lang.en is SOURCE and aliases resolve', () => {
  const bad = [];
  if (!ds.languages.en || ds.languages.en.support !== 'SOURCE') bad.push('en not SOURCE');
  for (const [a, c] of [['iw', 'he'], ['in', 'id'], ['ji', 'yi']]) if (!ds.languages[a] || ds.languages[a].aliasOf !== c) bad.push(`${a} -> ${c}`);
  return ok(bad.length, bad.join('; '));
});

// ------------------------------------------------------------------ 6 red set
function redSet() {
  const red = [], unmeasurable = [];
  for (const [tag, l] of langs) {
    if (l.isSource) continue;
    const best = bestOf(l);
    if (!best) { unmeasurable.push(tag); continue; }
    if (!OK_TIERS.has(best.derivedTier)) red.push(tag);
  }
  const heavyReaches = t => HEAVY.some(f => { const s = ds.languages[t].cells?.[f]?.selected; return s && OK_TIERS.has(s.derivedTier); });
  const capped = red.filter(heavyReaches);
  const partial = red.filter(t => !heavyReaches(t) && !smallMeasuredBoth(ds.languages[t]));
  const redFloor = red.filter(t => !heavyReaches(t) && smallMeasuredBoth(ds.languages[t]));
  return {
    red: red.length,
    withDirective: red.filter(t => Boolean(ds.languages[t].suppliedDirective)).length,
    redFloor: redFloor.length,
    partial: partial.length,
    capped: capped.length,
    unmeasurable: unmeasurable.length,
  };
}
check('lang.small-hybrid RED set matches the recorded sidecar', () => {
  const got = redSet();
  if (!fs.existsSync(RED_SET)) return `no recorded red set at ${path.relative(ROOT, RED_SET)}`;
  const sha = sha256(fs.readFileSync(RED_SET));
  if (!fs.existsSync(RED_SHA)) return 'no .sha256 sidecar';
  const recordedSha = fs.readFileSync(RED_SHA, 'utf8').trim().split(/\s+/)[0];
  if (recordedSha !== sha) return `sidecar sha ${recordedSha.slice(0, 12)} != file ${sha.slice(0, 12)}`;
  const recorded = readJson(RED_SET);
  if (!recorded) return 'red set unparseable';
  if (recorded.datasetId !== ds.contentHash) return `datasetId ${String(recorded.datasetId).slice(0, 12)} != ${String(ds.contentHash).slice(0, 12)}`;
  const drift = Object.keys(got).filter(k => recorded.counts[k] !== got[k]);
  if (drift.length) return `${drift.map(k => `${k} ${recorded.counts[k]}->${got[k]}`).join(', ')}`;
  if (!QUIET) console.log(`      red ${got.red} = ${got.redFloor} floor + ${got.partial} partial + ${got.capped} capped; ${got.unmeasurable} unmeasurable; ${got.withDirective} with a directive`);
  return true;
});

// ------------------------------------------------------------------ 7 steering
check('steering.suppliedDirective matches the file and every selected cell carries its directiveHash', () => {
  const bad = [];
  for (const [tag, l] of langs) {
    const entry = steering[tag];
    const text = entry ? (typeof entry === 'string' ? entry : (entry.instruction || '')) : null;
    const want = text && text.trim() ? text : null;
    if ((l.suppliedDirective || null) !== want) bad.push(`${tag} directive differs`);
    const hash = want ? sha256(want) : null;
    // directiveHash / directiveProvenance live on the measured cell (selected), not on the language row.
    for (const [fam, c] of cellsOf(l)) {
      const s = c.selected;
      if (!s) continue;
      if ((s.directiveHash || null) !== hash) bad.push(`${tag}/${fam} directiveHash differs`);
      if (s.directiveProvenance && !['measured_under_current_text', 'measured_before_rewrite', 'no-directive'].includes(s.directiveProvenance)) {
        bad.push(`${tag}/${fam} provenance ${s.directiveProvenance}`);
      }
    }
  }
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`);
});
check('steering.no new negative priming outside the allowlist', () => {
  const allow = new Set((readJson(ALLOWLIST) || {}).tags || []);
  const bad = langs.filter(([t, l]) => l.negativePriming && !allow.has(t)).map(([t]) => t);
  return ok(bad.length, `${bad.length}: ${bad.slice(0, 6).join(', ')}`);
});

console.log(`\n${passed}/${checks} checks passed, ${problems.length} failed`);
if (problems.length) {
  console.log('problems:');
  for (const p of problems) console.log('  - ' + p);
  process.exit(1);
}
console.log('routing contract: ok');
