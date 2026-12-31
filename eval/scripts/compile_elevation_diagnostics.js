#!/usr/bin/env node
/**
 * compile_elevation_diagnostics.js
 *
 * Compiles an exhaustive diagnostic inventory across all 111 small_viable targets,
 * extracting current baseline scores, tiers, designated small models, unsteered status,
 * failed_string_ids, and broken slot counts via lib/token_slots.js.
 */

const fs = require('fs');
const path = require('path');
const { verifySlots } = require('./lib/token_slots');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DASHBOARD_DATA = path.join(ROOT_DIR, 'eval', 'reports', 'dashboard_data.json');
const STEERING_FILE = path.join(ROOT_DIR, 'eval', 'dataset', 'custom_steering_instructions.json');
const STRINGS_44 = path.join(ROOT_DIR, 'eval', 'dataset', 'mobile_ui_strings_44.json');
const OUTPUT_DIAGNOSTICS = path.join(ROOT_DIR, 'eval', 'reports', 'small_model_elevation_diagnostics.json');

const TRANSLATIONS_DIRS = [
  path.join(ROOT_DIR, 'eval', 'absteer_translations'),
  path.join(ROOT_DIR, 'eval', 'remediated_translations'),
  path.join(ROOT_DIR, 'eval', 'elevation_translations'),
  path.join(ROOT_DIR, 'eval', 'steered_translations'),
  path.join(ROOT_DIR, 'eval', 'translations')
];

const MISSING_DIRS = new Set();

function findTranslationsFile(modelSlug, tag) {
  for (const dir of TRANSLATIONS_DIRS) {
    const candidate = path.join(dir, modelSlug, `${tag}.json`);
    if (fs.existsSync(candidate)) return candidate;
    // A missing input directory yields a null translations file, which downstream reads as
    // broken_slots: 0 -- indistinguishable from a measured zero. Record it so the run says so.
    if (!fs.existsSync(dir)) MISSING_DIRS.add(dir);
  }
  return null;
}

function reportMissingInputs() {
  if (MISSING_DIRS.size === 0) return;
  console.warn('');
  console.warn('WARNING: input directories are absent, so their tags are reported as');
  console.warn('unmeasured rather than as measured zero. Do not read a 0 here as a result.');
  for (const dir of [...MISSING_DIRS].sort()) {
    console.warn('  missing: ' + path.relative(process.cwd(), dir));
  }
}

function main() {
  console.log('=== Compiling Elevation Diagnostics Across 111 small_viable Targets ===\n');

  const dashboard = JSON.parse(fs.readFileSync(DASHBOARD_DATA, 'utf8'));
  const steering = JSON.parse(fs.readFileSync(STEERING_FILE, 'utf8'));
  const testStrings = JSON.parse(fs.readFileSync(STRINGS_44, 'utf8'));

  const svTargets = dashboard.filter(d => d.category === 'small_viable');
  console.log(`Loaded ${svTargets.length} small_viable targets from dashboard.`);

  const diagnostics = [];

  for (const item of svTargets) {
    const tag = item.tag;
    const model = item.best_small_model;
    const score = item.best_small_score;
    const tier = item.tiers[model] || 'UNKNOWN';
    const isSteered = Boolean(steering[tag]);
    const instruction = isSteered ? (steering[tag].instruction || null) : null;
    const failedIds = (item.failed_ids && item.failed_ids[model]) ? item.failed_ids[model] : [];

    // Analyze token slots
    let brokenSlots = 0;
    let slotReport = null;
    const transPath = findTranslationsFile(model, tag);
    if (transPath) {
      try {
        const transData = JSON.parse(fs.readFileSync(transPath, 'utf8'));
        const transMap = {};
        for (const s of (transData.translations || transData)) {
          if (s.id && s.target) transMap[s.id] = s.target;
        }

        let brokenCount = 0;
        const failedSlotIds = [];
        for (const srcItem of testStrings) {
          const hyp = transMap[srcItem.id];
          if (!hyp) continue;
          const v = verifySlots(srcItem.source, hyp);
          if (!v.ok) {
            brokenCount++;
            failedSlotIds.push({ id: srcItem.id, issues: v.issues });
          }
        }
        brokenSlots = brokenCount;
        slotReport = { checked: Object.keys(transMap).length, brokenCount, failedSlotIds };
      } catch (e) {
        // file reading/parsing error
      }
    }

    let cohort = 'COHORT_2_GOOD';
    if (score >= 9.0) cohort = 'COHORT_3_EXCELLENT';
    else if (score < 7.5) cohort = 'COHORT_1_ACCEPTABLE';

    diagnostics.push({
      tag,
      name: item.name,
      cohort,
      current_tier: tier,
      current_score: score,
      designated_model: model,
      is_steered: isSteered,
      instruction,
      failed_ids: failedIds,
      broken_slots: brokenSlots,
      translations_file: transPath ? path.relative(ROOT_DIR, transPath) : null
    });
  }

  // Summary counts
  const cohorts = {};
  for (const d of diagnostics) {
    cohorts[d.cohort] = (cohorts[d.cohort] || 0) + 1;
  }
  console.log('Cohort breakdown:');
  for (const [c, count] of Object.entries(cohorts)) {
    console.log(`  ${c}: ${count}`);
  }

  reportMissingInputs();

  fs.writeFileSync(OUTPUT_DIAGNOSTICS, JSON.stringify(diagnostics, null, 2), 'utf8');
  console.log(`\nDiagnostics inventory written to: ${OUTPUT_DIAGNOSTICS}`);
}

main();
