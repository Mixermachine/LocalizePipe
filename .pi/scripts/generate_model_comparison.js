#!/usr/bin/env node
/**
 * LocalizePipe: Multi-Model Benchmark Comparison Generator
 *
 * Reads verdicts from:
 *   .pi/eval_verdicts/translategemma-12b/
 *   .pi/eval_verdicts/index-translate-9b/
 *   .pi/eval_verdicts/translategemma-27b/
 *   .pi/eval_verdicts/index-translate-35b/
 *
 * Generates terminal side-by-side matrix, lightweight duo analysis,
 * and markdown report in .pi/eval_reports/
 */

const fs = require('fs');
const path = require('path');

if (process.stdout._handle && process.stdout._handle.setBlocking) {
  process.stdout._handle.setBlocking(true);
}

const VERDICTS_BASE = path.resolve(__dirname, '../eval_verdicts');
const REPORTS_DIR = path.resolve(__dirname, '../eval_reports');
const TARGETS_CATALOG = path.resolve(__dirname, '../eval_dataset/all_supported_targets.json');

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const BLUE = '\x1b[34m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const GRAY = '\x1b[90m';

const MODELS = [
  { id: 'translategemma:12b', slug: 'translategemma-12b', label: 'TranslateGemma 12B', colWidth: 24 },
  { id: 'index-translate:9b', slug: 'index-translate-9b', label: 'Index-Translate 9B', colWidth: 24 },
  { id: 'translate-eu22b:latest', slug: 'translate-eu22b', label: 'EuroLLM 22B', colWidth: 24 },
  { id: 'translategemma:27b', slug: 'translategemma-27b', label: 'TranslateGemma 27B', colWidth: 24 },
  { id: 'translate-hy30b:latest', slug: 'translate-hy30b', label: 'Hunyuan MT2 30B', colWidth: 24 },
  { id: 'index-translate:35b', slug: 'index-translate-35b', label: 'Index-Translate 35B', colWidth: 24 }
];

const TIER_ORDER = { EXCELLENT: 0, GOOD: 1, ACCEPTABLE: 2, NOT_RECOMMENDED: 3 };
const TIER_EMOJIS = { EXCELLENT: '🟢', GOOD: '🔵', ACCEPTABLE: '🟡', NOT_RECOMMENDED: '🔴' };
const TIER_COLORS = { EXCELLENT: GREEN, GOOD: BLUE, ACCEPTABLE: YELLOW, NOT_RECOMMENDED: RED };

function loadVerdicts(slug) {
  const dir = path.join(VERDICTS_BASE, slug);
  const map = new Map();
  if (!fs.existsSync(dir)) return map;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.tmp'));
  for (const f of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      map.set(data.target_tag, data);
    } catch {}
  }
  return map;
}

