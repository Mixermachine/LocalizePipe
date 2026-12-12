const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT_DIR = path.resolve(__dirname, '..');
// Data lives in the visible eval/ directory at the repo root, not in scratch.
const dataPath = (...parts) => path.join(ROOT_DIR, '..', 'eval', ...parts);
const DATASET_PATH = dataPath('dataset/mobile_ui_strings_44.json');

const OLLAMA_HOST = '192.168.178.41';
const OLLAMA_PORT = 11434;

// 13 key evaluation strings testing all critical UI dimensions
const TEST_STRING_IDS = [
  'btn_save',
  'nav_close_verb',
  'label_close_adj',
  'fmt_percent_progress',
  'fmt_icu_items',
  'dialog_delete_account',
  'dialog_permission_location',
  'paywall_subscription_pricing',
  'legal_terms_html',
  'markup_inline_link',
  'fmt_currency_range',
  'account_delete_xliff_fmt',
  'dialog_sync_conflict_long'
];

const CANDIDATE_MODELS = [
  { id: 'translate-hy7b:latest', name: 'Hunyuan MT2 7B', size: '4.6 GB' },
  { id: 'translate-eu22b:latest', name: 'EuroLLM 22B', size: '13.7 GB' },
  { id: 'translate-hy30b:latest', name: 'Hunyuan MT2 30B MoE', size: '18.2 GB' },
  { id: 'translategemma:12b', name: 'TranslateGemma 12B (Reference)', size: '8.1 GB' }
];

function buildPrompt(modelId, text, context) {
  let sys = `You are a professional mobile application localization engine.\n`;
  sys += `Translate from English to German (de).\n`;
  sys += `Return only the translated German text with zero commentary, preamble, or explanation.\n`;
  sys += `Preserve all format specifiers (%s, %d, %1$s, %.2f, %d%%) as exact ASCII sequences. When preceded by currency ($%s, $%.2f) or in double percent (%d%%), keep all characters intact.\n`;
  sys += `Preserve all HTML/XML/XLIFF markup tags (<b>, </b>, <a href="...">, </a>, <xliff:g id="...">, </xliff:g>) and attributes exactly. Every opened tag must be completely closed.\n`;
  sys += `In ICU message patterns, preserve syntax keywords (#, count, plural, one, other) in ASCII.\n`;
  if (context) {
    sys += `Use additional context to disambiguate polysemous English words (e.g., translate 'Close' as spatial proximity/nearness when modifying location, and as modal dismissal/exit when on action buttons). Never echo the context.\nAdditional context: ${context}\n`;
  }
  sys += `Language-specific instructions: Use standard German mobile UI terminology. Use concise infinitive or imperative (e.g. Speichern, Schließen) for action buttons and formal 'Sie' address where applicable.\n`;

  if (modelId.includes('eu22b') || modelId.includes('index')) {
    return `<|im_start|>system\n${sys.trim()}<|im_end|>\n<|im_start|>user\nText: ${text}<|im_end|>\n<|im_start|>assistant\n`;
  }

  return `${sys.trim()}\n\nText: ${text}`;
}

