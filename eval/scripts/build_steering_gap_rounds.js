#!/usr/bin/env node
'use strict';
/**
 * build_steering_gap_rounds.js — Phase 1 authoring for the steering judgement-gap plan (0 judge calls).
 *
 * Reads the frozen ledger + dataset and writes:
 *   - eval/steering/arms_gapW<1..5>.json, _cand, _base + eval/runs/steering-gapW wave dirs
 *   - eval/steering/arms_gapN<1..6>.json, _cand, _base + eval/runs/steering-gapN wave dirs
 *   - eval/steering/steering_gap_round_manifest.json (the per-wave cell -> candidate/baseline plan)
 *
 * Every candidate records a playbook shape and targeted defect (Phase 0-pre). Fresh texts use the five
 * evidence-backed positive shapes only; existing pool texts are harvested when they are unjudged, lint-plausible,
 * meet baseline+3 words and match the selected shape.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { resolveLanguageName } = require('./lib/language_names');

const ROOT = path.resolve(__dirname, '..', '..');
const LEDGER_PATH = path.join(ROOT, 'eval', 'steering', 'steering_attempt_ledger.json');
const STABILITY = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const CUSTOM_PATH = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const PROFILES_PATH = path.join(ROOT, 'eval', 'steering', 'script_profiles.json');
const OUT_MANIFEST = path.join(ROOT, 'eval', 'steering', 'steering_gap_round_manifest.json');
const FAMILIES = ['index-translate-9b', 'translategemma-12b'];
const ALL_FAMILIES = ['index-translate-9b', 'translategemma-12b', 'translategemma-27b', 'index-translate-35b'];
const EXPECTED_MODEL = { 'index-translate-9b': 'index-translate:9b-opt', 'translategemma-12b': 'translategemma:12b-opt' };
const SHAPE_AXIS = {
  'abstract-format': 'structural',
  'language-script-anchor': 'script-language',
  'orthography-morphology': 'grammar',
  'terminology-register': 'terminology',
  'completeness-structure': 'omission',
};
const SHAPES = Object.keys(SHAPE_AXIS);
function defectForShape(shape) {
  return shape === 'abstract-format' ? 'format'
    : shape === 'language-script-anchor' ? 'script'
    : shape === 'orthography-morphology' ? 'grammar'
    : shape === 'completeness-structure' ? 'omission'
    : 'meaning';
}
// Evidence prephase (multiscript_final_2026-12-10): no usable baseline on either family; do not script-pin.
const UNDELIVERABLE_CELLS = new Set([
  'pi-Deva|index-translate-9b', 'pi-Deva|translategemma-12b',
  'pi-Mymr|index-translate-9b', 'pi-Mymr|translategemma-12b',
  'pi-Sinh|index-translate-9b', 'pi-Sinh|translategemma-12b',
  'pi-Thai|index-translate-9b', 'pi-Thai|translategemma-12b',
  'unr-Beng|index-translate-9b', 'unr-Beng|translategemma-12b',
  'unr-Deva|index-translate-9b', 'unr-Deva|translategemma-12b',
  'bjn-Arab|index-translate-9b', 'bjn-Arab|translategemma-12b',
  'kk-Arab|index-translate-9b', 'kk-Arab|translategemma-12b',
  'mg-Arab|index-translate-9b', 'mg-Arab|translategemma-12b',
  'ff-Adlm|index-translate-9b', 'ff-Adlm|translategemma-12b',
  'ff-Arab|index-translate-9b', 'ff-Arab|translategemma-12b',
  'so-Arab|index-translate-9b', 'so-Arab|translategemma-12b',
  'ha-Arab|index-translate-9b', 'ha-Arab|translategemma-12b',
  'tg-Arab|index-translate-9b', 'tg-Arab|translategemma-12b',
  'ug-Cyrl|index-translate-9b', 'ug-Cyrl|translategemma-12b',
  'sd-Khoj|index-translate-9b', 'sd-Khoj|translategemma-12b',
  'sd-Sind|index-translate-9b', 'sd-Sind|translategemma-12b',
  'iu-Latn|index-translate-9b', 'iu-Latn|translategemma-12b',
  'ku-Arab|index-translate-9b', 'ku-Arab|translategemma-12b',
  'ku-Cyrl|index-translate-9b', 'ku-Cyrl|translategemma-12b',
  'ku-Yezi|index-translate-9b', 'ku-Yezi|translategemma-12b',
  'uz-Arab|index-translate-9b', 'uz-Arab|translategemma-12b',
  'tt-Latn|index-translate-9b', 'tk-Cyrl|index-translate-9b',
  'az-Arab|index-translate-9b', 'az-Arab|translategemma-12b',
  'ber-Tfng|index-translate-9b', 'ber-Tfng|translategemma-12b',
]);
const CANDIDATE_ARM = ['C1', 'C2'];

const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = s => crypto.createHash('sha256').update(String(s == null ? '' : s), 'utf8').digest('hex');
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
const wc = s => words(s).length;

const ledger = readJson(LEDGER_PATH);
const dataset = readJson(STABILITY);
const custom = readJson(CUSTOM_PATH);
const profiles = readJson(PROFILES_PATH)['profiles'] || {};
const languages = dataset.languages || {};

const ARROW = /(->|=>|\u2192|\u21d2)/;
const NEGATIVE = /\b(never|avoid|don'?t|do not|does not|must not|mustn'?t|should not|shouldn'?t|without|cannot|can'?t|no)\b/i;
// Mirrors the formal lint gate's mechanical rules; the corpus-word and phrase checks run in lint_steering_arms.js.
const roughLintOk = t => Boolean(t && t.trim()) && wc(t) <= 70 && !ARROW.test(t) && !/["\u201c\u201d\u2018\u2019]/.test(t) && !NEGATIVE.test(t);

// ---- English language names from metadata + language_names resolver -------------------------------
const metaNames = new Map();
function walkMetaNames() {
  const runsDir = path.join(ROOT, 'eval', 'runs');
  for (const run of fs.readdirSync(runsDir)) {
    const metaDir = path.join(runsDir, run, 'meta');
    if (!fs.existsSync(metaDir) || !fs.statSync(metaDir).isDirectory()) continue;
    for (const fam of fs.readdirSync(metaDir)) {
      const fd = path.join(metaDir, fam);
      if (!fs.statSync(fd).isDirectory()) continue;
      for (const f of fs.readdirSync(fd)) {
        if (!f.endsWith('.json')) continue;
        try {
          const m = readJson(path.join(fd, f));
          if (m && m.tag && m.language && !metaNames.has(m.tag)) metaNames.set(m.tag, m.language);
        } catch { /* ignore */ }
      }
    }
  }
}
walkMetaNames();
const universal = fs.existsSync(path.join(ROOT, 'eval', 'dataset', 'universal_elevation_candidates.json'))
  ? readJson(path.join(ROOT, 'eval', 'dataset', 'universal_elevation_candidates.json')) : {};
