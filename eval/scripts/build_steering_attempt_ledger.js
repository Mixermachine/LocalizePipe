#!/usr/bin/env node
'use strict';
/**
 * build_steering_attempt_ledger.js — the frozen steering attempt ledger for the judgement-gap plan.
 *
 * Scans:
 *   - eval/steering/arms_*.json and the candidate pools
 *   - eval/runs/steering-* verdicts_v3 (meta from peer dir first, then own dir, per exporter rule)
 *   - legacy verdict roots eval/{absteer,elevation,elevated,remediated,salvage}_verdicts (+ translations)
 *
 * Attempt rules (from eval/plans/2026-12-16-steering-judgement-gap.md):
 *   - one attempt = one candidate directive text with a valid judge verdict on (tag, family)
 *   - dedupe by (tag, family, directive_sha256) where a directive sha is available
 *   - legacy verdicts without a stored directive text count one per candidate arm / translation file
 *   - baseline, shipped-directive and control arms are recorded but never counted as attempts
 *   - a mechanical/invalid verdict file does not consume an attempt
 *   - properCanonical = -opt expected model tag, prompt v5, temperature 0, canonical instrument/reviewer/medium
 *
 * Writes eval/steering/steering_attempt_ledger.json and its .sha256 sidecar.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const RUNS = path.join(ROOT, 'eval', 'runs');
const DATASET_PATH = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const LADDER_PATH = path.join(ROOT, 'eval', 'steering', 'severity_ladder.json');
const INSTRUMENT_DECL = path.join(ROOT, 'eval', 'judge_instrument_declaration.json');
const CUSTOM_INSTRUCTIONS_PATH = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const OUT_PATH = path.join(ROOT, 'eval', 'steering', 'steering_attempt_ledger.json');
const SIDECAR_PATH = OUT_PATH + '.sha256';

const INSTRUMENT = 'ec907e04beca07b5';
const REVIEWER = 'openai/gpt-6.2-sol';
const THINKING = 'medium';
const PROMPT_VERSION = 'v5-raw-delivery-and-named-language';
const SMALL_FAMILIES = ['index-translate-9b', 'translategemma-12b'];
const ALL_FAMILIES = ['index-translate-9b', 'translategemma-12b', 'translategemma-27b', 'index-translate-35b'];
const EXPECTED_MODEL = {
  'index-translate-9b': 'index-translate:9b-opt',
  'translategemma-12b': 'translategemma:12b-opt',
  'translategemma-27b': 'translategemma:27b',
  'index-translate-35b': 'index-translate:35b-opt',
};
const BASELINE_AXES = new Set(['baseline', 'baseline-none', 'shipped-directive']);
// Settlement / measurement-only trees are scanned for baseline provenance, never counted as candidate attempts.
const SETTLEMENT_PREFIXES = ['sweep-1', 'settle-1', 's3gap', 'planC', 'planD', 'msbase2', 'fx', '__empty', 'regen', 'arm-t01'];
const LEGACY_ROOTS = ['absteer', 'elevation', 'elevated', 'remediated', 'salvage', 'steered', 'steered_archive', 'iterations', 'smoke', 'remediated_backup'];
const DATASET_LANGUAGES = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8')).languages;

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const shaText = s => sha256(Buffer.from(String(s == null ? '' : s), 'utf8'));
const SHA_EMPTY = shaText('');
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const listDir = p => { try { return fs.readdirSync(p).sort(); } catch { return []; } };

const { loadLadder } = require('./lib/severity_rank');
const { quantities: v3Quantities } = require('./lib/v3_tier');
const ladder = loadLadder(LADDER_PATH);

function quantitiesSafe(v) {
  try { return v3Quantities(v, ladder); } catch { return null; }
}

function parseRoundArm(runDirName) {
  // Fallback only for rows without meta; meta is authoritative when present.
  const run = runDirName.replace(/^steering-/, '');
  const parts = run.split('-');
  const arm = parts.length > 1 ? parts[parts.length - 1] : null;
  const round = parts[0] || null;
  return { round, arm };
}

function modernRowForVerdict(runDirName, family, tag, verdictPath) {
  const run = runDirName.replace(/^steering-/, '');
  let verdict; let verdictParseError = null;
  try { verdict = readJson(verdictPath); } catch (e) { verdictParseError = String(e.message || e); }

  // Meta lookup: peer dir <run-without-steering>/meta first, then own <runDir>/meta (exporter rule).
  const peerMetaPath = path.join(RUNS, run, 'meta', family, `${tag}.json`);
  const ownMetaPath = path.join(RUNS, runDirName, 'meta', family, `${tag}.json`);
  let meta = null; let metaSource = null; let metaMismatch = null;
  if (isFile(peerMetaPath)) {
    try { meta = readJson(peerMetaPath); metaSource = 'peer'; } catch { meta = null; }
  }
  if (isFile(ownMetaPath)) {
    try {
      const own = readJson(ownMetaPath);
      if (meta) {
        const fields = ['model', 'axis', 'directive_sha256', 'directiveSha256', 'round', 'arm', 'promptVersion'];
        const diff = fields.filter(f => String(meta[f] ?? '') !== String(own[f] ?? ''));
        if (diff.length) metaMismatch = { fields: diff, peer: Object.fromEntries(fields.map(f => [f, meta[f] ?? null])), own: Object.fromEntries(fields.map(f => [f, own[f] ?? null])) };
      } else { meta = own; metaSource = 'own'; }
    } catch { /* unreadable own meta is recorded as missing meta below if meta stays null */ }
  }
  const settlement = SETTLEMENT_PREFIXES.some(p => run.startsWith(p));
  const parsedRA = parseRoundArm(runDirName);
  const round = meta && meta.round ? String(meta.round) : parsedRA.round;
  const arm = meta && meta.arm ? String(meta.arm) : parsedRA.arm;
  const axis = meta ? (meta.axis == null ? null : String(meta.axis)) : null;
  const model = meta ? (meta.model || null) : null;
  const promptVersion = meta ? (meta.promptVersion || null) : null;
  const options = meta && meta.options ? meta.options : null;
  const directiveSha = meta ? (meta.directive_sha256 || meta.directiveSha256 || meta.directiveSha || null) : null;

  let v = null;
  if (verdict && typeof verdict === 'object') {
    const status = verdict.status || null;
    const validStatus = status === 'scored' || status === 'language_failure';
    const q = validStatus ? quantitiesSafe(verdict) : null;
    v = {
      valid: Boolean(validStatus && q),
      status,
      instrument: verdict.instrument_sha256 || null,
      policy: verdict.policy_sha256 || null,
      reviewer: verdict.reviewer_model || null,
      thinking: verdict.reviewer_thinking || null,
      schema: Number(verdict.verdict_schema_version || 0),
      translationSha: verdict.translation_sha256 || null,
      harm: q ? q.harm : null,
      harmRate: q ? q.harmRate : null,
      tier: q ? q.tier : null,
      script_fidelity: q ? q.script_fidelity : null,
      placeholder_markup_integrity: q ? q.placeholder_markup_integrity : null,
      knockout: q ? q.knockout : null,
    };
    if (verdictParseError) v.parseError = verdictParseError;
  }

  let role = 'unknown'; let excludedReason = null;
  if (settlement) { role = axis && BASELINE_AXES.has(axis) ? 'baseline' : (axis === 'shipped-directive' ? 'baseline' : (axis ? 'candidate' : 'unknown')); excludedReason = 'settlement-or-measurement-tree'; }
  else if (!meta) { role = 'unknown'; excludedReason = 'missing-meta'; }
  else if (axis && BASELINE_AXES.has(axis)) { role = 'baseline'; excludedReason = `axis:${axis}`; }
  else if (!axis) { role = 'unknown'; excludedReason = 'missing-axis'; }
  else if (axis === 'control-paraphrase' || /^control/.test(axis) || arm === 'C0') { role = 'control'; excludedReason = `axis:${axis}`; }
  else role = 'candidate';

  const hasText = Boolean(directiveSha && directiveSha !== SHA_EMPTY);
  if (role === 'candidate' && !excludedReason && !hasText) { excludedReason = 'no-directive-sha'; role = 'unknown'; }
  if (role === 'candidate' && !excludedReason && !(v && v.valid)) excludedReason = verdictParseError ? 'verdict-parse-error' : 'invalid-verdict';

  const countedForCap = role === 'candidate' && !excludedReason && !settlement && Boolean(v && v.valid) && hasText;
  const properCanonical = Boolean(
    countedForCap && SMALL_FAMILIES.includes(family) && EXPECTED_MODEL[family] === model
    && promptVersion === PROMPT_VERSION && options && Number(options.temperature) === 0
    && v && v.valid && v.instrument === INSTRUMENT && v.reviewer === REVIEWER && v.thinking === THINKING
    && v.schema === 3 && v.translationSha && String(v.translationSha).length === 64
  );

  const row = {
    stream: settlement ? 'settlement-baseline' : 'trial',
    source: 'steering-v3',
    runDir: runDirName,
    round,
    arm,
    family,
    tag,
    role,
    axis,
    model,
    promptVersion,
    options,
    directiveSha,
    metaSource,
    metaMismatch,
    verdict: v || { valid: false, status: null, parseError: verdictParseError },
    countedForCap,
    properCanonical,
    excludedReason: countedForCap ? null : excludedReason,
    attemptKey: null,
  };
  if (countedForCap) row.attemptKey = row.directiveSha ? `sha:${tag}|${family}|${row.directiveSha}` : `file:${runDirName}|${family}|${tag}`;
  return row;
}

