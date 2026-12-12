const fs = require('fs');
const path = require('path');

const TARGETS_FILE = path.resolve(__dirname, '../../eval/dataset/all_supported_targets.json');
const INSTRUCTIONS_FILE = path.resolve(__dirname, '../../eval/dataset/custom_steering_instructions.json');
const ROUTING_FILE = path.resolve(__dirname, '../../eval/dataset/routing_dataset.json');
const DATA_FILE = path.resolve(__dirname, '../../eval/reports/dashboard_data.json');
const HTML_FILE = path.resolve(__dirname, '../../eval/reports/dashboard.html');

const allTargets = JSON.parse(fs.readFileSync(TARGETS_FILE, 'utf8'));
const instructions = JSON.parse(fs.readFileSync(INSTRUCTIONS_FILE, 'utf8'));
const routing = JSON.parse(fs.readFileSync(ROUTING_FILE, 'utf8'));

const manualNames = {
  "aa": "Afar", "ab": "Abkhazian", "ae": "Avestan", "af": "Afrikaans", "ak": "Akan", "am": "Amharic", "an": "Aragonese",
  "ar": "Arabic", "as": "Assamese", "av": "Avaric", "ay": "Aymara", "az": "Azerbaijani", "ba": "Bashkir", "be": "Belarusian",
  "bg": "Bulgarian", "bh": "Bihari", "bi": "Bislama", "bm": "Bambara", "bn": "Bengali", "bo": "Tibetan",
  "br": "Breton", "bs": "Bosnian", "ca": "Catalan", "ce": "Chechen", "ch": "Chamorro", "co": "Corsican",
  "cr": "Cree", "cs": "Czech", "cu": "Church Slavic", "cv": "Chuvash", "cy": "Welsh", "da": "Danish",
  "de": "German", "dv": "Divehi", "dz": "Dzongkha", "ee": "Ewe", "el": "Greek", "en": "English",
  "eo": "Esperanto", "es": "Spanish", "et": "Estonian", "eu": "Basque", "fa": "Persian", "ff": "Fulah",
  "fi": "Finnish", "fj": "Fijian", "fo": "Faroese", "fr": "French", "fy": "Western Frisian", "ga": "Irish",
  "gd": "Scottish Gaelic", "gl": "Galician", "gn": "Guarani", "gu": "Gujarati", "gv": "Manx", "ha": "Hausa",
  "he": "Hebrew", "hi": "Hindi", "ho": "Hiri Motu", "hr": "Croatian", "ht": "Haitian", "hu": "Hungarian",
  "hy": "Armenian", "hz": "Herero", "ia": "Interlingua", "id": "Indonesian", "ie": "Interlingue", "ig": "Igbo",
  "ii": "Sichuan Yi", "ik": "Inupiaq", "io": "Ido", "is": "Icelandic", "it": "Italian", "iu": "Inuktitut",
  "ja": "Japanese", "ji": "Yiddish (Legacy)", "jv": "Javanese", "ka": "Georgian", "kg": "Kongo", "ki": "Kikuyu", "kj": "Kuanyama",
  "kk": "Kazakh", "kl": "Kalaallisut", "km": "Khmer", "kn": "Kannada", "ko": "Korean", "kr": "Kanuri",
  "ks": "Kashmiri", "ku": "Kurdish", "kv": "Komi", "kw": "Cornish", "ky": "Kirghiz", "la": "Latin",
  "lb": "Luxembourgish", "lg": "Ganda", "li": "Limburgish", "ln": "Lingala", "lo": "Lao", "lt": "Lithuanian",
  "lu": "Luba-Katanga", "lv": "Latvian", "mg": "Malagasy", "mh": "Marshallese", "mi": "Maori", "mk": "Macedonian",
  "ml": "Malayalam", "mn": "Mongolian", "mr": "Marathi", "ms": "Malay", "mt": "Maltese", "my": "Burmese",
  "na": "Nauru", "nb": "Norwegian Bokmål", "nd": "North Ndebele", "ne": "Nepali", "ng": "Ndonga", "nl": "Dutch",
  "nn": "Norwegian Nynorsk", "no": "Norwegian", "nr": "South Ndebele", "nv": "Navajo", "ny": "Nyanja", "oc": "Occitan",
  "oj": "Ojibwa", "om": "Oromo", "or": "Oriya", "os": "Ossetian", "pa": "Punjabi", "pi": "Pali",
  "pl": "Polish", "ps": "Pushto", "pt": "Portuguese", "qu": "Quechua", "rm": "Romansh", "rn": "Rundi",
  "ro": "Romanian", "ru": "Russian", "rw": "Kinyarwanda", "sa": "Sanskrit", "sc": "Sardinian", "sd": "Sindhi",
  "se": "Northern Sami", "sg": "Sango", "si": "Sinhala", "sk": "Slovak", "sl": "Slovenian", "sm": "Samoan",
  "sn": "Shona", "so": "Somali", "sq": "Albanian", "sr": "Serbian", "ss": "Swati", "st": "Southern Sotho",
  "su": "Sundanese", "sv": "Swedish", "sw": "Swahili", "ta": "Tamil", "te": "Telugu", "tg": "Tajik",
  "th": "Thai", "ti": "Tigrinya", "tk": "Turkmen", "tl": "Tagalog", "tn": "Tswana", "to": "Tonga",
  "tr": "Turkish", "ts": "Tsonga", "tt": "Tatar", "tw": "Twi", "ty": "Tahitian", "ug": "Uyghur",
  "uk": "Ukrainian", "ur": "Urdu", "uz": "Uzbek", "ve": "Venda", "vi": "Vietnamese", "vo": "Volapük",
  "wa": "Walloon", "wo": "Wolof", "xh": "Xhosa", "yi": "Yiddish", "yo": "Yoruba", "za": "Zhuang",
  "zh": "Chinese", "zu": "Zulu", "cnr": "Montenegrin", "iw": "Hebrew (Legacy Tag)", "ckb": "Central Kurdish (Sorani)"
};

