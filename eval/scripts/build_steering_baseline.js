#!/usr/bin/env node
/**
 * Phase 0 of the steering improvement program — no model calls, no spend.
 *
 * Produces three frozen artefacts from the judged run:
 *   1. eval/reports/steering_program_baseline.json   per (tag, family) counts, both dual bounds
 *   2. eval/reports/steering_code_counts.json        per-code judge-critical counts, language_rows recovery
 *   3. eval/reports/steering_program_cohort.json     screen table, ranked candidates, 8-target cohort, unevaluable list
 *
 * Counting rules (plan §6, fixed after two reviews):
 *   - never `rows[]` length: a language_failure cell carries one synthetic row
 *   - C_judge = critical rows whose veto_source is 'judge' or 'both'
 *   - C_mech  = critical rows whose veto_source is 'deterministic'
 *   - a critical row whose only codes are deterministic has an UNKNOWN original judge status, so the
 *     baseline is stored twice: unknown->ok and unknown->uncertain. Guessing would manufacture passes.
 *
 * Write-once: the baseline is the only comparison base for the whole program, so a second write fails
 * unless --force is given explicitly.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const RUN = 'regen-2026-12-04';
const VERDICTS = path.join(ROOT, 'eval', 'runs', RUN, 'verdicts_v3');
const STEERING = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const OUT_BASELINE = path.join(ROOT, 'eval', 'reports', 'steering_program_baseline.json');
const OUT_CODES = path.join(ROOT, 'eval', 'reports', 'steering_code_counts.json');
const OUT_COHORT = path.join(ROOT, 'eval', 'reports', 'steering_program_cohort.json');

const SELECTION = ['translategemma-12b', 'translategemma-27b'];
const CONFIRMATION = ['index-translate-9b', 'index-translate-35b'];
const POWER_FLOOR = 6;          // C_judge per selection family, below which a drop cannot clear the noise floor
const WL_DOMINANT = 0.30;       // share of wrong_language among judge-critical codes
const COHORT_SIZE = 8;

// An A0 that already fixes the writing system would confound the script axis with the steering axis.
const SCRIPT_FIX = /(script|letters|glyph|right-to-left|RTL|Devanagari|Cyrillic|Nastaliq|Nkoo|Tibetan|Shahmukhi|Perso-Arabic|Arabic)/i;

const force = process.argv.includes('--force');

function fail(code, message) {
  console.error(`refusing: ${message}`);
  process.exit(code);
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeOnce(p, data) {
  if (fs.existsSync(p) && !force) {
    fail(4, `${path.relative(ROOT, p)} exists — the baseline is written once; pass --force to replace it deliberately`);
  }
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
}

function families() {
  return fs.readdirSync(VERDICTS)
    .filter(name => !name.startsWith('_') && fs.statSync(path.join(VERDICTS, name)).isDirectory());
}

function cellsOf(family) {
  const dir = path.join(VERDICTS, family);
  const out = new Map();
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json') || file.includes('.different-')) continue;
    out.set(file.replace(/\.json$/, ''), readJson(path.join(dir, file)));
  }
  return out;
}

function judgeCriticalRows(verdict) {
  return (verdict.rows || []).filter(r => r.v === 'critical' && (r.veto_source === 'judge' || r.veto_source === 'both'));
}

function deterministicOnlyRows(verdict) {
  return (verdict.rows || []).filter(r =>
    r.v === 'critical' && r.veto_source === 'deterministic'
    && (r.codes || []).length > 0
    && (r.codes || []).every(c => c.source === 'deterministic'));
}

function judgeCodesOf(verdict) {
  const counts = {};
  for (const row of judgeCriticalRows(verdict)) {
    for (const code of row.codes || []) {
      if (code.source !== 'judge') continue;
      counts[code.code] = (counts[code.code] || 0) + 1;
    }
  }
  return counts;
}

/**
 * A language_failure cell stores one synthetic row, so its wrong_language and untranslated mass is only
 * available through language_rows. Everything above those ranges is un-ranged and therefore unevaluable
 * for row-paired statistics.
 */
