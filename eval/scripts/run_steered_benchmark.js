/**
 * LocalizePipe: Steered Small-Model Benchmark Runner (12B + 9B)
 *
 * Evaluates the impact of compact (<= 100 words), systemic language steering instructions
 * on TranslateGemma 12B and Index-Translate 9B across candidate targets with prior defects.
 *
 * Completely isolated from baseline runs:
 * - Translations: eval/steered_translations/<model_slug>/*.json
 * - Verdicts:     eval/steered_verdicts/<model_slug>/*.json
 * - Report:       eval/reports/steered_model_comparison.md
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

if (process.stdout._handle && process.stdout._handle.setBlocking) {
  process.stdout._handle.setBlocking(true);
}

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const DATASET_PATH = dataPath('dataset/mobile_ui_strings_44.json');
const INSTRUCTIONS_PATH = dataPath('dataset/custom_steering_instructions.json');
const BASE_TRANS_DIR = dataPath('steered_translations');
const BASE_VERDICTS_DIR = dataPath('steered_verdicts');
const BASELINE_VERDICTS_DIR = dataPath('verdicts');
const REPORT_PATH = dataPath('reports/refined_four_model_matrix.md');

let OLLAMA_HOST = process.env.OLLAMA_HOST || '192.168.178.41';
let OLLAMA_PORT = parseInt(process.env.OLLAMA_PORT || '11434', 10);
const REQUEST_TIMEOUT_MS = 90000;
const MAX_STRING_RETRIES = 3;

// Evaluated models (Fleet with safe VRAM concurrency)
const MODELS = [
  { id: 'translategemma:12b', slug: 'translategemma-12b', concurrency: 4, label: 'TranslateGemma 12B' },
  { id: 'index-translate:9b', slug: 'index-translate-9b', concurrency: 4, label: 'Index-Translate 9B' },
  { id: 'translate-eu22b:latest', slug: 'translate-eu22b', concurrency: 2, label: 'EuroLLM 22B' },
  { id: 'translategemma:27b', slug: 'translategemma-27b', concurrency: 2, label: 'TranslateGemma 27B' },
  { id: 'translate-hy30b:latest', slug: 'translate-hy30b', concurrency: 2, label: 'Hunyuan MT2 30B MoE' },
  { id: 'index-translate:35b', slug: 'index-translate-35b', concurrency: 2, label: 'Index-Translate 35B' }
];

// ANSI colors
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const MAGENTA = '\x1b[35m';
const GRAY = '\x1b[90m';

// Display name helper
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

function stripThink(text) {
  if (!text) return '';
  let s = text.replace(/<\/?think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
  s = s.replace(/^(?:Text|Translation|German|Deutsch):\s*/i, '');
  return s.trim();
}