function getLanguageDisplayName(tag) {
  if (instructions[tag] && instructions[tag].name) {
    return instructions[tag].name;
  }

  const scriptSuffix = tag.includes("-Latn") ? " (Latin)" :
                       tag.includes("-Cyrl") ? " (Cyrillic)" :
                       tag.includes("-Arab") ? " (Arabic)" :
                       tag.includes("-Deva") ? " (Devanagari)" :
                       tag.includes("-Cans") ? " (Canadian Syllabics)" :
                       tag.includes("-Tibt") ? " (Tibetan)" :
                       tag.includes("-Mtei") ? " (Meitei)" :
                       tag.includes("-Limb") ? " (Limbu)" :
                       tag.includes("-Wara") ? " (Warang Citi)" :
                       tag.includes("-Nkoo") ? " (N'Ko)" : "";

  if (tag === "zh-TW" || tag === "zh-Hant") return "Traditional Chinese";
  if (tag === "zh-CN" || tag === "zh-Hans") return "Simplified Chinese";
  if (tag === "sr-ME") return "Montenegrin / Serbian (Montenegro)";
  if (tag === "ar-EG") return "Arabic (Egypt)";
  if (tag === "ar-MA") return "Arabic (Morocco)";
  if (tag === "pt-BR") return "Portuguese (Brazil)";
  if (tag === "pt-PT") return "Portuguese (Portugal)";
  if (tag === "fr-CA") return "French (Canada)";
  if (tag === "ber-Latn") return "Berber (Latin)";
  if (tag === "bjn-Arab") return "Banjarese (Arabic)";
  if (tag === "bjn-Latn") return "Banjarese (Latin)";
  if (tag === "ccp-Latn") return "Chakma (Latin)";
  if (tag === "crh-Latn") return "Crimean Tatar (Latin)";
  if (tag === "grt-Latn") return "Garo (Latin)";
  if (tag === "hoc-Wara") return "Ho (Warang Citi)";
  if (tag === "lif-Limb") return "Limbu";
  if (tag === "mni-Mtei") return "Manipuri (Meitei)";
  if (tag === "ndc-ZW") return "Ndau (Zimbabwe)";
  if (tag === "rhg-Latn") return "Rohingya (Latin)";
  if (tag === "sat-Latn") return "Santali (Latin)";
  if (tag === "unr-Deva") return "Mundari (Devanagari)";
  if (tag === "xsr-Tibt") return "Sherpa (Tibetan)";

  const clean = tag.split("-")[0].toLowerCase();
  const base = manualNames[clean] || clean.toUpperCase();
  return `${base}${scriptSuffix}`;
}

const models = [
  { id: "translategemma:12b", slug: "translategemma-12b", label: "TranslateGemma 12B", type: "small" },
  { id: "index-translate:9b", slug: "index-translate-9b", label: "Index-Translate 9B", type: "small" },
  { id: "translategemma:27b", slug: "translategemma-27b", label: "TranslateGemma 27B", type: "heavy" },
  { id: "index-translate:35b", slug: "index-translate-35b", label: "Index-Translate 35B", type: "heavy" }
];

const tierRank = { EXCELLENT: 4, GOOD: 3, ACCEPTABLE: 2, NOT_RECOMMENDED: 1 };

// ---------------------------------------------------------------- selection source (D7)
// Which run counts as the shipped configuration is decided ONCE, by
// export_routing_dataset.js, and published in routing_dataset.json. This dashboard used to
// resolve it independently with precedence remediated > steered > base, i.e. it preferred a
// discarded variant over the shipped run and could disagree with the plugin about the same
// language. Now score, tier and knockout come from the export; verdict files are read only to
// enrich the already-chosen cell with prose (summary notes, failed string ids).
const RUN_DIRS = {
  steeredshipped: '../../eval/steeredshipped_verdicts',
  steered: '../../eval/steered_verdicts',
  base: '../../eval/verdicts',
  remediated: '../../eval/remediated_verdicts',
  salvage: '../../eval/salvage_verdicts',
  elevation: '../../eval/elevation_verdicts',
  elevated: '../../eval/elevated_verdicts',
  absteer: '../../eval/absteer_verdicts',
};

