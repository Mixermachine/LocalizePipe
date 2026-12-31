#!/usr/bin/env node
'use strict';
/**
 * Plan C wave C0. ZERO JUDGE CALLS.
 *
 * For each shipped directive that has never been measured on translategemma-12b, this records what already exists:
 * the shipped text and its sha, the base translations on disk (they are unjudged), and whether a revert line exists.
 * It exists because Plan C's price depends on those three facts and it should not be discovered mid-batch.
 *
 *   node eval/scripts/planC_manifest.js [--write]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const WRITE = process.argv.includes('--write');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const steering = readJson(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json')) || {};
const routing = readJson(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json')).languages;
const releases = readJson(path.join(ROOT, 'eval', 'steering', 'operator_releases.json')) || {};
const releasedTags = new Set((releases.entries || []).map(e => e.tag));
const BASE_RUN = 'regen-2026-12-01';

const tags = Object.keys(steering).filter(t => {
  const c = routing[t] && routing[t].cells['translategemma-12b'];
  return !(c && c.selected && c.selected.sourceRun === 'steered');
});

const rows = tags.map(tag => {
  const text = String((steering[tag] || {}).instruction || '');
  const baseTx = path.join(ROOT, 'eval', 'runs', BASE_RUN, 'translations', 'translategemma-12b', `${tag}.json`);
  const hasBase = fs.existsSync(baseTx);
  let baseRows = 0;
  if (hasBase) { const j = readJson(baseTx); baseRows = j ? Object.keys(j).length : 0; }
  return {
    tag,
    shippedTextSha256: crypto.createHash('sha256').update(text).digest('hex'),
    shippedWords: text.trim() ? text.trim().split(/\s+/).length : 0,
    baseTranslations: hasBase ? { path: path.relative(ROOT, baseTx), rows: baseRows, sha256: sha(baseTx) } : null,
    baseVerdictExists: fs.existsSync(path.join(ROOT, 'eval', 'runs', BASE_RUN, 'verdicts_v3', 'translategemma-12b', `${tag}.json`)),
    revertLine: releasedTags.has(tag) ? 'operator_releases.json' : null,
  };
});

const out = {
  generatedAt: new Date().toISOString(),
  note: 'Plan C wave C0, zero calls. A tag is actionable only if its base translations exist and its shipped text is present.',
  baseRun: BASE_RUN,
  totals: {
    tags: rows.length,
    withBaseTranslations: rows.filter(r => r.baseTranslations).length,
    withBaseVerdict: rows.filter(r => r.baseVerdictExists).length,
    withShippedText: rows.filter(r => r.shippedWords > 0).length,
    withRevertLine: rows.filter(r => r.revertLine).length,
    callsIfRun: rows.length * 88,
  },
  tags: rows.sort((a, b) => a.tag.localeCompare(b.tag)),
};
if (WRITE) fs.writeFileSync(path.join(ROOT, 'eval', 'reports', 'planC_manifest.json'), JSON.stringify(out, null, 2) + String.fromCharCode(10));
console.log(`${rows.length} tags · base translations ${out.totals.withBaseTranslations} · base verdicts ${out.totals.withBaseVerdict} · shipped text ${out.totals.withShippedText} · revert lines ${out.totals.withRevertLine} · calls ${out.totals.callsIfRun}`);
const missing = rows.filter(r => !r.baseTranslations || r.shippedWords === 0);
if (missing.length) console.log('NOT actionable:', missing.map(r => r.tag).join(', '));
