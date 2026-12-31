#!/usr/bin/env node
/**
 * Per-language colour decisions from a v3 verdict tree.
 *
 * The verdict tree is the record; this report is a reading of it. That direction matters: the report
 * carries the identity of the tree it read, and refuses to be regenerated from a tree that does not match
 * its own header. "The report wins" is how a stale page outvotes newer evidence.
 *
 * A colour here is a statement about *the evaluated families on the judged cells of this run* — never
 * about a language, and never a measurement of quality. The index is a judge-derived usability index.
 *
 *   node eval/scripts/report_language_decisions.js --run=regen-2026-12-01
 *   node eval/scripts/report_language_decisions.js --verdicts=build/tmp/x --out=build/tmp/y
 *   node eval/scripts/report_language_decisions.js --run=... --check=eval/reports/x_language_decisions.json
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const judgeV3 = require('./lib/judge_v3');
const runState = require('./lib/run_state');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const arg = (name, dflt = null) => {
  const hit = args.find(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return dflt;
  const eq = hit.indexOf('=');
  return eq === -1 ? true : hit.slice(eq + 1);
};
const C = { r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', red: '\x1b[31m', b: '\x1b[1m' };

const RUN = arg('run', 'regen-2026-12-01');
const VERDICTS = path.resolve(ROOT, arg('verdicts') || path.join('eval', 'runs', RUN, 'verdicts_v3'));
const THRESHOLDS_FILE = path.resolve(ROOT, arg('thresholds', path.join('eval', 'judge_v3_thresholds.json')));
const OUT = path.resolve(ROOT, arg('out') || path.join('eval', 'reports', `${RUN}_language_decisions`));
const GOLD_DIR = path.resolve(ROOT, arg('gold-dir') || path.join('eval', 'pilot', 'v3', 'gold'));
const CHECK = arg('check', null);
const RESCORE = args.includes('--rescore');
const TRANS = path.resolve(ROOT, arg('translations', path.join('eval', 'runs', RUN, 'translations')));
// Markup in the source, declared here and not after the results: rows carrying tags are a stratum the
// reader can subtract, so an exclusion is a view they can switch, not a deletion they cannot see.
const MARKUP = /<\/?[a-zA-Z][^<>]*>/;
const MARKUP_ROWS = new Map();
if (fs.existsSync(TRANS)) {
  for (const fam of fs.readdirSync(TRANS)) {
    for (const f of fs.readdirSync(path.join(TRANS, fam))) {
      if (!f.endsWith('.json')) continue;
      const rows = runState.readJson(path.join(TRANS, fam, f)) || [];
      MARKUP_ROWS.set(f.replace(/\.json$/, ''), rows.map((r, i) => (MARKUP.test(String(r.source_text || '')) ? i + 1 : null)).filter(Boolean));
    }
  }
}


const THRESHOLDS = runState.readJson(THRESHOLDS_FILE);
if (!THRESHOLDS) { console.error(`${C.red}no thresholds at ${path.relative(ROOT, THRESHOLDS_FILE)}${C.r}`); process.exit(1); }
const MINOR_CREDIT = Number.isFinite(THRESHOLDS.minor_credit) ? THRESHOLDS.minor_credit : 0.5;
const VETO_SHARE = Number.isFinite(THRESHOLDS.critical_veto_share) ? THRESHOLDS.critical_veto_share : 0;
// The markup stratum is declared, versioned and hashed, because it was defined after the first pilot saw
// results. It is a sensitivity analysis: the headline is always the full cell set.
const STRATA = {
  version: 1,
  name: 'markup',
  definition: 'rows whose source text contains an HTML/XML-ish tag',
  regex: String(MARKUP),
  declared: 'before the bulk run, after the pilot',
};
const EXPLORATORY = THRESHOLDS.profiles && THRESHOLDS.profiles.exploratory ? THRESHOLDS.profiles.exploratory : null;
const idxOpts = { minorCredit: MINOR_CREDIT, criticalVetoShare: VETO_SHARE };
const sha256 = (v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');

// ---------------------------------------------------------------- read the tree
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!e.name.startsWith('_')) walk(p, out); }
    else if (e.name.endsWith('.json')) out.push(p);
  }
  return out;
}

const cells = [];
const repeats = new Map();
const offenders = [];
for (const file of walk(VERDICTS)) {
  const v = runState.readJson(file);
  const rel = path.relative(VERDICTS, file).split(path.sep);
  // A tree root may hold `judge_manifest.json`; it is metadata, not a cell in a family directory.
  if (rel.length < 2) continue;
  const family = rel[0];
  const base = rel[rel.length - 1].replace(/\.json$/, '');
  if (!v) { offenders.push(`${path.relative(ROOT, file)} is unreadable`); continue; }
  if (base.includes('.r')) {
    const key = `${family}/${base.split('.r')[0]}`;
    if (!repeats.has(key)) repeats.set(key, []);
    repeats.get(key).push({ repeat: base.split('.r')[1], score: v.index ? v.index.score : null, veto: v.index ? v.index.veto : null });
    continue;
  }
  if (v.verdict_schema_version !== 3) offenders.push(`${family}/${base} schema ${v.verdict_schema_version}`);
  if (!v.index || typeof v.index.score !== 'number') { offenders.push(`${family}/${base} has no index`); continue; }
  // Re-scoring replays the stored row labels under today's thresholds; it changes no judgement the
  // model made, and the report says which thresholds produced the number it prints.
  const markupRows = MARKUP_ROWS.get(v.target_tag || base) || [];
  const idxFull = RESCORE && Array.isArray(v.rows) ? judgeV3.indexOf(v.rows, v.index.N || 44, idxOpts) : v.index;
  // A whole-cell answer carries one summary row, not 44 judgements, so there is nothing to subtract from
  // it: the markup variant is unavailable rather than invented.
  const reducedRows = (RESCORE && v.status === 'scored' && Array.isArray(v.rows) && markupRows.length)
    ? v.rows.filter(r => !markupRows.includes(r.r))
    : null;
  const idxNoMarkup = reducedRows ? judgeV3.indexOf(reducedRows, (v.index.N || 44) - markupRows.length, idxOpts) : null;
  // The reduced view must recompute every statistic from the reduced rows: reusing U or wrong-language
  // counts from the full cell with a smaller N was arithmetic on two different denominators.
  const reducedC = reducedRows ? reducedRows.filter(r => r.v === 'critical').length : null;
  const reducedU = reducedRows ? reducedRows.filter(r => r.v === 'uncertain').length : null;
  const reducedWrong = reducedRows
    ? reducedRows.filter(r => (r.codes || []).some(c => ['wrong_language', 'untranslated'].includes(c.code))).length
    : null;
  cells.push({
    family,
    tag: v.target_tag || base,
    score: idxFull.score,
    veto: Boolean(idxFull.veto),
    score_no_markup: idxNoMarkup ? idxNoMarkup.score : null,
    veto_no_markup: idxNoMarkup ? Boolean(idxNoMarkup.veto) : null,
    C_no_markup: reducedC,
    U_no_markup: reducedU,
    wrong_no_markup: reducedWrong,
    markup_rows: markupRows,
    index_source: RESCORE ? 'recomputed from stored row labels' : 'as judged',
    veto_source: idxFull.veto_source || null,
    N: idxFull.N || 44,
    U: idxFull.U || 0,
    C: idxFull.C || 0,
    M: idxFull.M || 0,
    m: idxFull.m || 0,
    ok: idxFull.ok,
    wrong_language_rows: v.wrong_language_rows || 0,
    abstain: Boolean(v.abstain),
    status: v.status,
    instrument_sha256: v.instrument_sha256 || null,
    policy_sha256: v.policy_sha256 || null,
    prompt_version: v.prompt_version || null,
    translation_sha256: v.translation_sha256 || null,
    file: path.relative(ROOT, file),
  });
}

// One tree, one instrument. A mixture is not a tree with a caveat; it is two answers to one question.
const instruments = new Set(cells.map(c => c.instrument_sha256).filter(Boolean));
const policies = new Set(cells.map(c => c.policy_sha256).filter(Boolean));
const prompts = new Set(cells.map(c => c.prompt_version).filter(Boolean));
if (instruments.size > 1) offenders.push(`mixed instruments: ${[...instruments].join(', ')}`);
if (policies.size > 1) offenders.push(`mixed policies: ${[...policies].join(', ')}`);
if (prompts.size > 1) offenders.push(`mixed prompt versions: ${[...prompts].join(', ')}`);
if (!cells.length) offenders.push(`no v3 verdicts under ${path.relative(ROOT, VERDICTS)}`);

const digests = {
  instrument_sha256: instruments.size === 1 ? [...instruments][0] : null,
  policy_sha256: policies.size === 1 ? [...policies][0] : null,
  prompt_version: prompts.size === 1 ? [...prompts][0] : null,
  thresholds_sha256: sha256(THRESHOLDS),
  thresholds_version: THRESHOLDS.version,
  minor_credit: MINOR_CREDIT,
  // Every input a colour depends on belongs in the digest, otherwise a report cannot prove which numbers
  // produced it.
  cells_digest: sha256(cells.map(c => `${c.family}/${c.tag}:${c.translation_sha256}:${c.score}:${c.veto}:C${c.C}:U${c.U}:W${c.wrong_language_rows}:N${c.N}`).sort()),
  // Changing the stratum, the veto rate or minor_credit changes this digest, so a report cannot silently
  // describe a different rule than the one it printed.
  strata: { ...STRATA, rows: [...new Set(cells.flatMap(c => c.markup_rows))].sort((a, b) => a - b) },
  profile: THRESHOLDS.profile || 'shipping',
};

if (offenders.length) {
  console.error(`${C.red}refusing to report:${C.r}`);
  for (const o of offenders.slice(0, 12)) console.error(`  - ${o}`);
  if (offenders.length > 12) console.error(`  … ${offenders.length - 12} more`);
  process.exit(1);
}

// ---------------------------------------------------------------- certification
// Only an operator's own labels can certify. LLM agreement is recorded, never promoted.

/**
 * Summarise where the judged cells came from — purely descriptive. Distinct (model, host, concurrency) tuples
 * with counts, so a mixed family is visible without being treated as a different family.
 */
