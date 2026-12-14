#!/usr/bin/env node
/**
 * generate_routing_kotlin.js — Step B: turn the Step A export into compiled Kotlin.
 *
 * Reads  : eval/dataset/routing_dataset.json   (the review artifact; never hand-edited)
 * Writes : src/generated/kotlin/de/aarondietz/localizepipe/generated/*.kt
 *
 * Determinism: no timestamps, no wall clock, stable ordering, LF endings. Two runs must
 * produce byte-identical files; the caller verifies that with `git diff --exit-code`.
 *
 * Shape rules (review F10 / plan B-5):
 *  - No single 231-entry initialiser. Entries are chunked so each Kotlin object owns a small
 *    <clinit>, which keeps every file well clear of the 64 KB method bytecode limit.
 *  - Every file header carries datasetVersion + export contentHash + generator name.
 *  - Generated code is additive only: nothing imports it yet (steps D/E are the consumers).
 *
 * Usage: node eval/scripts/generate_routing_kotlin.js [--check]
 *   --check regenerates to memory and compares with what is on disk, without writing.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const EXPORT = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json');
const STEERING = path.join(ROOT, 'eval', 'dataset', 'custom_steering_instructions.json');
const OUT_DIR = path.join(ROOT, 'src', 'generated', 'kotlin', 'de', 'aarondietz', 'localizepipe', 'generated');
const PKG = 'de.aarondietz.localizepipe.generated';

const CHUNK_LANGUAGES = 58;
const CHUNK_DIRECTIVES = 40;

const checkOnly = process.argv.includes('--check');

const data = JSON.parse(fs.readFileSync(EXPORT, 'utf8'));
const steering = JSON.parse(fs.readFileSync(STEERING, 'utf8'));

// Rating-contract guard (operator decision runtime-contract): a measured cell carries harmRate, a not-measured
// cell carries none. The runtime uses `harmRate != null` as the "is measured" test, so an export where a
// measured cell has no harmRate would silently turn measured languages into NOT_MEASURED.
for (const [tag, l] of Object.entries(data.languages || {})) {
  for (const [familyId, c] of Object.entries(l.cells || {})) {
    const s = c && c.selected;
    const measured = c && c.evidence === 'measured';
    if (measured && (!s || typeof s.harmRate !== 'number' || !Number.isFinite(s.harmRate))) {
      throw new Error(`measured cell ${tag}/${familyId} carries no finite harmRate in the export`);
    }
    if (!measured && s && s.harmRate != null) {
      throw new Error(`not-measured cell ${tag}/${familyId} carries harmRate ${s.harmRate}`);
    }
    if (measured && s && s.score != null) {
      throw new Error(`measured cell ${tag}/${familyId} carries a 0-10 score; the contract is harmRate only`);
    }
  }
}

if (!data.datasetVersion || !data.contentHash) {
  console.error('FAIL: export has no datasetVersion/contentHash; refusing to generate from an unattributed dataset');
  process.exit(2);
}

// ---------------------------------------------------------------- helpers
const kString = s => {
  if (s === null || s === undefined) return 'null';
  let out = '';
  for (const ch of s) {
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === '$') out += '\\$';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else out += ch;
  }
  return `"${out}"`;
};
// Kotlin has no implicit Int->Double widening in a named argument position, so every numeric
// literal must be emitted as a Double: 7 -> 7.0, 21 -> 21.0, 6.4 -> 6.4.
const kDouble = v => (typeof v === 'number' ? (Number.isInteger(v) ? v.toFixed(1) : String(v)) : 'null');
const kInt = v => (typeof v === 'number' ? String(v) : 'null');

const header = (name, extra) => `// GENERATED FILE — DO NOT EDIT BY HAND.
// Generator: eval/scripts/generate_routing_kotlin.js
// datasetVersion: ${data.datasetVersion}
// export contentHash: ${data.contentHash}
// Source of truth: eval/dataset/routing_dataset.json (regenerate, never patch).
${extra ? '// ' + extra + '\n' : ''}package ${PKG}
`;

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const files = new Map(); // relative path -> content

// ---------------------------------------------------------------- types
files.set('GeneratedTypes.kt', `${header('GeneratedTypes.kt')}
/** Tier derived from harmRate + sub-scores + the language-failure knockout by the exporter. Never the judge's own tier. */
enum class GeneratedTier { EXCELLENT, GOOD, ACCEPTABLE, NOT_RECOMMENDED, NOT_EVALUATED }

/** Whether a cell has a shipped-configuration measurement at all. */
enum class GeneratedEvidence { MEASURED, NOT_MEASURED }

/** Local-support verdict. SOURCE is the configured source language. */
enum class GeneratedSupport { SOURCE, SUPPORTED, UNSUPPORTED_LOCAL, INDETERMINATE }

