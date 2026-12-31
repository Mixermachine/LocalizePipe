#!/usr/bin/env node
/**
 * export_routing_dataset.js — v2 (Phase 0, post second gate review)
 *
 * Builds the canonical dataset the alpha will be generated from.
 *
 * v2 changes (review findings F1–F5, F7):
 *  - SELECTION IS BY SHIPPED CONFIGURATION, NOT BY TIMESTAMP.
 *      directive tags  -> only `steered` runs are eligible (base = unsteered)
 *      empty-config    -> only `base` runs are eligible (shipped config IS empty)
 *      variants        -> salvage / elevation / elevated / remediated / absteer are
 *                         recorded for audit but NEVER selected (experimental).
 *  - per-cell `evidence`: measured | not_measured
 *  - per-language `support`, `bestFamily`, `minSufficientFamily`, `aliasOf`, `isSource`
 *  - top-level `stats` incl. pendingCells + per-family coverage
 *  - deterministic: sorted inputs, no timestamps, no wall-clock in any artifact
 *  - frozen allowlist: verified read-only, generation FAILS on new negative priming
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const TARGETS = path.join(ROOT, 'eval', 'dataset', 'all_supported_targets.json');
const statusLib = require('./lib/language_status');
const languageStatus = statusLib.load();
const STEERING = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const OUT = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
// With v3 included the artifact is written beside it, never over it: the committed dataset stays the shipping input
// until decision D (mapping + knockout) is made and the generated Kotlin is authorised to change.
const OUT_V3 = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.v3.json');
const ALLOWLIST = path.join(ROOT, 'eval', 'dataset', 'directive_lint_allowlist.json');
const DIFF_MD = path.join(ROOT, 'eval', 'reports', 'p0_tier_derivation_diff.md');

const MODELS = [
  { familyId: 'translategemma-12b', dir: 'translategemma-12b', size: 'small', promptTemplateId: 'start_of_turn',
    displayName: 'TranslateGemma 12B', ollamaTag: 'translategemma:12b', aliases: ['translate-tg12b'],
    hfRepoId: 'google/translategemma-12b-it', storageGb: 8.1, runtimeGb: 8.7, evaluated: true, deprecated: false },
  { familyId: 'index-translate-9b', dir: 'index-translate-9b', size: 'small', promptTemplateId: 'chatml-think-suppressed',
    displayName: 'Index-Translate 9B', ollamaTag: 'index-translate:9b', aliases: ['translate-ix9b'],
    hfRepoId: 'IndexTeam/Index-Translate-9B-GGUF', storageGb: 6.4, runtimeGb: null, evaluated: true, deprecated: false },
  { familyId: 'translategemma-27b', dir: 'translategemma-27b', size: 'heavy', promptTemplateId: 'start_of_turn',
    displayName: 'TranslateGemma 27B', ollamaTag: 'translategemma:27b', aliases: ['translate-tg27b'],
    hfRepoId: 'google/translategemma-27b-it', storageGb: 17.4, runtimeGb: 21.0, evaluated: true, deprecated: false },
  { familyId: 'index-translate-35b', dir: 'index-translate-35b', size: 'heavy', promptTemplateId: 'chatml-think-suppressed',
    displayName: 'Index-Translate 35B', ollamaTag: 'index-translate:35b', aliases: ['translate-ix35b'],
    hfRepoId: 'IndexTeam/Index-Translate-35B-A3B-preview-GGUF', storageGb: 22.3, runtimeGb: null, evaluated: true, deprecated: false },
];

// Deprecated: never routed, kept so persisted selections resolve (D8).
const DEPRECATED_MODELS = [
  { familyId: 'translategemma-4b', displayName: 'TranslateGemma 4B', ollamaTag: 'translategemma:4b',
    hfRepoId: 'google/translategemma-4b-it', storageGb: 3.3, runtimeGb: 3.4, evaluated: false, deprecated: true, size: 'small' },
];

/**
 * kind:
 *   steered -> measured WITH a steering directive
 *   base    -> measured with NO directive (shipped config for empty-config tags)
 *   variant -> any other campaign arm; audit only, never selected
 */
