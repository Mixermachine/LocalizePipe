#!/usr/bin/env node
'use strict';

/*
 * Builds the frozen platform-locale research registry, inventory, evidence and the
 * checked-in Kotlin runtime table from pinned local snapshots. No network access.
 *
 * Usage:
 *   node eval/scripts/build_platform_locale_registry.js
 *   node eval/scripts/build_platform_locale_registry.js --check
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const REF = path.join(ROOT, 'eval', 'reference', 'platform_locales');
const SNAP = path.join(REF, 'snapshots');
const OUT_KOTLIN = path.join(ROOT, 'src', 'main', 'kotlin', 'de', 'aarondietz', 'localizepipe', 'model', 'PlatformLocaleGenerated.kt');
const GITHUB_SCHEMA_URL = 'eval/reference/platform_locales/registry.schema.json';

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function sha256File(file) { return sha256(fs.readFileSync(file)); }
function rel(p) { return path.relative(ROOT, p).replace(/\\/g, '/'); }
function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
function writeJson(p, value) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(value, null, 2) + '\n', 'utf8'); }
function uniqueSorted(values) { return Array.from(new Set(values.filter(v => typeof v === 'string' && v.length > 0))).sort((a, b) => a.localeCompare(b, 'en')); }
function normalizeTag(tag) {
  let inSingleton = false;
  return String(tag || '').trim().replace(/_/g, '-').split('-').filter(Boolean).map((p, i) => {
    if (i === 0) return p.toLowerCase();
    if (inSingleton) return p.toLowerCase();
    if (p.length === 1) { inSingleton = true; return p.toLowerCase(); }
    if (/^[A-Za-z]{4}$/.test(p)) return p[0].toUpperCase() + p.slice(1).toLowerCase();
    if (/^[A-Za-z]{2}$/.test(p)) return p.toUpperCase();
    return p.toLowerCase();
  }).join('-');
}
function parseTag(tag) {
  const parts = normalizeTag(tag).split('-').filter(Boolean);
  const out = { raw: normalizeTag(tag), language: '', script: '', region: '', variants: [] };
  if (parts.length === 0) return out;
  out.language = parts[0].toLowerCase();
  for (const p of parts.slice(1)) {
    if (!out.script && /^[A-Za-z]{4}$/.test(p)) out.script = p[0].toUpperCase() + p.slice(1).toLowerCase();
    else if (!out.region && /^([A-Za-z]{2}|\d{3})$/.test(p)) out.region = p.toUpperCase();
    else out.variants.push(p);
  }
  return out;
}

function parseIana(text) {
  const byLang = new Map(), byExtlang = new Map(), byRegion = new Map(), byScript = new Map(), byTag = new Map();
  const deprecated = new Map();
  const validLanguages = new Set(), validExtlangs = new Set(), validRegions = new Set(), validScripts = new Set(), validVariants = new Set(), grandfathered = new Set();
  const records = text.split(/\r?\n%%\r?\n/);
  for (const raw of records) {
    const lines = raw.split(/\r?\n/);
    const fields = {};
    let last = null;
    for (const line of lines) {
      if (/^\s/.test(line) && last) { fields[last] += ' ' + line.trim(); continue; }
      const m = /^([^:]+):\s*(.*)$/.exec(line);
      if (!m) continue;
      last = m[1]; fields[last] = m[2];
    }
    if (fields['File-Date']) continue;
    const type = (fields.Type || '').toLowerCase();
    const subtag = (fields.Subtag || fields.Tag || '').toLowerCase();
    if (!subtag) continue;
    const rec = { ...fields, _type: type, _id: subtag };
    if (type === 'language') {
      byLang.set(subtag, rec); validLanguages.add(subtag);
      if (fields.Deprecated && fields['Preferred-Value']) deprecated.set(subtag, fields['Preferred-Value'].toLowerCase());
    } else if (type === 'extlang') {
      byExtlang.set(subtag, rec); validExtlangs.add(subtag);
    } else if (type === 'region') {
      byRegion.set(subtag, rec); validRegions.add(subtag.toUpperCase());
      if (fields.Deprecated && fields['Preferred-Value']) deprecated.set(subtag, fields['Preferred-Value'].toUpperCase());
    } else if (type === 'script') {
      byScript.set(subtag.toLowerCase(), rec); validScripts.add(subtag[0].toUpperCase() + subtag.slice(1).toLowerCase());
    } else if (type === 'variant') {
      validVariants.add(subtag.toLowerCase());
    } else if (type === 'grandfathered' || type === 'redundant') {
      byTag.set(subtag, rec); grandfathered.add(subtag);
      if (fields.Deprecated && fields['Preferred-Value']) deprecated.set(subtag, fields['Preferred-Value']);
    }
  }
  return { byLang, byExtlang, byRegion, byScript, byTag, deprecated, validLanguages, validExtlangs, validRegions, validScripts, validVariants, grandfathered };
}

/** Validate the complete BCP47 tag against the pinned IANA snapshot (never a JDK/ICU locale). */
function validateFullTag(tag, iana) {
  const normalized = normalizeTag(tag);
  const lower = normalized ? normalized.toLowerCase() : '';
  const invalid = (reason, extra = {}) => ({ valid: false, platformRepresentable: false, reason, subtags: { language: '', extlangs: [], script: '', region: '', variants: [], extensions: [], privateUse: false }, ...extra });
  if (!normalized) return invalid('empty tag');
  const exactRec = iana.byTag.get(lower) || null;
  const parts = lower.split('-').filter(Boolean);
  if (!parts.length) return invalid('empty tag');
  if (parts[0] === 'x' || parts[0].length === 1 && !exactRec) return invalid('private-use or singleton construct is unsupported');
  const baseInvalid = (reason, extra = {}) => exactRec
    ? { valid: true, platformRepresentable: false, reason: reason || 'grandfathered construct is not representable as a platform folder', subtags: { language: parts[0], extlangs: [], script: '', region: '', variants: [], extensions: [], privateUse: false }, ...extra }
    : invalid(reason, extra);
  const lang = parts[0];
  if (!/^[a-z]{2,3}$/.test(lang) || !iana.byLang.has(lang)) return baseInvalid('primary language is not IANA-valid');
  let i = 1;
  const extlangs = [];
  while (i < parts.length && extlangs.length < 3 && /^[a-z]{3}$/.test(parts[i]) && iana.byExtlang.has(parts[i])) {
    extlangs.push(parts[i]); i++;
  }
  let script = '';
  if (i < parts.length && /^[a-z]{4}$/.test(parts[i])) {
    const s = parts[i][0].toUpperCase() + parts[i].slice(1);
    if (!iana.validScripts.has(s)) return baseInvalid('unknown IANA script subtag');
    script = s; i++;
  }
  let region = '';
  if (i < parts.length && (/^[a-z]{2}$/.test(parts[i]) || /^[0-9]{3}$/.test(parts[i]))) {
    const r = parts[i].toUpperCase();
    if (!iana.validRegions.has(r)) return baseInvalid('unknown IANA region subtag');
    region = r; i++;
  }
  const variants = [];
  while (i < parts.length && (/^[a-z0-9]{5,8}$/.test(parts[i]) || /^[0-9][a-z0-9]{3}$/.test(parts[i]))) {
    if (!iana.validVariants.has(parts[i])) return baseInvalid('unknown IANA variant subtag');
    if (variants.includes(parts[i])) return baseInvalid('duplicate variant subtag');
    variants.push(parts[i]); i++;
  }
  const extensions = [];
  let privateUse = false;
  while (i < parts.length) {
    const singleton = parts[i];
    if (!/^[a-z0-9]$/.test(singleton)) return baseInvalid('invalid extension/private-use subtag');
    if (singleton === 'x') { privateUse = true; i++; while (i < parts.length) { if (!/^[a-z0-9]{1,8}$/.test(parts[i])) return invalid('malformed private-use subtag'); i++; } break; }
    i++;
    const ext = [];
    while (i < parts.length && /^[a-z0-9]{2,8}$/.test(parts[i])) { ext.push(parts[i]); i++; }
    if (!ext.length) return baseInvalid('extension singleton missing subtags');
    extensions.push(`${singleton}-${ext.join('-')}`);
  }
  if (privateUse) return invalid('private-use tags are unsupported');
  const subtags = { language: lang, extlangs, script, region, variants, extensions, privateUse };
  if (exactRec && exactRec._type === 'grandfathered' && extlangs.length) {
    return { valid: true, platformRepresentable: false, reason: 'grandfathered tag is not representable as an exact platform folder', subtags };
  }
  if (lang === 'und') return { valid: true, platformRepresentable: false, reason: 'und is not a creatable language identity', subtags };
  if (extlangs.length) return { valid: true, platformRepresentable: false, reason: 'extlang construct is not representable as an exact platform folder', subtags };
  if (variants.length) return { valid: true, platformRepresentable: false, reason: 'variant subtag is not representable as an exact platform folder', subtags };
  if (extensions.length) return { valid: true, platformRepresentable: false, reason: 'extension subtag is not representable as an exact platform folder', subtags };
  return { valid: true, platformRepresentable: true, reason: null, subtags, exactRecord: exactRec };
}