// Explicit corrections for legacy/CLDR names that would otherwise leak a tag, a parenthetical legacy label, or
// a duplicate language name into the candidate directive.
const LANGUAGE_NAME_OVERRIDES = {
  iw: 'Hebrew',
  ji: 'Yiddish',
  tw: 'Twi',
  ak: 'Akan',
  'xsr-Deva': 'Sherpa',
  cr: 'Cree',
  oj: 'Ojibwe',
};
function cleanLanguageName(raw, tag = null) {
  let n = String(raw || '').trim();
  n = n.replace(/\s*\([^)]*\blegacy\b[^)]*\)\s*/gi, ' ');
  if (tag) {
    const sn = scriptName(tag);
    if (sn) {
      const escaped = sn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      n = n.replace(new RegExp(`\\s*\\([^)]*${escaped}[^)]*\\)\\s*`, 'gi'), ' ');
    }
  }
  return n.replace(/\s+/g, ' ').trim();
}
function langName(tag) {
  if (LANGUAGE_NAME_OVERRIDES[tag]) return LANGUAGE_NAME_OVERRIDES[tag];
  const candidates = [
    metaNames.get(tag),
    universal[tag] && universal[tag].name,
    custom[tag] && custom[tag].name,
    languages[tag] && languages[tag].displayName,
  ];
  for (const c of candidates) {
    const cleaned = cleanLanguageName(c, tag);
    const r = resolveLanguageName(tag, cleaned || '');
    const name = cleanLanguageName(r.name, tag);
    if (name && r.source !== 'tag' && name !== tag && !/^[A-Za-z]{2,3}(-[A-Za-z0-9]+)+$/.test(name)) return name;
  }
  const base = tag.split('-')[0];
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'language' }).of(base);
    if (dn && dn !== base && !/^[a-z]{2,3}$/.test(dn)) return dn;
  } catch { /* ignore */ }
  return LANGUAGE_NAME_OVERRIDES[base] || base;
}
const SCRIPT_NAMES = {
  Latn: 'Latin', Cyrl: 'Cyrillic', Arab: 'Arabic', Hebr: 'Hebrew', Grek: 'Greek', Armn: 'Armenian',
  Geor: 'Georgian', Deva: 'Devanagari', Beng: 'Bengali', Guru: 'Gurmukhi', Gujr: 'Gujarati', Orya: 'Odia',
  Taml: 'Tamil', Telu: 'Telugu', Knda: 'Kannada', Mlym: 'Malayalam', Sinh: 'Sinhala', Thai: 'Thai',
  Laoo: 'Lao', Mymr: 'Myanmar', Khmr: 'Khmer', Tibt: 'Tibetan', Mong: 'Mongolian', Hang: 'Hangul',
  Hani: 'Han', Jpan: 'Japanese', Kore: 'Korean', Hans: 'Simplified Chinese', Hant: 'Traditional Chinese',
  Ethi: 'Ethiopic', Thaa: 'Thaana', Nkoo: 'NKo', Tfng: 'Tifinagh', Adlm: 'Adlam', Olck: 'Ol Chiki',
  Cakm: 'Chakma', Khoj: 'Khojki', Sind: 'Sindhi', Yezi: 'Yezidi', Rohg: 'Hanifi Rohingya',
  Limb: 'Limbu', Mtei: 'Meitei Mayek', Saur: 'Saurashtra', Wara: 'Warang Citi', Kthi: 'Kaithi',
  Cher: 'Cherokee', Cans: 'Canadian syllabics', Bali: 'Balinese', Java: 'Javanese',
  Sund: 'Sundanese', Cham: 'Cham', Shrd: 'Sharada', Takr: 'Takri', Avst: 'Avestan', Yiii: 'Yi',
  Talu: 'New Tai Lue', Lana: 'Tai Tham', Tale: 'Tai Le', Thai: 'Thai', Laoo: 'Lao', Khmr: 'Khmer',
  Mymr: 'Myanmar', Qaag: 'Zawgyi', Zinh: 'inherited',
};
function scriptName(tag) {
  const p = profiles[tag] || {};
  const codes = (p.expectedScriptCodes && p.expectedScriptCodes.length) ? p.expectedScriptCodes : (p.expectedScripts || p.cldrUiScripts || []);
  for (const raw of codes) {
    const key = String(raw || '').trim();
    if (!key || /^(other|unknown|zxx)$/i.test(key)) continue;
    const mapped = SCRIPT_NAMES[key] || SCRIPT_NAMES[key.replace(/^[a-z]/, c => c.toUpperCase())] || null;
    if (mapped && !/^(other|unknown)$/i.test(mapped)) return mapped;
    // A full English script name from expectedScripts is usable directly unless it is a bare code.
    if (/^[A-Z][a-z]+(?: [A-Z][a-z]+)*$/.test(key) && !/^[A-Z][a-z]{3}$/.test(key)) return key;
  }
  return null;
}

