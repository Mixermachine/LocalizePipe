#!/usr/bin/env node
/**
 * run_full_elevation_and_benchmark.js
 *
 * Master orchestration script executing the entire Universal Quality Elevation & Global Consistency Plan:
 * - Phase 1: High-ROI Elevation on Cohort 1 (16 Unsteered GOOD + 10 Near-Threshold ACCEPTABLE)
 * - Phase 2: Microcopy Sweep on Cohort 2 (28 EXCELLENT languages)
 * - Phase 3: Exhaustive Sweep on remaining ACCEPTABLE and steered GOOD languages
 * - Phase 4: Gated Adoption Lock & Small-Model Baseline Verification
 * - Phase 5: Complete Fleet Global Consistency Re-Benchmark (ALL 231 Languages x 4 Models)
 * - Phase 6: Final Dashboard Rebuild & Comprehensive Report Generation
 *
 * Designed to run in a visible, rolling progress console window with auto-close and background tracking.
 */

const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const SCRIPT_PATH = path.resolve(__filename);
const LOG_FILE = path.join(ROOT_DIR, '.pi', 'eval_reports', 'master_elevation_execution.log');

const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const RED = '\x1b[31m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

function log(msg) {
  const ts = new Date().toISOString();
  const line = `[${ts}] ${msg}`;
  console.log(line);
  fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
}

function maybeWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const title = 'LocalizePipe Master Universal Elevation & Global Consistency Runner';
    const pass = args.filter(a => a !== '--window' && a !== '--wait');
    pass.push('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');

    const startArgs = ['/c', 'start', `"${title}"`];
    if (args.includes('--wait')) startArgs.push('/wait');
    startArgs.push('cmd.exe', '/c', `node "${SCRIPT_PATH}" ${quoted}`);

    console.log(`${CYAN}Launching visible console window:${RESET} ${title}`);
    const child = spawn('cmd.exe', startArgs, {
      stdio: args.includes('--wait') ? 'inherit' : 'ignore',
      windowsVerbatimArguments: true
    });

    if (args.includes('--wait')) {
      child.on('exit', code => process.exit(code || 0));
      return true;
    }
    child.unref();
    process.exit(0);
    return true;
  }
  return false;
}

function runCmd(cmd, desc) {
  log(`>>> Running: ${desc} (${cmd})`);
  try {
    execSync(cmd, { cwd: ROOT_DIR, stdio: 'inherit' });
    log(`<<< Completed successfully: ${desc}`);
    return true;
  } catch (err) {
    log(`!!! Error running ${desc}: ${err.message}`);
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (maybeWindow(args)) return;

  fs.writeFileSync(LOG_FILE, `=== LocalizePipe Master Execution Started at ${new Date().toISOString()} ===\n`, 'utf8');

  log(`${BOLD}================================================================${RESET}`);
  log(`${BOLD}  Starting Full End-to-End Elevation & Global Benchmark Runner   ${RESET}`);
  log(`${BOLD}================================================================${RESET}`);

  // -------------------------------------------------------------
  // Phase 1: High-ROI Elevation (Cohort 1)
  // 16 Unsteered GOOD + 10 Near-Threshold ACCEPTABLE
  // -------------------------------------------------------------
  log(`\n${CYAN}--- Step 1: Phase 1 High-ROI Elevation (Cohort 1) ---${RESET}`);
  const cohort1Tags = 'bs,fa,fa-AF,hr,kk,kn,lt,mk,ne,or,pa,sd,sr,sr-Latn,te,tr,sl,af,ckb,he,iw,km,lb,rm,ur,sd-Arab';
  runCmd(`node .pi/scripts/ab_steering_variants.js --variants=.pi/eval_dataset/universal_elevation_candidates.json --tags=${cohort1Tags} --arms=C,B`, 'Phase 1 Cohort 1 Sweep');

  // -------------------------------------------------------------
  // Phase 2: Microcopy Sweep on EXCELLENT Tier
  // 28 Languages
  // -------------------------------------------------------------
  log(`\n${CYAN}--- Step 2: Phase 2 Microcopy Sweep on EXCELLENT Tier ---${RESET}`);
  const cohort2Tags = 'de,es,fr-CA,it,pt,pt-BR,pt-PT,ru,uk,ro,el,ja,ko,vi,id,in,ms,tl,sv,da,nb,no,bg,ar,hi,ta,zh,zh-CN';
  runCmd(`node .pi/scripts/ab_steering_variants.js --variants=.pi/eval_dataset/universal_elevation_candidates.json --tags=${cohort2Tags} --arms=C,B`, 'Phase 2 EXCELLENT Tier Sweep');

  // -------------------------------------------------------------
  // Phase 3: Exhaustive Sweep on Remaining ACCEPTABLE & Steered GOOD
  // -------------------------------------------------------------
  log(`\n${CYAN}--- Step 3: Phase 3 Exhaustive Sweep on Remaining Small Targets ---${RESET}`);
  const cohort3Tags = 'is,sw,cv,mg,gd,cy,fy,si,ig,om,ha,xh,st,mn,ps,my,lo,tt,tk,ba,eo,sr-ME,mi,et,ky,ug,sm,az,cnr-Latn,oc,sk,nl,cs,bn,gu,mr,th,jv,lv,ml,sw-TZ,cnr-Cyrl,ms-Arab,pa-Arab';
  runCmd(`node .pi/scripts/ab_steering_variants.js --variants=.pi/eval_dataset/universal_elevation_candidates.json --tags=${cohort3Tags} --arms=C,B`, 'Phase 3 Sweep');

  // -------------------------------------------------------------
  // Phase 4: Gated Adoption Lock & Verification
  // -------------------------------------------------------------
  log(`\n${CYAN}--- Step 4: Phase 4 Gated Adoption Lock ---${RESET}`);
  runCmd(`node .pi/scripts/apply_gated_adoption.js`, 'Phase 4 Gated Adoption');

  // -------------------------------------------------------------
  // Phase 5: Complete Fleet Global Consistency Re-Benchmark
  // ALL 231 Languages on ALL 4 Models (12B, 9B, 27B, 35B)
  // -------------------------------------------------------------
  log(`\n${CYAN}--- Step 5: Phase 5 Full Fleet Global Consistency Re-Benchmark ---${RESET}`);
  runCmd(`node .pi/scripts/run_steered_benchmark.js`, 'Phase 5 Steered Benchmark Sweep');

  // -------------------------------------------------------------
  // Phase 6: Final Dashboard Rebuild & Global Review
  // -------------------------------------------------------------
  log(`\n${CYAN}--- Step 6: Phase 6 Final Dashboard Rebuild & Global Reporting ---${RESET}`);
  runCmd(`node .pi/scripts/generate_dashboard.js`, 'Dashboard Rebuild');
  runCmd(`node .pi/scripts/generate_global_fleet_review.js`, 'Global Review Generation');

  log(`\n${GREEN}${BOLD}================================================================${RESET}`);
  log(`${GREEN}${BOLD}  Universal Quality Elevation & Global Benchmark Execution Done!  ${RESET}`);
  log(`${GREEN}${BOLD}================================================================${RESET}`);
}

main().catch(err => {
  log(`Master Runner Fatal: ${err.message}`);
  process.exit(1);
});
