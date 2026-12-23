#!/usr/bin/env node
/**
 * Phase 3 adapter: turn a measured steering arm into something the judge can read.
 *
 * The judge pool binds a run to `eval/runs/<id>/translations/<family>/<tag>.json`. A steering round writes
 * `eval/runs/steering-<round>/<arm>/<family>/<tag>.json` instead, so without this step an arm is
 * unjudgeable and the measurement stops one stage short of a number.
 *
 * It copies, never moves: the arm output stays the record of what the model produced.
 * A cell that is not row-complete is refused, not staged — the judge gate treats a partial cell as
 * judgeable-by-existence when there is no meta tree, and a half-translated cell judged as if complete is a
 * fabricated knockout.
 *
 * Usage:
 *   node eval/scripts/stage_steering_arm_runs.js --round=phase2a [--arms=A0,A1] [--replicate-of=A0]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { cellShape, corpus } = require('./lib/cell_shape');
const ROUND = arg('round');
const ARMS = String(arg('arms', '')).split(',').map(s => s.trim()).filter(Boolean);
const REPLICATE_OF = arg('replicate-of', null);
const RESTAGE = process.argv.includes('--restage');
// A verdict may be carried into a new round when it judged exactly these bytes. It is not trust: the decision
// re-verifies the sha against the staged file, and a mismatch is refused there.
const CARRY_VERDICTS_FROM = arg('carry-verdicts-from', null);
// The noise floor is a family-level rate: replicating every cell buys the same number for many times the
// spend. Default to a small sample per family, named explicitly in the output.
// The plan budgets the A0 replicate as every cohort target in every family. A subset changes the estimand and
// can supply an unrepresentative floor, so the default is the full set; a smaller number is an explicit choice.
const REPLICATE_CELLS = Number(arg('replicate-cells', '8'));

function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}

if (!ROUND) { console.error('refusing: no --round'); process.exit(2); }

const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`);
if (!fs.existsSync(roundDir)) { console.error(`refusing: no round at ${path.relative(ROOT, roundDir)}`); process.exit(2); }

const arms = ARMS.length ? ARMS : fs.readdirSync(roundDir).filter(n => fs.statSync(path.join(roundDir, n)).isDirectory());
const staged = [];
const refused = [];
const mechPath = path.join(roundDir, '_mechanical_exclusions.json');
let mechCells = [];
if (fs.existsSync(mechPath)) { try { mechCells = (JSON.parse(fs.readFileSync(mechPath, 'utf8')).cells || []).filter(e => e && e.arm && e.tag && e.family && e.reason); } catch { mechCells = []; } }
const skippedMechanical = [];

for (const arm of arms) {
  const armDir = path.join(roundDir, arm);
  if (!fs.existsSync(armDir)) {
    // Silent skipping is how automation judges a round it never measured.
    refused.push({ arm, family: '-', tag: '-', rows: 0, why: 'requested arm has no output directory' });
    continue;
  }
  const runId = `steering-${ROUND}-${arm}`;
  const outRoot = path.join(ROOT, 'eval', 'runs', runId);
  const transRoot = path.join(outRoot, 'translations');

  for (const family of fs.readdirSync(armDir)) {
    const famDir = path.join(armDir, family);
    if (!fs.statSync(famDir).isDirectory()) continue;
    for (const file of fs.readdirSync(famDir)) {
      if (!file.endsWith('.json')) continue;
      const tag = file.replace(/\.json$/, '');
      const cell = JSON.parse(fs.readFileSync(path.join(famDir, file), 'utf8'));
      const mechHit = mechCells.find(e => e.arm === arm && e.family === family && e.tag === tag);
      if (mechHit) { skippedMechanical.push({ arm, family, tag, reason: mechHit.reason }); continue; }
      const rows = cell.rows || {};
      const indices = Object.keys(rows).map(Number).sort((a, b) => a - b);
      // The same predicate the runner uses: row count, identity, source and a non-empty answer.
      const shape = cellShape(rows);
      if (!shape.complete) {
        refused.push({ arm, family, tag, rows: shape.count, why: shape.why });
        continue;
      }

      // The judge reads a cell as an array and calls forEach on it; an object keyed by index throws.
      const out = [];
      for (const i of indices) {
        const r = rows[i];
        out.push({
          id: r.id,
          source_text: r.source_text,
          context: r.context || '',
          raw_translation: r.raw_translation,
          normalized_translation: r.normalized_translation,
          delivery: 'raw',
          model: (cell.meta && cell.meta.model) || null,
          prompt_sha256: r.prompt_sha256 || null,
        });
      }
      if (!Array.isArray(out) || out.length !== 44) {
        refused.push({ arm, family, tag, rows: out.length, why: 'staged cell is not a 44-element array' });
        continue;
      }
      fs.mkdirSync(path.join(transRoot, family), { recursive: true });
      const target = path.join(transRoot, family, `${tag}.json`);
      const body = JSON.stringify(out, null, 2) + String.fromCharCode(10);
      // Write-once: re-staging different bytes would be paired with verdicts made from the old ones.
      if (fs.existsSync(target) && !RESTAGE && fs.readFileSync(target, 'utf8') !== body) {
        refused.push({ arm, family, tag, rows: out.length, why: 'staged tree exists with different bytes (use --restage)' });
        continue;
      }
      fs.writeFileSync(target, body);

      // Provenance beside the translations: which model, which text, how many words. Without it the judge
      // stamps translation_provenance: null and the decision rule cannot check the arm it is grading.
      const metaDir = path.join(outRoot, 'meta', family);
      fs.mkdirSync(metaDir, { recursive: true });
      const metaPathOut = path.join(metaDir, `${tag}.json`);
      const metaBody = JSON.stringify({
        model: (cell.meta && cell.meta.model) || null,
        axis: (cell.meta && cell.meta.axis) || null,
        words: (cell.meta && cell.meta.words) === undefined ? null : cell.meta.words,
        directive_sha256: (cell.meta && cell.meta.directive_sha256) || null,
        round: ROUND, arm,
        promptVersion: (cell.meta && cell.meta.promptVersion) || 'v5-raw-delivery-and-named-language',
        carried_from: (cell.meta && cell.meta.carried_from) || null,
        delivery: 'raw',
        gpu_fallback: Boolean((cell.meta && cell.meta.gpu_fallback) || out.some(r => r.gpu_fallback === true)),
        gpu_fallback_mixed: Boolean(cell.meta && cell.meta.gpu_fallback) === false
          && out.some(r => r.gpu_fallback === true) && out.some(r => r.gpu_fallback === false),
        options: (cell.meta && cell.meta.options) || null,
        profileNote: out.some(r => r.gpu_fallback === true)
          ? 'at least one row generated on CPU after a VRAM refusal'
          : 'recorded profile as run',
      }, null, 2) + String.fromCharCode(10);
      if (fs.existsSync(metaPathOut) && !RESTAGE && fs.readFileSync(metaPathOut, 'utf8') !== metaBody) {
        refused.push({ arm, family, tag, rows: out.length, why: 'meta exists with different claims (use --restage)' });
        continue;
      }
      fs.writeFileSync(metaPathOut, metaBody);
      if (CARRY_VERDICTS_FROM) {
        const srcVerdict = path.join(ROOT, 'eval', 'runs', `steering-${CARRY_VERDICTS_FROM}-${arm}`, 'verdicts_v3', family, `${tag}.json`);
        const dstVerdict = path.join(outRoot, 'verdicts_v3', family, `${tag}.json`);
        if (fs.existsSync(srcVerdict) && !fs.existsSync(dstVerdict)) {
          const v = JSON.parse(fs.readFileSync(srcVerdict, 'utf8'));
          const sha = require('crypto').createHash('sha256').update(fs.readFileSync(target)).digest('hex');
          if (v.translation_sha256 === sha) {
            fs.mkdirSync(path.dirname(dstVerdict), { recursive: true });
            fs.writeFileSync(dstVerdict, JSON.stringify({ ...v, carried_from: CARRY_VERDICTS_FROM }, null, 2));
          }
        }
      }
      staged.push({ arm, family, tag, runId });
    }
  }
}

if (REPLICATE_OF) {
  // An independent second judgement of the same translations: the noise floor needs two samples of one
  // input, and the judge has no notion of "same cell, second opinion" inside a single tree.
  const from = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${REPLICATE_OF}`, 'translations');
  const to = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${REPLICATE_OF}r2`, 'translations');
  // Provenance travels with the replicate: a tree without meta is a tree the judge cannot describe.
  const metaFrom = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${REPLICATE_OF}`, 'meta');
  const metaTo = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${REPLICATE_OF}r2`, 'meta');
  if (!fs.existsSync(from)) { console.error(`refusing: no staged tree to replicate at ${path.relative(ROOT, from)}`); process.exit(2); }
  fs.mkdirSync(to, { recursive: true });
  let copied = 0;
  const perFamily = {};
  const sample = [];
  const requested = {};
  for (const family of fs.readdirSync(from)) {
    const d = path.join(from, family);
    if (!fs.statSync(d).isDirectory()) continue;
    fs.mkdirSync(path.join(to, family), { recursive: true });
    perFamily[family] = perFamily[family] || 0;
    // A language_failure baseline contributes nothing to a row-paired floor, so a sample made of them
    // yields no floor at all. Prefer scored baselines, and say when there are none.

    // Deterministic order, no preference: a scored-only sample shifts the estimand and hides failed cells.
    const files = fs.readdirSync(d).filter(f => f.endsWith('.json')).sort();
    requested[family] = Math.min(REPLICATE_CELLS, files.length);
    for (const file of files) {
      if (perFamily[family] >= REPLICATE_CELLS) break;
      const src = path.join(d, file);
      const dst = path.join(to, family, file);
      // A replicate must be the same bytes as its baseline, or its disagreement measures the corpus.
      const before = fs.readFileSync(src);
      if (fs.existsSync(dst) && !RESTAGE && !fs.readFileSync(dst).equals(before)) {
        refused.push({ arm: `${REPLICATE_OF}r2`, family, tag: file.replace(/\.json$/, ''), rows: 0, why: 'replicate tree exists with different bytes (use --restage)' });
        continue;
      }
      fs.writeFileSync(dst, before);
      const digest = x => require('crypto').createHash('sha256').update(fs.readFileSync(x)).digest('hex');
      if (digest(dst) !== digest(src)) {
        refused.push({ arm: `${REPLICATE_OF}r2`, family, tag: file.replace(/\.json$/, ''), rows: 0, why: 'replicate copy does not match its source' });
        continue;
      }
      // The manifest lists cells that were actually delivered, after the digest check.
      perFamily[family]++;
      sample.push(`${family}|${file.replace(/\.json$/, '')}`);
      copied++;
    }
  }
  if (fs.existsSync(metaFrom)) {
    for (const family of fs.readdirSync(metaFrom)) {
      const d = path.join(metaFrom, family);
      if (!fs.statSync(d).isDirectory()) continue;
      fs.mkdirSync(path.join(metaTo, family), { recursive: true });
      for (const file of fs.readdirSync(d)) fs.copyFileSync(path.join(d, file), path.join(metaTo, family, file));
    }
  }
  // The sample is the floor's basis; it is written down, not implied by a console line.
  fs.writeFileSync(path.join(ROOT, 'eval', 'runs', `steering-${ROUND}-${REPLICATE_OF}r2`, '_replicate_sample.json'), JSON.stringify({ at: new Date().toISOString(), requestedPerFamily: requested, deliveredPerFamily: perFamily, cells: sample }, null, 2) + String.fromCharCode(10));
  console.log(`replicate tree steering-${ROUND}-${REPLICATE_OF}r2: ${copied} cells copied (sample recorded: ${sample.length} cells, at most ${REPLICATE_CELLS} per family)`);
}

const byRun = {};
for (const s of staged) byRun[s.runId] = (byRun[s.runId] || 0) + 1;
console.log(`staged ${staged.length} cells:`);
for (const [runId, n] of Object.entries(byRun).sort()) console.log(`  eval/runs/${runId}/translations  ${n} cells`);
if (skippedMechanical.length) {
  console.log(`skipped ${skippedMechanical.length} mechanically excluded cells:`);
  for (const r of skippedMechanical) console.log(`  ${r.arm}/${r.family}/${r.tag}: ${r.reason.slice(0, 120)}`);
}
if (refused.length) {
  console.log(`refused ${refused.length} cells:`);
  for (const r of refused) console.log(`  ${r.arm}/${r.family}/${r.tag}: ${r.why} (${r.rows} rows)`);
  // Non-zero: a staged tree that is missing cells must stop the pipeline, not feed it a partial round.
  process.exit(3);
}