// ---- baseline defect classification --------------------------------------------------------------
const GROUPED_CODES = {
  script: new Set(['wrong_language', 'not_translation', 'untranslated', 'currency_or_number']),
  format: new Set(['format_markup', 'missing', 'added-tag', 'tag-count-mismatch', 'tag-mismatch', 'reordered',
    'positional-index-mismatch', 'positional-conversion-mismatch', 'icu-structure-mismatch', 'placeholder']),
  omission: new Set(['omission', 'truncation']),
  meaning: new Set(['meaning']),
  grammar: new Set(['grammar']),
  register: new Set(['register']),
};
const SHAPE_FOR_GROUP = {
  script: 'language-script-anchor',
  format: 'abstract-format',
  omission: 'completeness-structure',
  meaning: 'terminology-register',
  grammar: 'orthography-morphology',
  register: 'terminology-register',
};
function baselineVerdict(tag, family) {
  const sel = languages[tag] && languages[tag].cells && languages[tag].cells[family] && languages[tag].cells[family].selected;
  if (!sel) return null;
  const run = String(sel.sourceRun || '').replace(/^v3:/, '');
  const p = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3', family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;
  try {
    const v = readJson(p);
    if (sel.v3 && sel.v3.translationSha256 && v.translation_sha256 && v.translation_sha256 !== sel.v3.translationSha256) return null;
    return v;
  } catch { return null; }
}
function baselineProfile(tag, family) {
  const cell = languages[tag] && languages[tag].cells && languages[tag].cells[family];
  const sel = cell && cell.selected;
  if (!sel) return { status: 'not_measured', tier: 'NOT_EVALUATED', dominant: 'not_measured', shape: 'completeness-structure', shape2: 'terminology-register', carried: false, modelTag: null, options: null };
  const v3 = sel.v3 || {};
  const expected = EXPECTED_MODEL[family];
  const carried = v3.modelTag === expected && v3.options && Number(v3.options.temperature) === 0
    && Number(v3.options.top_p) === 1 && Number(v3.options.num_predict) === 512;
  let status = v3.status || null;
  let tier = sel.derivedTier || null;
  let dominant = 'none';
  const selKnockout = Boolean(sel.knockout);
  const sub = sel.subScores || {};
  if (status === 'language_failure' || selKnockout) dominant = 'script';
  else if (sub.script_fidelity !== undefined && Number(sub.script_fidelity) < 9) dominant = 'script';
  else if (sub.placeholder_markup_integrity !== undefined && Number(sub.placeholder_markup_integrity) < 7) dominant = 'format';
  else {
    const v = baselineVerdict(tag, family);
    if (v) {
      const counts = { script: 0, format: 0, omission: 0, meaning: 0, grammar: 0, register: 0 };
      const lr = v.language_rows || {};
      counts.script += Number(lr.wrong || 0) + Number(lr.untranslated || 0);
      for (const row of v.rows || []) {
        for (const c of row.codes || []) {
          const code = c && c.code ? String(c.code) : '';
          for (const [g, set] of Object.entries(GROUPED_CODES)) {
            if (set.has(code)) {
              const sev = String(row.v || 'minor');
              counts[g] += sev === 'critical' ? 3 : sev === 'major' ? 2 : 1;
            }
          }
        }
      }
      const best = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      if (best && best[1] > 0) dominant = best[0];
    }
  }
  const shape = SHAPE_FOR_GROUP[dominant] || (tier === 'EXCELLENT' || tier === 'GOOD' ? 'terminology-register' : 'abstract-format');
  let shape2;
  switch (shape) {
    case 'language-script-anchor': shape2 = 'terminology-register'; break;
    case 'terminology-register': shape2 = 'abstract-format'; break;
    case 'abstract-format': shape2 = 'terminology-register'; break;
    case 'completeness-structure': shape2 = 'terminology-register'; break;
    case 'orthography-morphology': shape2 = 'terminology-register'; break;
    default: shape2 = 'abstract-format';
  }
  return { status, tier, dominant, shape, shape2, carried, modelTag: v3.modelTag || null, options: v3.options || null };
}

