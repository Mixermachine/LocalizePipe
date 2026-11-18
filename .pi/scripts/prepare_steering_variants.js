#!/usr/bin/env node
/**
 * prepare_steering_variants.js
 *
 * Phase 0 of Steering Directive Hygiene A/B:
 * 1. Takes byte-identical snapshot: custom_steering_instructions.control_snapshot.json
 * 2. Generates Arms B (Abstract) and N (None - for pilot) in .pi/eval_dataset/steering_variants.json
 * 3. Lints all candidate variants against AntiCheatingLinter and Gate G4 word budget
 * 4. Outputs a detailed diff table markdown: .pi/eval_reports/steering_jargon_inventory.md
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const LIVE_STEERING_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.json');
const SNAPSHOT_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'custom_steering_instructions.control_snapshot.json');
const VARIANTS_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'steering_variants.json');
const INVENTORY_MD_PATH = path.join(ROOT_DIR, '.pi', 'eval_reports', 'steering_jargon_inventory.md');
const CORPUS_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');

// 18 Viable Targets
const TARGETS = [
  // Stratum A: Flagships (12)
  { tag: 'zh', name: 'Simplified Chinese', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'zh-CN', name: 'Simplified Chinese (PRC)', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'ar', name: 'Arabic', stratum: 'A', designatedModel: 'translategemma:12b', pilot: true },
  { tag: 'th', name: 'Thai', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'hi', name: 'Hindi', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'ar-EG', name: 'Arabic (Egypt)', stratum: 'A', designatedModel: 'translategemma:12b', pilot: false },
  { tag: 'ta', name: 'Tamil', stratum: 'A', designatedModel: 'translategemma:12b', pilot: false },
  { tag: 'mr', name: 'Marathi', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'gu', name: 'Gujarati', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'bn', name: 'Bengali', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'jv', name: 'Javanese', stratum: 'A', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'ar-MA', name: 'Arabic (Morocco)', stratum: 'A', designatedModel: 'translategemma:12b', pilot: false },
  // Stratum B: Mid / Borderline (6)
  { tag: 'nl', name: 'Dutch', stratum: 'B', designatedModel: 'index-translate:9b', pilot: true },
  { tag: 'lv', name: 'Latvian', stratum: 'B', designatedModel: 'index-translate:9b', pilot: false },
  { tag: 'cs', name: 'Czech', stratum: 'B', designatedModel: 'index-translate:9b', pilot: true },
  { tag: 'sk', name: 'Slovak', stratum: 'B', designatedModel: 'translategemma:12b', pilot: true },
  { tag: 'sl', name: 'Slovenian', stratum: 'B', designatedModel: 'translategemma:12b', pilot: true },
  { tag: 'ml', name: 'Malayalam', stratum: 'B', designatedModel: 'translategemma:12b', pilot: false },
];

// Anti-Cheating Linter
class AntiCheatingLinter {
  constructor(corpusStrings) {
    this.corpusPhrases = this._extractCorpusPhrases(corpusStrings);
  }

  _extractCorpusPhrases(corpusStrings) {
    const phrases = new Set();
    for (const item of corpusStrings) {
      if (!item.text) continue;
      const clean = item.text
        .replace(/<[^>]+>/g, ' ')
        .replace(/%(\d+\$)?[#0+-]?\d*(\.\d+)?[sdfxX%]/g, ' ')
        .replace(/#?\{[a-zA-Z0-9_]+\}/g, ' ')
        .replace(/[.,:;!?()[\]"'“”]/g, ' ')
        .trim();

      const words = clean.split(/\s+/).filter(w => w.length > 1);
      for (let n = 2; n <= Math.min(4, words.length); n++) {
        for (let i = 0; i <= words.length - n; i++) {
          const gram = words.slice(i, i + n).join(' ').toLowerCase();
          if (gram.length >= 6) {
            phrases.add(gram);
          }
        }
      }
      if (clean.length >= 3 && clean.length <= 40) {
        phrases.add(clean.toLowerCase());
      }
    }
    return phrases;
  }

  lint(promptText, controlWordCount) {
    const issues = [];
    const text = (promptText || '').trim();
    const words = text ? text.split(/\s+/) : [];
    const wordCount = words.length;

    // Gate G4: Candidate length <= Control length + 3 words
    if (controlWordCount && wordCount > controlWordCount + 3) {
      issues.push(`Gate G4 violation: ${wordCount} words exceeds Control (${controlWordCount} + 3 = ${controlWordCount + 3})`);
    }

    if (/->|=>|→/.test(text)) {
      issues.push("Lexical mapping arrow detected ('->')");
    }

    const termSubPattern = /["'“”][^"'“”]{1,30}["'“”]\s*(?:as|to|into|for|meaning|=|:)\s*["'“”][^"'“”]{1,30}["'“”]/i;
    if (termSubPattern.test(text)) {
      issues.push("Explicit term-substitution pair detected");
    }

    // Check for verbatim long corpus phrases
    const lower = text.toLowerCase();
    for (const phrase of this.corpusPhrases) {
      if (phrase.length >= 10 && lower.includes(phrase)) {
        issues.push(`Corpus phrase detected: "${phrase}"`);
      }
    }

    return { valid: issues.length === 0, issues, wordCount };
  }
}

// Minimal-diff rewrites for Arm B and Arm N
const REWRITES = {
  'zh': {
    armB: 'Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and alerts. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character without spaces.',
    armN: 'Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and alerts.'
  },
  'zh-CN': {
    armB: 'Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and dialogs. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character without spaces.',
    armN: 'Translate into natural standard Simplified Chinese mobile UI microcopy. Use concise and professional mobile phrasing for action buttons and dialogs.'
  },
  'ar': {
    armB: 'Translate into Modern Standard Arabic suited for mobile app interfaces. Maintain natural right-to-left UI phrasing. For action buttons, use concise imperative or verbal noun forms. Copy every placeholder token, format specifier, XML tag, currency symbol, and ICU syntax keyword strictly character for character in Latin ASCII. Never append placeholders to strings that do not contain them in the source text.',
    armN: 'Translate into Modern Standard Arabic suited for mobile app interfaces. Maintain natural right-to-left UI phrasing. For action buttons, use concise imperative or verbal noun forms. Never append placeholders to strings that do not contain them in the source text.'
  },
  'th': {
    armB: 'Translate into natural standard Thai mobile UI microcopy. Use polite concise phrasing appropriate for mobile user interfaces. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character without extra surrounding spaces.',
    armN: 'Translate into natural standard Thai mobile UI microcopy. Use polite concise phrasing appropriate for mobile user interfaces.'
  },
  'hi': {
    armB: 'Translate into natural standard Hindi mobile UI microcopy in Devanagari script. Use concise respectful polite imperative forms for action buttons and clear phrasing for alerts. Copy every placeholder token, format specifier, XML tag and currency symbol character for character in Latin ASCII.',
    armN: 'Translate into natural standard Hindi mobile UI microcopy in Devanagari script. Use concise respectful polite imperative forms for action buttons and clear phrasing for alerts.'
  },
  'ar-EG': {
    armB: 'Translate into Modern Standard Arabic appropriate for Egyptian and regional mobile users. Maintain standard right-to-left phrasing and professional mobile microcopy. Copy every placeholder token, format specifier, XML tag, and ICU syntax keyword character for character in Latin ASCII.',
    armN: 'Translate into Modern Standard Arabic appropriate for Egyptian and regional mobile users. Maintain standard right-to-left phrasing and professional mobile microcopy.'
  },
  'ta': {
    armB: 'Translate into natural standard Tamil written in the Tamil script. Use clear, concise terminology for mobile action buttons and dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII.',
    armN: 'Translate into natural standard Tamil written in the Tamil script. Use clear, concise terminology for mobile action buttons and dialogs.'
  },
  'mr': {
    armB: 'Translate into natural standard Marathi mobile UI microcopy in Devanagari script. Use concise polite imperative verb forms for action buttons and standard phrasing for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII.',
    armN: 'Translate into natural standard Marathi mobile UI microcopy in Devanagari script. Use concise polite imperative verb forms for action buttons and standard phrasing for dialogs.'
  },
  'gu': {
    armB: 'Translate into natural standard Gujarati mobile UI microcopy in Gujarati script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII.',
    armN: 'Translate into natural standard Gujarati mobile UI microcopy in Gujarati script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs.'
  },
  'bn': {
    armB: 'Translate into standard Bengali written in the Bengali script. Use natural phrasing for mobile buttons and alerts. Copy placeholders, format specifiers, XML tags, and ICU keywords character for character in Latin ASCII.',
    armN: 'Translate into standard Bengali written in the Bengali script. Use natural phrasing for mobile buttons and alerts.'
  },
  'jv': {
    armB: 'Translate into natural standard Javanese mobile UI microcopy in Latin script. Use concise polite register for action buttons and clear phrasing for dialogs. Copy every placeholder token, format specifier, XML tag and currency symbol character for character.',
    armN: 'Translate into natural standard Javanese mobile UI microcopy in Latin script. Use concise polite register for action buttons and clear phrasing for dialogs.'
  },
  'ar-MA': {
    armB: 'Translate into Modern Standard Arabic appropriate for North African mobile users. Use standard Arabic UI terms rather than French loanwords. Copy every placeholder token, format specifier, XML tag, currency symbol, and ICU syntax keyword character for character in Latin ASCII.',
    armN: 'Translate into Modern Standard Arabic appropriate for North African mobile users. Use standard Arabic UI terms rather than French loanwords.'
  },
  'nl': {
    armB: 'Translate into natural standard Dutch mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear standard phrasing for dialogs. Copy every placeholder token, format specifier, XML tag and currency symbol character for character.',
    armN: 'Translate into natural standard Dutch mobile UI microcopy. Use concise action-oriented imperative verb forms for buttons and clear standard phrasing for dialogs.'
  },
  'lv': {
    armB: 'Translate into standard Latvian for mobile applications using standard orthography (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Maintain correct gender and case agreement across UI strings. Copy every placeholder token, format specifier, XML tag and currency symbol exactly character for character. Use standard Latvian mobile terminology for network states and action buttons.',
    armN: 'Translate into standard Latvian for mobile applications using standard orthography (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Maintain correct gender and case agreement across UI strings. Use standard Latvian mobile terminology for network states and action buttons.'
  },
  'cs': {
    armB: 'Translate into natural standard Czech mobile UI microcopy. Use concise polite imperative verb forms (vykání with -te) for action buttons and standard infinitive for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols without space before double percent.',
    armN: 'Translate into natural standard Czech mobile UI microcopy. Use concise polite imperative verb forms (vykání with -te) for action buttons and standard infinitive for dialogs.'
  },
  'sk': {
    armB: 'Translate into natural standard Slovak mobile UI microcopy. Copy placeholders, format specifiers, XML tags and currency symbols character for character; keep preceding currency and percent without spaces. Use concise polite imperative verb forms (vykanie with -te) for action buttons and standard infinitive for dialogs.',
    armN: 'Translate into natural standard Slovak mobile UI microcopy. Use concise polite imperative verb forms (vykanie with -te) for action buttons and standard infinitive for dialogs.'
  },
  'sl': {
    armB: 'Translate into natural Slovenian for mobile user interfaces. Use standard concise actions. Copy placeholders, format specifiers, XML tags and currency symbols character for character.',
    armN: 'Translate into natural Slovenian for mobile user interfaces. Use standard concise actions.'
  },
  'ml': {
    armB: 'Translate into natural standard Malayalam mobile UI microcopy in Malayalam script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs. Copy placeholders, format specifiers, XML tags and currency symbols character for character in Latin ASCII.',
    armN: 'Translate into natural standard Malayalam mobile UI microcopy in Malayalam script. Use concise polite imperative forms for action buttons and clear phrasing for dialogs.'
  }
};

function main() {
  console.log('=== Phase 0: Freeze Snapshot & Generate Minimal-Diff Variants ===\n');

  // 1. Snapshot live steering
  console.log(`1. Reading live steering from: ${LIVE_STEERING_PATH}`);
  const liveSteeringRaw = fs.readFileSync(LIVE_STEERING_PATH, 'utf8');
  const liveSteering = JSON.parse(liveSteeringRaw);
  console.log(`   Total entries in live steering: ${Object.keys(liveSteering).length}`);

  if (!fs.existsSync(SNAPSHOT_PATH)) {
    console.log(`2. Writing control snapshot to: ${SNAPSHOT_PATH}`);
    fs.writeFileSync(SNAPSHOT_PATH, liveSteeringRaw, 'utf8');
  } else {
    console.log(`2. Snapshot already exists at: ${SNAPSHOT_PATH} (preserving byte-identical original)`);
  }
  const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));

  // 2. Load corpus for linter
  const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));
  const linter = new AntiCheatingLinter(corpus);

  // 3. Build variants
  console.log(`3. Generating variants for 18 viable targets...`);
  const variants = {};
  const inventoryRows = [];

  for (const t of TARGETS) {
    const liveEntry = snapshot[t.tag];
    if (!liveEntry) {
      throw new Error(`Target tag "${t.tag}" not found in snapshot!`);
    }
    const controlText = (liveEntry.instruction || '').trim();
    const controlWords = controlText.split(/\s+/).length;

    const rw = REWRITES[t.tag];
    if (!rw) {
      throw new Error(`Missing rewrite definition for "${t.tag}"!`);
    }

    const bLint = linter.lint(rw.armB, controlWords);
    if (!bLint.valid) {
      throw new Error(`Arm B for "${t.tag}" failed linter: ${bLint.issues.join('; ')}`);
    }

    const nLint = linter.lint(rw.armN, controlWords);
    if (!nLint.valid) {
      throw new Error(`Arm N for "${t.tag}" failed linter: ${nLint.issues.join('; ')}`);
    }

    variants[t.tag] = {
      tag: t.tag,
      name: t.name,
      stratum: t.stratum,
      designatedModel: t.designatedModel,
      pilot: t.pilot,
      armC: {
        instruction: controlText,
        wordCount: controlWords
      },
      armB: {
        instruction: rw.armB,
        wordCount: bLint.wordCount,
        deltaWords: bLint.wordCount - controlWords
      },
      armN: {
        instruction: rw.armN,
        wordCount: nLint.wordCount,
        deltaWords: nLint.wordCount - controlWords
      }
    };

    inventoryRows.push({
      tag: t.tag,
      name: t.name,
      stratum: t.stratum,
      model: t.designatedModel,
      pilot: t.pilot ? 'Yes' : 'No',
      controlWords,
      bWords: bLint.wordCount,
      bDelta: bLint.wordCount - controlWords,
      controlText,
      armBText: rw.armB,
      armNText: rw.armN
    });

    console.log(`   [${t.tag.padEnd(6)}] C: ${controlWords}w -> B: ${bLint.wordCount}w (${bLint.wordCount - controlWords >= 0 ? '+' : ''}${bLint.wordCount - controlWords}w) -> N: ${nLint.wordCount}w | Linter: PASS`);
  }

  // 4. Write steering_variants.json
  console.log(`\n4. Writing variants JSON to: ${VARIANTS_PATH}`);
  fs.writeFileSync(VARIANTS_PATH, JSON.stringify(variants, null, 2), 'utf8');

  // 5. Generate Inventory Markdown
  console.log(`5. Writing inventory table to: ${INVENTORY_MD_PATH}`);
  let md = `# Steering Directive Hygiene Inventory & Minimal-Diff Variants\n\n`;
  md += `Generated: ${new Date().toISOString()}\n\n`;
  md += `## Target Population Overview (18 Viable Languages)\n\n`;
  md += `| Tag | Language | Stratum | Designated Model | Pilot | C Words | B Words | Delta (B-C) |\n`;
  md += `| :--- | :--- | :---: | :--- | :---: | :---: | :---: | :---: |\n`;
  for (const r of inventoryRows) {
    md += `| \`${r.tag}\` | ${r.name} | ${r.stratum} | \`${r.model}\` | ${r.pilot} | ${r.controlWords} | ${r.bWords} | ${r.bDelta >= 0 ? '+' : ''}${r.bDelta} |\n`;
  }

  md += `\n---\n\n## Directive Text Comparisons\n\n`;
  for (const r of inventoryRows) {
    md += `### \`${r.tag}\` - ${r.name} (${r.stratum})\n\n`;
    md += `- **Designated Model**: \`${r.model}\` (Pilot: ${r.pilot})\n`;
    md += `- **Arm C (Control)** (${r.controlWords} words):\n  > *"${r.controlText}"*\n`;
    md += `- **Arm B (Abstract)** (${r.bWords} words, ${r.bDelta >= 0 ? '+' : ''}${r.bDelta}):\n  > *"${r.armBText}"*\n`;
    md += `- **Arm N (None - Pilot Only)** (${r.armNText.split(/\s+/).length} words):\n  > *"${r.armNText}"*\n\n`;
  }

  fs.writeFileSync(INVENTORY_MD_PATH, md, 'utf8');
  console.log('\n=== Phase 0 Successfully Completed ===');
}

main();