function legacyTranslationText(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  for (const k of ['steering', 'instruction', 'directive', 'text']) {
    if (typeof doc[k] === 'string' && doc[k].trim()) return doc[k];
  }
  return null;
}

function shippedDirectiveOf(tag) {
  const lang = DATASET_LANGUAGES && DATASET_LANGUAGES[tag];
  let raw = lang && lang.suppliedDirective;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (raw && typeof raw === 'object') {
    const t = raw.instruction || raw.steering || raw.text || '';
    if (typeof t === 'string' && t.trim()) return t.trim();
  }
  let custom = null;
  try { custom = JSON.parse(fs.readFileSync(CUSTOM_INSTRUCTIONS_PATH, 'utf8')); } catch { custom = null; }
  const c = custom && custom[tag];
  if (typeof c === 'string' && c.trim()) return c.trim();
  if (c && typeof c === 'object') {
    const t = c.instruction || c.steering || c.text || '';
    if (typeof t === 'string' && t.trim()) return t.trim();
  }
  return null;
}

function verdictValid(doc) {
  if (!doc || typeof doc !== 'object') return false;
  return Number.isFinite(doc.overall_score) || Number.isFinite(doc.pure_linguistic_score);
}

function verdictLegacyView(doc, parseError) {
  const score = doc && typeof doc.overall_score === 'number' ? doc.overall_score : (doc && typeof doc.pure_linguistic_score === 'number' ? doc.pure_linguistic_score : null);
  const valid = verdictValid(doc);
  return {
    valid,
    status: valid ? `legacy:${doc.tier || 'scored'}` : null,
    instrument: null,
    policy: null,
    reviewer: (doc && doc.reviewer_model) || null,
    thinking: null,
    schema: null,
    translationSha: null,
    overallScore: score,
    tier: (doc && doc.tier) || null,
    knockout: Boolean(doc && doc.knockout_triggered),
    script_fidelity: (doc && doc.scores && typeof doc.scores.script_fidelity === 'number') ? doc.scores.script_fidelity : null,
    placeholder_markup_integrity: (doc && doc.scores && typeof doc.scores.placeholder_markup_integrity === 'number') ? doc.scores.placeholder_markup_integrity : null,
    parseError: parseError || undefined,
  };
}

