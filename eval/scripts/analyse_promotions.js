#!/usr/bin/env node
'use strict';
/**
 * Why did these two cells pass, and is the thing they improved the thing a user cares about?
 *
 * A promotion is only interesting if the improvement is real. The two obvious ways for it not to be:
 *   1. the model bought readability by writing the language in a DIFFERENT script, and the judge cannot name that
 *      script, so it never reports the mismatch (the judge's SCRIPT_RANGES has no U+19xx block at all);
 *   2. the model bought readability by writing LESS - the brevity guard exists for exactly this.
 *
 *   node eval/scripts/analyse_promotions.js [--write]
 */
const fs = require('fs');
const path = require('path');
const { loadLadder, rowRanks } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const REPORTS = path.join(ROOT, 'eval', 'reports');
const WRITE = process.argv.includes('--write');
const ladder = loadLadder();

const SCRIPTS = {
  Limbu: /[\u1900-\u194F]/,
  Devanagari: /[\u0900-\u097F]/,
  Cyrillic: /[\u0400-\u04FF]/,
  Latin: /[\u0041-\u005A\u0061-\u007A\u00C0-\u024F\u1E00-\u1EFF]/,
  Arabic: /[\u0600-\u06FF]/,
  Bengali: /[\u0980-\u09FF]/,
  Tifinagh: /[\u2D30-\u2D7F]/,
  Han: /[\u4E00-\u9FFF]/,
};
const dominant = text => {
  let best = null;
  for (const [name, re] of Object.entries(SCRIPTS)) {
    const n = (text.match(new RegExp(re.source, 'g')) || []).length;
    if (n && (!best || n > best.n)) best = { name, n };
  }
  return best ? best.name : 'none';
};

const cells = [
  { round: 'ms15', tag: 'lif-Limb', family: 'translategemma-12b', expectedScript: 'Limbu', alternateScript: 'Devanagari' },
  { round: 'ms8', tag: 'tt-Latn', family: 'translategemma-12b', expectedScript: 'Latin', alternateScript: 'Cyrillic' },
];

