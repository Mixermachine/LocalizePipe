#!/usr/bin/env node
'use strict';
/**
 * diff_tier_mappings.js — show, per language, what each v3 -> tier mapping would do to the shipped table.
 *
 * The plan's decision D is "build both and look before choosing". The SCORE is not the only degree of freedom: the
 * knockout dominates the outcome. v3's own veto is `any critical row` (veto_share_threshold 0), which is a far
 * stricter gate than v2's `script >= 9.0 && ph >= 7.0`; applying it as-is would trivially NOT_RECOMMEND everything.
 * So four variants are reported, and none is recommended here:
 *
 *   naive    × veto=any    naive    × veto=language-failure-only
 *   quantile × veto=any    quantile × veto=language-failure-only
 *
 * Representative selection is STRICT (plan section E): the current directive's translation on the shipping model where
 * a directive hash is recorded; otherwise the freshest canonical scored verdict, and the cell is flagged as
 * provenance-unverified so the count it contributes can be seen rather than assumed.
 *
 * Usage: node eval/scripts/diff_tier_mappings.js [--write]
 */
const fs = require('fs');
const path = require('path');
const { deriveTierFromHarmRate, TIER_RANK } = require('./lib/tier_rule');
const { quantities } = require('./lib/v3_tier');
const { loadLadder } = require('./lib/severity_rank');

const ROOT = path.resolve(__dirname, '..', '..');
const WRITE = process.argv.includes('--write');
const CANON = 'ec907e04beca07b5';
const FAMILIES = ['translategemma-12b', 'index-translate-9b'];
const crypto = require('crypto');

const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json'), 'utf8'));
const directives = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json'), 'utf8'));
const ladder = loadLadder(path.join(ROOT, 'eval', 'steering', 'severity_ladder.json'));
const curHash = {};
for (const [t, v] of Object.entries(directives)) {
  curHash[t] = crypto.createHash('sha256').update(typeof v === 'string' ? v : (v.text || v.instruction || ''), 'utf8').digest('hex');
}

// Collect canonical candidates per cell, keeping what strict selection needs.
const cand = new Map();
for (const run of fs.readdirSync(path.join(ROOT, 'eval', 'runs'))) {
  const v3 = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3');
  if (!fs.existsSync(v3)) continue;
  for (const fam of FAMILIES) {
    const d = path.join(v3, fam);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (!f.endsWith('.json')) continue;
      let v; try { v = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
      if (String(v.instrument_sha256 || '') !== CANON) continue;
      if (v.status !== 'scored' && v.status !== 'language_failure') continue;
      const tag = f.replace(/\.json$/, '');
      const metaPath = path.join(ROOT, 'eval', 'runs', run, 'meta', fam, `${tag}.json`);
      let dir = null;
      if (fs.existsSync(metaPath)) { try { const m = JSON.parse(fs.readFileSync(metaPath, 'utf8')); dir = m.directive_sha256 || m.directiveSha256 || null; } catch { /* unrecorded */ } }
      const k = `${tag}|${fam}`;
      (cand.get(k) || cand.set(k, []).get(k)).push({ run, v, directive: dir, stamp: String(v.timestamp || '') });
    }
  }
}

function pick(tag, fam) {
  const list = (cand.get(`${tag}|${fam}`) || []).slice();
  if (!list.length) return null;
  const want = curHash[tag];
  const current = list.filter(x => x.directive && want && x.directive === want);
  const pool = current.length ? current : list;
  pool.sort((a, b) => String(b.stamp).localeCompare(String(a.stamp)));
  return { chosen: pool[0], provenanceVerified: Boolean(pool[0].directive) };
}

// The 2026-12-13 operator decision retired the 0-10 score and the any-critical veto: one rule remains,
// harmRate (lower is better) with language-failure only as the knockout. The old four-way listing was the
// pre-decision comparison (see eval/reports/tier_mapping_diff_2026-12-13.md for its recorded output).
const VARIANTS = [
  { key: 'harmRate/langOnly' },
];

const rows = [];
const unverified = [];
for (const tag of Object.keys(ds.languages).sort()) {
  if (ds.languages[tag].isSource) continue;
  const rec = { tag, families: {} };
  for (const fam of FAMILIES) {
    const currentCell = (ds.languages[tag].cells || {})[fam] && ds.languages[tag].cells[fam].selected;
    const currentTier = currentCell ? currentCell.derivedTier : null;
    const hit = pick(tag, fam);
    if (!hit) { rec.families[fam] = { currentTier, v3: null }; continue; }
    if (!hit.provenanceVerified) unverified.push(`${tag}/${fam}`);
    const variants = {};
    for (const V of VARIANTS) {
      const q = quantities(hit.chosen.v, ladder);
      variants[V.key] = {
        harmRate: Math.round(q.harmRate * 10000) / 10000,
        script: Math.round(q.script_fidelity * 100) / 100,
        ph: Math.round(q.placeholder_markup_integrity * 100) / 100,
        tier: deriveTierFromHarmRate(q.harmRate, { script_fidelity: q.script_fidelity, placeholder_markup_integrity: q.placeholder_markup_integrity }, q.knockout),
      };
    }
    rec.families[fam] = { currentTier, run: hit.chosen.run, variants };
  }
  rows.push(rec);
}

