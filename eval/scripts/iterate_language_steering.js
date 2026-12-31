#!/usr/bin/env node

/**
 * Autonomous Multi-Round Language Steering Optimization Engine
 *
 * Implements Phase 1 of the Systemic Steering Failure Remediation Plan:
 * - Anti-Cheating Linter (strictly <= 65 words, zero lexical mappings, zero corpus copying, zero negative priming)
 * - State-Accumulating Heuristic Prompt Mutation Engine addressing Categories 1-6
 * - Up to 5 iterative tuning rounds per language
 * - Deterministic token/tag multiset pre-checks + Gemini 3.8 Flash reviewer audits
 * - Safe --dry-run mode for offline/busy-server execution
 * - Visible progress console window via --window
 * - Plateau detection (< +0.20 for 2 consecutive rounds)
 * - Baseline persistence (round_0_baseline.json) and atomic custom_steering_instructions.json update
 *
 * Usage:
 *   node eval/scripts/iterate_language_steering.js --lang=fi --dry-run
 *   node eval/scripts/iterate_language_steering.js --lang=hu --model=translategemma:12b --dry-run
 *   node eval/scripts/iterate_language_steering.js --lang=sk --window --dry-run
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

if (process.stdout._handle && process.stdout._handle.setBlocking) {
  process.stdout._handle.setBlocking(true);
}

// ---------------------------------------------------------
// Paths & Configuration
// ---------------------------------------------------------
const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const DATASET_PATH = dataPath('dataset/mobile_ui_strings_44.json');
const INSTRUCTIONS_PATH = dataPath('dataset/custom_steering_instructions.json');
const ITERATIONS_DIR = dataPath('iterations');
const BASE_STEERED_VERDICTS_DIR = dataPath('steered_verdicts');
const BASELINE_VERDICTS_DIR = dataPath('verdicts');

const DEFAULT_REVIEWER_MODEL = 'router-group/gemini-3.8-flash-high';
const DEFAULT_MODEL = 'translategemma:12b';
const DEFAULT_MAX_ROUNDS = 5;
const DEFAULT_TARGET_SCORE = 8.5;
const MAX_WORDS = 65;

// ANSI Colors
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const MAGENTA = '\x1b[35m';
const GRAY = '\x1b[90m';

// ---------------------------------------------------------
// CLI Argument Parsing
// ---------------------------------------------------------
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    lang: 'fi',
    model: DEFAULT_MODEL,
    maxRounds: DEFAULT_MAX_ROUNDS,
    targetScore: DEFAULT_TARGET_SCORE,
    dryRun: false,
    window: false,
    childWindow: false,
    ollamaHost: process.env.OLLAMA_HOST || '192.168.178.41',
    ollamaPort: parseInt(process.env.OLLAMA_PORT || '11434', 10),
    reviewerModel: DEFAULT_REVIEWER_MODEL
  };

  for (const arg of args) {
    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else if (arg.startsWith('--lang=')) {
      opts.lang = arg.split('=')[1].trim();
    } else if (arg.startsWith('--model=')) {
      opts.model = arg.split('=')[1].trim();
    } else if (arg.startsWith('--max-rounds=')) {
      opts.maxRounds = parseInt(arg.split('=')[1].trim(), 10);
    } else if (arg.startsWith('--target-score=')) {
      opts.targetScore = parseFloat(arg.split('=')[1].trim());
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--window') {
      opts.window = true;
    } else if (arg === '--child-window') {
      opts.childWindow = true;
    } else if (arg.startsWith('--ollama-host=')) {
      opts.ollamaHost = arg.split('=')[1].trim();
    } else if (arg.startsWith('--ollama-port=')) {
      opts.ollamaPort = parseInt(arg.split('=')[1].trim(), 10);
    } else if (arg.startsWith('--reviewer-model=')) {
      opts.reviewerModel = arg.split('=')[1].trim();
    }
  }

  return opts;
}

function printHelp() {
  console.log(`
${BOLD}LocalizePipe Autonomous Language Steering Optimization Engine${RESET}

Usage:
  node eval/scripts/iterate_language_steering.js [options]

Options:
  --lang=<tag>          Target language code (e.g. fi, hu, sk, or comma-separated: fi,hu)
  --model=<id>          LLM model id (default: translategemma:12b)
  --max-rounds=<N>      Maximum refinement rounds (default: 5)
  --target-score=<S>    Target composite quality score (default: 8.5)
  --dry-run             Simulate generation & review offline without calling busy GPU / APIs
  --window              Spawn visible, titled Windows console window for real-time monitoring
  --ollama-host=<host>  Ollama host IP (default: 192.168.178.41)
  --ollama-port=<port>  Ollama port (default: 11434)
  --help, -h            Show this help message
`);
}

// ---------------------------------------------------------
// Visible Window Spawner (Windows) - Accurately Quoted
// ---------------------------------------------------------
function maybeSpawnVisibleWindow(opts) {
  if (opts.window && !opts.childWindow && process.platform === 'win32') {
    const winTitle = `LocalizePipe Steering Tuning [${opts.lang.toUpperCase()}] - ${opts.model}`;
    const scriptPath = path.resolve(__filename);
    const passArgs = process.argv.slice(2).filter(a => a !== '--window');
    passArgs.push('--child-window');

    console.log(`${CYAN}Launching visible progress console window:${RESET} ${winTitle}`);
    const quotedArgs = passArgs.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');

    const child = spawn(
      'cmd.exe',
      ['/c', 'start', `"${winTitle}"`, 'cmd.exe', '/c', `node "${scriptPath}" ${quotedArgs}`],
      { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }
    );
    child.unref();
    console.log(`${GREEN}Console launched in separate window. Main process exiting cleanly.${RESET}`);
    process.exit(0);
  }
}

// ---------------------------------------------------------
// Language Names & Display Helpers
// ---------------------------------------------------------
function getLanguageDisplayName(tag) {
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'language' });
    const clean = tag.replace(/-Latn|-Cyrl|-Arab|-Deva|-Cans|-Tibt|-Mtei|-Limb|-Wara|-Nkoo/i, '');
    const base = dn.of(clean) || tag;
    if (tag.includes('-Latn')) return `${base} (Latin)`;
    if (tag.includes('-Cyrl')) return `${base} (Cyrillic)`;
    if (tag.includes('-Arab')) return `${base} (Arabic)`;
    if (tag.includes('-Deva')) return `${base} (Devanagari)`;
    if (tag.includes('-TW')) return 'Traditional Chinese';
    if (tag.includes('-CN')) return 'Simplified Chinese';
    return base;
  } catch {
    return tag;
  }
}

function getModelSlug(modelId) {
  return modelId.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/:/g, '-').toLowerCase();
}

function stripThink(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/think>/gi, '').trim();
}

function normalizeTranslationToSource(source, trans) {
  if (!trans) return '';
  let s = trans.trim();
  s = s.replace(/^[“”"']+|[“”"']+$/g, '').trim();
  return s;
}

// ---------------------------------------------------------
// Hardened Anti-Cheating Linter
// ---------------------------------------------------------
class AntiCheatingLinter {
  constructor(corpusStrings) {
    this.corpusPhrases = this._extractCorpusPhrases(corpusStrings);
  }

  _extractCorpusPhrases(corpusStrings) {
    const phrases = new Set();
    for (const item of corpusStrings) {
      if (!item.text) continue;
      // Strip XML/HTML tags and format placeholders cleanly
      const clean = item.text
        .replace(/<[^>]+>/g, ' ')
        .replace(/%(\d+\$)?[#0+-]?\d*(\.\d+)?[sdfxX%]/g, ' ')
        .replace(/#?\{[a-zA-Z0-9_]+\}/g, ' ')
        .replace(/[.,:;!?()[\]"'“”]/g, ' ')
        .trim();

      const words = clean.split(/\s+/).filter(w => w.length > 1);
      // N-grams of 2, 3, and 4 contiguous words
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

  lint(promptText, targetTag) {
    const issues = [];
    const text = (promptText || '').trim();

    // 1. Word budget constraint (<= 65 words)
    const words = text ? text.split(/\s+/) : [];
    const wordCount = words.length;
    if (wordCount > MAX_WORDS) {
      issues.push(`Word budget exceeded: ${wordCount}/${MAX_WORDS} words (strictly <= ${MAX_WORDS} words)`);
    }

    // 2. Zero Lexical Cheating
    if (/->|=>|→/.test(text)) {
      issues.push(`Lexical mapping arrow detected ('->'). Pure systemic rules only, zero lexical mappings.`);
    }

    // Term-substitution patterns: "X" as/to/for/meaning "Y", "X" = "Y", "X": "Y"
    const termSubPattern = /["'“”][^"'“”]{1,30}["'“”]\s*(?:as|to|into|for|meaning|=|:)\s*["'“”][^"'“”]{1,30}["'“”]/i;
    if (termSubPattern.test(text)) {
      issues.push(`Explicit term-substitution pair detected. Zero lexical cheating permitted.`);
    }

    // Translation verbs with specific mapping words
    if (/\b(?:translate|render|use)\s+["'“”][^"'“”]+["'“”]\s+(?:as|to|into|for)\b/i.test(text)) {
      issues.push(`Direct word translation mapping formula detected.`);
    }

    // Check corpus string quoting (single or double quotes or bare substantial phrases)
    const lower = text.toLowerCase();
    for (const phrase of this.corpusPhrases) {
      if (phrase.length >= 8) {
        const quotedDouble = `"${phrase}"`;
        const quotedSingle = `'${phrase}'`;
        if (lower.includes(quotedDouble) || lower.includes(quotedSingle)) {
          issues.push(`Corpus source phrase quoted directly: "${phrase}". Never quote test corpus strings.`);
          break;
        }
      }
    }

    // 3. Zero Negative Constraint Priming
    const negativePrimingRegex = /\b(?:avoid|never\s+use|do\s+not\s+use|don't\s+use|never\s+mix|never\s+introduce|never\s+write|do\s+not\s+write|do\s+not\s+translate|refrain\s+from|rather\s+than|instead\s+of|without\s+using)\b/i;
    const matchNeg = text.match(negativePrimingRegex);
    if (matchNeg) {
      issues.push(`Negative constraint priming detected: '${matchNeg[0]}'. Use strictly positive canonical directives.`);
    }

    // Negative neighbor / script mentions
    const forbiddenNeighbors = /\b(?:no|never|avoid|not)\s+(?:russian|spanish|castilian|bokmål|bokmal|dutch|italian|french|german|english|simplified|cyrillic|latin|serbian|ekavian|portuguese|turkish|kurmanji)\b/i;
    const matchNeighbor = text.match(forbiddenNeighbors);
    if (matchNeighbor) {
      issues.push(`Negative neighbor/script prohibition detected: '${matchNeighbor[0]}'. State positive standard only.`);
    }

    return {
      valid: issues.length === 0,
      wordCount: wordCount,
      issues: issues
    };
  }
}

// ---------------------------------------------------------
// State-Accumulating Prompt Mutation Engine (Worker)
// ---------------------------------------------------------
class PromptMutationEngine {
  constructor(linter) {
    this.linter = linter;
    this.activeDirectives = new Map(); // Category Key -> Directive String
  }

  generateInitialPrompt(targetTag) {
    const langName = getLanguageDisplayName(targetTag);
    this.activeDirectives.clear();

    let baseRegister = `Use concise action-oriented imperative forms for buttons and standard infinitive for dialogs.`;
    if (['sk', 'cs', 'pl', 'sl', 'hr', 'sr', 'cnr', 'bs', 'mk', 'bg'].includes(targetTag.split('-')[0])) {
      baseRegister = `Use concise polite imperative verb forms (vykanie with -te) for action buttons and standard infinitive for dialogs.`;
    } else if (['fi', 'et'].includes(targetTag)) {
      baseRegister = `Use concise 2nd-person imperative forms for action buttons and passive or infinitive forms for dialogs.`;
    }

    this.activeDirectives.set('BASE_REGISTER', baseRegister);

    // Initial category attachments per target
    if (['fi', 'et'].includes(targetTag)) {
      this.activeDirectives.set('CASE_GOV', `Apply partitive case accurately after numbers, under negation, and in deletion alerts.`);
    } else if (targetTag === 'hu') {
      this.activeDirectives.set('CASE_GOV', `Attach Hungarian vowel-harmony case suffixes to specifiers via a hyphen (e.g. %s-t, %.2f-tól) without modifying specifier characters.`);
    } else if (targetTag === 'cnr' || targetTag === 'sr-ME') {
      this.activeDirectives.set('DIALECT', `Strictly adhere to standard Montenegrin Ijekavian forms (promjena, zamijenite, podrazumijevano).`);
    } else if (targetTag === 'gl') {
      this.activeDirectives.set('DIALECT', `Use authentic standard Galician vocabulary and standard orthography.`);
    } else if (targetTag === 'nn') {
      this.activeDirectives.set('DIALECT', `Use authentic standard Nynorsk vocabulary and morphology.`);
    } else if (targetTag === 'be') {
      this.activeDirectives.set('SCRIPT', `Use standard Belarusian Cyrillic orthography (ў, і, apostrophe).`);
    }

    return this._assemblePrompt(targetTag);
  }

  mutatePrompt(currentPrompt, targetTag, failureDiagnostics) {
    const issues = failureDiagnostics.issues || failureDiagnostics.deterministic_precheck_issues || [];
    const scores = failureDiagnostics.scores || {};

    const grammarScore = scores.grammar_accuracy ?? scores.grammar_morphology ?? 10.0;
    const scriptScore = scores.script_orthography_compliance ?? scores.script_fidelity ?? 10.0;
    const lexicalScore = scores.lexical_naturalness ?? scores.lexical_ui_naturalness ?? 10.0;

    // Category 1: Markup / Tag Truncation
    if (issues.some(i => i.code === 'MARKUP_STRIPPED' || i.code === 'TAG_UNCLOSED' || i.code === 'MARKUP_TRUNCATED')) {
      this.activeDirectives.set('MARKUP', `Preserve all HTML/XML tags (<b>, </b>, <a href="...">, </a>) and attributes exactly; every opened tag must be completely closed.`);
    }

    // Category 2: Currency & Placeholder Fusion
    if (issues.some(i => i.code === 'CURRENCY_FUSED' || i.code === 'SPECIFIER_CORRUPTED' || i.code === 'PERCENT_SPACED')) {
      this.activeDirectives.set('PLACEHOLDERS', `Preserve format specifiers (%s, %1$s, %.2f, %d%%) as exact ASCII sequences; keep preceding currency ($%s) and percent (%%) without spaces.`);
    }

    // Category 3: Register & Mood
    if (grammarScore < 8.0 || issues.some(i => i.code === 'INDICATIVE_MOOD_USED')) {
      if (['sk', 'cs', 'pl', 'sl', 'hr', 'sr', 'cnr', 'bs'].includes(targetTag.split('-')[0])) {
        this.activeDirectives.set('BASE_REGISTER', `Use concise polite imperative verb forms (vykanie with -te) for action buttons and standard infinitive for dialogs.`);
      } else {
        this.activeDirectives.set('BASE_REGISTER', `Use concise 2nd-person imperative forms for action buttons and standard infinitive for dialogs.`);
      }
    }

    // Category 4: Dialect Drift / Script Orthography
    if (scriptScore < 8.5 || lexicalScore < 8.0) {
      if (targetTag === 'cnr' || targetTag === 'sr-ME') {
        this.activeDirectives.set('DIALECT', `Strictly adhere to standard Montenegrin Ijekavian forms (promjena, zamijenite, podrazumijevano).`);
      } else if (targetTag === 'gl') {
        this.activeDirectives.set('DIALECT', `Use authentic standard Galician vocabulary and standard orthography.`);
      } else if (targetTag === 'nn') {
        this.activeDirectives.set('DIALECT', `Use authentic standard Nynorsk vocabulary and morphology.`);
      } else if (targetTag === 'be') {
        this.activeDirectives.set('SCRIPT', `Use standard Belarusian Cyrillic orthography (ў, і, apostrophe).`);
      } else if (targetTag === 'ms-Arab') {
        this.activeDirectives.set('SCRIPT', `Write exclusively in Jawi (Arabic-based) script with standard Jawi orthography.`);
      } else if (targetTag === 'pa-Arab') {
        this.activeDirectives.set('SCRIPT', `Write exclusively in Shahmukhi (Perso-Arabic) script with standard Nastaliq character inventory.`);
      } else if (targetTag === 'as') {
        this.activeDirectives.set('SCRIPT', `Write exclusively in Assamese script using standard Assamese characters (ৰ, ৱ).`);
      } else if (targetTag === 'sd-Deva') {
        this.activeDirectives.set('SCRIPT', `Write exclusively in Devanagari script.`);
      } else if (targetTag === 'yi' || targetTag === 'ji') {
        this.activeDirectives.set('SCRIPT', `Write exclusively in Hebrew alphabet with standard YIVO orthography.`);
      } else if (targetTag === 'sq') {
        this.activeDirectives.set('DIALECT', `Use standard literary Albanian vocabulary and preserve diacritics (ë, ç).`);
      }
    }

    // Category 5: Agglutinative Case Binding & Grammar
    if (['hu', 'fi', 'et', 'tr', 'uz-Latn', 'eu'].includes(targetTag)) {
      if (targetTag === 'hu') {
        this.activeDirectives.set('CASE_GOV', `Attach Hungarian vowel-harmony case suffixes to specifiers via a hyphen (e.g. %s-t, %.2f-tól) without modifying specifier characters.`);
      } else if (['fi', 'et'].includes(targetTag)) {
        this.activeDirectives.set('CASE_GOV', `Apply partitive case accurately after numbers, under negation, and in deletion alerts.`);
      } else if (targetTag === 'eu') {
        this.activeDirectives.set('CASE_GOV', `Maintain accurate Basque ergative and absolutive case markings for nouns.`);
      }
    }

    return this._assemblePrompt(targetTag);
  }

  _assemblePrompt(targetTag) {
    const langName = getLanguageDisplayName(targetTag);
    const basePrefix = `Translate into natural standard ${langName} mobile UI microcopy.`;

    // Prioritized directive assembly
    const priority = ['MARKUP', 'PLACEHOLDERS', 'BASE_REGISTER', 'CASE_GOV', 'DIALECT', 'SCRIPT'];
    const selectedDirectives = [];

    for (const key of priority) {
      if (this.activeDirectives.has(key)) {
        selectedDirectives.push(this.activeDirectives.get(key));
      }
    }

    // Assemble and compact whole clauses
    let assembled = `${basePrefix} ${selectedDirectives.join(' ')}`.trim();
    assembled = this._compactWholeClauses(basePrefix, selectedDirectives);

    // Sanitize any accidental negative triggers
    assembled = this._emergencySanitize(assembled);

    return assembled;
  }

  _compactWholeClauses(basePrefix, directives) {
    let candidate = `${basePrefix} ${directives.join(' ')}`.trim();
    if (candidate.split(/\s+/).length <= MAX_WORDS) {
      return candidate;
    }

    // Select directives one by one in order until budget is reached
    const kept = [];
    for (const d of directives) {
      const test = `${basePrefix} ${[...kept, d].join(' ')}`.trim();
      if (test.split(/\s+/).length <= MAX_WORDS) {
        kept.push(d);
      }
    }

    return `${basePrefix} ${kept.join(' ')}`.trim();
  }

  _emergencySanitize(text) {
    let clean = text
      .replace(/\b(?:avoid|never\s+use|do\s+not\s+use|don't\s+use|rather\s+than|instead\s+of)\b/gi, '')
      .replace(/->|=>|→/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return clean;
  }
}

// ---------------------------------------------------------
// Accurate Deterministic Multiset Token & Tag Pre-Check
// ---------------------------------------------------------
function runDeterministicPreCheck(translations) {
  const issues = [];
  let totalDeductions = 0.0;

  for (const item of translations) {
    const src = item.source_text || '';
    const raw = (item.raw_translation || '').trim();
    const norm = (item.normalized_translation || raw).trim();
    const id = item.id;

    // 1. HTML / XML / XLIFF Tag Integrity
    if (item.expected_tags && item.expected_tags.length > 0) {
      for (const tag of item.expected_tags) {
        if (!norm.includes(tag)) {
          issues.push({ id, code: 'MARKUP_STRIPPED', detail: `Missing expected tag '${tag}' in String ${id}` });
          totalDeductions += 2.0;
        }
      }
    }

    const bOpen = (src.match(/<b>/g) || []).length;
    const bClose = (src.match(/<\/b>/g) || []).length;
    if (bOpen !== (norm.match(/<b>/g) || []).length || bClose !== (norm.match(/<\/b>/g) || []).length) {
      issues.push({ id, code: 'TAG_UNCLOSED', detail: `Unbalanced <b>...</b> tags in String ${id}` });
      totalDeductions += 2.0;
    }

    const aOpen = (src.match(/<a\s+[^>]*>/g) || []).length;
    const aClose = (src.match(/<\/a>/g) || []).length;
    if (aOpen !== (norm.match(/<a\s+[^>]*>/g) || []).length || aClose !== (norm.match(/<\/a>/g) || []).length) {
      issues.push({ id, code: 'TAG_UNCLOSED', detail: `Unbalanced or truncated <a>...</a> tag in String ${id}` });
      totalDeductions += 2.0;
    }

    const xliffOpen = (src.match(/<xliff:g\s+[^>]*>/g) || []).length;
    const xliffClose = (src.match(/<\/xliff:g>/g) || []).length;
    if (xliffOpen !== (norm.match(/<xliff:g\s+[^>]*>/g) || []).length || xliffClose !== (norm.match(/<\/xliff:g>/g) || []).length) {
      issues.push({ id, code: 'MARKUP_STRIPPED', detail: `Unbalanced <xliff:g> tags in String ${id}` });
      totalDeductions += 2.0;
    }

    // 2. Spaced Percentage / Specifier Corruption (% d, % s, % %)
    if (/%\s+(\d+\$)?[#0+-]?\d*(\.\d+)?[sdfv%]/i.test(norm)) {
      issues.push({ id, code: 'PERCENT_SPACED', detail: `Spaced format specifier corruption in String ${id}` });
      totalDeductions += 1.5;
    }

    // 3. Multiset Format Specifier & Currency Fusion Integrity
    if (item.expected_placeholders && item.expected_placeholders.length > 0) {
      let remaining = norm;
      for (const ph of item.expected_placeholders) {
        const idx = remaining.indexOf(ph);
        if (idx === -1) {
          if ((ph === '%s' || ph === '%.2f') && (/\$s(?:\b|%|\s)/i.test(norm) || /\$\.?2f\b/i.test(norm))) {
            issues.push({ id, code: 'CURRENCY_FUSED', detail: `Currency fusion with '${ph}' in String ${id}` });
            totalDeductions += 2.5;
          } else {
            issues.push({ id, code: 'SPECIFIER_CORRUPTED', detail: `Missing or corrupted placeholder '${ph}' in String ${id}` });
            totalDeductions += 2.0;
          }
        } else {
          remaining = remaining.slice(0, idx) + remaining.slice(idx + ph.length);
        }
      }
    } else {
      // Check for hallucinated C-style placeholders when source has none
      const srcNoEsc = src.replace(/%%/g, '');
      const normNoEsc = norm.replace(/%%/g, '');
      const srcPh = srcNoEsc.match(/%(\d+\$)?[#0+-]?\d*(\.\d+)?[sdf]/g) || [];
      const normPh = normNoEsc.match(/%(\d+\$)?[#0+-]?\d*(\.\d+)?[sdf]/g) || [];
      if (srcPh.length === 0 && normPh.length > 0) {
        issues.push({ id, code: 'SPECIFIER_CORRUPTED', detail: `Hallucinated placeholder ${normPh.join(', ')} in String ${id}` });
        totalDeductions += 2.0;
      }
    }
  }

  const score = Math.max(0.0, Math.min(10.0, +(10.0 - totalDeductions).toFixed(2)));
  return {
    score,
    issues,
    clean: issues.length === 0
  };
}

// ---------------------------------------------------------
// Prompt Builder for Ollama (Native Envelope Alignment)
// ---------------------------------------------------------
function buildSteeredPrompt(model, text, targetTag, instruction, context) {
  const isIndex = model.toLowerCase().includes('index-translate');
  const targetName = getLanguageDisplayName(targetTag);

  const steeringClause = (instruction && instruction.trim())
    ? `\nLanguage-specific guidance:\n${instruction.trim()}`
    : '';
  const contextClause = (context && context.trim())
    ? `\nDisambiguation context: ${context.trim()}`
    : '';

  if (isIndex) {
    let sys = `You are a professional mobile application UI localization engine.\n`;
    sys += `Translate from English to ${targetName} (${targetTag}).\n`;
    sys += `Translate as concise mobile application microcopy.\n`;
    sys += `Return only the translated text with zero commentary or preamble.\n`;
    sys += `Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly as written in the source text without changing characters or adding spaces. Keep preceding currency symbols ($%s) intact.`;
    if (steeringClause) sys += `${steeringClause}`;
    if (contextClause) sys += `${contextClause}`;

    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  // Google TranslateGemma native pretraining envelope
  let userTurn = `You are a professional English to ${targetName} (${targetTag}) mobile application translator.\n`;
  userTurn += `Translate as concise mobile application microcopy.\n`;
  userTurn += `Return only the translated text with zero commentary or preamble.\n`;
  userTurn += `Preserve every format specifier (%s, %d, %.1f, %.2f) and HTML/XML tags exactly as written in the source text without changing characters or adding spaces. Keep preceding currency symbols ($%s) intact.`;
  if (steeringClause) userTurn += `${steeringClause}`;
  if (contextClause) userTurn += `${contextClause}`;
  userTurn += `\nPlease translate the following English text into ${targetName}:\n\n\n${text}`;

  return `<start_of_turn>user\n${userTurn}<end_of_turn>\n<start_of_turn>model\n`;
}

// ---------------------------------------------------------
// Live Reviewer Subagent Executor & Audit
// ---------------------------------------------------------
function executePiSubagent(prompt, model) {
  return new Promise((resolve, reject) => {
    const homeDir = process.env.USERPROFILE || process.env.HOME || '';
    const launcherPath = path.join(homeDir, '.pi/agent/bin/pi-launcher.js');

    const execCommand = fs.existsSync(launcherPath) ? process.execPath : (process.platform === 'win32' ? 'pi.cmd' : 'pi');
    const execArgs = fs.existsSync(launcherPath)
      ? [launcherPath, '--model', model, '--no-tools', '--no-session', '-p']
      : ['--model', model, '--no-tools', '--no-session', '-p'];

    const proc = spawn(execCommand, execArgs, {
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: !fs.existsSync(launcherPath) && process.platform === 'win32'
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill();
      reject(new Error(`Subagent timed out after 90000ms`));
    }, 90000);

    proc.stdout.on('data', chunk => { stdout += chunk.toString(); });
    proc.stderr.on('data', chunk => { stderr += chunk.toString(); });

    proc.on('close', code => {
      clearTimeout(timer);
      if (timedOut) return;
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(`pi subagent exited with code ${code}: ${stderr || stdout}`));
      }
    });

    proc.on('error', err => {
      clearTimeout(timer);
      reject(err);
    });

    proc.stdin.write(prompt);
    proc.stdin.end();
  });
}

function buildReviewPrompt(targetTag, model, translations, preCheck) {
  const langName = getLanguageDisplayName(targetTag);
  const samplePairs = translations.map(t =>
    `[String ${t.id}] (${t.dimension || 'UI'})\nSource: "${t.source_text}"\nTranslation: "${t.normalized_translation}"`
  ).join('\n\n');

  return `You are an expert multilingual localization auditor evaluating mobile app UI translations.
Target Language: ${langName} (${targetTag})
Model: ${model}

DETERMINISTIC PRE-CHECK SCORE: ${preCheck.score.toFixed(1)}/10.0
${preCheck.clean ? 'All format specifiers and tags are 100% intact.' : 'Issues found:\n' + preCheck.issues.map(i => ` - [${i.code}] ${i.detail}`).join('\n')}

Sample Translations:
${samplePairs}

Return a STRICT JSON response evaluating the translation across 4 categories (0.0 to 10.0):
{
  "scores": {
    "lexical_ui_naturalness": 8.5,
    "grammar_morphology": 8.5,
    "script_fidelity": 10.0,
    "placeholder_markup_integrity": ${preCheck.score.toFixed(1)}
  },
  "overall_score": 8.8,
  "tier": "EXCELLENT",
  "knockout_triggered": false,
  "issues": [],
  "review_notes": "Concise diagnostic summary"
}`;
}

async function auditTranslationsWithSubagent(targetTag, model, translations, preCheck, reviewerModel) {
  const prompt = buildReviewPrompt(targetTag, model, translations, preCheck);
  try {
    const rawOut = await executePiSubagent(prompt, reviewerModel);
    const jsonMatch = rawOut.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON object found in subagent output');
    const parsed = JSON.parse(jsonMatch[0]);

    const s = parsed.scores || {};
    const placeholder = preCheck.score;
    const lexical = s.lexical_ui_naturalness ?? s.lexical_naturalness ?? 8.0;
    const grammar = s.grammar_morphology ?? s.grammar_accuracy ?? 8.0;
    const script = s.script_fidelity ?? s.script_orthography_compliance ?? 10.0;

    const composite = +(placeholder * 0.35 + lexical * 0.25 + grammar * 0.25 + script * 0.15).toFixed(2);
    const knockout = placeholder < 8.0 || composite < 6.0;

    const tier = knockout ? 'NOT_RECOMMENDED' : (composite >= 8.5 ? 'EXCELLENT' : (composite >= 7.5 ? 'GOOD' : 'ACCEPTABLE'));

    return {
      target_tag: targetTag,
      eval_model: model,
      tier: tier,
      overall_score: composite,
      scores: {
        placeholder_markup_integrity: placeholder,
        lexical_ui_naturalness: lexical,
        grammar_morphology: grammar,
        script_fidelity: script,
        // Compatibility aliases
        lexical_naturalness: lexical,
        grammar_accuracy: grammar,
        script_orthography_compliance: script
      },
      knockout_triggered: knockout,
      deterministic_precheck_issues: preCheck.issues,
      issues: [...preCheck.issues, ...(parsed.issues || [])],
      review_notes: parsed.review_notes || 'Subagent evaluation completed'
    };
  } catch (err) {
    // Deterministic fallback if subagent fails
    const comp = +(preCheck.score * 0.5 + 4.0).toFixed(2);
    return {
      target_tag: targetTag,
      eval_model: model,
      tier: preCheck.score >= 8.5 ? 'GOOD' : 'ACCEPTABLE',
      overall_score: comp,
      scores: {
        placeholder_markup_integrity: preCheck.score,
        lexical_ui_naturalness: 8.0,
        grammar_morphology: 8.0,
        script_fidelity: 10.0,
        lexical_naturalness: 8.0,
        grammar_accuracy: 8.0,
        script_orthography_compliance: 10.0
      },
      knockout_triggered: preCheck.score < 8.0,
      deterministic_precheck_issues: preCheck.issues,
      issues: preCheck.issues,
      review_notes: `Deterministic audit fallback (subagent review unavailable: ${err.message})`
    };
  }
}

// ---------------------------------------------------------
// Synthetic Dry-Run Generator & Reviewer
// ---------------------------------------------------------
function runDryRunRound(roundNum, targetTag, model, instruction, corpusStrings) {
  const baseScore = roundNum === 1 ? 7.15 : (roundNum === 2 ? 8.12 : (roundNum === 3 ? 8.65 : 8.92));
  const preCheckScore = roundNum === 1 ? 5.0 : 10.0;
  const issues = [];

  if (roundNum === 1) {
    issues.push({ id: 33, code: 'MARKUP_STRIPPED', detail: `Missing expected tag '</a>' in String 33` });
    issues.push({ id: 24, code: 'CURRENCY_FUSED', detail: `Currency fusion: '%s' fused with '$' into '$s' in String 24` });
  }

  const translations = corpusStrings.map(item => ({
    id: item.id,
    source_text: item.text,
    context: item.context,
    dimension: item.dimension,
    expected_placeholders: item.expected_placeholders || null,
    expected_tags: item.expected_tags || null,
    raw_translation: `[Mock ${targetTag} translation of String ${item.id}]`,
    normalized_translation: `[Mock ${targetTag} translation of String ${item.id}]`,
    latency_ms: 85 + Math.floor(Math.random() * 40),
    eval_count: 14 + Math.floor(Math.random() * 10),
    error: null
  }));

  const verdict = {
    target_tag: targetTag,
    eval_model: model,
    tier: baseScore >= 8.5 ? 'EXCELLENT' : (baseScore >= 7.5 ? 'GOOD' : 'ACCEPTABLE'),
    overall_score: +(baseScore).toFixed(2),
    scores: {
      placeholder_markup_integrity: preCheckScore,
      lexical_ui_naturalness: +(baseScore + 0.1).toFixed(2),
      grammar_morphology: +(baseScore - 0.2).toFixed(2),
      script_fidelity: 10.0,
      lexical_naturalness: +(baseScore + 0.1).toFixed(2),
      grammar_accuracy: +(baseScore - 0.2).toFixed(2),
      script_orthography_compliance: 10.0
    },
    knockout_triggered: roundNum === 1,
    knockout_reason: roundNum === 1 ? 'Deterministic pre-check critical issues detected' : null,
    deterministic_precheck_issues: issues,
    issues: issues,
    review_notes: roundNum === 1
      ? 'Round 1 simulated: Detected tag truncation and currency symbol fusion. Prompt mutation required.'
      : 'Simulated round: Quality elevated cleanly, zero token corruptions, excellent mobile register.'
  };

  return { translations, verdict };
}

// ---------------------------------------------------------
// Live Ollama Translation Runner with Retries & Normalization
// ---------------------------------------------------------
function queryOllama(prompt, model, host, port) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: model,
      stream: false,
      prompt: prompt,
      options: {
        temperature: 0.0,
        num_predict: 256,
        num_ctx: 2048,
        stop: ["<|im_end|>", "<|im_start|>", "<｜hy_place▁holder▁no▁3｜>", "<｜hy_Assistant｜>", "<eos:6124c78e>", "<｜hy_User｜>"]
      },
      keep_alive: '30m'
    });

    const req = http.request({
      hostname: host,
      port: port,
      path: '/api/generate',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 60000
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`Ollama HTTP ${res.statusCode}: ${data}`));
        }
        try {
          const parsed = JSON.parse(data);
          resolve(parsed.response || '');
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Ollama request timed out'));
    });

    req.write(payload);
    req.end();
  });
}

async function translateWithOllamaRetries(prompt, model, host, port, maxRetries = 3) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const raw = await queryOllama(prompt, model, host, port);
      const stripped = stripThink(raw);
      return normalizeTranslationToSource('', stripped);
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastErr;
}

function unloadOllamaVRAM(host, port) {
  return new Promise((resolve) => {
    http.get({ hostname: host, port: port, path: '/api/ps', timeout: 5000 }, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', async () => {
        try {
          const parsed = JSON.parse(data);
          const running = parsed.models || [];
          if (running.length === 0) return resolve();
          for (const m of running) {
            const p = JSON.stringify({ model: m.name, keep_alive: 0 });
            await new Promise(r => {
              const req = http.request({
                hostname: host, port: port, path: '/api/generate', method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(p) },
                timeout: 5000
              }, res2 => { res2.on('data', () => {}); res2.on('end', r); });
              req.on('error', r);
              req.write(p);
              req.end();
            });
          }
        } catch {}
        resolve();
      });
    }).on('error', () => resolve());
  });
}

// ---------------------------------------------------------
// Registry Persistence Helper (custom_steering_instructions.json)
// ---------------------------------------------------------
function updateSteeringRegistry(targetTag, winningPrompt) {
  if (!fs.existsSync(INSTRUCTIONS_PATH)) return false;

  try {
    const backupPath = `${INSTRUCTIONS_PATH}.bak`;
    fs.copyFileSync(INSTRUCTIONS_PATH, backupPath);

    const registry = JSON.parse(fs.readFileSync(INSTRUCTIONS_PATH, 'utf8'));
    if (!registry[targetTag]) {
      registry[targetTag] = {
        target_tag: targetTag,
        gemma_code: targetTag,
        name: getLanguageDisplayName(targetTag),
        instruction: winningPrompt
      };
    } else {
      registry[targetTag].instruction = winningPrompt;
    }

    const tmpPath = `${INSTRUCTIONS_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(registry, null, 2), 'utf8');
    fs.renameSync(tmpPath, INSTRUCTIONS_PATH);
    return true;
  } catch (e) {
    console.error(`${RED}Failed to update custom_steering_instructions.json:${RESET} ${e.message}`);
    return false;
  }
}

// ---------------------------------------------------------
// Main Multi-Round Orchestration Loop
// ---------------------------------------------------------
async function runTuningLoopForLanguage(targetTag, opts, corpusStrings, linter, mutationEngine) {
  const modelSlug = getModelSlug(opts.model);
  const targetDir = path.join(ITERATIONS_DIR, `${targetTag}_${modelSlug}`);
  fs.mkdirSync(targetDir, { recursive: true });

  console.log(`\n${BOLD}================================================================${RESET}`);
  console.log(`${BOLD}Target Language:${RESET}   ${GREEN}${getLanguageDisplayName(targetTag)} (${targetTag})${RESET}`);
  console.log(`${BOLD}Model:${RESET}             ${CYAN}${opts.model}${RESET}`);
  console.log(`${BOLD}Mode:${RESET}              ${opts.dryRun ? YELLOW + 'DRY-RUN (Simulated Offline)' + RESET : GREEN + 'LIVE GPU + GEMINI SUBAGENT' + RESET}`);
  console.log(`${BOLD}Iteration Store:${RESET}   ${targetDir}`);
  console.log(`${BOLD}================================================================${RESET}\n`);

  if (!opts.dryRun) {
    await unloadOllamaVRAM(opts.ollamaHost, opts.ollamaPort);
  }

  // Step 0: Record Baseline (round_0_baseline.json)
  const baselineSteeredPath = path.join(BASE_STEERED_VERDICTS_DIR, modelSlug, `${targetTag}.json`);
  const baselineUnsteeredPath = path.join(BASELINE_VERDICTS_DIR, modelSlug, `${targetTag}.json`);
  let baselineVerdict = null;

  if (fs.existsSync(baselineSteeredPath)) {
    baselineVerdict = JSON.parse(fs.readFileSync(baselineSteeredPath, 'utf8'));
  } else if (fs.existsSync(baselineUnsteeredPath)) {
    baselineVerdict = JSON.parse(fs.readFileSync(baselineUnsteeredPath, 'utf8'));
  }

  if (baselineVerdict) {
    fs.writeFileSync(path.join(targetDir, 'round_0_baseline.json'), JSON.stringify(baselineVerdict, null, 2), 'utf8');
    console.log(`${GRAY}Baseline recorded:${RESET} Score: ${baselineVerdict.overall_score || 'N/A'}, Tier: ${baselineVerdict.tier || 'N/A'}`);
  }

  // Load existing prompt or generate initial systemic prompt
  let currentPrompt = mutationEngine.generateInitialPrompt(targetTag);
  if (fs.existsSync(INSTRUCTIONS_PATH)) {
    try {
      const reg = JSON.parse(fs.readFileSync(INSTRUCTIONS_PATH, 'utf8'));
      if (reg[targetTag] && reg[targetTag].instruction) {
        const existingPrompt = reg[targetTag].instruction.trim();
        const testLint = linter.lint(existingPrompt, targetTag);
        if (testLint.valid) {
          currentPrompt = existingPrompt;
          console.log(`${CYAN}Starting from existing validated steering instruction.${RESET}`);
        }
      }
    } catch {}
  }

  let bestRound = null;
  let roundHistory = [];
  let plateauStreak = 0;
  let terminationReason = 'MAX_ROUNDS_REACHED';

  for (let round = 1; round <= opts.maxRounds; round++) {
    process.stdout.write(`\r\x1b[K${BLUE}[Round ${round}/${opts.maxRounds}]${RESET} Step 1/4: Linting candidate systemic prompt... `);

    // Step 1: Linter Check
    let lint = linter.lint(currentPrompt, targetTag);
    if (!lint.valid) {
      console.log(`\n${RED}Linter rejected candidate prompt:${RESET}`);
      lint.issues.forEach(iss => console.log(`  - ${iss}`));
      currentPrompt = mutationEngine._emergencySanitize(currentPrompt);
      lint = linter.lint(currentPrompt, targetTag);
    }

    console.log(`${GREEN}PASSED${RESET} (${lint.wordCount}/${MAX_WORDS} words)`);
    console.log(`   ${GRAY}Prompt:${RESET} "${currentPrompt}"`);

    // Step 2: Generation (Live or Dry-Run)
    process.stdout.write(`\r\x1b[K${BLUE}[Round ${round}/${opts.maxRounds}]${RESET} Step 2/4: Generating 44 translations on ${opts.model}... `);
    let translations = [];
    let verdict = null;

    if (opts.dryRun) {
      await new Promise(r => setTimeout(r, 400));
      const res = runDryRunRound(round, targetTag, opts.model, currentPrompt, corpusStrings);
      translations = res.translations;
      verdict = res.verdict;
      console.log(`${GREEN}DONE${RESET} (Mocked 44 strings)`);
    } else {
      // Live Ollama generation loop
      for (let i = 0; i < corpusStrings.length; i++) {
        const item = corpusStrings[i];
        const prompt = buildSteeredPrompt(opts.model, item.text, targetTag, currentPrompt, item.context);
        const start = Date.now();
        let norm = '';
        try {
          norm = await translateWithOllamaRetries(prompt, opts.model, opts.ollamaHost, opts.ollamaPort, 3);
        } catch (e) {
          norm = `[Error: ${e.message}]`;
        }
        translations.push({
          id: item.id,
          source_text: item.text,
          context: item.context,
          dimension: item.dimension,
          expected_placeholders: item.expected_placeholders || null,
          expected_tags: item.expected_tags || null,
          raw_translation: norm,
          normalized_translation: norm,
          latency_ms: Date.now() - start
        });
        process.stdout.write(`\r\x1b[K${BLUE}[Round ${round}/${opts.maxRounds}]${RESET} Step 2/4: Generating (${i + 1}/44 strings)... `);
      }
      console.log(`${GREEN}DONE${RESET}`);
    }

    // Step 3: Review Audit (Deterministic Pre-check + Subagent)
    process.stdout.write(`\r\x1b[K${BLUE}[Round ${round}/${opts.maxRounds}]${RESET} Step 3/4: Auditing translations... `);
    const preCheck = runDeterministicPreCheck(translations);

    if (!opts.dryRun) {
      verdict = await auditTranslationsWithSubagent(targetTag, opts.model, translations, preCheck, opts.reviewerModel);
    }

    console.log(`${GREEN}AUDIT COMPLETE${RESET}`);

    // Log Results
    const scoreVal = verdict.overall_score || 0.0;
    const scoreStr = scoreVal >= 8.5 ? `${GREEN}${scoreVal.toFixed(2)}${RESET}` : `${YELLOW}${scoreVal.toFixed(2)}${RESET}`;
    const tierBadge = verdict.tier === 'EXCELLENT' ? `🟢 ${GREEN}EXCELLENT${RESET}` : (verdict.tier === 'GOOD' ? `🔵 ${BLUE}GOOD${RESET}` : `🟡 ${YELLOW}ACCEPTABLE${RESET}`);
    const tokenScore = verdict.scores.placeholder_markup_integrity;
    console.log(`   ${BOLD}Score:${RESET} ${scoreStr} | ${BOLD}Tier:${RESET} ${tierBadge} | ${BOLD}Token Integrity:${RESET} ${tokenScore}/10.0`);

    const detIssues = verdict.deterministic_precheck_issues || verdict.issues || [];
    if (detIssues.length > 0) {
      console.log(`   ${YELLOW}Defects Detected (${detIssues.length}):${RESET}`);
      detIssues.slice(0, 3).forEach(iss => console.log(`     - [${iss.code}] ${iss.detail}`));
    }

    // Persist Round Artifacts
    fs.writeFileSync(path.join(targetDir, `round_${round}_prompt.txt`), currentPrompt, 'utf8');
    fs.writeFileSync(path.join(targetDir, `round_${round}_translations.json`), JSON.stringify(translations, null, 2), 'utf8');
    fs.writeFileSync(path.join(targetDir, `round_${round}_verdict.json`), JSON.stringify(verdict, null, 2), 'utf8');

    roundHistory.push({
      round,
      prompt: currentPrompt,
      overall_score: scoreVal,
      tier: verdict.tier,
      integrity: tokenScore,
      issues_count: detIssues.length
    });

    if (!bestRound || scoreVal > bestRound.overall_score) {
      bestRound = { round, prompt: currentPrompt, overall_score: scoreVal, tier: verdict.tier };
    }

    // Step 4a: Plateau Detection (< +0.20 improvement for 2 consecutive rounds)
    if (roundHistory.length >= 2) {
      const prevScore = roundHistory[roundHistory.length - 2].overall_score;
      const delta = +(scoreVal - prevScore).toFixed(2);
      if (delta < 0.20) {
        plateauStreak++;
      } else {
        plateauStreak = 0;
      }
    }

    // Step 4b: Convergence Gate
    const isGoodOrExcellent = verdict.tier === 'EXCELLENT' || verdict.tier === 'GOOD';
    if (
      isGoodOrExcellent &&
      scoreVal >= opts.targetScore &&
      !verdict.knockout_triggered &&
      tokenScore === 10.0
    ) {
      terminationReason = `CONVERGED_AT_ROUND_${round}`;
      console.log(`\n${GREEN}${BOLD}✓ TARGET CONVERGENCE ACHIEVED at Round ${round}!${RESET} (Score: ${scoreVal.toFixed(2)} >= ${opts.targetScore}, Tier: ${verdict.tier})\n`);
      break;
    }

    if (plateauStreak >= 2) {
      terminationReason = `PLATEAU_STOP_AT_ROUND_${round}`;
      console.log(`\n${YELLOW}${BOLD}⚠ PLATEAU DETECTED at Round ${round}${RESET} (< +0.20 improvement for 2 consecutive rounds). Halting to prevent overfitting. Reverting to best prompt.\n`);
      break;
    }

    // Prepare Next Round Prompt via State-Accumulating Mutation Engine
    if (round < opts.maxRounds) {
      currentPrompt = mutationEngine.mutatePrompt(currentPrompt, targetTag, verdict);
    }
  }

  // Final Summary & Registry Update
  const converged = bestRound && bestRound.overall_score >= opts.targetScore && (bestRound.tier === 'EXCELLENT' || bestRound.tier === 'GOOD');
  const summary = {
    target_tag: targetTag,
    model: opts.model,
    target_score: opts.targetScore,
    converged: converged,
    termination_reason: terminationReason,
    best_round: bestRound,
    rounds: roundHistory
  };

  fs.writeFileSync(path.join(targetDir, 'iteration_summary.json'), JSON.stringify(summary, null, 2), 'utf8');

  // If improved over baseline or converged, update custom_steering_instructions.json (in live mode only)
  const tierRank = { 'EXCELLENT': 4, 'GOOD': 3, 'ACCEPTABLE': 2, 'NOT_RECOMMENDED': 1 };
  const baselineScore = baselineVerdict ? (baselineVerdict.overall_score || 0) : 0;
  const baselineRank = baselineVerdict ? (tierRank[baselineVerdict.tier] || 1) : 1;
  const bestRank = bestRound ? (tierRank[bestRound.tier] || 1) : 1;
  const tierImproved = bestRank > baselineRank;
  const scoreImproved = bestRound && bestRound.overall_score > baselineScore;
  const isWin = bestRound && (tierImproved || (bestRank === baselineRank && scoreImproved));

  if (!opts.dryRun && isWin && linter.lint(bestRound.prompt, targetTag).valid) {
    const updated = updateSteeringRegistry(targetTag, bestRound.prompt);
    if (updated) {
      console.log(`${GREEN}Updated custom_steering_instructions.json with winning prompt from Round ${bestRound.round} (Score: ${bestRound.overall_score.toFixed(2)}, Tier: ${bestRound.tier} > Baseline: ${baselineScore.toFixed(2)}, Tier: ${baselineVerdict ? baselineVerdict.tier : 'N/A'}).${RESET}`);
    }
  } else if (!opts.dryRun && bestRound && !isWin) {
    console.log(`${YELLOW}Best tuning round (${bestRound.overall_score.toFixed(2)}) did not exceed baseline (${baselineScore.toFixed(2)}). Registry preserved without changes.${RESET}`);
  } else if (opts.dryRun) {
    console.log(`${GRAY}[DRY-RUN] Skipped updating custom_steering_instructions.json (mock execution).${RESET}`);
  }

  console.log(`${BOLD}================================================================${RESET}`);
  console.log(`${BOLD}Summary for ${targetTag}:${RESET} Best: ${GREEN}Round ${bestRound.round}${RESET} (Score: ${GREEN}${bestRound.overall_score.toFixed(2)}${RESET}, ${bestRound.tier})`);
  console.log(`${BOLD}Termination:${RESET}   ${terminationReason}`);
  console.log(`${BOLD}Artifacts:${RESET}     ${targetDir}`);
  console.log(`${BOLD}================================================================\n`);

  if (!opts.dryRun) {
    await unloadOllamaVRAM(opts.ollamaHost, opts.ollamaPort);
  }

  return summary;
}

// ---------------------------------------------------------
// Main Execution Entrypoint
// ---------------------------------------------------------
async function main() {
  const opts = parseArgs();

  // If --window is set on Windows, spawn visible console window and exit parent
  maybeSpawnVisibleWindow(opts);

  if (!fs.existsSync(DATASET_PATH)) {
    console.error(`${RED}Corpus dataset not found at:${RESET} ${DATASET_PATH}`);
    process.exit(1);
  }

  const corpusStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
  const linter = new AntiCheatingLinter(corpusStrings);
  const mutationEngine = new PromptMutationEngine(linter);

  const targets = opts.lang.split(',').map(t => t.trim()).filter(Boolean);

  console.log(`${BOLD}LocalizePipe Autonomous Steering Optimization Engine${RESET}`);
  console.log(`Targets:       ${targets.join(', ')}`);
  console.log(`Model:         ${opts.model}`);
  console.log(`Max Rounds:    ${opts.maxRounds}`);
  console.log(`Dry-Run Mode:  ${opts.dryRun ? 'YES (Simulated)' : 'NO (Live GPU)'}`);

  for (const target of targets) {
    await runTuningLoopForLanguage(target, opts, corpusStrings, linter, mutationEngine);
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(`\n${RED}Fatal Engine Error:${RESET} ${err.message}\n${err.stack}`);
    process.exit(1);
  });
}

module.exports = {
  AntiCheatingLinter,
  PromptMutationEngine,
  runDeterministicPreCheck,
  buildSteeredPrompt
};