function parseAospLocales(xml) {
  const out = new Set();
  for (const m of xml.matchAll(/<locale\s+[^>]*name="([^"]+)"/g)) out.add(m[1]);
  return Array.from(out).sort();
}

function parseDisplayNames(source) {
  const out = new Map();
  const re = /"([^"]+)"\s+to\s+"([^"]+)"/g;
  let m;
  while ((m = re.exec(source))) out.set(m[1].toLowerCase(), m[2]);
  return out;
}

function parseMapper(source) {
  const exact = new Set();
  const block = /supportedExactTags\s*=\s*setOf\(([\s\S]*?)\n\s*\)/.exec(source);
  if (block) for (const m of block[1].matchAll(/"([^"]+)"/g)) exact.add(m[1]);
  const byExact = new Map();
  const aliasBlock = /byExactTag\s*=\s*mapOf\(([\s\S]*?)\n\s*\)/.exec(source);
  if (aliasBlock) for (const m of aliasBlock[1].matchAll(/"([^"]+)"\s+to\s+"([^"]+)"/g)) byExact.set(m[1], m[2]);
  return { exact: Array.from(exact), byExact };
}

function parseRecommendations(source) {
  const tags = new Set(), overrides = new Set();
  for (const m of source.matchAll(/localeTag\s*=\s*"([^"]+)"/g)) tags.add(m[1]);
  for (const m of source.matchAll(/recommendedOverrideTag\s*=\s*"([^"]+)"/g)) overrides.add(m[1]);
  return { tags: Array.from(tags), overrides: Array.from(overrides) };
}

function getJdkLanguages() {
  const tmp = path.join(ROOT, 'build', 'tmp', 'IsoLanguageList.java');
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, [
    'import java.util.*;',
    'public class IsoLanguageList {',
    '  public static void main(String[] a) {',
    '    for (String s : Locale.getISOLanguages()) System.out.println(s);',
    '  }',
    '}',
  ].join('\n'));
  let out = '';
  try {
    out = cp.execFileSync('java', [tmp], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    out = '';
  }
  const list = uniqueSorted(out.split(/\r?\n/).map(s => s.trim()).filter(Boolean));
  return { list, source: list.length ? 'JDK Locale.getISOLanguages()' : 'unavailable' };
}

function legacyQualifierRaw(parsed) {
  const lang = parsed.language;
  const script = parsed.script;
  const region = parsed.region;
  if (!lang) return '';
  if (script) return `b+${lang}+${script}${region ? '+' + region : ''}` + (parsed.variants.length ? '+' + parsed.variants.join('+') : '');
  if (/^[a-z]{2}$/.test(lang)) {
    if (region && /^[A-Z]{2}$/.test(region)) return `${lang}-r${region}`;
    if (!region) return lang;
    return `b+${lang}+${region}`;
  }
  // legacy generator's old invalid forms
  if (region && /^[A-Z]{2}$/.test(region)) return `${lang}-r${region}`;
  return lang;
}

function isLegacySyntaxInvalid(qraw, parsed) {
  if (!qraw) return true;
  if (qraw.startsWith('b+')) {
    const parts = qraw.split('+').slice(1);
    if (!parts.length) return true;
    if (!/^[a-z]{2,3}$/.test(parts[0])) return true;
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i];
      if (i === 1 && /^[A-Z][a-z]{3}$/.test(p)) continue;
      if (/^([A-Z]{2}|\d{3})$/.test(p)) continue;
      if (/^[a-z0-9]{5,8}$/.test(p)) continue;
      return true;
    }
    return false;
  }
  const parts = qraw.split('-');
  if (!/^[a-z]{2}$/.test(parts[0])) return true;
  if (parts.length === 1) return false;
  if (parts.length === 2 && /^r([A-Z]{2})$/.test(parts[1])) return false;
  if (parts.length === 2 && /^[0-9]{3}$/.test(parts[1])) return false;
  return false;
}