function legacyRow(root, { tag, family, text, verdictDoc, verdictParseError, arm = null, model = null, forcedExcluded = null, note = null, noTextCandidate = false, sourcePath = null }) {
  const trimmed = (typeof text === 'string' && text.trim()) ? text.trim() : null;
  const shipped = shippedDirectiveOf(tag);
  const eqBaseline = Boolean(trimmed && shipped && trimmed === shipped);
  const directiveSha = trimmed ? shaText(trimmed) : null;
  const v = verdictLegacyView(verdictDoc, verdictParseError);
  let role = 'candidate'; let excludedReason = null;
  if (forcedExcluded) {
    role = 'ignored'; excludedReason = forcedExcluded;
  } else if (trimmed === null && !noTextCandidate) {
    role = 'ignored'; excludedReason = 'no-directive-text';
  } else if (eqBaseline) {
    role = 'baseline'; excludedReason = 'equals-shipped-directive';
  } else if (!v.valid) {
    role = 'candidate'; excludedReason = verdictParseError ? 'verdict-parse-error' : 'no-valid-verdict';
  }
  const countedForCap = Boolean(role === 'candidate' && !excludedReason && v.valid && (directiveSha || noTextCandidate));
  const attemptKey = countedForCap
    ? (directiveSha ? `sha:${tag}|${family}|${directiveSha}` : `legacy:${root}:${arm || 'B'}:${family}|${tag}`)
    : null;
  return {
    stream: 'legacy',
    source: `legacy:${root}`,
    runDir: null,
    round: `legacy:${root}`,
    arm: arm || null,
    family,
    tag,
    role,
    axis: null,
    model: model || (verdictDoc && (verdictDoc.eval_model || verdictDoc.eval_model_slug)) || null,
    promptVersion: null,
    options: null,
    directiveSha: directiveSha || null,
    metaSource: null,
    metaMismatch: null,
    verdict: v,
    countedForCap,
    properCanonical: false,
    excludedReason: countedForCap ? null : excludedReason,
    attemptKey,
    legacyNote: note || undefined,
    sourcePath: sourcePath || undefined,
  };
}

function sameVerdictCore(a, b) {
  if (!a || !b) return false;
  if (Number(a.overall_score) !== Number(b.overall_score)) return false;
  if ((a.tier || '') !== (b.tier || '')) return false;
  if (JSON.stringify(a.scores || {}) !== JSON.stringify(b.scores || {})) return false;
  return true;
}

function parseJsonSafe(p) {
  if (!isFile(p)) return { doc: null, error: null };
  try { return { doc: readJson(p), error: null }; }
  catch (e) { return { doc: null, error: String(e.message || e) }; }
}