/** One model family's measured result for one language. harmRate is the rating, LOWER IS BETTER; null = not measured. */
data class GeneratedCell(
    val familyId: String,
    val harmRate: Double?,
    val tier: GeneratedTier,
    val evidence: GeneratedEvidence,
    val stamp: String?,
    val reviewerModel: String?,
    val sourceRun: String?,
    val knockout: Boolean,
    val knockoutReason: String?,
    val directiveProvenance: String?,
    val provenance: String?,
)

/** One translatable target language and its four measured cells. */
data class GeneratedLanguage(
    val tag: String,
    val displayName: String,
    val aliasOf: String?,
    val support: GeneratedSupport,
    val bestFamily: String?,
    val minSufficientFamily: String?,
    val cells: List<GeneratedCell>,
) {
    fun cell(familyId: String): GeneratedCell? = cells.firstOrNull { it.familyId == familyId }
}

/** A model family and its per-provider bindings. */
data class GeneratedModelFamily(
    val familyId: String,
    val displayName: String,
    val size: String,
    val ollamaTag: String,
    val hfRepoId: String,
    /** The reference to pull. Differs from [ollamaTag] for families that are not on the registry. */
    val installReference: String,
    val aliases: List<String>,
    val storageGb: Double,
    val runtimeGb: Double?,
    val promptTemplateId: String,
    val evaluated: Boolean,
    val deprecated: Boolean,
)
`);

// ---------------------------------------------------------------- model catalog
{
  const cat = data.modelCatalog;
  const families = cat.families || [];
  const modes = cat.modes || {};

  /**
   * Installable reference per family.
   *
   * `ollamaTag` is what the plugin calls once a model is present, but it is not always what can be
   * pulled: `index-translate` is distributed only as a Hugging Face GGUF, and the local tags
   * `index-translate:9b` / `:35b` exist on a machine only because somebody created them there.
   * Measured 2026-11-20 against Ollama 0.40.7: pulling `index-translate:9b` answers
   * "pull model manifest: file does not exist", while `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M`
   * pulls normally. `translategemma` is published to the registry and installs by tag.
   */
  const HF_ONLY_TAG_PREFIXES = ['index-translate:'];
  const HF_QUANTISATION = 'Q4_K_M';
  const installReferenceFor = f =>
    HF_ONLY_TAG_PREFIXES.some(p => f.ollamaTag.startsWith(p))
      ? `hf.co/${f.hfRepoId}:${HF_QUANTISATION}`
      : f.ollamaTag;

  // ---- generator-side assertions (plan B-2): catch a bad export before it becomes Kotlin
  const deprecatedInModes = [];
  for (const [modeName, mode] of Object.entries(modes)) {
    for (const id of (mode.families || [])) {
      const fam = families.find(f => f.familyId === id);
      if (!fam) throw new Error(`mode ${modeName} references unknown family ${id}`);
      if (fam.deprecated) deprecatedInModes.push(`${modeName}:${id}`);
      if (!fam.evaluated) throw new Error(`mode ${modeName} references unevaluated family ${id}`);
    }
  }
  if (deprecatedInModes.length) throw new Error(`deprecated family appears in a mode: ${deprecatedInModes.join(', ')}`);

  const familyLines = families.map(f => `    GeneratedModelFamily(
        familyId = ${kString(f.familyId)},
        displayName = ${kString(f.displayName)},
        size = ${kString(f.size)},
        ollamaTag = ${kString(f.ollamaTag)},
        hfRepoId = ${kString(f.hfRepoId)},
        installReference = ${kString(installReferenceFor(f))},
        aliases = listOf(${(f.aliases || []).map(kString).join(', ')}),
        storageGb = ${kDouble(f.storageGb)},
        runtimeGb = ${kDouble(f.runtimeGb)},
        promptTemplateId = ${kString(f.promptTemplateId)},
        evaluated = ${f.evaluated ? 'true' : 'false'},
        deprecated = ${f.deprecated ? 'true' : 'false'},
    ),`).join('\n');

  const modeOf = name => `listOf(${((modes[name] || {}).families || []).map(kString).join(', ')})`;

  files.set('ModelCatalogGenerated.kt', `${header('ModelCatalogGenerated.kt')}
object ModelCatalogGenerated {
    const val DATASET_VERSION: String = ${kString(data.datasetVersion)}
    const val EXPORT_CONTENT_HASH: String = ${kString(data.contentHash)}

    val families: List<GeneratedModelFamily> = listOf(
${familyLines}
    )

    /** Specific-model mode: the user picked one family explicitly. */
    val specificFamilies: List<String> = ${modeOf('specific')}

    /** Small hybrid: 12B/9B only. It never escalates (D3) -- this list is that promise. */
    val smallHybridFamilies: List<String> = ${modeOf('smallHybrid')}

