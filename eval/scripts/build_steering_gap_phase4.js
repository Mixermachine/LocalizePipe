#!/usr/bin/env node
'use strict';
/**
 * build_steering_gap_phase4.js — Phase 4 third-attempt authoring for pre-registered improvement-signal cells (0 judge calls).
 *
 * Reads the frozen ledger + dataset + Phase 3 floor manifest and writes:
 *   - eval/steering/arms_gapP<1..4>.json (+ _cand, _base) and eval/runs/steering-gapP wave dirs
 *   - eval/runs/steering-gapP/<round_plan,_coverage_exclusions,_baseline_plan_runtime,_baseline_carry_verdicts>...
 *   - eval/steering/steering_gap_phase4_manifest.json
 *   - eval/reports/steering_gap_phase4_signals_2026-12-16.json
 *
 * Every Phase 4 active cell shows a pre-registered improvement signal (at least one valid proper canonical
 * attempt beats its baseline) and has fewer than 3 total attempts; each receives one fresh C1 text in a shape
 * different from its prior floor attempts, authored per (tag, family) defect profile.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { resolveLanguageName } = require('./lib/language_names');
const { quantities } = require('./lib/v3_tier');
const { TIER_RANK } = require('./lib/tier_rule');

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

// ---- Phase 4 specific helpers ----------------------------------------------------------------------
const PHASE3_MANIFEST_PATH = path.join(ROOT, 'eval', 'steering', 'steering_gap_round_manifest.json');
const OUT_PHASE4_MANIFEST = path.join(ROOT, 'eval', 'steering', 'steering_gap_phase4_manifest.json');
const OUT_SIGNALS = path.join(ROOT, 'eval', 'reports', 'steering_gap_phase4_signals_2026-12-16.json');
const phase3Manifest = readJson(PHASE3_MANIFEST_PATH);
const datasetFamilySelected = (tag, family) => {
  const c = languages[tag] && languages[tag].cells && languages[tag].cells[family];
  return c && c.selected ? c.selected : null;
};
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const rel = p => path.relative(ROOT, p).replace(/\\/g, '/');
function suppliedText(tag) {
  const e = custom[tag];
  return e && e.instruction ? String(e.instruction) : '';
}
function baselineSpec(tag) {
  const text = suppliedText(tag);
  const w = wc(text);
  return { text, axis: w ? 'baseline' : 'baseline-none', words: w };
}
const roundDirFor = round => path.join(ROOT, 'eval', 'runs', `steering-${round}`);
const runDirFor = name => path.join(ROOT, 'eval', 'runs', name);

// Phase 3 wave by cell key, plus prior candidate shapes used on that tag/family.
const phase3CellInfo = new Map();
for (const w of phase3Manifest.phase3.waves) {
  for (const c of w.activeCells || []) {
    const key = `${c.tag}|${c.family}`;
    const entry = phase3CellInfo.get(key) || { waves: [], priorShapes: [], priorTexts: [] };
    entry.waves.push(w.round);
    for (const cand of (w.candidates && w.candidates[key]) || []) {
      if (cand.shape) entry.priorShapes.push(cand.shape);
      if (cand.text) entry.priorTexts.push(cand.text);
    }
    phase3CellInfo.set(key, entry);
  }
}
// Fallback: if manifest candidates are keyed by arm or not present, recover phase 3 shapes from arms_gapN*.
for (const round of ['gapN1', 'gapN2', 'gapN3', 'gapN4', 'gapN5', 'gapN6']) {
  const armsPath = path.join(ROOT, 'eval', 'steering', `arms_${round}.json`);
  if (!isFile(armsPath)) continue;
  let armsPack;
  try { armsPack = readJson(armsPath); } catch { continue; }
  const c1 = armsPack.arms && armsPack.arms.C1 ? armsPack.arms.C1 : {};
  for (const tag of Object.keys(c1)) {
    const spec = c1[tag] || {};
    const byFam = spec.textByFamily || {};
    for (const [fam, txt] of Object.entries(byFam)) {
      const key = `${tag}|${fam}`;
      const entry = phase3CellInfo.get(key);
      if (!entry) continue;
      const sh = spec.shapeByFamily && spec.shapeByFamily[fam] ? spec.shapeByFamily[fam] : null;
      if (sh) entry.priorShapes.push(sh);
      if (txt) entry.priorTexts.push(txt);
    }
  }
}
for (const entry of phase3CellInfo.values()) {
  entry.priorShapes = [...new Set(entry.priorShapes)];
  entry.priorTexts = [...new Set(entry.priorTexts)];
}

// Scan eval/runs for translation arrays by sha (used only for zero-floor carry baseline layouts).
const translationBySha = new Map();
(function scanTranslations() {
  const runsDir = path.join(ROOT, 'eval', 'runs');
  if (!isDir(runsDir)) return;
  for (const run of fs.readdirSync(runsDir)) {
    const runPath = path.join(runsDir, run);
    if (!isDir(runPath)) continue;
    const stack = [runPath];
    while (stack.length) {
      const dir = stack.pop();
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const ent of entries) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          const base = ent.name.toLowerCase();
          if (base === 'meta' || base === 'verdicts_v3' || base === '_invalid' || base === 'raw' || base === 'logs') continue;
          stack.push(p);
        } else if (ent.isFile() && ent.name.endsWith('.json') && p.includes(`${path.sep}translations${path.sep}`)) {
          try {
            const obj = readJson(p);
            if (Array.isArray(obj) && obj.length) {
              const h = crypto.createHash('sha256').update(JSON.stringify(obj) + '\n', 'utf8').digest('hex');
              if (!translationBySha.has(h)) translationBySha.set(h, p);
            }
          } catch { /* ignore */ }
        }
      }
    }
  }
})();

function translationPathForSha(wanted) {
  if (!wanted) return null;
  if (translationBySha.has(wanted)) return translationBySha.get(wanted);
  // broader scan by raw file sha too
  const runsDir = path.join(ROOT, 'eval', 'runs');
  for (const run of fs.readdirSync(runsDir)) {
    const p = path.join(runsDir, run, 'translations');
    if (!isDir(p)) continue;
    const stack = [p];
    while (stack.length) {
      const dir = stack.pop();
      let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of es) {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) stack.push(f);
        else if (e.isFile() && e.name.endsWith('.json')) {
          try {
            const obj = readJson(f);
            if (!Array.isArray(obj)) continue;
            const sh = crypto.createHash('sha256').update(JSON.stringify(obj) + '\n', 'utf8').digest('hex');
            if (sh === wanted) return f;
          } catch { /* ignore */ }
        }
      }
    }
  }
  return null;
}

