#!/usr/bin/env node
/**
 * Model x language pairs that failed to produce output, repeatedly.
 *
 * The question this answers is narrow and operational: **which (model, language) pairs have already produced no
 * output N times?** Those are candidates for a per-pair blacklist — not a language blocklist, because a language one
 * model cannot handle may be fine on another, and not a judge finding, because the judge is not involved.
 *
 * Evidence comes from `workers/*.json` `failedCells` (the harness's own record of an attempt that ended with no usable
 * output) and from the translation trees (what a successful attempt left behind). Failures are deduplicated by
 * (run, family, tag, error): the same attempt is sometimes recorded by two workers, and counting it twice would
 * manufacture the four failures the rule is looking for.
 *
 * Usage: node eval/scripts/analyse_translation_failures.js [--threshold=4]
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const THRESHOLD = Number(arg('threshold', '4'));
const RUNS_DIR = path.join(ROOT, 'eval', 'runs');
const OUT_JSON = path.join(ROOT, 'eval', 'reports', `translation_failures.json`);
const OUT_MD = path.join(ROOT, 'eval', 'reports', `translation_failures.md`);

const runs = fs.readdirSync(RUNS_DIR).filter(d => fs.statSync(path.join(RUNS_DIR, d)).isDirectory());
const keyOf = (f, t) => `${f}|${t}`;

// Second reading of "failed": the model returned text, but no row of that cell was ever usable (ok = 0). That is the
// failure an operator actually sees in the product, and it is far more common than an empty response.
const judged = new Map();          // family|tag -> {runs, zeroOk, usable, bestOk}
for (const run of runs) {
  const vdir = path.join(RUNS_DIR, run, 'verdicts_v3');
  if (!fs.existsSync(vdir)) continue;
  for (const fam of fs.readdirSync(vdir)) {
    const dir = path.join(vdir, fam);
    if (!fs.statSync(dir).isDirectory() || fam.startsWith('_')) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json') || file.includes('.different-')) continue;
      let v; try { v = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); } catch { continue; }
      const ok = Number((v.index && v.index.ok) || 0);
      const k = keyOf(fam, file.replace(/\.json$/, ''));
      if (!judged.has(k)) judged.set(k, { runs: 0, zeroOk: 0, usable: 0, bestOk: 0 });
      const j = judged.get(k);
      j.runs++; if (ok === 0) j.zeroOk++; else j.usable++;
      j.bestOk = Math.max(j.bestOk, ok);
    }
  }
}
const pairs = new Map();          // family|tag -> record

function record(family, tag) {
  const k = keyOf(family, tag);
  if (!pairs.has(k)) pairs.set(k, {
    family, tag,
    failures: new Map(),          // "run\0error" -> {run, error, host}
    successes: new Set(),         // runs that left a usable translation cell behind
  });
  return pairs.get(k);
}

let workerFiles = 0, rawFailures = 0, duplicates = 0;
for (const run of runs) {
  const wdir = path.join(RUNS_DIR, run, 'workers');
  if (fs.existsSync(wdir)) {
    for (const file of fs.readdirSync(wdir)) {
      workerFiles++;
      let w; try { w = JSON.parse(fs.readFileSync(path.join(wdir, file), 'utf8')); } catch { continue; }
      for (const c of w.failedCells || []) {
        rawFailures++;
        const rec = record(c.family, c.tag);
        const key = `${run}\u0000${c.error}`;
        if (rec.failures.has(key)) { duplicates++; continue; }
        rec.failures.set(key, { run, error: c.error, host: w.host || w.worker || null });
      }
    }
  }
  // A translation cell present in a run means that attempt produced output, whatever else went wrong.
  const tdir = path.join(RUNS_DIR, run, 'translations');
  if (fs.existsSync(tdir)) {
    for (const fam of fs.readdirSync(tdir)) {
      const dir = path.join(tdir, fam);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.json')) continue;
        record(fam, file.replace(/\.json$/, '')).successes.add(run);
      }
    }
  }
}

const rows = [...pairs.values()].map(p => {
  const byRun = new Map();
  for (const f of p.failures.values()) byRun.set(f.run, (byRun.get(f.run) || 0) + 1);
  return {
    family: p.family,
    tag: p.tag,
    failedRuns: byRun.size,
    failedAttempts: p.failures.size,
    successRuns: p.successes.size,
    neverProducedOutput: p.successes.size === 0,
    errors: [...new Set([...p.failures.values()].map(f => f.error))].slice(0, 4),
    detail: [...p.failures.values()].map(f => `${f.run}: ${f.error}`).slice(0, 8),
  };
}).filter(r => r.failedAttempts > 0)
  .sort((a, b) => (b.failedRuns - a.failedRuns) || (b.failedAttempts - a.failedAttempts) || a.tag.localeCompare(b.tag));

const blacklist = rows.filter(r => r.failedRuns >= THRESHOLD);

// Tier A: no usable row in any run — the pair has never worked, so blocking it costs nothing that exists.
// Tier B: zero usable rows in >= THRESHOLD runs but a usable row somewhere — it demonstrably can work, so blocking it
// would discard coverage. These stay on a watchlist and need a human decision, not a rule.
const noUsable = [...judged.entries()].map(([k, j]) => {
  const [family, tag] = k.split('|');
  return { family, tag, judgedRuns: j.runs, zeroUsableRuns: j.zeroOk, usableRuns: j.usable, bestOk: j.bestOk };
}).filter(r => r.zeroUsableRuns >= THRESHOLD)
  .sort((a, b) => (b.zeroUsableRuns - a.zeroUsableRuns) || a.tag.localeCompare(b.tag));
const tierA = noUsable.filter(r => r.bestOk === 0);
const tierB = noUsable.filter(r => r.bestOk > 0);
const never = rows.filter(r => r.neverProducedOutput);

const summary = {
  at: new Date().toISOString(),
  rule: `blacklist a (model, language) pair when it produced no output in at least ${THRESHOLD} distinct runs`,
  runsConsidered: runs.length,
  workerFiles,
  rawFailures,
  duplicatesCollapsed: duplicates,
  pairsWithAnyFailure: rows.length,
  pairsAtOrAboveThreshold: blacklist.length,
  pairsThatNeverProducedOutput: never.length,
  noUsableOutput: {
    rule: `zero usable rows in at least ${THRESHOLD} judged runs`,
    tierA_neverWorked: tierA,
    tierB_workedSometimes: tierB,
  },
  rows,
};

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2) + '\n');

const md = [];
md.push('# Model × language pairs that produced no output');
md.push('');
md.push(`${summary.at}. Rule: **${summary.rule}**.`);
md.push('');
md.push('A *pair* is one model family on one language tag. This is not a language blocklist: a language one model cannot');
md.push('handle may translate fine on another, and blocking the language would remove that coverage.');
md.push('');
md.push(`- runs examined: **${runs.length}** (${workerFiles} worker records, ${rawFailures} raw failures, ${duplicates} duplicates collapsed)`);
md.push(`- pairs with any no-output failure: **${rows.length}**`);
md.push(`- pairs at or above the ${THRESHOLD}-run threshold: **${blacklist.length}**`);
md.push(`- pairs that never produced output in any run: **${never.length}**`);
md.push('');
md.push(`## Blacklist candidates (≥ ${THRESHOLD} runs with no output)`);
md.push('');
md.push('| model | language | runs failed | attempts | runs succeeded | never produced output |');
md.push('|---|---|---|---|---|---|');
for (const r of blacklist) md.push(`| ${r.family} | ${r.tag} | ${r.failedRuns} | ${r.failedAttempts} | ${r.successRuns} | ${r.neverProducedOutput ? 'yes' : 'no'} |`);
md.push('');
if (!blacklist.length) {
  md.push(`No pair reached ${THRESHOLD} runs. The most frequent is listed below with the evidence it would need.`);
  md.push('');
}
md.push('## Reading 2 — text came back, but no row was usable');
md.push('');
md.push(`A cell with \`ok = 0\` in at least ${THRESHOLD} judged runs. This is the failure an operator sees, and it is the only reading that reaches the threshold at all.`);
md.push('');
md.push('### Tier A — never produced a usable row in any run (safe to blacklist)');
md.push('');
md.push('| model | language | runs with 0 usable rows | judged runs | best ok ever |');
md.push('|---|---|---|---|---|');
for (const r of tierA) md.push(`| ${r.family} | ${r.tag} | ${r.zeroUsableRuns} | ${r.judgedRuns} | ${r.bestOk} |`);
md.push('');
md.push('### Tier B — zero usable rows repeatedly, but usable somewhere (do **not** blacklist on the rule alone)');
md.push('');
md.push('| model | language | runs with 0 usable rows | judged runs | best ok ever |');
md.push('|---|---|---|---|---|');
for (const r of tierB) md.push(`| ${r.family} | ${r.tag} | ${r.zeroUsableRuns} | ${r.judgedRuns} | ${r.bestOk} |`);
md.push('');
md.push('## Reading 1 — the model returned nothing at all');
md.push('');
md.push('Empty, aborted or unparseable responses, from the harness own failure records.');
md.push('');
md.push('');
md.push('| model | language | runs failed | attempts | succeeded | sample error |');
md.push('|---|---|---|---|---|---|');
for (const r of rows) md.push(`| ${r.family} | ${r.tag} | ${r.failedRuns} | ${r.failedAttempts} | ${r.successRuns} | ${String(r.errors[0] || '').replace(/\|/g, '/').slice(0, 70)} |`);
md.push('');
fs.writeFileSync(OUT_MD, md.join('\n'));

console.log(JSON.stringify({
  runsConsidered: summary.runsConsidered,
  rawFailures: summary.rawFailures,
  duplicatesCollapsed: summary.duplicatesCollapsed,
  pairsWithAnyFailure: summary.pairsWithAnyFailure,
  threshold: THRESHOLD,
  pairsAtOrAboveThreshold: blacklist.map(r => `${r.family}|${r.tag} (${r.failedRuns} runs)`),
  neverProducedOutput: never.map(r => `${r.family}|${r.tag}`),
}, null, 2));
console.log(`wrote ${path.relative(ROOT, OUT_JSON)} and ${path.relative(ROOT, OUT_MD)}`);