function queryOllama(model, prompt) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      model: model,
      prompt: prompt,
      stream: false,
      options: {
        temperature: 0.0,
        num_predict: 256,
        num_ctx: 2048,
        stop: ["<|im_end|>", "<|im_start|>", "<｜hy_place▁holder▁no▁3｜>"]
      }
    });

    const req = http.request({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/generate',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
      timeout: 90000
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP ${res.statusCode}: ${d}`));
        }
        try {
          resolve(JSON.parse(d));
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timed out'));
    });

    req.write(postData);
    req.end();
  });
}

function unloadModel(model) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({ model: model, keep_alive: 0 });
    const req = http.request({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/generate',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) }
    }, res => {
      res.on('data', () => {});
      res.on('end', resolve);
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function checkEmptyVRAM() {
  return new Promise(resolve => {
    http.get({ hostname: OLLAMA_HOST, port: OLLAMA_PORT, path: '/api/ps' }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try {
          const j = JSON.parse(d);
          resolve((j.models || []).length === 0);
        } catch {
          resolve(false);
        }
      });
    }).on('error', () => resolve(false));
  });
}

function stripPreamble(raw) {
  let s = (raw || '').trim();
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/think>/gi, '');
  s = s.replace(/^Text:\s*/i, '');
  s = s.replace(/^Translation:\s*/i, '');
  s = s.replace(/^German:\s*/i, '');
  s = s.replace(/^Deutsch:\s*/i, '');
  s = s.replace(/^[“”"']+|[“”"']+$/g, '').trim();
  return s;
}

// Deterministic Pre-Check on output
function evaluateOutput(item, raw) {
  const issues = [];
  const norm = stripPreamble(raw);

  // Tags
  if (item.expected_tags) {
    for (const tag of item.expected_tags) {
      if (!norm.includes(tag)) issues.push(`Missing tag: ${tag}`);
    }
  }

  // Format specifiers
  if (item.expected_placeholders) {
    for (const ph of item.expected_placeholders) {
      if (!norm.includes(ph)) {
        if (ph === '%s' && /\$s\b/i.test(norm)) {
          issues.push(`Currency fusion: '$s' instead of '$%s'`);
        } else {
          issues.push(`Missing placeholder: ${ph}`);
        }
      }
    }
  }

  // Spaced percentage
  if (/%\s+[sdfv%]/i.test(norm)) issues.push('Spaced specifier (% d or % %)');

  // Homograph check on String 8 (label_close_adj)
  let homographResult = 'N/A';
  if (item.id === 'label_close_adj') {
    // String 8 is "Close" (spatial nearness)
    if (/nah|in der nähe|nahe|blízko|near/i.test(norm)) {
      homographResult = 'PASS (Translated as proximity: "' + norm + '")';
    } else if (/schließen|beenden|abbrechen/i.test(norm)) {
      homographResult = 'FAIL (Translated as modal exit: "' + norm + '")';
      issues.push('Homograph failure: Translated as modal exit instead of proximity');
    }
  }

  return { norm, issues, homographResult };
}

async function run() {
  const corpus = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
  const testItems = corpus.filter(item => TEST_STRING_IDS.includes(item.id));

  console.log(`Starting German (de) evaluation across ${CANDIDATE_MODELS.length} models (${testItems.length} strings each)...\n`);

  const report = {};

  for (const model of CANDIDATE_MODELS) {
    console.log(`========================================================`);
    console.log(`Evaluating: ${model.name} (${model.id}) [${model.size}]`);
    console.log(`========================================================`);

    const modelResults = [];
    let totalDurationMs = 0;
    let totalTokens = 0;

    for (let i = 0; i < testItems.length; i++) {
      const item = testItems[i];
      const prompt = buildPrompt(model.id, item.text, item.context);

      const start = Date.now();
      let res = null;
      try {
        res = await queryOllama(model.id, prompt);
      } catch (e) {
        console.error(`Error translating item ${item.id}:`, e.message);
        res = { response: `[ERROR: ${e.message}]`, eval_count: 0, eval_duration: 0 };
      }

      const elapsed = Date.now() - start;
      const evalTokens = res.eval_count || 0;
      totalTokens += evalTokens;
      totalDurationMs += elapsed;

      const evalData = evaluateOutput(item, res.response);

      console.log(`[${i + 1}/${testItems.length}] ID ${item.id} (${item.dimension}):`);
      console.log(`   Source: "${item.text}"`);
      console.log(`   Output: "${evalData.norm}"`);
      if (evalData.issues.length > 0) {
        console.log(`   \x1b[31mDefects: ${evalData.issues.join('; ')}\x1b[0m`);
      } else {
        console.log(`   \x1b[32mClean: 100% token/tag integrity\x1b[0m`);
      }
      if (evalData.homographResult !== 'N/A') {
        console.log(`   Homograph Check: ${evalData.homographResult}`);
      }

      modelResults.push({
        id: item.id,
        source: item.text,
        output: evalData.norm,
        issues: evalData.issues,
        tokens: evalTokens,
        latency_ms: elapsed
      });
    }

    const tps = totalTokens > 0 ? (totalTokens / (totalDurationMs / 1000)).toFixed(1) : '0';
    const cleanCount = modelResults.filter(r => r.issues.length === 0).length;

    report[model.id] = {
      model: model,
      tokens_per_sec: tps,
      total_tokens: totalTokens,
      avg_latency_ms: Math.round(totalDurationMs / testItems.length),
      clean_ratio: `${cleanCount}/${testItems.length} (${Math.round((cleanCount / testItems.length) * 100)}%)`,
      results: modelResults
    };

    console.log(`\nUnloading ${model.id} from VRAM...`);
    await unloadModel(model.id);
    let empty = await checkEmptyVRAM();
    while (!empty) {
      await new Promise(r => setTimeout(r, 1000));
      empty = await checkEmptyVRAM();
    }
    console.log(`VRAM is empty. Ready for next model.\n`);
  }

  // Save report
  const outPath = dataPath('reports/new_models_german_comparison.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`Saved evaluation report to: ${outPath}`);
}

run().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