function languageFailureDetail(verdict) {
  const lr = verdict.language_rows || {};
  const wrong = Number(lr.wrong || 0);
  const untranslated = Number(lr.untranslated || 0);
  const total = Number((verdict.index || {}).C || 0);
  const covered = wrong + untranslated;
  return { wrong, untranslated, total, unRanged: Math.max(0, total - covered) };
}

function main() {
  const steering = readJson(STEERING);
  const fams = families();
  const data = {};
  for (const family of fams) data[family] = cellsOf(family);

  const baseline = {};
  const codeCounts = {};
  const unevaluable = [];
  const detOnlyRefs = [];

  for (const family of fams) {
    for (const [tag, verdict] of [...data[family]].sort((a, b) => a[0].localeCompare(b[0]))) {
      const index = verdict.index || {};
      const isLF = verdict.status === 'language_failure';
      const jc = judgeCriticalRows(verdict).length;
      const detOnly = deterministicOnlyRows(verdict);
      const detCount = detOnly.length;
      for (const row of detOnly) detOnlyRefs.push({ tag, family, row: row.r });

      // Two reconstructions of the ambiguous rows; nothing here is assumed.
      const bounds = {
        unknown_ok: {
          ok: Number(index.ok || 0) + detCount,
          M: Number(index.M || 0),
          m: Number(index.m || 0),
          U: Number(index.U || 0),
        },
        unknown_uncertain: {
          ok: Number(index.ok || 0),
          M: Number(index.M || 0),
          m: Number(index.m || 0),
          U: Number(index.U || 0) + detCount,
        },
      };

      // A language_failure cell stores one synthetic row, so it has no ordinary judge-critical rows and
      // C_judge was 0 for it. J is the number used for ranking and for the 50 % gate: judge-critical rows
      // plus the evaluable language-failure mass of a cell whose whole answer failed.
      const lfDetail = isLF ? languageFailureDetail(verdict) : null;
      const lfEvaluable = lfDetail ? Math.min(lfDetail.total, lfDetail.wrong + lfDetail.untranslated) : 0;
      const J = jc + lfEvaluable;

      baseline[family] = baseline[family] || {};
      baseline[family][tag] = {
        N: Number(index.N || 0),
        C: Number(index.C || 0),
        C_judge: jc,
        J,
        language_failure_evaluable: lfEvaluable,
        C_mech: detCount,
        language_failure: isLF,
        status: verdict.status || null,
        index: { ok: Number(index.ok || 0), M: Number(index.M || 0), m: Number(index.m || 0), U: Number(index.U || 0) },
        bounds,
        instrument_sha256: verdict.instrument_sha256 || null,
        policy_sha256: verdict.policy_sha256 || null,
      };

      const codes = judgeCodesOf(verdict);
      let recovered = null;
      if (isLF) {
        const detail = languageFailureDetail(verdict);
        recovered = detail;
        codes.wrong_language = detail.wrong;
        codes.untranslated = detail.untranslated;
        if (detail.unRanged > 0) {
          unevaluable.push({ tag, family, unRanged: detail.unRanged, total: detail.total, covered: detail.wrong + detail.untranslated });
        }
      }
      codeCounts[family] = codeCounts[family] || {};
      codeCounts[family][tag] = { codes, language_failure_recovery: recovered };
    }
  }

  // ---- screen, then rank, then cohort -------------------------------------------------------------
  const selection = SELECTION.filter(f => fams.includes(f));
  if (selection.length !== SELECTION.length) fail(6, `selection families missing: ${SELECTION.filter(f => !selection.includes(f))}`);

  const unevaluableKeys = new Set(unevaluable.map(u => `${u.family}|${u.tag}`));
  const shared = [...(data[selection[0]] || new Map()).keys()].filter(t => (data[selection[1]] || new Map()).has(t));

  const screen = [];
  for (const tag of shared.sort()) {
    const steps = {};
    const cj = selection.map(f => baseline[f][tag].J);
    steps.present = true;
    steps.power = cj.every(v => v >= POWER_FLOOR);
    const entry = steering[tag];
    steps.steered = Boolean(entry);
    const a0 = entry ? String(entry.instruction || '') : '';
    steps.scriptClean = Boolean(entry) && !SCRIPT_FIX.test(a0);
    steps.evaluable = !selection.some(f => unevaluableKeys.has(`${f}|${tag}`));

    const codes = {};
    for (const f of selection) for (const [code, n] of Object.entries(codeCounts[f][tag].codes || {})) codes[code] = (codes[code] || 0) + n;
    const judgeTotal = Object.values(codes).reduce((s, n) => s + n, 0);
    const wlShare = judgeTotal ? (codes.wrong_language || 0) / judgeTotal : 0;

    screen.push({
      tag,
      J: Object.fromEntries(selection.map((f, i) => [f, cj[i]])),
      cJudgeSum: cj.reduce((s, n) => s + n, 0),
      wrongLanguageShare: Number(wlShare.toFixed(3)),
      dominant: wlShare >= WL_DOMINANT ? 'wrong_language' : 'meaning',
      codes,
      passes: steps,
      a0: entry ? { words: a0.trim().split(/\s+/).filter(Boolean).length, sha256: require('crypto').createHash('sha256').update(a0).digest('hex'), text: a0 } : null,
    });
  }

  const passing = screen.filter(r => r.passes.power && r.passes.steered && r.passes.scriptClean && r.passes.evaluable);
  const byDominant = {
    wrong_language: passing.filter(r => r.dominant === 'wrong_language').sort((a, b) => b.cJudgeSum - a.cJudgeSum || a.tag.localeCompare(b.tag)),
    meaning: passing.filter(r => r.dominant === 'meaning').sort((a, b) => b.cJudgeSum - a.cJudgeSum || a.tag.localeCompare(b.tag)),
  };
  const cohort = [
    ...byDominant.wrong_language,
    ...byDominant.meaning,
  ].slice(0, COHORT_SIZE).map(r => ({
    tag: r.tag,
    dominant: r.dominant,
    J: r.J,
    cJudgeSum: r.cJudgeSum,
    wrongLanguageShare: r.wrongLanguageShare,
    a0: r.a0,
  }));

  const screenCounts = {
    sharedTags: shared.length,
    power: screen.filter(r => r.passes.power).length,
    steered: screen.filter(r => r.passes.power && r.passes.steered).length,
    scriptClean: screen.filter(r => r.passes.power && r.passes.steered && r.passes.scriptClean).length,
    evaluable: passing.length,
    wrongLanguageDominant: byDominant.wrong_language.length,
    meaningDominant: byDominant.meaning.length,
  };

  writeOnce(OUT_BASELINE, {
    run: RUN,
    generatedAt: new Date().toISOString(),
    counting: 'index and veto_source; rows[] length never used; dual bound for deterministic-only criticals',
    selectionFamilies: SELECTION,
    confirmationFamilies: CONFIRMATION,
    families: baseline,
    ambiguousDeterministicOnlyRows: detOnlyRefs.length,
    ambiguousRowRefs: detOnlyRefs,
  });

  writeOnce(OUT_CODES, {
    run: RUN,
    generatedAt: new Date().toISOString(),
    note: 'judge-sourced codes on critical rows; wrong_language and untranslated recovered from language_rows for language_failure cells; null means unavailable, never zero',
    families: codeCounts,
  });

  writeOnce(OUT_COHORT, {
    run: RUN,
    generatedAt: new Date().toISOString(),
    screenCounts,
    cohortSize: cohort.length,
    cohort,
    ranked: passing.map(r => ({ tag: r.tag, dominant: r.dominant, cJudgeSum: r.cJudgeSum, wrongLanguageShare: r.wrongLanguageShare })),
    screen,
    unevaluable,
  });

  console.log(`families: ${fams.join(', ')}`);
  console.log(`ambiguous deterministic-only critical rows: ${detOnlyRefs.length}`);
  console.log(`unevaluable language_failure cells: ${unevaluable.length}`);
  console.log(`screen: ${JSON.stringify(screenCounts)}`);
  console.log(`cohort (${cohort.length}): ` + cohort.map(c => `${c.tag}[${c.dominant},C=${c.cJudgeSum}]`).join(' '));
  console.log(`\nwrote:\n  ${path.relative(ROOT, OUT_BASELINE)}\n  ${path.relative(ROOT, OUT_CODES)}\n  ${path.relative(ROOT, OUT_COHORT)}`);
}

main();