    /** Extended hybrid: every family, measured-best within the mode. */
    val extendedHybridFamilies: List<String> = ${modeOf('extendedHybrid')}

    val activeFamilies: List<GeneratedModelFamily> get() = families.filter { !it.deprecated }

    val deprecatedFamilies: List<GeneratedModelFamily> get() = families.filter { it.deprecated }

    fun family(familyId: String): GeneratedModelFamily? = families.firstOrNull { it.familyId == familyId }

    /** Lookup by Ollama tag or alias, for resolving a persisted user setting. */
    fun byProviderReference(reference: String): GeneratedModelFamily? =
        families.firstOrNull { it.ollamaTag == reference || it.aliases.contains(reference) }
}
`);
}

// ---------------------------------------------------------------- routing table
{
  const languages = Object.entries(data.languages)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([tag, l]) => {
      const cells = (l.cells ? Object.keys(l.cells) : []).sort().map(familyId => {
        const c = l.cells[familyId];
        const s = c.selected;
        return {
          familyId,
          harmRate: s ? s.harmRate : null,
          tier: s ? s.derivedTier : 'NOT_EVALUATED',
          evidence: c.evidence === 'measured' ? 'MEASURED' : 'NOT_MEASURED',
          stamp: s ? s.stamp : null,
          reviewerModel: s ? s.reviewerModel : null,
          sourceRun: s ? s.sourceRun : null,
          knockout: Boolean(s && s.knockout),
          knockoutReason: s ? s.knockoutReason : null,
          directiveProvenance: s ? s.directiveProvenance : null,
          provenance: s ? s.provenance : null,
        };
      });
      return {
        tag,
        displayName: l.displayName || tag,
        aliasOf: l.aliasOf || null,
        support: l.support,
        bestFamily: l.bestFamily || null,
        minSufficientFamily: l.minSufficientFamily || null,
        cells,
      };
    });

  const entry = l => `        GeneratedLanguage(
            tag = ${kString(l.tag)},
            displayName = ${kString(l.displayName)},
            aliasOf = ${kString(l.aliasOf)},
            support = GeneratedSupport.${l.support},
            bestFamily = ${kString(l.bestFamily)},
            minSufficientFamily = ${kString(l.minSufficientFamily)},
            cells = listOf(${l.cells.map(c => `
                GeneratedCell(
                    familyId = ${kString(c.familyId)},
                    harmRate = ${kDouble(c.harmRate)},
                    tier = GeneratedTier.${c.tier},
                    evidence = GeneratedEvidence.${c.evidence},
                    stamp = ${kString(c.stamp)},
                    reviewerModel = ${kString(c.reviewerModel)},
                    sourceRun = ${kString(c.sourceRun)},
                    knockout = ${c.knockout},
                    knockoutReason = ${kString(c.knockoutReason)},
                    directiveProvenance = ${kString(c.directiveProvenance)},
                    provenance = ${kString(c.provenance)},
                ),`).join('')}
            ),
        ),`;

  const chunks = chunk(languages, CHUNK_LANGUAGES);
  const chunkObjects = chunks.map((group, i) => `private object LanguageChunk${i} {
    val entries: List<GeneratedLanguage> = listOf(
${group.map(entry).join('\n')}
    )
}`).join('\n\n');

  const concat = chunks.map((_, i) => `LanguageChunk${i}.entries`).join(' +\n                ');

  files.set('LanguageRoutingGenerated.kt', `${header('LanguageRoutingGenerated.kt', 'Entries are chunked to keep every <clinit> small (review F10).')}
${chunkObjects}

object LanguageRoutingGenerated {
    const val DATASET_VERSION: String = ${kString(data.datasetVersion)}
    const val EXPORT_CONTENT_HASH: String = ${kString(data.contentHash)}

    private val byTag: Map<String, GeneratedLanguage> by lazy {
        all.associateBy { it.tag }
    }

    val all: List<GeneratedLanguage> =
        ${concat}

    fun language(tag: String): GeneratedLanguage? = byTag[tag]

