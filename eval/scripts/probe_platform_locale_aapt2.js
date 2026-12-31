#!/usr/bin/env node
'use strict';

/*
 * Local AAPT2 syntax fixture probe for representative platform candidates.
 * Runtime/emulator/Compose/Play probes are separate evidence and remain explicit blockers
 * in research_report.md/play_evidence.json when not run.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const REF = path.join(ROOT, 'eval', 'reference', 'platform_locales');
const AAPT2 = path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'build-tools', '36.1.0', 'aapt2.exe');
const OUT = path.join(REF, 'aapt2_fixture_evidence.json');
if (!fs.existsSync(AAPT2)) {
  console.error('AAPT2 not found at ' + AAPT2);
  process.exit(2);
}
const registry = JSON.parse(fs.readFileSync(path.join(REF, 'registry.json'), 'utf8'));
const wanted = [
  ['cnr', 'ANDROID_API_21', 'values-b+sr+Latn+ME'],
  ['cnr', 'ANDROID_API_21', 'values-cnr'],
  ['cnr-Latn', 'ANDROID_API_21', 'values-b+cnr+Latn'],
  ['cnr-Cyrl', 'ANDROID_API_21', 'values-b+sr+Cyrl+ME'],
  ['ckb', 'ANDROID_API_21', 'values-b+ckb'],
  ['ckb', 'ANDROID_API_21', 'values-ckb'],
  ['ndc-ZW', 'ANDROID_API_21', 'values-b+ndc+ZW'],
  ['ndc-ZW', 'ANDROID_API_21', 'values-ndc-rZW'],
  ['sr-ME', 'ANDROID_API_21', 'values-b+sr+Latn+ME'],
  ['sr-ME', 'ANDROID_API_21', 'values-sr-rME'],
  ['he', 'ANDROID_API_21', 'values-iw'],
  ['he', 'ANDROID_API_21', 'values-he'],
  ['he', 'ANDROID_API_21', 'values-b+he'],
  ['zh-CN', 'ANDROID_API_21', 'values-zh-rCN'],
  ['zh-Hans', 'ANDROID_API_21', 'values-b+zh+Hans'],
  ['de', 'ANDROID_API_21', 'values-de'],
  ['cnr-Latn', 'COMPOSE_1_10', 'values-b+cnr+Latn'],
];
const base = path.join(ROOT, 'build', 'tmp', 'locale-aapt2-probe');
const cases = [];
fs.rmSync(base, { recursive: true, force: true });
for (let i = 0; i < wanted.length; i++) {
  const [tag, profile, qualifier] = wanted[i];
  const folder = path.join(base, String(i), 'res', qualifier);
  fs.mkdirSync(folder, { recursive: true });
  fs.mkdirSync(path.join(base, String(i), 'res', 'values'), { recursive: true });
  fs.writeFileSync(path.join(base, String(i), 'res', 'values', 'strings.xml'), '<resources><string name="probe">Base</string></resources>\n');
  fs.writeFileSync(path.join(folder, 'strings.xml'), '<resources><string name="probe">Locale</string></resources>\n');
  const zip = path.join(base, String(i), 'out.zip');
  const r = cp.spawnSync(AAPT2, ['compile', '--dir', path.join(base, String(i), 'res'), '-o', zip], { encoding: 'utf8', timeout: 20000 });
  const stderr = (r.stderr || '').trim();
  const stdout = (r.stdout || '').trim();
  cases.push({
    tag, profile, qualifier,
    exitCode: r.status,
    compiledZip: fs.existsSync(zip),
    stderr: stderr.slice(0, 800),
    stdout: stdout.slice(0, 300),
    observedSyntaxValid: r.status === 0 && fs.existsSync(zip),
  });
}
const toolHash = crypto.createHash('sha256').update(fs.readFileSync(AAPT2)).digest('hex');
const out = {
  schemaVersion: 1,
  generatedBy: 'eval/scripts/probe_platform_locale_aapt2.js',
  tool: { path: AAPT2, version: '36.1.0', sha256: toolHash },
  note: 'Local AAPT2 compile-only fixture evidence. It does not establish Android runtime loading, Compose runtime behavior, or Google Play server acceptance.',
  cases,
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${path.relative(ROOT, OUT)} (${cases.length} cases; valid=${cases.filter(c => c.observedSyntaxValid).length})`);