const SOURCES = [
  { name: 'steeredshipped', dir: 'eval/steeredshipped_verdicts', kind: 'steered', priority: 6 },
  { name: 'steered',        dir: 'eval/steered_verdicts',        kind: 'steered', priority: 5 },
  { name: 'base',           dir: 'eval/verdicts',                kind: 'base',    priority: 4 },
  { name: 'remediated',     dir: 'eval/remediated_verdicts',     kind: 'variant', priority: 3 },
  { name: 'salvage',        dir: 'eval/salvage_verdicts',        kind: 'variant', priority: 3 },
  { name: 'elevation',      dir: 'eval/elevation_verdicts',      kind: 'variant', priority: 2 },
  { name: 'elevated',       dir: 'eval/elevated_verdicts',       kind: 'variant', priority: 2 },
  { name: 'absteer',        dir: 'eval/absteer_verdicts',        kind: 'variant', priority: 1 },
];

// The tier rule has exactly one implementation: eval/scripts/lib/tier_rule.js. A second copy here drifted from the
// checker once already; this file now imports the rule instead of restating it.
const { TIER_BOUNDS, HARM_RATE_BOUNDS, KNOCKOUT, TIER_RANK, deriveTier } = require('./lib/tier_rule');
const { quantities: v3Quantities } = require('./lib/v3_tier');
const { loadLadder: loadV3Ladder } = require('./lib/severity_rank');

// v3 is a REGISTERED source and, with --include-v3, the ONLY source the export selects from: the operator's
// 2026-12-13 decisions (score-mapping-v3, heavy-families-contract) make it the shipping rating rule, and the heavy
// families are recorded unmeasured at this delivery. Without --include-v3 this file behaves exactly as before.
const INCLUDE_V3 = process.argv.includes('--include-v3');
const v3arg = (n, d) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const V3_INSTRUMENT = v3arg('v3-instrument', 'ec907e04beca07b5');
// C (operator, 2026-12-13): the reviewer is declared by the instrument, not by a hardcoded legacy model name.
const V3_DECLARED_REVIEWERS = new Set(['openai/gpt-6.2-sol']);
const V3_LADDER = INCLUDE_V3 ? loadV3Ladder(path.join(ROOT, 'eval', 'steering', 'severity_ladder.json')) : null;

const GEN_OF = { steeredshipped: 'gen4', steered: 'gen2', base: 'gen1', remediated: 'gen3', salvage: 'gen3', elevation: 'gen3', elevated: 'gen3', absteer: 'exp' };

const ALIAS_OF = { iw: 'he', in: 'id', ji: 'yi' };

// ---------------------------------------------------------------- judge cohort
// Only cells graded by the baseline reviewer may be SELECTED. A cell graded by any other
// reviewer is quarantined: it is reported, never selected, until it is re-judged under the
// baseline reviewer.
//
// The reason is NON-COMPARABILITY, not judge error. 60 cells for the 15 former-P1 tags were
// graded by opencode-go/glm-5.3 while every other cell in the dataset was graded by
// router-group/gemini-3.8-flash-high; the two judges share no language, so no offset between
// them is measurable and mixing them would publish verdicts no comparable measurement supports.
//
// An earlier version of this comment claimed one of those scores was "a demonstrably false
// knockout" because a token sweep found no defects. That claim was wrong and is withdrawn:
// the stored de/index-translate-35b output contains a leaked English chain-of-thought and
// dropped format literals, so the judge was defensible and the token sweep was too narrow.
//
// A null reviewer is treated as eligible: it is a recorded provenance gap (10 cells, marked
// `provenance: 'unstamped'`), not a second judge, and dropping those cells would silently
// change the baseline.
const ELIGIBLE_REVIEWERS = new Set(['router-group/gemini-3.8-flash-high']);
const QUARANTINE_REPORT = path.join(ROOT, 'eval', 'reports', 'quarantined_judge_cells.md');

// Cells whose verdict file carries no judge stamp (the 2026-11-12 steering campaign wrote a
// reduced schema). The gap is recorded, never papered over: mtime is evidence of when a file
// was written, not of who judged it, so reviewerModel stays null and the cell is marked.
// These 9 tags had their shipped directive text rewritten after their cells were measured.
// Only `ta` retains a genuine `previous_instruction`: the rewrite script recorded the previous
// value AFTER overwriting, so for the other 8 the file's previous text equals the current text
// and the old wording survives only in git.
const DIRECTIVE_REWRITE_DATE = '2026-11-18T12:00:00.000Z';
const REWRITTEN_TAGS = new Set(['ar-EG', 'ar-MA', 'hi', 'jv', 'lv', 'ml', 'sk', 'ta', 'zh-CN']);