function normalizeTranslationToSource(sourceText, translatedText, preservePunctuation = true) {
  if (!translatedText) return '';
  let cleaned = translatedText.replace(/^[\s"'\u201C\u201D\u2018\u2019]+|[\s"'\u201C\u201D\u2018\u2019]+$/g, '').trim();
  if (preservePunctuation && !sourceText.endsWith('.') && cleaned.endsWith('.')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  return cleaned;
}

function buildSteeredPrompt(model, text, targetTag, targetGemmaCode, instruction, context) {
  const isIndex = model.toLowerCase().includes('index-translate');
  const isEuro = model.toLowerCase().includes('eu22b');
  const targetName = getLanguageDisplayName(targetTag);

  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to ${targetName} (${targetTag}).\n`;
  sys += `Return only the translated text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers and template variables (%s, %d, %1$s, %1$d, %.1f, %.2f, %d%%, {username}, #{orderId}) as exact, unaltered ASCII character sequences. When a currency symbol or hash precedes a placeholder ($%s, $%.2f, #{orderId}), keep both the symbol and the complete % or {...} token intact. In %d%%, preserve the double percent %% with no spaces.\n`;
  sys += `Preserve all HTML/XML/XLIFF markup tags (e.g., <b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) and exact ASCII attributes around corresponding words. Never strip, omit, or alter markup tags. Every opened tag like <a href="..."> must be completely closed (e.g. </a>). Keep quotes inside tag attributes intact.\n`;
  sys += `In ICU message patterns, preserve structural syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (context) {
    sys += `Use additional context to disambiguate polysemous English words (e.g., translate 'Close' as spatial proximity/nearness when modifying location, and as modal dismissal/exit when on action buttons). Never echo the context.\nAdditional context: ${context}\n`;
  }
  if (instruction) sys += `Language-specific instructions: ${instruction}\n`;

  if (isIndex) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }
  if (isEuro) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n`;
  }

  // TranslateGemma & Hunyuan format
  return `${sys.trim()}\n\nText: ${text}`;
}

function queryOllama(prompt, model, onToken) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model: model,
      stream: true,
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
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/generate',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: REQUEST_TIMEOUT_MS
    }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        let err = '';
        res.on('data', c => { err += c; });
        res.on('end', () => reject(new Error(`Ollama HTTP ${res.statusCode}: ${err}`)));
        return;
      }

      let lineBuf = '';
      let full = '';
      let meta = null;

      res.on('data', chunk => {
        lineBuf += chunk.toString('utf8');
        let idx;
        while ((idx = lineBuf.indexOf('\n')) !== -1) {
          const line = lineBuf.slice(0, idx).trim();
          lineBuf = lineBuf.slice(idx + 1);
          if (!line) continue;
          try {
            const p = JSON.parse(line);
            if (p.response) {
              full += p.response;
              if (onToken) onToken(1);
            }
            if (p.done) meta = p;
          } catch {}
        }
      });

      res.on('end', () => {
        if (lineBuf.trim()) {
          try {
            const p = JSON.parse(lineBuf.trim());
            if (p.response) full += p.response;
            if (p.done) meta = p;
          } catch {}
        }
        resolve({
          response: full,
          eval_count: meta ? meta.eval_count : (full.length > 0 ? Math.ceil(full.length / 4) : 0),
          eval_duration: meta ? meta.eval_duration : 0
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Ollama request timed out`));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function translateSingleString(item, targetTag, targetGemmaCode, instruction, model, onToken) {
  const prompt = buildSteeredPrompt(model, item.text, targetTag, targetGemmaCode, instruction, item.context);

  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_STRING_RETRIES; attempt++) {
    const start = Date.now();
    try {
      const res = await queryOllama(prompt, model, onToken);
      const rawText = stripThink((res.response || '').replace(/[\r\n]+$/, ''));
      const normalized = normalizeTranslationToSource(item.text, rawText, true);
      return {
        id: item.id,
        source_text: item.text,
        context: item.context,
        dimension: item.dimension,
        expected_placeholders: item.expected_placeholders || null,
        expected_tags: item.expected_tags || null,
        raw_translation: rawText,
        normalized_translation: normalized,
        latency_ms: Date.now() - start,
        eval_count: res.eval_count || 0,
        error: null
      };
    } catch (err) {
      lastErr = err.message;
      if (attempt < MAX_STRING_RETRIES) await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  }

  return {
    id: item.id,
    source_text: item.text,
    context: item.context,
    dimension: item.dimension,
    raw_translation: null,
    normalized_translation: null,
    latency_ms: 0,
    eval_count: 0,
    error: lastErr || 'Failed'
  };
}

async function translateLanguageStrings(testStrings, targetTag, targetGemmaCode, instruction, model, concurrency, progressCb) {
  const results = new Array(testStrings.length);
  let currentIndex = 0;

  async function worker() {
    while (currentIndex < testStrings.length) {
      const idx = currentIndex++;
      const item = testStrings[idx];
      results[idx] = await translateSingleString(item, targetTag, targetGemmaCode, instruction, model, progressCb ? progressCb.onToken : null);
      if (progressCb && progressCb.onDone) progressCb.onDone();
    }
  }

  const pool = Array.from({ length: Math.min(concurrency, testStrings.length) }, () => worker());
  await Promise.all(pool);
  return results;
}

async function waitForOllamaReady(targetModel) {
  let warned = false;
  while (true) {
    const isOnline = await new Promise((resolve) => {
      const req = http.get({
        hostname: OLLAMA_HOST,
        port: OLLAMA_PORT,
        path: '/api/tags',
        timeout: 5000
      }, (res) => {
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => { req.destroy(); resolve(false); });
    });

    if (isOnline) {
      if (warned) {
        console.log(`\n${GREEN}Ollama GPU server at ${OLLAMA_HOST}:${OLLAMA_PORT} is back online! Resuming benchmark...${RESET}\n`);
      }
      return;
    }

    if (!warned) {
      console.log(`\n${YELLOW}[GPU OFFLINE / PAUSED] Remote Ollama server at http://${OLLAMA_HOST}:${OLLAMA_PORT} is unreachable.${RESET}`);
      console.log(`${YELLOW}Waiting for GPU host to wake or reconnect... (polling every 10s)${RESET}`);
      warned = true;
    }
    await new Promise(r => setTimeout(r, 10000));
  }
}

async function unloadOllamaVRAM() {
  await waitForOllamaReady();
  for (let attempt = 0; attempt < 5; attempt++) {
    const models = await new Promise((resolve) => {
      const req = http.get({ hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/ps', timeout: 5000 }, (res) => {
        let data = '';
        res.on('data', c => { data += c; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve(parsed.models || []);
          } catch {
            resolve([]);
          }
        });
      });
      req.on('error', () => resolve([]));
    });

    if (models.length === 0) return;

    for (const m of models) {
      console.log(`[VRAM Eviction] Unloading model: ${m.name}`);
      await new Promise(r => {
        const u = http.request({
          hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/generate', method: 'POST',
          headers: { 'Content-Type': 'application/json' }, timeout: 10000
        }, () => r());
        u.on('error', () => r());
        u.write(JSON.stringify({ model: m.name, keep_alive: 0 }));
        u.end();
      });
    }
    await new Promise(r => setTimeout(r, 1500));
  }
}

// Phase A: Steered Translations
async function runSteeredTranslations(modelCfg, candidateEntries, testStrings, force = false) {
  const modelSlug = modelCfg.slug;
  const outDir = path.join(BASE_TRANS_DIR, modelSlug);
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`\n${BOLD}${CYAN}=== Translating ${modelCfg.label} with Custom Steering Instructions ===${RESET}`);
  console.log(`Target Count:     ${candidateEntries.length}`);
  console.log(`Output Directory: ${outDir}\n`);

  for (let i = 0; i < candidateEntries.length; i++) {
    const entry = candidateEntries[i];
    const targetTag = entry.target_tag;
    const finalPath = path.join(outDir, `${targetTag}.json`);

    if (!force && fs.existsSync(finalPath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(finalPath, 'utf8'));
        if (existing.translations && existing.translations.length === testStrings.length) {
          console.log(`[${i + 1}/${candidateEntries.length}] ${targetTag} already completed (${existing.translations.length} strings). ${GRAY}[skip]${RESET}`);
          continue;
        }
      } catch {}
    }

    const langStart = Date.now();
    let completedStrings = 0;
    let liveTokens = 0;
    const tokenTimestamps = [];

    function onToken(c = 1) {
      liveTokens += c;
      tokenTimestamps.push(Date.now());
    }

    function render(isDone = false, err = null) {
      const elapsed = Math.max(0.1, (Date.now() - langStart) / 1000);
      if (isDone) {
        const speed = (liveTokens / elapsed).toFixed(1);
        process.stdout.write(`\r\x1b[K[${i + 1}/${candidateEntries.length}] Translating ${BOLD}${targetTag}${RESET}... ${GREEN}DONE${RESET} in ${elapsed.toFixed(1)}s (${liveTokens} tok, ${speed} tok/s)\n`);
        return;
      }
      if (err) {
        process.stdout.write(`\r\x1b[K[${i + 1}/${candidateEntries.length}] Translating ${BOLD}${targetTag}${RESET}... ${RED}FAILED: ${err}${RESET}\n`);
        return;
      }
      const now = Date.now();
      while (tokenTimestamps.length > 0 && tokenTimestamps[0] < now - 3000) tokenTimestamps.shift();
      const speed = (tokenTimestamps.length / Math.min(3.0, Math.max(0.5, elapsed))).toFixed(1);
      process.stdout.write(`\r\x1b[K[${i + 1}/${candidateEntries.length}] Translating ${BOLD}${targetTag}${RESET}... ${YELLOW}[${completedStrings}/${testStrings.length} | ${Math.round(elapsed)}s | ~${speed} tok/s]${RESET}`);
    }

    render();
    const ticker = setInterval(render, 300);

    try {
      const results = await translateLanguageStrings(
        testStrings,
        targetTag,
        entry.gemma_code,
        entry.instruction,
        modelCfg.id,
        modelCfg.concurrency,
        { onToken, onDone: () => completedStrings++ }
      );
      clearInterval(ticker);

      const hasErr = results.some(r => r.error !== null);
      if (hasErr) {
        render(false, 'Errors in string generation');
        continue;
      }

      const totalTokens = results.reduce((acc, r) => acc + r.eval_count, 0);
      const totalMs = Date.now() - langStart;

      const payload = {
        target_tag: targetTag,
        gemma_code: entry.gemma_code,
        instruction: entry.instruction,
        model: modelCfg.id,
        model_slug: modelSlug,
        timestamp: new Date().toISOString(),
        total_latency_ms: totalMs,
        total_tokens: totalTokens,
        tokens_per_second: parseFloat((totalTokens / (totalMs / 1000)).toFixed(1)),
        translations: results
      };

      const tmp = `${finalPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, finalPath);
      render(true);
    } catch (e) {
      clearInterval(ticker);
      render(false, e.message);
    }
  }
}

// Filter candidates to ONLY those where this specific model demonstrated bad performance in baseline
function getEligibleCandidates(modelCfg, allCandidateEntries) {
  const baselineDir = path.join(BASELINE_VERDICTS_DIR, modelCfg.slug);
  return allCandidateEntries.filter(entry => {
    const verdictFile = path.join(baselineDir, `${entry.target_tag}.json`);
    if (!fs.existsSync(verdictFile)) return true; // Evaluate if no baseline
    try {
      const v = JSON.parse(fs.readFileSync(verdictFile, 'utf8'));
      // Only steer if performance was bad: NOT_RECOMMENDED, ACCEPTABLE, or knockout triggered
      const isBad = v.tier === 'NOT_RECOMMENDED' || v.tier === 'ACCEPTABLE' || v.knockout_triggered;
      return isBad;
    } catch {
      return true;
    }
  });
}

// Generate comparative markdown report across evaluated models
function generateSteeredComparisonReport(candidateEntries) {
  let md = `# LocalizePipe: Complete Multi-Model Steering Optimization Matrix\n\n`;
  md += `**Evaluation Objective**: Empirically assess whether compact ($\le 65$ words) systemic language steering instructions elevate model performance across the mobile UI test corpus, and evaluate candidate models (**EuroLLM 22B**, **Hunyuan MT2 30B MoE**) against the established fleet (**TranslateGemma 12B/27B**, **Index-Translate 9B/35B**).\n\n`;
  md += `**Generated**: ${new Date().toLocaleString()}\n`;
  md += `**Evaluated Targets**: ${candidateEntries.length} candidate languages\n\n`;

  // Collect data
  const data = [];
  let duoParityCount = 0;
  let flagshipExclusiveCount = 0;
  let totalEvaluatedWithVerdicts = 0;

  const winCounts = {
    '12b': 0,
    '9b': 0,
    'eu22b': 0,
    '27b': 0,
    'hy30b': 0,
    '35b': 0,
    'tie': 0
  };

  const euTargets = new Set(['hu', 'fi', 'et', 'lv', 'sk', 'sl', 'bg', 'be', 'sr-Cyrl', 'sr-ME', 'cnr-Latn', 'cnr-Cyrl', 'gl', 'co', 'nn', 'af', 'eo']);

  let hyWinOrTieCount = 0;
  let hyEvaluatedCount = 0;
  const hyScores = [];
  const tg27Scores = [];
  const it35Scores = [];

  const euInDomainScores = [];
  const eu12InDomainScores = [];
  const eu27InDomainScores = [];
  const euOutDomainScores = [];

  for (const entry of candidateEntries) {
    const tag = entry.target_tag;
    const name = entry.name;
    const scores = {};
    const tiers = {};

    for (const m of MODELS) {
      const vPath = path.join(BASE_VERDICTS_DIR, m.slug, `${tag}.json`);
      if (fs.existsSync(vPath)) {
        try {
          const v = JSON.parse(fs.readFileSync(vPath, 'utf8'));
          scores[m.slug] = v.overall_score;
          tiers[m.slug] = v.tier;
        } catch {
          scores[m.slug] = null;
          tiers[m.slug] = 'ERR';
        }
      } else {
        scores[m.slug] = null;
        tiers[m.slug] = 'PENDING';
      }
    }

    const s12 = scores['translategemma-12b'];
    const s9 = scores['index-translate-9b'];
    const seu = scores['translate-eu22b'];
    const s27 = scores['translategemma-27b'];
    const shy = scores['translate-hy30b'];
    const s35 = scores['index-translate-35b'];

    const validDuo = [s12, s9].filter(s => typeof s === 'number');
    const validHeavy = [s27, s35].filter(s => typeof s === 'number');

    const bestDuo = validDuo.length > 0 ? Math.max(...validDuo) : null;
    const bestHeavy = validHeavy.length > 0 ? Math.max(...validHeavy) : null;

    let delta = null;
    let parityStatus = 'Pending';
    let routing = 'Pending';

    if (bestDuo !== null && bestHeavy !== null) {
      totalEvaluatedWithVerdicts++;
      delta = bestDuo - bestHeavy;
      if (delta >= -0.5) {
        duoParityCount++;
        parityStatus = '🟢 **PARITY**';
        routing = (s9 && (!s12 || s9 >= s12)) ? '`index-translate:9b`' : '`translategemma:12b`';
      } else {
        flagshipExclusiveCount++;
        parityStatus = '🔴 **FLAGSHIP NEEDED**';
        routing = (s35 && (!s27 || s35 >= s27)) ? '`index-translate:35b`' : '`translategemma:27b`';
      }
    }

    // Win counts across evaluated models
    const validModelScores = [
      { id: '12b', s: s12 },
      { id: '9b', s: s9 },
      { id: 'eu22b', s: seu },
      { id: '27b', s: s27 },
      { id: 'hy30b', s: shy },
      { id: '35b', s: s35 }
    ].filter(m => typeof m.s === 'number');

    if (validModelScores.length > 0) {
      const maxScore = Math.max(...validModelScores.map(m => m.s));
      const winners = validModelScores.filter(m => m.s === maxScore);
      if (winners.length === 1) winCounts[winners[0].id]++;
      else winCounts['tie']++;
    }

    // Pre-Phase B Gate Stats for HY30B vs Flagships
    if (typeof shy === 'number') {
      hyEvaluatedCount++;
      hyScores.push(shy);
      if (typeof s27 === 'number') tg27Scores.push(s27);
      if (typeof s35 === 'number') it35Scores.push(s35);

      const bestFlagship = Math.max(s27 ?? -1, s35 ?? -1);
      if (bestFlagship > 0 && shy >= bestFlagship - 0.2) {
        hyWinOrTieCount++;
      }
    }

    // Pre-Phase B Gate Stats for EU22B Domain Partitioning
    if (typeof seu === 'number') {
      if (euTargets.has(tag)) {
        euInDomainScores.push(seu);
        if (typeof s12 === 'number') eu12InDomainScores.push(s12);
        if (typeof s27 === 'number') eu27InDomainScores.push(s27);
      } else {
        euOutDomainScores.push(seu);
      }
    }

    data.push({
      tag,
      name,
      s12,
      t12: tiers['translategemma-12b'],
      s9,
      t9: tiers['index-translate-9b'],
      seu,
      teu: tiers['translate-eu22b'],
      s27,
      t27: tiers['translategemma-27b'],
      shy,
      thy: tiers['translate-hy30b'],
      s35,
      t35: tiers['index-translate-35b'],
      bestDuo,
      bestHeavy,
      delta,
      parityStatus,
      routing
    });
  }

  const parityPct = totalEvaluatedWithVerdicts > 0
    ? ((duoParityCount / totalEvaluatedWithVerdicts) * 100).toFixed(1)
    : '0.0';

  md += `## 1. Executive Summary & Fleet Metrics\n\n`;
  md += `- **Lightweight Duo Parity Ratio**: **${parityPct}%** (${duoParityCount}/${totalEvaluatedWithVerdicts} languages where $\\max(12\\text{B}, 9\\text{B}) \\ge \\max(27\\text{B}, 35\\text{B}) - 0.5$)\n`;
  md += `- **Flagship Exclusives**: **${flagshipExclusiveCount}** languages strictly require $27\\text{B}$ or $35\\text{B}$\n`;
  md += `- **Fleet Win Distribution**: \n`;
  md += `  * TranslateGemma 12B: ${winCounts['12b']} wins\n`;
  md += `  * Index-Translate 9B: ${winCounts['9b']} wins\n`;
  md += `  * EuroLLM 22B: ${winCounts['eu22b']} wins\n`;
  md += `  * TranslateGemma 27B: ${winCounts['27b']} wins\n`;
  md += `  * Hunyuan MT2 30B MoE: ${winCounts['hy30b']} wins\n`;
  md += `  * Index-Translate 35B: ${winCounts['35b']} wins\n`;
  md += `  * Statistical Ties: ${winCounts['tie']}\n\n`;

  // Pre-Phase B Gate Metrics
  if (hyEvaluatedCount > 0 || euInDomainScores.length > 0) {
    md += `## 2. Pre-Phase B Candidate Selection Gate Analysis\n\n`;

    if (hyEvaluatedCount > 0) {
      const avgHy = (hyScores.reduce((a, b) => a + b, 0) / hyScores.length).toFixed(2);
      const avg27 = tg27Scores.length > 0 ? (tg27Scores.reduce((a, b) => a + b, 0) / tg27Scores.length).toFixed(2) : 'N/A';
      const avg35 = it35Scores.length > 0 ? (it35Scores.reduce((a, b) => a + b, 0) / it35Scores.length).toFixed(2) : 'N/A';
      const hyParityPct = ((hyWinOrTieCount / hyEvaluatedCount) * 100).toFixed(1);
      const hyGateKeep = parseFloat(avgHy) >= 7.75 || parseFloat(hyParityPct) >= 40.0;

      md += `### 2.1. Hunyuan MT2 30B MoE (\`translate-hy30b:latest\`)\n\n`;
      md += `- **Suite Average Score**: **${avgHy}** (vs TG 27B: **${avg27}** | Index 35B: **${avg35}**)\n`;
      md += `- **Pairwise Parity/Win Ratio**: **${hyParityPct}%** (${hyWinOrTieCount}/${hyEvaluatedCount} languages where HY30B $\\ge$ Best Flagship $- 0.2$)\n`;
      md += `- **Empirical Selection Gate Verdict**: ${hyGateKeep ? '🟢 **KEEP (MoE Flagship Parity / Superiority Earned)**' : '🔴 **DROP (Below Flagship Parity Gate)**'}\n\n`;
    }

    if (euInDomainScores.length > 0) {
      const avgEuIn = (euInDomainScores.reduce((a, b) => a + b, 0) / euInDomainScores.length).toFixed(2);
      const avg12In = eu12InDomainScores.length > 0 ? (eu12InDomainScores.reduce((a, b) => a + b, 0) / eu12InDomainScores.length).toFixed(2) : 'N/A';
      const avg27In = eu27InDomainScores.length > 0 ? (eu27InDomainScores.reduce((a, b) => a + b, 0) / eu27InDomainScores.length).toFixed(2) : 'N/A';
      const avgEuOut = euOutDomainScores.length > 0 ? (euOutDomainScores.reduce((a, b) => a + b, 0) / euOutDomainScores.length).toFixed(2) : 'N/A';
      const euGateKeep = parseFloat(avgEuIn) >= parseFloat(avg12In);

      md += `### 2.2. EuroLLM 22B (\`translate-eu22b:latest\`)\n\n`;
      md += `- **EU In-Domain Average (17 targets)**: **${avgEuIn}** (vs TG 12B: **${avg12In}** | TG 27B: **${avg27In}**)\n`;
      md += `- **Non-EU Out-of-Domain Average (${euOutDomainScores.length} targets)**: **${avgEuOut}** (Segregated from gate decision)\n`;
      md += `- **Empirical Selection Gate Verdict**: ${euGateKeep ? '🟢 **KEEP (European Domain Parity / Superiority Earned)**' : '🔴 **DROP (Below 12B Midweight Baseline in EU Domain)**'}\n\n`;
    }
  }

  md += `## 3. Fleet Head-to-Head Comparative Matrix\n\n`;
  md += `| Target | Language | 12B | 9B | EU 22B | 27B | HY 30B | 35B | Best Duo | Heavy Ceiling | Parity Status |\n`;
  md += `| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n`;

  for (const row of data) {
    const s12Str = row.s12 !== null ? `${row.s12.toFixed(1)}` : '-';
    const s9Str = row.s9 !== null ? `${row.s9.toFixed(1)}` : '-';
    const seuStr = row.seu !== null ? `${row.seu.toFixed(1)}` : '-';
    const s27Str = row.s27 !== null ? `${row.s27.toFixed(1)}` : '-';
    const shyStr = row.shy !== null ? `${row.shy.toFixed(1)}` : '-';
    const s35Str = row.s35 !== null ? `${row.s35.toFixed(1)}` : '-';
    const duoStr = row.bestDuo !== null ? row.bestDuo.toFixed(1) : '-';
    const heavyStr = row.bestHeavy !== null ? row.bestHeavy.toFixed(1) : '-';

    md += `| \`${row.tag}\` | ${row.name} | ${s12Str} | ${s9Str} | ${seuStr} | ${s27Str} | ${shyStr} | ${s35Str} | ${duoStr} | ${heavyStr} | ${row.parityStatus} |\n`;
  }
  md += '\n';

  // Per-model baseline comparison tables
  md += `## 4. Individual Model Performance (Baseline vs Steered)\n\n`;
  for (let idx = 0; idx < MODELS.length; idx++) {
    const model = MODELS[idx];
    md += `### 4.${idx + 1}. ${model.label}\n\n`;
    md += `| Target | Language | Baseline Tier | Base Score | Steered Tier | Steered Score | $\\Delta$ Score | Verdict |\n`;
    md += `| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |\n`;

    const baseDir = path.join(BASELINE_VERDICTS_DIR, model.slug);
    const steerDir = path.join(BASE_VERDICTS_DIR, model.slug);

    for (const entry of candidateEntries) {
      const tag = entry.target_tag;
      const name = entry.name;
      const baseFile = path.join(baseDir, `${tag}.json`);
      const steerFile = path.join(steerDir, `${tag}.json`);

      const b = fs.existsSync(baseFile) ? JSON.parse(fs.readFileSync(baseFile, 'utf8')) : null;
      const s = fs.existsSync(steerFile) ? JSON.parse(fs.readFileSync(steerFile, 'utf8')) : null;

      const bTier = b ? b.tier : 'N/A';
      const bScore = b ? b.overall_score.toFixed(2) : '-';
      const sTier = s ? s.tier : 'PENDING';
      const sScore = s ? s.overall_score.toFixed(2) : '-';
      const delta = (b && s) ? (s.overall_score - b.overall_score).toFixed(2) : '-';
      const deltaStr = (parseFloat(delta) > 0 ? `+${delta}` : delta);

      let verdict = 'Pending';
      if (b && s) {
        if (s.overall_score > b.overall_score + 1.0) verdict = '🟢 **IMPROVED**';
        else if (s.overall_score < b.overall_score - 1.0) verdict = '🔴 **REGRESSED**';
        else verdict = '⚪ **UNCHANGED**';
      } else if (s) {
        verdict = `**${s.tier}**`;
      }

      md += `| \`${tag}\` | ${name} | ${bTier} | ${bScore} | ${sTier} | ${sScore} | ${deltaStr} | ${verdict} |\n`;
    }
    md += '\n';
  }

  if (fs.existsSync(REPORT_PATH)) {
    try {
      const existing = fs.readFileSync(REPORT_PATH, 'utf8');
      if (existing.includes('## 5. Stage 4:')) {
        const sec4 = existing.slice(existing.indexOf('## 5. Stage 4:'));
        md += '\n' + sec4;
      }
    } catch {}
  }

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, md, 'utf8');
  console.log(`\n${GREEN}Saved Steered Comparison Report to: ${REPORT_PATH}${RESET}\n`);
}

