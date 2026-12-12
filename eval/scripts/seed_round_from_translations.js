#!/usr/bin/env node
'use strict';
/**
 * Seed a steering round's baseline arm from translations that already exist.
 *
 * Why this exists: a translation is instrument-independent (bytes are bytes), while a *verdict* is bound to the
 * judge instrument that produced it. Re-judging a baseline on the live instrument is therefore legitimate and
 * cheap, but re-translating the same cell is waste. This script copies the translation bytes into the measure
 * layout (`eval/runs/steering-<round>/<arm>/<family>/<tag>.json`) so `measure_steering_arms.js` does not have to
 * run and `stage_steering_arm_runs.js` can find the cell.
 *
 * It refuses to invent anything: every cell must already exist in the source run, and every row must carry a
 * translation. A missing cell is reported, never fabricated.
 *
 *   node eval/scripts/seed_round_from_translations.js --round=phase3a --arm=A0 \
 *        --from=regen-2026-12-04 --cells=is:index-translate-9b,cnr-Cyrl:index-translate-35b
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function arg(name, dflt) {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`));
  return hit === undefined ? dflt : hit.slice(name.length + 3);
}

const ROUND = arg('round', null);
const ARM = arg('arm', 'A0');
const FROM = arg('from', null);
const CELLS = String(arg('cells', '') || '').split(',').map(s => s.trim()).filter(Boolean);

if (!ROUND) fail(2, 'no --round');
if (!FROM) fail(2, 'no --from (source run directory under eval/runs)');
if (!CELLS.length) fail(2, 'no --cells (tag:family,...)');

function fail(code, msg) {
  console.error(`refusing: ${msg}`);
  process.exit(code);
}

// One model label per family, because the judge reads it and a wrong label is a provenance defect.
const MODEL = {
  'translategemma-12b': 'translategemma:12b',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-9b': 'index-translate:9b-opt',
  'index-translate-35b': 'index-translate:35b-opt',
};

// The source meta is the only honest provenance for carried bytes: it records the directive that produced them,
// its word count and the model that ran. Inventing an empty hash here made a real 27-word shipped instruction look
// like "no directive", which is how a fabricated baseline gets past the provenance gate.
function sourceMeta(from, family, tag) {
  const p = path.join(ROOT, 'eval', 'runs', from, 'meta', family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  // Two spellings exist in the tree: the corpus run writes directiveSha256/directiveWords, the steering measure
  // writes directive_sha256/words. Normalise, and keep null when the source genuinely has none.
  return {
    model: raw.model || null,
    axis: raw.axis || 'baseline',
    words: raw.words !== undefined ? Number(raw.words) : (raw.directiveWords !== undefined ? Number(raw.directiveWords) : null),
    directive_sha256: raw.directive_sha256 || raw.directiveSha256 || null,
    delivery: raw.delivery || null,
  };
}

// Older runs wrote no directive words/hash into their meta. Refusing outright blocked two waves whose languages
// ship no directive at all - the empty directive is not a guess there, it is the only possibility. So derive it
// from the dataset and PROVE it: rebuild the prompt for the first row with that directive and require the stored
// prompt hash to match. A language that ships a directive, or a hash that does not match, is still refused,
// because then the carried bytes could belong to a text we cannot name.
const crypto = require('crypto');
const { buildTranslationPrompt } = require('./lib/translate_prompt');
const shippedPath = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const shipped = fs.existsSync(shippedPath) ? JSON.parse(fs.readFileSync(shippedPath, 'utf8')) : {};

function deriveProvenance(tag, family, srcMeta, firstRow) {
  const entry = shipped[tag] && shipped[tag].instruction ? String(shipped[tag].instruction) : '';
  const directive = entry;
  const words = directive.trim() ? directive.trim().split(/\s+/).filter(Boolean).length : 0;
  const sha = crypto.createHash('sha256').update(directive).digest('hex');
  const prompt = buildTranslationPrompt({
    modelId: srcMeta.model || MODEL[family],
    text: firstRow.source_text || firstRow.text || '',
    tag,
    directive,
    context: firstRow.context || '',
  });
  const promptSha = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
  return {
    words, directive_sha256: sha, directive,
    verified: promptSha === firstRow.prompt_sha256,
    how: entry ? 'dataset-entry, prompt hash verified' : 'empty directive (language ships none), prompt hash verified',
  };
}

const fromDir = path.join(ROOT, 'eval', 'runs', FROM, 'translations');
if (!fs.existsSync(fromDir)) fail(2, `source translations not found: ${path.relative(ROOT, fromDir)}`);

const written = [];
const missing = [];
for (const spec of CELLS) {
  const i = spec.indexOf(':');
  if (i < 0) fail(2, `cell "${spec}" is not tag:family`);
  const tag = spec.slice(0, i);
  const family = spec.slice(i + 1);
  const src = path.join(fromDir, family, `${tag}.json`);
  if (!fs.existsSync(src)) { missing.push({ tag, family, why: 'source translation missing' }); continue; }
  const srcMeta = sourceMeta(FROM, family, tag);
  if (!srcMeta) { missing.push({ tag, family, why: 'source meta is missing, so provenance cannot be carried' }); continue; }
  const parsed = JSON.parse(fs.readFileSync(src, 'utf8'));
  const rowsIn = Array.isArray(parsed) ? parsed : (parsed.rows || []);
  if (!Array.isArray(rowsIn) || !rowsIn.length) { missing.push({ tag, family, why: 'source has no rows array' }); continue; }

  if (srcMeta.words === null || !srcMeta.directive_sha256) {
    const derived = deriveProvenance(tag, family, srcMeta, rowsIn[0] || {});
    if (!derived.verified) {
      missing.push({
        tag, family,
        why: 'source meta carries no directive words/hash and the prompt hash does not reproduce with the '
          + 'dataset directive, so the carried bytes cannot be attributed to a known text',
      });
      continue;
    }
    srcMeta.words = derived.words;
    srcMeta.directive_sha256 = derived.directive_sha256;
    srcMeta.derived = derived.how;
  }

  // Rows are stored index-keyed (0-based), because `lib/cell_shape.js` reads a cell as complete only when the
  // keys are 0..N-1, the ids match the corpus and the sources match the corpus text.
  const rows = {};
  let empty = 0;
  rowsIn.forEach((r, idx) => {
    const id = r.id || `r${idx + 1}`;
    const raw = String(r.raw_translation || r.translation || '');
    const norm = String(r.normalized_translation || raw);
    if (!raw.trim()) empty++;
    rows[idx] = {
      id,
      source_text: r.source_text || r.text || '',
      context: r.context || '',
      raw_translation: raw,
      normalized_translation: norm,
      arm: ARM,
      directive_sha256: (srcMeta && srcMeta.directive_sha256) || null,
      carried_from: FROM,
    };
  });
  if (empty) { missing.push({ tag, family, why: `${empty} of ${rowsIn.length} rows are empty in the source` }); continue; }

  const outDir = path.join(ROOT, 'eval', 'runs', `steering-${ROUND}`, ARM, family);
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${tag}.json`);
  const doc = {
    meta: {
      startedAt: new Date().toISOString(),
      axis: srcMeta.axis || 'baseline',
      words: Number(srcMeta.words || 0),
      directive_sha256: srcMeta.directive_sha256,
      language_name_resolved: (rowsIn[0] && rowsIn[0].language_name_resolved) || null,
      round: ROUND,
      arm: ARM,
      family,
      tag,
      // The model that actually produced the bytes, not the family's pinned tag.
      model: srcMeta.model || MODEL[family] || family,
      delivery: 'raw',
      seeded_from: FROM,
      seeded_at: new Date().toISOString(),
      // Set when the source meta had no directive fields and the directive was recovered and proven instead.
      provenanceDerived: srcMeta.derived || null,
    },
    rows,
  };
  fs.writeFileSync(outFile, JSON.stringify(doc, null, 2) + '\n');
  written.push(`${family}/${tag}`);
}

for (const w of written) console.log(`seeded ${w}`);
if (missing.length) {
  for (const m of missing) console.error(`SKIP ${m.family}/${m.tag}: ${m.why}`);
  console.error(`\n${written.length} seeded, ${missing.length} skipped`);
  process.exit(1);
}
console.log(`\n${written.length} cells seeded into steering-${ROUND}/${ARM}`);