function rowsToBaselineLayout(tag, family, sourcePath, verdict, sourceRun, layoutMeta) {
  const rows = readJson(sourcePath);
  if (!Array.isArray(rows) || !rows.length) throw new Error(`empty translation ${rel(sourcePath)}`);
  const expectedModel = EXPECTED_MODEL[family];
  const meta = {
    model: expectedModel,
    axis: layoutMeta.axis,
    words: layoutMeta.words,
    directive_sha256: layoutMeta.directive_sha256,
    round: layoutMeta.round || 'gapP',
    arm: 'A0',
    promptVersion: 'v5-raw-delivery-and-named-language',
    delivery: 'raw',
    gpu_fallback: false,
    options: { temperature: 0, top_p: 1, num_ctx: 2048, num_predict: 512 },
    carried_from: sourceRun,
    ...(layoutMeta.extra || {}),
  };
  const outRows = rows.map(r => {
    if (r && typeof r === 'object') {
      return {
        id: r.id != null ? r.id : r.row,
        source_text: r.source_text != null ? r.source_text : r.source,
        context: r.context != null ? r.context : null,
        raw_translation: r.raw_translation != null ? r.raw_translation : r.translation,
        normalized_translation: r.normalized_translation != null ? r.normalized_translation : (r.normalized || r.raw_translation || r.translation || ''),
        delivery: 'raw',
        model: r.model || expectedModel,
        prompt_sha256: r.prompt_sha256 || null,
      };
    }
    return r;
  });
  return { meta, rows: outRows };
}

function baselineVerdictInfo(key, tag, family, wave) {
  // 1) Phase 3 wave A0 baseline verdict (carried from prior wave round tree)
  if (wave) {
    const vpath = runDirFor(`steering-gap${wave.replace(/^gap/, '')}-A0`).replace(/-A0$/, '-A0') + path.sep + 'verdicts_v3' + path.sep + family + path.sep + `${tag}.json`;
    const priorRoundDir = runDirFor(`steering-${wave}`);
    const layout = path.join(priorRoundDir, 'A0', family, `${tag}.json`);
    if (isFile(vpath) && isFile(layout)) {
      const v = readJson(vpath);
      if (v && (v.status === 'scored' || v.status === 'language_failure') && v.translation_sha256) {
        return { kind: 'carry', verdict: v, verdictPath: vpath, layoutPath: layout, sourceRun: `steering-${wave}-A0`, wave };
      }
    }
    const mechFile = path.join(priorRoundDir, '_mechanical_exclusions.json');
    let mech = null;
    if (isFile(mechFile)) {
      try {
        const m = readJson(mechFile);
        mech = (m.cells || m.exclusions || []).find(x => x && x.tag === tag && x.family === family && (x.arm === 'A0' || !x.arm));
      } catch { /* ignore */ }
    }
    return { kind: 'mechanical-missing', wave, evidence: mech ? { priorWave: wave, mechanicalFile: rel(mechFile), detail: mech } : null };
  }
  // 2) Zero-floor cell: use ledger baseline verdict if scored / language_failure, and selected translation sha
  const cellLedger = ledger.cells[key] || {};
  const baseState = cellLedger.baseline && cellLedger.baseline.state;
  const runRaw = cellLedger.baseline && cellLedger.baseline.run ? String(cellLedger.baseline.run) : '';
  const sel = datasetFamilySelected(tag, family);
  const wantedSha = (sel && sel.v3 && sel.v3.translationSha256) || null;
  if (runRaw && wantedSha) {
    const run = runRaw.replace(/^v3:/, '');
    const vpath = path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3', family, `${tag}.json`);
    if (isFile(vpath)) {
      const v = readJson(vpath);
      if (v && v.translation_sha256 === wantedSha && (v.status === 'scored' || v.status === 'language_failure')) {
        const tpath = translationPathForSha(wantedSha);
        if (tpath) {
          const supplied = suppliedText(tag);
          const w = wc(supplied);
          return {
            kind: 'zero-carry', verdict: v, verdictPath: vpath, layoutPath: null, translationPath: tpath,
            translationSha256: wantedSha, sourceRun: run, wave: null,
            layoutMeta: {
              axis: w ? 'baseline' : 'baseline-none',
              words: w,
              directive_sha256: w ? sha(supplied) : '',
              round: 'gapP',
            },
            extraMeta: { carried_from: run },
          };
        }
      }
    }
  }
  // 3) A mechanically missing baseline or unmeasured cell (valid only if still a signal via scored candidate)
  let mech = null;
  if (wave) {
    const mechFile = path.join(runDirFor(`steering-${wave}`), '_mechanical_exclusions.json');
    if (isFile(mechFile)) {
      try {
        const m = readJson(mechFile);
        mech = (m.cells || m.exclusions || []).find(x => x && x.tag === tag && x.family === family && (x.arm === 'A0' || !x.arm));
      } catch { /* ignore */ }
    }
  }
  return { kind: 'mechanical-missing', wave, evidence: mech ? { priorWave: wave, detail: mech } : null };
}

function verdictQuantities(v) {
  const q = quantities(v);
  return q;
}
function isSignalObservation(obs, baseStatus, baseHarm) {
  const v = obs && obs.verdict;
  if (!v || !v.valid) return false;
  if (v.status === 'scored') {
    if (baseStatus !== 'scored') return true;
    if (typeof baseHarm === 'number' && typeof v.harm === 'number' && v.harm < baseHarm) return true;
    // tier improvement via canonical derived tier when harm not lower
    const bt = baseTierForSignal;
    if (bt && v.tier && TIER_RANK[v.tier] !== undefined && TIER_RANK[bt] !== undefined && TIER_RANK[v.tier] > TIER_RANK[bt]) return true;
  }
  return false;
}
let baseTierForSignal = null;

// ---- rebuild translation sha index by raw file bytes (matches staged translation sha) ---------------
translationBySha.clear();
(function rescanTranslationRaw() {
  const runsDir = path.join(ROOT, 'eval', 'runs');
  if (!isDir(runsDir)) return;
  const stack = [runsDir];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        const base = ent.name.toLowerCase();
        if (base === 'meta' || base === 'verdicts' || base === 'verdicts_v3' || base === '_invalid' || base === 'raw' || base === 'logs') continue;
        stack.push(p);
      } else if (ent.isFile() && ent.name.endsWith('.json') && p.includes(`${path.sep}translations${path.sep}`)) {
        try {
          const h = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
          if (!translationBySha.has(h)) translationBySha.set(h, p);
        } catch { /* ignore */ }
      }
    }
  }
})();
function findTranslationByRawSha(wanted) {
  if (!wanted) return null;
  if (translationBySha.has(wanted)) return translationBySha.get(wanted);
  return null;
}

