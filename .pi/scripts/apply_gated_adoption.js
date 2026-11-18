#!/usr/bin/env node
/**
 * apply_gated_adoption.js
 *
 * Phase 4 of Steering Directive Hygiene:
 * 1. Reads ab_steering.partial.jsonl.
 * 2. Evaluates Gates G1, G2, G3, G4 for all 18 targets.
 * 3. Saves backup snapshot: custom_steering_instructions.backup_pre_hygiene.json.
 * 4. Updates custom_steering_instructions.json ONLY for languages passing all 4 gates,
 *    archiving previous text under `previous_instruction`.
 * 5. Copies winning verdicts into .pi/eval_remediated_verdicts/<model_slug>/<tag>.json.
 * 6. Generates decision report: .pi/eval_reports/ab_steering_adoption_matrix.md.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const LIVE_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const BACKUP_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.backup_pre_hygiene.json');
const PARTIAL_LOG_PATH = path.join(ROOT_DIR, '.pi', 'eval_reports', 'ab_steering.partial.jsonl');
const VARIANTS_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'steering_variants.json');
const VERDICTS_SRC_DIR = path.join(ROOT_DIR, '.pi', 'eval_absteer_verdicts');
const REM_VERDICTS_DIR = path.join(ROOT_DIR, '.pi', 'eval_remediated_verdicts');
const REPORT_MD_PATH = path.join(ROOT_DIR, '.pi', 'eval_reports', 'ab_steering_adoption_matrix.md');

function getModelSlug(modelId) {
  return modelId.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/:/g, '-').toLowerCase();
}

function main() {
  console.log('=== Phase 4: Gated Adoption & Safety Rollback Snapshot ===\n');

  if (!fs.existsSync(PARTIAL_LOG_PATH)) {
    console.error(`Error: Partial log not found at ${PARTIAL_LOG_PATH}`);
    process.exit(1);
  }

  const lines = fs.readFileSync(PARTIAL_LOG_PATH, 'utf8').split('\n').filter(Boolean);
  const records = lines.map(l => JSON.parse(l));
  const variants = JSON.parse(fs.readFileSync(VARIANTS_PATH, 'utf8'));
  const live = JSON.parse(fs.readFileSync(LIVE_PATH, 'utf8'));

  // Save backup snapshot before any edits
  if (!fs.existsSync(BACKUP_PATH)) {
    console.log(`1. Saving pre-hygiene backup to: ${BACKUP_PATH}`);
    fs.writeFileSync(BACKUP_PATH, JSON.stringify(live, null, 2), 'utf8');
  } else {
    console.log(`1. Backup already exists at: ${BACKUP_PATH} (preserving initial snapshot)`);
  }

  // Index records by tag and arm
  const byTag = {};
  for (const r of records) {
    if (!byTag[r.tag]) byTag[r.tag] = {};
    byTag[r.tag][r.arm] = r;
  }

  const tags = Object.keys(variants);
  const decisionRows = [];
  let adoptedCount = 0;
  let retainedCount = 0;

  console.log(`\n2. Evaluating Gates G1-G4 for ${tags.length} languages:\n`);

  for (const tag of tags) {
    const v = variants[tag];
    const armData = byTag[tag] || {};
    const c = armData['C'];
    const b = armData['B'];

    if (!c || !b) {
      console.warn(`[${tag}] Missing C or B evaluation data!`);
      continue;
    }

    const cSlots = c.brokenSlots;
    const bSlots = b.brokenSlots;
    const cLing = c.pureLinguistic || 0;
    const bLing = b.pureLinguistic || 0;
    const cOverall = c.overallScore || 0;
    const bOverall = b.overallScore || 0;

    // Gate G1: Slot integrity non-inferiority
    const g1Pass = bSlots <= cSlots;
    // Gate G2: Zero new knockouts
    const g2Pass = !b.knockout || (c.knockout && b.knockout);
    // Gate G3: Pure linguistic score non-inferiority (>= Control - 0.15)
    const g3Pass = bLing >= (cLing - 0.15);
    // Gate G4: Word budget (Candidate <= Control + 3)
    const g4Pass = b.wordCount <= (c.wordCount + 3);

    const allPassed = g1Pass && g2Pass && g3Pass && g4Pass;
    const decision = allPassed ? 'ADOPT_B' : 'RETAIN_C';

    if (allPassed) {
      adoptedCount++;
      // Update live instruction with previous_instruction archive
      if (live[tag]) {
        live[tag].previous_instruction = live[tag].instruction;
        live[tag].instruction = v.armB.instruction;
      }

      // Copy winning verdict into eval_remediated_verdicts
      const modelSlug = getModelSlug(c.model);
      const targetDir = path.join(REM_VERDICTS_DIR, modelSlug);
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
      const srcVerdict = path.join(VERDICTS_SRC_DIR, `${tag}_B_${modelSlug}.json`);
      const dstVerdict = path.join(targetDir, `${tag}.json`);
      if (fs.existsSync(srcVerdict)) {
        fs.copyFileSync(srcVerdict, dstVerdict);
      }
    } else {
      retainedCount++;
    }

    decisionRows.push({
      tag,
      name: v.name,
      stratum: v.stratum,
      model: c.model.split(':')[0],
      cSlots,
      bSlots,
      cLing,
      bLing,
      lingDelta: parseFloat((bLing - cLing).toFixed(2)),
      cOverall,
      bOverall,
      overallDelta: parseFloat((bOverall - cOverall).toFixed(2)),
      g1Pass,
      g2Pass,
      g3Pass,
      g4Pass,
      decision
    });

    const mark = allPassed ? '\x1b[32mADOPT B\x1b[0m' : '\x1b[31mRETAIN C\x1b[0m';
    console.log(`   [${tag.padEnd(6)}] Slots: ${cSlots} -> ${bSlots} | Ling: ${cLing.toFixed(2)} -> ${bLing.toFixed(2)} | Overall: ${cOverall.toFixed(2)} -> ${bOverall.toFixed(2)} | G1:${g1Pass?'P':'F'} G2:${g2Pass?'P':'F'} G3:${g3Pass?'P':'F'} G4:${g4Pass?'P':'F'} => ${mark}`);
  }

  // Write updated live instructions
  console.log(`\n3. Writing updated custom_steering_instructions.json (${adoptedCount} updated, ${retainedCount} retained)...`);
  fs.writeFileSync(LIVE_PATH, JSON.stringify(live, null, 2), 'utf8');

  // Write Markdown Report
  console.log(`4. Generating adoption decision matrix markdown: ${REPORT_MD_PATH}`);
  let md = `# Steering Directive Hygiene A/B: Final Gated Adoption Matrix\n\n`;
  md += `**Date**: ${new Date().toISOString()}\n`;
  md += `**Total Targets Evaluated**: ${decisionRows.length}\n`;
  md += `**Adopted Arm B (Abstract Token Rule)**: **${adoptedCount}**\n`;
  md += `**Retained Arm C (Control)**: **${retainedCount}**\n\n`;

  md += `## Gate Definitions\n\n`;
  md += `- **Gate G1 (Slot Integrity)**: BrokenSlots(B) $\\le$ BrokenSlots(C)\n`;
  md += `- **Gate G2 (Zero Knockouts)**: No new knockout triggered in Arm B\n`;
  md += `- **Gate G3 (Non-Inferiority)**: Pure Linguistic Score(B) $\\ge$ Pure Linguistic Score(C) - 0.15\n`;
  md += `- **Gate G4 (Word Budget)**: Words(B) $\\le$ Words(C) + 3\n\n`;

  md += `## Adoption Decision Table\n\n`;
  md += `| Tag | Language | Stratum | Model | Slots (C $\\to$ B) | Pure Ling (C $\\to$ B) | Overall (C $\\to$ B) | G1 | G2 | G3 | G4 | Decision |\n`;
  md += `| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;
  for (const r of decisionRows) {
    const dec = r.decision === 'ADOPT_B' ? '**ADOPT B**' : 'RETAIN C';
    md += `| \`${r.tag}\` | ${r.name} | ${r.stratum} | \`${r.model}\` | ${r.cSlots} $\\to$ ${r.bSlots} | ${r.cLing.toFixed(2)} $\\to$ ${r.bLing.toFixed(2)} (${r.lingDelta >= 0 ? '+' : ''}${r.lingDelta.toFixed(2)}) | ${r.cOverall.toFixed(2)} $\\to$ ${r.bOverall.toFixed(2)} (${r.overallDelta >= 0 ? '+' : ''}${r.overallDelta.toFixed(2)}) | ${r.g1Pass ? 'PASS' : 'FAIL'} | ${r.g2Pass ? 'PASS' : 'FAIL'} | ${r.g3Pass ? 'PASS' : 'FAIL'} | ${r.g4Pass ? 'PASS' : 'FAIL'} | ${dec} |\n`;
  }

  fs.writeFileSync(REPORT_MD_PATH, md, 'utf8');
  console.log('\n=== Phase 4 Complete ===');
}

main();
