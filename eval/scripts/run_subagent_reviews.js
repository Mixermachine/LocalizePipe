#!/usr/bin/env node

/**
 * Phase B: Subagent Review Dispatcher Script
 *
 * Runs linguistic quality audits on completed translation files (eval/translations/<model_slug>/*.json)
 * using router-group/gemini-3.8-flash-high subagents with strictly bounded concurrency (max 3).
 *
 * Enforces deterministic placeholder/tag pre-checks, hard knock-out rules,
 * diagnostic root-cause explanation for low ratings, and model-namespaced persistence.
 *
 * Usage:
 *   node eval/scripts/run_subagent_reviews.js --eval-model=translategemma:27b
 *   node eval/scripts/run_subagent_reviews.js --eval-model=translategemma:27b --target=cnr-Latn
 *   node eval/scripts/run_subagent_reviews.js --eval-model=index-translate:9b
 *   node eval/scripts/run_subagent_reviews.js --summary
 *   node eval/scripts/run_subagent_reviews.js --check
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

if (process.stdout._handle && process.stdout._handle.setBlocking) {
  process.stdout._handle.setBlocking(true);
}

// Configuration
const DEFAULT_REVIEWER_MODEL = 'router-group/gemini-3.8-flash-high';
const DEFAULT_EVAL_MODEL = 'translategemma:27b';
const CONCURRENCY = 3;
const REVIEW_TIMEOUT_MS = 90000;
const MAX_REVIEW_RETRIES = 2;

let BASE_TRANSLATIONS_DIR = path.resolve(__dirname, '../../eval/translations');
let BASE_VERDICTS_DIR = path.resolve(__dirname, '../../eval/verdicts');
const TARGETS_PATH = path.resolve(__dirname, '../../eval/dataset/all_supported_targets.json');

// ANSI Color Helpers
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const GRAY = '\x1b[90m';
const MAGENTA = '\x1b[35m';

// Tier definitions with colors & badges
const TIERS = {
  EXCELLENT: {
    emoji: '🟢',
    color: GREEN,
    ansiCode: '\x1b[32m',
    darkHex: '#57B67B',
    lightHex: '#369B5C',
    label: 'EXCELLENT',
    desc: 'Native mobile UI quality, zero defects'
  },
  GOOD: {
    emoji: '🔵',
    color: BLUE,
    ansiCode: '\x1b[34m',
    darkHex: '#589DF6',
    lightHex: '#3574F0',
    label: 'GOOD',
    desc: 'Accurate, correct script, optional light proofreading'
  },
  ACCEPTABLE: {
    emoji: '🟡',
    color: YELLOW,
    ansiCode: '\x1b[33m',
    darkHex: '#E5B842',
    lightHex: '#8A6600',
    label: 'ACCEPTABLE',
    desc: 'Functional but stiff/literal, needs human review'
  },
  NOT_RECOMMENDED: {
    emoji: '🔴',
    color: RED,
    ansiCode: '\x1b[31m',
    darkHex: '#E26D6D',
    lightHex: '#D63638',
    label: 'NOT_RECOMMENDED',
    desc: 'Severe issues: wrong script, hallucination, broken tokens'
  }
};

// Format model slug
function getModelSlug(model) {
  let name = model.split('/').pop().split(':')[0];
  if (model.includes(':')) {
    const tag = model.split(':').pop();
    if (tag && tag !== 'latest') {
      name += `-${tag}`;
    }
  }
  return name.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-');
}

// Parse CLI flags
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    target: null,
    force: false,
    dryRun: false,
    summary: false,
    check: false,
    evalModel: DEFAULT_EVAL_MODEL,
    reviewerModel: DEFAULT_REVIEWER_MODEL,
    concurrency: CONCURRENCY,
    limit: null
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--target=')) {
      options.target = arg.split('=')[1].trim();
    } else if (arg === '--target' && i + 1 < args.length) {
      options.target = args[++i].trim();
    } else if (arg.startsWith('--targets=')) {
      options.targets = arg.split('=')[1].trim().split(',').map(s => s.trim()).filter(Boolean);
    } else if (arg === '--targets' && i + 1 < args.length) {
      options.targets = args[++i].trim().split(',').map(s => s.trim()).filter(Boolean);
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--summary') {
      options.summary = true;
    } else if (arg === '--check') {
      options.check = true;
    } else if (arg.startsWith('--eval-model=')) {
      options.evalModel = arg.split('=')[1].trim();
    } else if (arg === '--eval-model' && i + 1 < args.length) {
      options.evalModel = args[++i].trim();
    } else if (arg.startsWith('--model=')) {
      options.evalModel = arg.split('=')[1].trim();
    } else if (arg === '--model' && i + 1 < args.length) {
      options.evalModel = args[++i].trim();
    } else if (arg.startsWith('--concurrency=')) {
      options.concurrency = parseInt(arg.split('=')[1].trim(), 10) || CONCURRENCY;
    } else if (arg === '--concurrency' && i + 1 < args.length) {
      options.concurrency = parseInt(args[++i].trim(), 10) || CONCURRENCY;
    } else if (arg.startsWith('--trans-dir=')) {
      BASE_TRANSLATIONS_DIR = path.resolve(arg.split('=')[1].trim());
    } else if (arg.startsWith('--verdicts-dir=')) {
      BASE_VERDICTS_DIR = path.resolve(arg.split('=')[1].trim());
    } else if (arg.startsWith('--limit=')) {
      options.limit = parseInt(arg.split('=')[1].trim(), 10);
    } else if (arg === '--limit' && i + 1 < args.length) {
      options.limit = parseInt(args[++i].trim(), 10);
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage: node run_subagent_reviews.js [options]

Options:
  --eval-model=<model>  Model being evaluated (default: translategemma:27b)
  --target=<tag>        Review single target (e.g. cnr-Latn, uz-Latn, de)
  --force               Re-run and overwrite existing verdict files
  --dry-run             Show pending reviews without executing
  --summary             Display colored summary table of existing verdicts
  --check               Validate schemas of all existing verdicts
  --concurrency=<num>   Bounded parallel subagent count (default: 3)
  --limit=<num>         Limit total targets reviewed
  -h, --help            Show this help message
`);
      process.exit(0);
    }
  }

  return options;
}

// Deterministic Placeholder & Markup Pre-Check
function runDeterministicPreCheck(translations) {
  const issues = [];
  let brokenCount = 0;
  let minorSpacingCount = 0;

  for (const item of translations) {
    const src = item.source_text || '';
    let trans = item.normalized_translation || item.raw_translation || '';
    trans = trans.replace(/<\/?think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();

    // 1. C-style and positional placeholders: %s, %d, %1$s, %2$d, %.1f
    // Mask literal escaped percentage '%%' to prevent false positive matching on '% <letter>'
    const srcNoLiteralPercent = src.replace(/%%/g, '');
    const transNoLiteralPercent = trans.replace(/%%/g, '');
    const srcPlaceholders = (srcNoLiteralPercent.match(/%(\d+\$)?[#0+-]?\d*(\.\d+)?[a-zA-Z]/g) || []).sort();
    const transPlaceholders = (transNoLiteralPercent.match(/%(\d+\$)?[#0+-]?\d*(\.\d+)?[a-zA-Z]/g) || []).sort();

    // Check for spaced/corrupted specifiers like "% s" or "% 1$s"
    const corruptedSpecifiers = transNoLiteralPercent.match(/%\s+(\d+\$)?[#0+-]?\d*(\.\d+)?[a-zA-Z]/g) || [];
    if (corruptedSpecifiers.length > 0) {
      minorSpacingCount++;
      issues.push({
        id: item.id,
        type: 'corrupted_placeholder_spacing',
        detail: `Placeholder has invalid internal whitespace: ${corruptedSpecifiers.join(', ')}`
      });
    }

    const srcMultiset = srcPlaceholders.join(',');
    const transMultiset = transPlaceholders.join(',');

    if (srcMultiset !== transMultiset) {
      brokenCount++;
      issues.push({
        id: item.id,
        type: 'placeholder_mismatch',
        expected: srcPlaceholders,
        actual: transPlaceholders,
        detail: `Expected placeholders [${srcMultiset}], found [${transMultiset}]`
      });
    }

    // 2. HTML bold tags in legal_terms_html
    if (src.includes('<b>') || src.includes('</b>')) {
      const srcBOpen = (src.match(/<b>/g) || []).length;
      const srcBClose = (src.match(/<\/b>/g) || []).length;
      const transBOpen = (trans.match(/<b>/g) || []).length;
      const transBClose = (trans.match(/<\/b>/g) || []).length;

      if (srcBOpen !== transBOpen || srcBClose !== transBClose) {
        brokenCount++;
        issues.push({
          id: item.id,
          type: 'tag_mismatch',
          detail: `<b> tags unbalanced: expected ${srcBOpen}/${srcBClose}, got ${transBOpen}/${transBClose}`
        });
      }
    }

    // 3. ICU message format string preservation
    if (item.id === 'fmt_icu_items') {
      const requiredIcu = ['{count', 'plural', 'one{', 'other{', '#'];
      const missingIcu = requiredIcu.filter(token => !trans.includes(token));
      if (missingIcu.length > 0) {
        brokenCount++;
        issues.push({
          id: item.id,
          type: 'icu_syntax_broken',
          detail: `Missing required ICU tokens: ${missingIcu.join(', ')}`
        });
      }
    }
  }

  // Pre-check score:
  // 10.0 if clean, 5.0 if any broken placeholder/tag (knocks out to NOT_RECOMMENDED),
  // 8.5 if minor spacing anomaly (capped at ACCEPTABLE).
  let deterministicScore = 10.0;
  if (brokenCount > 0) {
    deterministicScore = 5.0;
  } else if (minorSpacingCount > 0) {
    deterministicScore = 8.5;
  }

  return {
    score: deterministicScore,
    issues: issues,
    passed: brokenCount === 0
  };
}

// Build review prompt for Gemini 3.8 Flash High
function buildReviewPrompt(targetTag, gemmaCode, evalModel, translations, preCheck) {
  const translationsSummary = translations.map(t => {
    return `[ID: ${t.id}]
Source: "${t.source_text}"
Context: "${t.context}"
Translated: "${t.normalized_translation}"`;
  }).join('\n\n');

  const preCheckNote = preCheck.issues.length > 0
    ? `DETERMINISTIC PRE-CHECK DETECTED CRITICAL ISSUES:
${preCheck.issues.map(iss => `  - ${iss.id}: ${iss.detail}`).join('\n')}
(Placeholder & Markup Integrity MUST be set to ${preCheck.score.toFixed(1)})`
    : `DETERMINISTIC PRE-CHECK: All variable placeholders (%s, %d, %1$s, %.1f), ICU tokens, and HTML tags are 100% intact. (Placeholder & Markup Integrity is 10.0)`;

  return `You are an expert computational linguist, mobile UI localization auditor, and native speaker QA judge.

Evaluate the following ${translations.length} machine translations generated by ${evalModel} from English into target locale:
- Target BCP-47 Tag: "${targetTag}"
- Target Code / Variant: "${gemmaCode}"

${preCheckNote}

EVALUATION RUBRIC & SCORING DIMENSIONS:
1. Lexical & UI Naturalness (1.0 - 10.0):
   - Are button labels, status indicators, and alerts idiomatic mobile microcopy?
   - Context disambiguation: Did the model translate "Close" (nav_close_verb) as a dismissal action vs "Close" (label_close_adj) as spatial proximity?
   - Does it avoid clumsy or wordy machine translation?

2. Grammar & Morphology (1.0 - 10.0):
   - Correct declensions, noun-adjective agreement, plural forms, and cases.
   - For positional reordering ("%1$s invited %2$s to %3$s"), does syntax follow target word order?

3. Script Fidelity (1.0 - 10.0):
   - Is all text written in the expected digital script for this language (e.g. Latin for -Latn, Cyrillic for -Cyrl)?
   - Language drift check: Did the model hallucinate words from another language (e.g. Spanish in Montenegrin, Russian in Uzbek)?
   - EXEMPTION LIST: Do NOT penalize Latin characters in valid technical tokens or brand names present in the test strings:
     %s, %d, %1$s, %2$s, %3$s, %1$d, %2$d, %.1f, {count}, #, <b>, </b>, MB, name@example.com, $, •.
   - Script contamination or language drift is a severe defect (score < 9.0).

4. Placeholder & Markup Integrity (1.0 - 10.0):
   - Use the deterministic pre-check score: ${preCheck.score.toFixed(1)}.

HARD KNOCK-OUT RULES (Strictly Enforced):
- If script_fidelity < 9.0: Tier is FORCED to NOT_RECOMMENDED (knockout: wrong script or language drift).
- If placeholder_markup_integrity < 7.0: Tier is FORCED to NOT_RECOMMENDED (knockout: corrupted variable tokens).
- If placeholder_markup_integrity < 10.0: Tier is CAPPED at ACCEPTABLE.
- Otherwise, calculate:
  overall_score = (0.55 * lexical_ui_naturalness) + (0.45 * grammar_morphology)
  Tier mapping:
    >= 9.0: EXCELLENT
    7.5 - 8.9: GOOD
    6.0 - 7.4: ACCEPTABLE
    < 6.0: NOT_RECOMMENDED

DIAGNOSTIC EXPLANATION FOR LOW RATINGS:
- If tier is ACCEPTABLE or NOT_RECOMMENDED:
  You MUST provide a clear, concrete explanation in "low_rating_explanation" explaining WHY this language scored poorly (e.g., catastrophic language drift, wrong script/alphabet, grammatical breakdown, rigid/literal translations, untranslated English, or placeholder corruption).
- If tier is GOOD or EXCELLENT: set "low_rating_explanation" to null.

TRANSLATIONS TO EVALUATE:
${translationsSummary}

RESPONSE FORMAT:
Respond with strictly valid JSON only. Do not wrap in markdown or backticks. Schema:
{
  "target_tag": "${targetTag}",
  "gemma_code": "${gemmaCode}",
  "scores": {
    "lexical_ui_naturalness": <number 1.0-10.0>,
    "grammar_morphology": <number 1.0-10.0>,
    "script_fidelity": <number 1.0-10.0>,
    "placeholder_markup_integrity": <number 1.0-10.0>
  },
  "overall_score": <number 1.0-10.0>,
  "tier": "<EXCELLENT | GOOD | ACCEPTABLE | NOT_RECOMMENDED>",
  "knockout_triggered": <boolean>,
  "knockout_reason": <null or string>,
  "low_rating_explanation": <null or string explaining root cause of low rating>,
  "failed_string_ids": [<array of string ids with notable flaws>],
  "summary_notes": "<1-3 concise sentences summarizing linguistic quality, mobile fit, and specific defects>"
}`;
}

// Invoke pi non-interactive session with prompt streamed via stdin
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
      reject(new Error(`Subagent timed out after ${REVIEW_TIMEOUT_MS}ms`));
    }, REVIEW_TIMEOUT_MS);

    proc.stdout.on('data', chunk => { stdout += chunk.toString(); });
    proc.stderr.on('data', chunk => { stderr += chunk.toString(); });

    proc.on('close', code => {
      clearTimeout(timer);
      if (timedOut) return;
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(`pi process exited with code ${code}: ${stderr || stdout}`));
      }
    });

    proc.on('error', err => {
      clearTimeout(timer);
      reject(err);
    });

    // Pipe the prompt cleanly via stdin to avoid Windows CLI length limits and % expansion
    proc.stdin.write(prompt);
    proc.stdin.end();
  });
}

// Clean and parse subagent JSON response
function extractAndValidateJson(rawOutput, targetTag, preCheck) {
  let cleaned = rawOutput.trim();

  // Extract JSON object safely using regex
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error(`No JSON object found in subagent output: ${cleaned.slice(0, 100)}...`);
  }

  const parsed = JSON.parse(jsonMatch[0]);

  // Validate fields
  if (!parsed.scores || typeof parsed.scores !== 'object') {
    throw new Error('Missing scores object in subagent response');
  }

  const lexical = Number(parsed.scores.lexical_ui_naturalness) || 1.0;
  const grammar = Number(parsed.scores.grammar_morphology) || 1.0;
  const script = Number(parsed.scores.script_fidelity) || 1.0;
  const placeholder = preCheck.score; // Enforce deterministic score

  parsed.scores.placeholder_markup_integrity = placeholder;

  // Always compute composite score deterministically
  const composite = parseFloat((0.55 * lexical + 0.45 * grammar).toFixed(2));
  parsed.overall_score = composite;

  // Enforce deterministic knock-out rules
  let knockout = false;
  let knockoutReason = null;
  let tier = 'NOT_RECOMMENDED';

  if (script < 9.0) {
    knockout = true;
    knockoutReason = `Script fidelity failed (${script.toFixed(1)} < 9.0): script contamination or language drift`;
    tier = 'NOT_RECOMMENDED';
  } else if (placeholder < 7.0) {
    knockout = true;
    knockoutReason = `Placeholder/tag integrity failed (${placeholder.toFixed(1)} < 7.0): corrupted format tokens`;
    tier = 'NOT_RECOMMENDED';
  } else {
    // Both knock-out gates passed
    if (composite >= 9.0) {
      tier = 'EXCELLENT';
    } else if (composite >= 7.5) {
      tier = 'GOOD';
    } else if (composite >= 6.0) {
      tier = 'ACCEPTABLE';
    } else {
      tier = 'NOT_RECOMMENDED';
    }

    if (placeholder < 10.0 && (tier === 'EXCELLENT' || tier === 'GOOD')) {
      tier = 'ACCEPTABLE';
      knockoutReason = 'Tier capped at ACCEPTABLE due to minor placeholder anomaly';
    }
  }

  parsed.tier = tier;
  parsed.knockout_triggered = knockout;
  parsed.knockout_reason = knockoutReason || parsed.knockout_reason || null;
  parsed.failed_string_ids = Array.isArray(parsed.failed_string_ids) ? parsed.failed_string_ids : [];

  // Low rating explanation handling
  if (tier === 'ACCEPTABLE' || tier === 'NOT_RECOMMENDED') {
    parsed.low_rating_explanation = parsed.low_rating_explanation
      || parsed.knockout_reason
      || parsed.summary_notes
      || 'Model exhibited substantial quality or script defects.';
  } else {
    parsed.low_rating_explanation = null;
  }

  return parsed;
}

// Review a single target with retry
async function reviewSingleTarget(targetTag, evalModel, modelSlug, reviewerModel) {
  const transPath = path.join(BASE_TRANSLATIONS_DIR, modelSlug, `${targetTag}.json`);
  if (!fs.existsSync(transPath)) {
    throw new Error(`Translation file not found: ${transPath}`);
  }

  const transData = JSON.parse(fs.readFileSync(transPath, 'utf8'));
  const gemmaCode = transData.gemma_code || targetTag;
  const translations = transData.translations || [];

  // 1. Run deterministic pre-check
  const preCheck = runDeterministicPreCheck(translations);

  // 2. Build prompt
  const prompt = buildReviewPrompt(targetTag, gemmaCode, evalModel, translations, preCheck);

  let lastError = null;
  for (let attempt = 1; attempt <= MAX_REVIEW_RETRIES; attempt++) {
    try {
      const rawResponse = await executePiSubagent(prompt, reviewerModel);
      const verdict = extractAndValidateJson(rawResponse, targetTag, preCheck);

      // Top-level metadata
      const finalVerdict = {
        target_tag: targetTag,
        gemma_code: gemmaCode,
        eval_model: evalModel,
        eval_model_slug: modelSlug,
        reviewer_model: reviewerModel,
        timestamp: new Date().toISOString(),
        scores: verdict.scores,
        overall_score: verdict.overall_score,
        tier: verdict.tier,
        knockout_triggered: verdict.knockout_triggered,
        knockout_reason: verdict.knockout_reason,
        low_rating_explanation: verdict.low_rating_explanation,
        deterministic_precheck_issues: preCheck.issues,
        failed_string_ids: verdict.failed_string_ids,
        summary_notes: verdict.summary_notes
      };

      // Atomic write
      const verdictsDir = path.join(BASE_VERDICTS_DIR, modelSlug);
      fs.mkdirSync(verdictsDir, { recursive: true });
      const tmpPath = path.join(verdictsDir, `${targetTag}.json.tmp`);
      const finalPath = path.join(verdictsDir, `${targetTag}.json`);

      fs.writeFileSync(tmpPath, JSON.stringify(finalVerdict, null, 2), 'utf8');
      fs.renameSync(tmpPath, finalPath);

      return finalVerdict;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_REVIEW_RETRIES) {
        await new Promise(r => setTimeout(r, 2000 * attempt));
      }
    }
  }

  throw lastError || new Error('Review failed after retries');
}

// Bounded worker pool (concurrency = 3)
async function runReviewPool(targets, evalModel, modelSlug, reviewerModel, concurrency, onProgress) {
  let currentIndex = 0;
  const results = [];

  async function worker() {
    while (currentIndex < targets.length) {
      const idx = currentIndex++;
      const targetTag = targets[idx];
      try {
        const verdict = await reviewSingleTarget(targetTag, evalModel, modelSlug, reviewerModel);
        results.push({ tag: targetTag, success: true, verdict });
        onProgress(targetTag, true, verdict);
      } catch (err) {
        results.push({ tag: targetTag, success: false, error: err.message });
        onProgress(targetTag, false, null, err.message);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, targets.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// Display Summary Table
function displaySummary(modelSlug) {
  const verdictsDir = path.join(BASE_VERDICTS_DIR, modelSlug);
  if (!fs.existsSync(verdictsDir)) {
    console.log(`${YELLOW}No verdicts found in ${verdictsDir}${RESET}`);
    return;
  }

  const files = fs.readdirSync(verdictsDir).filter(f => f.endsWith('.json') && !f.endsWith('.tmp'));
  if (files.length === 0) {
    console.log(`${YELLOW}No completed verdicts in ${verdictsDir}${RESET}`);
    return;
  }

  const verdicts = files.map(f => {
    try {
      return JSON.parse(fs.readFileSync(path.join(verdictsDir, f), 'utf8'));
    } catch {
      return null;
    }
  }).filter(Boolean);

  console.log(`\n${BOLD}${CYAN}=== Quality Evaluation Matrix: ${modelSlug} (${verdicts.length} targets) ===${RESET}\n`);

  const tierCounts = { EXCELLENT: 0, GOOD: 0, ACCEPTABLE: 0, NOT_RECOMMENDED: 0 };

  console.log(`${BOLD}${'Target'.padEnd(12)} ${'Tier'.padEnd(18)} ${'Score'.padEnd(8)} ${'Lexical'.padEnd(9)} ${'Grammar'.padEnd(9)} ${'Script'.padEnd(9)} ${'Tokens'.padEnd(9)} Notes${RESET}`);
  console.log(''.padEnd(100, '-'));

  // Sort by tier then overall_score descending
  const tierOrder = { EXCELLENT: 0, GOOD: 1, ACCEPTABLE: 2, NOT_RECOMMENDED: 3 };
  verdicts.sort((a, b) => (tierOrder[a.tier] - tierOrder[b.tier]) || (b.overall_score - a.overall_score));

  for (const v of verdicts) {
    tierCounts[v.tier] = (tierCounts[v.tier] || 0) + 1;
    const tierMeta = TIERS[v.tier] || { emoji: '⚪', color: RESET, label: v.tier };
    const tierDisplay = `${tierMeta.emoji} ${tierMeta.color}${tierMeta.label.padEnd(15)}${RESET}`;
    const scoreStr = v.overall_score ? v.overall_score.toFixed(2).padEnd(8) : 'N/A     ';
    const lex = v.scores?.lexical_ui_naturalness ? v.scores.lexical_ui_naturalness.toFixed(1).padEnd(9) : '-        ';
    const gra = v.scores?.grammar_morphology ? v.scores.grammar_morphology.toFixed(1).padEnd(9) : '-        ';
    const scr = v.scores?.script_fidelity ? v.scores.script_fidelity.toFixed(1).padEnd(9) : '-        ';
    const tok = v.scores?.placeholder_markup_integrity ? v.scores.placeholder_markup_integrity.toFixed(1).padEnd(9) : '-        ';
    const note = (v.low_rating_explanation || v.knockout_reason || v.summary_notes || '').slice(0, 45);

    console.log(`${BOLD}${v.target_tag.padEnd(12)}${RESET} ${tierDisplay} ${scoreStr} ${lex} ${gra} ${scr} ${tok} ${GRAY}${note}${RESET}`);
  }

  console.log(''.padEnd(100, '-'));

  // Detailed deficiency breakdown for low-rated languages
  const lowRated = verdicts.filter(v => v.tier === 'ACCEPTABLE' || v.tier === 'NOT_RECOMMENDED');
  if (lowRated.length > 0) {
    console.log(`\n${BOLD}${YELLOW}=== Low Rating Diagnoses & Failure Root Causes (${modelSlug}) ===${RESET}`);
    for (const lr of lowRated) {
      const tierMeta = TIERS[lr.tier];
      console.log(`\n${BOLD}${lr.target_tag}${RESET} (${tierMeta.emoji} ${tierMeta.color}${lr.tier}${RESET}, score: ${lr.overall_score}):`);
      if (lr.knockout_reason) {
        console.log(`  ${RED}Knockout:${RESET} ${lr.knockout_reason}`);
      }
      console.log(`  ${YELLOW}Diagnostic:${RESET} ${lr.low_rating_explanation || lr.summary_notes}`);
      if (lr.failed_string_ids && lr.failed_string_ids.length > 0) {
        console.log(`  ${GRAY}Failed string IDs (${lr.failed_string_ids.length}): ${lr.failed_string_ids.slice(0, 8).join(', ')}${lr.failed_string_ids.length > 8 ? '...' : ''}${RESET}`);
      }
    }
  }

  console.log(`\n${BOLD}Quality Tier Distribution (${modelSlug}):${RESET}`);
  for (const [tierKey, count] of Object.entries(tierCounts)) {
    const meta = TIERS[tierKey];
    const pct = ((count / verdicts.length) * 100).toFixed(1);
    console.log(`  ${meta.emoji} ${meta.color}${meta.label.padEnd(16)}${RESET}: ${count.toString().padStart(3)} (${pct}%)`);
  }
  console.log('');
}

// Validate schemas of existing verdicts
function checkExistingVerdicts(modelSlug) {
  const verdictsDir = path.join(BASE_VERDICTS_DIR, modelSlug);
  if (!fs.existsSync(verdictsDir)) {
    console.log(`${YELLOW}No verdicts directory: ${verdictsDir}${RESET}`);
    return;
  }

  const files = fs.readdirSync(verdictsDir).filter(f => f.endsWith('.json') && !f.endsWith('.tmp'));
  console.log(`Checking ${files.length} verdict files in ${modelSlug}...`);
  let validCount = 0;
  let invalidCount = 0;

  for (const f of files) {
    const filePath = path.join(verdictsDir, f);
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!data.target_tag || !data.tier || !data.scores) {
        throw new Error('Missing required root keys');
      }
      validCount++;
    } catch (e) {
      console.log(`${RED}Invalid verdict: ${f} (${e.message})${RESET}`);
      invalidCount++;
    }
  }

  console.log(`Valid: ${GREEN}${validCount}${RESET}, Invalid: ${invalidCount > 0 ? RED : GREEN}${invalidCount}${RESET}`);
}

// Main Routine
async function main() {
  const opts = parseArgs();
  const modelSlug = getModelSlug(opts.evalModel);
  const translationsDir = path.join(BASE_TRANSLATIONS_DIR, modelSlug);
  const verdictsDir = path.join(BASE_VERDICTS_DIR, modelSlug);

  if (opts.summary) {
    displaySummary(modelSlug);
    return;
  }

  if (opts.check) {
    checkExistingVerdicts(modelSlug);
    return;
  }

  // Load global targets catalog if present
  let globalCatalogTags = [];
  if (fs.existsSync(TARGETS_PATH)) {
    try {
      const allTargets = JSON.parse(fs.readFileSync(TARGETS_PATH, 'utf8'));
      globalCatalogTags = Array.from(new Set(allTargets.map(t => t.tag)));
    } catch {
      // ignore
    }
  }

  // Find translation files
  if (!fs.existsSync(translationsDir)) {
    console.error(`${RED}Translations directory not found: ${translationsDir}${RESET}`);
    console.error(`Run Phase A first: node eval/scripts/run_ollama_translations.js --model=${opts.evalModel}`);
    process.exit(1);
  }

  const transFiles = fs.readdirSync(translationsDir)
    .filter(f => f.endsWith('.json') && !f.endsWith('.tmp'))
    .map(f => path.basename(f, '.json'));

  let targetQueue = transFiles;
  if (opts.targets && opts.targets.length > 0) {
    const requested = new Set(opts.targets);
    targetQueue = targetQueue.filter(t => requested.has(t));
  } else if (opts.target) {
    targetQueue = targetQueue.filter(t => t.toLowerCase() === opts.target.toLowerCase());
    if (targetQueue.length === 0) {
      console.error(`${RED}No translation file found for target '${opts.target}' in ${translationsDir}${RESET}`);
      console.error(`Run Phase A first: node eval/scripts/run_ollama_translations.js --model=${opts.evalModel} --target=${opts.target}`);
      process.exit(1);
    }
  }

  if (opts.limit && opts.limit > 0) {
    targetQueue = targetQueue.slice(0, opts.limit);
  }

  fs.mkdirSync(verdictsDir, { recursive: true });
  const pendingTargets = opts.force
    ? targetQueue
    : targetQueue.filter(t => !fs.existsSync(path.join(verdictsDir, `${t}.json`)));

  console.log(`${BOLD}${CYAN}=== LocalizePipe: Multi-Model Quality Auditor (Phase B) ===${RESET}`);
  console.log(`Evaluated Model:  ${BOLD}${opts.evalModel}${RESET} (slug: ${modelSlug})`);
  console.log(`Reviewer Model:   ${BOLD}${opts.reviewerModel}${RESET}`);
  console.log(`Concurrency:      ${opts.concurrency} concurrent subagents`);
  if (globalCatalogTags.length > 0) {
    const translatedCount = globalCatalogTags.filter(t => fs.existsSync(path.join(translationsDir, `${t}.json`))).length;
    const reviewedCount = globalCatalogTags.filter(t => fs.existsSync(path.join(verdictsDir, `${t}.json`))).length;
    console.log(`Global Catalog:   ${globalCatalogTags.length} registered targets (${translatedCount} translated, ${reviewedCount} reviewed)`);
  }
  console.log(`Active Batch:     ${targetQueue.length} targets (${pendingTargets.length} pending review, ${targetQueue.length - pendingTargets.length} already reviewed)`);
  console.log(`Verdicts Dir:     ${verdictsDir}\n`);

  if (opts.dryRun) {
    console.log(`${YELLOW}Dry-run mode. Targets to review:${RESET}`);
    for (const t of pendingTargets) {
      console.log(`  - ${t}`);
    }
    return;
  }

  if (pendingTargets.length === 0) {
    console.log(`${GREEN}All targets already reviewed for ${modelSlug}. Use --force to re-evaluate or --summary to view.${RESET}`);
    return;
  }

  let completedCount = 0;
  let failedCount = 0;
  const overallStart = Date.now();

  await runReviewPool(pendingTargets, opts.evalModel, modelSlug, opts.reviewerModel, opts.concurrency, (tag, success, verdict, err) => {
    if (success) {
      completedCount++;
      const tierMeta = TIERS[verdict.tier] || { emoji: '⚪', color: RESET, label: verdict.tier };
      const scoreStr = verdict.overall_score ? verdict.overall_score.toFixed(2) : '-';
      const knockoutStr = verdict.knockout_triggered ? ` ${RED}[KNOCKOUT: ${verdict.knockout_reason}]${RESET}` : '';
      console.log(`[${completedCount + failedCount}/${pendingTargets.length}] ${BOLD}${tag.padEnd(10)}${RESET} -> ${tierMeta.emoji} ${tierMeta.color}${tierMeta.label}${RESET} (score: ${scoreStr})${knockoutStr}`);
    } else {
      failedCount++;
      console.log(`[${completedCount + failedCount}/${pendingTargets.length}] ${BOLD}${tag.padEnd(10)}${RESET} -> ${RED}FAILED: ${err}${RESET}`);
    }
  });

  const elapsedSec = ((Date.now() - overallStart) / 1000).toFixed(1);
  console.log(`\n${BOLD}=== Phase B Completed in ${elapsedSec}s ===${RESET}`);
  console.log(`Completed: ${GREEN}${completedCount}${RESET}`);
  if (failedCount > 0) {
    console.log(`Failed:    ${RED}${failedCount}${RESET}`);
  }

  // Print summary of all verdicts
  displaySummary(modelSlug);
}

main().catch(err => {
  console.error(`${RED}Fatal error: ${err.stack || err.message}${RESET}`);
  process.exit(1);
});