// ---- fresh candidate templates (substantive, compact; no generic padding) ------------------------
const EXTRA_CLAUSES = {
  'language-script-anchor': [
    ({ L }) => `Use natural ${L} word order and standard ${L} grammar in every sentence.`,
    ({ L }) => `Use everyday ${L} words for buttons, settings, alerts and menus.`,
    () => `Keep each source sentence whole with its intended meaning.`,
    () => `Preserve numbers, currency signs and punctuation in their original positions.`,
    () => `Use polite dialog wording and concise action labels across the screen.`,
    () => `Keep terminology consistent across labels, dialogs and alerts.`,
    ({ L }) => `Use ordinary ${L} spelling and readable phrasing for mobile screens.`,
    ({ L }) => `Use readable ${L} phrases for buttons, banners and alerts.`,
    ({ L }) => `Use ${L} word order.`,
    () => `Keep sentences whole.`,
    () => `Keep each term consistent.`,
    () => `Use standard punctuation.`,
    () => `Use polite dialog wording.`,
    () => `Keep numbers in place.`,
    ({ L }) => `Use ordinary ${L} words.`,
    () => `Use natural phrasing.`,
  ],
  'abstract-format': [
    ({ L }) => `Translate every source message fully into clear ${L}.`,
    ({ L }) => `Use standard ${L} interface terms for buttons, menus and alerts.`,
    () => `Keep the order and content of each markup tag unchanged.`,
    ({ L }) => `Use natural ${L} word order in short labels and longer strings.`,
    () => `Use concise verb forms for actions and polite wording for dialogs.`,
    () => `Keep percent signs and currency symbols beside their numbers.`,
    ({ L }) => `Use consistent ${L} spelling and punctuation across screens.`,
    () => `Preserve every placeholder name character for character.`,
    () => `Translate every message fully.`,
    () => `Keep each tag intact.`,
    () => `Keep terms consistent.`,
    ({ L }) => `Use ${L} word order.`,
    () => `Keep numbers attached.`,
    ({ L }) => `Use ordinary ${L} words.`,
    () => `Keep sentences meaningful.`,
    () => `Use consistent punctuation.`,
  ],
  'orthography-morphology': [
    ({ L }) => `Use standard ${L} word forms for number, gender and case.`,
    ({ L }) => `Use natural ${L} pronouns and verb endings in every phrase.`,
    () => `Use concise action labels and polite wording for alerts.`,
    () => `Keep numbers, currency signs and punctuation in their original positions.`,
    ({ L }) => `Use ordinary ${L} word order in labels, settings and dialogs.`,
    () => `Keep terminology consistent across buttons, menus and labels.`,
    () => `Translate each source sentence with its whole meaning intact.`,
    ({ L }) => `Keep ${L} phrases natural for short mobile labels.`,
    ({ L }) => `Match ${L} grammar.`,
    () => `Keep markup exact.`,
    () => `Keep sentences fluent.`,
    ({ L }) => `Use ordinary ${L} wording.`,
    ({ L }) => `Use standard ${L} spelling.`,
    () => `Keep placeholders exact.`,
    () => `Keep terms consistent.`,
  ],
  'terminology-register': [
    () => `Keep placeholders, format specifiers, markup and punctuation exact.`,
    () => `Preserve currency signs, numbers and punctuation in their original positions.`,
    ({ L }) => `Use natural ${L} word order and standard ${L} grammar across screens.`,
    () => `Keep each source message whole with its intended meaning.`,
    ({ L }) => `Use everyday ${L} verbs and ordinary words for interface text.`,
    () => `Keep terminology consistent across buttons, menus, alerts and settings.`,
    () => `Use concise wording for short labels and fuller phrasing for longer strings.`,
    ({ L }) => `Use readable ${L} phrasing for buttons, banners and alerts.`,
    () => `Keep markup exact.`,
    () => `Keep placeholders exact.`,
    () => `Keep the tone consistent.`,
    () => `Use polite dialog wording.`,
    () => `Keep each message whole.`,
    () => `Use natural word order.`,
    () => `Keep terms consistent.`,
  ],
  'completeness-structure': [
    ({ L }) => `Keep every sentence readable as a whole message in ${L}.`,
    ({ L }) => `Use natural ${L} word order and standard grammar for short labels.`,
    () => `Use concise action labels for buttons and polite wording for alerts.`,
    () => `Keep terminology consistent across settings, dialogs and menus.`,
    () => `Keep numbers and currency signs beside their symbols.`,
    () => `Preserve format specifiers and markup tags in their original order.`,
    ({ L }) => `Translate every detail of each source message into ${L}.`,
    ({ L }) => `Use ordinary ${L} verbs and clear phrasing for interface labels.`,
    () => `Keep each message whole.`,
    () => `Keep markup unchanged.`,
    ({ L }) => `Use ordinary ${L} words.`,
    () => `Keep numbers attached.`,
    () => `Use natural phrasing.`,
    () => `Keep terms consistent.`,
    () => `Preserve format tokens.`,
  ],
};
function windowFor(baseWords) {
  const minAllowed = baseWords + 3;
  if (baseWords === 0 || minAllowed <= 30) {
    return { minAllowed, lo: Math.max(20, minAllowed), hi: 30 };
  }
  return { minAllowed, lo: minAllowed, hi: 70 };
}
function baseText(shape, L, S, variant) {
  const v = variant % 2;
  if (shape === 'language-script-anchor') {
    if (S) return v === 0
      ? `Translate into natural standard ${L} for app screens, writing every word in ${S} script. Keep placeholders and markup exact, and use concise ${L} interface terms.`
      : `Render natural standard ${L} app text, writing every word in ${S} script. Keep placeholders and markup exact, and use concise ${L} interface terms.`;
    return v === 0
      ? `Translate into natural standard ${L} for app screens. Keep placeholders and markup exact, and use concise ${L} interface terms with clear action labels.`
      : `Render natural standard ${L} app text. Keep placeholders and markup exact, and use concise ${L} interface terms with clear action labels.`;
  }
  if (shape === 'abstract-format') return v === 0
    ? `Translate into clear standard ${L} app text. Copy placeholders, format specifiers, tags, currency signs and punctuation exactly, keeping numbers beside their signs.`
    : `Render clear standard ${L} app text. Copy placeholders, format specifiers, tags, currency signs and punctuation exactly, with numbers beside their signs.`;
  if (shape === 'orthography-morphology') return v === 0
    ? `Write natural standard ${L} app labels with ordinary spelling, articles, case endings and agreement. Use full sentences and preserve placeholders, format tokens and markup exact.`
    : `Write natural standard ${L} app labels with ordinary spelling, articles, case endings and agreement. Keep each sentence fluent and preserve placeholders, format tokens and markup exact.`;
  if (shape === 'terminology-register') return v === 0
    ? `Translate into natural standard ${L} app text. Use concise action labels, familiar ${L} terms for settings and alerts, and a consistent polite tone across dialogs.`
    : `Render natural standard ${L} app text with concise action labels, familiar ${L} terms for settings and alerts, and a consistent polite tone across dialogs.`;
  return v === 0
    ? `Translate every string into natural standard ${L} with full meaning intact. Preserve placeholders, format tokens, markup and punctuation, and use concise ordinary ${L} wording for app labels.`
    : `Render every string into natural standard ${L} with full meaning intact. Preserve placeholders, format tokens, markup and punctuation, and use concise ordinary ${L} wording for app labels.`;
}
function freshText(shape, tag, baseWords, variant = 0, forbidden = null) {
  const win = windowFor(baseWords);
  const L = langName(tag);
  const S = scriptName(tag);
  const bases = [0, 1].map(v => baseText(shape, L, S, variant + v));
  const clauses = EXTRA_CLAUSES[shape].map(fn => fn({ L, S })).filter(Boolean);
  const clauseWords = clauses.map(c => wc(c));
  const target = Math.min(win.hi, win.lo + 2);
  const options = [];
  for (let b = 0; b < bases.length; b++) {
    const base = bases[b].trim();
    const bw = wc(base);
    if (bw > win.hi) continue;
    const maxExtra = win.hi - bw;
    // Subset-sum DP over clause word counts: keep the first clause set reaching each total.
    const dp = new Map([[0, []]]);
    for (let i = 0; i < clauses.length; i++) {
      const cw = clauseWords[i];
      if (cw > maxExtra) continue;
      for (const [sum, sel] of [...dp.entries()]) {
        const ns = sum + cw;
        if (ns <= maxExtra && !dp.has(ns)) dp.set(ns, [...sel, i]);
      }
    }
    for (const [sum, sel] of dp.entries()) {
      const w = bw + sum;
      if (w < win.lo || w > win.hi) continue;
      const text = [base, ...sel.map(i => clauses[i])].join(' ');
      if (forbidden && forbidden.has(text)) continue;
      const variantPenalty = ((b + variant) % 2 === 0) ? 0 : 0.5;
      options.push({ text, w, score: Math.abs(w - target) * 10 + variantPenalty + sel.length * 0.01 });
    }
  }
  if (!options.length) {
    if (forbidden && forbidden.size) {
      const alt = freshText(shape, tag, baseWords, variant, null);
      if (!forbidden.has(alt)) return alt;
      const swapped = alt.replace(/^(Translate|Render|Write|Use)\b/, m => ({ Translate: 'Render', Render: 'Translate', Write: 'Use', Use: 'Translate' }[m]));
      if (!forbidden.has(swapped)) return swapped;
    }
    const shortBase = shape === 'language-script-anchor' && S
      ? `Write ${L} app text in ${S} script. Keep placeholders and markup exact, and use concise ${L} terms.`
      : `Translate ${L} app text. Keep placeholders, format tokens, markup, numbers and punctuation exact, and use concise ${L} terms.`;
    const w = wc(shortBase);
    if (w >= win.lo && w <= win.hi && !(forbidden && forbidden.has(shortBase))) return shortBase;
    throw new Error(`freshText cannot hit window ${win.lo}-${win.hi} for ${tag}/${shape} (base ${wc(bases[0])} words, name ${L})`);
  }
  options.sort((a, b) => a.score - b.score || a.text.localeCompare(b.text));
  return options[0].text;
}