const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const tree = (round, arm) => path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`);

const out = [];
for (const cell of cells) {
  const arms = ['A0', 'T1a', 'T1b', 'T1c'];
  const perArm = [];
  for (const arm of arms) {
    const tx = readJson(path.join(tree(cell.round, arm), 'translations', cell.family, `${cell.tag}.json`));
    const vd = readJson(path.join(tree(cell.round, arm), 'verdicts_v3', cell.family, `${cell.tag}.json`));
    if (!tx || !vd) continue;
    const rows = Object.values(tx);
    const scripts = {};
    let words = 0, empty = 0;
    for (const r of rows) {
      const t = String(r.normalized_translation || r.raw_translation || '');
      if (!t.trim()) { empty++; continue; }
      const s = dominant(t);
      scripts[s] = (scripts[s] || 0) + 1;
      words += t.trim().split(/\s+/).length;
    }
    const ranks = rowRanks(vd, null, ladder);
    const H = [0, 0, 0, 0, 0];
    for (const r of ranks.values()) H[r]++;
    const codes = {};
    for (const row of vd.rows || []) for (const c of row.codes || []) codes[c.code] = (codes[c.code] || 0) + 1;
    perArm.push({
      arm, rows: rows.length, scripts, empty,
      meanWords: Number((words / Math.max(1, rows.length - empty)).toFixed(2)),
      H, harm: ladder.harmOf(H),
      codes: Object.entries(codes).sort((a, b) => b[1] - a[1]).map(([code, n]) => `${code}:${n}`),
    });
  }

  // Row-level transitions from the baseline to the winning arm.
  const baseArm = perArm.find(a => a.arm === 'A0');
  const best = perArm.filter(a => a.arm !== 'A0').sort((a, b) => a.harm - b.harm)[0];
  const vBase = readJson(path.join(tree(cell.round, 'A0'), 'verdicts_v3', cell.family, `${cell.tag}.json`));
  const vBest = readJson(path.join(tree(cell.round, best.arm), 'verdicts_v3', cell.family, `${cell.tag}.json`));
  const txBase = readJson(path.join(tree(cell.round, 'A0'), 'translations', cell.family, `${cell.tag}.json`));
  const txBest = readJson(path.join(tree(cell.round, best.arm), 'translations', cell.family, `${cell.tag}.json`));
  const rb = rowRanks(vBase, null, ladder), rc = rowRanks(vBest, null, ladder);
  const transitions = {};
  const examples = [];
  for (const [row, a] of rb) {
    const b = rc.get(row);
    if (b === undefined) continue;
    transitions[`${a}->${b}`] = (transitions[`${a}->${b}`] || 0) + 1;
    if (a !== b && examples.length < 6) {
      const t = k => String((txBase[k] && (txBase[k].normalized_translation || txBase[k].raw_translation)) || '');
      const s = k => String((txBest[k] && (txBest[k].normalized_translation || txBest[k].raw_translation)) || '');
      examples.push({
        row, fromRank: a, toRank: b,
        baseline: t(row).slice(0, 80), candidate: s(row).slice(0, 80),
        candidateScript: dominant(s(row)),
      });
    }
  }
  // Script agreement on the winning arm: rows whose text is in the script the tag names.
  const bestTx = Object.values(txBest || {});
  const inExpected = bestTx.filter(r => dominant(String(r.normalized_translation || r.raw_translation || '')) === cell.expectedScript).length;
  const inAlternate = bestTx.filter(r => dominant(String(r.normalized_translation || r.raw_translation || '')) === cell.alternateScript).length;

  out.push({
    ...cell, perArm, bestArm: best.arm, transitions,
    scriptAgreement: {
      expected: cell.expectedScript, inExpected, alternate: cell.alternateScript, inAlternate,
      rows: bestTx.length,
      note: 'Rows in the alternate script are still the right language. Whether that is acceptable is a product decision; the judge cannot see it when the alternate script is not in its ranges.',
    },
    judgeCanSeeExpectedScript: (() => {
      const src = fs.readFileSync(path.join(__dirname, 'lib', 'judge_v3.js'), 'utf8');
      const hasBlock = cell.expectedScript === 'Limbu' ? !!/u19[0-9a-f]{2}/i.test(src) : true;
      return hasBlock;
    })(),
    examples,
  });
}

// ------------------------------------------------------------------ corpus-wide script compliance
// The judge can only refuse a script it can name. This sweep asks a different question, answerable without the judge:
// does the candidate text use the script its tag names? A cell can improve on harm and still be unusable for the tag.
// `profiles` is keyed by LANGUAGE, not by tag, and `inventory` is the tag list. An explicit-script tag inherits the
// language's expected scripts (lif-Limb -> lif -> ["Limbu"]); the profile also carries `detectorGap`, which is the
// judge's own admission that it cannot see the script.
const profileFile = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'steering', 'script_profiles.json'), 'utf8'));
const profiles = profileFile.profiles;
const rescore = JSON.parse(fs.readFileSync(path.join(REPORTS, 'multiscript_rescore_sev2.json'), 'utf8'));
const compliance = [];
for (const r of rescore.results) {
  if (!r.arm) continue;
  const prof = profiles[r.tag] || profiles[String(r.tag).split('-')[0]];
  if (!prof || !prof.expectedScripts || !prof.expectedScripts.length) continue;
  const expected = new Set(prof.expectedScripts);
  const read = (arm) => {
    const f = path.join(tree(r.round, arm), 'translations', r.family, `${r.tag}.json`);
    return readJson(f);
  };
  const txC = read(r.arm), txB = read('A0');
  if (!txC || !txB) continue;
  const rate = (tx) => {
    const rows = Object.values(tx);
    const ok = rows.filter(x => expected.has(dominant(String(x.normalized_translation || x.raw_translation || '')))).length;
    return { ok, n: rows.length, rate: rows.length ? ok / rows.length : 0 };
  };
  const cb = rate(txB), cc = rate(txC);
  compliance.push({
    tag: r.tag, family: r.family, arm: r.arm, verdict: r.verdict, drop: r.drop, split: r.split,
    expected: [...expected], detectorGap: prof.detectorGap === true,
    baselineRate: Number(cb.rate.toFixed(3)), candidateRate: Number(cc.rate.toFixed(3)),
    candidateOk: cc.ok, rows: cc.n,
    scriptBought: cc.rate < 0.5 && cb.rate < 0.5,
  });
}
const promotedCompliance = compliance.filter(c => c.verdict === 'would-certify-if-confirmed');
const scriptBoughtPromotions = promotedCompliance.filter(c => c.scriptBought);

if (WRITE) {
  const target = path.join(REPORTS, 'promotions_analysis_2026-12-10.json');
  const payload = JSON.stringify({ generatedAt: new Date().toISOString(), cells: out, compliance }, null, 2);
  fs.writeFileSync(target, payload + String.fromCharCode(10));
}
console.log(`
=== corpus script compliance (${compliance.length} cells with stored translations)`);
console.log('promoted cells:', promotedCompliance.map(c => `${c.tag} ${c.candidateRate}`).join(' | ') || 'none');
console.log('cells whose candidate text is under 50% in the script its tag names:', compliance.filter(c => c.candidateRate < 0.5).length);
const bad = compliance.filter(c => c.candidateRate < 0.5).sort((a, b) => (b.drop || 0) - (a.drop || 0)).slice(0, 8);
for (const c of bad) console.log(`  ${c.tag}/${c.family} ${c.arm} ${c.verdict} drop ${Math.round(c.drop || 0)} script ${c.expected.join('+')} base ${c.baselineRate} cand ${c.candidateRate}`);

for (const c of out) {
  console.log(`\n=== ${c.tag} / ${c.family}  (winner ${c.bestArm})`);
  for (const a of c.perArm) {
    console.log(`  ${a.arm.padEnd(3)} harm ${String(a.harm).padStart(5)}  H ${JSON.stringify(a.H)}  script ${JSON.stringify(a.scripts)}  words ${a.meanWords}  ${a.codes.slice(0, 4).join(' ')}`);
  }
  console.log('  transitions:', JSON.stringify(c.transitions));
  console.log('  script agreement:', JSON.stringify(c.scriptAgreement.inExpected) + '/' + c.scriptAgreement.rows,
    'in', c.expectedScript, '|', c.scriptAgreement.inAlternate, 'in', c.alternateScript,
    '| judge can see', c.expectedScript + ':', c.judgeCanSeeExpectedScript);
  for (const e of c.examples) console.log(`   row ${e.row} ${e.fromRank}->${e.toRank} [${e.candidateScript}] ${e.baseline} => ${e.candidate}`);
}
