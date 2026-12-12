#!/usr/bin/env node
'use strict';
/**
 * Certifications must be checkable against stored verdicts, not asserted in prose.
 *
 * A certification says: this (tag, family, arm) improved on FRESH generations, by more than noise, without raising
 * unreadable rows, and the text it delivers is in the script the tag names. This script re-derives every number from
 * the verdict files and fails if the record and the evidence disagree, if the rule sha has moved, or if a certified
 * cell would fail the script-compliance gate.
 *
 *   node eval/scripts/check_certifications.js
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadLadder, rowRanks, harmOf } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const ladder = loadLadder();
const SCRIPT_RES = {
  Latin: /[\u0041-\u005A\u0061-\u007A\u00C0-\u024F\u1E00-\u1EFF]/, Cyrillic: /[\u0400-\u04FF]/,
  Devanagari: /[\u0900-\u097F]/, Bengali: /[\u0980-\u09FF]/, Gurmukhi: /[\u0A00-\u0A7F]/,
  Arabic: /[\u0600-\u06FF]/, Limbu: /[\u1900-\u194F]/, Tifinagh: /[\u2D30-\u2D7F]/, Han: /[\u4E00-\u9FFF]/,
};
const dominant = t => {
  let best = null;
  for (const [n, re] of Object.entries(SCRIPT_RES)) {
    const c = (String(t).match(new RegExp(re.source, 'g')) || []).length;
    if (c && (!best || c > best.c)) best = { n, c };
  }
  return best ? best.n : 'none';
};

// Students t quantiles. Recorded here rather than imported so the gate is auditable: t(0.995, df) is the two-sided
// 99% critical value at the rule's alpha per finalist 0.01, and t(0.80, df) is the power term.
const T_995 = { 1: 63.657, 2: 9.925, 3: 5.841, 4: 4.604, 5: 4.032, 6: 3.707, 7: 3.499, 8: 3.355, 9: 3.250, 10: 3.169 };
const T_80 = { 1: 1.376, 2: 1.061, 3: 0.978, 4: 0.941, 5: 0.920, 6: 0.906, 7: 0.896, 8: 0.889, 9: 0.883, 10: 0.879 };

const checks = [];
const ok = (cond, name, detail) => checks.push({ ok: !!cond, name, detail });

const ruleRaw = fs.readFileSync(path.join(ROOT, 'eval', 'steering', 'decision_rule_sev2.json'));
const ruleSha = crypto.createHash('sha256').update(ruleRaw).digest('hex');
const file = path.join(ROOT, 'eval', 'steering', 'certifications.json');
const certs = readJson(file);
if (!certs) { console.log('no certifications.json: nothing to check (that is a state, not a failure)'); process.exit(0); }

const profiles = readJson(path.join(ROOT, 'eval', 'steering', 'script_profiles.json')).profiles;

for (const c of certs.certifications) {
  // The stamp may live on the entry or on the file header; either is fine, but it must be the rule that is on disk.
  const stampVersion = c.ruleVersion || certs.ruleVersion;
  const stampSha = c.ruleSha256 || certs.ruleSha256;
  ok(stampVersion === 'sev-v2', `${c.tag}: certified under sev-v2`, `record says ${stampVersion}`);
  ok(stampSha === ruleSha, `${c.tag}: rule sha matches the rule on disk`,
    `record ${String(stampSha).slice(0, 12)} vs disk ${ruleSha.slice(0, 12)}`);

  const drops = [];
  for (const p of c.pairs) {
    const vb = readJson(path.join(ROOT, 'eval', 'runs', `steering-${p.round}-${p.baselineArm}`, 'verdicts_v3', c.family, `${c.tag}.json`));
    const vc = readJson(path.join(ROOT, 'eval', 'runs', `steering-${p.round}-${p.arm}`, 'verdicts_v3', c.family, `${c.tag}.json`));
    ok(vb && vc, `${c.tag}/${p.round}: both verdict files exist`);
    if (!vb || !vc) continue;
    const rb = rowRanks(vb, null, ladder), rc = rowRanks(vc, null, ladder);
    const Hb = [0, 0, 0, 0, 0], Hc = [0, 0, 0, 0, 0];
    let r0b = 0, r0c = 0;
    for (const [row, a] of rb) {
      const b = rc.get(row);
      if (b === undefined) continue;
      Hb[a]++; Hc[b]++;
      if (a === 0) r0b++;
      if (b === 0) r0c++;
    }
    const drop = harmOf(Hb, ladder.costOf) - harmOf(Hc, ladder.costOf);
    drops.push(drop);
    ok(drop === p.drop, `${c.tag}/${p.round}: recorded drop ${p.drop} is the measured drop`, `measured ${drop}`);
    ok(r0c <= r0b, `${c.tag}/${p.round}: rank-0 rows did not rise`, `${r0b}->${r0c}`);
    const dom = [0, 1, 2, 3, 4].every(k =>
      Hc[k] <= Hb[k] + [0, 1, 2, 3, 4].slice(0, k).reduce((s, j) => s + Math.max(0, Hb[j] - Hc[j]), 0));
    ok(dom, `${c.tag}/${p.round}: dominance holds`);
  }

  const mean = drops.reduce((s, x) => s + x, 0) / drops.length;
  const sd = drops.length > 1 ? Math.sqrt(drops.reduce((s, x) => s + (x - mean) ** 2, 0) / (drops.length - 1)) : null;
  ok(Math.abs(mean - c.meanDrop) < 1, `${c.tag}: recorded mean drop ${c.meanDrop}`, `measured ${mean.toFixed(1)}`);

  // sev-v2 r5: paired t interval on INDEPENDENT generation pairs. Pairs that share baseline bytes are one pair, so
  // byte-identity is checked rather than trusted: ms8c-A0 and ms8c2-A0 were identical and produced a sd of 79 that
  // measured candidate-side variance only.
  const baselines = new Set();
  for (const p of c.pairs) {
    const tx = path.join(ROOT, 'eval', 'runs', `steering-${p.round}-${p.baselineArm}`, 'translations', c.family, `${c.tag}.json`);
    if (fs.existsSync(tx)) baselines.add(crypto.createHash('sha256').update(fs.readFileSync(tx)).digest('hex'));
  }
  ok(baselines.size === c.pairs.length, `${c.tag}: every pair has an independent baseline generation`,
    `${baselines.size} distinct baselines for ${c.pairs.length} pairs`);
  ok(c.pairs.length >= 3, `${c.tag}: at least three independent pairs (df >= 2)`);

  if (drops.length >= 3 && sd !== null) {
    const df = drops.length - 1;
    const tCrit = T_995[df], tPow = T_80[df];
    const se = sd / Math.sqrt(drops.length);
    const lcb = mean - tCrit * se;
    const mdes = (tCrit + tPow) * se;
    ok(lcb > mdes, `${c.tag}: LCB99 ${lcb.toFixed(0)} > MDES ${mdes.toFixed(0)} (df ${df})`);
    ok(Math.abs(mdes - c.mdes) < 1, `${c.tag}: recorded MDES ${c.mdes}`, `measured ${mdes.toFixed(0)}`);
    ok(Math.abs(lcb - c.lcb99) < 1, `${c.tag}: recorded LCB99 ${c.lcb99}`, `measured ${lcb.toFixed(0)}`);
  } else {
    ok(false, `${c.tag}: certification needs >=3 independent pairs, found ${drops.length}`);
  }

  // Script compliance: the tag must name a script the delivered text is actually in.
  const prof = profiles[c.tag] || profiles[String(c.tag).split('-')[0]];
  if (prof && prof.kind === 'explicit-script-tag') {
    for (const p of c.pairs) {
      const tx = readJson(path.join(ROOT, 'eval', 'runs', `steering-${p.round}-${p.arm}`, 'translations', c.family, `${c.tag}.json`));
      const rows = Object.values(tx || {});
      const good = rows.filter(r => prof.expectedScripts.includes(dominant(r.normalized_translation || r.raw_translation || ''))).length;
      ok(rows.length && good / rows.length > 0.5, `${c.tag}/${p.round}: delivered script is >50% ${prof.expectedScripts.join('+')}`,
        `${good}/${rows.length}`);
    }
  }
}

const failed = checks.filter(c => !c.ok);
for (const f of failed) console.log(`FAIL ${f.name}${f.detail ? ' — ' + f.detail : ''}`);
console.log(`${checks.length - failed.length}/${checks.length} certification checks passed`);
process.exit(failed.length ? 1 : 0);