function legacyRows() {
  const rows = [];
  const poolTexts = [];
  const addPoolText = (root, tag, family, text) => {
    if (tag === 'en') return;
    const t = (typeof text === 'string' && text.trim()) ? text.trim() : null;
    if (!t) return;
    const shipped = shippedDirectiveOf(tag);
    if (shipped && t === shipped) return;
    poolTexts.push({ source: `legacy:${root}`, tag, family, directiveSha: shaText(t), words: t.split(/\s+/).filter(Boolean).length, text: t });
  };

  const textRoots = [
    { root: 'elevation', td: 'eval/elevation_translations', vd: 'eval/elevation_verdicts' },
    { root: 'elevated', td: 'eval/elevated_translations', vd: 'eval/elevated_verdicts' },
    { root: 'remediated', td: 'eval/remediated_translations', vd: 'eval/remediated_verdicts' },
    { root: 'salvage', td: 'eval/salvage_translations', vd: 'eval/salvage_verdicts' },
    { root: 'steered', td: 'eval/steered_translations', vd: 'eval/steered_verdicts' },
    { root: 'steered_archive', td: 'eval/steered_translations_25_archive', vd: 'eval/steered_verdicts_25_archive' },
  ];

  for (const cfg of textRoots) {
    const td = path.join(ROOT, cfg.td);
    const vd = path.join(ROOT, cfg.vd);
    if (!isDir(td)) continue;
    for (const fam of listDir(td)) {
      const fd = path.join(td, fam);
      if (!isDir(fd) || !ALL_FAMILIES.includes(fam)) continue;
      for (const f of listDir(fd)) {
        if (!f.endsWith('.json')) continue;
        const tag = f.replace(/\.json$/, '');
        const fp = path.join(fd, f);
        const trParse = parseJsonSafe(fp);
        if (!trParse.doc) continue;
        const doc = trParse.doc;
        if (tag === 'en') {
          rows.push(legacyRow(cfg.root, { tag, family: fam, text: legacyTranslationText(doc), verdictDoc: null, forcedExcluded: 'source-language', sourcePath: fp }));
          continue;
        }
        const ctrl = doc.group === 'Control';
        const text = legacyTranslationText(doc);
        let verdictPath = path.join(vd, fam, f);
        let vParse = parseJsonSafe(verdictPath);
        let verdictDoc = vParse.doc;
        let verdictSource = verdictDoc ? 'primary' : 'none';
        if (cfg.root === 'remediated' && text && !ctrl) {
          const shipped = shippedDirectiveOf(tag);
          const isCandidateText = !(shipped && text.trim() === shipped);
          if (isCandidateText) {
            const trTs = Date.parse(doc.timestamp || '');
            const pTs = verdictDoc ? Date.parse(verdictDoc.timestamp || '') : NaN;
            const near = (v) => {
              if (!v) return false;
              const ts = Date.parse(v.timestamp || '');
              return Number.isFinite(trTs) && Number.isFinite(ts) ? Math.abs(ts - trTs) <= 600000 : true;
            };
            if (!verdictDoc || !near(verdictDoc)) {
              const backupPath = path.join(ROOT, 'eval', 'remediated_verdicts_backup_pre_elevation', fam, f);
              const bParse = parseJsonSafe(backupPath);
              if (bParse.doc && near(bParse.doc)) {
                verdictDoc = bParse.doc; vParse = bParse; verdictPath = backupPath; verdictSource = 'backup-pre-elevation';
              } else if (verdictDoc) {
                // Primary file exists but belongs to a different (elevation copy) trial; not this translation.
                verdictDoc = null; vParse = { doc: null, error: null }; verdictSource = 'primary-mismatched';
              }
            }
          }
        }
        let row;
        if (ctrl) {
          const v = verdictLegacyView(verdictDoc, vParse.error);
          const directiveSha = (text && text.trim()) ? shaText(text.trim()) : null;
          row = legacyRow(cfg.root, { tag, family: fam, text, verdictDoc, verdictParseError: vParse.error, sourcePath: fp });
          row.role = 'control';
          row.excludedReason = text && text.trim() ? 'legacy-control' : 'legacy-control-empty';
          row.countedForCap = false; row.attemptKey = null; row.directiveSha = directiveSha;
          if (verdictSource !== 'primary' && verdictSource !== 'none') row.legacyNote = `verdict:${verdictSource}`;
        } else {
          row = legacyRow(cfg.root, { tag, family: fam, text, verdictDoc, verdictParseError: vParse.error, sourcePath: fp, note: verdictSource !== 'primary' ? `verdict:${verdictSource}` : null });
        }
        rows.push(row);
        addPoolText(cfg.root, tag, fam, text);
      }
    }
  }

  // Remediated verdict-only files: copies of elevation baseline verdicts or absteer arm-B verdicts.
  {
    const td = path.join(ROOT, 'eval', 'remediated_translations');
    const vd = path.join(ROOT, 'eval', 'remediated_verdicts');
    if (isDir(vd)) {
      for (const fam of listDir(vd)) {
        const vfd = path.join(vd, fam);
        if (!isDir(vfd) || !ALL_FAMILIES.includes(fam)) continue;
        for (const f of listDir(vfd)) {
          if (!f.endsWith('.json')) continue;
          const tag = f.replace(/\.json$/, '');
          if (isFile(path.join(td, fam, f))) continue;
          const tagLess = tag;
          const v = readJson(path.join(vfd, f));
          const elevVerdict = parseJsonSafe(path.join(ROOT, 'eval', 'elevation_verdicts', fam, f)).doc;
          const elevTransDoc = parseJsonSafe(path.join(ROOT, 'eval', 'elevation_translations', fam, f)).doc;
          const elevText = elevTransDoc ? legacyTranslationText(elevTransDoc) : null;
          const elevBaseline = Boolean(elevText && shippedDirectiveOf(tagLess) && elevText.trim() === shippedDirectiveOf(tagLess));
          const abFile = path.join(ROOT, 'eval', 'absteer_verdicts', `${tagLess}_B_${fam}.json`);
          const abVerdict = parseJsonSafe(abFile).doc;
          let reason = null;
          if (v && v.elevation && elevBaseline) reason = 'duplicate-elevation-baseline';
          else if (elevVerdict && v && elevVerdict.timestamp === v.timestamp && sameVerdictCore(elevVerdict, v) && elevBaseline) reason = 'duplicate-elevation-baseline';
          else if (abVerdict && v && sameVerdictCore(abVerdict, v)) reason = 'duplicate-absteer-B-attempt';
          else if (elevVerdict && v && elevVerdict.timestamp === v.timestamp && sameVerdictCore(elevVerdict, v)) reason = 'duplicate-elevation-verdict';
          if (!reason) throw new Error(`unclassified remediated verdict-only file ${fam}/${f}`);
          rows.push(legacyRow('remediated', { tag, family: fam, text: null, verdictDoc: v, forcedExcluded: reason, sourcePath: path.join(vfd, f) }));
        }
      }
    }
  }

  // Backup pre-elevation verdicts: attached to remediated attempts, duplicate salvage, or baseline rerun.
  {
    const bd = path.join(ROOT, 'eval', 'remediated_verdicts_backup_pre_elevation');
    if (isDir(bd)) {
      for (const fam of listDir(bd)) {
        const fd = path.join(bd, fam);
        if (!isDir(fd) || !ALL_FAMILIES.includes(fam)) continue;
        for (const f of listDir(fd)) {
          if (!f.endsWith('.json')) continue;
          const tag = f.replace(/\.json$/, '');
          const v = readJson(path.join(fd, f));
          const remT = parseJsonSafe(path.join(ROOT, 'eval', 'remediated_translations', fam, f)).doc;
          const elevT = parseJsonSafe(path.join(ROOT, 'eval', 'elevation_translations', fam, f)).doc;
          const salvageV = parseJsonSafe(path.join(ROOT, 'eval', 'salvage_verdicts', fam, f)).doc;
          const remText = remT ? legacyTranslationText(remT) : null;
          const elevText = elevT ? legacyTranslationText(elevT) : null;
          const remCandidate = Boolean(remText && remText.trim() && !(shippedDirectiveOf(tag) && remText.trim() === shippedDirectiveOf(tag)));
          let reason = null;
          if (remCandidate) reason = 'attached-to-remediated-attempt';
          else if (salvageV && sameVerdictCore(salvageV, v)) reason = 'duplicate-salvage-attempt';
          else if (elevText && shippedDirectiveOf(tag) && elevText.trim() === shippedDirectiveOf(tag)) reason = 'elevation-baseline-rerun';
          if (!reason) throw new Error(`unclassified remediated backup file ${fam}/${f}`);
          rows.push(legacyRow('remediated_backup', { tag, family: fam, text: null, verdictDoc: v, forcedExcluded: reason, sourcePath: path.join(fd, f) }));
        }
      }
    }
  }

  // Iterations: each round prompt is a candidate directive with a recorded legacy verdict.
  {
    const idir = path.join(ROOT, 'eval', 'iterations');
    if (isDir(idir)) {
      for (const folder of listDir(idir)) {
        const m = folder.match(/^(.+)_(index-translate-9b|translategemma-12b)$/);
        if (!m) continue;
        const tag = m[1]; const fam = m[2];
        const fd = path.join(idir, folder);
        if (!isDir(fd)) continue;
        for (const f of listDir(fd)) {
          const rm = f.match(/^round_(\d+)_verdict\.json$/);
          if (!rm) continue;
          const r = rm[1];
          const pp = path.join(fd, `round_${r}_prompt.txt`);
          if (!isFile(pp)) continue;
          const prompt = fs.readFileSync(pp, 'utf8').trim();
          const vParse = parseJsonSafe(path.join(fd, f));
          const row = legacyRow('iterations', { tag, family: fam, text: prompt, verdictDoc: vParse.doc, verdictParseError: vParse.error, arm: `round_${r}`, sourcePath: pp });
          rows.push(row);
          addPoolText('iterations', tag, fam, prompt);
        }
      }
    }
  }

  // absteer: arm B is a candidate arm without stored directive text; C/N are controls.
  {
    const vd = path.join(ROOT, 'eval', 'absteer_verdicts');
    if (isDir(vd)) {
      for (const f of listDir(vd)) {
        if (!f.endsWith('.json')) continue;
        const m = f.match(/^(.+?)_([A-Z]+)_(index-translate-9b|translategemma-12b)\.json$/);
        if (!m) continue;
        const tag = m[1]; const arm = m[2]; const fam = m[3];
        const vParse = parseJsonSafe(path.join(vd, f));
        if (arm === 'B') {
          const row = legacyRow('absteer', { tag, family: fam, text: null, verdictDoc: vParse.doc, verdictParseError: vParse.error, arm: 'B', noTextCandidate: true, sourcePath: path.join(vd, f) });
          rows.push(row);
        } else {
          const row = legacyRow('absteer', { tag, family: fam, text: null, verdictDoc: vParse.doc, forcedExcluded: `legacy-control-arm:${arm}`, arm, sourcePath: path.join(vd, f) });
          row.role = 'control'; row.excludedReason = `legacy-control-arm:${arm}`;
          rows.push(row);
        }
      }
    }
  }

  // smoke: legacy smoke-gate verdicts with translation files but no stored directive text.
  // Per the plan's fallback rule each distinct recorded candidate translation file counts as one attempt.
  {
    const tdir = path.join(ROOT, 'eval', 'smoke_translations');
    const vd = path.join(ROOT, 'eval', 'smoke_verdicts');
    if (isDir(tdir) && isDir(vd)) {
      for (const fam of listDir(vd)) {
        const fd = path.join(vd, fam);
        if (!isDir(fd) || !ALL_FAMILIES.includes(fam)) continue;
        for (const f of listDir(fd)) {
          if (!f.endsWith('.json')) continue;
          const tag = f.replace(/\.json$/, '');
          if (!isFile(path.join(tdir, fam, f))) continue;
          const vParse = parseJsonSafe(path.join(fd, f));
          const row = legacyRow('smoke', { tag, family: fam, text: null, verdictDoc: vParse.doc, verdictParseError: vParse.error, noTextCandidate: true, sourcePath: path.join(fd, f) });
          rows.push(row);
        }
      }
    }
  }

  return { rows, poolTexts };
}

