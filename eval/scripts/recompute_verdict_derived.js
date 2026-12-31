#!/usr/bin/env node
/**
 * recompute_verdict_derived.js — recompute the derived fields of existing verdicts, without re-judging.
 *
 * The raw model response is the evidence; everything else in a verdict file is something we computed from
 * it. Two of those computations were wrong:
 *
 *   - `kind_class` was classified from the defect's prose note as well as its `kind`, which labelled 41 %
 *     of language defects as markup defects.
 *   - defects were deduplicated on `row:severity`, so a row the judge called critical and the verifier
 *     called major counted twice.
 *
 * Both are free to fix: they change counts, not judgments. So this script rewrites only derived fields and
 * leaves `defects[].severity`, `kind`, `note`, scores and tier alone except where they are themselves
 * derived (kind_class, defect_counts, knockout, composites).
 *
 * Default is a dry run that prints what would change. `--apply` writes atomically, keeping a `.bak` copy
 * of every file it touches.
 *
 * Usage:
 *   node eval/scripts/recompute_verdict_derived.js --run=regen-2026-12-01
 *   node eval/scripts/recompute_verdict_derived.js --run=regen-2026-12-01 --apply
 */

const fs = require('fs');
const path = require('path');
const runState = require('./lib/run_state');
const judgeLib = require('./lib/judge');

const ROOT = runState.ROOT;
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const has = (n) => argv.includes(`--${n}`);
const RUN = arg('run', 'regen-2026-12-01');
const RUN_ROOT = path.join(ROOT, 'eval', 'runs', RUN);
const VERDICTS = arg('out') ? path.resolve(ROOT, arg('out')) : path.join(RUN_ROOT, 'verdicts');
const TRANS = arg('trans') ? path.resolve(ROOT, arg('trans')) : path.join(RUN_ROOT, 'translations');
const APPLY = has('apply');
const policy = judgeLib.loadPolicy(path.join(ROOT, 'eval', 'judge_policy.json'), { strict: false });
const threshold = Number(policy.critical_defect_threshold ?? 1);
const RANK = { critical: 3, major: 2, minor: 1 };

function atomicWrite(target, data) {
  const tmp = `${target}.${process.pid}.part`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  for (let i = 0; i < 5; i++) {
    try { fs.renameSync(tmp, target); return; } catch { if (i === 4) throw new Error(`rename failed: ${target}`); }
  }
}

function recompute(verdict) {
  const changes = [];
  const defects = Array.isArray(verdict.defects) ? verdict.defects : [];

  // 1. kind_class from `kind` only; note only when there is no kind at all.
  let relabelled = 0;
  for (const d of defects) {
    const next = judgeLib.kindClass(d.kind, d.kind === undefined || d.kind === null || d.kind === '' ? d.note : null);
    if (next !== d.kind_class) { d.kind_class = next; relabelled += 1; }
  }
  if (relabelled) changes.push(`kind_class: ${relabelled} defect(s)`);

  // 2. one row, one defect: highest severity wins, the losing report becomes evidence.
  const byRow = new Map();
  const unrowed = [];
  let collapsed = 0;
  for (const d of defects) {
    if (d.row === null || d.row === undefined) { unrowed.push(d); continue; }
    const existing = byRow.get(d.row);
    if (!existing) { byRow.set(d.row, { ...d }); continue; }
    collapsed += 1;
    const winner = RANK[d.severity] > RANK[existing.severity] ? d : existing;
    const loser = winner === d ? existing : d;
    const notes = [winner.note, loser.note].filter(Boolean);
    const severities = [...new Set([...(existing.severities_reported || [existing.severity]), d.severity, ...(d.severities_reported || [])])];
    byRow.set(d.row, {
      ...winner,
      kind_class: winner.kind_class,
      note: [...new Set(notes)].join('; ').slice(0, 300),
      severities_reported: severities.length > 1 ? severities : undefined,
    });
  }
  const clean = [...byRow.values(), ...unrowed].sort((a, b) => (a.row ?? 1e9) - (b.row ?? 1e9));
  if (collapsed) {
    changes.push(`defects: ${defects.length} → ${clean.length} (${collapsed} duplicate row(s) collapsed)`);
    verdict.defects = clean;
  }

  // 3. counts, from the collapsed list
  const counts = { critical: 0, major: 0, minor: 0 };
  for (const d of verdict.defects || []) if (counts[d.severity] !== undefined) counts[d.severity] += 1;
  if (JSON.stringify(counts) !== JSON.stringify(verdict.defect_counts)) {
    changes.push(`defect_counts: ${JSON.stringify(verdict.defect_counts)} → ${JSON.stringify(counts)}`);
    verdict.defect_counts = counts;
  }

  // 4. composites belong to the harness, not to the model's arithmetic
  const s = verdict.scores || {};
  const lex = Number(s.lexical_ui_naturalness), gram = Number(s.grammar_morphology);
  const script = Number(s.script_fidelity), ph = Number(s.placeholder_markup_integrity);
  if ([lex, gram, script, ph].every(n => Number.isFinite(n))) {
    const pure = Math.round((0.55 * lex + 0.45 * gram) * 100) / 100;
    const overall = Math.round((0.35 * ph + 0.25 * lex + 0.25 * gram + 0.15 * script) * 100) / 100;
    if (!verdict.scores_model_reported) {
      verdict.scores_model_reported = {
        pure_linguistic_score: verdict.pure_linguistic_score ?? null,
        overall_score: verdict.overall_score ?? null,
      };
    }
    if (verdict.pure_linguistic_score !== pure) { changes.push(`pure ${verdict.pure_linguistic_score} → ${pure}`); verdict.pure_linguistic_score = pure; }
    if (verdict.overall_score !== overall) { changes.push(`overall ${verdict.overall_score} → ${overall}`); verdict.overall_score = overall; }
  }

  // 5. knockout, recomputed from the collapsed counts and the same policy
  const triggered = counts.critical >= threshold && threshold > 0;
  if (Boolean(verdict.knockout_triggered) !== triggered) {
    changes.push(`knockout ${verdict.knockout_triggered} → ${triggered}`);
  }
  verdict.knockout_triggered = triggered;
  if (triggered) {
    const rows = (verdict.defects || []).filter(d => d.severity === 'critical' && d.row !== null).map(d => d.row);
    verdict.knockout_reason = `${counts.critical} critical defect(s)${rows.length ? ` on row(s) ${rows.join(', ')}` : ''} (threshold ${threshold})`;
    if (verdict.tier !== 'NOT_RECOMMENDED') {
      if (!verdict.tier_suggestion) verdict.tier_suggestion = verdict.tier;
      verdict.tier = 'NOT_RECOMMENDED';
    }
  }
  verdict.derived_recomputed_at = new Date().toISOString();
  return changes;
}

