/**
 * Seed Wave 3 Exploratory Steering Prompts (20 Medium-Potential Targets)
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const INSTRUCTIONS_PATH = dataPath('dataset/custom_steering_instructions.json');
const DATASET_PATH = dataPath('dataset/mobile_ui_strings_44.json');

const MAX_WORDS = 65;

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

  if (wordCount > MAX_WORDS) issues.push(`Word budget exceeded: ${wordCount}/${MAX_WORDS} words`);
  if (/->|=>|→/.test(text)) issues.push(`Lexical mapping arrow detected`);

  const termSubPattern = /["'“”][^"'“”]{1,30}["'“”]\s*(?:as|to|into|for|meaning|=|:)\s*["'“”][^"'“”]{1,30}["'“”]/i;
  if (termSubPattern.test(text)) issues.push(`Explicit term-substitution pair detected`);

  const lower = text.toLowerCase();
  for (const phrase of corpusPhrases) {
    if (phrase.length >= 8 && (lower.includes(`"${phrase}"`) || lower.includes(`'${phrase}'`))) {
      issues.push(`Corpus source phrase quoted directly: "${phrase}"`);
      break;
    }
  }

  const negativePrimingRegex = /\b(?:avoid|never\s+use|do\s+not\s+use|don't\s+use|never\s+mix|never\s+introduce|never\s+write|do\s+not\s+write|do\s+not\s+translate|refrain\s+from|rather\s+than|instead\s+of|without\s+using)\b/i;
  if (negativePrimingRegex.test(text)) issues.push(`Negative constraint priming detected`);

  return { valid: issues.length === 0, wordCount, issues };
}

const WAVE3_PROMPTS = {
  am: {
    name: 'Amharic',
    instruction: 'Translate into natural standard Amharic mobile UI microcopy in Ge\'ez script. Use concise polite imperative forms for action buttons and keep all format specifiers (%s, %1$s, %d) intact in Latin ASCII.'
  },
  an: {
    name: 'Aragonese',
    instruction: 'Translate into natural standard Aragonese mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  bh: {
    name: 'Bihari',
    instruction: 'Translate into natural standard Bhojpuri/Bihari mobile UI microcopy in Devanagari script. Use concise polite imperative forms for action buttons and keep all format specifiers in Latin ASCII.'
  },
  bo: {
    name: 'Tibetan',
    instruction: 'Translate into natural standard Tibetan mobile UI microcopy in Tibetan script with standard tsheg punctuation. Use concise polite phrasing for buttons and keep all format specifiers in Latin ASCII.'
  },
  dv: {
    name: 'Divehi',
    instruction: 'Translate into natural standard Divehi mobile UI microcopy in Thaana script. Use concise right-to-left phrasing for action buttons and keep all format specifiers in Latin ASCII.'
  },
  dz: {
    name: 'Dzongkha',
    instruction: 'Translate into natural standard Dzongkha mobile UI microcopy in Tibetan script. Use concise polite phrasing for action buttons and keep all format specifiers intact in Latin ASCII.'
  },
  ig: {
    name: 'Igbo',
    instruction: 'Translate into natural standard Igbo mobile UI microcopy with standard diacritics and subdots (ị, ọ, ụ, ṅ). Use concise imperative verb forms for action buttons and preserve format specifiers intact.'
  },
  io: {
    name: 'Ido',
    instruction: 'Translate into natural standard Ido mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  li: {
    name: 'Limburgish',
    instruction: 'Translate into natural standard Limburgish mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  nd: {
    name: 'North Ndebele',
    instruction: 'Translate into natural standard North Ndebele mobile UI microcopy. Use concise imperative verb forms for action buttons, preserve noun class concord, and keep all format specifiers intact.'
  },
  nr: {
    name: 'South Ndebele',
    instruction: 'Translate into natural standard South Ndebele mobile UI microcopy. Use concise imperative verb forms for action buttons, preserve noun class concord, and keep all format specifiers intact.'
  },
  ny: {
    name: 'Nyanja',
    instruction: 'Translate into natural standard Nyanja (Chewa) mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons, preserve noun class concord, and keep format specifiers intact.'
  },
  os: {
    name: 'Ossetian',
    instruction: 'Translate into natural standard Ossetian mobile UI microcopy in Cyrillic script with letter æ. Use concise imperative verb forms for action buttons and keep format specifiers intact in Latin ASCII.'
  },
  rn: {
    name: 'Rundi',
    instruction: 'Translate into natural standard Rundi (Kirundi) mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  rw: {
    name: 'Kinyarwanda',
    instruction: 'Translate into natural standard Kinyarwanda mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  se: {
    name: 'Northern Sami',
    instruction: 'Translate into natural standard Northern Sami mobile UI microcopy with standard orthography (č, đ, ŋ, š, ŧ, ž). Use concise imperative verb forms for buttons and preserve format specifiers intact.'
  },
  st: {
    name: 'Southern Sotho',
    instruction: 'Translate into natural standard Southern Sotho (Sesotho) mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and preserve all format specifiers and HTML markup intact.'
  },
  ti: {
    name: 'Tigrinya',
    instruction: 'Translate into natural standard Tigrinya mobile UI microcopy in Ge\'ez script. Use concise polite imperative forms for action buttons and keep all format specifiers intact in Latin ASCII.'
  },
  xh: {
    name: 'Xhosa',
    instruction: 'Translate into natural standard Xhosa mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons, preserve noun class concord, and keep all format specifiers intact.'
  },
  'xsr-Tibt': {
    name: 'Sherpa (Tibetan)',
    instruction: 'Translate into natural standard Sherpa mobile UI microcopy in Tibetan script. Use concise polite phrasing for action buttons and keep all format specifiers intact in Latin ASCII.'
  }
};

let allValid = true;
for (const [tag, entry] of Object.entries(WAVE3_PROMPTS)) {
  const result = lintPrompt(entry.instruction, tag);
  if (!result.valid) {
    allValid = false;
    console.error(`FAIL: [${tag}] ${entry.name}:`, result.issues);
  }
}

if (!allValid) {
  console.error('Validation failed. Aborting.');
  process.exit(1);
}

console.log('All 20 Wave 3 prompts passed AntiCheatingLinter!');

const reg = JSON.parse(fs.readFileSync(INSTRUCTIONS_PATH, 'utf8'));
for (const [tag, entry] of Object.entries(WAVE3_PROMPTS)) {
  reg[tag] = {
    target_tag: tag,
    gemma_code: tag,
    name: entry.name,
    instruction: entry.instruction
  };
}

fs.writeFileSync(INSTRUCTIONS_PATH, JSON.stringify(reg, null, 2), 'utf8');
console.log(`Successfully registered Wave 3 prompts into custom_steering_instructions.json! (Total count: ${Object.keys(reg).length})`);