    /** Alias rows (he/iw, id/in, yi/ji) resolve to their canonical row. */
    fun canonicalTag(tag: String): String = byTag[tag]?.aliasOf ?: tag
}
`);
}

// ---------------------------------------------------------------- steering table
{
  const entries = Object.entries(steering)
    .filter(([, v]) => v && typeof v.instruction === 'string' && v.instruction.trim().length > 0)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([tag, v]) => ({ tag, instruction: v.instruction, name: v.name || tag }));

  // Per-model directives. A directive is a property of one (model, language) pair: the text that beat the
  // incumbent for `an` on index-translate-9b is not the text the other families were measured under, so it must
  // never be handed to them. The language-level `instruction` stays the fallback and the only thing a
  // language-level reader sees, so routing evidence and every existing count are unchanged.
  const familyEntries = [];
  for (const [tag, v] of Object.entries(steering)) {
    const byFamily = v && v.instructionByFamily;
    if (!byFamily || typeof byFamily !== 'object') continue;
    for (const [familyId, spec] of Object.entries(byFamily)) {
      const text = spec && typeof spec.text === 'string' ? spec.text.trim() : '';
      if (!text) continue;
      familyEntries.push({ tag, familyId, text });
    }
  }
  familyEntries.sort((a, b) => a.tag.localeCompare(b.tag) || a.familyId.localeCompare(b.familyId));

  const chunks = chunk(entries, CHUNK_DIRECTIVES);
  const chunkObjects = chunks.map((group, i) => 'private object SteeringChunk' + i + ' {\n'
    + '    val entries: List<Pair<String, String>> = listOf(\n'
    + group.map(e => '        ' + kString(e.tag) + ' to ' + kString(e.instruction) + ',').join('\n')
    + '\n    )\n}').join('\n\n');

  const familyChunks = chunk(familyEntries, CHUNK_DIRECTIVES);
  const familyChunkObjects = familyChunks.length === 0
    ? 'private object SteeringFamilyChunk0 {\n    val entries: List<Triple<String, String, String>> = emptyList()\n}'
    : familyChunks.map((group, i) => 'private object SteeringFamilyChunk' + i + ' {\n'
      + '    val entries: List<Triple<String, String, String>> = listOf(\n'
      + group.map(e => '        Triple(' + kString(e.tag) + ', ' + kString(e.familyId) + ', ' + kString(e.text) + '),').join('\n')
      + '\n    )\n}').join('\n\n');

  const concat = chunks.map((_, i) => 'SteeringChunk' + i + '.entries').join(' +\n            ');
  const familyConcat = (familyChunks.length === 0
    ? ['SteeringFamilyChunk0.entries']
    : familyChunks.map((_, i) => 'SteeringFamilyChunk' + i + '.entries')).join(' +\n            ');

  files.set('SteeringGenerated.kt', header('SteeringGenerated.kt',
    'Supplied per-language directives, separate from the routing table because they change on a different cadence (D6). Per-model entries follow the language-level fallback.') + '\n'
    + chunkObjects + '\n\n' + familyChunkObjects + '\n\n'
    + 'object SteeringGenerated {\n'
    + '    const val DATASET_VERSION: String = ' + kString(data.datasetVersion) + '\n\n'
    + '    private val byTag: Map<String, String> by lazy {\n'
    + '        directives.associateBy({ it.first }, { it.second })\n'
    + '    }\n\n'
    + '    val directives: List<Pair<String, String>> =\n        ' + concat + '\n\n'
    + '    /** (tag, familyId, text) only where a text was measured for that model and beat the fallback. */\n'
    + '    val familyDirectives: List<Triple<String, String, String>> =\n        ' + familyConcat + '\n\n'
    + '    private val byTagFamily: Map<String, String> by lazy {\n'
    + '        familyDirectives.associateBy({ it.first + "|" + it.second }, { it.third })\n'
    + '    }\n\n'
    + '    /** Directive for a tag, or null when none was ever measured (112 of 231 today). */\n'
    + '    fun directive(tag: String): String? = byTag[tag]\n\n'
    + '    /**\n'
    + '     * Directive for one model: the per-model text when one was measured, otherwise the language-level text.\n'
    + '     * Never answers with another family\'s text, because a per-model win is evidence about that pair only.\n'
    + '     */\n'
    + '    fun directive(tag: String, familyId: String?): String? {\n'
    + '        if (familyId != null) byTagFamily[tag + "|" + familyId]?.let { return it }\n'
    + '        return byTag[tag]\n'
    + '    }\n\n'
    + '    val count: Int get() = directives.size\n'
    + '}\n');
}

// ---------------------------------------------------------------- write / check
fs.mkdirSync(OUT_DIR, { recursive: true });
let changed = 0;
for (const [name, content] of [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const target = path.join(OUT_DIR, name);
  const normalised = content.replace(/\r\n/g, '\n');
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : null;
  if (existing === normalised) {
    if (checkOnly) console.log(`unchanged ${name}`);
    continue;
  }
  if (checkOnly) {
    console.error(`DRIFT ${name}: generated output differs from the committed file`);
    changed++;
    continue;
  }
  fs.writeFileSync(target, normalised, 'utf8');
  console.log(`wrote ${path.relative(ROOT, target)}`);
  changed++;
}
if (checkOnly) {
  if (changed) {
    console.error(`\nFAIL: ${changed} generated file(s) drifted from the export. Regenerate and commit.`);
    process.exit(1);
  }
  console.log(`\nOK: ${files.size} generated files match the export (${data.datasetVersion}).`);
}