// ---- candidate shape / pool helpers --------------------------------------------------------------
function poolShape(e) {
  // Content first: a stale axis on a legacy/universal entry must not relabel a script anchor as terminology.
  const s = String(e.text || '').toLowerCase();
  if (/\b(script|letters|alphabet)\b/.test(s) && /\b(write|written|translate|render|every word|standard|natural|in)\b/.test(s)) return 'language-script-anchor';
  if (/\b(placeholders?|format (?:specifiers?|tokens?)|markup|html tags?|xml tags?|icu|currency symbols?|percent signs?)\b/.test(s)) return 'abstract-format';
  if (/\b(spelling|endings|articles|agreement|case endings|morphology|plurals?)\b/.test(s)) return 'orthography-morphology';
  if (/\b(mobile ui microcopy|mobile interface|interface terms?|ui terms?|verb forms?|register|word order|natural|concise)\b/.test(s)) return 'terminology-register';
  if (/\b(every string|every sentence|full meaning|whole meaning)\b/.test(s)) return 'completeness-structure';
  return 'terminology-register';
}
function poolIndex() {
  const map = new Map();
  for (const e of ledger.candidatePool || []) {
    for (const f of e.unjudgedOn || []) {
      const k = `${e.tag}|${f}`;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    }
  }
  return map;
}
const POOL = poolIndex();
function pickPoolText(tag, family, shape, baseWords, usedShas, requireFamilies = null) {
  const baseSha = sha(suppliedText(tag));
  const win = windowFor(baseWords);
  const skip = (why) => { manifest.poolSkipped[why] = (manifest.poolSkipped[why] || 0) + 1; };
  const undeliverable = UNDELIVERABLE_CELLS.has(`${tag}|${family}`);
  const list = [];
  for (const e of (POOL.get(`${tag}|${family}`) || [])) {
    if (String(e.source || '').startsWith('arms:arms_gap')) continue; // never harvest our own generated gap arms
    if (e.directiveSha === sha('')) { skip('empty-text'); continue; }
    if (e.directiveSha === baseSha) { skip('same-as-baseline'); continue; }
    if (!roughLintOk(e.text)) { skip(NEGATIVE.test(e.text) ? 'negative-priming' : 'quote-or-arrow'); continue; }
    if (e.words < win.minAllowed) { skip('shorter-than-baseline+3'); continue; }
    if (e.words < win.lo) { skip('below-compact-target'); continue; }
    if (e.words > win.hi) { skip('over-compact-or-ceiling'); continue; }
    const detected = poolShape(e);
    if (detected === 'language-script-anchor' && undeliverable) { skip('script-pin-on-undeliverable'); continue; }
    if (detected !== shape) { skip('shape-mismatch'); continue; }
    if (usedShas && usedShas.has(e.directiveSha)) { skip('duplicate-text'); continue; }
    if (requireFamilies && !requireFamilies.every(f => (e.unjudgedOn || []).includes(f))) { skip('not-unjudged-all-families'); continue; }
    list.push(e);
  }
  list.sort((a, b) => {
    const rank = x => x.source.startsWith('arms:') ? 0 : x.source.startsWith('legacy:') ? 1 : 2;
    return rank(a) - rank(b) || a.directiveSha.localeCompare(b.directiveSha) || a.source.localeCompare(b.source);
  });
  return list[0] || null;
}

// ---- main ---------------------------------------------------------------------------------------
const retrial = ledger.population.working.retrialForPhase2.slice().sort();
const eligibleCells = Object.entries(ledger.cells).filter(([, c]) => c.eligibleForPhase3).map(([k, c]) => ({ key: k, ...c }));
function needForCell(c) {
  if (c.totalAttempts === 0) return 2;
  if (c.totalAttempts === 1) return 1;
  if (c.totalAttempts === 2 && c.properCanonicalAttempts === 0) return 1;
  return 0;
}
const floorCells = eligibleCells.filter(c => needForCell(c) > 0);
const floorTags = [...new Set(floorCells.map(c => c.tag))].sort();

function suppliedText(tag) {
  const e = custom[tag];
  return e && e.instruction ? String(e.instruction) : '';
}
function baselineSpec(tag) {
  const text = suppliedText(tag);
  const w = wc(text);
  return { text, axis: w ? 'baseline' : 'baseline-none', words: w };
}

// shape assignment per tag/attempt for Phase 3 floor cells
function profileShapeForTagAttempt(tag, attemptIdx, activeFamilies) {
  const profs = activeFamilies.map(f => ({ f, p: baselineProfile(tag, f) }));
  const primarySet = profs.map(x => x.p.shape);
  if (attemptIdx === 1) {
    const priority = ['language-script-anchor', 'abstract-format', 'completeness-structure', 'terminology-register', 'orthography-morphology'];
    return priority.find(s => primarySet.includes(s)) || 'terminology-register';
  }
  const secondarySet = profs.map(x => x.p.shape2);
  const primary = profileShapeForTagAttempt(tag, 1, activeFamilies);
  const priority = ['terminology-register', 'abstract-format', 'completeness-structure', 'orthography-morphology', 'language-script-anchor'];
  return secondarySet.find(s => s !== primary) || priority.find(s => s !== primary) || 'abstract-format';
}
function shapesForTagAttempt(tag, attemptIdx, activeFamilies) {
  let shape = profileShapeForTagAttempt(tag, attemptIdx, activeFamilies);
  // Known-undeliverable script cells: never script-pin; use a positive interface-level shape instead.
  if (shape === 'language-script-anchor' && activeFamilies.some(f => UNDELIVERABLE_CELLS.has(`${tag}|${f}`))) {
    shape = 'terminology-register';
  }
  return shape;
}

const phase2CapException = {
  operatorApproval: 'Operator decision 2026-12-16 after the corrected Phase 0 ledger (plan_question): extend the Phase 2 cap exception to every retrial cell already at exactly three valid judged attempts. Each receives one final canonical candidate attempt; cells already at 4 or 5 valid attempts are closed and excluded. Legacy attempts cannot support improvement/rescue; the 3-attempt cap remains absolute for Phase 3 non-working cells.',
  cells: [],
  note: 'Explicit operator-authorised exception for Phase 2 working cells at exactly 3 prior valid attempts only (not cells already at 4 or 5).',
};
const manifest = {
  generatedAt: new Date().toISOString(),
  ledgerSha256: crypto.createHash('sha256').update(fs.readFileSync(LEDGER_PATH)).digest('hex'),
  playbookShapes: SHAPE_AXIS,
  undeliverableCells: [...UNDELIVERABLE_CELLS].sort(),
  phase2: { tags: retrial, waves: [] },
  phase3: { floorTags, floorCells: floorCells.length, floorTexts: floorCells.reduce((s, c) => s + needForCell(c), 0), waves: [] },
  warnings: [],
  poolSkipped: {},
};

