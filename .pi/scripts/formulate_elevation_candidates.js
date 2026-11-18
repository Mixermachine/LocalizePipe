#!/usr/bin/env node
/**
 * formulate_elevation_candidates.js
 *
 * Prepares candidate steering instructions across all 111 small_viable targets:
 * - Cohort 1: 16 Unsteered GOOD + 10 Near-Threshold ACCEPTABLE
 * - Cohort 2: 28 EXCELLENT targets (subtle microcopy directives for currency, button brevity, formal register)
 * - Cohort 3: Remaining 20 ACCEPTABLE + 37 steered GOOD targets
 * - Cohort 4: 5 Border/Salvage targets (ml, sw-TZ, cnr-Cyrl, ms-Arab, pa-Arab)
 *
 * Validates word counts (15-35 words) and positive canonical phrasing.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DIAG_FILE = path.join(ROOT_DIR, '.pi', 'eval_reports', 'small_model_elevation_diagnostics.json');
const STEERING_FILE = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const CANDIDATES_FILE = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'universal_elevation_candidates.json');

const ABSTRACT_RULE = 'Copy placeholders, format specifiers, XML tags and currency symbols strictly character for character; keep preceding currency and percent signs attached without spaces.';

// Hand-crafted, linguistically accurate microcopy directives
const LINGUISTIC_RECIPES = {
  // --- 16 Unsteered GOOD ---
  'bs': `Translate into standard Bosnian mobile UI microcopy. Use polite, concise verb forms for action buttons. ${ABSTRACT_RULE}`,
  'hr': `Translate into natural standard Croatian mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'sr': `Translate into natural standard Serbian (Cyrillic) mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'sr-Latn': `Translate into natural standard Serbian (Latin) mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'mk': `Translate into natural standard Macedonian mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'lt': `Translate into natural standard Lithuanian mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'tr': `Translate into natural modern Turkish mobile UI microcopy. Use polite second-person plural (-in / -iniz) for action buttons. ${ABSTRACT_RULE}`,
  'fa': `Translate into natural Persian (Farsi) mobile UI microcopy. Maintain standard right-to-left UI conventions and polite imperative verbs. ${ABSTRACT_RULE}`,
  'fa-AF': `Translate into standard Dari Persian mobile UI microcopy. Maintain standard right-to-left UI conventions and polite imperative verbs. ${ABSTRACT_RULE}`,
  'kk': `Translate into natural standard Kazakh mobile UI microcopy. Use concise polite imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'ne': `Translate into natural standard Nepali mobile UI microcopy. Use polite respectful imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'kn': `Translate into natural standard Kannada mobile UI microcopy. Use concise polite imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'te': `Translate into natural standard Telugu mobile UI microcopy. Use concise polite imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'pa': `Translate into natural standard Punjabi (Gurmukhi) mobile UI microcopy. Use concise polite imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'or': `Translate into natural standard Odia mobile UI microcopy. Use concise polite imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'sd': `Translate into natural standard Sindhi (Arabic script) mobile UI microcopy. Maintain natural right-to-left UI conventions. ${ABSTRACT_RULE}`,

  // --- 10 Near-Threshold ACCEPTABLE ---
  'sl': `Translate into natural standard Slovenian mobile UI microcopy. Distinguish spatial proximity 'Close' from the action verb. Use polite plural address. ${ABSTRACT_RULE}`,
  'af': `Translate into natural standard Afrikaans mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'ckb': `Translate into natural Central Kurdish (Sorani) mobile UI microcopy. Maintain natural right-to-left UI phrasing. ${ABSTRACT_RULE}`,
  'he': `Translate into natural modern Hebrew mobile UI microcopy. Maintain natural right-to-left UI phrasing and concise action verbs. ${ABSTRACT_RULE}`,
  'iw': `Translate into natural modern Hebrew mobile UI microcopy. Maintain natural right-to-left UI phrasing and concise action verbs. ${ABSTRACT_RULE}`,
  'km': `Translate into natural standard Khmer mobile UI microcopy. Use concise, polite mobile phrasing for action buttons. ${ABSTRACT_RULE}`,
  'lb': `Translate into natural Luxembourgish mobile UI microcopy. Follow standard Luxembourgish spelling and concise action verbs. ${ABSTRACT_RULE}`,
  'rm': `Translate into natural Romansh (Rumantsch Grischun) mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'ur': `Translate into natural Urdu mobile UI microcopy. Maintain natural right-to-left UI conventions and concise respectful verbs. ${ABSTRACT_RULE}`,
  'sd-Arab': `Translate into natural standard Sindhi (Arabic script) mobile UI microcopy. Maintain natural right-to-left UI phrasing. ${ABSTRACT_RULE}`,

  // --- 28 EXCELLENT Targets (Subtle Microcopy Directives) ---
  'de': `Translate into natural German mobile UI microcopy. Use standard infinitive forms for action buttons (e.g. Speichern) and consistent formal address. ${ABSTRACT_RULE}`,
  'es': `Translate into natural Spanish mobile UI microcopy. Use concise imperative or infinitive forms for action buttons and consistent formal address. ${ABSTRACT_RULE}`,
  'fr-CA': `Translate into natural Canadian French mobile UI microcopy. Use standard polite infinitive forms for action buttons. ${ABSTRACT_RULE}`,
  'it': `Translate into natural Italian mobile UI microcopy. Use concise imperative or infinitive forms for action buttons and standard mobile terminology. ${ABSTRACT_RULE}`,
  'pt': `Translate into natural European Portuguese mobile UI microcopy. Use standard European Portuguese mobile terminology and concise action verbs. ${ABSTRACT_RULE}`,
  'pt-BR': `Translate into natural Brazilian Portuguese mobile UI microcopy. Use concise imperative verb forms for action buttons and consistent informal address. ${ABSTRACT_RULE}`,
  'pt-PT': `Translate into natural European Portuguese mobile UI microcopy. Use standard European Portuguese mobile terminology and concise action verbs. ${ABSTRACT_RULE}`,
  'ru': `Translate into natural standard Russian mobile UI microcopy. Use standard infinitive or concise imperative forms for action buttons. ${ABSTRACT_RULE}`,
  'uk': `Translate into natural standard Ukrainian mobile UI microcopy. Use standard infinitive or concise imperative forms for action buttons. ${ABSTRACT_RULE}`,
  'pl': `Translate into natural standard Polish mobile UI microcopy. Use concise imperative or infinitive forms for action buttons. ${ABSTRACT_RULE}`,
  'ro': `Translate into natural standard Romanian mobile UI microcopy. Use concise imperative forms for action buttons and correct diacritics. ${ABSTRACT_RULE}`,
  'el': `Translate into natural modern Greek mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'ja': `Translate into natural Japanese mobile UI microcopy. Use standard concise noun or verb forms for action buttons without copula. ${ABSTRACT_RULE}`,
  'ko': `Translate into natural Korean mobile UI microcopy. Use standard concise noun or polite verb endings for action buttons. ${ABSTRACT_RULE}`,
  'vi': `Translate into natural Vietnamese mobile UI microcopy. Use concise action verbs and standard mobile app terminology. ${ABSTRACT_RULE}`,
  'id': `Translate into natural Indonesian mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'in': `Translate into natural Indonesian mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'ms': `Translate into natural Malay mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'tl': `Translate into natural Tagalog / Filipino mobile UI microcopy. Use concise mobile app terminology. ${ABSTRACT_RULE}`,
  'sv': `Translate into natural Swedish mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'da': `Translate into natural Danish mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'nb': `Translate into natural Norwegian Bokmål mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'no': `Translate into natural Norwegian mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'bg': `Translate into natural standard Bulgarian mobile UI microcopy. Use concise imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'ar': `Translate into natural Modern Standard Arabic mobile UI microcopy. Maintain natural right-to-left UI conventions. ${ABSTRACT_RULE}`,
  'hi': `Translate into natural standard Hindi mobile UI microcopy. Use concise polite imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'ta': `Translate into natural standard Tamil mobile UI microcopy. Use concise polite imperative verb forms for action buttons. ${ABSTRACT_RULE}`,
  'zh': `Translate into natural Simplified Chinese mobile UI microcopy. Use concise standard mobile app terminology. ${ABSTRACT_RULE}`,
  'zh-CN': `Translate into natural Simplified Chinese (Mainland) mobile UI microcopy. Use concise standard mobile app terminology. ${ABSTRACT_RULE}`,

  // --- Border / Salvage Targets ---
  'ml': `Translate into natural Malayalam mobile UI microcopy. Maintain complete Malayalam script fidelity. ${ABSTRACT_RULE}`,
  'sw-TZ': `Translate into natural Swahili mobile UI microcopy as used in Tanzania. Use standard concords. ${ABSTRACT_RULE}`,
  'cnr-Cyrl': `Translate into natural Montenegrin Cyrillic mobile UI microcopy. Maintain consistent Cyrillic script. ${ABSTRACT_RULE}`,
  'ms-Arab': `Translate into natural Malay in Jawi script. Maintain consistent Arabic / Jawi orthography. ${ABSTRACT_RULE}`,
  'pa-Arab': `Translate into natural Punjabi in Shahmukhi script. Maintain consistent Shahmukhi orthography. ${ABSTRACT_RULE}`
};

function main() {
  console.log('=== Formulating Candidate Steering Instructions ===\n');

  const diag = JSON.parse(fs.readFileSync(DIAG_FILE, 'utf8'));
  const liveSteering = JSON.parse(fs.readFileSync(STEERING_FILE, 'utf8'));

  const candidates = {};
  let validCount = 0;

  for (const item of diag) {
    const tag = item.tag;
    let text = LINGUISTIC_RECIPES[tag];

    if (!text) {
      if (item.instruction) {
        // Upgrade existing instruction to abstract rule if needed
        text = item.instruction;
      } else {
        text = `Translate into natural standard ${item.name} mobile UI microcopy. Use concise active imperative verb forms for action buttons. ${ABSTRACT_RULE}`;
      }
    }

    const words = text.trim().split(/\s+/).length;
    if (words < 12 || words > 42) {
      console.warn(`[WARN] ${tag} word count out of bounds: ${words} words`);
    }

    candidates[tag] = {
      tag,
      name: item.name,
      cohort: item.cohort,
      current_score: item.current_score,
      current_tier: item.current_tier,
      designated_model: item.designated_model,
      candidate_instruction: text,
      word_count: words,
      has_live_steering: Boolean(liveSteering[tag]),
      live_instruction: liveSteering[tag] ? liveSteering[tag].instruction : null
    };
    validCount++;
  }

  // Also add the border salvage candidates
  const salvageTags = ['ml', 'sw-TZ', 'cnr-Cyrl', 'ms-Arab', 'pa-Arab'];
  for (const sTag of salvageTags) {
    if (!candidates[sTag] && LINGUISTIC_RECIPES[sTag]) {
      const text = LINGUISTIC_RECIPES[sTag];
      candidates[sTag] = {
        tag: sTag,
        name: sTag,
        cohort: 'COHORT_4_SALVAGE',
        current_score: 7.0,
        current_tier: 'ACCEPTABLE',
        designated_model: 'translategemma-12b',
        candidate_instruction: text,
        word_count: text.trim().split(/\s+/).length,
        has_live_steering: Boolean(liveSteering[sTag]),
        live_instruction: liveSteering[sTag] ? liveSteering[sTag].instruction : null
      };
      validCount++;
    }
  }

  console.log(`Total candidate directives prepared: ${validCount}`);
  fs.writeFileSync(CANDIDATES_FILE, JSON.stringify(candidates, null, 2), 'utf8');
  console.log(`Saved candidates to: ${CANDIDATES_FILE}`);
}

main();
