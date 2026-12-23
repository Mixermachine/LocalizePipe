// GENERATED FILE — DO NOT EDIT BY HAND.
// Generator: eval/scripts/generate_routing_kotlin.js
// datasetVersion: dsv-95bc0487be8adf33
// export contentHash: 95bc0487be8adf334a8bcede7f4e51000ab6a4f4ff0d1fdbba830467774244ce
// Source of truth: eval/dataset/routing_dataset.json (regenerate, never patch).
package de.aarondietz.localizepipe.generated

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