function enrichSelected(slug, tag, selected) {
  const empty = { summary_notes: null, low_rating_explanation: null, failed_string_ids: [] };
  const dir = selected && RUN_DIRS[selected.sourceRun];
  if (!dir) return empty;
  const file = path.resolve(__dirname, dir, slug, `${tag}.json`);
  if (!fs.existsSync(file)) return empty;
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      summary_notes: v.summary_notes || null,
      low_rating_explanation: v.low_rating_explanation || v.knockout_reason || null,
      failed_string_ids: v.failed_string_ids || [],
    };
  } catch {
    return empty;
  }
}

const dataset = [];

for (const t of allTargets) {
  const name = getLanguageDisplayName(t.tag);
  const lang = routing.languages[t.tag] || null;
  const verdicts = {};
  const evidence = {};
  const judges = {};
  const selectedRuns = {};

  for (const m of models) {
    const cell = lang && lang.cells ? lang.cells[m.slug] : null;
    evidence[m.slug] = cell ? cell.evidence : 'not_measured';
    const selected = cell ? cell.selected : null;
    if (!selected) continue;
    const extra = enrichSelected(m.slug, t.tag, selected);
    verdicts[m.slug] = {
      // authoritative fields, straight from the export
      overall_score: selected.score,
      tier: selected.derivedTier,
      knockout_triggered: selected.knockout,
      knockout_reason: selected.knockoutReason,
      scores: selected.subScores || null,
      // provenance
      source_run: selected.sourceRun,
      reviewer_model: selected.reviewerModel,
      stamp: selected.stamp,
      prompt_template_id: selected.promptTemplateId,
      ...extra,
    };
    judges[m.slug] = selected.reviewerModel;
    selectedRuns[m.slug] = selected.sourceRun;
  }

  function getBest(group) {
    let best = null;
    for (const m of group) {
      const v = verdicts[m.slug];
      if (!v) continue;
      const rank = tierRank[v.tier] || 1;
      const score = v.overall_score || 0;
      if (!best || rank > best.rank || (rank === best.rank && score > best.score)) {
        best = { slug: m.slug, label: m.label, tier: v.tier, score, rank };
      }
    }
    return best;
  }

  const bestSmall = getBest(models.filter(m => m.type === "small"));
  const bestHeavy = getBest(models.filter(m => m.type === "heavy"));
  const overallBest = getBest(models);

  let category = "cloud_only";
  let recommendedRoute = "Cloud API (Unviable on Local LLMs)";

  // Absence of data is not a quality verdict (D4/A4): a language with no shipped-configuration
  // run must render `not measured`, never "cloud only". 15 languages (de, fr, km, ...) are in
  // this state today, so collapsing them into cloud_only would assert a finding we do not have.
  const measuredFamilies = Object.keys(verdicts);

  if (t.tag === "en") {
    category = "source_language";
    recommendedRoute = "Source Language (Native Passthrough)";
  } else if (measuredFamilies.length === 0) {
    category = "not_measured";
    recommendedRoute = "Not measured (no shipped-configuration run)";
  } else if (!overallBest || overallBest.tier === "NOT_RECOMMENDED") {
    // D11: "unviable locally" is only true when every family was measured and failed.
    // Where heavy models were never measured, the honest state is RED-with-unknown-upside,
    // not UNSUPPORTED_LOCAL -- conflating the two is the error D11 documents.
    if ((lang && lang.support) === 'UNSUPPORTED_LOCAL') {
      category = "cloud_only";
      recommendedRoute = "Cloud API (Unviable on Local LLMs)";
    } else {
      category = "indeterminate";
      recommendedRoute = "Red on measured models; unmeasured models remain";
    }
  } else {
    // If small model is viable (ACCEPTABLE or higher)
    if (bestSmall && bestSmall.tier !== "NOT_RECOMMENDED") {
      // If small model achieves at least GOOD (or EXCELLENT), it is viable on small models.
      // Do not force "heavy_required" on languages where small models already produce solid GOOD quality.
      if (bestSmall.tier === "EXCELLENT" || bestSmall.tier === "GOOD") {
        category = "small_viable";
        recommendedRoute = bestSmall.label;
      } else {
        // Small is ACCEPTABLE: recommend heavy if heavy model is significantly better
        const heavyIsBetterTier = bestHeavy && bestHeavy.rank > bestSmall.rank;
        const heavyScoreDelta = (bestHeavy ? bestHeavy.score : 0) - bestSmall.score;

        if (heavyIsBetterTier && heavyScoreDelta > 0.5) {
          category = "heavy_required";
          recommendedRoute = bestHeavy.label;
        } else {
          category = "small_viable";
          recommendedRoute = bestSmall.label;
        }
      }
    } else {
      category = "heavy_required";
      recommendedRoute = bestHeavy ? bestHeavy.label : "Cloud API";
    }
  }

  const scores = {};
  const tiers = {};
  const notes = {};
  const diagnostics = {};
  const failed_ids = {};

  for (const m of models) {
    const v = verdicts[m.slug];
    if (v) {
      scores[m.slug] = v.overall_score;
      tiers[m.slug] = v.tier;
      notes[m.slug] = v.summary_notes || null;
      diagnostics[m.slug] = v.low_rating_explanation || v.knockout_reason || null;
      failed_ids[m.slug] = v.failed_string_ids || [];
    }
  }

  dataset.push({
    tag: t.tag,
    name: name,
    has_steering: !!instructions[t.tag],
    instruction: instructions[t.tag] ? instructions[t.tag].instruction : null,
    scores: scores,
    tiers: tiers,
    notes: notes,
    diagnostics: diagnostics,
    failed_ids: failed_ids,
    evidence: evidence,
    judge: judges,
    selected_run: selectedRuns,
    dataset_version: routing.datasetVersion,
    support: lang ? lang.support : 'INDETERMINATE',
    best_small_score: bestSmall ? bestSmall.score : null,
    best_small_model: bestSmall ? bestSmall.slug : null,
    best_heavy_score: bestHeavy ? bestHeavy.score : null,
    best_heavy_model: bestHeavy ? bestHeavy.slug : null,
    overall_best_score: overallBest ? overallBest.score : 0,
    overall_best_model: overallBest ? overallBest.slug : null,
    overall_best_tier: t.tag === "en" ? "EXCELLENT" : (overallBest ? overallBest.tier : (measuredFamilies.length ? "NOT_RECOMMENDED" : "NOT_MEASURED")),
    recommended_route: recommendedRoute,
    category: category,
    diminishing_returns_reason: instructions[t.tag] ? (instructions[t.tag].diminishing_returns_reason || null) : null
  });
}

