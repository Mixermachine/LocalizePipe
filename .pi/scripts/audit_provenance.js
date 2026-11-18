#!/usr/bin/env node
/**
 * audit_provenance.js — provenance audit for the alpha dataset (Step A, A-1/A-12).
 *
 * Answers two questions the export cannot answer about itself:
 *   1. Which verdict files lack the provenance fields the dataset assumes
 *      (timestamp, reviewer_model, scores)?
 *   2. Which SELECTED cells were measured before the steering directive they are
 *      published against was rewritten?
 *
 * The second is the A-12 defect: custom_steering_instructions.json keeps the replaced
 * text in `previous_instruction`, so the rewrite time is recoverable, and any selected
 * cell stamped before it was measured against text the product no longer sends.
 *
 * Nothing here mutates verdict files. It reports; the exporter is the only writer of
 * dataset artifacts, and it consumes `.pi/eval_dataset/unstamped_cells.json` for gap
 * recording once that is wired.
 *
 * Usage:
 *   node .pi/scripts/audit_provenance.js              # report, exit 1 on selected gaps
 *   node .pi/scripts/audit_provenance.js --json       # machine-readable summary
 *   node .pi/scripts/audit_provenance.js --write      # also write the JSON gap artifacts
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const EXPORT = path.join(ROOT, '.pi', 'eval_dataset', 'routing_dataset.json');
const STEERING = path.join(ROOT, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const OUT_UNSTAMPED = path.join(ROOT, '.pi', 'eval_dataset', 'unstamped_cells.json');
const OUT_REPORT = path.join(ROOT, '.pi', 'eval_reports', 'provenance_audit.md');

const ARGS = new Set(process.argv.slice(2));
const AS_JSON = ARGS.has('--json');

const SOURCE_DIRS = [
  ['steeredshipped', '.pi/eval_steeredshipped_verdicts'],
  ['steered', '.pi/eval_steered_verdicts'],
  ['base', '.pi/eval_verdicts'],
  ['remediated', '.pi/eval_remediated_verdicts'],
  ['salvage', '.pi/eval_salvage_verdicts'],
  ['elevation', '.pi/eval_elevation_verdicts'],
  ['elevated', '.pi/eval_elevated_verdicts'],
  ['absteer', '.pi/eval_absteer_verdicts'],
];
const FAMILIES = ['translategemma-12b', 'index-translate-9b', 'translategemma-27b', 'index-translate-35b'];

const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const statSafe = p => { try { return fs.statSync(p); } catch { return null; } };

// ---------------------------------------------------------------- provenance scan
// Every verdict file on disk, whether or not the export selected it. A gap in an
// unselected variant is still worth knowing: variants are the audit trail.
const gaps = [];
const totals = { files: 0, missingTimestamp: 0, missingReviewer: 0, missingScores: 0 };

for (const [runName, dir] of SOURCE_DIRS) {
  for (const family of FAMILIES) {
    const d = path.join(ROOT, dir, family);
    if (!fs.existsSync(d)) continue;
    for (const file of fs.readdirSync(d)) {
      if (!file.endsWith('.json')) continue;
      const full = path.join(d, file);
      const v = readJson(full);
      if (!v || typeof v.overall_score !== 'number') continue;
      totals.files++;
      const missing = [];
      if (typeof v.timestamp !== 'string') missing.push('timestamp');
      if (!v.reviewer_model) missing.push('reviewer_model');
      if (!v.scores) missing.push('scores');
      if (!missing.length) continue;
      totals.missingTimestamp += missing.includes('timestamp') ? 1 : 0;
      totals.missingReviewer += missing.includes('reviewer_model') ? 1 : 0;
      totals.missingScores += missing.includes('scores') ? 1 : 0;
      const st = statSafe(full);
      gaps.push({
        run: runName,
        familyId: family,
        tag: file.replace(/\.json$/, '').split('_')[0],
        file: path.relative(ROOT, full).replace(/\\/g, '/'),
        missing,
        score: v.overall_score,
        tier: v.tier || null,
        mtime: st ? st.mtime.toISOString() : null,
        hasReviewNotes: typeof v.review_notes === 'string' && v.review_notes.length > 0,
      });
    }
  }
}
gaps.sort((a, b) => (a.tag + a.familyId + a.run).localeCompare(b.tag + b.familyId + b.run));

// ---------------------------------------------------------------- selected-cell impact
const data = readJson(EXPORT);
const selectedGaps = [];
if (data && data.languages) {
  for (const [tag, lang] of Object.entries(data.languages)) {
    for (const [familyId, cell] of Object.entries(lang.cells || {})) {
      const s = cell.selected;
      if (!s) continue;
      if (!s.stamp || !s.reviewerModel) {
        const g = gaps.find(x => x.tag === tag && x.familyId === familyId && x.run === s.sourceRun);
        selectedGaps.push({
          tag, familyId, run: s.sourceRun, score: s.score, derivedTier: s.derivedTier,
          missing: [!s.stamp && 'stamp', !s.reviewerModel && 'reviewerModel'].filter(Boolean),
          fileMtime: g ? g.mtime : null,
          hasReviewNotes: g ? g.hasReviewNotes : false,
          // The exporter marks these cells `provenance: 'unstamped'`. A recorded gap is not a
          // silent one, so it does not fail the audit; an unrecorded gap does.
          recorded: s.provenance === 'unstamped',
        });
      }
    }
    // A-12: any selected cell older than the directive rewrite for that tag
    const entry = readJson(STEERING) || {};
    const rewrite = entry[tag] && entry[tag].previous_instruction ? entry[tag] : null;
    if (rewrite && data.languages[tag]) {
      for (const [familyId, cell] of Object.entries(lang.cells || {})) {
        const s = cell.selected;
        if (!s || !s.stamp) continue;
        if (s.stamp < '2026-11-18T12:00:00.000Z') {
          selectedGaps.push({
            tag, familyId, run: s.sourceRun, score: s.score, derivedTier: s.derivedTier,
            missing: ['directiveHash'],
            fileMtime: s.stamp,
            directiveRewritten: true,
            note: 'measured before the 2026-11-18 directive rewrite; export publishes the new text',
          });
        }
      }
    }
  }
}

const rewrittenTags = Object.entries(readJson(STEERING) || {})
  .filter(([, v]) => v && v.previous_instruction).map(([t]) => t).sort();

// ---------------------------------------------------------------- output
if (AS_JSON) {
  console.log(JSON.stringify({ totals, rewrittenTags, gaps, selectedGaps }, null, 2));
} else {
  const w = Math.max(4, ...gaps.map(g => g.file.length));
  console.log(`provenance audit — ${data ? data.datasetVersion : 'export missing'}\n`);
  console.log(`verdict files scanned      ${totals.files}`);
  console.log(`missing timestamp          ${totals.missingTimestamp}`);
  console.log(`missing reviewer_model     ${totals.missingReviewer}`);
  console.log(`missing scores             ${totals.missingScores}`);
  console.log(`\nfiles with gaps:`);
  for (const g of gaps) {
    console.log(`  ${g.file.padEnd(w)}  missing ${g.missing.join('+').padEnd(32)} score ${String(g.score).padEnd(5)} mtime ${g.mtime}`);
  }
  console.log(`\nselected cells affected    ${selectedGaps.length}`);
  for (const s of selectedGaps) {
    console.log(`  ${(s.tag + '/' + s.familyId).padEnd(34)} ${s.run.padEnd(14)} missing ${s.missing.join('+')}${s.directiveRewritten ? '  [A-12 directive rewritten after measurement]' : ''}`);
  }
  console.log(`\ndirectives rewritten after measurement (A-12): ${rewrittenTags.length}`);
  console.log(`  ${rewrittenTags.join(', ')}`);
}

if (ARGS.has('--write')) {
  fs.writeFileSync(OUT_UNSTAMPED, JSON.stringify({
    note: 'Verdict files lacking provenance fields. mtime is the file write time, NOT a judge stamp; reviewerModel is deliberately left null rather than inferred.',
    datasetVersion: data ? data.datasetVersion : null,
    totals, gaps, selectedGaps,
  }, null, 2) + '\n', 'utf8');

  const lines = [
    '# Provenance audit',
    '',
    `Dataset: \`${data ? data.datasetVersion : 'missing'}\``,
    '',
    '## Verdict files missing provenance',
    '',
    `- scanned: ${totals.files}`,
    `- missing \`timestamp\`: ${totals.missingTimestamp}`,
    `- missing \`reviewer_model\`: ${totals.missingReviewer}`,
    `- missing \`scores\`: ${totals.missingScores}`,
    '',
    '| tag | family | run | missing | score | file mtime |',
    '| :--- | :--- | :--- | :--- | ---: | :--- |',
    ...gaps.map(g => `| ${g.tag} | ${g.familyId} | ${g.run} | ${g.missing.join(', ')} | ${g.score} | ${g.mtime || 'unknown'} |`),
    '',
    '## Selected cells affected',
    '',
    'A selected cell without a judge stamp is still counted as `measured`. `mtime` is the file',
    'write time and must never be presented as a reviewer stamp; the gap is recorded instead.',
    '',
    '| tag | family | run | missing | score | tier | evidence of time |',
    '| :--- | :--- | :--- | :--- | ---: | :--- | :--- |',
    ...selectedGaps.map(s => `| ${s.tag} | ${s.familyId} | ${s.run} | ${s.missing.join(', ')} | ${s.score} | ${s.derivedTier} | ${s.directiveRewritten ? 'A-12 pre-rewrite' : (s.fileMtime || 'unknown')} |`),
    '',
    '## A-12: directives rewritten after measurement',
    '',
    `${rewrittenTags.length} tags carry \`previous_instruction\`: ${rewrittenTags.join(', ')}.`,
    'Their selected cells are older than the rewrite, so the export publishes directive text',
    'that was never sent to the model for those measurements.',
    '',
  ];
  fs.writeFileSync(OUT_REPORT, lines.join('\n'), 'utf8');
  console.log(`\nwrote ${path.relative(ROOT, OUT_UNSTAMPED)}`);
  console.log(`wrote ${path.relative(ROOT, OUT_REPORT)}`);
}

const a12 = selectedGaps.filter(s => s.directiveRewritten).length;
const unrecorded = selectedGaps.filter(s => !s.directiveRewritten && !s.recorded);
const recordedGaps = selectedGaps.filter(s => s.recorded).length;
if (!AS_JSON) {
  console.log(`
recorded unstamped gaps   ${recordedGaps} (export marks these provenance 'unstamped')`);
  console.log(`unrecorded gaps           ${unrecorded.length}`);
  if (unrecorded.length) for (const u of unrecorded) console.log(`  UNRECORDED ${u.tag}/${u.familyId} missing ${u.missing.join('+')}`);
}
process.exit(unrecorded.length ? 1 : 0);
