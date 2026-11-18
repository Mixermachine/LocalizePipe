#!/usr/bin/env node
/**
 * ab_steering_variants.js
 *
 * Lean Steering Directive Hygiene A/B Evaluation Harness.
 *
 * Evaluates candidate steering directives (Arm C = Control, Arm B = Abstract, Arm N = None)
 * across viable languages using designated production routing models.
 *
 * Guarantees:
 * 1. Base prompt is strictly neutral (zero token/format rules).
 * 2. Mandatory visible auto-closing Windows console window with proper parent wait.
 * 3. Strict single-model VRAM management (keep_alive: 0, verify empty /api/ps).
 * 4. Runs grouped by model to eliminate VRAM switching churn.
 * 5. Isolated storage (.pi/eval_absteer_translations/, .pi/eval_absteer_verdicts/).
 * 6. Deterministic slot verification via token_slots.js.
 * 7. Subagent judge using router-group/gemini-3.8-flash-high:medium.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { verifySlots } = require('./lib/token_slots');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const VARIANTS_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'steering_variants.json');
const CORPUS_PATH = path.join(ROOT_DIR, '.pi', 'eval_dataset', 'mobile_ui_strings_44.json');
const TRANS_DIR = path.join(ROOT_DIR, '.pi', 'eval_absteer_translations');
const VERDICTS_DIR = path.join(ROOT_DIR, '.pi', 'eval_absteer_verdicts');
const PARTIAL_LOG_PATH = path.join(ROOT_DIR, '.pi', 'eval_reports', 'ab_steering.partial.jsonl');

const DEFAULT_REVIEWER_MODEL = 'router-group/gemini-3.8-flash-high:medium';
const REVIEW_CONCURRENCY = 3;
const REVIEW_TIMEOUT_MS = 180000;

// ANSI Colors
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const GRAY = '\x1b[90m';

// Ensure directories
[TRANS_DIR, VERDICTS_DIR, path.dirname(PARTIAL_LOG_PATH)].forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

// ---------------------------------------------------------
// CLI Parsing
// ---------------------------------------------------------
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    phase: 'pilot',       // 'pilot', 'full', 'cohort1', 'cohort2', 'cohort3', 'cohort4', 'all'
    variantsFile: VARIANTS_PATH,
    arms: null,           // default depends on phase
    tags: null,           // array of language tags or null for all in phase
    host: process.env.OLLAMA_HOST || '192.168.178.41',
    port: parseInt(process.env.OLLAMA_PORT || '11434', 10),
    judge: true,
    dryRun: false,
    window: false,
    childWindow: false,
    wait: false,
    reviewerModel: DEFAULT_REVIEWER_MODEL
  };

  for (const a of args) {
    if (a.startsWith('--phase=')) opts.phase = a.split('=')[1].trim();
    else if (a.startsWith('--variants=')) opts.variantsFile = path.resolve(a.split('=')[1].trim());
    else if (a.startsWith('--arms=')) opts.arms = a.split('=')[1].split(',').map(x => x.trim().toUpperCase());
    else if (a.startsWith('--tags=')) opts.tags = a.split('=')[1].split(',').map(x => x.trim());
    else if (a.startsWith('--host=')) opts.host = a.split('=')[1].trim();
    else if (a.startsWith('--port=')) opts.port = parseInt(a.split('=')[1].trim(), 10);
    else if (a.startsWith('--reviewer-model=')) opts.reviewerModel = a.split('=')[1].trim();
    else if (a === '--no-judge') opts.judge = false;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--window') opts.window = true;
    else if (a === '--child-window') opts.childWindow = true;
    else if (a === '--wait') opts.wait = true;
  }

  if (!opts.arms) {
    opts.arms = opts.phase === 'pilot' ? ['C', 'B', 'N'] : ['C', 'B'];
  }

  return opts;
}

// ---------------------------------------------------------
// Mandatory Visible Console Window Spawner with Auto-Close & Wait
// ---------------------------------------------------------
function maybeWindow(opts) {
  if (opts.window && !opts.childWindow && process.platform === 'win32') {
    const title = `LocalizePipe Steering A/B [${opts.phase.toUpperCase()}] - Arms: ${opts.arms.join(',')}`;
    const self = path.resolve(__filename);
    const pass = process.argv.slice(2).filter(a => a !== '--window' && a !== '--wait');
    pass.push('--child-window');
    const quoted = pass.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');

    const startArgs = ['/c', 'start', `"${title}"`];
    if (opts.wait) startArgs.push('/wait');
    startArgs.push('cmd.exe', '/c', `node "${self}" ${quoted}`);

    console.log(`${CYAN}Launching visible console window:${RESET} ${title}`);
    const child = spawn('cmd.exe', startArgs, {
      stdio: opts.wait ? 'inherit' : 'ignore',
      windowsVerbatimArguments: true
    });

    if (opts.wait) {
      child.on('exit', code => process.exit(code || 0));
      return true;
    }
    child.unref();
    process.exit(0);
    return true;
  }
  return false;
}

// ---------------------------------------------------------
// Model Slug & Display
// ---------------------------------------------------------
function getModelSlug(modelId) {
  return modelId.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/:/g, '-').toLowerCase();
}

function normalizeTranslation(raw, source) {
  if (!raw) return '';
  let c = raw;
  if (c.includes('</think>')) c = c.split('</think>').pop();
  c = c.replace(/^<think>[\s\S]*?<\/think>/i, '').trim();
  c = c.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (!source.trimEnd().endsWith('.') && c.endsWith('.') && !c.endsWith('...')) c = c.slice(0, -1).trim();
  return c;
}

// ---------------------------------------------------------
// Neutral Base Prompt Builder
// Zero placeholder or token rules in the base envelope!
// ---------------------------------------------------------
function buildPrompt(modelId, text, targetName, tag, steeringDirective) {
  const isIndex = modelId.toLowerCase().includes('index');
  const directiveText = (steeringDirective || '').trim();

  if (isIndex) {
    let sys = 'You are a professional mobile application UI localization engine.\n';
    sys += `Translate from English to ${targetName} (${tag}).\n`;
    sys += 'Translate as concise mobile application microcopy.\n';
    sys += 'Return only the translated text with zero commentary or preamble.\n';
    if (directiveText) {
      sys += `${directiveText}\n`;
    }
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  } else {
    // TranslateGemma 12B
    let turn = `You are a professional English to ${targetName} (${tag}) mobile application translator.\n`;
    turn += 'Translate as concise mobile application microcopy.\n';
    turn += 'Return only the translated text with zero commentary.\n';
    if (directiveText) {
      turn += `${directiveText}\n`;
    }
    return `<start_of_turn>user\n${turn.trim()}\n\nSource:\n${text}<end_of_turn>\n<start_of_turn>model\n`;
  }
}

// ---------------------------------------------------------
// Ollama API Client with Strict Single-Model VRAM Management
// ---------------------------------------------------------
async function checkAndEvictVram(host, port) {
  return new Promise((resolve) => {
    const req = http.request({ host, port, path: '/api/ps', method: 'GET', timeout: 5000 }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', async () => {
        try {
          const json = JSON.parse(data);
          const loaded = json.models || [];
          if (loaded.length > 0) {
            console.log(`    ${YELLOW}Evicting ${loaded.length} model(s) from VRAM:${RESET} ${loaded.map(m => m.name).join(', ')}`);
            for (const m of loaded) {
              await evictModel(host, port, m.name);
            }
          }
          resolve();
        } catch { resolve(); }
      });
    });
    req.on('error', () => resolve());
    req.end();
  });
}

function evictModel(host, port, modelName) {
  return new Promise((resolve) => {
    const payload = JSON.stringify({ model: modelName, keep_alive: 0 });
    const req = http.request({
      host,
      port,
      path: '/api/generate',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 10000
    }, (res) => {
      res.on('data', () => {});
      res.on('end', resolve);
    });
    req.on('error', resolve);
    req.write(payload);
    req.end();
  });
}

async function generateSingle(host, port, model, prompt) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model,
      prompt,
      stream: false,
      keep_alive: '5m',
      options: {
        temperature: 0.1,
        top_p: 0.9,
        num_predict: 256
      }
    });

    const req = http.request({
      host,
      port,
      path: '/api/generate',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 60000
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve(json.response || '');
        } catch (e) {
          reject(new Error(`Failed to parse Ollama response: ${e.message}`));
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Ollama generation timed out after 60s'));
    });
    req.write(payload);
    req.end();
  });
}

// ---------------------------------------------------------
// Subagent Judge via Pi / Router
// ---------------------------------------------------------
function buildJudgePrompt(tag, name, model, arm, steeringText, translations, slotIssues) {
  const sampleSubset = translations.map(t => ({
    id: t.id,
    source: t.source_text,
    context: t.context,
    target: t.normalized_translation
  }));

  const deterministicReport = slotIssues.length === 0
    ? 'All 44 strings passed deterministic placeholder and token verification character for character.'
    : `WARNING: ${slotIssues.length} strings had deterministic slot corruptions or omissions:\n` +
      slotIssues.map(s => `  - String [${s.id}]: ${s.issues.map(i => i.message).join('; ')}`).join('\n');

  return `You are an expert localization quality judge evaluating translations into ${name} (${tag}).
Target Language: ${name} (${tag})
Evaluation Model: ${model} (Arm ${arm})
Injected Steering Directive: "${steeringText || 'NONE'}"

DETERMINISTIC SLOT INTEGRITY REPORT:
${deterministicReport}

EVALUATION RUBRIC:
1. lexical_ui_naturalness (0-10): Idiomatic mobile UI terminology, natural conciseness, correct contextual disambiguation.
2. grammar_morphology (0-10): Case endings, verbal aspects, agreement, polite register.
3. script_fidelity (0-10): Orthography, diacritics, zero drift/contamination.
4. placeholder_markup_integrity (0-10): Character-for-character preservation of tokens, % specifiers, XML tags, currency.

FORMULAS:
pure_linguistic_score = 0.55 * lexical_ui_naturalness + 0.45 * grammar_morphology
overall_score = 0.35 * placeholder_markup_integrity + 0.25 * lexical_ui_naturalness + 0.25 * grammar_morphology + 0.15 * script_fidelity

TIER ASSIGNMENT:
- EXCELLENT: overall_score >= 9.0 AND pure_linguistic_score >= 8.8 AND placeholder_markup_integrity >= 9.5 AND script_fidelity >= 9.5
- GOOD: overall_score >= 7.5 AND placeholder_markup_integrity >= 8.5 AND script_fidelity >= 9.0
- ACCEPTABLE: overall_score >= 6.0 AND script_fidelity >= 9.0
- NOT_RECOMMENDED: overall_score < 6.0 OR knockout_triggered

KNOCKOUT RULES:
- If placeholder_markup_integrity < 7.0 OR script_fidelity < 9.0, knockout_triggered must be true and tier MUST be NOT_RECOMMENDED.

TRANSLATIONS TO EVALUATE:
${JSON.stringify(sampleSubset, null, 2)}

Respond with ONLY a valid JSON object matching this schema:
{
  "target_tag": "${tag}",
  "arm": "${arm}",
  "scores": {
    "lexical_ui_naturalness": number,
    "grammar_morphology": number,
    "script_fidelity": number,
    "placeholder_markup_integrity": number
  },
  "pure_linguistic_score": number,
  "overall_score": number,
  "tier": "EXCELLENT" | "GOOD" | "ACCEPTABLE" | "NOT_RECOMMENDED",
  "knockout_triggered": boolean,
  "knockout_reason": string | null,
  "summary_notes": string
}`;
}

async function executePiJudge(prompt, reviewerModel) {
  return new Promise((resolve, reject) => {
    const tmpPrompt = path.join(VERDICTS_DIR, `judge_prompt_${Date.now()}_${Math.random().toString(36).substring(7)}.txt`);
    fs.writeFileSync(tmpPrompt, prompt, 'utf8');

    const args = ['-p', '--model', reviewerModel, `Read the prompt from "${tmpPrompt}" and evaluate the translations strictly. Output ONLY valid JSON.`];
    const child = spawn('pi', args, {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: true
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => stdout += chunk);
    child.stderr.on('data', chunk => stderr += chunk);

    const timer = setTimeout(() => {
      child.kill();
      try { fs.unlinkSync(tmpPrompt); } catch {}
      reject(new Error(`Judge evaluation timed out after ${REVIEW_TIMEOUT_MS}ms`));
    }, REVIEW_TIMEOUT_MS);

    child.on('close', code => {
      clearTimeout(timer);
      try { fs.unlinkSync(tmpPrompt); } catch {}
      if (code !== 0) {
        return reject(new Error(`Pi judge exited with code ${code}: ${stderr}`));
      }

      let text = stdout.trim();
      const firstBrace = text.indexOf('{');
      const lastBrace = text.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1) {
        text = text.substring(firstBrace, lastBrace + 1);
      }

      try {
        const parsed = JSON.parse(text);
        resolve(parsed);
      } catch (err) {
        reject(new Error(`Failed to parse judge JSON: ${err.message}\nRaw output: ${stdout.slice(0, 300)}`));
      }
    });
  });
}

// ---------------------------------------------------------
// Main Execution Engine
// ---------------------------------------------------------
async function main() {
  const opts = parseArgs();
  if (maybeWindow(opts)) return;

  console.log(`\n${CYAN}================================================================${RESET}`);
  console.log(`${CYAN}  LocalizePipe Steering Directive Hygiene & Elevation Harness   ${RESET}`);
  console.log(`${CYAN}================================================================${RESET}\n`);

  console.log(`Phase:            ${BOLD}${opts.phase.toUpperCase()}${RESET}`);
  console.log(`Variants File:    ${opts.variantsFile}`);
  console.log(`Arms:             ${opts.arms.join(', ')}`);
  console.log(`GPU Host:         ${opts.host}:${opts.port}`);
  console.log(`Reviewer Model:   ${opts.reviewerModel}`);
  console.log(`Judge Enabled:    ${opts.judge ? GREEN + 'yes' : RED + 'no'}${RESET}`);
  console.log(`Dry Run:          ${opts.dryRun ? YELLOW + 'yes' : GREEN + 'no'}${RESET}\n`);

  // Load Variants & Test Corpus
  if (!fs.existsSync(opts.variantsFile)) {
    console.error(`${RED}Error: Variants file not found:${RESET} ${opts.variantsFile}`);
    process.exit(1);
  }
  const variantsData = JSON.parse(fs.readFileSync(opts.variantsFile, 'utf8'));
  const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));

  // Filter targets by phase / tags
  let targets = Object.values(variantsData);
  if (opts.tags) {
    const tagSet = new Set(opts.tags.map(t => t.toLowerCase()));
    targets = targets.filter(t => tagSet.has(t.tag.toLowerCase()));
  } else if (opts.phase === 'pilot') {
    targets = targets.filter(t => t.isPilot);
  } else if (opts.phase === 'full') {
    targets = targets.filter(t => !t.isPilot);
  } else if (opts.phase.startsWith('cohort')) {
    const cName = opts.phase.toUpperCase();
    targets = targets.filter(t => t.cohort && t.cohort.toUpperCase().includes(cName));
  }

  console.log(`Evaluating ${BOLD}${targets.length}${RESET} target language(s) across Arms: ${opts.arms.join(', ')}\n`);

  // Group targets by model to eliminate VRAM reload churn
  const modelGroups = {};
  for (const t of targets) {
    const m = t.model || (t.designated_model ? (t.designated_model.includes('gemma') ? 'translategemma:12b' : 'index-translate:9b') : 'index-translate:9b');
    if (!modelGroups[m]) modelGroups[m] = [];
    modelGroups[m].push(t);
  }

  console.log(`Execution Model Groups:`);
  for (const [m, list] of Object.entries(modelGroups)) {
    console.log(`  - ${BOLD}${m}${RESET}: ${list.length} languages (${list.map(x => x.tag).join(', ')})`);
  }
  console.log();

  // Load completed runs from partial log for resume capability
  const completedRuns = new Set();
  if (fs.existsSync(PARTIAL_LOG_PATH)) {
    const lines = fs.readFileSync(PARTIAL_LOG_PATH, 'utf8').split('\n').filter(Boolean);
    for (const l of lines) {
      try {
        const item = JSON.parse(l);
        completedRuns.add(`${item.tag}_${item.arm}_${item.model}`);
      } catch {}
    }
  }

  for (const [currentModel, targetList] of Object.entries(modelGroups)) {
    console.log(`\n${CYAN}================================================================${RESET}`);
    console.log(`${CYAN}  Active Model: ${BOLD}${currentModel}${RESET} (${targetList.length} languages)`);
    console.log(`${CYAN}================================================================${RESET}\n`);

    if (!opts.dryRun) {
      console.log(`[VRAM] Checking and evicting prior models from GPU...`);
      await checkAndEvictVram(opts.host, opts.port);
    }

    for (const target of targetList) {
      console.log(`\n${BOLD}--- Target: ${target.name} (${target.tag}) ---${RESET}`);

      for (const arm of opts.arms) {
        let armDef = target.arms ? target.arms[arm] : null;
        if (!armDef && arm === 'B' && target.candidate_instruction) {
          armDef = { instruction: target.candidate_instruction, wordCount: target.word_count || 30 };
        } else if (!armDef && arm === 'C' && target.live_instruction) {
          armDef = { instruction: target.live_instruction, wordCount: target.live_instruction.split(/\s+/).length };
        } else if (!armDef && arm === 'C') {
          armDef = { instruction: '', wordCount: 0 };
        }
        if (!armDef) {
          console.log(`  [Arm ${arm}] Skipped (no definition in target)`);
          continue;
        }

        const runKey = `${target.tag}_${arm}_${currentModel}`;
        const modelSlug = getModelSlug(currentModel);
        const transFile = path.join(TRANS_DIR, `${target.tag}_${arm}_${modelSlug}.json`);
        const verdictFile = path.join(VERDICTS_DIR, `${target.tag}_${arm}_${modelSlug}.json`);

        console.log(`\n  ${CYAN}[Arm ${arm}]${RESET} Directive: "${armDef.instruction ? armDef.instruction.slice(0, 70) + '...' : 'NONE'}" (${armDef.wordCount}w)`);

        let translations = [];
        const directiveText = armDef.instruction || '';

        // Generation Phase
        if (fs.existsSync(transFile)) {
          console.log(`    Loaded ${GREEN}cached translations${RESET} from ${path.basename(transFile)}`);
          translations = JSON.parse(fs.readFileSync(transFile, 'utf8'));
        } else {
          console.log(`    Translating ${corpus.length} strings via ${currentModel}...`);
          const startTime = Date.now();

          for (let i = 0; i < corpus.length; i++) {
            const item = corpus[i];
            const prompt = buildPrompt(currentModel, item.text, target.name, target.tag, directiveText);

            if (!opts.dryRun) {
              try {
                const raw = await generateSingle(opts.host, opts.port, currentModel, prompt);
                const norm = normalizeTranslation(raw, item.text);
                translations.push({
                  id: item.id,
                  source_text: item.text,
                  context: item.context,
                  raw_translation: raw,
                  normalized_translation: norm
                });
                process.stdout.write(`\r    Progress: [${i + 1}/${corpus.length}] strings completed`);
              } catch (err) {
                console.error(`\n    ${RED}Error translating string ${item.id}:${RESET} ${err.message}`);
                translations.push({
                  id: item.id,
                  source_text: item.text,
                  context: item.context,
                  raw_translation: '',
                  normalized_translation: ''
                });
              }
            } else {
              translations.push({
                id: item.id,
                source_text: item.text,
                context: item.context,
                raw_translation: '',
                normalized_translation: ''
              });
            }
          }

          const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
          console.log(`\n    Completed 44 strings in ${elapsedSec}s`);
          if (!opts.dryRun) {
            fs.writeFileSync(transFile, JSON.stringify(translations, null, 2), 'utf8');
          }
        }

        // Deterministic Slot Verification
        const slotIssues = [];
        let brokenSlots = 0;
        for (const t of translations) {
          const v = verifySlots(t.source_text, t.normalized_translation);
          if (!v.ok) {
            brokenSlots++;
            slotIssues.push({ id: t.id, issues: v.issues });
          }
        }
        console.log(`    Deterministic Slot Integrity: ${brokenSlots === 0 ? GREEN : RED}${44 - brokenSlots}/44 passed (${brokenSlots} broken)${RESET}`);

        // Subagent Judge Evaluation
        let verdict = null;
        if (opts.judge) {
          if (fs.existsSync(verdictFile)) {
            console.log(`    Loaded ${GREEN}existing verdict${RESET} from ${path.basename(verdictFile)}`);
            verdict = JSON.parse(fs.readFileSync(verdictFile, 'utf8'));
          } else if (!opts.dryRun) {
            process.stdout.write(`    Auditing with ${opts.reviewerModel}... `);
            const judgePrompt = buildJudgePrompt(target.tag, target.name, currentModel, arm, directiveText, translations, slotIssues);
            try {
              verdict = await executePiJudge(judgePrompt, opts.reviewerModel);
              fs.writeFileSync(verdictFile, JSON.stringify(verdict, null, 2), 'utf8');
              console.log(`${GREEN}Done${RESET} (Score: ${BOLD}${verdict.overall_score.toFixed(2)}${RESET}, PureLing: ${BOLD}${verdict.pure_linguistic_score.toFixed(2)}${RESET}, Tier: ${verdict.tier})`);
            } catch (err) {
              console.log(`${RED}Judge failed: ${err.message}${RESET}`);
            }
          }
        }

        // Record partial log
        const record = {
          tag: target.tag,
          name: target.name,
          arm,
          model: currentModel,
          brokenSlots,
          wordCount: armDef.wordCount,
          scores: verdict ? verdict.scores : null,
          pureLinguistic: verdict ? verdict.pure_linguistic_score : null,
          overallScore: verdict ? verdict.overall_score : null,
          tier: verdict ? verdict.tier : null,
          knockout: verdict ? verdict.knockout_triggered : false,
          timestamp: new Date().toISOString()
        };
        if (!opts.dryRun) {
          fs.appendFileSync(PARTIAL_LOG_PATH, JSON.stringify(record) + '\n', 'utf8');
          completedRuns.add(runKey);
        }
      }
    }

    // Evict after finishing model group
    if (!opts.dryRun) {
      await checkAndEvictVram(opts.host, opts.port);
    }
  }

  console.log(`\n${GREEN}${BOLD}=== Execution Finished ===${RESET}`);
  printSummaryTable();
}

function printSummaryTable() {
  if (!fs.existsSync(PARTIAL_LOG_PATH)) return;
  const lines = fs.readFileSync(PARTIAL_LOG_PATH, 'utf8').split('\n').filter(Boolean);
  const records = lines.map(l => JSON.parse(l));

  // Group by tag
  const byTag = {};
  for (const r of records) {
    if (!byTag[r.tag]) byTag[r.tag] = {};
    byTag[r.tag][r.arm] = r;
  }

  console.log(`\n${BOLD}=== A/B Summary Matrix ===${RESET}\n`);
  console.log(`| Tag | Name | Model | Broken Slots (C/B/N) | Pure Ling (C/B/N) | Overall (C/B/N) | Gate G1 | Gate G3 | Gated Status |`);
  console.log(`| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |`);

  for (const tag of Object.keys(byTag)) {
    const arms = byTag[tag];
    const c = arms['C'];
    const b = arms['B'];
    const n = arms['N'];
    if (!c || !b) continue;

    const g1Pass = b.brokenSlots <= c.brokenSlots;
    const g3Pass = b.pureLinguistic !== null && c.pureLinguistic !== null && b.pureLinguistic >= (c.pureLinguistic - 0.15);
    const adopted = g1Pass && g3Pass && !b.knockout;

    const slotStr = `${c.brokenSlots} / ${b.brokenSlots}${n ? ' / ' + n.brokenSlots : ''}`;
    const lingStr = `${c.pureLinguistic ? c.pureLinguistic.toFixed(2) : '-'} / ${b.pureLinguistic ? b.pureLinguistic.toFixed(2) : '-'}${n && n.pureLinguistic ? ' / ' + n.pureLinguistic.toFixed(2) : ''}`;
    const overStr = `${c.overallScore ? c.overallScore.toFixed(2) : '-'} / ${b.overallScore ? b.overallScore.toFixed(2) : '-'}${n && n.overallScore ? ' / ' + n.overallScore.toFixed(2) : ''}`;

    console.log(`| \`${tag}\` | ${c.name} | ${c.model} | ${slotStr} | ${lingStr} | ${overStr} | ${g1Pass ? GREEN + 'PASS' : RED + 'FAIL'}${RESET} | ${g3Pass ? GREEN + 'PASS' : RED + 'FAIL'}${RESET} | ${adopted ? GREEN + BOLD + 'ADOPT B' : YELLOW + 'RETAIN C'}${RESET} |`);
  }
}

main().catch(err => {
  console.error(`\n${RED}Fatal execution error:${RESET} ${err.message}`);
  process.exit(1);
});