// ---- baseline resolution for signal rules ---------------------------------------------------------
const signalBaseline = new Map(); // key -> baselineInfo (cached)
function resolveBaselineForCell(key, tag, family, wave) {
  if (signalBaseline.has(key)) return signalBaseline.get(key);
  let info;
  if (wave) {
    const baseRunName = `steering-gap${wave.replace(/^gap/, '')}-A0`;
    const vpath = path.join(runDirFor(baseRunName), 'verdicts_v3', family, `${tag}.json`);
    const layout = path.join(runDirFor(`steering-${wave}`), 'A0', family, `${tag}.json`);
    if (isFile(vpath) && isFile(layout)) {
      const v = readJson(vpath);
      if (v && (v.status === 'scored' || v.status === 'language_failure') && v.translation_sha256) {
        info = { kind: 'carry', verdict: v, verdictPath: vpath, layoutPath: layout, sourceRun: baseRunName, sourceLedgerRun: `steering-${wave}-A0`, wave };
      }
    }
    if (!info) {
      const priorRoundDir = runDirFor(`steering-${wave}`);
      const mechFile = path.join(priorRoundDir, '_mechanical_exclusions.json');
      let mech = null;
      if (isFile(mechFile)) {
        try {
          const m = readJson(mechFile);
          mech = (m.cells || []).find(x => x && x.tag === tag && x.family === family && x.arm === 'A0');
        } catch { /* ignore */ }
      }
      info = info || { kind: 'mechanical-missing', wave, evidence: { priorWave: wave, mechanicalFile: rel(mechFile), detail: mech } };
    }
  } else {
    const cellLedger = ledger.cells[key] || {};
    const runRaw = cellLedger.baselineRun || '';
    const run = String(runRaw).replace(/^v3:/, '');
    const sel = datasetFamilySelected(tag, family);
    const wantedSha = sel && sel.v3 && sel.v3.translationSha256;
    const vpath = run ? path.join(ROOT, 'eval', 'runs', run, 'verdicts_v3', family, `${tag}.json`) : null;
    if (vpath && isFile(vpath)) {
      const v = readJson(vpath);
      const canonicalModel = v && v.translation_provenance && v.translation_provenance.model === EXPECTED_MODEL[family]
        && v.translation_provenance.promptVersion === 'v5-raw-delivery-and-named-language'
        && v.translation_provenance.delivery === 'raw';
      if (canonicalModel && v.translation_sha256 === wantedSha && (v.status === 'scored' || v.status === 'language_failure')) {
        const tpath = findTranslationByRawSha(wantedSha);
        if (tpath) {
          const supplied = suppliedText(tag);
          const w = wc(supplied);
          info = {
            kind: 'zero-carry', verdict: v, verdictPath: vpath, translationPath: tpath,
            translationSha256: wantedSha, sourceRun: runRaw, wave: null,
            layoutMeta: {
              axis: w ? 'baseline' : 'baseline-none', words: w,
              directive_sha256: w ? sha(supplied) : sha(''),
              round: 'gapP4', carried_from: runRaw,
            },
          };
        }
      }
    }
    if (!info) {
      const hadRecord = Boolean(runRaw && sel);
      info = { kind: 'needs-regen', wave: null, evidence: null, reason: hadRecord ? 'selected baseline is not the canonical -opt/temperature0 baseline (or its translation bytes/verdict were not usable)' : 'baseline not measured' };
    }
  }
  signalBaseline.set(key, info);
  return info;
}
function baselineQuantities(info) {
  if (!info || !info.verdict) return { status: 'not_measured', harm: null, tier: null, q: null };
  const q = quantities(info.verdict);
  return { status: info.verdict.status, harm: q.harm, tier: q.tier, q };
}