function writeWave({ kind, round, tags, cellNeed }) {
  const roundDir = path.join(ROOT, 'eval', 'runs', `steering-${round}`);
  fs.mkdirSync(roundDir, { recursive: true });
  const armsMain = { note: `Steering judgement-gap ${kind} wave ${round}`, round, kind, arms: { A0: {} } };
  const armsCand = { note: `Candidate arms only for measure — ${round}`, round, kind, arms: {} };
  const armsBase = { note: `Baseline regeneration arms for ${round} (regenerate/missing baselines only)`, round, kind, arms: { A0: {} } };
  const activeCells = []; // {tag,family,need,candidateSpecs}
  const baselinePlan = {}; // tag|family -> {status, reason, selectedRun?, translationSha?}
  const waveManifest = { round, kind, tags, activeCells: [], baselinePlan: {}, armsFile: `eval/steering/arms_${round}.json`, armsCandFile: `eval/steering/arms_${round}_cand.json`, armsBaseFile: `eval/steering/arms_${round}_base.json` };

  // populate A0 for every tag in cohort
  for (const tag of tags) armsMain.arms.A0[tag] = baselineSpec(tag);

  // active cells and candidate selection
  const perTagAttempts = new Map(); // tag -> attemptIdx -> {families:Set, shape, ...}
  for (const tag of tags) {
    const needed = cellNeed[tag] || { 'index-translate-9b': 0, 'translategemma-12b': 0 };
    for (const fam of FAMILIES) {
      const n = Number(needed[fam] || 0);
      if (!n) continue;
      const cell = ledger.cells[`${tag}|${fam}`];
      activeCells.push({ tag, family: fam, need: n, totalAttempts: cell ? cell.totalAttempts : 0, properCanonicalAttempts: cell ? cell.properCanonicalAttempts : 0 });
      for (let a = 1; a <= n; a++) {
        if (!perTagAttempts.has(tag)) perTagAttempts.set(tag, new Map());
        const m = perTagAttempts.get(tag);
        if (!m.has(a)) m.set(a, { families: new Set() });
        m.get(a).families.add(fam);
      }
    }
  }
  const activeSet = new Set(activeCells.map(c => `${c.tag}|${c.family}`));
  // choose shape per tag/attempt and texts
  const perCellText = new Map(); // tag|family -> {attempt1:spec, attempt2:spec}
  for (const [tag, attempts] of [...perTagAttempts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const tagSpecs = {};
    const baseTextSupplied = suppliedText(tag);
    const baseW = wc(baseTextSupplied);
    const baseSha = sha(baseTextSupplied);
    for (const attemptIdx of [...attempts.keys()].sort()) {
      const info = attempts.get(attemptIdx);
      const activeFams = FAMILIES.filter(f => info.families.has(f));
      // Per-family defect profiles: shape, text, word window and provenance are each computed for its own cell.
      // A tag shares one text across families only when their dominant-defect shapes agree; otherwise textByFamily
      // carries one profile-matched text per family (plan: no cross-family copies when profiles differ).
      const rawShapesByFam = {};
      const shapesByFam = {};
      for (const fam of activeFams) {
        rawShapesByFam[fam] = profileShapeForTagAttempt(tag, attemptIdx, [fam]);
        shapesByFam[fam] = shapesForTagAttempt(tag, attemptIdx, [fam]);
      }
      const firstFam = activeFams[0];
      const dominantsByFam = Object.fromEntries(activeFams.map(f => [f, baselineProfile(tag, f).dominant]));
      const allSameShape = activeFams.every(f => shapesByFam[f] === shapesByFam[firstFam] && dominantsByFam[f] === dominantsByFam[firstFam]);
      const armShape = allSameShape ? shapesByFam[firstFam] : 'per-family';
      const axisByFam = Object.fromEntries(activeFams.map(f => [f, SHAPE_AXIS[shapesByFam[f]]]));
      const armAxis = axisByFam[firstFam];
      const textByFamily = {};
      const provenance = {};
      const usedShas = new Set();
      const win = windowFor(baseW);
      const makeProv = (fam, source, text, directiveSha) => {
        const shapeForFam = shapesByFam[fam];
        const rawShape = rawShapesByFam[fam];
        return {
          source,
          directiveSha,
          words: wc(text),
          playbookShape: shapeForFam,
          profileAxis: SHAPE_AXIS[shapeForFam],
          axis: armAxis,
          baselineProfileShape: rawShape,
          baselineDominantDefect: baselineProfile(tag, fam).dominant,
          targetDefect: (dominantsByFam[fam] && !['none', 'not_measured'].includes(dominantsByFam[fam])) ? dominantsByFam[fam] : defectForShape(shapeForFam),
          shapeSource: source === 'fresh-template' ? 'fresh-from-baseline-defect' : 'harvested-pool-text',
          undeliverableScriptPinAvoided: rawShape !== shapeForFam,
          evidenceClass: source === 'fresh-template' ? 'playbook-template' : (source.startsWith('arms:') ? 'measured-arm-text-reused' : 'legacy-candidate-text-reused'),
          wordWindow: win,
          sharedAcrossFamilies: allSameShape,
        };
      };
      if (allSameShape) {
        const shape = shapesByFam[firstFam];
        const picked = pickPoolText(tag, firstFam, shape, baseW, usedShas, activeFams);
        let text; let source; let directiveSha;
        if (picked && picked.directiveSha !== baseSha) {
          text = picked.text; source = picked.source; directiveSha = picked.directiveSha;
        } else {
          const variant = attemptIdx - 1;
          text = freshText(shape, tag, baseW, variant);
          if (sha(text) === baseSha) text = freshText(shape, tag, baseW, variant + 3);
          source = 'fresh-template'; directiveSha = sha(text);
        }
        if (wc(text) < win.minAllowed || wc(text) < win.lo || wc(text) > win.hi) {
          throw new Error(`candidate text ${tag}/${activeFams.join('+')} words ${wc(text)} outside window ${win.lo}-${win.hi} (base ${baseW})`);
        }
        if (directiveSha === baseSha) throw new Error(`candidate equals baseline for ${tag}`);
        for (const fam of activeFams) {
          textByFamily[fam] = text;
          provenance[fam] = makeProv(fam, source, text, directiveSha);
          perCellText.set(`${tag}|${fam}`, { ...(perCellText.get(`${tag}|${fam}`) || {}), [`attempt${attemptIdx}`]: provenance[fam] });
        }
      } else {
        for (const fam of activeFams) {
          const shapeForFam = shapesByFam[fam];
          const picked = pickPoolText(tag, fam, shapeForFam, baseW, null, null);
          let text; let source; let directiveSha;
          const variant = (attemptIdx - 1) * 2 + (fam === 'translategemma-12b' ? 1 : 0);
          if (picked && picked.directiveSha !== baseSha && !Object.values(textByFamily).includes(picked.text)) {
            text = picked.text; source = picked.source; directiveSha = picked.directiveSha;
          } else {
            const forbidden = new Set(Object.values(textByFamily));
            text = freshText(shapeForFam, tag, baseW, variant, forbidden);
            if (sha(text) === baseSha || Object.values(textByFamily).includes(text)) {
              text = freshText(shapeForFam, tag, baseW, variant + 5, new Set([...Object.values(textByFamily), suppliedText(tag)]));
            }
            if (sha(text) === baseSha || Object.values(textByFamily).includes(text)) throw new Error(`cannot make distinct per-family text for ${tag}/${fam}`);
            source = 'fresh-template'; directiveSha = sha(text);
          }
          if (wc(text) < win.minAllowed || wc(text) < win.lo || wc(text) > win.hi) {
            throw new Error(`candidate text ${tag}/${fam} words ${wc(text)} outside window ${win.lo}-${win.hi} (base ${baseW})`);
          }
          if (directiveSha === baseSha) throw new Error(`candidate equals baseline for ${tag}/${fam}`);
          usedShas.add(directiveSha);
          textByFamily[fam] = text;
          provenance[fam] = makeProv(fam, source, text, directiveSha);
          perCellText.set(`${tag}|${fam}`, { ...(perCellText.get(`${tag}|${fam}`) || {}), [`attempt${attemptIdx}`]: provenance[fam] });
        }
      }
      tagSpecs[attemptIdx] = { axis: armAxis, playbookShape: armShape, axisByFamily: axisByFam, shapeByFamily: shapesByFam, textByFamily, provenance };
    }
    for (const [attemptIdx, spec] of Object.entries(tagSpecs)) {
      const arm = CANDIDATE_ARM[Number(attemptIdx) - 1];
      if (!arm) throw new Error(`unexpected attempt index ${attemptIdx} for ${tag}`);
      if (!armsMain.arms[arm]) armsMain.arms[arm] = {};
      if (!armsCand.arms[arm]) armsCand.arms[arm] = {};
      const specMain = {
        axis: spec.axis,
        playbookShape: spec.playbookShape,
        axisByFamily: spec.axisByFamily,
        shapeByFamily: spec.shapeByFamily,
        textByFamily: spec.textByFamily,
        provenance: spec.provenance,
      };
      armsMain.arms[arm][tag] = specMain;
      armsCand.arms[arm][tag] = specMain;
    }
  }
  // baseline plan
  const needBaselineRegen = new Set();
  for (const cell of activeCells) {
    const key = `${cell.tag}|${cell.family}`;
    const p = baselineProfile(cell.tag, cell.family);
    const sel = languages[cell.tag].cells[cell.family].selected;
    if (!sel) {
      baselinePlan[key] = { status: 'missing', action: 'generate', axis: suppliedText(cell.tag) ? 'baseline' : 'baseline-none' };
      needBaselineRegen.add(cell.tag);
    } else if (p.carried) {
      baselinePlan[key] = {
        status: 'carry-opt', action: 'carry',
        sourceRun: String(sel.sourceRun || '').replace(/^v3:/, ''),
        translationSha256: sel.v3 ? sel.v3.translationSha256 : null,
        modelTag: p.modelTag, options: p.options, kind: sel.kind || null,
      };
    } else {
      baselinePlan[key] = { status: 'regenerate', action: 'generate', reason: `selected model ${p.modelTag} options ${JSON.stringify(p.options)} is not the -opt/top_p1/512 canonical baseline` };
      needBaselineRegen.add(cell.tag);
    }
  }
  for (const tag of [...needBaselineRegen].sort()) armsBase.arms.A0[tag] = baselineSpec(tag);

  // shipping list = active cells
  const shipping = activeCells.map(c => `${c.tag}:${c.family}`).sort();
  // candidate arm ids present
  const candidateArms = Object.keys(armsMain.arms).filter(a => a !== 'A0' && Object.keys(armsMain.arms[a]).length > 0);
  // write arms files first for hash binding
  const armsFileAbs = path.join(ROOT, 'eval', 'steering', `arms_${round}.json`);
  fs.writeFileSync(armsFileAbs, JSON.stringify(armsMain, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'eval', 'steering', `arms_${round}_cand.json`), JSON.stringify(armsCand, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'eval', 'steering', `arms_${round}_base.json`), JSON.stringify(armsBase, null, 2) + '\n');
  const armsSha = crypto.createHash('sha256').update(fs.readFileSync(armsFileAbs)).digest('hex');

  const plan = {
    round, rule: 'ladder', createdAt: new Date().toISOString(),
    cohort: tags.slice().sort(),
    families: FAMILIES,
    arms: candidateArms,
    shipping,
    holmN: candidateArms.length * shipping.length,
    fwer: 0.05,
    armsFile: `eval/steering/arms_${round}.json`,
    armsSha256: armsSha,
    budget: { base: null, cap: null, note: 'filled by preflight and spend ledger; no judge call before approval' },
    note: `Steering judgement-gap ${kind} wave ${round}: ${activeCells.length} cells, ${shipping.length} shipping cells × ${candidateArms.length} candidate arms; baseline actions ${JSON.stringify(baselinePlan)}`,
  };
  fs.writeFileSync(path.join(roundDir, '_round_plan.json'), JSON.stringify(plan, null, 2) + '\n');

  // coverage exclusions: every tag in cohort × 4 families not active
  const exclusions = [];
  for (const tag of tags) {
    for (const fam of ALL_FAMILIES) {
      if (activeSet.has(`${tag}|${fam}`)) continue;
      if (fam === 'translategemma-27b' || fam === 'index-translate-35b') {
        exclusions.push({ tag, family: fam, kind: 'operator-deferral', reason: 'Heavy family unmeasured at this delivery (operator decision heavy-families-contract).' });
      } else {
        const c = ledger.cells[`${tag}|${fam}`];
        if (c && c.capped) {
          const keys = (c.attemptKeys || []).slice(0, 3).join('; ');
          exclusions.push({ tag, family: fam, kind: 'operator-deferral', reason: `Attempt cap reached: ${c.totalAttempts} valid judged attempts already on this cell${keys ? ` (${keys})` : ''}; no further steering work.` });
        } else if (c && c.support === 'INDETERMINATE') {
          exclusions.push({ tag, family: fam, kind: 'operator-deferral', reason: `No floor attempt assigned: cell already has ${c.properCanonicalAttempts} proper canonical attempts and is at 2 total attempts; third attempt only on an improvement signal.` });
        } else {
          exclusions.push({ tag, family: fam, kind: 'operator-deferral', reason: 'No floor attempt assigned for this wave.' });
        }
      }
    }
  }
  fs.writeFileSync(path.join(roundDir, '_coverage_exclusions.json'), JSON.stringify({
    at: new Date().toISOString(), round,
    note: 'Coverage exclusions for the steering judgement-gap wave. Heavy families are unmeasured by contract; capped cells and cells with no floor attempt carry their recorded cause.',
    exclusions,
  }, null, 2) + '\n');

  waveManifest.activeCells = activeCells.map(c => ({
    tag: c.tag, family: c.family, need: c.need,
    totalAttemptsBefore: c.totalAttempts, properCanonicalBefore: c.properCanonicalAttempts,
    baseline: baselinePlan[`${c.tag}|${c.family}`],
    candidates: perCellText.get(`${c.tag}|${c.family}`) || {},
  }));
  waveManifest.baselinePlan = baselinePlan;
  waveManifest.armsSha256 = armsSha;
  waveManifest.candidateArms = candidateArms;
  waveManifest.holmN = plan.holmN;
  waveManifest.baselineRegenTags = [...needBaselineRegen].sort();
  waveManifest.shipping = shipping;
  return waveManifest;
}

// ---- Phase 2 waves: 5 chunks of ~16-17 tags -----------------------------------------------
{
  const sorted = retrial.slice();
  const waves = [];
  const nWaves = 5;
  for (let i = 0; i < nWaves; i++) waves.push([]);
  // round-robin sorted tags to balance card counts (all are 2 cells)
  sorted.forEach((t, i) => waves[i % nWaves].push(t));
  // actually contiguous chunks keep cohort tidy; rebalance sizes
  const chunks = [];
  const per = Math.ceil(sorted.length / nWaves);
  for (let i = 0; i < nWaves; i++) chunks.push(sorted.slice(i * per, (i + 1) * per).filter(Boolean));
  for (let w = 0; w < nWaves; w++) {
    const tags = chunks[w];
    if (!tags.length) continue;
    const cellNeed = {};
    for (const t of tags) {
      cellNeed[t] = {};
      for (const fam of FAMILIES) {
        const c = ledger.cells[`${t}|${fam}`];
        // Operator 2026-12-16 (corrected ledger): one final canonical attempt for cells at exactly 3 valid
        // legacy attempts; cells already at 4 or 5 are closed and excluded (cap exception does not cover >3).
        const n = (!c || c.totalAttempts <= 3) ? 1 : 0;
        cellNeed[t][fam] = n;
      }
    }
    const wm = writeWave({ kind: 'working', round: `gapW${w + 1}`, tags, cellNeed });
    manifest.phase2.waves.push(wm);
  }
}

// ---- Phase 3 waves: 6 balanced waves of floor tags ----------------------------------------
{
  const nWaves = 6;
  const tagActiveCount = new Map();
  const tagNeedMap = new Map();
  for (const c of floorCells) {
    if (!tagNeedMap.has(c.tag)) tagNeedMap.set(c.tag, { 'index-translate-9b': 0, 'translategemma-12b': 0 });
    tagNeedMap.get(c.tag)[c.family] = needForCell(c);
    tagActiveCount.set(c.tag, (tagActiveCount.get(c.tag) || 0) + 1);
  }
  const buckets = Array.from({ length: nWaves }, () => ({ tags: [], cells: 0 }));
  const sortedTags = floorTags.slice().sort((a, b) => {
    const ca = floorCells.filter(c => c.tag === a).reduce((s, c) => s + needForCell(c), 0);
    const cb = floorCells.filter(c => c.tag === b).reduce((s, c) => s + needForCell(c), 0);
    return cb - ca || a.localeCompare(b);
  });
  for (const t of sortedTags) {
    // choose lightest bucket, tie-break by tag balance
    let best = 0;
    for (let i = 1; i < nWaves; i++) {
      if (buckets[i].cells < buckets[best].cells || (buckets[i].cells === buckets[best].cells && buckets[i].tags.length < buckets[best].tags.length)) best = i;
    }
    const cells = floorCells.filter(c => c.tag === t).reduce((s, c) => s + needForCell(c), 0);
    buckets[best].tags.push(t);
    buckets[best].cells += cells;
  }
  let idx = 0;
  for (const b of buckets) {
    idx++;
    if (!b.tags.length) continue;
    const cellNeed = {};
    for (const t of b.tags) cellNeed[t] = tagNeedMap.get(t);
    const wm = writeWave({ kind: 'nonworking', round: `gapN${idx}`, tags: b.tags.slice().sort(), cellNeed });
    manifest.phase3.waves.push(wm);
  }
}

{
  const cells = [];
  for (const w of manifest.phase2.waves) for (const c of w.activeCells) {
    const lc = ledger.cells[`${c.tag}|${c.family}`];
    if (lc && lc.totalAttempts === 3) cells.push(`${c.tag}|${c.family}`);
  }
  phase2CapException.cells = [...new Set(cells)].sort();
  manifest.phase2CapException = phase2CapException;
}
fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({
  manifest: path.relative(ROOT, OUT_MANIFEST),
  phase2Waves: manifest.phase2.waves.map(w => ({ round: w.round, tags: w.tags.length, cells: w.activeCells.length, shipping: w.shipping.length, holmN: w.holmN, regen: w.baselineRegenTags.length })),
  phase3Waves: manifest.phase3.waves.map(w => ({ round: w.round, tags: w.tags.length, cells: w.activeCells.length, shipping: w.shipping.length, holmN: w.holmN, regen: w.baselineRegenTags.length })),
  phase3Floor: { tags: floorTags.length, cells: floorCells.length, texts: manifest.phase3.floorTexts },
  warnings: manifest.warnings.length,
}, null, 2));