function maybeSpawnVisibleWindow(args) {
  if (args.includes('--window') && !args.includes('--child-window') && process.platform === 'win32') {
    const winTitle = 'LocalizePipe: Fleet Steering & Quality Benchmark';
    const scriptPath = path.resolve(__filename);
    const passArgs = args.filter(a => a !== '--window');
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

async function main() {
  const args = process.argv.slice(2);
  maybeSpawnVisibleWindow(args);

  let stageFilter = null;
  let modelFilter = null;
  let modelsFilter = null;
  let targetFilter = null;
  let targetsFilter = null;
  let force = false;

  for (const arg of args) {
    if (arg.startsWith('--stage=')) stageFilter = arg.split('=')[1].toLowerCase();
    else if (arg.startsWith('--model=')) modelFilter = arg.split('=')[1].toLowerCase();
    else if (arg.startsWith('--models=')) modelsFilter = arg.split('=')[1].split(',').map(s => s.trim().toLowerCase());
    else if (arg.startsWith('--target=')) targetFilter = arg.split('=')[1];
    else if (arg.startsWith('--targets=')) targetsFilter = arg.split('=')[1].split(',').map(s => s.trim().toLowerCase());
    else if (arg === '--force') force = true;
  }

  console.log(`${BOLD}${CYAN}========================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}    LocalizePipe: Fleet Quality & Steering Benchmark Runner                             ${RESET}`);
  console.log(`${BOLD}${CYAN}========================================================================================${RESET}\n`);

  if (!fs.existsSync(INSTRUCTIONS_PATH)) {
    console.error(`${RED}Missing instructions file: ${INSTRUCTIONS_PATH}${RESET}`);
    process.exit(1);
  }
  const instructionsMap = JSON.parse(fs.readFileSync(INSTRUCTIONS_PATH, 'utf8'));
  let candidateEntries = Object.values(instructionsMap);

  if (targetsFilter && targetsFilter.length > 0) {
    candidateEntries = candidateEntries.filter(c => targetsFilter.includes(c.target_tag.toLowerCase()));
  } else if (targetFilter) {
    candidateEntries = candidateEntries.filter(c => c.target_tag.toLowerCase() === targetFilter.toLowerCase());
  }

  if (!fs.existsSync(DATASET_PATH)) {
    console.error(`${RED}Missing dataset file: ${DATASET_PATH}${RESET}`);
    process.exit(1);
  }
  const testStrings = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));

  let modelsToRun = MODELS;
  if (modelsFilter && modelsFilter.length > 0) {
    modelsToRun = MODELS.filter(m => 
      modelsFilter.some(f => m.id.toLowerCase().includes(f) || m.slug.toLowerCase().includes(f))
    );
  } else if (modelFilter) {
    const filters = modelFilter.split(',').map(s => s.trim().toLowerCase());
    modelsToRun = MODELS.filter(m => 
      filters.some(f => m.id.toLowerCase().includes(f) || m.slug.toLowerCase().includes(f))
    );
  }

  const runTranslations = !stageFilter || stageFilter === 'translate' || stageFilter === 'translations' || stageFilter === '1';
  const runReviews = !stageFilter || stageFilter === 'review' || stageFilter === 'reviews' || stageFilter === '2';
  const runReport = !stageFilter || stageFilter === 'report' || stageFilter === '3';

  // Stage 1: Sequential GPU Translations
  if (runTranslations) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 1: SEQUENTIAL GPU TRANSLATION EXECUTION <<<${RESET}\n`);
    for (const model of modelsToRun) {
      console.log(`\n${BOLD}${CYAN}Preparing GPU run for ${model.label} (${candidateEntries.length} targets)...${RESET}`);
      await unloadOllamaVRAM();
      await runSteeredTranslations(model, candidateEntries, testStrings, force);
      await unloadOllamaVRAM();
    }
  }

  // Stage 2: Parallel Subagent Reviews
  if (runReviews) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 2: PARALLEL SUBAGENT REVIEW FANOUT <<<${RESET}\n`);
    const scriptPath = path.join(__dirname, 'run_subagent_reviews.js');
    const allTags = candidateEntries.map(e => e.target_tag);

    for (const model of modelsToRun) {
      console.log(`\n${BOLD}${YELLOW}>>> Running Gemini Audits for ${model.label} (${allTags.length} targets) <<<${RESET}`);
      const reviewArgs = [
        scriptPath,
        `--eval-model=${model.id}`,
        `--targets=${allTags.join(',')}`,
        `--trans-dir=${BASE_TRANS_DIR}`,
        `--verdicts-dir=${BASE_VERDICTS_DIR}`,
        `--concurrency=3`
      ];
      if (force) reviewArgs.push('--force');
      spawnSync(process.execPath, reviewArgs, { stdio: 'inherit' });
    }
  }

  // Stage 3: Report Synthesis
  if (runReport) {
    console.log(`\n${BOLD}${MAGENTA}>>> STAGE 3: FOUR-WAY COMPARATIVE SYNTHESIS <<<${RESET}\n`);
    const allEntries = Object.values(instructionsMap);
    generateSteeredComparisonReport(allEntries);
  }

  process.exit(0);
}

if (require.main === module) {
  main().catch(async (e) => {
    console.error(`${RED}Fatal error: ${e.message}${RESET}`);
    await unloadOllamaVRAM();
    process.exit(1);
  });
}

module.exports = {
  buildSteeredPrompt,
  stripThink,
  normalizeTranslationToSource,
  MODELS
};
