#!/usr/bin/env node
/**
 * revert_steering_variants.js
 *
 * Emergency rollback script for Steering Directive Hygiene.
 * Restores custom_steering_instructions.json from custom_steering_instructions.backup_pre_hygiene.json
 * or custom_steering_instructions.control_snapshot.json.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const LIVE_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const BACKUP_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.backup_pre_hygiene.json');
const SNAPSHOT_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.control_snapshot.json');

function main() {
  console.log('=== Emergency Rollback: Reverting Steering Directives ===\n');

  let restoreSource = null;
  if (fs.existsSync(BACKUP_PATH)) {
    restoreSource = BACKUP_PATH;
  } else if (fs.existsSync(SNAPSHOT_PATH)) {
    restoreSource = SNAPSHOT_PATH;
  } else {
    console.error('Error: Neither backup_pre_hygiene.json nor control_snapshot.json exists!');
    process.exit(1);
  }

  console.log(`Restoring live instructions from: ${restoreSource}`);
  const data = fs.readFileSync(restoreSource, 'utf8');
  fs.writeFileSync(LIVE_PATH, data, 'utf8');

  console.log(`Successfully reverted ${LIVE_PATH} to pre-hygiene state.`);
}

main();