function candidatePool(attemptKeySet, legacyPoolTexts) {
  const entries = [];
  const add = (e) => {
    const famList = e.families || [e.family];
    const judgedOn = famList.filter(f => attemptKeySet.has(`sha:${e.tag}|${f}|${e.directiveSha}`));
    entries.push({
      source: e.source,
      arm: e.arm || null,
      tag: e.tag,
      families: famList,
      directiveSha: e.directiveSha,
      words: e.words,
      axis: e.axis || null,
      text: e.text,
      judgedOn,
      unjudgedOn: famList.filter(f => !judgedOn.includes(f)),
    });
  };
  const isOwnBaseline = (tag, text) => {
    const shipped = shippedDirectiveOf(tag);
    return Boolean(shipped && String(text).trim() === shipped);
  };
  // 1) arms_*.json candidate texts (skip baseline/shipped/control arms and the current gap-plan arms files)
  const armsDir = path.join(ROOT, 'eval', 'steering');
  for (const file of listDir(armsDir)) {
    if (!/^arms_.*\.json$/.test(file)) continue;
    if (file.startsWith('arms_gap')) continue; // current-plan arms are not a source pool for themselves
    let pack; try { pack = readJson(path.join(armsDir, file)); } catch { continue; }
    if (!pack || typeof pack.arms !== 'object') continue;
    for (const [armId, perTag] of Object.entries(pack.arms)) {
      if (['A0', 'A0r2', 'A0b', 'C0', 'S1', 'P6base', 'Gbase'].includes(armId)) continue;
      for (const [tag, spec] of Object.entries(perTag || {})) {
        if (!spec) continue;
        const axis = spec.axis || null;
        if (axis && (BASELINE_AXES.has(axis) || /^control/.test(axis))) continue;
        if (spec.textByFamily && typeof spec.textByFamily === 'object') {
          for (const [fam, text] of Object.entries(spec.textByFamily)) {
            if (!text || !String(text).trim()) continue;
            const s = String(text);
            if (isOwnBaseline(tag, s)) continue;
            add({ source: `arms:${file}`, arm: armId, tag, family: fam, directiveSha: shaText(s), words: s.trim().split(/\s+/).filter(Boolean).length, axis, text: s });
          }
        } else {
          const s = String(spec.text || '');
          if (!s.trim() || isOwnBaseline(tag, s)) continue;
          add({ source: `arms:${file}`, arm: armId, tag, families: SMALL_FAMILIES, directiveSha: shaText(s), words: s.trim().split(/\s+/).filter(Boolean).length, axis, text: s });
        }
      }
    }
  }
  // 2) universal_elevation_candidates.json
  const universalPath = path.join(ROOT, 'eval', 'dataset', 'universal_elevation_candidates.json');
  if (isFile(universalPath)) {
    const u = readJson(universalPath);
    for (const [tag, spec] of Object.entries(u || {})) {
      const text = spec && spec.candidate_instruction ? String(spec.candidate_instruction) : '';
      if (!text.trim() || isOwnBaseline(tag, text)) continue;
      add({ source: 'universal_elevation_candidates.json', arm: 'candidate_instruction', tag, families: SMALL_FAMILIES, directiveSha: shaText(text), words: text.trim().split(/\s+/).filter(Boolean).length, axis: null, text });
    }
  }
  // 3) non-baseline legacy candidate texts from all scanned roots
  for (const e of legacyPoolTexts || []) {
    if (!e.tag || !e.text || isOwnBaseline(e.tag, e.text)) continue;
    add({ source: e.source, arm: null, tag: e.tag, family: e.family, directiveSha: e.directiveSha, words: e.words, axis: null, text: e.text });
  }
  // dedupe pool entries by (source, arm, tag, families.join(','), directiveSha)
  const seen = new Set();
  return entries.filter(e => {
    const k = [e.source, e.arm || '', e.tag, e.families.slice().sort().join(','), e.directiveSha].join('|');
    if (seen.has(k)) return false; seen.add(k); return true;
  });
}