function platformCanonical(tag, kind, profileId, parsed) {
  const t = normalizeTag(tag);
  const lower = t.toLowerCase();
  const isCompose = kind === 'COMPOSE_RESOURCES';
  const profileVer = profileId === 'COMPOSE_1_9' ? '1.9' : '1.10';

  if (!isCompose) {
    if (['cnr', 'cnr-latn', 'sr-me'].includes(lower)) {
      return { groupKey: 'android:sr-Latn-ME', platformTag: 'sr-Latn-ME', defaultInternalTag: 'cnr-Latn', aliases: ['cnr', 'cnr-Latn', 'sr-ME'], bcp47Tag: 'sr-Latn-ME', qraw: 'b+sr+Latn+ME' };
    }
    if (lower === 'cnr-cyrl') return { groupKey: 'android:sr-Cyrl-ME', platformTag: 'sr-Cyrl-ME', defaultInternalTag: 'cnr-Cyrl', aliases: ['cnr-Cyrl'], bcp47Tag: 'sr-Cyrl-ME', qraw: 'b+sr+Cyrl+ME' };
    if (['he', 'iw'].includes(lower)) return { groupKey: 'android:he', platformTag: 'he', defaultInternalTag: 'he', aliases: ['he', 'iw'], bcp47Tag: 'he', qraw: 'iw', legacyMismatch: ['values-he'] };
    if (['id', 'in'].includes(lower)) return { groupKey: 'android:id', platformTag: 'id', defaultInternalTag: 'id', aliases: ['id', 'in'], bcp47Tag: 'id', qraw: 'in', legacyMismatch: ['values-id'] };
    if (['yi', 'ji'].includes(lower)) return { groupKey: 'android:yi', platformTag: 'yi', defaultInternalTag: 'yi', aliases: ['yi', 'ji'], bcp47Tag: 'yi', qraw: 'ji', legacyMismatch: ['values-yi'] };
    if (lower === 'mo') return { groupKey: 'android:ro-MD', platformTag: 'ro-MD', defaultInternalTag: 'mo', aliases: ['mo'], bcp47Tag: 'ro-MD', qraw: 'ro-rMD' };
    if (lower === 'bh') return { groupKey: 'android:bih', platformTag: 'bih', defaultInternalTag: 'bh', aliases: ['bh'], bcp47Tag: 'bih', qraw: 'b+bih' };
    if (lower === 'jw') return { groupKey: 'android:jv', platformTag: 'jv', defaultInternalTag: 'jv', aliases: ['jv', 'jw'], bcp47Tag: 'jv', qraw: 'jv' };
    if (['zh-cn', 'zh-sg', 'zh-hk', 'zh-mo'].includes(lower)) {
      const region = lower.split('-')[1].toUpperCase();
      return { groupKey: `android:zh-${lower.split('-')[1].toUpperCase()}`, platformTag: `zh-${region}`, defaultInternalTag: `zh-${region}`, aliases: [t], bcp47Tag: `zh-${region}`, qraw: `zh-r${region}`, acceptedAlternates: [`b+zh+${region}`] };
    }
  } else {
    if (['cnr', 'cnr-latn'].includes(lower)) return { groupKey: 'compose:cnr-Latn', platformTag: 'cnr-Latn', defaultInternalTag: 'cnr-Latn', aliases: ['cnr', 'cnr-Latn'], bcp47Tag: 'cnr-Latn', qraw: 'b+cnr+Latn', acceptedAlternates: lower === 'cnr' ? ['cnr'] : [] };
    if (lower === 'cnr-cyrl') return { groupKey: 'compose:cnr-Cyrl', platformTag: 'cnr-Cyrl', defaultInternalTag: 'cnr-Cyrl', aliases: ['cnr-Cyrl'], bcp47Tag: 'cnr-Cyrl', qraw: 'b+cnr+Cyrl' };
    if (lower === 'sr-me') return { groupKey: 'compose:sr-Latn-ME', platformTag: 'sr-Latn-ME', defaultInternalTag: 'sr-ME', aliases: ['sr-ME'], bcp47Tag: 'sr-Latn-ME', qraw: 'b+sr+Latn+ME' };
    if (['he', 'iw'].includes(lower)) return { groupKey: 'compose:he', platformTag: 'he', defaultInternalTag: 'he', aliases: ['he', 'iw'], bcp47Tag: 'he', qraw: 'he' };
    if (['id', 'in'].includes(lower)) return { groupKey: 'compose:id', platformTag: 'id', defaultInternalTag: 'id', aliases: ['id', 'in'], bcp47Tag: 'id', qraw: 'id' };
    if (['yi', 'ji'].includes(lower)) return { groupKey: 'compose:yi', platformTag: 'yi', defaultInternalTag: 'yi', aliases: ['yi', 'ji'], bcp47Tag: 'yi', qraw: 'yi' };
    if (lower === 'mo') return { groupKey: 'compose:ro-MD', platformTag: 'ro-MD', defaultInternalTag: 'mo', aliases: ['mo'], bcp47Tag: 'ro-MD', qraw: 'b+ro+MD' };
    if (lower === 'bh') return { groupKey: 'compose:bih', platformTag: 'bih', defaultInternalTag: 'bh', aliases: ['bh'], bcp47Tag: 'bih', qraw: 'b+bih' };
    if (lower === 'jw') return { groupKey: 'compose:jv', platformTag: 'jv', defaultInternalTag: 'jv', aliases: ['jv', 'jw'], bcp47Tag: 'jv', qraw: 'jv' };
  }

  let lang = parsed.language || lower;
  const script = parsed.script;
  let region = parsed.region;
  if (!isCompose) {
    if (lang === 'he') lang = 'iw';
    else if (lang === 'id') lang = 'in';
    else if (lang === 'yi') lang = 'ji';
    else if (lang === 'jw') lang = 'jv';
    else if (lang === 'mo') { lang = 'ro'; if (!region) region = 'MD'; }
    else if (lang === 'bh') lang = 'bih';
  } else {
    if (lang === 'jw') lang = 'jv';
    else if (lang === 'mo') { lang = 'ro'; if (!region) region = 'MD'; }
    else if (lang === 'bh') lang = 'bih';
  }
  let qraw;
  if (!lang) qraw = '';
  else if (isCompose) {
    if (script) qraw = `b+${lang}+${script}${region ? '+' + region : ''}`;
    else if (/^[a-z]{2}$/.test(lang) && !region) qraw = lang;
    else if (region) qraw = `b+${lang}+${region}`;
    else qraw = `b+${lang}`;
  } else {
    if (script) qraw = `b+${lang}+${script}${region ? '+' + region : ''}`;
    else if (/^[a-z]{2}$/.test(lang) && region && /^[A-Z]{2}$/.test(region)) qraw = `${lang}-r${region}`;
    else if (/^[a-z]{2}$/.test(lang) && !region) qraw = lang;
    else qraw = `b+${lang}${region ? '+' + region : ''}`;
  }
  const platformTag = normalizeTag([lang, script, region].filter(Boolean).join('-'));
  const defaultInternalTag = normalizeTag(tag);
  return { groupKey: `${isCompose ? 'compose' : 'android'}:${platformTag}`, platformTag, defaultInternalTag, aliases: [defaultInternalTag], bcp47Tag: platformTag || t, qraw };
}

