#!/usr/bin/env node
'use strict';
/**
 * Selection over the three steering shapes, then the per-language tag claim.
 *
 * `decide_steering_arms.js` answers one question per arm: does this text beat the baseline on this cell, with the
 * ladder rules and the measured noise floor. It cannot answer the round's real question, which has two layers:
 *
 *   1. per configuration (tag, family): which of the three shapes is the winner, if any clears a threshold that
 *      accounts for three attempts;
 *   2. per language: does one tag beat the other, once both sides are at their own best confirmed text.
 *
 * Both layers are multiplicity problems, and neither is a difference of maxima. So this script reads the per-cell
 * results, then:
 *
 *   selection   pAdj = min(1, ATTEMPTS x p_raw), gates ANDed, per configuration
 *   across T1   Holm over the configurations that reach selection
 *   report      a configuration with no winner is recorded as a no-winner baseline, never dropped
 *
 * It writes a report and never edits a verdict. `--write` emits eval/reports/multiscript_selection.json.
 *
 *   node eval/scripts/select_tag_attempts.js --round=ms1 --arms=T1a,T1b,T1c --baseline=A0 \
 *        --decisions=eval/reports/steering_ms1_decision_T1a.json,...
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
  return hit === undefined ? d : hit.slice(n.length + 3);
};
const WRITE = process.argv.includes('--write');
const ROUND = arg('round', 'ms1');
const BASELINE = arg('baseline', 'A0');
const ARMS = String(arg('arms', '')).split(',').map(s => s.trim()).filter(Boolean);
const DECISION_FILES = String(arg('decisions', '')).split(',').map(s => s.trim()).filter(Boolean);
const ATTEMPTS = Number(arg('attempts', '3'));

if (!ARMS.length) { console.error('no --arms'); process.exit(2); }

function readJson(p) { return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; }

// Collect per-cell results from the decision files. Each decision carries one arm's comparisons.
// `acceptedCells` is the decision's own verdict; a selection report may add detail, never overrule it.
const acceptedByDecision = new Set();
const cells = new Map();   // key family|tag|arm
for (const file of DECISION_FILES) {
  const d = readJson(path.resolve(ROOT, file));
  if (!d) { console.error(`missing decision file ${file}`); continue; }
  for (const a of (d.acceptedCells || [])) acceptedByDecision.add(`${a.tag}|${a.family}|${a.arm}`);
  for (const [key, c] of Object.entries(d.comparisons_detail || {})) {
    const famTag = key;
    const arm = c.arm;
    const ladder = c.ladder || null;
    cells.set(`${famTag}|${arm}`, {
      family: c.family, tag: c.tag, arm,
      // The ladder decides on a rank-move sign test (decide_steering_arms.js:879), NOT on the binary row McNemar.
      // Reading c.pRaw here made every selection report quote a statistic the rule never used: wo read as p 0.549
      // while the rule applied 1.000.
      pRaw: ladder && ladder.pRaw !== undefined ? ladder.pRaw : (c.pRaw === undefined ? null : c.pRaw),
      pBinary: c.pRaw === undefined ? null : c.pRaw,
      p: ladder && ladder.p !== undefined ? ladder.p : c.p,
      invalid: c.invalid || null,
      testBasis: c.testBasis || null,
      gates: ladder ? ladder.gates : null,
      harmBase: ladder ? ladder.harmBase : null,
      harmCand: ladder ? ladder.harmCand : null,
      harmDrop: ladder ? ladder.harmDrop : null,
      floorHarm: ladder ? ladder.floorHarm : null,
      dominanceOk: ladder ? ladder.dominanceOk : null,
      abstentionOk: ladder ? (ladder.gates && ladder.gates.abstention) : null,
      dualBound: ladder ? (ladder.gates && ladder.gates.dualBound) : null,
    });
  }
}

// A configuration is (family, tag). Its attempts are the arms that measured it.
const configurations = new Map();
for (const c of cells.values()) {
  const key = `${c.family}|${c.tag}`;
  if (!configurations.has(key)) configurations.set(key, { family: c.family, tag: c.tag, attempts: [] });
  configurations.get(key).attempts.push(c);
}

// `significant` belongs here: it was missing, so this script published WIN for configurations whose own decision file
// said accepted:false (bjn-Latn/T1b ladder p 0.061, uz-Cyrl/T1b pAdj 1) while refusing tt-Latn, which the decision had
// accepted. The gate set and the p must come from the rule that decided, not be re-derived here.
const REQUIRED_GATES = ['floorMeasured', 'dualBound', 'dominance', 'harmDrop', 'abstention', 'evaluable', 'provenance', 'significant'];

function gateFailures(gates) {
  if (!gates) return ['no ladder'];
  return REQUIRED_GATES.filter(g => gates[g] !== true);
}

// Selection inside each configuration: the best attempt by p_raw, then the attempt-count correction.
const selected = [];
for (const cfg of configurations.values()) {
  const usable = cfg.attempts.filter(a => a.pRaw !== null && !a.invalid);
  if (!usable.length) {
    // Distinguish "no data" from "measured, and neither side can produce the language". Both land here because an
    // unpaired comparison has no p, but they mean opposite things: the first is a gap in the round, the second is a
    // result - the family cannot render this script, with or without steering.
    const bothFailed = cfg.attempts.length > 0 && cfg.attempts.every(a => a.invalid && a.testBasis && /baseline cell failed outright/.test(a.testBasis));
    selected.push({
      ...cfg, winner: null, pRaw: null, pAdj: null, gatesOk: false,
      why: bothFailed ? 'baseline unusable and candidate also failed: the family cannot produce this script'
                      : 'no usable attempt (invalid or missing data)',
      failures: [bothFailed ? 'family cannot produce this script' : 'no usable attempt'],
    });
    continue;
  }
  // Selection is by HARM DROP, not by smallest p. A two-sided p is small for a large worsening as well as for a large
  // improvement: `pa-Arab`/12b measured pRaw 0.000 with every gate failing because the candidate was catastrophic.
  // Picking the smallest p would have selected that as the "winner" and then rejected it on the gates, hiding the
  // fact that the choice itself was wrong.
  usable.sort((a, b) => (b.harmDrop || 0) - (a.harmDrop || 0));
  const best = usable[0];
  const failures = gateFailures(best.gates);
  const decisionKey = `${cfg.tag}|${cfg.family}|${best.arm}`;
  const decisionAccepted = acceptedByDecision.size ? acceptedByDecision.has(decisionKey) : null;
  if (decisionAccepted === false && failures.length === 0) failures.push('decision-not-accepted');
  const pAdjAttempts = Math.min(1, ATTEMPTS * best.pRaw);
  selected.push({
    family: cfg.family, tag: cfg.tag,
    decisionAccepted,
    winner: failures.length === 0 ? best.arm : null,
    bestArm: best.arm,
    pRaw: best.pRaw,
    pAdj: pAdjAttempts,
    harmBase: best.harmBase, harmCand: best.harmCand, harmDrop: best.harmDrop, floorHarm: best.floorHarm,
    gatesOk: failures.length === 0,
    failures,
    attempts: usable.map(a => ({ arm: a.arm, pRaw: a.pRaw, harmDrop: a.harmDrop, selected: a.arm === best.arm })),
  });
}

// Holm across the configurations that reach selection, on the attempt-corrected p.
const tested = selected.filter(s => s.pAdj !== null).sort((a, b) => a.pAdj - b.pAdj);
const m = tested.length;
let rejectAll = true;
for (let i = 0; i < tested.length; i++) {
  const threshold = 0.05 / (m - i);
  const s = tested[i];
  s.holmThreshold = threshold;
  s.holmPass = rejectAll && s.gatesOk && s.pAdj <= threshold;
  if (!s.holmPass) rejectAll = false;
}

// A configuration is only a winner if BOTH the gates and the Holm test pass. The gate verdict was set before the
// multiplicity correction existed, so `sd-Deva`/12b was labelled WIN T1a at pAdj 0.355 - gates passed, significance did
// not. Clearing it here keeps the two conditions in one place instead of trusting an earlier flag.
for (const s of tested) {
  if (!s.holmPass && s.winner) {
    s.winner = null;
    s.failures = [...s.failures, 'holm'];
  }
}

const winners = selected.filter(s => s.winner);
const noWinner = selected.filter(s => !s.winner);

// Per-language tag claim: the measured direction across languages, never a difference of maxima.
const byLanguage = new Map();
for (const s of selected) {
  const language = String(s.tag).split('-')[0];
  if (!byLanguage.has(language)) byLanguage.set(language, []);
  byLanguage.get(language).push(s);
}
const languages = [];
for (const [language, tags] of byLanguage) {
  if (tags.length < 2) continue;
  // Direction: a tag with a confirmed winner beats one with none; two winners are compared on harm drop, and that
  // comparison is descriptive only - the claim across languages is what gets reported.
  const withWinner = tags.filter(t => t.winner);
  let preferred = null;
  if (withWinner.length === 1) preferred = withWinner[0].tag;
  else if (withWinner.length > 1) {
    const sorted = [...withWinner].sort((a, b) => (b.harmDrop || 0) - (a.harmDrop || 0));
    preferred = sorted[0].tag;
  }
  languages.push({ language, tags: tags.map(t => t.tag), preferred, decisive: withWinner.length === 1, detail: tags });
}

const report = {
  note: 'Selection over three steering shapes per configuration, then the per-language tag preference. Selection is '
    + 'attempt-corrected (ATTEMPTS x p_raw) and Holm-corrected across configurations; a configuration without a winner '
    + 'is reported as a no-winner baseline. The per-language preference is a description of measured directions, not a '
    + 'difference of maxima.',
  round: ROUND, baseline: BASELINE, arms: ARMS, attemptsPerConfiguration: ATTEMPTS,
  configurations: selected.length,
  configurationsWithWinner: winners.length,
  noWinnerBaselines: noWinner.length,
  holmFamilySize: m,
  selected,
  languages,
  generatedAt: new Date().toISOString(),
};

console.log(`configurations ${report.configurations} · winners ${report.configurationsWithWinner} · no-winner ${report.noWinnerBaselines} · holm family ${m}`);
for (const s of selected) {
  const verdict = s.winner ? `WIN ${s.winner}` : 'no winner';
  console.log(`  ${s.family.padEnd(20)} ${s.tag.padEnd(9)} ${verdict.padEnd(12)} pRaw ${s.pRaw === null ? '-' : s.pRaw.toFixed(3)} pAdj ${s.pAdj === null ? '-' : s.pAdj.toFixed(3)} ${s.failures.length ? 'fails ' + s.failures.join(',') : ''}`);
}
for (const l of languages) console.log(`  language ${l.language}: ${l.decisive ? `prefers ${l.preferred}` : 'no decisive preference yet'}`);

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'reports', `multiscript_selection_${ROUND}.json`);
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  console.log(`wrote ${path.relative(ROOT, out)}`);
} else {
  console.log('dry: add --write to emit the selection report');
}