function provenanceFor(cells) {
  const seen = new Map();
  for (const c of cells) {
    const p = (c.verdict && c.verdict.translation_provenance) || null;
    if (!p) continue;
    const key = `${p.model || '?'} @ ${(p.host || '?').replace(':11434', '')} conc${p.concurrency == null ? '?' : p.concurrency}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  if (!seen.size) return null;
  const profiles = [...seen.entries()].map(([profile, count]) => ({ profile, count })).sort((a, b) => b.count - a.count);
  return { profiles, mixed: profiles.length > 1, note: profiles.length > 1 ? 'cells came from more than one hardware profile; no judgement difference is made' : null };
}

function certificationFor(tag) {
  const scoreFile = path.join(GOLD_DIR, `${tag}.score.json`);
  if (fs.existsSync(scoreFile)) {
    const s = runState.readJson(scoreFile) || {};
    return { tier: 'operator_validated', scope: 'operator-labelled rows', agreement: s.exact_agreement ?? null, rows: s.rows_labeled ?? null };
  }
  return { tier: 'none', scope: 'no operator labels for this language', agreement: null, rows: 0 };
}

// ---------------------------------------------------------------- decisions
const families = [...new Set(cells.map(c => c.family))].sort();
const tags = [...new Set(cells.map(c => c.tag))].sort();
const common = tags.filter(tag => families.every(f => cells.some(c => c.family === f && c.tag === tag)));
const decisions = [];
for (const tag of tags) {
  const mine = cells.filter(c => c.tag === tag);
  // A family that did not judge this language cannot be compared here, but it must not silence the
  // families that did: the comparable set is per language, and every absence is named.
  const commonHere = mine;
  const excluded = families.filter(f => !mine.some(c => c.family === f)).map(f => ({ family: f, state: 'not judged' }));
  // Each profile is computed from the same stored row labels, independently: reusing the shipping veto
  // inside the exploratory colour would grade a 5% rule with a 0% decision.
  const explShare = Number.isFinite(THRESHOLDS.profiles && THRESHOLDS.profiles.exploratory && THRESHOLDS.profiles.exploratory.critical_veto_share)
    ? THRESHOLDS.profiles.exploratory.critical_veto_share : 0.05;
  const explGreen = Number.isFinite(THRESHOLDS.profiles && THRESHOLDS.profiles.exploratory && THRESHOLDS.profiles.exploratory.green_max_critical_share)
    ? THRESHOLDS.profiles.exploratory.green_max_critical_share : 0.05;
  const decision = judgeV3.colourFor({
    cells: commonHere.map(c => ({ family: c.family, score: c.score, veto: c.veto, C: c.C, N: c.N, U: c.U, wrong_language_rows: c.wrong_language_rows, abstain: c.abstain })),
    thresholds: THRESHOLDS,
  });
  const withoutMarkup = commonHere.filter(c => c.score_no_markup != null);
  const decisionNoMarkup = withoutMarkup.length === commonHere.length && commonHere.length
    ? judgeV3.colourFor({
      cells: commonHere.map(c => ({
        family: c.family, score: c.score_no_markup, veto: c.veto_no_markup,
        C: c.C_no_markup, N: c.N - c.markup_rows.length, U: c.U_no_markup, wrong_language_rows: c.wrong_no_markup,
        abstain: c.U_no_markup / Math.max(1, c.N - c.markup_rows.length) >= THRESHOLDS.grey_uncertain,
      })),
      thresholds: THRESHOLDS,
    })
    : null;
  // The same cells under the exploratory veto rate, so the two readings always travel together.
  const decisionExploratory = EXPLORATORY
    ? judgeV3.colourFor({
      cells: commonHere.map(c => ({
        family: c.family, score: c.score, N: c.N, C: c.C, U: c.U,
        veto: Boolean(c.C > 0 && c.C / c.N >= explShare),
        wrong_language_rows: c.wrong_language_rows, abstain: c.abstain,
      })),
      thresholds: { ...THRESHOLDS, ...EXPLORATORY },
    })
    : null;
  const vetoSplit = { judge: 0, deterministic: 0, both: 0 };
  for (const c of commonHere) if (c.veto) vetoSplit[c.veto_source] = (vetoSplit[c.veto_source] || 0) + 1;
  decisions.push({
    tag,
    colour: decision.colour,
    claim: 'ANY_FAMILY_GREEN',
    families_passing: (decision.families || []).filter(f => f.score >= (THRESHOLDS.green_score || 9) && (f.criticalRows / f.rows) <= (THRESHOLDS.green_max_critical_share || 0)).length,
    reason: decision.reason,
    colour_without_markup: decisionNoMarkup ? decisionNoMarkup.colour : null,
    colour_exploratory: decisionExploratory ? decisionExploratory.colour : null,
    exclusion_is_primary: false,
    markup_rows: [...new Set(commonHere.flatMap(c => c.markup_rows))],
    index_source: RESCORE ? 'recomputed from stored row labels' : 'as judged',
    veto_share_threshold: VETO_SHARE,
    best_family: decision.best ? decision.best.family : null,
    families: decision.families || [],
    // Annotation only: how the cells behind this language were produced. A family whose cells came from two
    // hardware profiles is recorded here so a reader can see it, and nothing in the colour, the ranking or
    // the evidence set reads this field. Judge the text, not the machine it came from.
    translation_provenance: provenanceFor(commonHere),
    common_cells: commonHere.length,
    families_proposed: families.length,
    excluded,
    veto_split: vetoSplit,
    certification: certificationFor(tag),
    repeats: repeats.get(`${families[0]}/${tag}`) || [],
    trace: {
      rule: decision.colour === 'GREY' ? 'no eligible family / abstention'
        : decision.colour === 'RED' ? 'every eligible family below red_score or above red_wrong_language'
          : decision.colour === 'GREEN' ? 'chosen family >= green_score and veto-free >= green_veto_free'
            : 'chosen family passed RED but not GREEN',
      thresholds: { ...THRESHOLDS },
      minor_credit: MINOR_CREDIT,
      common_cell_set: commonHere.map(c => c.family),
      chosen: decision.best || null,
    },
  });
}

const report = {
  run: RUN,
  generated_at: new Date().toISOString(),
  verdicts_tree: path.relative(ROOT, VERDICTS),
  digests,
  families,
  languages: tags.length,
  common_cell_set: common,
  decisions,
  note: 'The index is a judge-derived usability index, not a measurement. A colour describes the evaluated families on the judged cells of this run; RED means none of them passed, not that the language is unsupported. A certification of none means no operator has validated these rows.',
};

// A report that no longer matches its tree is not a stale view; it is a different claim.
if (CHECK) {
  const prev = runState.readJson(path.resolve(ROOT, CHECK));
  if (!prev) { console.error(`${C.red}no report at ${CHECK}${C.r}`); process.exit(1); }
  const diffs = ['instrument_sha256', 'policy_sha256', 'prompt_version', 'thresholds_sha256', 'minor_credit', 'cells_digest']
    .filter(k => prev.digests && prev.digests[k] !== digests[k]);
  if (diffs.length) {
    console.error(`${C.red}report does not match this tree: ${diffs.join(', ')}${C.r}`);
    process.exit(1);
  }
  console.log(`${C.g}report matches the tree${C.r}`);
  process.exit(0);
}

// ---------------------------------------------------------------- write
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(report, null, 2) + '\n');
const md = [];
md.push(`# Language decisions — ${RUN}`, '');
md.push('> The index is a judge-derived usability index, not a measurement.');
md.push('> A colour describes the evaluated families on the judged cells of this run. RED means none of them');
md.push('> passed; it never means the language is unsupported.', '');
md.push('| field | value |', '| --- | --- |');
for (const [k, v] of Object.entries(digests)) md.push(`| ${k} | \`${v}\` |`);
md.push('| sampling | temperature uncontrolled |', '');
md.push(`**${tags.length} languages**, ${common.length} in the common cell set, ${families.length} families.`, '');
md.push('| lang | colour | why | cells | families | veto j/d/b | certification |', '| --- | --- | --- | --- | --- | --- | --- |');
for (const d of decisions) {
  const fam = d.families.map(f => `${f.family} ${f.score}${f.vetoFree < 1 ? ` / ${(f.vetoFree * 100).toFixed(0)}% clean` : ''}`).join('<br>') || '—';
  md.push(`| ${d.tag} | **${d.colour}** | ${d.reason} | ${d.common_cells}/${families.length} | ${fam} | ${d.veto_split.judge}/${d.veto_split.deterministic}/${d.veto_split.both} | ${d.certification.tier} |`);
}
md.push('', '## Decision traces', '');
for (const d of decisions) {
  md.push(`### ${d.tag} — ${d.colour}`, '', `- rule: ${d.trace.rule}`);
  md.push(`- chosen: ${d.trace.chosen ? `${d.trace.chosen.family} score ${d.trace.chosen.score}, veto-free ${(d.trace.chosen.vetoFree * 100).toFixed(0)}%` : 'none'}`);
  if (d.excluded.length) md.push(`- excluded: ${d.excluded.map(e => `${e.family} (${e.state})`).join(', ')}`);
  if (d.repeats.length) md.push(`- repeats: ${d.repeats.map(r => `${r.repeat}=${r.score}${r.veto ? ' veto' : ''}`).join(', ')}`);
  md.push(`- thresholds: green ${d.trace.thresholds.green_score}/${d.trace.thresholds.green_veto_free}, red ${d.trace.thresholds.red_score}/${d.trace.thresholds.red_wrong_language}, grey ${d.trace.thresholds.grey_uncertain}, min_cells ${d.trace.thresholds.min_cells}, minor_credit ${d.trace.minor_credit}`, '');
}
fs.writeFileSync(`${OUT}.md`, md.join('\n') + '\n');

const tally = decisions.reduce((a, d) => ({ ...a, [d.colour]: (a[d.colour] || 0) + 1 }), {});
console.log(`${C.b}${path.relative(ROOT, OUT)}.md${C.r}  ${decisions.length} language(s): ${Object.entries(tally).map(([k, v]) => `${k}=${v}`).join(', ')}`);
console.log(`instrument ${digests.instrument_sha256 ? digests.instrument_sha256.slice(0, 12) : 'MIXED'}  cells ${cells.length}  common ${common.length}`);
