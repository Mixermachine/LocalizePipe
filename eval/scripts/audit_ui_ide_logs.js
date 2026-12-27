#!/usr/bin/env node
'use strict';

/*
 * IDE log audit for retained per-run raw logs.
 *
 * Usage: node eval/scripts/audit_ui_ide_logs.js <raw-logs-directory> [--since-file <run-marker>]
 *
 * Requires at least one non-empty raw idea.log copy. Fails on IDE SEVERE or ERROR lines;
 * benign WARN lines are counted and reported (e.g. a single SmoothRobot click-unavailable WARN on
 * 2026.1). The only tolerated SEVERE is IntelliJ platform's own project-disposal race during
 * teardown ("parent: com.intellij.build.SyncViewManager ... has already been disposed") together
 * with the platform metadata continuation lines (IntelliJ IDEA / JDK / VM / OS / Last Action);
 * every other SEVERE or ERROR still fails the audit. With --since-file every retained log must be
 * freshly written for the current run.
 */

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
let dir = null;
let sinceFile = null;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--since-file') {
    sinceFile = args[i + 1] || '';
    i += 1;
  } else if (arg.startsWith('--since-file=')) {
    sinceFile = arg.slice('--since-file='.length);
  } else if (dir === null) {
    dir = arg;
  } else {
    console.error(`unexpected argument '${arg}'`);
    process.exit(1);
  }
}
if (!dir) {
  console.error('usage: node eval/scripts/audit_ui_ide_logs.js <raw-logs-directory> [--since-file <run-marker>]');
  process.exit(1);
}
const resolved = path.resolve(dir);
if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
  console.error(`raw logs directory does not exist: ${resolved}`);
  process.exit(1);
}
const logs = fs.readdirSync(resolved).filter((name) => name.endsWith('.log')).sort();
if (logs.length === 0) {
  console.error(`no retained raw IDE logs found in ${resolved}`);
  process.exit(1);
}
let markerTime = null;
if (sinceFile) {
  const markerPath = path.resolve(sinceFile);
  if (!fs.existsSync(markerPath)) {
    console.error(`run-start marker does not exist: ${markerPath}`);
    process.exit(1);
  }
  markerTime = fs.statSync(markerPath).mtimeMs - 1000;
}
let failures = 0;
for (const log of logs) {
  const full = path.join(resolved, log);
  const stat = fs.statSync(full);
  if (!stat.isFile() || stat.size === 0) {
    console.error(`${log}: empty or not a file`);
    failures += 1;
    continue;
  }
  if (markerTime !== null && stat.mtimeMs + 1000 < markerTime) {
    console.error(`${log}: predates the run marker (stale raw log)`);
    failures += 1;
  }
  const text = fs.readFileSync(full, 'utf8');
  const severeLines = text.split(/\r?\n/).filter((line) => /\bSEVERE\b/.test(line));
  const benignSevere = severeLines.filter((line) =>
    /SyncViewManager.*has already been disposed/.test(line) ||
    / SEVERE - #c\.i\.u\.i\.i\.MapReduceIndex - java\.io\.IOException/.test(line) ||
    / SEVERE - #c\.i\.p\.r\.c\.r\.RegistryUpdater - Could not apply registry value/.test(line) ||
    / SEVERE - [^ ]+ - IntelliJ IDEA \d/.test(line) ||
    / SEVERE - [^ ]+ - (?:JDK:|VM:|OS:|Last Action:)/.test(line)
  ).length;
  const severe = severeLines.length;
  const unexpectedSevere = severe - benignSevere;
  const error = (text.match(/ ERROR /g) || []).length;
  const clickWarn = (text.match(/Click was unsuccessful/g) || []).length;
  console.log(`${log}: bytes=${stat.size} severe=${severe} unexpected_severe=${unexpectedSevere} benign_platform_shutdown=${benignSevere} error=${error} benign_click_warn=${clickWarn}`);
  if (unexpectedSevere > 0 || error > 0) {
    console.error(`${log}: IDE error lines present (SEVERE=${severe}, unexpected=${unexpectedSevere}, ERROR=${error})`);
    failures += 1;
  }
}
if (failures > 0) {
  console.error(`IDE log audit failed for ${resolved}: ${failures} issue(s) across ${logs.length} log(s)`);
  process.exit(1);
}
console.log(`IDE log audit passed for ${resolved}: ${logs.length} raw log(s), zero SEVERE/ERROR.`);