function main() {
  const verdictMaps = {};
  for (const m of MODELS) {
    verdictMaps[m.slug] = loadVerdicts(m.slug);
  }

  const allTags = new Set();
  for (const m of MODELS) {
    for (const tag of verdictMaps[m.slug].keys()) {
      allTags.add(tag);
    }
  }

  if (allTags.size === 0) {
    console.log(`${YELLOW}No evaluation verdicts found yet across models.${RESET}`);
    return;
  }

  const sortedTags = Array.from(allTags).sort();

  console.log(`\n${BOLD}${CYAN}===================================================================================================================${RESET}`);
  console.log(`${BOLD}${CYAN}                    LocalizePipe: Multi-Model Linguistic Benchmark Comparison Matrix                               ${RESET}`);
  console.log(`${BOLD}${CYAN}===================================================================================================================${RESET}\n`);

  const header = `${BOLD}${'Target'.padEnd(12)} ${'TG 12B'.padEnd(24)} ${'Index 9B'.padEnd(24)} ${'TG 27B'.padEnd(24)} ${'Index 35B'.padEnd(24)} Best Model${RESET}`;
  console.log(header);
  console.log(''.padEnd(115, '-'));

  const mdRows = [];
  const wins = {};
  for (const m of MODELS) wins[m.label] = 0;
  wins['Tie'] = 0;

  // Lightweight Duo Tracker: translategemma:12b + index-translate:9b
  let lightweightUsableCount = 0; // EXCELLENT or GOOD
  let fullFleetUsableCount = 0;
  const lightweightCoverageGaps = [];

  for (const tag of sortedTags) {
    const rowVerdicts = {};
    for (const m of MODELS) {
      rowVerdicts[m.slug] = verdictMaps[m.slug].get(tag);
    }

    function fmtCell(v) {
      if (!v) return `${GRAY}Pending...${RESET}`.padEnd(24 + GRAY.length + RESET.length);
      const emoji = TIER_EMOJIS[v.tier] || '⚪';
      const color = TIER_COLORS[v.tier] || RESET;
      const text = `${emoji} ${color}${v.tier.slice(0, 10).padEnd(11)}${RESET} ${(v.overall_score || 0).toFixed(2)}`;
      return text.padEnd(24 + color.length + RESET.length);
    }

    function mdCell(v) {
      if (!v) return '-';
      const emoji = TIER_EMOJIS[v.tier] || '';
      return `${emoji} **${v.tier}** (${(v.overall_score || 0).toFixed(2)})`;
    }

    // Determine overall winner across all evaluated models
    const candidates = [];
    for (const m of MODELS) {
      const v = rowVerdicts[m.slug];
      if (v) candidates.push({ name: m.label, tier: v.tier, score: v.overall_score || 0 });
    }

    let winner = 'N/A';
    if (candidates.length > 0) {
      candidates.sort((a, b) => (TIER_ORDER[a.tier] - TIER_ORDER[b.tier]) || (b.score - a.score));
      if (candidates.length > 1 && candidates[0].tier === candidates[1].tier && Math.abs(candidates[0].score - candidates[1].score) < 0.1) {
        winner = 'Tie';
        wins['Tie'] = (wins['Tie'] || 0) + 1;
      } else {
        winner = candidates[0].name;
        wins[winner] = (wins[winner] || 0) + 1;
      }
    }

    // Check Lightweight Duo: TG 12B vs Index 9B
    const v12 = rowVerdicts['translategemma-12b'];
    const v9 = rowVerdicts['index-translate-9b'];
    const v27 = rowVerdicts['translategemma-27b'];
    const v35 = rowVerdicts['index-translate-35b'];

    const lightTiers = [v12?.tier, v9?.tier].filter(Boolean);
    const hasLightUsable = lightTiers.some(t => t === 'EXCELLENT' || t === 'GOOD');
    if (hasLightUsable) lightweightUsableCount++;

    const allTiers = [v12?.tier, v9?.tier, v27?.tier, v35?.tier].filter(Boolean);
    const hasAnyUsable = allTiers.some(t => t === 'EXCELLENT' || t === 'GOOD');
    if (hasAnyUsable) fullFleetUsableCount++;

    if (!hasLightUsable && hasAnyUsable) {
      lightweightCoverageGaps.push({
        tag,
        bestLight: v12?.tier || v9?.tier || 'N/A',
        heavyWinner: winner
      });
    }

    const rowLine = `${BOLD}${tag.padEnd(12)}${RESET} ${fmtCell(v12)} ${fmtCell(v9)} ${fmtCell(v27)} ${fmtCell(v35)} ${GREEN}${winner}${RESET}`;
    console.log(rowLine);

    mdRows.push(`| \`${tag}\` | ${mdCell(v12)} | ${mdCell(v9)} | ${mdCell(v27)} | ${mdCell(v35)} | **${winner}** |`);
  }

  console.log(''.padEnd(115, '-'));
  console.log(`\n${BOLD}Overall Benchmark Win Counts:${RESET}`);
  for (const [model, count] of Object.entries(wins)) {
    console.log(`  ${BOLD}${model.padEnd(24)}:${RESET} ${count} targets`);
  }

  console.log(`\n${BOLD}${CYAN}=== Lightweight Duo Synergy Analysis (TranslateGemma 12B + Index-Translate 9B) ===${RESET}`);
  const lightPct = allTags.size > 0 ? ((lightweightUsableCount / allTags.size) * 100).toFixed(1) : 0;
  console.log(`Lightweight Usable (EXCELLENT or GOOD in 12B or 9B): ${BOLD}${GREEN}${lightweightUsableCount} / ${allTags.size} (${lightPct}%)${RESET}`);
  console.log(`Full Fleet Usable (EXCELLENT or GOOD in any model):    ${BOLD}${fullFleetUsableCount} / ${allTags.size}${RESET}`);

  if (lightweightCoverageGaps.length > 0) {
    console.log(`\n${YELLOW}Targets requiring 27B/35B models (${lightweightCoverageGaps.length}):${RESET}`);
    for (const gap of lightweightCoverageGaps) {
      console.log(`  - ${BOLD}${gap.tag}${RESET}: lightweight models were ${gap.bestLight}, succeeded with ${gap.heavyWinner}`);
    }
  } else {
    console.log(`\n${GREEN}In all evaluated targets, the 12B + 9B duo matches or covers the required production tier!${RESET}`);
  }

  // Write markdown report
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }

  const reportPath = path.join(REPORTS_DIR, 'comparative_model_matrix.md');
  const mdContent = `# LocalizePipe Multi-Model Comparative Evaluation Matrix

Generated: ${new Date().toISOString()}
Evaluated Models:
- **TranslateGemma 12B** (\`translategemma:12b\`)
- **Index-Translate 9B** (\`index-translate:9b\`)
- **TranslateGemma 27B** (\`translategemma:27b\`)
- **Index-Translate 35B** (\`index-translate:35b\`)
Auditor Model: **gemini-3.8-flash-high**

## Win / Recommendation Summary
${Object.entries(wins).map(([m, c]) => `- **${m}**: ${c} targets won`).join('\n')}

## Lightweight Duo Synergy Analysis (12B + 9B)
- **Lightweight Pair Usability (EXCELLENT or GOOD in 12B or 9B)**: **${lightweightUsableCount} / ${allTags.size} (${lightPct}%)**
- **Total Usable Across Full Fleet**: **${fullFleetUsableCount} / ${allTags.size}**

${lightweightCoverageGaps.length > 0
  ? `### Languages Requiring 27B or 35B Heavyweight Models:\n${lightweightCoverageGaps.map(g => `- **\`${g.tag}\`**: best lightweight was ${g.bestLight}, won by ${g.heavyWinner}`).join('\n')}`
  : `### Zero Lightweight Coverage Gap:\nThe lightweight 12B + 9B combination provides complete coverage without dropping quality.`
}

## Comprehensive Side-by-Side Target Matrix

| Target Tag | TranslateGemma 12B | Index-Translate 9B | TranslateGemma 27B | Index-Translate 35B | Recommended Winner |
| :--- | :---: | :---: | :---: | :---: | :---: |
${mdRows.join('\n')}

## Quality Tier Reference
- 🟢 **EXCELLENT**: Native mobile UI quality, zero script/placeholder defects, ready for production.
- 🔵 **GOOD**: Natural and accurate, correct script, placeholders intact. Minor optional proofreading.
- 🟡 **ACCEPTABLE**: Understandable, but slightly stiff or literal. Requires human review.
- 🔴 **NOT_RECOMMENDED**: Broken syntax/placeholders, language drift, or wrong alphabet.
`;

  fs.writeFileSync(reportPath, mdContent, 'utf8');
  console.log(`\n${GREEN}Report written to: ${reportPath}${RESET}\n`);
}

main();
