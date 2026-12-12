#!/usr/bin/env node
/**
 * The v3 page: one self-contained HTML file, inline data, inline behaviour.
 *
 * It is a *view of the record*, not a second opinion. Every number comes from the verdict tree; every
 * language row carries the inputs that produced its colour, the rule that fired, and its certification.
 * Nothing here is pooled across instruments, and a mixed tree is refused rather than averaged.
 *
 * Phase 4a: colours are shown with `noise floor pending`, because one run of repeats is not a noise
 * estimate. `--noise-floor=known` is what a later stage would pass after the repeat analysis.
 *
 *   node eval/scripts/generate_dashboard_v3.js --run=regen-2026-12-01
 *   node eval/scripts/generate_dashboard_v3.js --verdicts=build/tmp/x --out=build/tmp/x.html --generated-at=0
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const judgeV3 = require('./lib/judge_v3');
const runState = require('./lib/run_state');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const arg = (name, dflt = null) => {
  const hit = args.find(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return dflt;
  const eq = hit.indexOf('=');
  return eq === -1 ? true : hit.slice(eq + 1);
};

const RUN = arg('run', 'regen-2026-12-01');
const VERDICTS = path.resolve(ROOT, arg('verdicts') || path.join('eval', 'runs', RUN, 'verdicts_v3'));
const TRANS = path.resolve(ROOT, arg('translations') || path.join('eval', 'runs', RUN, 'translations'));
const STATE_DIR = path.resolve(ROOT, arg('state') || path.join('eval', 'runs', RUN, 'judge_state'));
const THRESHOLDS_FILE = path.resolve(ROOT, arg('thresholds', 'eval/judge_v3_thresholds.json'));
const GOLD_DIR = path.resolve(ROOT, arg('gold-dir', 'eval/pilot/v3/gold'));
const OUT = path.resolve(ROOT, arg('out') || path.join('eval', 'reports', 'dashboard_v3.html'));
const FIXED_AT = arg('generated-at', null);
const NOISE = arg('noise-floor', 'pending');
if (typeof path.basename(OUT) !== 'string' || !OUT.endsWith('.html')) { console.error('--out must be an .html path'); process.exit(1); }

const THRESHOLDS = runState.readJson(THRESHOLDS_FILE);
if (!THRESHOLDS) { console.error(`no thresholds at ${THRESHOLDS_FILE}`); process.exit(1); }
const GENERATED_AT = FIXED_AT != null
  ? new Date(/^\d+$/.test(String(FIXED_AT)) ? Number(FIXED_AT) : String(FIXED_AT)).toISOString()
  : new Date().toISOString();
const ESC = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const sha = (v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');

// ---------------------------------------------------------------- read
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!e.name.startsWith('_')) walk(p, out); }
    else if (e.name.endsWith('.json')) out.push(p);
  }
  return out;
}
const readJson = (p) => runState.readJson(p);

const problems = [];
const cells = [];
const repeats = new Map();
const invalid = [];
for (const file of walk(VERDICTS)) {
  const rel = path.relative(VERDICTS, file).split(path.sep);
  if (rel.length < 2) continue;   // judge_manifest.json lives at the root, not in a family
  const family = rel[0];
  const base = rel[rel.length - 1].replace(/\.json$/, '');
  const v = readJson(file);
  if (!v) { problems.push(`${path.relative(ROOT, file)} unreadable`); continue; }
  if (base.includes('.r')) {
    const key = `${family}/${base.split('.r')[0]}`;
    if (!repeats.has(key)) repeats.set(key, []);
    repeats.get(key).push({ repeat: Number(base.split('.r')[1]), score: v.index ? v.index.score : null, veto: v.index ? v.index.veto : null, C: v.index ? v.index.C : null, U: v.index ? v.index.U : null });
    continue;
  }
  if (v.verdict_schema_version !== 3) problems.push(`${family}/${base} schema ${v.verdict_schema_version}`);
  if (!v.index) { problems.push(`${family}/${base} has no index`); continue; }
  const transFile = path.join(TRANS, family, `${base}.json`);
  const rows = Array.isArray(v.rows) ? v.rows : [];
  // Replay the stored row labels under today's thresholds so the page and the report cannot disagree
  // about what a veto means. The page says which thresholds produced the numbers it shows.
  const VETO_SHARE = Number.isFinite(THRESHOLDS.critical_veto_share) ? THRESHOLDS.critical_veto_share : 0;
  const idx = (v.status === 'scored' && rows.length && rows.length === (v.index.N || rows.length))
    ? judgeV3.indexOf(rows, v.index.N || rows.length, { minorCredit: Number.isFinite(THRESHOLDS.minor_credit) ? THRESHOLDS.minor_credit : 0.5, criticalVetoShare: VETO_SHARE })
    : v.index;
  const trans = fs.existsSync(transFile) ? (readJson(transFile) || []) : [];
  cells.push({
    family,
    tag: v.target_tag || base,
    status: v.status,
    score: idx.score,
    veto: Boolean(idx.veto),
    veto_source: idx.veto_source || null,
    N: idx.N || 44,
    ok: idx.ok, C: idx.C, M: idx.M, m: idx.m, U: idx.U,
    veto_share_threshold: idx.veto_share_threshold ?? 0,
    uncertain_share: idx.uncertain_share ?? (idx.U || 0) / (idx.N || 44),
    wrong_language_rows: v.wrong_language_rows || 0,
    abstain: Boolean(v.abstain),
    script_gate: v.script_gate || null,
    deterministic_findings: v.deterministic_findings || null,
    translation_sha256: v.translation_sha256 || null,
    instrument_sha256: v.instrument_sha256 || null,
    policy_sha256: v.policy_sha256 || null,
    prompt_version: v.prompt_version || null,
    judge_usage: v.judge_usage || null,
    repeats: [],
    rows: rows.map(r => ({
      r: r.r, v: r.v,
      codes: (r.codes || []).map(c => ({ code: c.code, evidence: c.evidence ?? null, source: c.source ?? null })),
      veto_source: r.veto_source || null,
      source: trans[r.r - 1] ? trans[r.r - 1].source_text : null,
      target: trans[r.r - 1] ? trans[r.r - 1].normalized_translation : null,
    })),
    // Writers store `language_rows`; the dashboard looked for `language_failure`/`wrong_language_ranges`,
    // which nothing writes, so every whole-cell failure page said "ranges not recorded". The last two
    // names stay as fallbacks for anything produced before this fix.
    language_ranges: v.status === 'language_failure' ? (v.language_rows || v.language_failure || v.wrong_language_ranges || null) : null,
  });
}
// Repeats are attached after the walk: a `.rN` file can be visited before or after its canonical cell.
for (const c of cells) c.repeats = repeats.get(`${c.family}/${c.tag}`) || [];

// Only repeats whose canonical cell exists are shown; an orphan repeat is a missing cell with history.
for (const key of repeats.keys()) {
  const [family, tag] = key.split('/');
  if (!cells.some(c => c.family === family && c.tag === tag)) cells.push({
    family, tag, status: 'orphan_repeat', score: null, veto: null, N: 0, rows: [], repeats: repeats.get(key), orphan: true,
  });
}

const instruments = new Set(cells.filter(c => !c.orphan && c.instrument_sha256).map(c => c.instrument_sha256));
if (instruments.size > 1) problems.push(`mixed instruments: ${[...instruments].join(', ')}`);

// Invalid records are a state, not a footnote: they are why a cell has no verdict.
for (const file of walk(path.join(VERDICTS, '_invalid'))) {
  const rec = readJson(file);
  const rel = path.relative(path.join(VERDICTS, '_invalid'), file).split(path.sep);
  if (rel[0] === '_archived') continue;
  invalid.push({
    family: rel[0], tag: rel[rel.length - 1].replace(/\.json$/, ''),
    attempts: rec ? rec.attempts : null, reason: rec ? rec.reason : null,
    lastAt: rec ? rec.lastAt : null, errors: rec && rec.errors ? rec.errors.slice(0, 3) : [],
  });
}

// Blocked cells live outside the verdict tree, with the pool that blocked them.
const blocked = [];
const stateFile = path.join(STATE_DIR, 'blocked.json');
if (fs.existsSync(stateFile)) {
  const st = readJson(stateFile) || {};
  for (const [key, value] of Object.entries(st.blocked || st)) blocked.push({ key, ...(typeof value === 'object' ? value : { state: value }) });
}

const expected = [];
if (fs.existsSync(TRANS)) {
  for (const family of fs.readdirSync(TRANS, { withFileTypes: true }).filter(e => e.isDirectory())) {
    for (const f of fs.readdirSync(path.join(TRANS, family.name)).filter(n => n.endsWith('.json'))) {
      expected.push(`${family.name}/${f.replace(/\.json$/, '')}`);
    }
  }
}
const judgedKeys = new Set(cells.filter(c => !c.orphan).map(c => `${c.family}/${c.tag}`));
const missing = expected.filter(k => !judgedKeys.has(k) && !invalid.some(i => `${i.family}/${i.tag}` === k));

// ---------------------------------------------------------------- decisions
const families = [...new Set(cells.filter(c => !c.orphan).map(c => c.family))].sort();
const tags = [...new Set(cells.filter(c => !c.orphan).map(c => c.tag))].sort();
function certFor(tag) {
  const p = path.join(GOLD_DIR, `${tag}.score.json`);
  if (fs.existsSync(p)) {
    const s = readJson(p) || {};
    return { tier: 'operator_validated', agreement: s.exact_agreement ?? null, rows: s.rows_labeled ?? null };
  }
  return { tier: 'none', agreement: null, rows: 0 };
}
const languages = tags.map(tag => {
  const mine = cells.filter(c => c.tag === tag && !c.orphan);
  const d = judgeV3.colourFor({
    cells: mine.map(c => ({ family: c.family, score: c.score, veto: c.veto, C: c.C, N: c.N, U: c.U, wrong_language_rows: c.wrong_language_rows, abstain: c.abstain })),
    thresholds: THRESHOLDS,
  });
  const veto_split = { judge: 0, deterministic: 0, both: 0 };
  for (const c of mine) if (c.veto) veto_split[c.veto_source] = (veto_split[c.veto_source] || 0) + 1;
  const pooled = mine.length ? mine.reduce((n, c) => n + c.ok, 0) / mine.reduce((n, c) => n + c.N, 0) || 1 : null;
  return {
    tag,
    colour: d.colour,
    reason: d.reason,
    noise_floor: NOISE,
    best_family: d.best ? d.best.family : null,
    families: d.families || [],
    cells_judged: mine.length,
    families_expected: families.length,
    missing_families: families.filter(f => !mine.some(c => c.family === f)),
    veto_split,
    pooled_ok_share: pooled,
    certification: certFor(tag),
    rule: d.colour === 'GREY' ? 'no eligible family / abstention'
      : d.colour === 'RED' ? 'every eligible family below red_score or above red_wrong_language'
        : d.colour === 'GREEN' ? 'chosen family >= green_score and veto-free >= green_veto_free'
          : 'chosen family passed RED but not GREEN',
    thresholds: THRESHOLDS,
  };
});

const familyStats = families.map(family => {
  const mine = cells.filter(c => c.family === family && !c.orphan);
  const sorted = mine.map(c => c.score).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length ? (sorted.length % 2 ? sorted[mid] : Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(4))) : null;
  const rows = mine.reduce((n, c) => n + c.N, 0);
  return {
    family,
    cells: mine.length,
    median,
    pooled_ok_share: rows ? mine.reduce((n, c) => n + c.ok, 0) / rows : null,
    veto_free: mine.length ? mine.filter(c => !c.veto).length / mine.length : null,
    wrong_language_share: rows ? mine.reduce((n, c) => n + c.wrong_language_rows, 0) / rows : null,
    uncertain_share: rows ? mine.reduce((n, c) => n + c.U, 0) / rows : null,
    languages: [...new Set(mine.map(c => c.tag))].length,
  };
});

if (problems.length) {
  console.error('refusing to build the page:');
  for (const p of problems.slice(0, 12)) console.error(`  - ${p}`);
  if (problems.length > 12) console.error(`  … ${problems.length - 12} more`);
  process.exit(1);
}

const payload = {
  meta: {
    run: RUN,
    generated_at: GENERATED_AT,
    instrument_sha256: instruments.size === 1 ? [...instruments][0] : null,
    policy_sha256: cells.find(c => c.policy_sha256) ? cells.find(c => c.policy_sha256).policy_sha256 : null,
    prompt_version: cells.find(c => c.prompt_version) ? cells.find(c => c.prompt_version).prompt_version : null,
    thresholds: THRESHOLDS,
    thresholds_sha256: sha(THRESHOLDS),
    sampling: { temperature: null, uncontrolled: true },
    noise_floor: NOISE,
    judge_derived: 'The index is a judge-derived usability index, not a measurement. A colour describes the evaluated families on the judged cells of this run.',
    verdicts_tree: path.relative(ROOT, VERDICTS),
  },
  coverage: {
    expected: expected.length,
    judged: judgedKeys.size,
    invalid: invalid.length,
    missing: missing.length,
    blocked: blocked.length,
    missing_cells: missing.slice(0, 200),
    invalid_cells: invalid,
    blocked_cells: blocked.slice(0, 200),
  },
  languages,
  families: familyStats,
  cells: cells.sort((a, b) => a.tag.localeCompare(b.tag) || a.family.localeCompare(b.family)),
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const json = JSON.stringify(payload, null, 2);
fs.writeFileSync(OUT.replace(/\.html$/, '_data.json'), json + '\n');

// `</script>` inside a translation must not close the data block.
const embedded = json.replace(/<\//g, '<\\/');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>LocalizePipe v3 — ${ESC(RUN)}</title>
<style>
  :root { --bg:#111418; --panel:#1a1f26; --line:#2b323c; --ink:#dde3ea; --dim:#8c98a6; --green:#37b26b; --amber:#d9a038; --red:#d8554f; --grey:#6b7280; }
  * { box-sizing:border-box; } body { margin:0; background:var(--bg); color:var(--ink); font:14px/1.45 ui-sans-serif,system-ui,Segoe UI,sans-serif; }
  header { padding:18px 22px; border-bottom:1px solid var(--line); background:var(--panel); }
  h1 { font-size:17px; margin:0 0 6px; } h2 { font-size:14px; margin:22px 0 8px; color:var(--dim); text-transform:uppercase; letter-spacing:.06em; }
  main { padding:0 22px 40px; } .badges { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
  .badge { border:1px solid var(--line); border-radius:999px; padding:2px 9px; font-size:11.5px; color:var(--dim); }
  .badge b { color:var(--ink); font-weight:600; }
  .warn { border-color:#7a5a1a; color:#e8c07a; }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th,td { text-align:left; padding:6px 8px; border-bottom:1px solid var(--line); vertical-align:top; }
  th { color:var(--dim); font-weight:600; font-size:11px; text-transform:uppercase; letter-spacing:.05em; }
  tr:hover td { background:#171c23; }
  .swatch { display:inline-block; width:9px; height:9px; border-radius:2px; margin-right:6px; }
  .GREEN { background:var(--green); } .AMBER { background:var(--amber); } .RED { background:var(--red); } .GREY { background:var(--grey); }
  .num { font-variant-numeric:tabular-nums; }
  input[type=search] { background:#0d1014; border:1px solid var(--line); color:var(--ink); border-radius:6px; padding:6px 9px; width:260px; }
  .bar { display:flex; gap:10px; align-items:center; margin:14px 0; flex-wrap:wrap; }
  details { border:1px solid var(--line); border-radius:6px; margin:6px 0; background:var(--panel); }
  summary { cursor:pointer; padding:7px 10px; font-size:12.5px; }
  .rows { padding:0 10px 10px; } .row { border-top:1px solid var(--line); padding:6px 0; font-size:12px; }
  .row .k { color:var(--dim); } .crit { color:var(--red); } .note { color:var(--dim); font-size:11.5px; }
  code { background:#0d1014; padding:1px 4px; border-radius:3px; font-size:11.5px; }
</style></head><body>
<header>
  <h1>LocalizePipe — judge v3 · ${ESC(RUN)}</h1>
  <div class="badges" id="badges"></div>
</header>
<main>
  <h2>Coverage</h2><div id="coverage"></div>
  <h2>Languages</h2>
  <div class="bar"><input type="search" id="q" placeholder="filter languages or families…"><span class="note" id="count"></span></div>
  <table><thead><tr><th>lang</th><th>colour</th><th>why</th><th>cells</th><th>veto j/d/b</th><th>certification</th></tr></thead><tbody id="langs"></tbody></table>
  <h2>Families</h2>
  <table><thead><tr><th>family</th><th>cells</th><th>median</th><th>pooled ok</th><th>veto-free</th><th>wrong lang</th><th>uncertain</th></tr></thead><tbody id="fams"></tbody></table>
  <h2>Cells</h2>
  <div class="bar"><input type="search" id="cq" placeholder="filter cells by tag or family…"><span class="note" id="ccount"></span></div>
  <div id="cells"></div>
</main>
<script id="data" type="application/json">${embedded}</script>
<script>
(function () {
  var D = JSON.parse(document.getElementById('data').textContent);
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); };
  var pct = function (x) { return x == null ? '—' : (x * 100).toFixed(0) + '%'; };
  var m = D.meta;
  document.getElementById('badges').innerHTML = [
    ['run', m.run], ['instrument', (m.instrument_sha256 || 'mixed').slice(0, 12)],
    ['policy', (m.policy_sha256 || '—').slice(0, 10)], ['prompt', m.prompt_version || '—'],
    ['thresholds', 'v' + m.thresholds.version + ' (' + m.thresholds.status + ')'],
    ['veto', 'critical ≥ ' + (100 * (m.thresholds.critical_veto_share || 0)).toFixed(0) + '% of rows'],
    ['sampling', 'temperature uncontrolled']
  ].map(function (b) { return '<span class="badge">' + b[0] + ' <b>' + esc(b[1]) + '</b></span>'; }).join('')
    + '<span class="badge warn">noise floor: ' + esc(m.noise_floor) + '</span>'
    + '<span class="badge warn">judge-derived index, not a measurement</span>';

  var c = D.coverage;
  document.getElementById('coverage').innerHTML = '<table><tbody>'
    + [['expected cells', c.expected], ['judged', c.judged], ['invalid', c.invalid], ['missing', c.missing], ['blocked', c.blocked]]
      .map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td class="num">' + esc(r[1]) + '</td></tr>'; }).join('')
    + '</tbody></table>'
    + (c.invalid_cells.length ? '<p class="note">invalid: ' + c.invalid_cells.map(function (i) { return esc(i.family + '/' + i.tag) + ' (attempts ' + esc(i.attempts) + ')'; }).join(', ') + '</p>' : '')
    + (c.blocked_cells.length ? '<p class="note">blocked: ' + c.blocked_cells.map(function (b) { return esc(b.key || b.family + '/' + b.tag) + ' (' + esc(b.state || b.kind || '') + ')'; }).join(', ') + '</p>' : '');

  function renderLanguages(q) {
    var rows = D.languages.filter(function (l) {
      if (!q) return true;
      var hay = (l.tag + ' ' + l.families.map(function (f) { return f.family; }).join(' ')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    document.getElementById('langs').innerHTML = rows.map(function (l) {
      return '<tr><td><b>' + esc(l.tag) + '</b></td>'
        + '<td><span class="swatch ' + esc(l.colour) + '"></span>' + esc(l.colour) + '</td>'
        + '<td>' + esc(l.reason) + '</td>'
        + '<td class="num">' + esc(l.cells_judged) + '/' + esc(l.families_expected) + '</td>'
        + '<td class="num">' + esc(l.veto_split.judge) + '/' + esc(l.veto_split.deterministic) + '/' + esc(l.veto_split.both) + '</td>'
        + '<td>' + esc(l.certification.tier) + (l.certification.rows ? ' (' + esc(l.certification.rows) + ' rows)' : '') + '</td></tr>';
    }).join('');
    document.getElementById('count').textContent = rows.length + ' of ' + D.languages.length + ' languages';
  }
  document.getElementById('q').addEventListener('input', function (e) { renderLanguages(e.target.value.trim().toLowerCase()); });
  renderLanguages('');

  document.getElementById('fams').innerHTML = D.families.map(function (f) {
    return '<tr><td>' + esc(f.family) + '</td><td class="num">' + esc(f.cells) + '</td><td class="num">' + esc(f.median) + '</td>'
      + '<td class="num">' + pct(f.pooled_ok_share) + '</td><td class="num">' + pct(f.veto_free) + '</td>'
      + '<td class="num">' + pct(f.wrong_language_share) + '</td><td class="num">' + pct(f.uncertain_share) + '</td></tr>';
  }).join('');

  function renderCells(q) {
    var rows = D.cells.filter(function (c) {
      if (!q) return true;
      return (c.tag + ' ' + c.family).toLowerCase().indexOf(q) !== -1;
    });
    document.getElementById('cells').innerHTML = rows.map(function (c, i) {
      if (c.orphan) return '<details><summary>' + esc(c.family + '/' + c.tag) + ' — orphan repeat, no canonical verdict</summary></details>';
      var head = esc(c.family + '/' + c.tag) + ' · ' + esc(c.status) + ' · index ' + esc(c.score)
        + (c.veto ? ' · <span class="crit">veto ' + esc(c.veto_source || '') + '</span>' : '')
        + ' · C' + esc(c.C) + ' M' + esc(c.M) + ' m' + esc(c.m) + ' U' + esc(c.U) + '/' + esc(c.N);
      var body = '';
      if (c.status === 'language_failure') {
        body += '<div class="row"><span class="k">whole-cell answer:</span> no per-row records. '
          + (c.language_ranges ? 'ranges ' + esc(JSON.stringify(c.language_ranges)) : 'ranges not recorded')
          + ' · wrong language rows ' + esc(c.wrong_language_rows) + '/' + esc(c.N) + '</div>';
      }
      body += c.rows.map(function (r) {
        var codes = r.codes.length ? r.codes.map(function (x) { return esc(x.code) + (x.evidence ? ' <code>' + esc(x.evidence) + '</code>' : ''); }).join(', ') : 'ok';
        return '<div class="row"><span class="k">row ' + esc(r.r) + '</span> · ' + esc(r.v) + ' · ' + codes
          + '<div class="k">src ' + esc(r.source) + '</div><div>tgt ' + esc(r.target) + '</div></div>';
      }).join('');
      if (c.repeats && c.repeats.length) body += '<div class="row"><span class="k">repeats:</span> ' + c.repeats.map(function (r) { return 'r' + esc(r.repeat) + '=' + esc(r.score) + (r.veto ? ' veto' : ''); }).join(', ') + '</div>';
      if (c.judge_usage) body += '<div class="row"><span class="k">usage:</span> ' + esc(JSON.stringify(c.judge_usage)) + '</div>';
      return '<details><summary>' + head + '</summary><div class="rows">' + body + '</div></details>';
    }).join('');
    document.getElementById('ccount').textContent = rows.length + ' of ' + D.cells.length + ' cells';
  }
  document.getElementById('cq').addEventListener('input', function (e) { renderCells(e.target.value.trim().toLowerCase()); });
  renderCells('');
})();
</script>
</body></html>
`;
fs.writeFileSync(OUT, html);
console.log(`${path.relative(ROOT, OUT)}  ${cells.length} cell(s), ${languages.length} language(s), ${families.length} family(ies)`);
console.log(`${path.relative(ROOT, OUT.replace(/\.html$/, '_data.json'))}  coverage expected ${expected.length}, judged ${judgedKeys.size}, invalid ${invalid.length}, missing ${missing.length}, blocked ${blocked.length}`);