function dominantFromVerdict(v) {
  if (!v) return { dominant: 'not_measured', rawShape: 'terminology-register', tier: null };
  const q = quantities(v);
  if (v.status === 'language_failure' || q.knockout) return { dominant: 'script', rawShape: 'language-script-anchor', tier: q.tier };
  if (q.script_fidelity < 9) return { dominant: 'script', rawShape: 'language-script-anchor', tier: q.tier };
  if (q.placeholder_markup_integrity < 7) return { dominant: 'format', rawShape: 'abstract-format', tier: q.tier };
  const counts = { script: 0, format: 0, omission: 0, meaning: 0, grammar: 0, register: 0 };
  const lr = v.language_rows || {};
  counts.script += Number(lr.wrong || 0) + Number(lr.untranslated || 0);
  for (const row of v.rows || []) {
    for (const c of row.codes || []) {
      const code = c && typeof c === 'object' ? String(c.code || '') : String(c || '');
      for (const [g, set] of Object.entries(GROUPED_CODES)) {
        if (set.has(code)) {
          const sev = String(row.v || 'minor');
          counts[g] += sev === 'critical' ? 3 : sev === 'major' ? 2 : 1;
        }
      }
    }
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (best && best[1] > 0) {
    return { dominant: best[0], rawShape: SHAPE_FOR_GROUP[best[0]] || 'terminology-register', tier: q.tier };
  }
  // No code-level defect: choose a profile shape from tier, dominant recorded as none (preflight expects target = shape defect)
  const rawShape = (q.tier === 'EXCELLENT' || q.tier === 'GOOD') ? 'terminology-register' : 'abstract-format';
  return { dominant: 'none', rawShape, tier: q.tier };
}

// ---- signal discovery ----------------------------------------------------------------------------
const attemptByKey = new Map();
for (const a of ledger.attempts || []) attemptByKey.set(a.attemptKey, a);
const waveOfCell = new Map();
for (const w of phase3Manifest.phase3.waves) for (const c of w.activeCells || []) waveOfCell.set(`${c.tag}|${c.family}`, w.round);

const signalCells = [];
for (const [key, lc] of Object.entries(ledger.cells)) {
  if (!lc || !lc.eligibleForPhase3) continue;
  if (lc.totalAttempts >= 3) continue;
  const [tag, family] = key.split('|');
  if (!FAMILIES.includes(family)) continue;
  const wave = waveOfCell.get(key) || null;
  const baseInfo = resolveBaselineForCell(key, tag, family, wave);
  const bq = baselineQuantities(baseInfo);
  const cellAttempts = (lc.attemptKeys || []).map(k => attemptByKey.get(k)).filter(Boolean);
  const candidates = [];
  for (const att of cellAttempts) {
    if (!att.properCanonical) continue;
    for (const obs of att.observations || []) {
      const v = obs && obs.verdict;
      if (!v || !v.valid) continue;
      if (v.status !== 'scored') continue;
      let reason = null;
      if (bq.status !== 'scored') reason = `baseline ${bq.status} -> candidate scored`;
      else if (typeof bq.harm === 'number' && typeof v.harm === 'number' && bq.harm - v.harm >= 1) reason = `harm ${bq.harm} -> ${v.harm} (drop ${bq.harm - v.harm})`;
      else if (bq.tier && v.tier && TIER_RANK[v.tier] !== undefined && TIER_RANK[bq.tier] !== undefined && TIER_RANK[v.tier] > TIER_RANK[bq.tier]) reason = `tier ${bq.tier} -> ${v.tier}`;
      if (reason) {
        candidates.push({ att, obs, verdict: v, reason, harm: v.harm, tier: v.tier });
      }
    }
  }
  if (!candidates.length) continue;
  candidates.sort((a, b) => (a.harm ?? 1e9) - (b.harm ?? 1e9) || String(a.att.attemptKey).localeCompare(String(b.att.attemptKey)));
  const best = candidates[0];
  // verify candidate verdict file exists and read for shape targeting
  let bestVerdictObj = null;
  let bestVerdictPath = null;
  if (best.obs.runDir) {
    const p = path.join(ROOT, 'eval', 'runs', best.obs.runDir, 'verdicts_v3', family, `${tag}.json`);
    if (isFile(p)) { bestVerdictPath = p; try { bestVerdictObj = readJson(p); } catch { /* ignore */ } }
  }
  const priorInfo = phase3CellInfo.get(key) || { waves: [], priorShapes: [], priorTexts: [] };
  const priorShas = new Set();
  for (const k of lc.attemptKeys || []) {
    const parts = String(k).split('|');
    const sh = parts[parts.length - 1];
    if (/^[0-9a-f]{64}$/.test(sh)) priorShas.add(sh);
  }
  for (const txt of priorInfo.priorTexts) priorShas.add(sha(txt));
  const baselineTextSha = suppliedText(tag) ? sha(suppliedText(tag)) : null;
  if (baselineTextSha) priorShas.add(baselineTextSha);
  signalCells.push({
    key, tag, family, wave,
    totalAttempts: lc.totalAttempts, properCanonicalAttempts: lc.properCanonicalAttempts,
    baselineInfo: baseInfo,
    baselineStatus: bq.status,
    baselineHarm: bq.harm,
    baselineTier: bq.tier,
    baselineDominant: dominantFromVerdict(baseInfo.verdict).dominant,
    baselineRawShape: dominantFromVerdict(baseInfo.verdict).rawShape,
    bestObs: best,
    bestVerdictObj,
    bestVerdictPath,
    bestVerdictDominant: dominantFromVerdict(bestVerdictObj || best.verdict),
    bestVerdictRawShape: dominantFromVerdict(bestVerdictObj || best.verdict).rawShape,
    signalReason: best.reason,
    candidateCount: candidates.length,
    priorShapes: priorInfo.priorShapes,
    priorShas,
  });
}
signalCells.sort((a, b) => a.tag.localeCompare(b.tag) || a.family.localeCompare(b.family));

// ---- shape selection per cell --------------------------------------------------------------------
const ALLOWED_SCRIPT_SHAPE = key => !UNDELIVERABLE_CELLS.has(key);
function chooseCellShape(cell) {
  const key = cell.key;
  const baseDom = cell.baselineDominant;
  const aim = (baseDom && !['none', 'not_measured'].includes(baseDom))
    ? baseDom
    : (cell.bestVerdictDominant && !['none', 'not_measured'].includes(cell.bestVerdictDominant)
      ? cell.bestVerdictDominant
      : 'meaning');
  let primary = SHAPE_FOR_GROUP[aim] || 'terminology-register';
  const rawShape = cell.baselineRawShape || primary;
  let avoidedScript = false;
  if (primary === 'language-script-anchor' && !ALLOWED_SCRIPT_SHAPE(key)) { primary = 'terminology-register'; avoidedScript = true; }
  const prior = new Set(cell.priorShapes || []);
  const altMap = {
    'language-script-anchor': ['terminology-register', 'abstract-format', 'completeness-structure', 'orthography-morphology'],
    'abstract-format': ['terminology-register', 'completeness-structure', 'orthography-morphology', 'language-script-anchor'],
    'terminology-register': ['abstract-format', 'completeness-structure', 'orthography-morphology', 'language-script-anchor'],
    'orthography-morphology': ['terminology-register', 'abstract-format', 'completeness-structure', 'language-script-anchor'],
    'completeness-structure': ['terminology-register', 'abstract-format', 'orthography-morphology', 'language-script-anchor'],
  };
  const altCandidates = (altMap[primary] || altMap['terminology-register']).filter(s => !(s === 'language-script-anchor' && (!ALLOWED_SCRIPT_SHAPE(key) || !scriptName(cell.tag))));
  const order = [primary, ...altCandidates];
  let shape = order.find(s => !prior.has(s)) || order[0];
  if (shape === 'language-script-anchor' && (!ALLOWED_SCRIPT_SHAPE(key) || !scriptName(cell.tag))) shape = 'terminology-register';
  if (shape !== primary && primary === 'language-script-anchor' && shape !== 'language-script-anchor') avoidedScript = true;
  const targetDefect = (baseDom && !['none', 'not_measured'].includes(baseDom)) ? baseDom : defectForShape(shape);
  return { shape, primaryShape: rawShape, targetDefect, avoidedScript };
}

// ---- unique fresh text generation ----------------------------------------------------------------
const usedGlobalTexts = new Set();
const usedGlobalShas = new Set();
function enumerateFreshOptions(shape, tag, baseW) {
  const win = windowFor(baseW);
  const L = langName(tag);
  const S = scriptName(tag);
  const bases = [0, 1].map(v => baseText(shape, L, S, v)).map(t => String(t).trim());
  const clauses = EXTRA_CLAUSES[shape].map(fn => fn({ L, S })).filter(Boolean);
  const clauseWords = clauses.map(c => wc(c));
  const target = Math.min(win.hi, win.lo + 2);
  const options = [];
  const seen = new Set();
  for (let b = 0; b < bases.length; b++) {
    const base = bases[b];
    const bw = wc(base);
    const maxExtra = win.hi - bw;
    if (maxExtra < 0) continue;
    const addOption = (sel) => {
      const text = [base, ...sel.map(i => clauses[i])].join(' ');
      if (seen.has(text)) return;
      seen.add(text);
      if (!roughLintOk(text)) return;
      if (ARROW.test(text) || NEGATIVE.test(text)) return;
      const w = wc(text);
      if (w < win.lo || w > win.hi) return;
      const sents = text.split(/(?<=[.!?])\s+/).map(x => x.trim().toLowerCase()).filter(Boolean);
      if (new Set(sents).size !== sents.length) return;
      if (shape === 'language-script-anchor' && !/\b(script|letters|alphabet)\b/i.test(text)) return;
      if (shape !== 'language-script-anchor' && /\bscript\b/i.test(text)) return;
      if (/\bOther script\b|\bOther letters\b|\(Legacy|Legacy Tag/i.test(text)) return;
      options.push({ text, w, score: Math.abs(w - target) * 10 + b * 0.7 + sel.length * 0.03 + (sel.length ? 0 : 0.2) });
    };
    // enumerate clause subsets up to 4 clauses within window
    const rec = (start, sel, sum) => {
      addOption(sel);
      if (sel.length >= 4) return;
      for (let i = start; i < clauses.length; i++) {
        const ns = sum + clauseWords[i];
        if (ns > maxExtra) continue;
        rec(i + 1, [...sel, i], ns);
      }
    };
    rec(0, [], 0);
  }
  options.sort((a, b) => a.score - b.score || a.text.localeCompare(b.text));
  return options;
}
let textOrdinal = 0;
function pickUniqueFreshText(cell, shape) {
  const baseW = wc(suppliedText(cell.tag));
  const baseSha = suppliedText(cell.tag) ? sha(suppliedText(cell.tag)) : null;
  const opts = enumerateFreshOptions(shape, cell.tag, baseW);
  const forbiddenSha = new Set([...cell.priorShas].filter(Boolean));
  if (baseSha) forbiddenSha.add(baseSha);
  for (const o of opts) {
    const h = sha(o.text);
    if (forbiddenSha.has(h)) continue;
    if (usedGlobalShas.has(h)) continue;
    if (usedGlobalTexts.has(o.text)) continue;
    if (o.wc !== undefined) { /* noop */ }
    textOrdinal++;
    usedGlobalTexts.add(o.text);
    usedGlobalShas.add(h);
    return { text: o.text, words: o.w, sha: h, window: windowFor(baseW), optionsCount: opts.length };
  }
  throw new Error(`no unique fresh text for ${cell.key}/${shape} (options ${opts.length}, baseW ${baseW})`);
}

// ---- assign shape + unique text per signal cell ----------------------------------------------------
for (const cell of signalCells) {
  const chosen = chooseCellShape(cell);
  cell.chosenShape = chosen.shape;
  cell.primaryShape = chosen.primaryShape;
  cell.targetDefect = chosen.targetDefect;
  cell.avoidedScript = chosen.avoidedScript;
  const picked = pickUniqueFreshText(cell, chosen.shape);
  cell.text = picked.text;
  cell.words = picked.words;
  cell.directiveSha = picked.sha;
  cell.wordWindow = picked.window;
  cell.shapeSource = 'phase4-signal-fresh';
}
const signalTagSet = [...new Set(signalCells.map(c => c.tag))].sort();

if (process.argv.includes('--analyze')) {
  console.log(JSON.stringify({
    signalCells: signalCells.length,
    signalTags: signalTagSet.length,
    byFamily: signalCells.reduce((m, c) => { m[c.family] = (m[c.family] || 0) + 1; return m; }, {}),
    byWave: signalCells.reduce((m, c) => { m[c.wave || 'NOFLOOR'] = (m[c.wave || 'NOFLOOR'] || 0) + 1; return m; }, {}),
    baselineStatus: signalCells.reduce((m, c) => { m[c.baselineStatus] = (m[c.baselineStatus] || 0) + 1; return m; }, {}),
    baselineMissingKeys: signalCells.filter(c => c.baselineInfo.kind === 'mechanical-missing').map(c => c.key),
    shapes: signalCells.reduce((m, c) => { m[c.chosenShape] = (m[c.chosenShape] || 0) + 1; return m; }, {}),
    sample: signalCells.slice(0, 8).map(c => ({ key: c.key, base: c.baselineStatus, harm: c.baselineHarm, best: c.bestObs.verdict.harm, shape: c.chosenShape, words: c.words, text: c.text })),
  }, null, 2));
  process.exit(0);
}

// ---- group tags into 4 balanced waves -------------------------------------------------------------
const tagCellsMap = new Map();
for (const c of signalCells) {
  if (!tagCellsMap.has(c.tag)) tagCellsMap.set(c.tag, []);
  tagCellsMap.get(c.tag).push(c);
}
for (const [tag, list] of tagCellsMap) list.sort((a, b) => FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family));
const nWaves = 4;
const buckets = Array.from({ length: nWaves }, () => ({ tags: [], cells: 0, scoredByFam: { 'index-translate-9b': 0, 'translategemma-12b': 0 } }));
const sortedTags = signalTagSet.slice().sort((a, b) => {
  const ca = tagCellsMap.get(a).length, cb = tagCellsMap.get(b).length;
  return cb - ca || a.localeCompare(b);
});
for (const tag of sortedTags) {
  let best = 0;
  for (let i = 1; i < nWaves; i++) {
    if (buckets[i].cells < buckets[best].cells || (buckets[i].cells === buckets[best].cells && buckets[i].tags.length < buckets[best].tags.length)) best = i;
  }
  buckets[best].tags.push(tag);
  buckets[best].cells += tagCellsMap.get(tag).length;
  for (const c of tagCellsMap.get(tag)) if (c.baselineStatus === 'scored' && buckets[best].scoredByFam[c.family] !== undefined) buckets[best].scoredByFam[c.family]++;
}
// Rebalance if any bucket lacks at least 2 scored baselines for a family (replicate sample picks scored).
for (const fam of FAMILIES) {
  for (let bi = 0; bi < buckets.length; bi++) {
    if (buckets[bi].scoredByFam[fam] >= 2) continue;
    let swapped = false;
    for (let bj = 0; bj < buckets.length && !swapped; bj++) {
      if (bi === bj || buckets[bj].scoredByFam[fam] <= 2) continue;
      for (const tDonor of buckets[bj].tags) {
        const donorScore = tagCellsMap.get(tDonor).filter(c => c.family === fam && c.baselineStatus === 'scored').length;
        if (!donorScore) continue;
        for (const tRecv of buckets[bi].tags) {
          const recvScore = tagCellsMap.get(tRecv).filter(c => c.family === fam && c.baselineStatus === 'scored').length;
          if (recvScore > 0) continue;
          // swap
          buckets[bj].tags = buckets[bj].tags.filter(t => t !== tDonor);
          buckets[bi].tags = buckets[bi].tags.filter(t => t !== tRecv);
          buckets[bj].tags.push(tRecv);
          buckets[bi].tags.push(tDonor);
          for (const c of tagCellsMap.get(tDonor)) if (c.family === fam && c.baselineStatus === 'scored') { buckets[bj].scoredByFam[fam]--; buckets[bi].scoredByFam[fam]++; }
          for (const c of tagCellsMap.get(tRecv)) if (c.family === fam && c.baselineStatus === 'scored') { buckets[bi].scoredByFam[fam]--; buckets[bj].scoredByFam[fam]++; }
          buckets[bi].cells = buckets[bi].tags.reduce((s, t) => s + tagCellsMap.get(t).length, 0);
          buckets[bj].cells = buckets[bj].tags.reduce((s, t) => s + tagCellsMap.get(t).length, 0);
          swapped = true; break;
        }
        if (swapped) break;
      }
    }
  }
}

const phase4Manifest = {
  generatedAt: new Date().toISOString(),
  ledgerSha256: crypto.createHash('sha256').update(fs.readFileSync(LEDGER_PATH)).digest('hex'),
  phase: 4,
  signalRule: {
    definition: 'Pre-registered improvement signal on an eligible non-working cell with totalAttempts < 3: at least one valid proper canonical attempt is scored and either baseline is language_failure/not_measured or its harm is at least 1 point lower than baseline or its canonical derived tier is better than baseline.',
    eligiblePopulation: 'frozen corrected ledger non-working eligible cells (Phase 3)',
    maxTotalAttempts: 3,
    thirdAttemptOnly: true,
  },
  shapeRule: 'Fresh positive template text per (tag, family) from its own baseline defect profile; shape differs from prior Phase 3 floor shapes where possible; known-undeliverable cells never script-pinned; no cross-family copies when profiles differ.',
  signals: { totalCells: signalCells.length, totalTags: signalTagSet.length, cells: [] },
  phase4: {
    reserveBaseCeiling: 232,
    reserveHardCap: 348,
    waves: [],
    activeCellsTotal: signalCells.length,
    textsTotal: signalCells.length,
  },
  warnings: [],
};

const ALLOWED_KINDS = new Set(['operator-deferral']);

function rowsToMeasureLayout(parsed, meta) {
  const arr = Array.isArray(parsed) ? parsed : (parsed.rows ? Object.keys(parsed.rows).sort((a, b) => Number(a) - Number(b)).map(k => parsed.rows[k]) : null);
  if (!Array.isArray(arr) || arr.length !== 44) return null;
  const rows = {};
  for (let i = 0; i < arr.length; i++) {
    const r = arr[i];
    const raw = String(r.raw_translation || r.translation || '');
    const norm = String(r.normalized_translation || raw);
    if (!r.id || !r.source_text || !norm.trim()) return null;
    rows[i] = {
      id: r.id, source_text: r.source_text, context: r.context || '',
      raw_translation: raw, normalized_translation: norm,
      arm: 'A0', directive_sha256: meta.directive_sha256,
      carried_from: meta.carried_from || null,
      prompt_sha256: r.prompt_sha256 || null,
      delivery: 'raw',
    };
  }
  return { meta, rows };
}

function writePhase4Wave(idx, tags) {
  const round = `gapP${idx}`;
  const cohort = tags.slice().sort();
  const roundDir = roundDirFor(round);
  for (const arm of ['A0', 'A0r2', 'C1']) {
    const d = path.join(ROOT, 'eval', 'runs', `steering-${round}-${arm}`, 'verdicts_v3');
    if (isDir(d)) {
      const files = [];
      const walk = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.json')) files.push(p); } };
      walk(d);
      if (files.length) throw new Error(`refusing: ${rel(d)} already has verdict files`);
    }
  }
  fs.rmSync(roundDir, { recursive: true, force: true });
  fs.mkdirSync(roundDir, { recursive: true });
  const armsMain = { note: `Steering judgement-gap phase4 third-attempt wave ${round}`, round, kind: 'phase4', arms: { A0: {}, C1: {} } };
  const armsCand = { note: `Candidate arms only for measure — ${round}`, round, kind: 'phase4', arms: { C1: {} } };
  const armsBase = { note: `Baseline regeneration arms for ${round} (none expected: all baselines carried or mechanical)`, round, kind: 'phase4', arms: { A0: {} } };
  for (const tag of cohort) armsMain.arms.A0[tag] = baselineSpec(tag);
  const runtime = {
    round, at: new Date().toISOString(),
    carryCells: [], regenCells: [], mechanicalCells: [],
    byFamily: { 'index-translate-9b': [], 'translategemma-12b': [] },
    errors: [], carryVerdicts: {},
  };
  const mechEntries = [];
  const activeCells = [];
  const baselinePlan = {};
  const manifestSignals = [];

  for (const tag of cohort) {
    const cells = tagCellsMap.get(tag) || [];
    const activeFams = cells.map(c => c.family);
    const shapesByFam = {};
    const axisByFam = {};
    const textByFamily = {};
    const provenance = {};
    const firstFam = cells[0].family;
    const armAxis = SHAPE_AXIS[cells[0].chosenShape];
    const allSameShape = cells.every(c => c.chosenShape === cells[0].chosenShape);
    const armShape = allSameShape ? cells[0].chosenShape : 'per-family';
    for (const cell of cells) {
      const fam = cell.family;
      const key = cell.key;
      const shape = cell.chosenShape;
      shapesByFam[fam] = shape;
      axisByFam[fam] = SHAPE_AXIS[shape];
      textByFamily[fam] = cell.text;
      const info = cell.baselineInfo;
      const baseDom = info.verdict ? dominantFromVerdict(info.verdict).dominant : 'not_measured';
      const rawShape = info.verdict ? dominantFromVerdict(info.verdict).rawShape : 'terminology-register';
      const targetDefect = (baseDom && !['none', 'not_measured'].includes(baseDom)) ? baseDom : defectForShape(shape);
      const prov = {
        source: 'fresh-template',
        directiveSha: cell.directiveSha,
        words: cell.words,
        playbookShape: shape,
        profileAxis: SHAPE_AXIS[shape],
        axis: armAxis,
        baselineProfileShape: rawShape,
        baselineDominantDefect: baseDom,
        targetDefect,
        shapeSource: cell.shapeSource,
        undeliverableScriptPinAvoided: cell.avoidedScript,
        evidenceClass: 'playbook-template',
        wordWindow: cell.wordWindow,
        sharedAcrossFamilies: false,
        signal: true,
        signalReason: cell.signalReason,
        priorFloorShapes: cell.priorShapes,
      };
      provenance[fam] = prov;

      if (info.kind === 'carry' || info.kind === 'zero-carry') {
        const outFamDir = path.join(roundDir, 'A0', fam);
        fs.mkdirSync(outFamDir, { recursive: true });
        const outPath = path.join(outFamDir, `${tag}.json`);
        if (info.kind === 'carry') {
          fs.copyFileSync(info.layoutPath, outPath);
        } else {
          const parsed = readJson(info.translationPath);
          const layout = rowsToMeasureLayout(parsed, {
            model: EXPECTED_MODEL[fam],
            axis: info.layoutMeta.axis,
            words: info.layoutMeta.words,
            directive_sha256: info.layoutMeta.directive_sha256,
            round,
            arm: 'A0',
            promptVersion: 'v5-raw-delivery-and-named-language',
            delivery: 'raw',
            gpu_fallback: false,
            options: { temperature: 0, top_p: 1, num_ctx: 2048, num_predict: 512 },
            carried_from: info.layoutMeta.carried_from || info.sourceRun || null,
          });
          if (!layout) throw new Error(`zero-floor carry layout conversion failed for ${key} (${rel(info.translationPath)})`);
          fs.writeFileSync(outPath, JSON.stringify(layout, null, 2) + '\n');
        }
        const vsha = info.verdict.translation_sha256 || info.translationSha256;
        runtime.carryCells.push({
          tag, family: fam, translationSha256: vsha, sourceRun: info.sourceRun,
          translationFoundAt: rel(info.kind === 'zero-carry' ? info.translationPath : info.layoutPath),
          verdictSource: rel(info.verdictPath), directiveShaOk: true,
        });
        runtime.carryVerdicts[key] = rel(info.verdictPath);
        baselinePlan[key] = {
          status: 'carry-opt', action: 'carry', sourceRun: info.sourceRun,
          translationSha256: vsha, modelTag: EXPECTED_MODEL[fam],
          options: { temperature: 0, top_p: 1, num_ctx: 2048, num_predict: 512 },
          kind: `phase4-${info.kind}`, signal: true,
        };
      } else if (info.kind === 'needs-regen') {
        // Zero-floor signal cell whose selected baseline is absent or not canonical (-opt/temperature0):
        // regenerate its canonical baseline in this wave with the same generate loop.
        const reason = `Canonical baseline regeneration for zero-floor signal cell: ${info.reason || 'baseline missing/non-canonical'}`;
        runtime.regenCells.push({ tag, family: fam, why: reason });
        runtime.byFamily[fam].push(tag);
        armsBase.arms.A0[tag] = baselineSpec(tag);
        baselinePlan[key] = { status: 'regenerate', action: 'generate', reason, axis: suppliedText(tag) ? 'baseline' : 'baseline-none', signal: true };
      } else {
        const detail = info.evidence && info.evidence.detail ? info.evidence.detail : null;
        const priorWave = info.wave || 'zero-floor';
        const reason = detail
          ? `Mechanical/instrument baseline exclusion carried forward from steering-${priorWave}: ${detail.reason}`
          : `Baseline not measured on prior floor (steering-${priorWave}); cell has a pre-registered improvement signal from a scored candidate; mechanical failure consumes no attempt.`;
        const ev = detail && Array.isArray(detail.evidence) && detail.evidence.length
          ? detail.evidence.slice()
          : [`eval/runs/steering-${priorWave}/_mechanical_exclusions.json`];
        runtime.mechanicalCells.push({ tag, family: fam, reason, priorWave, evidence: ev });
        mechEntries.push({
          arm: 'A0', tag, family: fam, reason,
          attempts: detail && detail.attempts ? detail.attempts : 'prior recorded mechanical baseline failure; no valid baseline verdict; no attempt consumed',
          evidence: ev, priorRecordedIn: info.evidence && info.evidence.mechanicalFile ? info.evidence.mechanicalFile : null,
          wave: round, carryForward: true,
        });
        baselinePlan[key] = { status: 'mechanical-exclusion', action: 'mechanical-exclusion', reason, signal: true };
      }
      activeCells.push({
        tag, family: fam, need: 1,
        totalAttemptsBefore: cell.totalAttempts,
        properCanonicalBefore: cell.properCanonicalAttempts,
        baseline: baselinePlan[key],
        signal: true,
        signalReason: cell.signalReason,
        priorFloorShapes: cell.priorShapes,
        candidates: { attempt1: prov },
      });
      manifestSignals.push({
        key, tag, family: fam, wave: round, priorFloorWave: cell.wave,
        totalAttemptsBefore: cell.totalAttempts, properCanonicalBefore: cell.properCanonicalAttempts,
        baseline: {
          kind: info.kind, status: cell.baselineStatus, harm: cell.baselineHarm, tier: cell.baselineTier,
          dominant: baseDom, verdictPath: info.verdictPath ? rel(info.verdictPath) : null,
        },
        bestCandidate: {
          harm: cell.bestObs.verdict.harm, tier: cell.bestObs.verdict.tier,
          runDir: cell.bestObs.obs.runDir, arm: cell.bestObs.obs.arm,
          verdictPath: cell.bestVerdictPath ? rel(cell.bestVerdictPath) : null,
          reason: cell.signalReason, candidateCount: cell.candidateCount,
        },
        chosenShape: shape, primaryShape: cell.primaryShape, targetDefect,
        priorFloorShapes: cell.priorShapes,
        wordWindow: cell.wordWindow, words: cell.words, directiveSha: cell.directiveSha,
        text: cell.text,
      });
    }
    const specMain = {
      axis: armAxis,
      playbookShape: armShape,
      axisByFamily: axisByFam,
      shapeByFamily: shapesByFam,
      textByFamily,
      provenance,
    };
    armsMain.arms.C1[tag] = specMain;
    armsCand.arms.C1[tag] = specMain;
  }
  // write arms files + hashes
  const armsFileAbs = path.join(ROOT, 'eval', 'steering', `arms_${round}.json`);
  fs.writeFileSync(armsFileAbs, JSON.stringify(armsMain, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'eval', 'steering', `arms_${round}_cand.json`), JSON.stringify(armsCand, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'eval', 'steering', `arms_${round}_base.json`), JSON.stringify(armsBase, null, 2) + '\n');
  const armsSha = crypto.createHash('sha256').update(fs.readFileSync(armsFileAbs)).digest('hex');
  const activeKeys = activeCells.map(c => `${c.tag}|${c.family}`).sort();
  const shipping = activeCells.map(c => `${c.tag}:${c.family}`).sort();
  const plan = {
    round, rule: 'ladder', createdAt: new Date().toISOString(),
    cohort, families: FAMILIES, arms: ['C1'], shipping,
    holmN: shipping.length, fwer: 0.05,
    armsFile: `eval/steering/arms_${round}.json`, armsSha256: armsSha,
    budget: { base: null, cap: null, note: 'filled by preflight --write-budget; no judge call before planning' },
    note: `Steering judgement-gap phase4 third-attempt wave ${round}: ${activeCells.length} signal cells, ${shipping.length} shipping comparisons; carried/mechanical baselines only (0 baseline regeneration calls)`,
  };
  fs.writeFileSync(path.join(roundDir, '_round_plan.json'), JSON.stringify(plan, null, 2) + '\n');
  // coverage exclusions
  const activeSet = new Set(activeKeys);
  const exclusions = [];
  for (const tag of cohort) {
    for (const fam of ALL_FAMILIES) {
      if (activeSet.has(`${tag}|${fam}`)) continue;
      if (fam === 'translategemma-27b' || fam === 'index-translate-35b') {
        exclusions.push({ tag, family: fam, kind: 'operator-deferral', reason: 'Heavy family unmeasured at this delivery (operator decision heavy-families-contract).' });
      } else {
        const c = ledger.cells[`${tag}|${fam}`];
        if (c && c.capped) {
          const keys = (c.attemptKeys || []).slice(0, 3).join('; ');
          exclusions.push({ tag, family: fam, kind: 'operator-deferral', reason: `Attempt cap reached: ${c.totalAttempts} valid judged attempts already on this cell${keys ? ` (${keys})` : ''}; no further steering work.` });
        } else {
          exclusions.push({ tag, family: fam, kind: 'operator-deferral', reason: 'No Phase 4 third-attempt assignment: cell did not show a pre-registered improvement signal after its Phase 2/3 floor attempts.' });
        }
      }
    }
  }
  fs.writeFileSync(path.join(roundDir, '_coverage_exclusions.json'), JSON.stringify({
    at: new Date().toISOString(), round,
    note: 'Coverage exclusions for the steering judgement-gap phase4 third-attempt wave. Heavy families are unmeasured by contract; omitted families/cells are non-signal or capped by the pre-registered rule.',
    exclusions,
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(roundDir, '_baseline_plan_runtime.json'), JSON.stringify(runtime, null, 2) + '\n');
  fs.writeFileSync(path.join(roundDir, '_baseline_carry_verdicts.json'), JSON.stringify(runtime.carryVerdicts, null, 2) + '\n');
  fs.writeFileSync(path.join(roundDir, '_mechanical_exclusions.json'), JSON.stringify({
    round, at: new Date().toISOString(),
    note: 'Mechanical baseline exclusions carried forward from prior floor waves; mechanical/instrument failures do not consume a judged attempt; valid paid verdicts kept; no new baseline verdict generated.',
    cells: mechEntries,
  }, null, 2) + '\n');
  // manifest wave object
  const waveManifest = {
    round, kind: 'phase4', tags: cohort,
    activeCells,
    baselinePlan,
    armsFile: `eval/steering/arms_${round}.json`,
    armsCandFile: `eval/steering/arms_${round}_cand.json`,
    armsBaseFile: `eval/steering/arms_${round}_base.json`,
    armsSha256: armsSha,
    candidateArms: ['C1'],
    holmN: plan.holmN,
    baselineRegenTags: [],
    shipping,
  };
  return { waveManifest, manifestSignals, stats: { round, tags: cohort.length, cells: activeCells.length, carry: runtime.carryCells.length, regen: runtime.regenCells.length, mechanical: runtime.mechanicalCells.length } };
}

{
  let idx = 0;
  for (const b of buckets) {
    idx++;
    const r = writePhase4Wave(idx, b.tags);
    phase4Manifest.phase4.waves.push(r.waveManifest);
    for (const s of r.manifestSignals) phase4Manifest.signals.cells.push(s);
    phase4Manifest.warnings.push(...[]);
  }
  phase4Manifest.signals.cells.sort((a, b) => a.tag.localeCompare(b.tag) || a.family.localeCompare(b.family));
  phase4Manifest.phase4.tags = signalTagSet;
  fs.writeFileSync(OUT_PHASE4_MANIFEST, JSON.stringify(phase4Manifest, null, 2) + '\n');
  fs.writeFileSync(OUT_SIGNALS, JSON.stringify({
    at: phase4Manifest.generatedAt,
    ledgerSha256: phase4Manifest.ledgerSha256,
    rule: phase4Manifest.signalRule,
    totalCells: phase4Manifest.signals.totalCells,
    totalTags: phase4Manifest.signals.totalTags,
    waves: phase4Manifest.phase4.waves.map(w => ({ round: w.round, tags: w.tags.length, cells: w.activeCells.length })),
    cells: phase4Manifest.signals.cells,
  }, null, 2) + '\n');
  console.log(JSON.stringify({
    manifest: rel(OUT_PHASE4_MANIFEST),
    signalsReport: rel(OUT_SIGNALS),
    signalCells: phase4Manifest.signals.totalCells,
    signalTags: phase4Manifest.signals.totalTags,
    waves: phase4Manifest.phase4.waves.map(w => ({
      round: w.round, tags: w.tags.length, cells: w.activeCells.length,
      carry: w.activeCells.filter(c => c.baseline.action === 'carry').length,
      generate: w.activeCells.filter(c => c.baseline.action === 'generate').length,
      mechanical: w.activeCells.filter(c => c.baseline.action === 'mechanical-exclusion').length,
      shipping: w.shipping.length, holmN: w.holmN,
    })),
    texts: phase4Manifest.signals.cells.length,
  }, null, 2));
}