// Per-variant change counts, by family, and language-level best-of-two.
function summarise(V) {
  const out = { families: {}, languages: {} };
  for (const fam of FAMILIES) {
    const c = { up: [], down: [], same: [], noV3: [] };
    for (const r of rows) {
      const f = r.families[fam];
      if (!f || !f.variants) { c.noV3.push(r.tag); continue; }
      const now = f.currentTier || 'NOT_EVALUATED';
      const next = f.variants[V].tier;
      const d = (TIER_RANK[next] || 0) - (TIER_RANK[now] || 0);
      if (d > 0) c.up.push(r.tag); else if (d < 0) c.down.push(r.tag); else c.same.push(r.tag);
    }
    out.families[fam] = c;
  }
  // language level: best of the small families, mirroring how the mode chooses
  const c = { up: [], down: [], same: [], noV3: [] };
  for (const r of rows) {
    // Current baseline must come from the CURRENT tier, never from the variant. An earlier version closed over V
    // here and compared the variant against itself, which reported every language as unchanged.
    let nowBest = null;
    for (const fam of FAMILIES) {
      const f = r.families[fam];
      const rank = TIER_RANK[f ? f.currentTier : null];
      if (rank === undefined) continue;
      if (nowBest === null || rank > nowBest) nowBest = rank;
    }
    let nextBest = null;
    for (const fam of FAMILIES) {
      const f = r.families[fam];
      if (!f || !f.variants) continue;
      const rank = TIER_RANK[f.variants[V].tier];
      if (nextBest === null || rank > nextBest) nextBest = rank;
    }
    if (nextBest === null) { c.noV3.push(r.tag); continue; }
    const d = nextBest - (nowBest === null ? 0 : nowBest);
    if (d > 0) c.up.push(r.tag); else if (d < 0) c.down.push(r.tag); else c.same.push(r.tag);
  }
  out.languages = c;
  return out;
}

const summary = {};
for (const V of VARIANTS) summary[V.key] = summarise(V.key);

const fmt = list => (list.length ? list.join(' ') : '—');
let md = `# v3 → tier mappings, side by side (${new Date().toISOString().slice(0, 10)})\n\n`;
md += `Canonical instrument \`${CANON}\`. ${rows.length} non-source languages, families ${FAMILIES.join(' + ')}.\n`;
md += `Representative selection: strict (current directive on the shipping model where a hash is recorded).\n`;
md += `${unverified.length} cell(s) rest on a verdict with no recorded directive hash and are counted, but flagged.\n\n`;
md += '## Language level (best of the two small families)\n\n| variant | up | down | unchanged | no v3 evidence |\n|---|---|---|---|---|\n';
for (const V of VARIANTS) {
  const s = summary[V.key].languages;
  md += `| ${V.key} | ${s.up.length} | ${s.down.length} | ${s.same.length} | ${s.noV3.length} |\n`;
}
md += '\n## Named changes per variant\n\n';
for (const V of VARIANTS) {
  const s = summary[V.key].languages;
  md += `### ${V.key}\n\n- **up** (${s.up.length}): ${fmt(s.up)}\n- **down** (${s.down.length}): ${fmt(s.down)}\n- no v3 evidence (${s.noV3.length}): ${fmt(s.noV3.slice(0, 60))}\n\n`;
}
md += '## Per family\n\n';
for (const fam of FAMILIES) {
  md += `### ${fam}\n\n| variant | up | down | unchanged |\n|---|---|---|---|\n`;
  for (const V of VARIANTS) {
    const s = summary[V.key].families[fam];
    md += `| ${V.key} | ${s.up.length} | ${s.down.length} | ${s.same.length} |\n`;
  }
  md += '\n';
}

console.log(md.split('## Named changes')[0]);
if (WRITE) {
  const outMd = path.join(ROOT, 'eval', 'reports', 'tier_mapping_diff_2026-12-13.md');
  fs.writeFileSync(outMd, md);
  const outJson = path.join(ROOT, 'eval', 'reports', 'tier_mapping_diff_2026-12-13.json');
  fs.writeFileSync(outJson, JSON.stringify({ instrument: CANON, unverifiedCells: unverified, summary, rows }, null, 2) + '\n');
  console.log(`\nwritten: ${path.relative(ROOT, outMd)} and the JSON beside it`);
}
