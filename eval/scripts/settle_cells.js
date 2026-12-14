#!/usr/bin/env node
'use strict';
/**
 * settle_cells.js — stage the NEXT settlement draws so the judge can re-judge the SAME bytes.
 *
 * The concordance rule (plan section F) needs two independent verdicts of one translation. The repository has almost
 * none: under strict-E only 14 of 540 cells are settled, and 374 have exactly one verdict. This tool takes unsettled
 * cells, copies the representative translation BYTE-FOR-BYTE into a settlement round, and records the expected
 * `translation_sha256` so the result can be checked rather than assumed.
 *
 * It never generates: settlement is about re-judging bytes that already exist. A cell whose translation file cannot be
 * found is refused rather than regenerated, because regenerating would test a different draw.
 *
 * Usage:
 *   node eval/scripts/settle_cells.js --round=settle-1 --limit=6 [--include=conflict,single]
 *   then: stage_steering_arm_runs.js --round=settle-1, judge the run, re-run the audit.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const ROUND = arg('round', 'settle-1');
const LIMIT = Number(arg('limit', '6'));
const ARM = arg('arm', 'S1');
const INCLUDE = new Set(arg('include', 'conflict,single').split(',').map(s => s.trim()));
const AUDIT = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');

if (!fs.existsSync(AUDIT)) { console.error('run the audit first (--write)'); process.exit(2); }
const audit = JSON.parse(fs.readFileSync(AUDIT, 'utf8'));

// Which audit states are eligible for a settlement draw, and what byte they must re-judge.
const WANTED = [];
for (const rec of audit.perTag) {
  for (const [fam, f] of Object.entries(rec.families)) {
    if (INCLUDE.has('conflict') && f.state === 'CONFLICT') WANTED.push({ tag: rec.tag, fam, state: f.state, p: f.provenance });
    if (INCLUDE.has('single') && f.state === 'SINGLE') WANTED.push({ tag: rec.tag, fam, state: f.state, p: f.provenance });
  }
}
// Deterministic order: conflicts first (they are the cells that actively disagree), then single, then by tag.
WANTED.sort((a, b) => (a.state === b.state ? `${a.tag}/${a.fam}`.localeCompare(`${b.tag}/${b.fam}`) : a.state === 'CONFLICT' ? -1 : 1));

const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
const armDir = path.join(roundDir, ARM);
const manifest = [];
let skipped = 0;
for (const w of WANTED) {
  if (manifest.length >= LIMIT) break;
  const srcRun = w.p && w.p.run;
  if (!srcRun) { skipped++; continue; }
  const src = path.join(ROOT, 'eval', 'runs', srcRun, 'translations', w.fam, `${w.tag}.json`);
  const srcAlt = path.join(ROOT, 'eval', 'runs', srcRun, ARM, w.fam, `${w.tag}.json`);
  const from = fs.existsSync(src) ? src : (fs.existsSync(srcAlt) ? srcAlt : null);
  if (!from) { skipped++; continue; }
  const to = path.join(armDir, w.fam, `${w.tag}.json`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  // Byte-for-byte: a re-serialised copy would change translation_sha256 and the draw would not be concordant.
  fs.copyFileSync(from, to);
  const got = crypto.createHash('sha256').update(fs.readFileSync(to)).digest('hex');
  const sourceMeta = path.join(ROOT, 'eval', 'runs', srcRun, 'meta', w.fam, `${w.tag}.json`);
  const metaDst = path.join(roundDir, 'meta', w.fam, `${w.tag}.json`);
  if (fs.existsSync(sourceMeta)) {
    fs.mkdirSync(path.dirname(metaDst), { recursive: true });
    fs.copyFileSync(sourceMeta, metaDst);
  }
  manifest.push({
    tag: w.tag, family: w.fam, state: w.state, sourceRun: srcRun, sourceFile: path.relative(ROOT, from),
    expectedTranslationSha256: got, auditedSha256: w.p.translationSha256 || null,
  });
}

fs.writeFileSync(path.join(roundDir, '_settle_manifest.json'), JSON.stringify({
  at: new Date().toISOString(), round: ROUND, arm: ARM,
  purpose: 'second judgement of the SAME translation bytes, to settle a cell under the concordance rule',
  instrument: audit.instrument, cells: manifest,
}, null, 2) + '\n');

console.log(`settlement round steering-${ROUND} (arm ${ARM}): ${manifest.length} cell(s) staged, ${skipped} skipped (no translation file)`);
const mismatch = manifest.filter(m => m.auditedSha256 && m.auditedSha256 !== m.expectedTranslationSha256);
if (mismatch.length) {
  console.log(`\nWARNING: ${mismatch.length} staged file(s) hash differently from the audited translation_sha256.`);
  for (const m of mismatch.slice(0, 5)) console.log(`  ${m.tag}/${m.family}: audited ${m.auditedSha256.slice(0, 12)} != staged ${m.expectedTranslationSha256.slice(0, 12)}`);
  console.log('These will NOT count as concordant. Investigate before judging them.');
} else {
  console.log('every staged file hashes to the audited translation_sha256 — the draw re-judges the same bytes');
}
for (const m of manifest) console.log(`  ${m.state.padEnd(9)} ${m.tag}/${m.family} from ${m.sourceRun}`);
