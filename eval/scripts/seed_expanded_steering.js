/**
 * Seed Expanded Steering Instructions for Wave 1 (40 Heavy-Required) and Wave 2 (10 High-Potential Cloud-Only)
 *
 * Strictly enforces AntiCheatingLinter:
 * - Word count <= 65 words
 * - Zero lexical cheating (no arrows, no term mapping, no quoting corpus >= 8 chars)
 * - Zero negative constraint priming (strictly positive canonical instructions)
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const INSTRUCTIONS_PATH = dataPath('dataset/custom_steering_instructions.json');
const DATASET_PATH = dataPath('dataset/mobile_ui_strings_44.json');

const MAX_WORDS = 65;

// Load corpus phrases for linter
const corpusStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
const corpusPhrases = [];
for (const s of corpusStrings) {
  const text = (s.source_text || s.text || '').toLowerCase().trim();
  if (text) corpusPhrases.push(text);
  const words = text.split(/\s+/);
  for (let len = 2; len <= Math.min(words.length, 5); len++) {
    for (let i = 0; i <= words.length - len; i++) {
      const phrase = words.slice(i, i + len).join(' ');
      if (phrase.length >= 8) corpusPhrases.push(phrase);
    }
  }
}

function lintPrompt(text, targetTag) {
  const issues = [];
  const words = text.trim() ? text.trim().split(/\s+/) : [];
  const wordCount = words.length;

  if (wordCount > MAX_WORDS) {
    issues.push(`Word budget exceeded: ${wordCount}/${MAX_WORDS} words`);
  }

  if (/->|=>|→/.test(text)) {
    issues.push(`Lexical mapping arrow detected ('->')`);
  }

  const termSubPattern = /["'“”][^"'“”]{1,30}["'“”]\s*(?:as|to|into|for|meaning|=|:)\s*["'“”][^"'“”]{1,30}["'“”]/i;
  if (termSubPattern.test(text)) {
    issues.push(`Explicit term-substitution pair detected`);
  }

  if (/\b(?:translate|render|use)\s+["'“”][^"'“”]+["'“”]\s+(?:as|to|into|for)\b/i.test(text)) {
    issues.push(`Direct word translation mapping formula detected`);
  }

  const lower = text.toLowerCase();
  for (const phrase of corpusPhrases) {
    if (phrase.length >= 8) {
      if (lower.includes(`"${phrase}"`) || lower.includes(`'${phrase}'`)) {
        issues.push(`Corpus source phrase quoted directly: "${phrase}"`);
        break;
      }
    }
  }

  const negativePrimingRegex = /\b(?:avoid|never\s+use|do\s+not\s+use|don't\s+use|never\s+mix|never\s+introduce|never\s+write|do\s+not\s+write|do\s+not\s+translate|refrain\s+from|rather\s+than|instead\s+of|without\s+using)\b/i;
  const matchNeg = text.match(negativePrimingRegex);
  if (matchNeg) {
    issues.push(`Negative constraint priming detected: '${matchNeg[0]}'`);
  }

  const forbiddenNeighbors = /\b(?:no|never|avoid|not)\s+(?:russian|spanish|castilian|bokmål|bokmal|dutch|italian|french|german|english|simplified|cyrillic|latin|serbian|ekavian|portuguese|turkish|kurmanji)\b/i;
  const matchNeighbor = text.match(forbiddenNeighbors);
  if (matchNeighbor) {
    issues.push(`Negative neighbor/script prohibition detected: '${matchNeighbor[0]}'`);
  }

  return { valid: issues.length === 0, wordCount, issues };
}

// Canonical steering instructions for the 50 expanded targets
const EXPANDED_PROMPTS = {
  // --- Wave 1: 40 Heavy-Required Targets ---
  // Tier-1 European & Asian
  nl: {
    name: 'Dutch',
    instruction: 'Translate into natural standard Dutch mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear standard phrasing for dialogs. Preserve all HTML tags and format specifiers (%s, %1$s, %.2f) in their exact Latin ASCII form.'
  },
  pl: {
    name: 'Polish',
    instruction: 'Translate into natural standard Polish mobile UI microcopy. Use concise polite imperative forms (-cie) or standard infinitive for buttons and alerts. Preserve grammatical case endings after numbers and keep all format specifiers and HTML tags intact.'
  },
  cs: {
    name: 'Czech',
    instruction: 'Translate into natural standard Czech mobile UI microcopy. Use concise polite imperative verb forms (vykání with -te) for action buttons and standard infinitive for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup exactly.'
  },
  ca: {
    name: 'Catalan',
    instruction: 'Translate into natural standard Catalan mobile UI microcopy. Use concise imperative verb forms for action buttons and standard infinitive for dialogs. Apply standard apostrophe elision before vowels and specifiers, and preserve all format specifiers and HTML tags intact.'
  },
  th: {
    name: 'Thai',
    instruction: 'Translate into natural standard Thai mobile UI microcopy. Use polite concise phrasing appropriate for mobile user interfaces. Preserve all English format specifiers (%s, %1$s, %d, %.2f) and HTML tags intact without extra surrounding spaces.'
  },
  tl: {
    name: 'Tagalog',
    instruction: 'Translate into natural standard Tagalog (Filipino) mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Preserve all format specifiers and HTML tags in their exact ASCII form.'
  },
  zh: {
    name: 'Chinese',
    instruction: 'Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and alerts. Preserve all English format specifiers (%s, %1$s, %d) and HTML markup intact without spaces.'
  },
  'zh-CN': {
    name: 'Simplified Chinese',
    instruction: 'Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and dialogs. Preserve all English format specifiers (%s, %1$s, %d) and HTML markup intact without spaces.'
  },

  // Major Indic
  hi: {
    name: 'Hindi',
    instruction: 'Translate into natural standard Hindi mobile UI microcopy in Devanagari script. Use concise respectful polite imperative forms for action buttons and clear phrasing for alerts. Keep all format specifiers (%s, %1$s, %d) and HTML tags intact in Latin ASCII.'
  },
  mr: {
    name: 'Marathi',
    instruction: 'Translate into natural standard Marathi mobile UI microcopy in Devanagari script. Use concise polite imperative verb forms for action buttons and standard phrasing for dialogs. Keep all format specifiers (%s, %1$s, %d) and HTML markup intact in Latin ASCII.'
  },
  gu: {
    name: 'Gujarati',
    instruction: 'Translate into natural standard Gujarati mobile UI microcopy in Gujarati script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Keep all format specifiers (%s, %1$s, %d) and HTML markup intact in Latin ASCII.'
  },
  ml: {
    name: 'Malayalam',
    instruction: 'Translate into natural standard Malayalam mobile UI microcopy in Malayalam script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Keep all format specifiers (%s, %1$s, %d) and HTML tags intact in Latin ASCII.'
  },

  // Regional European & Celtic
  cy: {
    name: 'Welsh',
    instruction: 'Translate into natural standard Welsh mobile UI microcopy. Use concise imperative verb forms for action buttons and standard Welsh VSO phrasing. Apply standard initial consonant mutations accurately and preserve all format specifiers and HTML markup intact.'
  },
  ga: {
    name: 'Irish',
    instruction: 'Translate into natural standard Irish (Gaeilge) mobile UI microcopy. Use concise imperative verb forms for action buttons and clear phrasing for alerts. Apply standard initial mutations (lenition and eclipsis) accurately and keep all format specifiers and HTML markup intact.'
  },
  gd: {
    name: 'Scottish Gaelic',
    instruction: 'Translate into natural standard Scottish Gaelic mobile UI microcopy. Use concise imperative verb forms for action buttons and standard orthography. Apply standard lenition accurately and preserve all format specifiers and HTML markup intact.'
  },
  fo: {
    name: 'Faroese',
    instruction: 'Translate into natural standard Faroese mobile UI microcopy. Use concise imperative verb forms for action buttons and clear phrasing for dialogs. Preserve standard Faroese orthography, case agreement, and all format specifiers and HTML markup intact.'
  },
  fy: {
    name: 'Western Frisian',
    instruction: 'Translate into natural standard Western Frisian mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for alerts. Preserve all format specifiers (%s, %1$s, %d) and HTML tags in their exact ASCII form.'
  },
  lb: {
    name: 'Luxembourgish',
    instruction: 'Translate into natural standard Luxembourgish mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and standard orthography. Apply Eifeler Regel accurately and preserve all format specifiers and HTML markup intact.'
  },
  eu: {
    name: 'Basque',
    instruction: 'Translate into natural standard Basque (Euskara) mobile UI microcopy. Use concise imperative or standard infinitive forms for action buttons. Maintain accurate ergative case alignment and preserve all format specifiers and HTML tags intact.'
  },
  sq: {
    name: 'Albanian',
    instruction: 'Translate into natural standard Albanian mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for alerts. Preserve standard Albanian diacritics (ë, ç) and keep all format specifiers and HTML markup intact.'
  },
  la: {
    name: 'Latin',
    instruction: 'Translate into natural classical Latin mobile UI microcopy. Use concise imperative verb forms for action buttons and clear phrasing for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact.'
  },
  ia: {
    name: 'Interlingua',
    instruction: 'Translate into natural standard Interlingua mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact.'
  },
  ht: {
    name: 'Haitian Creole',
    instruction: 'Translate into natural standard Haitian Creole (Kreyòl ayisyen) mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for alerts. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact.'
  },

  // African & Central Asian
  sw: {
    name: 'Swahili',
    instruction: 'Translate into natural standard Swahili mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Maintain accurate noun class concord and preserve all format specifiers and HTML markup intact.'
  },
  'sw-KE': {
    name: 'Swahili (Kenya)',
    instruction: 'Translate into natural standard Swahili mobile UI microcopy appropriate for Kenyan users. Use concise imperative verb forms for action buttons. Maintain accurate noun class concord and preserve all format specifiers and HTML markup intact.'
  },
  'sw-TZ': {
    name: 'Swahili (Tanzania)',
    instruction: 'Translate into natural standard Swahili mobile UI microcopy appropriate for Tanzanian users. Use concise imperative verb forms for action buttons. Maintain accurate noun class concord and preserve all format specifiers and HTML markup intact.'
  },
  ha: {
    name: 'Hausa',
    instruction: 'Translate into natural standard Hausa mobile UI microcopy in Latin (Boko) script with standard hooked letters (ɓ, ɗ, ƙ, ƴ). Use concise action-oriented imperative forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  so: {
    name: 'Somali',
    instruction: 'Translate into natural standard Somali mobile UI microcopy in Latin script. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact.'
  },
  sn: {
    name: 'Shona',
    instruction: 'Translate into natural standard Shona mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Preserve noun class concord and keep all format specifiers and HTML markup intact.'
  },
  yo: {
    name: 'Yoruba',
    instruction: 'Translate into natural standard Yoruba mobile UI microcopy with standard diacritics and tone marks (ẹ, ọ, ṣ). Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  zu: {
    name: 'Zulu',
    instruction: 'Translate into natural standard Zulu mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Maintain accurate noun class prefix concord and preserve all format specifiers and HTML markup intact.'
  },
  kr: {
    name: 'Kanuri',
    instruction: 'Translate into natural standard Kanuri mobile UI microcopy in Latin script. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact.'
  },
  hy: {
    name: 'Armenian',
    instruction: 'Translate into natural standard Armenian mobile UI microcopy in Armenian script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs. Keep all format specifiers and HTML markup intact in Latin ASCII.'
  },
  ka: {
    name: 'Georgian',
    instruction: 'Translate into natural standard Georgian mobile UI microcopy in Mkhedruli script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs. Keep all format specifiers and HTML markup intact in Latin ASCII.'
  },
  tg: {
    name: 'Tajik',
    instruction: 'Translate into natural standard Tajik mobile UI microcopy in Tajik Cyrillic script. Use concise polite imperative verb forms for action buttons and clear phrasing for alerts. Keep all format specifiers and HTML markup intact in Latin ASCII.'
  },
  ps: {
    name: 'Pashto',
    instruction: 'Translate into natural standard Pashto mobile UI microcopy in Pashto Arabic script. Use concise polite imperative verb forms for action buttons and clear right-to-left phrasing. Keep all format specifiers and HTML tags intact in Latin ASCII.'
  },
  mt: {
    name: 'Maltese',
    instruction: 'Translate into natural standard Maltese mobile UI microcopy with standard orthography (ċ, ġ, ħ, ż). Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  jv: {
    name: 'Javanese',
    instruction: 'Translate into natural standard Javanese mobile UI microcopy in Latin script. Use concise polite register for action buttons and clear phrasing for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact.'
  },
  mi: {
    name: 'Maori',
    instruction: 'Translate into natural standard Māori mobile UI microcopy with appropriate macrons (tohutō: ā, ē, ī, ō, ū). Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  uz: {
    name: 'Uzbek',
    instruction: 'Translate into natural standard Uzbek mobile UI microcopy in Latin script with standard modifier letters (oʻ, gʻ). Use concise imperative verb forms for action buttons and preserve all format specifiers and HTML markup intact.'
  },

  // --- Wave 2: 10 High-Potential Cloud-Only Targets ---
  'ms-Arab': {
    name: 'Malay (Arabic / Jawi)',
    instruction: 'Translate strictly into standard Malay mobile UI microcopy written exclusively in Jawi (Arabic-based) script with standard Jawi orthography. Use concise action-oriented buttons and clear right-to-left phrasing. Preserve all format specifiers and HTML tags intact in Latin ASCII.'
  },
  'pa-Arab': {
    name: 'Punjabi (Arabic / Shahmukhi)',
    instruction: 'Translate strictly into standard Punjabi mobile UI microcopy written exclusively in Shahmukhi (Perso-Arabic) script. Use concise polite imperative verb forms for action buttons and clear right-to-left phrasing. Preserve all format specifiers and HTML tags intact in Latin ASCII.'
  },
  'sd-Deva': {
    name: 'Sindhi (Devanagari)',
    instruction: 'Translate strictly into standard Sindhi mobile UI microcopy written exclusively in Devanagari script. Use concise polite imperative verb forms for action buttons and clear phrasing for dialogs. Preserve all format specifiers and HTML tags intact in Latin ASCII.'
  },
  yi: {
    name: 'Yiddish',
    instruction: 'Translate strictly into standard Yiddish mobile UI microcopy written exclusively in the Hebrew alphabet with standard YIVO orthography. Use concise imperative verb forms for action buttons and clear right-to-left phrasing. Preserve all format specifiers and HTML tags intact in Latin ASCII.'
  },
  ji: {
    name: 'Yiddish (Legacy)',
    instruction: 'Translate strictly into standard Yiddish mobile UI microcopy written exclusively in the Hebrew alphabet with standard YIVO orthography. Use concise imperative verb forms for action buttons and clear right-to-left phrasing. Preserve all format specifiers and HTML tags intact in Latin ASCII.'
  },
  lo: {
    name: 'Lao',
    instruction: 'Translate into natural standard Lao mobile UI microcopy in Lao script. Use concise action-oriented phrasing for buttons and dialogs. Preserve format specifiers (%s, %1$s, %d, %.2f) exactly as continuous ASCII tokens without inserted spaces, and keep all HTML tags intact.'
  },
  as: {
    name: 'Assamese',
    instruction: 'Translate into natural standard Assamese mobile UI microcopy in Assamese script with standard characters (ৰ, ৱ). Use concise polite imperative forms for action buttons and keep all format specifiers and HTML tags intact in Latin ASCII.'
  },
  cv: {
    name: 'Chuvash',
    instruction: 'Translate into natural standard Chuvash mobile UI microcopy in Chuvash Cyrillic script (ӑ, ӗ, ç, ӳ). Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact in Latin ASCII.'
  },
  si: {
    name: 'Sinhala',
    instruction: 'Translate into natural standard Sinhala mobile UI microcopy in Sinhala script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Keep all format specifiers and HTML tags intact in Latin ASCII.'
  },
  om: {
    name: 'Oromo',
    instruction: 'Translate into natural standard Oromo mobile UI microcopy in Qubee (Latin) script. Use concise action-oriented imperative verb forms for buttons and clear phrasing for dialogs. Preserve all format specifiers (%s, %1$s, %d) and HTML markup intact.'
  }
};

// Lint all prompts
console.log('Validating all 50 expanded steering prompts against AntiCheatingLinter...');
let allValid = true;
let maxWordCount = 0;

for (const [tag, entry] of Object.entries(EXPANDED_PROMPTS)) {
  const result = lintPrompt(entry.instruction, tag);
  if (result.wordCount > maxWordCount) maxWordCount = result.wordCount;
  if (!result.valid) {
    allValid = false;
    console.error(`FAIL: [${tag}] ${entry.name}:`);
    for (const issue of result.issues) {
      console.error(`   - ${issue}`);
    }
  }
}

if (!allValid) {
  console.error('\nLinter checks failed. Aborting registration.');
  process.exit(1);
}

console.log(`All 50 prompts passed AntiCheatingLinter! (Max word count: ${maxWordCount}/${MAX_WORDS})`);

// Read existing instructions
const existing = JSON.parse(fs.readFileSync(INSTRUCTIONS_PATH, 'utf8'));
const existingCount = Object.keys(existing).length;
console.log(`Current registered instructions count: ${existingCount}`);

// Backup existing instructions
const backupPath = `${INSTRUCTIONS_PATH}.bak`;
fs.writeFileSync(backupPath, JSON.stringify(existing, null, 2), 'utf8');
console.log(`Backed up existing instructions to: ${backupPath}`);

// Register new prompts
let addedCount = 0;
let updatedCount = 0;

for (const [tag, entry] of Object.entries(EXPANDED_PROMPTS)) {
  const record = {
    target_tag: tag,
    gemma_code: tag,
    name: entry.name,
    instruction: entry.instruction
  };

  if (existing[tag]) {
    updatedCount++;
  } else {
    addedCount++;
  }
  existing[tag] = record;
}

// Atomic write
const tmpPath = `${INSTRUCTIONS_PATH}.tmp_${Date.now()}`;
fs.writeFileSync(tmpPath, JSON.stringify(existing, null, 2), 'utf8');
fs.renameSync(tmpPath, INSTRUCTIONS_PATH);

const newCount = Object.keys(existing).length;
console.log(`Successfully registered expanded prompts!`);
console.log(`- Added: ${addedCount}`);
console.log(`- Updated: ${updatedCount}`);
console.log(`- Total registered steering instructions: ${newCount} (was ${existingCount})`);