function baselineStateOf(cell) {
  if (!cell || !cell.selected) return 'not_measured';
  const sel = cell.selected;
  if (sel.v3 && sel.v3.status === 'language_failure') return 'language_failure';
  if (sel.knockout && String(sel.knockoutReason || '').includes('language_failure')) return 'language_failure';
  return 'scored';
}

function suppliedDirectiveOf(language, tag) {
  const pack = (t) => ({ suppliedDirective: true, directiveSha256: shaText(String(t).trim()), directiveWords: String(t).trim().split(/\s+/).filter(Boolean).length });
  const raw = language && language.suppliedDirective;
  if (typeof raw === 'string' && raw.trim()) return pack(raw);
  if (raw && typeof raw === 'object') {
    const t = raw.instruction || raw.steering || raw.text || '';
    if (typeof t === 'string' && t.trim()) return pack(t);
  }
  if (tag) {
    let custom = null;
    try { custom = JSON.parse(fs.readFileSync(CUSTOM_INSTRUCTIONS_PATH, 'utf8')); } catch { custom = null; }
    const c = custom && custom[tag];
    const t = typeof c === 'string' ? c : (c && (c.instruction || c.steering || c.text)) || '';
    if (typeof t === 'string' && t.trim()) return pack(t);
  }
  return { suppliedDirective: false, directiveSha256: null, directiveWords: 0 };
}

