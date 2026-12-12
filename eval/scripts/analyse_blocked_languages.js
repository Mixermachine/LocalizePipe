#!/usr/bin/env node
/**
 * Which languages no family could translate at all — the evidence base for a blocklist.
 *
 * "Always failed" is not the same as "failed in this run". A cell can fail for a model-level reason (empty output,
 * truncated generation) or for a language-level reason (produced text in the wrong language, or produced the wrong
 * content). This script separates the two and then asks the only question that matters for blocking: **did any model,
 * in any run, ever produce a usable row for this language?**
 *
 * A language is a strict blocklist candidate only when every family failed in the reference run *and* every steering
 * arm that ever touched it also failed. Everything weaker is reported as a watchlist, because blocking a language a
 * model can partly translate would remove real coverage.
 *
 * Usage: node eval/scripts/analyse_blocked_languages.js [--run=regen-2026-12-04]
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const RUN = arg('run', 'regen-2026-12-04');
const VERDICTS = path.join(ROOT, 'eval', 'runs', RUN, 'verdicts_v3');
const RUNS_DIR = path.join(ROOT, 'eval', 'runs');
const OUT_JSON = path.join(ROOT, 'eval', 'reports', `blocked_languages_${RUN}.json`);
const OUT_MD = path.join(ROOT, 'eval', 'reports', `blocked_languages_${RUN}.md`);

function readCells(verdictsDir) {
  const byTag = new Map();
  if (!fs.existsSync(verdictsDir)) return byTag;
  for (const fam of fs.readdirSync(verdictsDir)) {
    const dir = path.join(verdictsDir, fam);
    if (!fs.statSync(dir).isDirectory() || fam.startsWith('_')) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json') || file.includes('.different-')) continue;
      const v = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      const tag = file.replace(/\.json$/, '');
      if (!byTag.has(tag)) byTag.set(tag, new Map());
      byTag.get(tag).set(fam, {
        status: v.status,
        ok: Number((v.index && v.index.ok) || 0),
        failed: Number((v.index && v.index.C) || 0),
        uncertain: Number((v.index && v.index.U) || 0),
        n: Number((v.index && v.index.N) || 0),
      });
    }
  }
  return byTag;
}

const reference = readCells(VERDICTS);
if (!reference.size) { console.error(`refusing: no verdicts under ${path.relative(ROOT, VERDICTS)}`); process.exit(2); }

// Every steering arm that ever produced a cell, so "never translated" cannot be an artefact of one prompt.
const steering = new Map();
const steeringRuns = fs.existsSync(RUNS_DIR)
  ? fs.readdirSync(RUNS_DIR).filter(d => d.startsWith('steering-') && fs.existsSync(path.join(RUNS_DIR, d, 'verdicts_v3')))
  : [];
for (const run of steeringRuns) {
  for (const [tag, fams] of readCells(path.join(RUNS_DIR, run, 'verdicts_v3'))) {
    for (const [fam, cell] of fams) {
      const key = `${tag}`;
      const best = steering.get(key);
      if (!best || cell.ok > best.ok) steering.set(key, { ok: cell.ok, run, fam, status: cell.status });
    }
  }
}

const rows = [];
for (const [tag, fams] of reference) {
  const cells = [...fams.entries()];
  const failedFamilies = cells.filter(([, c]) => c.status === 'language_failure');
  const bestOk = Math.max(...cells.map(([, c]) => c.ok));
  const best = cells.slice().sort((a, b) => b[1].ok - a[1].ok)[0];
  const steer = steering.get(tag);
  rows.push({
    tag,
    families: cells.length,
    failedFamilies: failedFamilies.length,
    allFailed: failedFamilies.length === cells.length,
    bestOk,
    bestFamily: best[0],
    bestFailed: best[1].failed,
    bestUncertain: best[1].uncertain,
    // A cell with no usable rows but a large abstention share is *not* evidence that the model cannot translate: it
    // is evidence that the judge declined. Separating the two is the difference between blocking and burning coverage.
    bestUncertainShare: best[1].n ? Number((best[1].uncertain / best[1].n).toFixed(3)) : null,
    // The whole point: no model produced a single usable row, anywhere, ever.
    neverTranslated: bestOk === 0,
    steeringBestOk: steer ? steer.ok : null,
    steeringEvidence: steer ? `${steer.run}/${steer.fam}` : null,
    cells: Object.fromEntries(cells.map(([f, c]) => [f, { status: c.status, ok: c.ok, C: c.failed, U: c.uncertain }])),
  });
}

rows.sort((a, b) => (a.bestOk - b.bestOk) || a.tag.localeCompare(b.tag));
const neverTranslated = rows.filter(r => r.neverTranslated);
const strictBlock = neverTranslated.filter(r => r.steeringBestOk === null || r.steeringBestOk === 0);
// Split the strict list by *why* there are no usable rows.
const UNCERTAIN_SHARE = 0.25;
const confidentlyFailed = strictBlock.filter(r => (r.bestUncertainShare ?? 0) <= UNCERTAIN_SHARE);
const judgeDeclined = strictBlock.filter(r => (r.bestUncertainShare ?? 0) > UNCERTAIN_SHARE);
const rescuedBySteering = neverTranslated.filter(r => r.steeringBestOk > 0);
const watchlist = rows.filter(r => !r.neverTranslated && r.failedFamilies >= 2);

const summary = {
  run: RUN,
  at: new Date().toISOString(),
  languages: rows.length,
  steeringRunsConsidered: steeringRuns.length,
  neverTranslated: neverTranslated.length,
  strictBlockCandidates: strictBlock.length,
  confidentlyFailed: confidentlyFailed.map(r => ({ tag: r.tag, bestUncertainShare: r.bestUncertainShare, bestFailed: r.bestFailed })),
  judgeDeclined: judgeDeclined.map(r => ({ tag: r.tag, bestUncertainShare: r.bestUncertainShare, bestFailed: r.bestFailed })),
  rescuedBySteering: rescuedBySteering.map(r => ({ tag: r.tag, steeringBestOk: r.steeringBestOk, evidence: r.steeringEvidence })),
  watchlist: watchlist.length,
  rows,
};

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2) + '\n');

const md = [];
md.push(`# Languages no model could translate — \`${RUN}\``);
md.push('');
md.push(`${summary.at}. Evidence from verdicts only; no new translation and no new judgement.`);
md.push('');
md.push('**Blocking is a coverage decision, not a quality decision.** A language enters the strict list only when every family failed *and* every steering arm that ever ran on it also produced zero usable rows. Anything weaker stays on a watchlist, because a language one model can partly translate is coverage worth keeping.');
md.push('');
md.push(`- languages examined: **${summary.languages}** (over ${summary.steeringRunsConsidered} steering runs)`);
md.push(`- no family produced a usable row in this run: **${neverTranslated.length}**`);
md.push(`- of those, every steering arm also failed: **${strictBlock.length}**`);
md.push(`  - confidently failed (abstention share ≤ ${UNCERTAIN_SHARE}, output was wrong): **${confidentlyFailed.length}**`);
md.push(`  - judge declined (abstention share > ${UNCERTAIN_SHARE}): **${judgeDeclined.length}** — no usable rows, but **not evidence the model cannot translate**`);
md.push(`- of those, steering did produce rows: **${rescuedBySteering.length}** (not blocked — the prompt found a way)`);
md.push(`- partially translatable but at least half the families failed: **${watchlist.length}** (watchlist)`);
md.push('');
md.push('## Block candidates — output was confidently wrong');
md.push('');
md.push('| language | families failing | best family | rows ok | critical | abstain share | steering best ok |');
md.push('|---|---|---|---|---|---|---|');
for (const r of confidentlyFailed) md.push(`| ${r.tag} | ${r.failedFamilies}/${r.families} | ${r.bestFamily} | ${r.bestOk} | ${r.bestFailed} | ${r.bestUncertainShare} | ${r.steeringBestOk === null ? 'never ran' : r.steeringBestOk} |`);
md.push('');
md.push('## Judged undetermined — do not block on this evidence');
md.push('');
md.push('| language | families failing | best family | critical | abstain share |');
md.push('|---|---|---|---|---|');
for (const r of judgeDeclined) md.push(`| ${r.tag} | ${r.failedFamilies}/${r.families} | ${r.bestFamily} | ${r.bestFailed} | ${r.bestUncertainShare} |`);
md.push('');
if (rescuedBySteering.length) {
  md.push('## Failed here, but a steering arm produced rows');
  md.push('');
  md.push('| language | best ok under steering | evidence |');
  md.push('|---|---|---|');
  for (const r of rescuedBySteering) md.push(`| ${r.tag} | ${r.steeringBestOk} | ${r.steeringEvidence} |`);
  md.push('');
}
md.push('## Watchlist (partially translatable, at least half the families failed)');
md.push('');
md.push('| language | families failing | best family | rows ok |');
md.push('|---|---|---|---|');
for (const r of watchlist.slice(0, 60)) md.push(`| ${r.tag} | ${r.failedFamilies}/${r.families} | ${r.bestFamily} | ${r.bestOk} |`);
if (watchlist.length > 60) md.push(`| … | ${watchlist.length - 60} more | | |`);
md.push('');
fs.writeFileSync(OUT_MD, md.join('\n'));

console.log(JSON.stringify({
  languages: summary.languages,
  neverTranslated: summary.neverTranslated,
  strictBlockCandidates: strictBlock.map(r => r.tag),
  rescuedBySteering: summary.rescuedBySteering,
  watchlist: summary.watchlist,
}, null, 2));
console.log(`wrote ${path.relative(ROOT, OUT_JSON)} and ${path.relative(ROOT, OUT_MD)}`);
