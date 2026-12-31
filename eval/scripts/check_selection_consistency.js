#!/usr/bin/env node
'use strict';
/**
 * A selection report may never contradict the decision file it was derived from.
 *
 * This existed as a hole: `select_tag_attempts.js` gated on a 7-item subset of the ladder's gates (no `significant`)
 * and re-derived p from the binary row statistic, so it published WIN for `bjn-Latn`/T1b and `uz-Cyrl`/T1b while their
 * decision files said `accepted: false`, and published no winner for `tt-Latn` while `acceptedCells` contained it.
 * Two scripts, two verdicts, and the report is the one people read.
 *
 * The check: for each stored selection report, every configuration it calls a winner must appear in the matching
 * decision file's `acceptedCells`, and every configuration the decision accepted must be that report's winner (or be
 * named in `supersededBy` once a later round replaced it).
 *
 *   node eval/scripts/check_selection_consistency.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REPORTS = path.join(ROOT, 'eval', 'reports');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };

// Which decision file backs a selection report. Convention: steering_<round>_decision_<suffix>.json, newest wins.
function decisionFor(report) {
  const round = String(report.round || '').replace(/c\d*$/, '');
  const candidates = fs.readdirSync(REPORTS)
    .filter(f => new RegExp(`^steering_${round}_decision_.*\.json$`).test(f))
    .map(f => ({ f, at: fs.statSync(path.join(REPORTS, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  for (const c of candidates) {
    const d = readJson(path.join(REPORTS, c.f));
    if (d && Array.isArray(d.acceptedCells)) return { file: c.f, d };
  }
  return null;
}

const checks = [];
const check = (ok, name, detail) => checks.push({ ok: !!ok, name, detail });

const files = fs.readdirSync(REPORTS).filter(f => /^multiscript_selection_.*\.json$/.test(f));
for (const f of files) {
  const report = readJson(path.join(REPORTS, f));
  if (!report || !Array.isArray(report.selected)) continue;
  const backing = decisionFor(report);
  if (!backing) { check(false, `${f}: has a decision file with acceptedCells`); continue; }
  const accepted = new Set((backing.d.acceptedCells || []).map(a => `${a.tag}|${a.family}|${a.arm}`));
  const acceptedTags = new Set((backing.d.acceptedCells || []).map(a => `${a.tag}|${a.family}`));

  const winners = report.selected.filter(s => s.winner).map(s => `${s.tag}/${s.family}/${s.winner}`);
  console.log(`  ${f.padEnd(34)} winners ${String(winners.length).padStart(2)}  decision accepted ${String((backing.d.acceptedCells || []).length).padStart(2)}${winners.length ? '  ' + winners.join(' ') : ''}`);

  for (const s of report.selected) {
    const key = `${s.tag}|${s.family}|${s.winner || s.bestArm}`;
    if (s.winner) {
      check(accepted.has(key), `${f}: winner ${s.tag} is in ${backing.file} acceptedCells`,
        `winner ${s.winner} not in acceptedCells`);
    }
  }
  // Every accepted cell must be reported as that configuration's winner by this report.
  for (const a of backing.d.acceptedCells || []) {
    const row = report.selected.find(s => s.tag === a.tag && s.family === a.family);
    if (!row) continue; // a later round may not carry the configuration at all
    const superseded = (report.supersededBy || []).includes(a.tag);
    check(superseded || row.winner === a.arm,
      `${f}: accepted cell ${a.tag}/${a.arm} is reported as the winner`,
      `report says ${row.winner} for ${a.tag}, decision accepted ${a.arm}`);
  }
}

const failed = checks.filter(c => !c.ok);
for (const c of failed) console.log(`FAIL ${c.name}${c.detail ? ' — ' + c.detail : ''}`);
console.log(`${checks.length - failed.length}/${checks.length} selection reports agree with their decision files`);
process.exit(failed.length ? 1 : 0);