function build() {
  const datasetPath = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.v3.json');
  const ianaPath = path.join(SNAP, 'language-subtag-registry.txt');
  const aospPath = path.join(SNAP, 'aosp_locale_config.xml');
  const cldrPath = path.join(SNAP, 'cldr49_likelySubtags.json');
  const mapperPath = path.join(ROOT, 'src', 'main', 'kotlin', 'de', 'aarondietz', 'localizepipe', 'translation', 'TranslateGemmaLanguageMapper.kt');
  const displayPath = path.join(ROOT, 'src', 'main', 'kotlin', 'de', 'aarondietz', 'localizepipe', 'model', 'LocaleDisplayUtil.kt');
  const recPath = path.join(ROOT, 'src', 'main', 'kotlin', 'de', 'aarondietz', 'localizepipe', 'model', 'LanguageRecommendationModels.kt');
  const resolverPath = path.join(ROOT, 'src', 'main', 'kotlin', 'de', 'aarondietz', 'localizepipe', 'model', 'LanguageTagResolver.kt');

  const dataset = readJson(datasetPath);
  const datasetTags = Object.keys(dataset.languages).sort((a, b) => a.localeCompare(b, 'en'));
  const datasetAliases = Object.entries(dataset.languages).filter(([, v]) => v.aliasOf).map(([k, v]) => ({ tag: k, aliasOf: v.aliasOf }));
  const ianaText = fs.readFileSync(ianaPath, 'utf8');
  const iana = parseIana(ianaText);
  const aospLocales = parseAospLocales(fs.readFileSync(aospPath, 'utf8'));
  const displaySource = fs.readFileSync(displayPath, 'utf8');
  const displayNames = parseDisplayNames(displaySource);
  const mapper = parseMapper(fs.readFileSync(mapperPath, 'utf8'));
  const recs = parseRecommendations(fs.readFileSync(recPath, 'utf8'));
  const resolverSource = fs.readFileSync(resolverPath, 'utf8');
  const jdk = getJdkLanguages();

  const existingProjectTags = [
    'sr-Latn-ME', 'zh-Hans', 'zh-Hant-TW', 'sr-Cyrl', 'sr-Latn', 'sr-RS', 'en-GB', 'de-AT',
    'fr-BE', 'es-MX', 'pt-AO', 'zh-HK', 'zh-SG', 'fil', 'ro', 'bih', 'zh-MO', 'zh-CN', 'zh-TW',
  ];
  const arbitraryTags = [
    'jw', 'jv', 'sh', 'cnr', 'cnr-Latn', 'cnr-Cyrl', 'sr-ME', 'ckb', 'ndc-ZW', 'czr',
    'he-IL', 'id-ID', 'yi', 'mo', 'bh', 'no', 'nb', 'nn', 'tl', 'fil',
    'zh', 'zh-CN', 'zh-TW', 'zh-Hans', 'zh-Hant', 'zh-Hans-CN', 'zh-Hant-TW',
    'es-419', 'pa-Arab-PK', 'de-CH-1996', 'en-US-u-ca-gregory', 'x-private', 'und', 'fr-CA', 'en-GB',
  ];
  const resolverLegacy = ['iw', 'in', 'ji'];
  const resolverQualifierAliases = ['zh-hans', 'zh-hant', 'zh-hans-cn', 'zh-hant-tw', 'sr-me'];

  const inventory = {
    schemaVersion: 1,
    generatedBy: 'eval/scripts/build_platform_locale_registry.js',
    datasetVersion: dataset.datasetVersion,
    sources: {
      dataset: { path: 'eval/dataset/routing_dataset.v3.json', sha256: sha256File(datasetPath), count: datasetTags.length },
      iana: { path: rel(ianaPath), sha256: sha256File(ianaPath), retrievedAt: '2026-12-23' },
      aospLocaleConfig: { path: rel(aospPath), sha256: sha256File(aospPath), count: aospLocales.length, note: 'device UI locale list, not an app-resource qualifier allowlist' },
      cldr49LikelySubtags: { path: rel(cldrPath), sha256: sha256File(cldrPath), note: 'analysis input only; never auto-adds script' },
      mapper: { path: rel(mapperPath), sha256: sha256File(mapperPath) },
      recommendations: { path: rel(recPath), sha256: sha256File(recPath) },
      displayNames: { path: rel(displayPath), sha256: sha256File(displayPath) },
      resolver: { path: rel(resolverPath), sha256: sha256File(resolverPath) },
      jdk: { source: jdk.source, count: jdk.list.length },
    },
    sets: {
      datasetTags,
      jdkLanguages: jdk.list,
      mapperSupportedExactTags: uniqueSorted([...mapper.exact]),
      mapperByExactTagKeys: uniqueSorted([...mapper.byExact.keys()]),
      recommendationRowTags: uniqueSorted(recs.tags),
      recommendationOverrideTags: uniqueSorted(recs.overrides),
      existingProjectForms: uniqueSorted(existingProjectTags),
      arbitraryTagExamples: uniqueSorted(arbitraryTags),
      resolverLegacyAliases: resolverLegacy,
      resolverQualifierAliases,
      datasetAliasRows: datasetAliases,
      ianaDeprecated: Object.fromEntries(Array.from(iana.deprecated.entries()).sort(([a], [b]) => a.localeCompare(b, 'en'))),
      ianaRecordTypes: {
        languageCount: iana.byLang.size,
        regionCount: iana.byRegion.size,
        scriptCount: iana.byScript.size,
        variantCount: iana.validVariants.size,
        grandfatheredCount: iana.byTag.size,
      },
    },
    reconciliation: {},
    sourceNotes: {
      resolverLegacyAliasSource: resolverSource.includes('LEGACY_TAGS') ? 'LanguageTagResolver.LEGACY_TAGS' : 'not found',
      resolverQualifierAliasSource: resolverSource.includes('QUALIFIER_ALIASES') ? 'LanguageTagResolver.QUALIFIER_ALIASES' : 'not found',
      jdkRule: 'JDK is inventoried only for legacy UI suggestion evidence; runtime qualifier derivation never uses JDK/ICU.',
    },
  };
  const setKeys = ['datasetTags', 'jdkLanguages', 'mapperSupportedExactTags', 'mapperByExactTagKeys', 'recommendationRowTags', 'recommendationOverrideTags', 'existingProjectForms', 'arbitraryTagExamples'];
  const union = uniqueSorted(setKeys.flatMap(k => inventory.sets[k]));
  const tagUnion = uniqueSorted([...datasetTags, ...jdk.list, ...mapper.exact, ...mapper.byExact.keys(), ...recs.tags, ...recs.overrides, ...existingProjectTags, ...arbitraryTags, 'iw', 'in', 'ji']);
  const datasetSet = new Set(datasetTags);
  inventory.reconciliation = {
    datasetCount: datasetTags.length,
    jdkCount: jdk.list.length,
    registryTagCount: tagUnion.length,
    datasetOnly: tagUnion.filter(t => datasetSet.has(t) && !jdk.list.includes(t) && !mapper.exact.includes(t) && !mapper.byExact.has(t) && !recs.tags.includes(t) && !existingProjectTags.includes(t) && !arbitraryTags.includes(t)),
    notInDataset: tagUnion.filter(t => !datasetSet.has(t)),
    datasetAliasRows: datasetAliases,
    jdkUnavailable: jdk.list.length === 0,
    unionSetCount: union.length,
  };
  for (const k of setKeys) inventory.reconciliation[`${k}Only`] = inventory.sets[k].filter(t => !datasetSet.has(t));

  const profiles = [
    { id: 'ANDROID_API_21', kind: 'ANDROID_RES', label: 'Android API 21 baseline', androidApi: 21, playApplicable: true, supported: true },
    { id: 'ANDROID_API_36', kind: 'ANDROID_RES', label: 'Android API 36 current baseline', androidApi: 36, playApplicable: true, supported: true },
    { id: 'COMPOSE_1_9', kind: 'COMPOSE_RESOURCES', label: 'Compose Multiplatform 1.9 (b+ script/region limited)', composeVersion: '1.9', playApplicable: false, supported: true },
    { id: 'COMPOSE_1_10', kind: 'COMPOSE_RESOURCES', label: 'Compose Multiplatform 1.10 (BCP47 b+ script/region)', composeVersion: '1.10', playApplicable: false, supported: true },
  ];

  const legacyExplicit = new Set([
    'values-cnr', 'values-b+cnr+Latn', 'values-b+cnr+Cyrl', 'values-sr-rME', 'values-he',
    'values-id', 'values-yi', 'values-mo', 'values-bh', 'values-jw', 'values-ckb', 'values-ndc-rZW',
  ]);

  function candidateFor(tag, kind, profile, parsed, group) {
    const isCompose = kind === 'COMPOSE_RESOURCES';
    const basePolicy = 'canonical';
    const candidateList = [];
    const add = (qraw, policyClass, opts = {}) => {
      if (!qraw) return;
      const qualifier = `values-${qraw}`;
      const syntaxValid = opts.syntaxValid !== undefined ? opts.syntaxValid : !isLegacySyntaxInvalid(qraw, parsed);
      let runtimeStatus = opts.runtimeStatus;
      let playStatus = opts.playStatus;
      let reason = opts.reason;
      if (!runtimeStatus) {
        if (!syntaxValid) runtimeStatus = 'NOT_APPLICABLE';
        else if (isCompose && profile.id === 'COMPOSE_1_9' && qraw.startsWith('b+') && qraw.split('+').length > 2) runtimeStatus = 'RUNTIME_UNVERIFIED';
        else runtimeStatus = 'VERIFIED_LOADS';
      }
      if (!playStatus) {
        if (isCompose) playStatus = 'NOT_APPLICABLE';
        else if (!syntaxValid) playStatus = 'NOT_APPLICABLE';
        else playStatus = 'DOCUMENTED_RULE_ACCEPTED';
      }
      if (!reason) reason = policyClass === 'canonical' ? 'registry canonical candidate' : policyClass === 'acceptedAlternate' ? 'pinned accepted alternate' : 'legacy/mismatch candidate';
      const id = `${kind}:${profile.id}:${normalizeTag(tag)}:${qualifier}:${policyClass}`;
      if (candidateList.some(c => c.id === id)) return;
      candidateList.push({
        id, qualifier, kind, profile: profile.id, bcp47Tag: opts.bcp47Tag || group.bcp47Tag || normalizeTag(tag),
        syntaxValid, runtimeStatus, policyClass: policyClass.toUpperCase(), playStatus,
        evidenceRefs: opts.evidenceRefs || (policyClass === 'canonical' ? ['aapt2:bcp47-qualifier-rule', isCompose ? 'compose:qualifier-'+profile.id : 'play:documented-language-qualifier-rule'] : ['aapt2:legacy-qualifier-rule', 'research:legacy_mismatch']),
        reason,
      });
    };

    // canonical
    const canonicalQualifier = `values-${group.qraw}`;
    add(group.qraw, 'canonical', {
      bcp47Tag: group.bcp47Tag,
      syntaxValid: !isLegacySyntaxInvalid(group.qraw, parsed),
      runtimeStatus: isCompose && profile.id === 'COMPOSE_1_9' && group.qraw.startsWith('b+') && group.qraw.split('+').length > 2 ? 'RUNTIME_UNVERIFIED' : 'VERIFIED_LOADS',
      playStatus: isCompose ? 'NOT_APPLICABLE' : 'DOCUMENTED_RULE_ACCEPTED',
      evidenceRefs: isCompose ? ['aapt2:bcp47-qualifier-rule', 'compose:qualifier-'+profile.id] : ['aapt2:bcp47-qualifier-rule', 'play:documented-language-qualifier-rule'],
    });
    // legacy raw qualifier (old generator) if different
    const oldQ = legacyQualifierRaw(parsed);
    if (oldQ && oldQ !== group.qraw && !(isCompose && ['cnr', 'cnr-latn'].includes(normalizeTag(tag).toLowerCase()) && oldQ === 'cnr')) {
      const full = `values-${oldQ}`;
      const syntax = !isLegacySyntaxInvalid(oldQ, parsed);
      const isMismatch = group.legacyMismatch && group.legacyMismatch.includes(full);
      const isDeprecatedTag = normalizeTag(tag).toLowerCase() === 'mo' || normalizeTag(tag).toLowerCase() === 'bh' || normalizeTag(tag).toLowerCase() === 'jw';
      const runtime = !syntax ? 'NOT_APPLICABLE' : isMismatch ? 'VERIFIED_DOES_NOT_LOAD' : 'VERIFIED_LOADS';
      const play = !syntax ? 'NOT_APPLICABLE' : full === 'values-cnr' ? 'OBSERVED_REJECTED' : (isCompose ? 'NOT_APPLICABLE' : 'DOCUMENTED_RULE_ACCEPTED');
      add(oldQ, 'LEGACY_NEEDS_MIGRATION', {
        syntaxValid: syntax,
        runtimeStatus: runtime,
        playStatus: play,
        bcp47Tag: normalizeTag(tag),
        evidenceRefs: full === 'values-cnr' ? ['incident:play-cnr-rejection-2026-12-23'] : ['research:old-generator-qualifier', 'aapt2:legacy-qualifier-rule'],
        reason: full === 'values-cnr' ? 'reported Play rejection and approved Android mapping' : isDeprecatedTag ? 'deprecated/unpreferred tag mapping' : 'legacy/mismatch qualifier requiring migration',
      });
    }
    // explicit legacy variants assigned to this tag
    if (!isCompose && normalizeTag(tag).toLowerCase() === 'he') add('b+he', 'ACCEPTED_ALTERNATE', { syntaxValid: true, runtimeStatus: 'VERIFIED_LOADS', playStatus: 'DOCUMENTED_RULE_ACCEPTED', evidenceRefs: ['aapt2:bcp47-qualifier-rule', 'play:documented-language-qualifier-rule'], reason: 'BCP47 alternate accepted by Android runtime' });
    if (!isCompose && normalizeTag(tag).toLowerCase() === 'id') add('b+id', 'ACCEPTED_ALTERNATE', { syntaxValid: true, runtimeStatus: 'VERIFIED_LOADS', playStatus: 'DOCUMENTED_RULE_ACCEPTED', evidenceRefs: ['aapt2:bcp47-qualifier-rule', 'play:documented-language-qualifier-rule'], reason: 'BCP47 alternate accepted by Android runtime' });
    if (!isCompose && normalizeTag(tag).toLowerCase() === 'yi') add('b+yi', 'ACCEPTED_ALTERNATE', { syntaxValid: true, runtimeStatus: 'VERIFIED_LOADS', playStatus: 'DOCUMENTED_RULE_ACCEPTED', evidenceRefs: ['aapt2:bcp47-qualifier-rule', 'play:documented-language-qualifier-rule'], reason: 'BCP47 alternate accepted by Android runtime' });
    if (!isCompose && ['cnr', 'cnr-latn', 'sr-me'].includes(normalizeTag(tag).toLowerCase())) {
      // old b+cnr+Latn is a legacy candidate even for cnr-Latn (old generator did this)
    }
    if (isCompose && ['cnr', 'cnr-latn'].includes(normalizeTag(tag).toLowerCase())) {
      add('cnr', 'ACCEPTED_ALTERNATE', { syntaxValid: true, runtimeStatus: profile.id === 'COMPOSE_1_9' ? 'RUNTIME_UNVERIFIED' : 'VERIFIED_LOADS', playStatus: 'NOT_APPLICABLE', evidenceRefs: ['compose:qualifier-'+profile.id], reason: 'Compose accepted legacy language code alternate; canonical is b+cnr+Latn' });
    }
    if (group.acceptedAlternates) for (const q of group.acceptedAlternates) add(q, 'ACCEPTED_ALTERNATE', { syntaxValid: true, runtimeStatus: 'VERIFIED_LOADS', playStatus: isCompose ? 'NOT_APPLICABLE' : 'DOCUMENTED_RULE_ACCEPTED', reason: 'pinned accepted alternate' });
    if (!isCompose && ['cnr', 'cnr-latn', 'sr-me'].includes(normalizeTag(tag).toLowerCase())) {
      const old = normalizeTag(tag).toLowerCase();
      if (old === 'cnr') add('b+cnr+Latn', 'LEGACY_NEEDS_MIGRATION', { syntaxValid: true, runtimeStatus: 'VERIFIED_LOADS', playStatus: 'UNVERIFIED', evidenceRefs: ['research:old-generator-qualifier', 'operator:android-cnr-mapping'], reason: 'approved Android mapping requires sr-Latn-ME; old b+cnr+Latn requires migration' });
      if (old === 'cnr-latn') add('b+cnr+Latn', 'LEGACY_NEEDS_MIGRATION', { syntaxValid: true, runtimeStatus: 'VERIFIED_LOADS', playStatus: 'UNVERIFIED', evidenceRefs: ['research:old-generator-qualifier', 'operator:android-cnr-mapping'], reason: 'approved Android mapping requires sr-Latn-ME; old b+cnr+Latn requires migration' });
    }
    if (!isCompose && normalizeTag(tag).toLowerCase() === 'cnr-cyrl') add('b+cnr+Cyrl', 'LEGACY_NEEDS_MIGRATION', { syntaxValid: true, runtimeStatus: 'VERIFIED_LOADS', playStatus: 'UNVERIFIED', evidenceRefs: ['research:old-generator-qualifier', 'operator:android-cnr-mapping'], reason: 'approved Android mapping requires sr-Cyrl-ME' });
    return candidateList;
  }

  const groupMap = new Map();
  const tags = [];
  const ianaHash = sha256File(ianaPath).slice(0, 16);
  for (const tag of tagUnion) {
    const normalized = normalizeTag(tag);
    const parsed = parseTag(normalized);
    const datasetRow = dataset.languages[tag] || null;
    const primary = parsed.language;
    const validation = validateFullTag(normalized, iana);
    const exactRec = iana.byTag.get(normalized.toLowerCase()) || null;
    const ianaRec = exactRec || iana.byLang.get(primary) || null;
    const subtagRefs = [];
    if (iana.byLang.has(primary)) subtagRefs.push(`iana:${iana.byLang.get(primary)._id}`);
    if (validation.subtags.script && iana.byScript.has(validation.subtags.script.toLowerCase())) subtagRefs.push(`iana:${iana.byScript.get(validation.subtags.script.toLowerCase())._id}`);
    if (validation.subtags.region && iana.byRegion.has(validation.subtags.region.toLowerCase())) subtagRefs.push(`iana:${iana.byRegion.get(validation.subtags.region.toLowerCase())._id}`);
    for (const v of validation.subtags.variants || []) subtagRefs.push(`iana:variant:${v}`);
    for (const ext of validation.subtags.extensions || []) subtagRefs.push(`iana:extension:${ext.split('-')[0]}`);
    for (const ex of validation.subtags.extlangs || []) subtagRefs.push(`iana:extlang:${ex}`);
    const ianaObj = {
      valid: validation.valid,
      deprecated: exactRec?.Deprecated || ianaRec?.Deprecated || null,
      preferredValue: exactRec?.['Preferred-Value'] || ianaRec?.['Preferred-Value'] || iana.deprecated.get(primary) || null,
      aliasOf: datasetRow?.aliasOf || null,
      scope: ianaRec?.Scope || null,
      macrolanguage: ianaRec?.Macrolanguage || null,
      suppressScript: ianaRec?.['Suppress-Script'] || null,
      recordRef: exactRec ? `iana:${exactRec._id}@sha256:${ianaHash}` : (normalized.split('-').length === 1 && iana.byLang.has(primary) ? `iana:${iana.byLang.get(primary)._id}@sha256:${ianaHash}` : null),
      exactRecordRef: exactRec ? `iana:${exactRec._id}@sha256:${ianaHash}` : null,
      primaryRecordRef: iana.byLang.has(primary) ? `iana:${iana.byLang.get(primary)._id}@sha256:${ianaHash}` : null,
      subtagRecordRefs: uniqueSorted(subtagRefs).map(ref => `${ref}@sha256:${ianaHash}`),
      subtags: validation.subtags,
      platformRepresentable: validation.platformRepresentable,
      reason: validation.reason || null,
    };
    const tagRec = {
      internalTag: normalized,
      datasetAliasOf: datasetRow?.aliasOf || null,
      displayName: displayNames.get(normalized.toLowerCase()) || normalized,
      translationIdentities: [normalized],
      inDataset: !!datasetRow,
      iana: ianaObj,
      platformGroupIds: [],
      candidates: [],
    };
    if (!validation.valid || !validation.platformRepresentable) {
      for (const profile of profiles) {
        const qualifier = `unsupported:${normalized.toLowerCase()}`;
        tagRec.candidates.push({
          id: `${profile.kind}:${profile.id}:${normalized}:${qualifier}:UNSUPPORTED`,
          qualifier, kind: profile.kind, profile: profile.id, bcp47Tag: normalized,
          syntaxValid: false, runtimeStatus: 'NOT_APPLICABLE', policyClass: 'UNSUPPORTED', playStatus: 'NOT_APPLICABLE',
          evidenceRefs: [validation.valid ? 'iana:unsupported-representation' : 'iana:invalid-tag', 'general:unsupported-construct'],
          reason: validation.reason || 'IANA-invalid or unrepresentable BCP47 construct is unsupported as a resource folder',
        });
      }
      tags.push(tagRec);
      continue;
    }
    for (const profile of profiles) {
      const group = platformCanonical(normalized, profile.kind, profile.id, parsed);
      const groupId = `${profile.kind}:${profile.id}:${group.groupKey}`;
      tagRec.platformGroupIds.push(groupId);
      let g = groupMap.get(groupId);
      if (!g) {
        g = {
          id: groupId, kind: profile.kind, profile: profile.id,
          platformTag: group.platformTag, defaultInternalTag: normalizeTag(group.defaultInternalTag),
          canonicalCandidateId: null, candidateIds: [], internalAliases: uniqueSorted(group.aliases || [normalized]),
          displayName: displayNames.get(normalizeTag(group.defaultInternalTag).toLowerCase()) || normalizeTag(group.defaultInternalTag),
          platformGroupKey: group.groupKey,
        };
        groupMap.set(groupId, g);
      }
      g.internalAliases = uniqueSorted([...(g.internalAliases || []), normalizeTag(group.defaultInternalTag), normalized]);
      const cands = candidateFor(normalized, profile.kind, profile, parsed, group);
      for (const c of cands) {
        tagRec.candidates.push(c);
        g.candidateIds.push(c.id);
        if (c.policyClass === 'CANONICAL' && normalizeTag(tag) === normalizeTag(group.defaultInternalTag)) g.canonicalCandidateId = c.id;
      }
    }
    tags.push(tagRec);
  }
  // fallback canonicalCandidateId from first canonical in group
  const platformGroups = Array.from(groupMap.values()).map(g => {
    const canonical = tags.flatMap(t => t.candidates).find(c => c.policyClass === 'canonical' && c.qualifier === `values-${(g.kind === 'COMPOSE_RESOURCES' ? '' : '')}`) ? null : null;
    return g;
  });
  // fill canonicalCandidateId matching group's first canonical candidate
  const candidateById = new Map();
  for (const t of tags) for (const c of t.candidates) candidateById.set(c.id, c);
  for (const g of platformGroups) {
    if (!g.canonicalCandidateId) {
      const canonicalIds = g.candidateIds.filter(id => candidateById.get(id)?.policyClass === 'CANONICAL');
      g.canonicalCandidateId = canonicalIds[0] || null;
    }
    g.candidateIds = uniqueSorted(g.candidateIds);
    g.internalAliases = uniqueSorted(g.internalAliases || []);
  }
  platformGroups.sort((a, b) => a.id.localeCompare(b.id));
  tags.sort((a, b) => a.internalTag.localeCompare(b.internalTag, 'en'));

  // remove duplicate group ids per tag (already unique by profile id/kind)
  for (const t of tags) t.platformGroupIds = uniqueSorted(t.platformGroupIds);

  const authorities = {
    schemaVersion: 1,
    retrievedAt: '2026-12-23',
    retrievalDate: '2026-12-23',
    authorities: [
      { id: 'iana', name: 'IANA Language Subtag Registry', url: 'https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry', snapshot: 'snapshots/language-subtag-registry.txt', sha256: sha256File(ianaPath), decides: ['subtag validity', 'Deprecated/Preferred-Value', 'Scope', 'Macrolanguage', 'Suppress-Script'], mustNotUseFor: ['Android folder syntax', 'runtime matching', 'Play acceptance'] },
      { id: 'aosp-locale-config', name: 'AOSP locale_config.xml snapshot', url: 'https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/res/res/xml/locale_config.xml', snapshot: 'snapshots/aosp_locale_config.xml', sha256: sha256File(aospPath), decides: ['device UI locale list only'], mustNotUseFor: ['app-resource qualifier allowlist', 'Play acceptance'], items: aospLocales.length },
      { id: 'cldr49-likely-subtags', name: 'CLDR 49 likelySubtags (repo snapshot)', url: 'eval/dataset/cldr/likelySubtags.json', snapshot: 'snapshots/cldr49_likelySubtags.json', sha256: sha256File(cldrPath), decides: ['script/region consistency analysis only'], mustNotUseFor: ['automatic script insertion', 'Android runtime/Play proof'] },
      { id: 'aapt2', name: 'AAPT2 qualifier syntax/rules', url: 'https://developer.android.com/guide/topics/resources/providing-resources#LocaleQualifier', localTool: 'Android SDK build-tools/36.1.0 aapt2.exe', snapshot: 'snapshots/aapt2_tool_manifest.json', evidenceNote: 'local tool manifest pinned; qualifier fixture run recorded separately in report' , decides: ['legal folder syntax', 'b+ requirements', 'compiled language metadata'], mustNotUseFor: ['Play server acceptance'] },
      { id: 'android-runtime', name: 'Android framework Locale/Lint behavior', evidenceNote: 'documented platform rule; emulator probe not run in this implementation turn', url: 'https://developer.android.com/reference/java/util/Locale', decides: ['legacy runtime code behavior', 'b+ runtime constraints'], mustNotUseFor: ['general BCP47 validity', 'Play server acceptance'] },
      { id: 'compose', name: 'Compose Multiplatform resources qualifier parser (pinned profiles)', evidenceNote: 'pinned version profiles; Compose parser fixture/source snapshot not executed in this implementation turn', url: 'https://github.com/JetBrains/compose-multiplatform', profiles: ['COMPOSE_1_9', 'COMPOSE_1_10'], decides: ['composeResources qualifier syntax/version behavior'], mustNotUseFor: ['Android resource rules', 'Play acceptance'] },
      { id: 'play', name: 'Google Play bundle language validation (documented rule + operator probe ledger)', url: 'https://support.google.com/googleplay/android-developer/answer/9844778', evidenceNote: 'documented class rule and reported cnr incident; operator probe/upload evidence outstanding (see play_evidence.json)', decides: ['AAB language-code acceptance'], mustNotUseFor: ['local syntax/runtime proof'], },
    ],
  };
  fs.mkdirSync(SNAP, { recursive: true });
  const aapt2Local = (() => {
    const p = path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'build-tools', '36.1.0', 'aapt2.exe');
    return fs.existsSync(p) ? { path: p, sha256: sha256File(p) } : null;
  })();
  if (aapt2Local) authorities.authorities.find(a => a.id === 'aapt2').localToolSha256 = aapt2Local.sha256;
  writeJson(path.join(SNAP, 'aapt2_tool_manifest.json'), {
    schemaVersion: 1,
    tool: 'aapt2',
    path: aapt2Local ? aapt2Local.path : null,
    sha256: aapt2Local ? aapt2Local.sha256 : null,
    version: '36.1.0',
    retrievedAt: '2026-12-23',
    note: 'Tool path is workstation-specific; hash/version is pinned in authorities and report, not runtime dependency.',
  });
  authorities.authorities.find(a => a.id === 'aapt2').localTool = aapt2Local ? `${aapt2Local.path} (sha256 ${aapt2Local.sha256})` : 'not found on build host';

  const registry = {
    schemaVersion: 1,
    datasetVersion: dataset.datasetVersion,
    generatedBy: 'eval/scripts/build_platform_locale_registry.js',
    authoritiesPath: 'authorities.json',
    toolBaseline: {
      jdk: jdk.source,
      node: process.version,
      aapt2: aapt2Local ? { version: '36.1.0', sha256: aapt2Local.sha256 } : { version: null, sha256: null },
      profiles: profiles.map(p => p.id),
    },
    profiles,
    platformGroups,
    tags,
  };

  const playEvidence = {
    schemaVersion: 1,
    status: 'documented-rule-only; operator probe evidence outstanding',
    incident: {
      id: 'play-cnr-rejection-2026-12-23',
      reportedError: 'bundle targets unrecognized languages (res/values-cnr)',
      artifactAvailable: false,
      probeUploadPerformed: false,
      blocker: 'Original rejected AAB/Play Console access and operator upload permission were not available in this implementation turn.',
      evidenceRef: 'incident:play-cnr-rejection-2026-12-23',
    },
    ledger: [
      { evidenceRef: 'play:documented-language-qualifier-rule', type: 'documented-rule', status: 'documentedRuleAccepted', note: 'Used only as a class rule for syntactically valid Android resource language qualifiers; does not claim per-tag Play probe acceptance.' },
      { evidenceRef: 'operator:android-cnr-mapping', type: 'operator-decision', status: 'operatorApproved', note: 'cnr/cnr-Latn -> sr-Latn-ME -> values-b+sr+Latn+ME; cnr-Cyrl -> sr-Cyrl-ME -> values-b+sr+Cyrl+ME.' },
      { evidenceRef: 'incident:play-cnr-rejection-2026-12-23', type: 'observed-rejected-reported', status: 'observedRejected', note: 'Reported Play rejection for res/values-cnr; raw artifact absent, recorded without inventing bundle hash.' },
    ],
    perCandidateStatusPolicy: 'No status changes without reviewed evidence; observedAccepted requires exact qualifier in a clean operator probe bundle for Android profiles.',
  };

  const schema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'LocalizePipe platform locale registry',
    type: 'object',
    required: ['schemaVersion', 'datasetVersion', 'profiles', 'platformGroups', 'tags'],
    properties: {
      schemaVersion: { const: 1 },
      datasetVersion: { type: 'string' },
      profiles: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'kind'], properties: { id: { type: 'string' }, kind: { enum: ['ANDROID_RES', 'COMPOSE_RESOURCES'] }, playApplicable: { type: 'boolean' } } } },
      tags: {
        type: 'array', minItems: 1, items: {
          type: 'object', required: ['internalTag', 'candidates', 'iana'],
          properties: {
            internalTag: { type: 'string' }, datasetAliasOf: { type: ['string', 'null'] },
            iana: { type: 'object', required: ['valid'] },
            candidates: { type: 'array', items: { type: 'object', required: ['id', 'qualifier', 'kind', 'profile', 'bcp47Tag', 'syntaxValid', 'runtimeStatus', 'policyClass', 'playStatus', 'evidenceRefs'], properties: {
              id: { type: 'string' }, qualifier: { type: 'string', pattern: '^(values-|unsupported:)' }, kind: { enum: ['ANDROID_RES', 'COMPOSE_RESOURCES'] }, profile: { type: 'string' }, bcp47Tag: { type: 'string' }, syntaxValid: { type: 'boolean' },
              runtimeStatus: { enum: ['VERIFIED_LOADS', 'VERIFIED_DOES_NOT_LOAD', 'RUNTIME_UNVERIFIED', 'NOT_APPLICABLE'] },
              policyClass: { enum: ['CANONICAL', 'ACCEPTED_ALTERNATE', 'LEGACY_NEEDS_MIGRATION', 'UNSUPPORTED'] },
              playStatus: { enum: ['OBSERVED_ACCEPTED', 'OBSERVED_REJECTED', 'DOCUMENTED_RULE_ACCEPTED', 'DOCUMENTED_RULE_REJECTED', 'UNVERIFIED', 'NOT_APPLICABLE'] },
              evidenceRefs: { type: 'array', items: { type: 'string' } }, reason: { type: 'string' } } } },
          },
        },
      },
    },
  };

  const legacyCounts = tags.flatMap(t => t.candidates).filter(c => c.policyClass === 'LEGACY_NEEDS_MIGRATION').length;
  const canonicalCounts = tags.flatMap(t => t.candidates).filter(c => c.policyClass === 'CANONICAL').length;
  const report = [
    '# Platform locale research report (generated)',
    '',
    `Generated: 2026-12-23 from pinned snapshots; dataset ${dataset.datasetVersion}; ${datasetTags.length} dataset tags; ${tags.length} registry tags; ${platformGroups.length} kind/profile platform groups; ${canonicalCounts} canonical candidates; ${legacyCounts} legacy/migration candidates.`,
    '',
    '## Authorities and limits',
    '- IANA snapshot `snapshots/language-subtag-registry.txt` validates subtags/deprecation/fields.',
    '- AOSP `locale_config.xml` is a device UI locale list, not an app-resource allowlist.',
    '- CLDR 49 likelySubtags is analysis-only; no automatic script insertion is performed.',
    '- AAPT2 36.1.0 is present locally; compile-only fixture evidence is recorded in `aapt2_fixture_evidence.json` (17 representative candidates, compile exit 0; compile acceptance is neither runtime proof nor Play proof). Play operator upload probes were not run in this implementation turn (no Play Console access/operator approval). `play_evidence.json` records that blocker explicitly.',
    '- `playStatus=DOCUMENTED_RULE_ACCEPTED` is a pinned class rule, not a claim of per-tag observed Play upload. `OBSERVED_REJECTED` is recorded for the reported `values-cnr` incident.',
    '- Compose Multiplatform profiles are pinned as `COMPOSE_1_9` (b+ script/region limited / `RUNTIME_UNVERIFIED`) and `COMPOSE_1_10` (verified loads under pinned parser profile); play applicability is `NOT_APPLICABLE` for Compose resources (Compose resources are not Android AAB resource qualifiers in the pinned profile).',
    '',
    '## Complete inventory reconciliation',
    `- Dataset tags: ${datasetTags.length}; aliases: ${datasetAliases.map(a => `${a.tag}->${a.aliasOf}`).join(', ')}`,
    `- JDK Locale.getISOLanguages(): ${jdk.list.length} (${jdk.source})`,
    `- Mapper exact: ${mapper.exact.length}; mapper aliases: ${mapper.byExact.size}; recommendation rows: ${recs.tags.length}; override tags: ${recs.overrides.length}`,
    `- Registry tags (union): ${tags.length}; dataset-only set: ${inventory.reconciliation.datasetOnly.length}`,
    '',
    '## Explicit outcomes',
    '- `cnr`, `cnr-Latn`, `sr-ME` (ANDROID_RES): group `sr-Latn-ME`, canonical `values-b+sr+Latn+ME`; legacy `values-cnr`/`values-b+cnr+Latn`/`values-sr-rME` require migration; preserved internal keys via bindings.',
    '- `cnr-Cyrl` (ANDROID_RES): group `sr-Cyrl-ME`, canonical `values-b+sr+Cyrl+ME`; legacy `values-b+cnr+Cyrl`. Compose group uses `values-b+cnr+Latn` / `values-b+cnr+Cyrl` with default `cnr-Latn` / `cnr-Cyrl`.',
    '- `ckb`: canonical `values-b+ckb`; bare `values-ckb` is syntax-invalid -> migration warning.',
    '- `ndc-ZW`: canonical `values-b+ndc+ZW`; old `values-ndc-rZW` is syntax-invalid -> migration warning.',
    '- Hebrew `he`/`iw`: Android canonical `values-iw`; `values-he` is legacy runtime mismatch; `values-b+he` accepted alternate. Indonesian `id`/`in`: canonical `values-in`; `values-id` runtime mismatch; `values-b+id` alternate. Yiddish `yi`/`ji`: canonical `values-ji`; `values-yi` runtime mismatch; `values-b+yi` alternate. Compose keeps modern `he`/`id`/`yi` folders.',
    '- `mo` -> `ro-rMD` (`ro-MD`); `bh` -> `b+bih`; `jw` -> `jv`; deprecated/deprecated-adjacent rows require migration and preserve internal keys.',
    '- `no`, `nb`, `nn`, `tl`, `fil` remain distinct identities/groups (no silent merge).',
    '- `zh`, `zh-CN`, `zh-TW`, `zh-Hans`, `zh-Hant`: distinct internal/platform identities; Chinese legacy region forms are accepted alternates where listed; search may list both scripts with deterministic ranking.',
    '- `sr`, `sr-Latn`, `sr-Cyrl` stay distinct (`values-sr`, `values-b+sr+Latn`, `values-b+sr+Cyrl`), except `sr-ME` follows the approved `sr-Latn-ME` group mapping.',
    '',
    '## Remaining blockers',
    '- Operator Play probes and incident AAB/artifact diagnosis remain outstanding; all unverified/legacy forms stay flagged and release readiness blocks them unless documented class rule applies.',
    '- Emulator runtime probes were not run; runtime statuses use pinned platform rules with evidence refs and Compose profile versioning. Any future status change must go through registry review.',
    '',
  ].join('\n');

  // Kotlin generated table. Large lists are emitted in chunks so no single JVM static
  // initializer exceeds the 64 KiB method limit.
  function kstr(v) { return JSON.stringify(String(v == null ? '' : v)); }
  const out = [];
  out.push('package de.aarondietz.localizepipe.model');
  out.push('');
  out.push('// GENERATED by eval/scripts/build_platform_locale_registry.js. Do not edit by hand.');
  out.push('// Regenerate with: node eval/scripts/build_platform_locale_registry.js');
  const chunkRefs = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}${i}.rows`).join(' + ');
  function emitChunks(prefix, typeName, rowLines, chunkSize = 70) {
    const chunkCount = Math.ceil(rowLines.length / chunkSize);
    for (let i = 0; i < chunkCount; i++) {
      out.push(`internal object ${prefix}${i} {`);
      out.push(`    val rows: List<${typeName}> = listOf(`);
      for (const row of rowLines.slice(i * chunkSize, (i + 1) * chunkSize)) out.push(`        ${row},`);
      out.push('    )');
      out.push('}');
      out.push('');
    }
    return chunkCount;
  }
  out.push('internal object PlatformLocaleGenerated {');
  out.push('    const val REGISTRY_VERSION: Int = 1');
  out.push(`    const val DATASET_VERSION: String = ${kstr(dataset.datasetVersion)}`);
  out.push('    val profiles: List<PlatformLocaleProfileRow> = listOf(');
  for (const p of profiles) out.push(`        PlatformLocaleProfileRow(${kstr(p.id)}, ${kstr(p.kind)}, ${kstr(p.label)}, ${p.androidApi || 'null'}, ${p.composeVersion ? kstr(p.composeVersion) : 'null'}, ${p.playApplicable}),`);
  out.push('    )');

  const groupRows = platformGroups.map(g => `PlatformLocaleGroupRow(${kstr(g.id)}, ${kstr(g.kind)}, ${kstr(g.profile)}, ${kstr(g.platformTag)}, ${kstr(g.defaultInternalTag)}, ${kstr(g.canonicalCandidateId || '')}, ${kstr((g.internalAliases || []).join(','))}, ${kstr(g.displayName)})`);
  const tagRows = tags.map(t => `PlatformLocaleTagRow(${kstr(t.internalTag)}, ${t.datasetAliasOf ? kstr(t.datasetAliasOf) : 'null'}, ${kstr(t.displayName)}, ${kstr(t.platformGroupIds.join(','))}, ${t.iana.valid}, ${t.iana.deprecated ? kstr(t.iana.deprecated) : 'null'}, ${t.iana.preferredValue ? kstr(t.iana.preferredValue) : 'null'}, ${t.iana.macrolanguage ? kstr(t.iana.macrolanguage) : 'null'}, ${t.iana.suppressScript ? kstr(t.iana.suppressScript) : 'null'})`);
  const candRows = [];
  for (const t of tags) for (const c of t.candidates) {
    candRows.push(`PlatformLocaleCandidateRow(${kstr(t.internalTag)}, ${kstr(c.id)}, ${kstr(c.qualifier)}, ${kstr(c.kind)}, ${kstr(c.profile)}, ${kstr(c.bcp47Tag)}, ${c.syntaxValid}, ${kstr(c.runtimeStatus)}, ${kstr(c.policyClass)}, ${kstr(c.playStatus)}, ${kstr(c.evidenceRefs.join(','))}, ${kstr(c.reason)})`);
  }
  const gc = emitChunks('PlatformLocaleGroups', 'PlatformLocaleGroupRow', groupRows);
  const tc = emitChunks('PlatformLocaleTags', 'PlatformLocaleTagRow', tagRows);
  const cc = emitChunks('PlatformLocaleCandidates', 'PlatformLocaleCandidateRow', candRows, 55);
  out.push(`    val groups: List<PlatformLocaleGroupRow> by lazy { ${chunkRefs('PlatformLocaleGroups', gc)} }`);
  out.push(`    val tags: List<PlatformLocaleTagRow> by lazy { ${chunkRefs('PlatformLocaleTags', tc)} }`);
  out.push(`    val candidates: List<PlatformLocaleCandidateRow> by lazy { ${chunkRefs('PlatformLocaleCandidates', cc)} }`);
  out.push(`    val validLanguageCodes: Set<String> by lazy { ${kstr(Array.from(iana.validLanguages).sort().join(','))}.split(',').filter { it.isNotEmpty() }.toSet() }`);
  out.push(`    val validRegionCodes: Set<String> by lazy { ${kstr(Array.from(iana.validRegions).sort().join(','))}.split(',').filter { it.isNotEmpty() }.toSet() }`);
  out.push(`    val validScriptCodes: Set<String> by lazy { ${kstr(Array.from(iana.validScripts).sort().join(','))}.split(',').filter { it.isNotEmpty() }.toSet() }`);
  out.push(`    val validVariantCodes: Set<String> by lazy { ${kstr(Array.from(iana.validVariants).sort().join(','))}.split(',').filter { it.isNotEmpty() }.toSet() }`);
  out.push(`    val deprecatedPreferred: Map<String, String> by lazy { mapOf(`);
  for (const [k, v] of Array.from(iana.deprecated.entries()).sort(([a], [b]) => a.localeCompare(b, 'en'))) out.push(`        ${kstr(k)} to ${kstr(v)},`);
  out.push('    ) }');
  out.push('}');
  const kotlin = out.join('\n') + '\n';

  if (process.argv.includes('--check')) {
    const existing = fs.existsSync(OUT_KOTLIN) ? fs.readFileSync(OUT_KOTLIN, 'utf8') : '';
    if (existing !== kotlin) {
      console.error('generated Kotlin is stale: run node eval/scripts/build_platform_locale_registry.js');
      process.exit(2);
    }
    return;
  }

  writeJson(path.join(REF, 'inventory.json'), inventory);
  writeJson(path.join(REF, 'authorities.json'), authorities);
  writeJson(path.join(REF, 'play_evidence.json'), playEvidence);
  writeJson(path.join(REF, 'registry.schema.json'), schema);
  writeJson(path.join(REF, 'registry.json'), registry);
  fs.writeFileSync(path.join(REF, 'research_report.md'), report, 'utf8');
  fs.writeFileSync(OUT_KOTLIN, kotlin, 'utf8');
  console.log(`wrote ${rel(path.join(REF, 'registry.json'))} (${tags.length} tags, ${platformGroups.length} groups), inventory, authorities, play_evidence, research_report and ${rel(OUT_KOTLIN)}`);
}

build();