const sha256 = v => crypto.createHash('sha256').update(v, 'utf8').digest('hex');

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }
function listFiles(dir) { try { return fs.readdirSync(dir).sort(); } catch { return []; } }
function tagFromFile(f) {
  const b = f.replace(/\.json$/, '');
  return b.includes('_') ? { tag: b.split('_')[0], arm: b.split('_')[1] } : { tag: b, arm: null };
}
function negPriming(text) { return /\b(never|do not|don't|avoid|must not|refrain from)\b/i.test(text || ''); }

// ------------------------------------------------------------------ collect
function collect() {
  const cells = new Map();
  const quarantined = [];
  for (const src of SOURCES) {
    for (const model of MODELS) {
      const dir = path.join(ROOT, src.dir, model.dir);
      for (const file of listFiles(dir)) {
        if (!file.endsWith('.json')) continue;
        const { tag, arm } = tagFromFile(file);
        if (!tag) continue;
        const fp = path.join(dir, file);
        const v = readJson(fp);
        if (!v || typeof v.overall_score !== 'number') continue;
        const reviewer = v.reviewer_model || null;
        if (reviewer && !ELIGIBLE_REVIEWERS.has(reviewer)) {
          quarantined.push({
            tag, familyId: model.familyId, sourceRun: src.name, reviewerModel: reviewer,
            score: Number(v.overall_score.toFixed(2)), stamp: typeof v.timestamp === 'string' ? v.timestamp : null,
            knockout: Boolean(v.knockout_triggered), knockoutReason: v.knockout_reason || null,
          });
          continue;
        }
        const knockout = Boolean(v.knockout_triggered);
        const cand = {
          sourceRun: src.name,
          kind: src.kind,
          priority: src.priority,
          generation: GEN_OF[src.name] || 'exp',
          arm: arm || null,
          score: Number(v.overall_score.toFixed(2)),
          storedTier: v.tier || null,
          derivedTier: deriveTier(v.overall_score, v.scores || null, knockout),
          knockout,
          knockoutReason: v.knockout_reason || v.low_rating_explanation || null,
          subScores: v.scores || null,
          stamp: typeof v.timestamp === 'string' ? v.timestamp : null,
          reviewerModel: reviewer,
          promptTemplateId: model.promptTemplateId,
        };
        const key = `${tag}|${model.familyId}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(cand);
      }
    }
  }
  // deterministic candidate order
  for (const list of cells.values()) {
    list.sort((a, b) => (a.sourceRun + '|' + (a.arm || '') + '|' + (a.stamp || '')).localeCompare(b.sourceRun + '|' + (b.arm || '') + '|' + (b.stamp || '')));
  }
  quarantined.sort((a, b) => (a.tag + '|' + a.familyId + '|' + a.sourceRun).localeCompare(b.tag + '|' + b.familyId + '|' + b.sourceRun));
  return { cells, quarantined };
}

// ------------------------------------------------------------------ v3 source
/**
 * Walk every run tree for canonical-instrument v3 verdicts and add them as candidates.
 *
 * A v3 cell may only be selected if it was measured under the CURRENTLY SHIPPED directive (strict plan section E):
 *   matching directive hash  -> kind 'steered'  (selectable when the tag has a directive)
 *   superseded directive     -> kind 'variant'  (recorded, never selected)
 *   no directive for the tag -> kind 'base'     (selectable when the tag has none)
 * The score and knockout come from the declared mapping, so the dataset states which rule produced each tier.
 */
function collectV3(cells, steering) {
  const sha = v => crypto.createHash('sha256').update(v, 'utf8').digest('hex');
  // The audit is the authority on which cell has SETTLED evidence and on which translation sha is the strict-E
  // representative (complete cellState, temperature 0 options recorded, shipped directive hash). A v3 candidate is
  // only selected when its cell is SETTLED (two concordant verdicts) on exactly that sha. INDETERMINATE, CONFLICT,
  // SINGLE and NOTHING cells never become a capability verdict.
  const auditPath = path.join(ROOT, 'eval', 'reports', 'small_hybrid_coverage.json');
  const audit = readJson(auditPath);
  if (!audit || !Array.isArray(audit.perTag)) {
    console.error(`FAIL: ${path.relative(ROOT, auditPath)} is missing; run audit_small_hybrid_coverage.js --write first`);
    process.exit(2);
  }
  if (audit.instrument !== V3_INSTRUMENT) {
    console.error(`FAIL: audit instrument ${audit.instrument} != export instrument ${V3_INSTRUMENT}`);
    process.exit(2);
  }
  const auditState = new Map();
  for (const rec of audit.perTag) for (const [fam, f] of Object.entries(rec.families)) auditState.set(`${rec.tag}|${fam}`, f);
  const curHash = {};
  for (const [t, d] of Object.entries(steering || {})) curHash[t] = sha((d && (d.instruction || d.text)) || '');
  const runsDir = path.join(ROOT, 'eval', 'runs');
  let added = 0, skippedInstrument = 0, skippedReviewer = 0, skippedSimulated = 0;
  for (const run of listFiles(runsDir)) {
    const base = path.join(runsDir, run, 'verdicts_v3');
    if (!fs.existsSync(base)) continue;
    // Heavy families are recorded unmeasured at this delivery (operator decision heavy-families-contract):
    // their cells carry no harmRate until they are re-judged on v3, so they are not collected here.
    for (const model of MODELS.filter(m => m.size === 'small')) {
      const famDir = path.join(base, model.dir);
      if (!fs.existsSync(famDir)) continue;
      for (const file of fs.readdirSync(famDir)) {
        if (!file.endsWith('.json')) continue;
        const tag = file.replace(/\.json$/, '');
        let v; try { v = JSON.parse(fs.readFileSync(path.join(famDir, file), 'utf8')); } catch { continue; }
        if (v.simulated === true) { skippedSimulated++; continue; }
        if (String(v.instrument_sha256 || '') !== V3_INSTRUMENT) { skippedInstrument++; continue; }
        if (!V3_DECLARED_REVIEWERS.has(v.reviewer_model)) { skippedReviewer++; continue; }
        if (v.status !== 'scored' && v.status !== 'language_failure') continue;
        const cellState = auditState.get(`${tag}|${model.familyId}`);
        if (!cellState) continue;
        if (cellState.state !== 'SETTLED_SCORED' && cellState.state !== 'SETTLED_REFUSED') continue;
        if (!cellState.provenance || cellState.provenance.translationSha256 !== String(v.translation_sha256 || '')) continue;
        const q = v3Quantities(v, V3_LADDER);
        const knockout = q.knockout; // language-failure only (operator decision d-knockout)
        // The judge pool's verdict directory is `steering-<run>` while its staged meta lives under `<run>` (e.g.
        // out eval/runs/steering-sweep-1-V1/verdicts_v3, meta eval/runs/sweep-1-V1/meta). Reading only the meta
        // beside the verdicts found a stale leftover directory and demoted two strict-E cells to 'variant'
        // (ms-Arab, xsr-Tibt on 12b). Try the peer dir first, then the pool's meta dir.
        let metaPath = null;
        for (const cand of [run.replace(/^steering-/, ''), run]) {
          const mp = path.join(runsDir, cand, 'meta', model.dir, `${tag}.json`);
          if (fs.existsSync(mp)) { metaPath = mp; break; }
        }
        let directiveSha = null, modelTag = null, options = null;
        if (metaPath) {
          try { const m = JSON.parse(fs.readFileSync(metaPath, 'utf8')); directiveSha = m.directive_sha256 || m.directiveSha256 || null; modelTag = m.model || null; options = m.options || null; } catch { /* unrecorded */ }
        }
        const kind = curHash[tag] ? (directiveSha && directiveSha === curHash[tag] ? 'steered' : 'variant')
                                  : 'base';
        const cand = {
          sourceRun: `v3:${run}`, kind, priority: 7, generation: 'gen5', arm: null,
          // NO 0-10 score (operator decision score-mapping-v3). The rating is harmRate, lower is better.
          harmRate: q.harmRate,
          derivedTier: q.tier,
          knockout, knockoutReason: knockout ? 'v3 language_failure' : null,
          subScores: { script_fidelity: q.script_fidelity, placeholder_markup_integrity: q.placeholder_markup_integrity },
          stamp: typeof v.timestamp === 'string' ? v.timestamp : null,
          reviewerModel: v.reviewer_model || null,
          promptTemplateId: model.promptTemplateId,
          v3: {
            run, instrument: v.instrument_sha256,
            harm: q.harm, harmRate: q.harmRate,
            translationSha256: v.translation_sha256 || null, directiveSha256: directiveSha,
            modelTag, options, status: v.status,
          },
        };
        const key = `${tag}|${model.familyId}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(cand);
        added++;
      }
    }
  }
  console.log(`v3 source: ${added} settled candidate(s) added, skipped ${skippedInstrument} other-instrument, ${skippedReviewer} undeclared reviewer, ${skippedSimulated} simulated`);
  return added;
}

// ------------------------------------------------------------------ selection
function select(list, requireSteered) {
  const valid = requireSteered ? list.filter(c => c.kind === 'steered') : list.filter(c => c.kind === 'base');
  if (!valid.length) return { selected: null, reason: requireSteered ? 'no steered measurement under the shipped directive' : 'no baseline measurement' };
  valid.sort((a, b) => (b.priority || 0) - (a.priority || 0) || (b.stamp || '').localeCompare(a.stamp || '') || a.sourceRun.localeCompare(b.sourceRun));
  return { selected: valid[0], reason: 'shipped-configuration match' };
}

// ------------------------------------------------------------------ rating helpers
// v3 candidates carry harmRate (lower is better) and no 0-10 score; legacy candidates carry score (higher is
// better). Both orderings live here so neither call site restates the direction.
function ratingOf(c) { return typeof c.harmRate === 'number' ? c.harmRate : c.score; }
function ratingDelta(a, b) {
  const ah = typeof a.harmRate === 'number', bh = typeof b.harmRate === 'number';
  if (ah && bh) return a.harmRate - b.harmRate;   // lower harmRate is better
  if (ah !== bh) return ah ? -1 : 1;              // a measured harmRate outranks a legacy score
  return (b.score || 0) - (a.score || 0);         // legacy: higher score is better
}

// ------------------------------------------------------------------ main
function main() {
  const targets = readJson(TARGETS) || [];
  const steering = readJson(STEERING) || {};
  // In v3 mode the export selects only from canonical v3 evidence: the legacy v2 sources are not a second ruler
  // mixed into the same table, and the heavy families have no v3 harmRate so they stay unmeasured.
  const { cells: corpus, quarantined } = INCLUDE_V3 ? { cells: new Map(), quarantined: [] } : collect();
  if (INCLUDE_V3) collectV3(corpus, steering);

  const languages = {};
  const policyConflicts = [];
  if (policyConflicts.length) {
    console.error('policy/measurement conflicts - a language marked non-working has a family that reaches ACCEPTABLE:');
    for (const c of policyConflicts) console.error('  ' + c);
    console.error('Fix the status entry (eval/language_status.json) or the measurement; do not silence the test.');
    process.exit(3);
  }

  const stats = {
    languages: 0, cells: 0, measuredCells: 0, notMeasuredCells: 0,
    pendingCells: [], coveragePerFamily: {},
    support: { SUPPORTED: 0, UPGRADE_REQUIRED: 0, UNSUPPORTED_LOCAL: 0, INDETERMINATE: 0 },
    storedVsDerivedMismatch: 0, cellsWithUnselectedVariants: 0,
  };
  for (const m of MODELS) stats.coveragePerFamily[m.familyId] = { measured: 0, notMeasured: 0 };

  const mismatches = [];
  const variantOverrides = [];

  for (const t of targets) {
    const tag = t.tag;
    const directive = steering[tag] ? steering[tag].instruction : null;
    const requireSteered = Boolean(directive);
    const entry = {
      tag,
      displayName: (steering[tag] && steering[tag].name) || tag,
      evalGemmaCode: t.gemmaCode || tag,
      isSource: tag === 'en',
      aliasOf: ALIAS_OF[tag] || null,
      suppliedDirective: directive,
      cells: {},
    };
    if (directive) {
      entry.directiveWords = directive.split(/\s+/).filter(Boolean).length;
      entry.negativePriming = negPriming(directive);
    }

    const measured = [];
    for (const model of MODELS) {
      stats.cells++;
      const list = corpus.get(`${tag}|${model.familyId}`) || [];
      const { selected, reason } = (INCLUDE_V3 && model.size !== 'small')
        ? { selected: null, reason: 'heavy family unmeasured at this delivery (no v3 harmRate)' }
        : select(list, requireSteered);
      const variants = list.filter(c => c !== selected);

      if (selected) {
        stats.measuredCells++;
        stats.coveragePerFamily[model.familyId].measured++;
        measured.push({ familyId: model.familyId, ...selected, storageGb: model.storageGb });
      } else {
        stats.notMeasuredCells++;
        stats.coveragePerFamily[model.familyId].notMeasured++;
        stats.pendingCells.push(`${tag}/${model.familyId}`);
      }
      if (variants.length) stats.cellsWithUnselectedVariants++;

      if (selected && selected.storedTier && selected.storedTier !== selected.derivedTier) {
        stats.storedVsDerivedMismatch++;
        mismatches.push({ tag, model: model.familyId, score: selected.score, storedTier: selected.storedTier, derivedTier: selected.derivedTier, run: selected.sourceRun, knockout: selected.knockout });
      }

      // audit trail: a variant that would have won under the old timestamp rule
      const variantBest = variants.filter(v => v.derivedTier !== 'NOT_EVALUATED')
        .sort((a, b) => (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) || ratingDelta(a, b))[0];
      if (variantBest && selected && TIER_RANK[variantBest.derivedTier] > TIER_RANK[selected.derivedTier]) {
        variantOverrides.push({ tag, model: model.familyId, selectedRun: selected.sourceRun, selectedScore: ratingOf(selected), selectedTier: selected.derivedTier, variantRun: variantBest.sourceRun, variantScore: ratingOf(variantBest), variantTier: variantBest.derivedTier });
      }

      const selectedOut = selected ? { ...selected } : null;
      if (selectedOut) {
        // A-12: which directive text was in force, and whether the measurement predates it.
        selectedOut.directiveHash = directive ? sha256(directive) : null;
        selectedOut.directiveProvenance = !directive
          ? 'no-directive'
          : (REWRITTEN_TAGS.has(tag) && selectedOut.stamp && selectedOut.stamp < DIRECTIVE_REWRITE_DATE)
            ? 'measured_before_rewrite'
            : 'measured_under_current_text';
        // A-1: an unstamped cell is still measured; its provenance is simply incomplete.
        selectedOut.provenance = (selectedOut.stamp && selectedOut.reviewerModel) ? 'stamped' : 'unstamped';
      }

      entry.cells[model.familyId] = {
        evidence: selected ? 'measured' : 'not_measured',
        reason,
        selected: selectedOut,
        variants,
        candidateCount: list.length,
      };
    }

    // ---- support / best / min-sufficient (over measured cells only)
    // (policyConflicts is collected below and fails the export, so a stale status cannot hide behind a green build)
    // Tier, then score, then the SMALLER model: equal quality must run the smaller model, and this is
    // the same rule routing applies. Ranking by familyId alone let `be` name the 35B while routing
    // picked the 27B for the identical 8.44 — the dialog and the actual choice disagreed.
    const ranked = measured.slice().sort((a, b) =>
      (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) ||
      ratingDelta(a, b) ||
      (a.storageGb - b.storageGb) ||
      ((a.runtimeGb ?? a.storageGb) - (b.runtimeGb ?? b.storageGb)) ||
      a.familyId.localeCompare(b.familyId));
    const best = ranked[0] || null;
    entry.bestFamily = best ? best.familyId : null;
    const sufficient = measured.filter(m => TIER_RANK[m.derivedTier] >= TIER_RANK.ACCEPTABLE)
      .sort((a, b) => (a.storageGb - b.storageGb) || (TIER_RANK[b.derivedTier] - TIER_RANK[a.derivedTier]) || a.familyId.localeCompare(b.familyId));
    entry.minSufficientFamily = sufficient.length ? sufficient[0].familyId : null;

    // Operator policy outranks the measurement: a language marked non-working in eval/language_status.json is not
    // routed locally even if some family happens to score ACCEPTABLE on the old instrument. The status file is
    // policy and survives regeneration; this line is what carries it into the derived dataset.
    const status = languageStatus.statuses[entry.tag];
    const nonWorking = status && statusLib.NON_WORKING.has(status.status) && status.excludeFromRuns !== false;
    if (entry.isSource) entry.support = 'SOURCE';
    else if (nonWorking) entry.support = 'UNSUPPORTED_LOCAL';
    else if (best && TIER_RANK[best.derivedTier] >= TIER_RANK.ACCEPTABLE) entry.support = 'SUPPORTED';
    else if (measured.length < MODELS.length) entry.support = 'INDETERMINATE';
    else entry.support = 'UNSUPPORTED_LOCAL';

    if (entry.support !== 'SOURCE') stats.support[entry.support]++;
    entry.isCloudOnly = entry.support === 'UNSUPPORTED_LOCAL';
    if (!entry.isSource && nonWorking) {
      // Recorded so the reason is visible in the dataset a reader actually opens, not only in the policy file.
      entry.statusNote = status.reason;
      entry.bestFamily = null;
      entry.minSufficientFamily = null;
    }

    languages[tag] = entry;
    stats.languages++;

    // Policy and measurement must not contradict each other silently. A language marked non-working may not have a
    // family that reaches ACCEPTABLE: that combination produced `cnr-Cyrl is UNSUPPORTED_LOCAL but a family reaches
    // ACCEPTABLE` in LanguageRoutingTest, which is the test doing its job. It happened because the 2026-12-07 status
    // rested on one family measured under a defective directive, and three families had never been measured.
    if (entry.support === 'UNSUPPORTED_LOCAL') {
      const reaching = Object.entries(entry.cells)
        .filter(([, c]) => c.selected && (TIER_RANK[c.selected.derivedTier] || 0) >= TIER_RANK.ACCEPTABLE)
        .map(([familyId, c]) => `${familyId}=${c.selected.derivedTier}(${ratingOf(c.selected)})`);
      if (reaching.length) {
        policyConflicts.push(`${entry.tag}: policy says non-working, measurement says ${reaching.join(', ')}`);
      }
    }
  }

  // ---- deterministic hash over the full payload (no timestamps)
  const modelCatalog = {
    modes: {
      specific: { families: MODELS.map(m => m.familyId) },
      smallHybrid: { families: MODELS.filter(m => m.size === 'small').map(m => m.familyId) },
      extendedHybrid: { families: MODELS.map(m => m.familyId) },
    },
    families: MODELS.map(m => ({
      familyId: m.familyId, displayName: m.displayName, size: m.size,
      ollamaTag: m.ollamaTag, aliases: m.aliases, hfRepoId: m.hfRepoId,
      storageGb: m.storageGb, runtimeGb: m.runtimeGb,
      promptTemplateId: m.promptTemplateId, evaluated: m.evaluated, deprecated: m.deprecated,
    })).concat(DEPRECATED_MODELS.map(m => ({
      familyId: m.familyId, displayName: m.displayName, size: m.size, ollamaTag: m.ollamaTag,
      aliases: [], hfRepoId: m.hfRepoId, storageGb: m.storageGb, runtimeGb: m.runtimeGb,
      promptTemplateId: 'start_of_turn', evaluated: false, deprecated: true,
    }))),
    footprints: {
      smallHybridStorageGb: MODELS.filter(m => m.size === 'small').reduce((a, m) => a + m.storageGb, 0),
      extendedStorageGb: MODELS.reduce((a, m) => a + m.storageGb, 0),
      note: 'storage sums; concurrent residency is governed by the keep_alive policy in Phase 3',
    },
  };
  const tierRule = INCLUDE_V3
    ? { rating: 'harmRate', harmRateBounds: HARM_RATE_BOUNDS, knockout: KNOCKOUT, knockoutRule: 'language_failure',
        selection: 'shipped configuration: steered for directive tags, base for empty-config tags; v3 source only; heavy families unmeasured' }
    : { bounds: TIER_BOUNDS, knockout: KNOCKOUT, selection: 'shipped configuration: steered for directive tags, base for empty-config tags; variants audited but never selected' };

  // ---- frozen allowlist: verify BEFORE publishing anything: a failed generation must not
  // leave a fresh dataset behind, and a missing allowlist must not be mistaken for a licence
  // to freeze whatever is currently in the tree.
  const offenders = Object.keys(languages).filter(t => languages[t].negativePriming).sort();
  const existing = readJson(ALLOWLIST);
  if (!existing || !Array.isArray(existing.tags)) {
    console.error(`\nFAIL: ${path.relative(ROOT, ALLOWLIST)} is missing or malformed; refusing to bootstrap a frozen allowlist from the current tree`);
    process.exit(4);
  }
  const allowed = new Set(existing.tags);
  const added = offenders.filter(t => !allowed.has(t));
  if (added.length) {
    console.error(`\nFAIL: new negative-priming directives outside the frozen allowlist: ${added.join(', ')}`);
    process.exit(3);
  }

  const payload = { tierRule, modelCatalog, languages };
  const canonical = JSON.stringify(payload);
  const datasetVersion = 'dsv-' + crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16);
  const contentHash = crypto.createHash('sha256').update(canonical).digest('hex');

  const target = INCLUDE_V3 ? OUT_V3 : OUT;
  fs.writeFileSync(target, JSON.stringify({
    datasetVersion, contentHash,
    generatedBy: INCLUDE_V3 ? 'export_routing_dataset.js v3-source (harmRate/language-failure)' : 'export_routing_dataset.js v2',
    tierRule, modelCatalog, stats, languages,
    v3Source: INCLUDE_V3 ? { instrument: V3_INSTRUMENT, rating: 'harmRate', harmRateBounds: HARM_RATE_BOUNDS, knockout: 'language_failure', reviewers: [...V3_DECLARED_REVIEWERS] } : undefined,
  }, null, 2) + '\n', 'utf8');

  // Deterministic: no timestamps. The allowlist is frozen in content but its
  // datasetVersion pointer is refreshed so it can never go stale (review gap).
  // The allowlist belongs to the SHIPPING dataset. A v3 experiment must not rewrite it, or the committed lint input
  // changes as a side effect of looking at a candidate mapping.
  if (!INCLUDE_V3) fs.writeFileSync(ALLOWLIST, JSON.stringify({
    rationale: 'Grandfathered negative-priming directives (D18). Generation fails on any tag outside this list.',
    datasetVersion,
    tags: [...allowed].sort(),
  }, null, 2) + '\n', 'utf8');
  console.log(`allowlist verified (${allowed.size} tags frozen, ${offenders.length} present)`);

  // ---- sign-off report (v2 audit artifact: the v3 export must not overwrite it with an empty table)
  if (!INCLUDE_V3) {
  const md = [
    '# P0-2/P0-3 Sign-off: tier derivation and selection audit',
    '',
    `Dataset: \`${datasetVersion}\``,
    '',
    `| Metric | Value |`,
    `| :--- | :---: |`,
    `| Cells measured under shipped config | ${stats.measuredCells} / ${stats.cells} |`,
    `| Cells not measured | ${stats.notMeasuredCells} |`,
    `| stored tier ≠ derived tier | ${stats.storedVsDerivedMismatch} |`,
    `| Cells where a discarded variant outranked the selected run | ${variantOverrides.length} |`,
    '',
    '## Tier derivation mismatches (stored vs derived)',
    '',
    '| Tag | Model | Score | Stored | Derived | Run | Knockout |',
    '| :--- | :--- | :---: | :--- | :--- | :--- | :---: |',
    ...mismatches.map(m => `| \`${m.tag}\` | ${m.model} | ${m.score} | ${m.storedTier} | ${m.derivedTier} | ${m.run} | ${m.knockout} |`),
    '',
    '## Variants that would have won under the old timestamp rule (now excluded)',
    '',
    '| Tag | Model | Selected | Run | Discarded variant | Run |',
    '| :--- | :--- | :---: | :--- | :---: | :--- |',
    ...variantOverrides.map(v => `| \`${v.tag}\` | ${v.model} | ${v.selectedScore} ${v.selectedTier} | ${v.selectedRun} | ${v.variantScore} ${v.variantTier} | ${v.variantRun} |`),
    '',
  ].join('\n');
  fs.writeFileSync(DIFF_MD, md, 'utf8');
  }

  console.log(`datasetVersion        ${datasetVersion}`);
  console.log(`languages             ${stats.languages}`);
  console.log(`cells measured        ${stats.measuredCells} / ${stats.cells}   (not measured ${stats.notMeasuredCells})`);
  console.log(`stored≠derived        ${stats.storedVsDerivedMismatch}`);
  console.log(`variant-would-win     ${variantOverrides.length}  (excluded from selection)`);
  console.log(`coverage per family:`, JSON.stringify(stats.coveragePerFamily));
  console.log('support:', JSON.stringify(stats.support));
  if (!INCLUDE_V3) {
    // Written even when the cohort is empty: a stale "Cells excluded: 60" report after a
    // re-judge would be worse than no report at all.
    const byJudge = quarantined.reduce((a, q) => { a[q.reviewerModel] = (a[q.reviewerModel] || 0) + 1; return a; }, {});
    console.log(`quarantined           ${quarantined.length} cells from a non-comparable judge: ${JSON.stringify(byJudge)}`);
    const lines = [
      '# Quarantined judge cells',
      '',
      'Cells graded by a reviewer other than the baseline reviewer are **never selected** by',
      '`export_routing_dataset.js`. They are listed here so the exclusion is explicit, and they',
      'stay in their verdict directories untouched. They re-enter the dataset only after being',
      're-judged under the baseline reviewer.',
      '',
      `Baseline reviewer: ${[...ELIGIBLE_REVIEWERS].join(', ')}`,
      `Excluded reviewers: ${Object.keys(byJudge).join(', ') || 'none'}`,
      `Cells excluded: ${quarantined.length}`,
      quarantined.length ? '' : '_No cells are currently quarantined._',
      '',
      '| tag | family | run | score | knockout | stamp |',
      '| :--- | :--- | :--- | ---: | :--- | :--- |',
      ...quarantined.map(q => `| ${q.tag} | ${q.familyId} | ${q.sourceRun} | ${q.score} | ${q.knockout ? (q.knockoutReason || 'yes') : 'no'} | ${q.stamp || 'none'} |`),
      '',
    ];
    fs.writeFileSync(QUARANTINE_REPORT, lines.join('\n'), 'utf8');
    console.log(`wrote ${path.relative(ROOT, QUARANTINE_REPORT)}`);
  }
  console.log(`\nwrote ${path.relative(ROOT, target)}`);
  if (!INCLUDE_V3) console.log(`wrote ${path.relative(ROOT, DIFF_MD)}`);
}

main();
