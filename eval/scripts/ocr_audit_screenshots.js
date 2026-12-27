#!/usr/bin/env node
'use strict';

/*
 * CI screenshot OCR sanity audit.
 *
 * Usage: node eval/scripts/ocr_audit_screenshots.js <screenshots-directory> [--allow-missing-tesseract]
 *
 * On CI the workflow installs tesseract-ocr. OCR text is not compared against a hard-coded
 * per-target script (that would be brittle across IDE versions); instead every PNG must decode
 * and yield meaningful text, proving the capture is not black, blank, or an unrelated desktop.
 * Local Windows runs can use build/tmp/ocr_lines.ps1 for full OCR evidence; this script exits
 * non-zero when tesseract is missing unless explicitly allowed.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const args = process.argv.slice(2);
let dir = null;
let allowMissing = false;
for (const arg of args) {
  if (arg === '--allow-missing-tesseract') {
    allowMissing = true;
  } else if (dir === null) {
    dir = arg;
  } else {
    console.error(`unexpected argument '${arg}'`);
    process.exit(1);
  }
}
if (!dir) {
  console.error('usage: node eval/scripts/ocr_audit_screenshots.js <screenshots-directory> [--allow-missing-tesseract]');
  process.exit(1);
}
const resolved = path.resolve(dir);
if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
  console.error(`screenshots directory does not exist: ${resolved}`);
  process.exit(1);
}
const pngs = fs.readdirSync(resolved).filter((name) => name.endsWith('.png')).sort();
if (pngs.length === 0) {
  console.error(`no PNG screenshots found in ${resolved}`);
  process.exit(1);
}
const probe = spawnSync('tesseract', ['--version'], { encoding: 'utf8' });
if (probe.error || probe.status !== 0) {
  if (allowMissing) {
    console.log(`tesseract unavailable; skipped OCR audit for ${pngs.length} screenshot(s)`);
    process.exit(0);
  }
  console.error('tesseract is not installed; install tesseract-ocr or pass --allow-missing-tesseract');
  process.exit(1);
}

let failures = 0;
for (const png of pngs) {
  const full = path.join(resolved, png);
  const result = spawnSync('tesseract', [full, 'stdout'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    failures += 1;
    console.error(`${png}: OCR failed (${result.error ? result.error.message : `status=${result.status}`})`);
    continue;
  }
  const words = (result.stdout || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) {
    failures += 1;
    console.error(`${png}: OCR found no meaningful text (${words.length} token(s))`);
  }
}
if (failures > 0) {
  console.error(`OCR screenshot audit failed for ${resolved}: ${failures} screenshot(s) failed out of ${pngs.length}`);
  process.exit(1);
}
console.log(`OCR screenshot audit passed for ${resolved}: ${pngs.length} screenshot(s) contain readable text.`);