function main() {
  const datasetRaw = fs.readFileSync(DATASET_PATH);
  const dataset = JSON.parse(datasetRaw.toString('utf8'));
  const languages = dataset.languages || {};
  const nonSource = Object.keys(languages).filter(t => languages[t] && !languages[t].isSource).sort();
  const supported = nonSource.filter(t => languages[t].support === 'SUPPORTED');
  const indeterminate = nonSource.filter(t => languages[t].support === 'INDETERMINATE');

  const rows = [];
  for (const runDirName of listDir(RUNS)) {
    if (!runDirName.startsWith('steering-') || !isDir(path.join(RUNS, runDirName))) continue;
    const vroot = path.join(RUNS, runDirName, 'verdicts_v3');
    if (!isDir(vroot)) continue;
    for (const family of listDir(vroot)) {
      if (family.startsWith('_')) continue;
      const fdir = path.join(vroot, family);
      if (!isDir(fdir)) continue;
      for (const file of listDir(fdir)) {
        if (!file.endsWith('.json') || file.startsWith('_')) continue;
        const tag = file.replace(/\.json$/, '');
        rows.push(modernRowForVerdict(runDirName, family, tag, path.join(fdir, file)));
      }
    }
  }
  const legacy = legacyRows();
  rows.push(...legacy.rows);

  // Group counted rows into attempts (dedupe by attemptKey).
  const attemptMap = new Map();
  for (const row of rows) {
    if (!row.countedForCap || !row.attemptKey) continue;
    if (!attemptMap.has(row.attemptKey)) {
      attemptMap.set(row.attemptKey, {
        attemptKey: row.attemptKey,
        tag: row.tag,
        family: row.family,
        directiveSha: row.directiveSha || null,
        countedForCap: true,
        properCanonical: false,
        legacyOnly: true,
        observations: [],
      });
    }
    const a = attemptMap.get(row.attemptKey);
    if (row.properCanonical) { a.properCanonical = true; a.legacyOnly = false; }
    if (row.stream !== 'legacy') a.legacyOnly = false;
    a.observations.push({
      stream: row.stream,
      source: row.source,
      runDir: row.runDir,
      round: row.round,
      arm: row.arm,
      model: row.model,
      promptVersion: row.promptVersion,
      directiveSha: row.directiveSha,
      countedForCap: row.countedForCap,
      properCanonical: row.properCanonical,
      verdict: {
        valid: row.verdict.valid,
        status: row.verdict.status,
        instrument: row.verdict.instrument || null,
        reviewer: row.verdict.reviewer || null,
        thinking: row.verdict.thinking || null,
        harm: row.verdict.harm === undefined ? null : row.verdict.harm,
        harmRate: row.verdict.harmRate === undefined ? null : row.verdict.harmRate,
        tier: row.verdict.tier === undefined ? null : row.verdict.tier,
        overallScore: row.verdict.overallScore === undefined ? null : row.verdict.overallScore,
      },
    });
  }
  const attempts = [...attemptMap.values()].sort((a, b) => a.attemptKey.localeCompare(b.attemptKey));
  const attemptKeySet = new Set(attempts.map(a => a.attemptKey));
  const pool = candidatePool(attemptKeySet, legacy.poolTexts);

  // Per-cell stats (small shipping families only for population), plus full family attempt counts.
  const cellKey = (tag, fam) => `${tag}|${fam}`;
  const cellAttempts = new Map();
  for (const a of attempts) {
    const k = cellKey(a.tag, a.family);
    if (!cellAttempts.has(k)) cellAttempts.set(k, []);
    cellAttempts.get(k).push(a);
  }
  const cells = {};
  for (const tag of nonSource) {
    for (const fam of SMALL_FAMILIES) {
      const list = cellAttempts.get(cellKey(tag, fam)) || [];
      const total = list.length;
      const proper = list.filter(a => a.properCanonical).length;
      const support = languages[tag].support;
      const capped = total >= 3;
      const lang = languages[tag] || {};
      const dirInfo = suppliedDirectiveOf(lang, tag);
      const cellObj = lang.cells && lang.cells[fam];
      cells[cellKey(tag, fam)] = {
        tag, family: fam, support,
        totalAttempts: total,
        properCanonicalAttempts: proper,
        legacyOnlyAttempts: list.filter(a => a.legacyOnly).length,
        capped,
        eligibleForPhase3: support === 'INDETERMINATE' && !capped,
        suppliedDirective: dirInfo.suppliedDirective,
        directiveSha256: dirInfo.directiveSha256,
        directiveWords: dirInfo.directiveWords,
        baselineState: baselineStateOf(cellObj),
        baselineTier: cellObj && cellObj.selected ? (cellObj.selected.derivedTier || null) : null,
        baselineRun: cellObj && cellObj.selected ? (cellObj.selected.sourceRun || null) : null,
        attemptKeys: list.map(a => a.attemptKey),
      };
    }
  }

  // Working-language partition
  const workingTags = supported.map(tag => {
    const all = SMALL_FAMILIES.flatMap(f => cellAttempts.get(cellKey(tag, f)) || []);
    const total = all.length;
    const proper = all.filter(a => a.properCanonical).length;
    return { tag, totalAttempts: total, properCanonicalAttempts: proper };
  });
  const zeroJudged = workingTags.filter(x => x.totalAttempts === 0).map(x => x.tag).sort();
  const legacyOnly = workingTags.filter(x => x.totalAttempts > 0 && x.properCanonicalAttempts === 0).map(x => x.tag).sort();
  const properCanonical = workingTags.filter(x => x.properCanonicalAttempts > 0).map(x => x.tag).sort();

  // Non-working partition
  const nonWorkingCells = [];
  for (const tag of indeterminate) {
    for (const fam of SMALL_FAMILIES) nonWorkingCells.push(cells[cellKey(tag, fam)]);
  }
  const cappedCells = nonWorkingCells.filter(c => c.capped);
  const eligibleCells = nonWorkingCells.filter(c => !c.capped);
  const fullyCappedTags = indeterminate.filter(t => SMALL_FAMILIES.every(f => (cells[cellKey(t, f)] || {}).capped));
  const partiallyCappedTags = indeterminate.filter(t => SMALL_FAMILIES.some(f => (cells[cellKey(t, f)] || {}).capped) && SMALL_FAMILIES.some(f => !(cells[cellKey(t, f)] || {}).capped));
  const eligibleTags = indeterminate.filter(t => SMALL_FAMILIES.some(f => !(cells[cellKey(t, f)] || {}).capped));
  const zeroBothTags = indeterminate.filter(t => SMALL_FAMILIES.every(f => (cells[cellKey(t, f)] || {}).totalAttempts === 0));

  const ignored = {};
  for (const r of rows) if (!r.countedForCap) ignored[r.excludedReason || r.role || 'other'] = (ignored[r.excludedReason || r.role || 'other'] || 0) + 1;
  const legacyCounts = {};
  for (const root of LEGACY_ROOTS) {
    const rr = rows.filter(r => r.source === `legacy:${root}`);
    const byReason = {};
    for (const r of rr) if (!r.countedForCap) { const k = r.excludedReason || r.role || 'other'; byReason[k] = (byReason[k] || 0) + 1; }
    legacyCounts[root] = {
      rows: rr.length,
      valid: rr.filter(r => r.verdict && r.verdict.valid).length,
      countedForCap: rr.filter(r => r.countedForCap).length,
      controls: rr.filter(r => r.role === 'control').length,
      baseline: rr.filter(r => r.role === 'baseline').length,
      ignored: rr.filter(r => !r.countedForCap && r.role !== 'baseline' && r.role !== 'control').length,
      excludedReasons: Object.fromEntries(Object.entries(byReason).sort()),
    };
  }

  const out = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generatedBy: 'eval/scripts/build_steering_attempt_ledger.js',
    purpose: 'Frozen steering attempt ledger for eval/plans/2026-12-16-steering-judgement-gap.md',
    rules: {
      attempt: 'one candidate directive text with a valid judge verdict on (tag, family)',
      dedupe: 'by (tag, family, directive_sha256) where a directive sha exists; legacy without text counts one per candidate arm/file',
      cap: 3,
      capCounts: 'all valid judged candidate attempts including legacy; baseline/shipped/control arms never count; mechanical/invalid verdicts never count',
      properCanonical: {
        modelByFamily: EXPECTED_MODEL,
        promptVersion: PROMPT_VERSION,
        temperature: 0,
        instrument: INSTRUMENT,
        reviewer: REVIEWER,
        thinking: THINKING,
        schema: 3,
      },
      settlementPrefixes: SETTLEMENT_PREFIXES,
      legacyCandidateArms: {
        absteer: ['B'],
        absteerControls: ['C', 'N'],
        elevation: 'translation+verdict files; shipped-baseline directives excluded',
        elevated: 'translation+verdict files; Control arms excluded',
        remediated: 'translation+verdict files; Control arms excluded; pre-elevation backup verdicts attached by timestamp; verdict-only copies mapped to elevation baseline or absteer B',
        salvage: 'translation+verdict files; shipped-baseline directives excluded',
        steered: 'translation+verdict files; shipped-baseline directives excluded',
        steered_archive: 'eval/steered_translations_25_archive + verdicts_25_archive',
        iterations: 'eval/iterations round_*_prompt.txt + round_*_verdict.json; baseline prompt excluded; duplicate prompt sha deduped',
        smoke: 'eval/smoke_translations + verdicts; no stored directive -> one attempt per translation file (fallback rule)',
        remediated_backup: 'eval/remediated_verdicts_backup_pre_elevation; attached/duplicate/baseline rows ignored',
      },
      baselineRule: 'a legacy directive whose trimmed text equals the dataset shipped suppliedDirective (or custom_steering_instructions fallback) is baseline, never a candidate attempt',
      noDirectiveFallback: 'legacy verdict with a recorded candidate translation/arm but no stored directive text counts one attempt per file (absteer B, smoke); no-translation judge rejudges and baseline/quarantine roots are excluded',
      excludedLegacyRoots: [
        { path: 'eval/translations + eval/verdicts', decision: 'baseline initial-run translations/verdicts, no steering directive field' },
        { path: 'eval/true_baseline_translations/_verdicts', decision: 'true shipped baseline' },
        { path: 'eval/steeredshipped_translations/_verdicts', decision: 'shipped baseline re-runs' },
        { path: 'eval/steeredshipped_verdicts_quarantine', decision: 'quarantined glm-5.3 rejudge copies of shipped translations' },
        { path: 'eval/rejudge_openai_verdicts', decision: 'judge-only v2 rejudge files with no directive and no translation file; not a steering directive attempt' },
      ],
    },
    inputs: {
      datasetPath: 'eval/dataset/routing_dataset.json',
      datasetVersion: dataset.datasetVersion || null,
      datasetContentHash: dataset.contentHash || null,
      datasetSha256: sha256(datasetRaw),
      ladderPath: 'eval/steering/severity_ladder.json',
      ladderSha256: sha256(fs.readFileSync(LADDER_PATH)),
      instrumentDeclarationPath: 'eval/judge_instrument_declaration.json',
      instrumentDeclarationSha256: isFile(INSTRUMENT_DECL) ? sha256(fs.readFileSync(INSTRUMENT_DECL)) : null,
      customSteeringPath: 'eval/dataset/custom_steering_instructions.json',
      customSteeringSha256: isFile(CUSTOM_INSTRUCTIONS_PATH) ? sha256(fs.readFileSync(CUSTOM_INSTRUCTIONS_PATH)) : null,
    },
    population: {
      totalTargets: nonSource.length,
      totalTargetsIncludingSource: Object.keys(languages).length,
      supported: { total: supported.length },
      indeterminate: { total: indeterminate.length },
      working: {
        total: supported.length,
        zeroJudged,
        legacyOnly,
        properCanonical,
        retrialForPhase2: [...zeroJudged, ...legacyOnly].sort(),
      },
      nonWorking: {
        totalTags: indeterminate.length,
        totalCells: nonWorkingCells.length,
        cappedCells: cappedCells.length,
        eligibleCells: eligibleCells.length,
        cappedTags: fullyCappedTags.length + partiallyCappedTags.length,
        fullyCappedTags: fullyCappedTags.sort(),
        partiallyCappedTags: partiallyCappedTags.sort(),
        eligibleTags: eligibleTags.sort(),
        zeroAttemptTagsBoth: zeroBothTags.sort(),
        cellsByTotalAttempts: nonWorkingCells.reduce((acc, c) => { acc[String(c.totalAttempts)] = (acc[String(c.totalAttempts)] || 0) + 1; return acc; }, {}),
        tagProfiles: indeterminate.map(tag => {
          const lang = languages[tag] || {};
          const dirInfo = suppliedDirectiveOf(lang, tag);
          const states = {};
          for (const fam of SMALL_FAMILIES) states[fam] = baselineStateOf(lang.cells && lang.cells[fam]);
          return {
            tag,
            suppliedDirective: dirInfo.suppliedDirective,
            directiveSha256: dirInfo.directiveSha256,
            directiveWords: dirInfo.directiveWords,
            baselineState: states,
            baselineStates: SMALL_FAMILIES.map(f => states[f]),
          };
        }),
      },
    },
    counts: {
      rows: rows.length,
      countedRows: rows.filter(r => r.countedForCap).length,
      attempts: attempts.length,
      properCanonicalAttempts: attempts.filter(a => a.properCanonical).length,
      legacyOnlyAttempts: attempts.filter(a => a.legacyOnly).length,
      ignored,
      legacyByRoot: legacyCounts,
      candidatePoolEntries: pool.length,
    },
    cells,
    attempts,
    verdictRows: rows,
    candidatePool: pool,
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + '\n');
  const hash = sha256(fs.readFileSync(OUT_PATH));
  fs.writeFileSync(SIDECAR_PATH, `${hash}  steering_attempt_ledger.json\n`);
  console.log(JSON.stringify({
    out: path.relative(ROOT, OUT_PATH),
    sha256: hash,
    counts: out.counts,
    working: {
      zeroJudged: zeroJudged.length,
      legacyOnly: legacyOnly.length,
      properCanonical: properCanonical.length,
      retrial: out.population.working.retrialForPhase2.length,
    },
    nonWorking: {
      totalTags: indeterminate.length,
      totalCells: nonWorkingCells.length,
      cappedCells: cappedCells.length,
      eligibleCells: eligibleCells.length,
      cappedTags: fullyCappedTags.length + partiallyCappedTags.length,
      fullyCappedTags: fullyCappedTags.length,
      partiallyCappedTags: partiallyCappedTags.length,
      eligibleTags: eligibleTags.length,
      zeroAttemptTagsBoth: zeroBothTags.length,
      cellsByTotalAttempts: out.population.nonWorking.cellsByTotalAttempts,
    },
    attemptsByFamily: attempts.reduce((acc, a) => { acc[a.family] = (acc[a.family] || 0) + 1; return acc; }, {}),
  }, null, 2));
}

main();