// ---------------------------------------------------------------- raw-output diagnostic
const rawMarkers = (() => {
  let rows = 0, withThink = 0, cells = 0, cellsWith = 0;
  if (!fs.existsSync(TRANS)) return null;
  for (const family of fs.readdirSync(TRANS)) {
    const dir = path.join(TRANS, family);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir)) {
      const list = runState.readJson(path.join(dir, file)) || [];
      cells += 1;
      let hit = false;
      for (const row of list) {
        rows += 1;
        if (/<\/?think>/i.test(String(row.raw_translation || ''))) { withThink += 1; hit = true; }
      }
      if (hit) cellsWith += 1;
    }
  }
  return { rows, withThink, cells, cellsWith };
})();

// ---------------------------------------------------------------- walk verdicts
let files = 0, touched = 0;
const summary = { kindClass: 0, collapsed: 0, counts: 0, scores: 0, knockout: 0 };
for (const family of fs.existsSync(VERDICTS) ? fs.readdirSync(VERDICTS) : []) {
  const dir = path.join(VERDICTS, family);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const file of fs.readdirSync(dir)) {
    const target = path.join(dir, file);
    const v = runState.readJson(target);
    if (!v) continue;
    files += 1;
    const changes = recompute(v);
    if (!changes.length) continue;
    touched += 1;
    for (const c of changes) {
      if (c.startsWith('kind_class')) summary.kindClass += 1;
      if (c.startsWith('defects:')) summary.collapsed += 1;
      if (c.startsWith('defect_counts')) summary.counts += 1;
      if (c.startsWith('pure') || c.startsWith('overall')) summary.scores += 1;
      if (c.startsWith('knockout')) summary.knockout += 1;
    }
    if (APPLY) {
      try { fs.copyFileSync(target, `${target}.bak`); } catch { /* first write wins */ }
      atomicWrite(target, v);
    }
  }
}

console.log(`verdicts scanned: ${files}`);
console.log(`files with derived changes: ${touched}`);
console.log(JSON.stringify(summary, null, 2));
if (rawMarkers) {
  console.log(`raw-output diagnostic: ${rawMarkers.withThink}/${rawMarkers.rows} rows carry a think-tag (${(100 * rawMarkers.withThink / rawMarkers.rows).toFixed(1)}%) in ${rawMarkers.cellsWith}/${rawMarkers.cells} cells`);
}
console.log(APPLY ? 'applied (each file kept as <name>.bak)' : 'dry run — pass --apply to write');
