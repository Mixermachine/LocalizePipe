#!/usr/bin/env node
'use strict';
/**
 * audit_small_hybrid_coverage.js — what evidence exists for each target on the families a routing mode may select?
 *
 * Written for the delivery question: "did every language run on 12B and 9B, graded, and steered where a directive
 * exists?" A count of scored verdicts answers none of that, because the three ways a language can be absent are
 * different work:
 *
 *   SCORED          a v3 verdict exists. Done.
 *   TRANSLATED      model output exists but was never judged under v3 (or was judged and refused). Judge-only work:
 *                   the expensive, non-deterministic part has already been paid for.
 *   NOTHING         no model output anywhere. Generation work, then judging.
 *
 * A translation is only reusable if it is ADMISSIBLE: the family's `-opt` tag when one exists (AGENTS §3), temperature 0,
 * top_p 1, num_predict >= 512. Legacy cells written with other settings are reported as inadmissible rather than
 * quietly re-judged — judging output the shipping configuration would never produce measures the wrong thing.
 *
 * Usage:
 *   node eval/scripts/audit_small_hybrid_coverage.js [--families=a,b] [--write]
 * Exit 0 always: this audit reports, it does not gate. Gates live in check_*_coverage.js.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const arg = (n, d) => { const h = process.argv.slice(2).find(a => a.startsWith(`--${n}=`)); return h === undefined ? d : h.slice(n.length + 3); };
const WRITE = process.argv.includes('--write');
const FAMILIES = arg('families', 'translategemma-12b,index-translate-9b').split(',').map(s => s.trim()).filter(Boolean);

// The shipping configuration, per AGENTS §3: -opt where it exists.
const EXPECTED_MODEL = {
  'translategemma-12b': 'translategemma:12b-opt',
  'index-translate-9b': 'index-translate:9b-opt',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b-opt',
};
const MIN_NUM_PREDICT = 512;

const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json'), 'utf8'));
const targets = Object.keys(ds.languages).sort();
const directives = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'), 'utf8'))));

function walk(dir, out = []) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

// Every v3 verdict, by tag|family.
const verdicts = new Map();
// Every translation file, by tag|family.
const translations = new Map();
for (const run of (() => { try { return fs.readdirSync(path.join(ROOT, 'eval', 'runs')); } catch { return []; } })()) {
  const v3dir = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3');
  if (fs.existsSync(v3dir)) {
    for (const fam of FAMILIES) {
      const d = path.join(v3dir, fam);
      if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d)) {
        if (!f.endsWith('.json')) continue;
        let v; try { v = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
        const tag = f.replace(/\.json$/, '');
        const list = verdicts.get(`${tag}|${fam}`) || [];
        list.push({ run, status: v.status, instrument: String(v.instrument_sha256 || '').slice(0, 16) });
        verdicts.set(`${tag}|${fam}`, list);
      }
    }
  }
}
// Translation files: run trees (steering rounds) and the legacy campaign trees.
const TRANSLATION_ROOTS = ['eval/runs', 'eval/translations', 'eval/absteer_translations', 'eval/elevated_translations', 'eval/elevation_translations', 'eval/remediated_translations'];
for (const root of TRANSLATION_ROOTS) {
  const abs = path.join(ROOT, root);
  if (!fs.existsSync(abs)) continue;
  for (const file of walk(abs)) {
    if (!file.endsWith('.json')) continue;
    const m = /[\\/](translategemma-12b|index-translate-9b|translategemma-27b|index-translate-35b)[\\/]([^\\/]+)\.json$/.exec(file);
    if (!m) continue;
    const [, fam, tag] = m;
    if (!FAMILIES.includes(fam)) continue;
    if (!/translation/i.test(file)) continue;
    let j; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    const rows = Array.isArray(j) ? j : Object.values(j.rows || {});
    if (!rows.length) continue;
    const meta = j.meta || (rows[0] && rows[0].meta) || {};
    const opts = meta.options || rows[0].options || {};
    const model = meta.model || rows[0].model || null;
    const filled = rows.filter(r => String(r.normalized_translation || r.target_text || r.raw_translation || '').trim()).length;
    const entry = {
      file: path.relative(ROOT, file), rows: rows.length, filled, model,
      temperature: opts.temperature, top_p: opts.top_p, num_predict: opts.num_predict,
      steered: Boolean(meta.directive_sha256 || meta.steering_instruction || meta.axis),
      admissible: model === EXPECTED_MODEL[fam]
        && opts.temperature === 0 && opts.top_p === 1 && Number(opts.num_predict) >= MIN_NUM_PREDICT
        && filled === rows.length && rows.length === 44,
    };
    const k = `${tag}|${fam}`;
    const list = translations.get(k) || [];
    list.push(entry);
    translations.set(k, list);
  }
}

const rows = [];
for (const tag of targets) {
  const rec = { tag, families: {} };
  for (const fam of FAMILIES) {
    const k = `${tag}|${fam}`;
    const vs = (verdicts.get(k) || []);
    const scored = vs.filter(v => v.status === 'scored');
    const refused = vs.filter(v => v.status !== 'scored');
    const trs = (translations.get(k) || []);
    const adm = trs.filter(t => t.admissible);
    let state;
    if (scored.length) state = 'SCORED';
    else if (adm.length) state = 'TRANSLATED_ADMISSIBLE_UNJUDGED';
    else if (trs.length) state = 'TRANSLATED_INADMISSIBLE';
    else state = 'NOTHING';
    rec.families[fam] = {
      state,
      scoredRuns: [...new Set(scored.map(v => v.run))],
      refusedRuns: [...new Set(refused.map(v => v.run))],
      admissibleTranslations: adm.length,
      inadmissibleTranslations: trs.length - adm.length,
      steeredTranslation: adm.some(t => t.steered),
      exampleInadmissible: trs.find(t => !t.admissible) || null,
      hasDirective: directives.has(tag),
    };
  }
  rows.push(rec);
}

const fams = FAMILIES;
const stateCount = fam => {
  const c = {};
  for (const r of rows) { const s = r.families[fam].state; c[s] = (c[s] || 0) + 1; }
  return c;
};

console.log(`small-hybrid coverage audit — ${targets.length} targets, families ${fams.join(' + ')}\n`);
for (const fam of fams) {
  const c = stateCount(fam);
  console.log(fam);
  for (const s of ['SCORED', 'TRANSLATED_ADMISSIBLE_UNJUDGED', 'TRANSLATED_INADMISSIBLE', 'NOTHING']) {
    console.log(`  ${s.padEnd(32)} ${String(c[s] || 0).padStart(3)}`);
  }
}
const bothScored = rows.filter(r => fams.every(f => r.families[f].state === 'SCORED')).length;
console.log(`\nscored on ALL listed families: ${bothScored}/${targets.length}`);
const work = { judgeOnly: [], generate: [], steeredMissing: [] };
for (const r of rows) {
  for (const fam of fams) {
    const f = r.families[fam];
    if (f.state === 'TRANSLATED_ADMISSIBLE_UNJUDGED') work.judgeOnly.push(`${r.tag}/${fam}${f.steeredTranslation ? ' (steered)' : ''}`);
    if (f.state === 'TRANSLATED_INADMISSIBLE') work.generate.push(`${r.tag}/${fam} (inadmissible: ${f.exampleInadmissible ? `${f.exampleInadmissible.model} t=${f.exampleInadmissible.temperature} top_p=${f.exampleInadmissible.top_p} np=${f.exampleInadmissible.num_predict}` : '?'})`);
    if (f.state === 'NOTHING') work.generate.push(`${r.tag}/${fam} (no output)`);
    if (f.hasDirective && f.state !== 'SCORED') work.steeredMissing.push(`${r.tag}/${fam} ${f.state}`);
  }
}
console.log(`\njudge-only work: ${work.judgeOnly.length} cells`);
console.log(`generation work: ${work.generate.length} cells`);
console.log(`directive tags not scored: ${work.steeredMissing.length}`);
for (const label of ['judgeOnly', 'generate', 'steeredMissing']) {
  if (!work[label].length) continue;
  console.log(`\n${label}:`);
  for (const w of work[label].slice(0, 40)) console.log('  ' + w);
  if (work[label].length > 40) console.log(`  … ${work[label].length - 40} more`);
}

if (WRITE) {
  const out = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');
  fs.writeFileSync(out, JSON.stringify({
    at: new Date().toISOString(),
    families: fams,
    targets: targets.length,
    scoredOnAll: bothScored,
    states: Object.fromEntries(fams.map(f => [f, stateCount(f)])),
    work,
    perTag: rows,
  }, null, 2) + '\n');
  console.log(`\nwritten: ${path.relative(ROOT, out)}`);
}
