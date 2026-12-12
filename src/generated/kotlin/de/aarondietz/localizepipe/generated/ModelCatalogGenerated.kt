// GENERATED FILE — DO NOT EDIT BY HAND.
// Generator: eval/scripts/generate_routing_kotlin.js
// datasetVersion: dsv-91e8553521d67b24
// export contentHash: 91e8553521d67b240ea0baa733f1e29c5987c8807d379b342ac19149aecabcdc
// Source of truth: eval/dataset/routing_dataset.json (regenerate, never patch).
package de.aarondietz.localizepipe.generated

object ModelCatalogGenerated {
    const val DATASET_VERSION: String = "dsv-91e8553521d67b24"
    const val EXPORT_CONTENT_HASH: String = "91e8553521d67b240ea0baa733f1e29c5987c8807d379b342ac19149aecabcdc"

    val families: List<GeneratedModelFamily> = listOf(
    GeneratedModelFamily(
        familyId = "translategemma-12b",
        displayName = "TranslateGemma 12B",
        size = "small",
        ollamaTag = "translategemma:12b",
        hfRepoId = "google/translategemma-12b-it",
        installReference = "translategemma:12b",
        aliases = listOf("translate-tg12b"),
        storageGb = 8.1,
        runtimeGb = 8.7,
        promptTemplateId = "start_of_turn",
        evaluated = true,
        deprecated = false,
    ),
    GeneratedModelFamily(
        familyId = "index-translate-9b",
        displayName = "Index-Translate 9B",
        size = "small",
        ollamaTag = "index-translate:9b",
        hfRepoId = "IndexTeam/Index-Translate-9B-GGUF",
        installReference = "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M",
        aliases = listOf("translate-ix9b"),
        storageGb = 6.4,
        runtimeGb = null,
        promptTemplateId = "chatml-think-suppressed",
        evaluated = true,
        deprecated = false,
    ),
    GeneratedModelFamily(
        familyId = "translategemma-27b",
        displayName = "TranslateGemma 27B",
        size = "heavy",
        ollamaTag = "translategemma:27b",
        hfRepoId = "google/translategemma-27b-it",
        installReference = "translategemma:27b",
        aliases = listOf("translate-tg27b"),
        storageGb = 17.4,
        runtimeGb = 21.0,
        promptTemplateId = "start_of_turn",
        evaluated = true,
        deprecated = false,
    ),
    GeneratedModelFamily(
        familyId = "index-translate-35b",
        displayName = "Index-Translate 35B",
        size = "heavy",
        ollamaTag = "index-translate:35b",
        hfRepoId = "IndexTeam/Index-Translate-35B-A3B-preview-GGUF",
        installReference = "hf.co/IndexTeam/Index-Translate-35B-A3B-preview-GGUF:Q4_K_M",
        aliases = listOf("translate-ix35b"),
        storageGb = 22.3,
        runtimeGb = null,
        promptTemplateId = "chatml-think-suppressed",
        evaluated = true,
        deprecated = false,
    ),
    GeneratedModelFamily(
        familyId = "translategemma-4b",
        displayName = "TranslateGemma 4B",
        size = "small",
        ollamaTag = "translategemma:4b",
        hfRepoId = "google/translategemma-4b-it",
        installReference = "translategemma:4b",
        aliases = listOf(),
        storageGb = 3.3,
        runtimeGb = 3.4,
        promptTemplateId = "start_of_turn",
        evaluated = false,
        deprecated = true,
    ),
    )

    /** Specific-model mode: the user picked one family explicitly. */
    val specificFamilies: List<String> = listOf("translategemma-12b", "index-translate-9b", "translategemma-27b", "index-translate-35b")

    /** Small hybrid: 12B/9B only. It never escalates (D3) -- this list is that promise. */
    val smallHybridFamilies: List<String> = listOf("translategemma-12b", "index-translate-9b")

    /** Extended hybrid: every family, measured-best within the mode. */
    val extendedHybridFamilies: List<String> = listOf("translategemma-12b", "index-translate-9b", "translategemma-27b", "index-translate-35b")

    val activeFamilies: List<GeneratedModelFamily> get() = families.filter { !it.deprecated }

    val deprecatedFamilies: List<GeneratedModelFamily> get() = families.filter { it.deprecated }

    fun family(familyId: String): GeneratedModelFamily? = families.firstOrNull { it.familyId == familyId }

    /** Lookup by Ollama tag or alias, for resolving a persisted user setting. */
    fun byProviderReference(reference: String): GeneratedModelFamily? =
        families.firstOrNull { it.ollamaTag == reference || it.aliases.contains(reference) }
}