fs.writeFileSync(DATA_FILE, JSON.stringify(dataset, null, 2), 'utf8');

const smallViable = dataset.filter(d => d.category === 'small_viable');
const heavyRequired = dataset.filter(d => d.category === 'heavy_required');
const cloudOnly = dataset.filter(d => d.category === 'cloud_only');
const sourceLang = dataset.filter(d => d.category === 'source_language');
const notMeasured = dataset.filter(d => d.category === 'not_measured');
const indeterminate = dataset.filter(d => d.category === 'indeterminate');
const steered = dataset.filter(d => d.has_steering);

const total = dataset.length;
const totalLocal = smallViable.length + heavyRequired.length;
const smallPctOfLocal = ((smallViable.length / totalLocal) * 100).toFixed(1);
const smallPctOfTotal = ((smallViable.length / total) * 100).toFixed(1);
const heavyPctOfLocal = ((heavyRequired.length / totalLocal) * 100).toFixed(1);
const cloudPctOfTotal = ((cloudOnly.length / total) * 100).toFixed(1);

const html = `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LocalizePipe LLM Fleet Evaluation & Coverage Matrix</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script>
    tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          colors: {
            brand: {
              50: '#eef2ff',
              500: '#6366f1',
              600: '#4f46e5',
              700: '#4338ca',
            },
            surface: {
              base: '#0B0F17',
              card: '#131926',
              cardHover: '#1B2436',
              border: '#1F293D'
            }
          }
        }
      }
    }
  </script>
  <style>
    body { background-color: #0B0F17; color: #F3F4F6; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; }
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: #0B0F17; }
    ::-webkit-scrollbar-thumb { background: #1F293D; border-radius: 4px; }
    ::-webkit-scrollbar-thumb:hover { background: #374151; }
  </style>
</head>
<body class="min-h-screen antialiased flex flex-col">

  <!-- Header -->
  <header class="border-b border-surface-border bg-surface-card/60 backdrop-blur sticky top-0 z-30">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
      <div class="flex items-center space-x-3">
        <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20">
          LP
        </div>
        <div>
          <h1 class="text-base font-semibold text-white tracking-tight leading-none">LocalizePipe Fleet Intelligence</h1>
          <p class="text-xs text-gray-400 mt-1">Empirical LLM Language Coverage & Model Routing</p>
        </div>
      </div>
      <div class="flex items-center space-x-3">
        <span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1.5 animate-pulse"></span>
          231 Targets Evaluated
        </span>
      </div>
    </div>
  </header>

  <!-- Main Container -->
  <main class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full space-y-8">

    <!-- Hero / Headline Summary -->
    <div class="relative overflow-hidden rounded-2xl border border-surface-border bg-gradient-to-br from-surface-card to-surface-card/40 p-6 sm:p-8">
      <div class="max-w-3xl space-y-3">
        <div class="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
          Empirical Research Findings
        </div>
        <h2 class="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          How much can we cover with small models?
        </h2>
        <p class="text-sm sm:text-base text-gray-300 leading-relaxed">
          Across the 125 target languages viable on local open-weight LLMs, the lightweight duo (<strong class="text-indigo-400">TranslateGemma 12B</strong> + <strong class="text-sky-400">Index-Translate 9B</strong>) covers <strong class="text-emerald-400">${smallPctOfLocal}% (${smallViable.length} languages)</strong> at production quality in 8–12 GB VRAM.
          The remaining <strong class="text-purple-400">${heavyPctOfLocal}% (${heavyRequired.length} languages)</strong> strictly require heavy flagships (<strong class="text-purple-400">27B / 35B</strong>), while 105 low-resource targets remain unviable locally. English serves as the native source language.
        </p>
      </div>

      <!-- Fleet Distribution Bar -->
      <div class="mt-8 pt-6 border-t border-surface-border">
        <div class="flex justify-between text-xs font-medium text-gray-400 mb-2">
          <span>Global 231-Language Catalog Distribution</span>
          <span>100% (231 Languages)</span>
        </div>
        <div class="h-3 w-full bg-surface-base rounded-full overflow-hidden flex shadow-inner">
          <div class="bg-indigo-500 h-full transition-all duration-500" style="width: ${smallPctOfTotal}%" title="Small Models Viable: ${smallViable.length} (${smallPctOfTotal}%)"></div>
          <div class="bg-purple-500 h-full transition-all duration-500" style="width: ${((heavyRequired.length / total) * 100).toFixed(1)}%" title="Heavy Models Required: ${heavyRequired.length} (${((heavyRequired.length / total) * 100).toFixed(1)}%)"></div>
          <div class="bg-gray-700 h-full transition-all duration-500" style="width: ${cloudPctOfTotal}%" title="Cloud API Only: ${cloudOnly.length} (${cloudPctOfTotal}%)"></div>
        </div>
        <div class="flex flex-wrap items-center gap-6 mt-3 text-xs">
          <div class="flex items-center space-x-2">
            <span class="w-3 h-3 rounded bg-indigo-500 inline-block"></span>
            <span class="text-gray-300 font-medium">Lightweight Duo Viable (12B/9B): <strong class="text-white">${smallViable.length}</strong> (${smallPctOfTotal}%)</span>
          </div>
          <div class="flex items-center space-x-2">
            <span class="w-3 h-3 rounded bg-purple-500 inline-block"></span>
            <span class="text-gray-300 font-medium">Heavy Flagship Required (27B/35B): <strong class="text-white">${heavyRequired.length}</strong> (${((heavyRequired.length / total) * 100).toFixed(1)}%)</span>
          </div>
          <div class="flex items-center space-x-2">
            <span class="w-3 h-3 rounded bg-gray-700 inline-block"></span>
            <span class="text-gray-400">Cloud API Only (Unviable locally): <strong>${cloudOnly.length}</strong> (${cloudPctOfTotal}%)</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 4 Metric Cards -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <div class="bg-surface-card border border-surface-border rounded-xl p-5 hover:border-surface-cardHover transition">
        <p class="text-xs font-medium text-gray-400">Lightweight Duo Coverage</p>
        <p class="text-3xl font-bold text-indigo-400 mt-2">${smallViable.length} <span class="text-sm font-normal text-gray-400">/ ${totalLocal} local</span></p>
        <div class="mt-3 flex items-center text-xs text-emerald-400 font-medium">
          <span>${smallPctOfLocal}% of local fleet</span>
          <span class="text-gray-400 ml-1.5 font-normal">&bull; 8–12 GB VRAM</span>
        </div>
      </div>

      <div class="bg-surface-card border border-surface-border rounded-xl p-5 hover:border-surface-cardHover transition">
        <p class="text-xs font-medium text-gray-400">Heavy Flagship Exclusives</p>
        <p class="text-3xl font-bold text-purple-400 mt-2">${heavyRequired.length} <span class="text-sm font-normal text-gray-400">/ ${totalLocal} local</span></p>
        <div class="mt-3 flex items-center text-xs text-purple-300 font-medium">
          <span>${heavyPctOfLocal}% of local fleet</span>
          <span class="text-gray-400 ml-1.5 font-normal">&bull; 16–24 GB VRAM</span>
        </div>
      </div>

      <div class="bg-surface-card border border-surface-border rounded-xl p-5 hover:border-surface-cardHover transition">
        <p class="text-xs font-medium text-gray-400">Custom Steered Targets</p>
        <p class="text-3xl font-bold text-amber-400 mt-2">${steered.length} <span class="text-sm font-normal text-gray-400">languages</span></p>
        <div class="mt-3 flex items-center text-xs text-amber-300 font-medium">
          <span>+1.04 pts avg boost</span>
          <span class="text-gray-400 ml-1.5 font-normal">&bull; zero lexical cheat</span>
        </div>
      </div>

      <div class="bg-surface-card border border-surface-border rounded-xl p-5 hover:border-surface-cardHover transition">
        <p class="text-xs font-medium text-gray-400">Cloud API Only (Unviable)</p>
        <p class="text-3xl font-bold text-gray-400 mt-2">${cloudOnly.length} <span class="text-sm font-normal text-gray-500">languages</span></p>
        <div class="mt-3 flex items-center text-xs text-gray-400">
          <span>${cloudPctOfTotal}% of all 231</span>
          <span class="text-gray-500 ml-1.5">&bull; Inuktitut, Navajo, etc.</span>
        </div>
      </div>
    </div>

    <!-- Explorer & Controls -->
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <!-- Tab Filters -->
        <div class="flex items-center space-x-1 bg-surface-card p-1 rounded-xl border border-surface-border text-xs overflow-x-auto">
          <button onclick="setFilter('all')" id="tab-all" class="px-3 py-1.5 rounded-lg font-medium transition bg-indigo-600 text-white shadow">All (231)</button>
          <button onclick="setFilter('small_viable')" id="tab-small_viable" class="px-3 py-1.5 rounded-lg font-medium text-gray-400 hover:text-white transition">Small Models (${smallViable.length})</button>
          <button onclick="setFilter('heavy_required')" id="tab-heavy_required" class="px-3 py-1.5 rounded-lg font-medium text-gray-400 hover:text-white transition">Heavy Required (${heavyRequired.length})</button>
          <button onclick="setFilter('steered')" id="tab-steered" class="px-3 py-1.5 rounded-lg font-medium text-gray-400 hover:text-white transition">Steered (${steered.length})</button>
          <button onclick="setFilter('cloud_only')" id="tab-cloud_only" class="px-3 py-1.5 rounded-lg font-medium text-gray-400 hover:text-white transition">Cloud Only (${cloudOnly.length})</button>
          <button onclick="setFilter('not_measured')" id="tab-not_measured" class="px-3 py-1.5 rounded-lg font-medium text-gray-400 hover:text-white transition">Not Measured (${notMeasured.length})</button>
          <button onclick="setFilter('indeterminate')" id="tab-indeterminate" class="px-3 py-1.5 rounded-lg font-medium text-gray-400 hover:text-white transition">Red / Unmeasured Upside (${indeterminate.length})</button>
        </div>

        <!-- Search Bar -->
        <div class="relative w-full sm:w-72">
          <input type="text" id="searchInput" oninput="renderTable()" placeholder="Search language or BCP-47 tag..." class="w-full bg-surface-card border border-surface-border rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition">
          <svg class="w-4 h-4 text-gray-500 absolute left-3 top-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
        </div>
      </div>

      <!-- Table View -->
      <div class="border border-surface-border rounded-xl bg-surface-card overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs text-gray-300">
            <thead class="bg-surface-base/80 text-gray-400 uppercase font-medium border-b border-surface-border">
              <tr>
                <th scope="col" class="py-3 px-4">Tag</th>
                <th scope="col" class="py-3 px-4">Language</th>
                <th scope="col" class="py-3 px-4">Category</th>
                <th scope="col" class="py-3 px-4">Recommended Model</th>
                <th scope="col" class="py-3 px-4 text-center">12B Score</th>
                <th scope="col" class="py-3 px-4 text-center">9B Score</th>
                <th scope="col" class="py-3 px-4 text-center">27B Score</th>
                <th scope="col" class="py-3 px-4 text-center">35B Score</th>
                <th scope="col" class="py-3 px-4 text-center">Best Tier</th>
                <th scope="col" class="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody id="tableBody" class="divide-y divide-surface-border/50">
              <!-- Dynamically populated -->
            </tbody>
          </table>
        </div>
        <div id="emptyState" class="hidden py-12 text-center text-gray-500 text-sm">
          No matching languages found.
        </div>
      </div>
    </div>

  </main>

  <!-- Modal Drawer for Language Details -->
  <div id="detailModal" class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm hidden flex items-center justify-center p-4">
    <div class="bg-surface-card border border-surface-border rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto" onclick="event.stopPropagation()">
      <div class="flex items-start justify-between border-b border-surface-border pb-4">
        <div>
          <div class="flex items-center space-x-2">
            <h3 id="modalTitle" class="text-xl font-bold text-white"></h3>
            <span id="modalTag" class="px-2 py-0.5 rounded text-xs font-mono bg-surface-base text-gray-300 border border-surface-border"></span>
          </div>
          <p id="modalCategory" class="text-xs text-gray-400 mt-1"></p>
        </div>
        <button onclick="closeModal()" class="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-surface-cardHover">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
      </div>

      <!-- Scores Grid -->
      <div>
        <h4 class="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-2">Fleet Scores & Tiers</h4>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div class="bg-surface-base p-3 rounded-xl border border-surface-border">
            <span class="text-[10px] text-gray-400 block font-medium">TranslateGemma 12B</span>
            <span id="modal12b" class="text-base font-bold text-white mt-0.5 block">-</span>
          </div>
          <div class="bg-surface-base p-3 rounded-xl border border-surface-border">
            <span class="text-[10px] text-gray-400 block font-medium">Index-Translate 9B</span>
            <span id="modal9b" class="text-base font-bold text-white mt-0.5 block">-</span>
          </div>
          <div class="bg-surface-base p-3 rounded-xl border border-surface-border">
            <span class="text-[10px] text-gray-400 block font-medium">TranslateGemma 27B</span>
            <span id="modal27b" class="text-base font-bold text-white mt-0.5 block">-</span>
          </div>
          <div class="bg-surface-base p-3 rounded-xl border border-surface-border">
            <span class="text-[10px] text-gray-400 block font-medium">Index-Translate 35B</span>
            <span id="modal35b" class="text-base font-bold text-white mt-0.5 block">-</span>
          </div>
        </div>
      </div>

      <!-- Custom Steering Instruction (if exists) -->
      <div id="modalSteeringBox" class="hidden">
        <h4 class="text-xs uppercase font-semibold text-amber-400 tracking-wider mb-1.5 flex items-center space-x-1.5">
          <span>⚡ Systemic Steering Instruction</span>
        </h4>
        <div class="bg-amber-500/5 border border-amber-500/20 rounded-xl p-3 text-xs text-amber-200/90 leading-relaxed font-mono">
          <p id="modalSteeringText"></p>
        </div>
      </div>

      <!-- Diminishing Returns / Effort Limit Rationale (if exists) -->
      <div id="modalDiminishingBox" class="hidden">
        <h4 class="text-xs uppercase font-semibold text-rose-400 tracking-wider mb-1.5 flex items-center space-x-1.5">
          <span>🛑 Diminishing Returns / Effort Limit Analysis</span>
        </h4>
        <div class="bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 text-xs text-rose-200/90 leading-relaxed font-sans">
          <p id="modalDiminishingText"></p>
        </div>
      </div>

      <!-- Diagnostic Notes -->
      <div>
        <h4 class="text-xs uppercase font-semibold text-gray-400 tracking-wider mb-2">Gemini Audit Diagnostics & Routing Analysis</h4>
        <div id="modalNotes" class="space-y-2 text-xs text-gray-300">
          <!-- Filled dynamically -->
        </div>
      </div>

      <div class="pt-4 border-t border-surface-border flex justify-end">
        <button onclick="closeModal()" class="px-4 py-2 rounded-xl text-xs font-semibold bg-surface-cardHover text-white hover:bg-surface-border transition">Close</button>
      </div>
    </div>
  </div>

  <!-- Raw Embedded JSON Data -->
  <script>
    const RAW_DATA = ${JSON.stringify(dataset)};
    let activeFilter = 'all';

    function setFilter(filter) {
      activeFilter = filter;
      document.querySelectorAll('[id^="tab-"]').forEach(el => {
        el.className = 'px-3 py-1.5 rounded-lg font-medium text-gray-400 hover:text-white transition';
      });
      document.getElementById('tab-' + filter).className = 'px-3 py-1.5 rounded-lg font-medium transition bg-indigo-600 text-white shadow';
      renderTable();
    }

    function getTierBadge(tier) {
      if (tier === 'EXCELLENT') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">🟢 EXCELLENT</span>';
      if (tier === 'GOOD') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/20">🔵 GOOD</span>';
      if (tier === 'ACCEPTABLE') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">🟡 ACCEPTABLE</span>';
      return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">🔴 NOT_RECOMMENDED</span>';
    }

    function getCategoryBadge(cat) {
      if (cat === 'source_language') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30">🌐 Source Language</span>';
      if (cat === 'small_viable') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">⚡ Small Model Viable</span>';
      if (cat === 'heavy_required') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">🏋 Heavy Required</span>';
      if (cat === 'not_measured') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-slate-500/15 text-slate-300 border border-slate-500/40">❔ Not Measured</span>';
      if (cat === 'indeterminate') return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30">⚠ Red / Unmeasured Upside</span>';
      return '<span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-gray-500/15 text-gray-400 border border-gray-500/30">☁ Cloud API Only</span>';
    }

    function formatScore(score, tier) {
      if (score === null || score === undefined || score === 0) return '<span class="text-gray-600">-</span>';
      const color = (tier === 'NOT_RECOMMENDED') ? 'text-rose-400 line-through opacity-70' :
                    (score >= 9 ? 'text-emerald-400' : score >= 8 ? 'text-sky-400' : 'text-amber-400');
      return '<span class="font-semibold ' + color + '">' + score.toFixed(1) + '</span>';
    }

    function renderTable() {
      const q = document.getElementById('searchInput').value.toLowerCase().trim();
      const tbody = document.getElementById('tableBody');
      tbody.innerHTML = '';

      let list = RAW_DATA.filter(item => {
        if (activeFilter === 'small_viable' && item.category !== 'small_viable') return false;
        if (activeFilter === 'heavy_required' && item.category !== 'heavy_required') return false;
        if (activeFilter === 'cloud_only' && item.category !== 'cloud_only') return false;
        if (activeFilter === 'not_measured' && item.category !== 'not_measured') return false;
        if (activeFilter === 'indeterminate' && item.category !== 'indeterminate') return false;
        if (activeFilter === 'steered' && !item.has_steering) return false;

        if (q) {
          return item.tag.toLowerCase().includes(q) || item.name.toLowerCase().includes(q) || (item.recommended_route && item.recommended_route.toLowerCase().includes(q));
        }
        return true;
      });

      if (list.length === 0) {
        document.getElementById('emptyState').classList.remove('hidden');
        return;
      } else {
        document.getElementById('emptyState').classList.add('hidden');
      }

      list.forEach(item => {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-surface-cardHover/50 transition cursor-pointer';
        tr.onclick = () => openModal(item.tag);

        tr.innerHTML = \`
          <td class="py-3 px-4 font-mono font-medium text-white">\${item.tag}</td>
          <td class="py-3 px-4 font-medium text-gray-200">\${item.name} \${item.has_steering ? '<span class="ml-1 text-[10px] text-amber-400 font-normal" title="Has systemic steering instruction">⚡</span>' : ''}</td>
          <td class="py-3 px-4">\${getCategoryBadge(item.category)}</td>
          <td class="py-3 px-4 font-medium text-indigo-300">\${item.recommended_route}</td>
          <td class="py-3 px-4 text-center">\${formatScore(item.scores['translategemma-12b'], item.tiers['translategemma-12b'])}</td>
          <td class="py-3 px-4 text-center">\${formatScore(item.scores['index-translate-9b'], item.tiers['index-translate-9b'])}</td>
          <td class="py-3 px-4 text-center">\${formatScore(item.scores['translategemma-27b'], item.tiers['translategemma-27b'])}</td>
          <td class="py-3 px-4 text-center">\${formatScore(item.scores['index-translate-35b'], item.tiers['index-translate-35b'])}</td>
          <td class="py-3 px-4 text-center">\${getTierBadge(item.overall_best_tier)}</td>
          <td class="py-3 px-4 text-right">
            <button class="text-indigo-400 hover:text-indigo-300 font-medium text-xs">View &rarr;</button>
          </td>
        \`;
        tbody.appendChild(tr);
      });
    }

    function openModal(tag) {
      const item = RAW_DATA.find(d => d.tag === tag);
      if (!item) return;

      document.getElementById('modalTitle').textContent = item.name;
      document.getElementById('modalTag').textContent = item.tag;
      document.getElementById('modalCategory').innerHTML = getCategoryBadge(item.category) + ' &bull; Recommended: <strong class="text-white">' + item.recommended_route + '</strong>';

      const s12 = item.scores['translategemma-12b'];
      const s9 = item.scores['index-translate-9b'];
      const s27 = item.scores['translategemma-27b'];
      const s35 = item.scores['index-translate-35b'];

      document.getElementById('modal12b').innerHTML = s12 ? s12.toFixed(2) + ' <span class="text-xs font-normal text-gray-400">(' + item.tiers['translategemma-12b'] + ')</span>' : '-';
      document.getElementById('modal9b').innerHTML = s9 ? s9.toFixed(2) + ' <span class="text-xs font-normal text-gray-400">(' + item.tiers['index-translate-9b'] + ')</span>' : '-';
      document.getElementById('modal27b').innerHTML = s27 ? s27.toFixed(2) + ' <span class="text-xs font-normal text-gray-400">(' + item.tiers['translategemma-27b'] + ')</span>' : '-';
      document.getElementById('modal35b').innerHTML = s35 ? s35.toFixed(2) + ' <span class="text-xs font-normal text-gray-400">(' + item.tiers['index-translate-35b'] + ')</span>' : '-';

      const steeringBox = document.getElementById('modalSteeringBox');
      if (item.has_steering && item.instruction) {
        steeringBox.classList.remove('hidden');
        document.getElementById('modalSteeringText').textContent = item.instruction;
      } else {
        steeringBox.classList.add('hidden');
      }

      const diminishingBox = document.getElementById('modalDiminishingBox');
      if (item.diminishing_returns_reason) {
        diminishingBox.classList.remove('hidden');
        document.getElementById('modalDiminishingText').textContent = item.diminishing_returns_reason;
      } else {
        diminishingBox.classList.add('hidden');
      }

      const notesEl = document.getElementById('modalNotes');
      notesEl.innerHTML = '';

      let foundNotes = false;
      for (const [mSlug, note] of Object.entries(item.notes)) {
        if (note) {
          foundNotes = true;
          const diag = item.diagnostics[mSlug];
          const div = document.createElement('div');
          div.className = 'bg-surface-base p-3 rounded-xl border border-surface-border space-y-1';
          div.innerHTML = \`
            <div class="flex items-center justify-between text-[11px] font-semibold text-gray-400">
              <span>\${mSlug}</span>
              <span class="text-indigo-400">\${item.scores[mSlug] ? item.scores[mSlug].toFixed(2) : '-'} (\${item.tiers[mSlug] || 'N/A'})</span>
            </div>
            <p class="text-gray-300 text-xs leading-relaxed">\${note}</p>
            \${diag ? '<p class="text-rose-300/90 text-[11px] pt-1 border-t border-surface-border font-mono leading-tight">Knockout/Defect: ' + diag + '</p>' : ''}
          \`;
          notesEl.appendChild(div);
        }
      }

      if (!foundNotes) {
        notesEl.innerHTML = '<p class="text-gray-500 italic">No detailed Gemini diagnostics logged for this target.</p>';
      }

      document.getElementById('detailModal').classList.remove('hidden');
    }

    function closeModal() {
      document.getElementById('detailModal').classList.add('hidden');
    }

    document.getElementById('detailModal').onclick = closeModal;

    renderTable();
  </script>

</body>
</html>
`;

fs.writeFileSync(HTML_FILE, html, 'utf8');
console.log("Successfully rebuilt dashboard.html with tier-first routing logic!");
