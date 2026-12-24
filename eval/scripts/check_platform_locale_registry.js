#!/usr/bin/env node
'use strict';

/*
 * Static release/research gate for the platform locale registry.
 * Validates pinned evidence, complete inventory, status enums/truth-table invariants,
 * canonical output uniqueness, Compose version/profile behavior and Kotlin parity.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const REF = path.join(ROOT, 'eval', 'reference', 'platform_locales');
const errors = [];
function fail(msg) { errors.push(msg); }
function readJson(name) { return JSON.parse(fs.readFileSync(path.join(REF, name), 'utf8')); }
function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function requireFile(name) { const p = path.join(REF, name); if (!fs.existsSync(p)) { fail(`missing ${name}`); return null; } return p; }

for (const name of ['authorities.json', 'inventory.json', 'registry.json', 'registry.schema.json', 'play_evidence.json', 'research_report.md', 'aapt2_fixture_evidence.json']) requireFile(name);
if (errors.length) { reportAndExit(); }

const authorities = readJson('authorities.json');
const inventory = readJson('inventory.json');
const registry = readJson('registry.json');
const play = readJson('play_evidence.json');
const dataset = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval/dataset/routing_dataset.v3.json'), 'utf8'));

const runtimeEnums = new Set(['VERIFIED_LOADS', 'VERIFIED_DOES_NOT_LOAD', 'RUNTIME_UNVERIFIED', 'NOT_APPLICABLE']);
const policyEnums = new Set(['CANONICAL', 'ACCEPTED_ALTERNATE', 'LEGACY_NEEDS_MIGRATION', 'UNSUPPORTED']);
const playEnums = new Set(['OBSERVED_ACCEPTED', 'OBSERVED_REJECTED', 'DOCUMENTED_RULE_ACCEPTED', 'DOCUMENTED_RULE_REJECTED', 'UNVERIFIED', 'NOT_APPLICABLE']);

function parseTagLike(raw) {
  const parts = String(raw || '').split('-').filter(Boolean);
  const out = { language: '', script: '', region: '', variants: [] };
  if (!parts.length) return out;
  out.language = parts[0].toLowerCase();
  for (const p of parts.slice(1)) {
    if (!out.script && /^[A-Za-z]{4}$/.test(p)) out.script = p[0].toUpperCase() + p.slice(1).toLowerCase();
    else if (!out.region && /^([A-Za-z]{2}|\d{3})$/.test(p)) out.region = p.toUpperCase();
    else out.variants.push(p.toLowerCase());
  }
  return out;
}

if (registry.schemaVersion !== 1) fail('registry schemaVersion must be 1');
if (registry.datasetVersion !== dataset.datasetVersion) fail('registry datasetVersion does not match dataset');
for (const a of authorities.authorities || []) {
  if (!a.sha256 && !a.evidenceNote && !a.localToolSha256) { fail(`authority ${a.id} missing sha256/evidenceNote`); continue; }
  if (a.snapshot) {
    const snap = path.join(REF, a.snapshot);
    if (!fs.existsSync(snap)) fail(`authority ${a.id} missing snapshot ${a.snapshot}`);
    else if (a.sha256 && sha256File(snap) !== a.sha256) fail(`authority ${a.id} snapshot hash mismatch`);
  }
}
const profileById = new Map((registry.profiles || []).map(p => [p.id, p]));
if (profileById.size !== 4) fail(`expected 4 frozen profiles, got ${profileById.size}`);
for (const p of profileById.values()) {
  if (!['ANDROID_RES', 'COMPOSE_RESOURCES'].includes(p.kind)) fail(`bad profile kind ${p.id}`);
}
const datasetTags = Object.keys(dataset.languages).sort();
const registryTags = (registry.tags || []).map(t => t.internalTag);
const tagRecords = new Map((registry.tags || []).map(t => [t.internalTag, t]));
const groupById = new Map((registry.platformGroups || []).map(g => [g.id, g]));
for (const tag of datasetTags) if (!tagRecords.has(tag)) fail(`dataset tag missing from registry: ${tag}`);
if (new Set(registryTags).size !== registryTags.length) fail('duplicate registry tags');
for (const alias of inventory.sets.datasetAliasRows || []) {
  const rec = tagRecords.get(alias.tag);
  if (!rec || rec.datasetAliasOf !== alias.aliasOf) fail(`dataset alias mismatch for ${alias.tag}`);
}
const inventoryUnion = new Set();
for (const key of ['datasetTags', 'jdkLanguages', 'mapperSupportedExactTags', 'mapperByExactTagKeys', 'recommendationRowTags', 'recommendationOverrideTags', 'existingProjectForms', 'arbitraryTagExamples']) {
  for (const t of inventory.sets[key] || []) inventoryUnion.add(t);
}
for (const t of inventoryUnion) if (!tagRecords.has(t)) fail(`inventory tag missing from registry: ${t}`);
for (const t of registryTags) if (!inventoryUnion.has(t)) fail(`registry tag not reconciled in inventory: ${t}`);

const candidateById = new Map();
const candidateByKey = new Map();
const byGroupCandidates = new Map();
for (const tag of registry.tags || []) {
  if (!Array.isArray(tag.candidates) || tag.candidates.length === 0) { fail(`${tag.internalTag}: no candidates`); continue; }
  if (!tag.iana || typeof tag.iana.valid !== 'boolean') fail(`${tag.internalTag}: missing iana fields`);
  const seenForTag = new Set();
  for (const c of tag.candidates) {
    if (!c.id || candidateById.has(c.id)) fail(`duplicate/empty candidate id ${c.id}`);
    candidateById.set(c.id, c);
    if (!c.qualifier) fail(`${c.id}: qualifier missing`);
    else if (c.policyClass === 'UNSUPPORTED') {
      if (c.qualifier.startsWith('values-') && (tag.iana?.subtags?.variants?.length || tag.iana?.subtags?.extensions?.length || tag.iana?.subtags?.extlangs?.length)) {
        fail(`${c.id}: unsupported construct must not claim colliding values- platform qualifier`);
      }
    } else if (!c.qualifier.startsWith('values-')) fail(`${c.id}: supported candidate qualifier must start values-`);
    if (!profileById.has(c.profile)) fail(`${c.id}: unknown profile ${c.profile}`);
    else {
      const p = profileById.get(c.profile);
      if (p.kind !== c.kind) fail(`${c.id}: kind does not match profile kind`);
    }
    if (!runtimeEnums.has(c.runtimeStatus)) fail(`${c.id}: bad runtimeStatus`);
    if (!policyEnums.has(c.policyClass)) fail(`${c.id}: bad policyClass`);
    if (!playEnums.has(c.playStatus)) fail(`${c.id}: bad playStatus`);
    if (typeof c.syntaxValid !== 'boolean') fail(`${c.id}: syntaxValid must be boolean`);
    if (!Array.isArray(c.evidenceRefs) || c.evidenceRefs.length === 0) fail(`${c.id}: missing evidenceRefs`);
    if (!c.bcp47Tag) fail(`${c.id}: missing bcp47Tag`);
    const uniqueKey = `${tag.internalTag}|${c.kind}|${c.profile}|${c.qualifier}`;
    if (seenForTag.has(uniqueKey)) fail(`${tag.internalTag}: duplicate qualifier candidate ${uniqueKey}`);
    seenForTag.add(uniqueKey);
    const key = `${c.kind}|${c.profile}|${c.qualifier}`;
    if (!candidateByKey.has(key)) candidateByKey.set(key, []);
    candidateByKey.get(key).push(c);
    if (c.policyClass === 'CANONICAL') {
      if (!c.syntaxValid) fail(`${c.id}: canonical candidate has invalid syntax`);
      if (c.runtimeStatus !== 'VERIFIED_LOADS' && !(c.profile === 'COMPOSE_1_9' && c.runtimeStatus === 'RUNTIME_UNVERIFIED')) fail(`${c.id}: canonical candidate must load on its profile`);
      if (profileById.get(c.profile)?.playApplicable && !['OBSERVED_ACCEPTED', 'DOCUMENTED_RULE_ACCEPTED'].includes(c.playStatus)) fail(`${c.id}: canonical Android candidate lacks accepted Play rule/evidence`);
      if (!profileById.get(c.profile)?.playApplicable && c.playStatus !== 'NOT_APPLICABLE') fail(`${c.id}: Compose canonical must document Play notApplicable`);
    }
    if (c.policyClass === 'ACCEPTED_ALTERNATE') {
      if (!c.syntaxValid) fail(`${c.id}: accepted alternate has invalid syntax`);
      if (c.runtimeStatus !== 'VERIFIED_LOADS' && c.runtimeStatus !== 'RUNTIME_UNVERIFIED') fail(`${c.id}: accepted alternate has unexpected runtimeStatus`);
    }
    if (c.policyClass === 'LEGACY_NEEDS_MIGRATION') {
      const hasEvidence = c.syntaxValid === false || c.runtimeStatus === 'VERIFIED_DOES_NOT_LOAD' ||
        c.playStatus === 'OBSERVED_REJECTED' || c.playStatus === 'DOCUMENTED_RULE_REJECTED' ||
        (Array.isArray(c.evidenceRefs) && c.evidenceRefs.some(e => e.startsWith('research:') || e.startsWith('operator:') || e.startsWith('incident:')));
      if (!hasEvidence) fail(`${c.id}: legacy candidate without syntax/runtime/Play/operator migration evidence`);
    }
    if (c.policyClass === 'UNSUPPORTED' && c.playStatus === 'OBSERVED_ACCEPTED') fail(`${c.id}: unsupported observedAccepted conflict`);
    if (c.profile === 'COMPOSE_1_9' && c.kind === 'COMPOSE_RESOURCES' && c.qualifier.startsWith('values-b+') && c.qualifier.split('+').length > 2 && c.runtimeStatus !== 'RUNTIME_UNVERIFIED') {
      fail(`${c.id}: Compose 1.9 multi-segment b+ must be RUNTIME_UNVERIFIED`);
    }
    if (profileById.get(c.profile)?.playApplicable === false && c.kind === 'COMPOSE_RESOURCES' && c.playStatus !== 'NOT_APPLICABLE') fail(`${c.id}: Compose candidate must have playStatus NOT_APPLICABLE`);
    if (['CANONICAL', 'ACCEPTED_ALTERNATE'].includes(c.policyClass)) {
      if (tag.iana?.valid !== true) fail(`${c.id}: ${c.policyClass} candidate requires complete IANA-valid tag`);
      const subs = tag.iana?.subtags || {};
      if ((subs.variants || []).length || (subs.extensions || []).length || (subs.extlangs || []).length || subs.privateUse) {
        fail(`${c.id}: ${c.policyClass} candidate must not drop variant/extension/extlang/private-use subtags`);
      }
      const candParsed = parseTagLike(c.bcp47Tag);
      if ((subs.script || '') && candParsed.script !== subs.script) fail(`${c.id}: ${c.policyClass} candidate dropped/changed script ${subs.script} -> ${candParsed.script}`);
      if ((subs.region || '') && candParsed.region !== subs.region) fail(`${c.id}: ${c.policyClass} candidate dropped/changed region ${subs.region} -> ${candParsed.region}`);
      if ((subs.variants || []).length !== candParsed.variants.length || (subs.variants || []).some((v, i) => v !== candParsed.variants[i])) {
        fail(`${c.id}: ${c.policyClass} candidate silently dropped variant subtags`);
      }
    }
  }
}

// Unsupported construct qualifiers must not collide with a supported candidate qualifier.
const supportedQualifiers = new Set();
for (const c of candidateById.values()) {
  if (c.policyClass !== 'UNSUPPORTED') supportedQualifiers.add(`${c.kind}|${c.profile}|${c.qualifier}`);
}
for (const c of candidateById.values()) {
  if (c.policyClass === 'UNSUPPORTED' && supportedQualifiers.has(`${c.kind}|${c.profile}|${c.qualifier}`)) {
    fail(`${c.id}: UNSUPPORTED candidate collides with supported qualifier ${c.qualifier}`);
  }
}
// Explicit R1 regressions.
{
  const czr = tagRecords.get('czr');
  if (!czr) fail('regression: czr tag missing');
  else {
    if (czr.iana?.valid !== false) fail('regression: czr must have iana.valid=false');
    if ((czr.candidates || []).some(c => ['CANONICAL', 'ACCEPTED_ALTERNATE'].includes(c.policyClass))) fail('regression: czr must not have canonical/accepted candidate');
  }
  const variant = tagRecords.get('de-CH-1996');
  if (!variant) fail('regression: de-CH-1996 tag missing');
  else {
    if (variant.iana?.valid !== true) fail('regression: de-CH-1996 complete IANA tag must be valid');
    if ((variant.candidates || []).some(c => ['CANONICAL', 'ACCEPTED_ALTERNATE'].includes(c.policyClass))) fail('regression: de-CH-1996 must not collapse to canonical');
    if ((variant.candidates || []).some(c => c.qualifier === 'values-de-rCH')) fail('regression: de-CH-1996 collapsed to values-de-rCH');
  }
  const ext = tagRecords.get('en-US-u-ca-gregory');
  if (!ext) fail('regression: en-US-u-ca-gregory tag missing');
  else {
    if (ext.iana?.valid !== true) fail('regression: extension tag complete base must be IANA-valid');
    if ((ext.candidates || []).some(c => c.policyClass !== 'UNSUPPORTED')) fail('regression: extension tag must be unsupported');
    if ((ext.candidates || []).some(c => c.qualifier === 'values-en-rUS')) fail('regression: extension tag must not claim values-en-rUS');
  }
}

// Group checks: every group has one canonical candidate and no duplicate canonical outputs.
const canonicalOutputs = new Map();
for (const g of registry.platformGroups || []) {
  if (!profileById.has(g.profile)) fail(`group ${g.id}: unknown profile`);
  if (profileById.get(g.profile)?.kind !== g.kind) fail(`group ${g.id}: kind/profile mismatch`);
  const canonical = candidateById.get(g.canonicalCandidateId);
  if (!canonical) { fail(`group ${g.id}: canonicalCandidateId missing`); continue; }
  if (canonical.policyClass !== 'CANONICAL') fail(`group ${g.id}: canonicalCandidateId is not canonical`);
  if (canonical.kind !== g.kind || canonical.profile !== g.profile) fail(`group ${g.id}: canonical candidate kind/profile mismatch`);
  if (!g.internalAliases || !g.internalAliases.includes(g.defaultInternalTag)) fail(`group ${g.id}: defaultInternalTag missing from aliases`);
  for (const tag of datasetTags) {
    if (!tagRecords.get(tag).platformGroupIds.includes(g.id)) continue;
  }
  const outKey = `${g.kind}|${g.profile}|${canonical.qualifier}`;
  if (canonicalOutputs.has(outKey)) fail(`duplicate canonical output ${outKey} in ${canonicalOutputs.get(outKey)} and ${g.id}`);
  canonicalOutputs.set(outKey, g.id);
}
// Each tag/candidate belongs to a known group for its kind/profile.
for (const tag of registry.tags || []) {
  const ids = tag.platformGroupIds || [];
  for (const gid of ids) if (!groupById.has(gid)) fail(`${tag.internalTag}: unknown platformGroupId ${gid}`);
  for (const c of tag.candidates) {
    const g = (ids || []).map(id => groupById.get(id)).find(x => x && x.kind === c.kind && x.profile === c.profile);
    if (c.policyClass === 'UNSUPPORTED') continue;
    if (!g) fail(`${c.id}: no platform group for tag/kind/profile`);
    else if (!g.candidateIds.includes(c.id)) fail(`${c.id}: candidate not listed in group ${g.id}`);
  }
}

// Play evidence: observed accepted requires explicit probe evidence. No fabricated accepted entries.
for (const c of candidateById.values()) {
  if (c.playStatus === 'OBSERVED_ACCEPTED') {
    const hasProbe = c.evidenceRefs.some(e => /^probe:/.test(e)) && (play.ledger || []).some(l => l.status === 'observedAccepted' && c.evidenceRefs.includes(l.evidenceRef));
    if (!hasProbe) fail(`${c.id}: observedAccepted without exact probe evidence`);
  }
  if (c.playStatus === 'OBSERVED_REJECTED' && !c.evidenceRefs.some(e => e.startsWith('incident:') || e.startsWith('probe:'))) fail(`${c.id}: observedRejected without incident/probe evidence`);
}
if (!play.incident || !play.incident.evidenceRef) fail('play_evidence incident missing');

// Known authoritative outcomes required by the plan/inventory.
const required = [
  ['cnr', 'ANDROID_API_21', 'values-b+sr+Latn+ME', 'CANONICAL'],
  ['cnr-Latn', 'ANDROID_API_21', 'values-b+sr+Latn+ME', 'CANONICAL'],
  ['cnr-Cyrl', 'ANDROID_API_21', 'values-b+sr+Cyrl+ME', 'CANONICAL'],
  ['cnr', 'ANDROID_API_21', 'values-cnr', 'LEGACY_NEEDS_MIGRATION'],
  ['cnr-Latn', 'ANDROID_API_21', 'values-b+cnr+Latn', 'LEGACY_NEEDS_MIGRATION'],
  ['sr-ME', 'ANDROID_API_21', 'values-b+sr+Latn+ME', 'CANONICAL'],
  ['ckb', 'ANDROID_API_21', 'values-b+ckb', 'CANONICAL'],
  ['ndc-ZW', 'ANDROID_API_21', 'values-b+ndc+ZW', 'CANONICAL'],
  ['he', 'ANDROID_API_21', 'values-iw', 'CANONICAL'],
  ['id', 'ANDROID_API_21', 'values-in', 'CANONICAL'],
  ['yi', 'ANDROID_API_21', 'values-ji', 'CANONICAL'],
  ['mo', 'ANDROID_API_21', 'values-ro-rMD', 'CANONICAL'],
  ['bh', 'ANDROID_API_21', 'values-b+bih', 'CANONICAL'],
  ['zh-CN', 'ANDROID_API_21', 'values-zh-rCN', 'CANONICAL'],
  ['zh-TW', 'ANDROID_API_21', 'values-zh-rTW', 'CANONICAL'],
  ['zh-Hans', 'ANDROID_API_21', 'values-b+zh+Hans', 'CANONICAL'],
  ['zh-Hant', 'ANDROID_API_21', 'values-b+zh+Hant', 'CANONICAL'],
  ['cnr-Latn', 'COMPOSE_1_10', 'values-b+cnr+Latn', 'CANONICAL'],
  ['sr-ME', 'COMPOSE_1_10', 'values-b+sr+Latn+ME', 'CANONICAL'],
  ['de', 'ANDROID_API_21', 'values-de', 'CANONICAL'],
];
for (const [tag, profile, qualifier, policy] of required) {
  const rec = tagRecords.get(tag);
  const c = rec?.candidates.find(x => x.profile === profile && x.qualifier === qualifier);
  if (!c) fail(`required candidate missing: ${tag}/${profile}/${qualifier}`);
  else if (c.policyClass !== policy) fail(`required policy mismatch ${tag}/${profile}/${qualifier}: ${c.policyClass} != ${policy}`);
}

// Product copy guard for stale platform guidance removed by this implementation.
const copyFiles = [
  'src/main/kotlin/de/aarondietz/localizepipe/model/LanguageRecommendationModels.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/AddLanguageDialog.kt',
  'src/main/kotlin/de/aarondietz/localizepipe/ui/dialog/LanguageSettingsDialog.kt',
];
for (const rel of copyFiles) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  if (text.includes('values-b+cnr+Latn')) fail(`stale cnr Compose/Android guidance remains in ${rel}`);
  if (text.includes('Compatible with both Android and Compose')) fail(`stale cnr compatibility guidance remains in ${rel}`);
}

// Kotlin generated parity (authoritative generator --check also compares exact file bytes).
try {
  cp.execFileSync(process.execPath, [path.join(ROOT, 'eval/scripts/build_platform_locale_registry.js'), '--check'], { cwd: ROOT, stdio: 'pipe' });
} catch (e) {
  fail(`generated Kotlin parity check failed: ${(e.stderr || '').toString().trim()}`);
}

// Parity sampled via generated file text and registry counts.
const genPath = path.join(ROOT, 'src/main/kotlin/de/aarondietz/localizepipe/model/PlatformLocaleGenerated.kt');
if (!fs.existsSync(genPath)) fail('PlatformLocaleGenerated.kt missing');
else {
  const gen = fs.readFileSync(genPath, 'utf8');
  if (!gen.includes(`const val DATASET_VERSION: String = ${JSON.stringify(dataset.datasetVersion)}`)) fail('generated Kotlin dataset version mismatch');
  const rowCount = (gen.match(/PlatformLocaleCandidateRow\(/g) || []).length;
  if (rowCount !== candidateById.size) fail(`generated candidate row count ${rowCount} != registry ${candidateById.size}`);
}

function reportAndExit() {
  if (errors.length) {
    console.error(`platform locale registry check FAILED (${errors.length}):`);
    for (const e of errors.slice(0, 120)) console.error(`- ${e}`);
    process.exit(1);
  }
  console.log(`platform locale registry check OK: ${registry.tags.length} tags, ${registry.platformGroups.length} groups, ${candidateById.size} candidates, ${datasetTags.length} dataset tags reconciled`);
}
reportAndExit();
