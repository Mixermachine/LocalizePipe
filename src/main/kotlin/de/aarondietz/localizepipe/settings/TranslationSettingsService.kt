package de.aarondietz.localizepipe.settings

import com.intellij.openapi.components.*
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated

enum class TranslationProviderType(val label: String) {
    OLLAMA("Ollama"),
    HUGGING_FACE("Hugging Face");

    // Combo boxes render toString(); without this the settings page showed "HUGGING_FACE".
    override fun toString(): String = label
}

enum class OllamaRuntimeMode(val label: String) {
    AUTO("Auto (Ollama decides)"),
    CPU_ONLY("CPU only"),
    GPU_PREFERRED("GPU preferred");

    override fun toString(): String = label
}

@State(
    name = "LocalizePipeTranslationSettings",
    storages = [Storage("localizepipe.xml")],
)
@Service(Service.Level.APP)
class TranslationSettingsService :
    SimplePersistentStateComponent<TranslationSettingsService.TranslationState>(TranslationState()) {
    companion object {
        private const val LEGACY_OLLAMA_DEFAULT_MODEL = "translategemma:4b"
        /** The Hugging Face default shipped before Step C; the same legacy sentinel, in repo form. */
        private const val LEGACY_HF_DEFAULT_MODEL = "google/translategemma-4b-it"

        fun defaultOllamaModelForMachine(): String? {
            val totalRamGb = TranslateGemmaSizingGuide.detectTotalSystemRamGb()
            val recommendedSize = TranslateGemmaSizingGuide.recommendedSize(totalRamGb)
            return TranslateGemmaSizingGuide.recommendedModelId(TranslationProviderType.OLLAMA, recommendedSize)
        }
    }

    class TranslationState : BaseState() {
        var providerType by enum(TranslationProviderType.OLLAMA)

        /**
         * Stored raw so an absent value can be distinguished from an explicit choice: that is what
         * makes the one-time migration in [routingMode] possible without a schema flag.
         */
        var routingModeName by string()
        var sourceLocaleTag by string("en")

        // Ollama defaults
        var ollamaBaseUrl by string("http://127.0.0.1:11434")
        var ollamaModel by string()
        var ollamaModelManuallySelected by property(false)
        var ollamaRuntimeMode by enum(OllamaRuntimeMode.AUTO)

        // Hugging Face defaults
        var huggingFaceBaseUrl by string("https://api-inference.huggingface.co")
        var huggingFaceModel by string()
        var huggingFaceApiToken by string("")

        /**
         * D18: languages the dataset measures as below the accepted bar are refused by default.
         * Absence of a measurement is treated as best-effort instead, so a language nobody judged
         * is not harder to translate than one the data says is bad.
         */
        var allowBelowBarTranslations by property(false)

        // Shared generation defaults
        var temperature by property(0.1f)
        var timeoutSeconds by property(45L)
        var retryCount by property(1)
        var removeAddedTrailingPeriod by property(true)
    }

    var providerType: TranslationProviderType
        get() = state.providerType
        set(value) {
            state.providerType = value
        }

    var sourceLocaleTag: String
        get() = state.sourceLocaleTag ?: "en"
        set(value) {
            state.sourceLocaleTag = value
        }

    var ollamaBaseUrl: String
        get() = state.ollamaBaseUrl ?: "http://127.0.0.1:11434"
        set(value) {
            state.ollamaBaseUrl = value
        }

    /**
     * D10: "no model selected" is a real, representable state. It is null rather than an empty
     * string or a deprecated fallback, so a caller cannot accidentally send a request to a model
     * this plugin never evaluated.
     */
    /** True once the user explicitly accepts translating languages measured below the bar. */
    fun allowBelowBarTranslations(): Boolean = state.allowBelowBarTranslations

    fun setAllowBelowBarTranslationsFromUi(value: Boolean) {
        state.allowBelowBarTranslations = value
    }

    var ollamaModel: String?
        get() {
            val storedModel = state.ollamaModel?.trim().orEmpty()
            // Auto-derived users follow the machine recommendation. Legacy detection is by
            // FAMILY, not by exact string, so `translategemma:4b-instruct-q4_K_M` on an
            // auto-derived user migrates too instead of quietly reaching a request.
            val isLegacyFourB = TranslateGemmaSizingGuide.sizeForModelId(storedModel) == TranslateGemmaSize.SIZE_4B
            if (!state.ollamaModelManuallySelected && (storedModel.isBlank() || isLegacyFourB)) {
                return defaultOllamaModelForMachine()
            }
            return storedModel.ifBlank { null }
        }
        set(value) {
            state.ollamaModel = value
            state.ollamaModelManuallySelected = true
        }

    /**
     * Persist what the settings UI actually shows, without inventing a value (D10).
     *
     * - empty selection clears the stored model *and* the manual flag, so "nothing selected" is
     *   reachable and a later hardware/app change can pick a model again;
     * - a value identical to the machine recommendation keeps an auto-derived user auto-derived;
     * - anything else is a deliberate choice and is pinned.
     */
    fun setOllamaModelFromUi(value: String?) {
        val trimmed = value?.trim().orEmpty()
        if (trimmed.isEmpty()) {
            state.ollamaModel = null
            state.ollamaModelManuallySelected = false
            return
        }
        if (!state.ollamaModelManuallySelected && trimmed == defaultOllamaModelForMachine()) {
            state.ollamaModel = trimmed
            return
        }
        state.ollamaModel = trimmed
        state.ollamaModelManuallySelected = true
    }

    var ollamaRuntimeMode: OllamaRuntimeMode
        get() = state.ollamaRuntimeMode
        set(value) {
            state.ollamaRuntimeMode = value
        }

    var huggingFaceBaseUrl: String
        get() = state.huggingFaceBaseUrl ?: "https://api-inference.huggingface.co"
        set(value) {
            state.huggingFaceBaseUrl = value
        }

    var huggingFaceModel: String
        get() {
            val stored = state.huggingFaceModel?.trim().orEmpty()
            // The old hardcoded default was the 4B repository, so a user who never touched this
            // field is still pointed at a family we never evaluated. A hand-typed custom 4B repo
            // is left alone: it is indistinguishable from a manual choice.
            if (stored == LEGACY_HF_DEFAULT_MODEL) {
                return "google/translategemma-12b-it"
            }
            return stored.ifBlank { "google/translategemma-12b-it" }
        }
        set(value) {
            state.huggingFaceModel = value
        }

    var huggingFaceToken: String
        get() = state.huggingFaceApiToken ?: ""
        set(value) {
            state.huggingFaceApiToken = value
        }

    var timeoutSecondsConfig: Long
        get() = state.timeoutSeconds
        set(value) {
            state.timeoutSeconds = value
        }

    var retryCountConfig: Int
        get() = state.retryCount
        set(value) {
            state.retryCount = value
        }

    var temperatureConfig: Float
        get() = state.temperature
        set(value) {
            state.temperature = value
        }

    var removeAddedTrailingPeriodConfig: Boolean
        get() = state.removeAddedTrailingPeriod
        set(value) {
            state.removeAddedTrailingPeriod = value
        }

    /**
     * E-1: the routing mode, with one-time migration for settings files written before modes
     * existed. A user who had explicitly picked a model is migrated to SPECIFIC with that model
     * unchanged (D8: manual selections are never silently changed); anyone on auto-derivation
     * lands on SMALL_HYBRID, the recommended default.
     */
    var routingMode: RoutingMode
        get() {
            val stored = state.routingModeName?.trim()?.takeIf { it.isNotEmpty() }
            if (stored != null) {
                return RoutingMode.entries.firstOrNull { it.name.equals(stored, ignoreCase = true) }
                    ?: RoutingMode.SMALL_HYBRID
            }
            return if (state.ollamaModelManuallySelected) RoutingMode.SPECIFIC else RoutingMode.SMALL_HYBRID
        }
        set(value) {
            state.routingModeName = value.name
        }

    /** The family id behind the persisted specific model, for SPECIFIC routing. */
    fun selectedFamilyId(): String? {
        val reference = activeModel() ?: return null
        return ModelCatalogGenerated.byProviderReference(reference)?.familyId
            ?: ModelCatalogGenerated.families.firstOrNull {
                it.hfRepoId.equals(reference, ignoreCase = true)
            }?.familyId
    }

    fun activeModel(): String? {
        return when (providerType) {
            TranslationProviderType.OLLAMA -> ollamaModel
            TranslationProviderType.HUGGING_FACE -> huggingFaceModel
        }
    }

    fun activeEndpoint(): String {
        return when (providerType) {
            TranslationProviderType.OLLAMA -> "${state.ollamaBaseUrl ?: "http://127.0.0.1:11434"}/api/generate"
            TranslationProviderType.HUGGING_FACE -> {
                val baseUrl = state.huggingFaceBaseUrl ?: "https://api-inference.huggingface.co"
                // Read through the property, not the raw state: the getter is what applies the
                // legacy-4B migration and the blank fallback (gate review 6, minor).
                "$baseUrl/models/$huggingFaceModel"
            }
        }
    }

    fun toggleProvider() {
        providerType = when (providerType) {
            TranslationProviderType.OLLAMA -> TranslationProviderType.HUGGING_FACE
            TranslationProviderType.HUGGING_FACE -> TranslationProviderType.OLLAMA
        }
    }

    fun hasHuggingFaceToken(): Boolean {
        return !state.huggingFaceApiToken.isNullOrBlank()
    }

    fun sourceLocaleTag(): String {
        return sourceLocaleTag
    }

    fun ollamaBaseUrl(): String {
        return ollamaBaseUrl
    }

    fun ollamaModel(): String? {
        return ollamaModel
    }

    fun ollamaRuntimeMode(): OllamaRuntimeMode {
        return ollamaRuntimeMode
    }

    fun huggingFaceBaseUrl(): String {
        return huggingFaceBaseUrl
    }

    fun huggingFaceModel(): String {
        return huggingFaceModel
    }

    fun huggingFaceToken(): String {
        return huggingFaceToken
    }

    fun requestTimeoutSeconds(): Long {
        return timeoutSecondsConfig
    }

    fun retryCount(): Int {
        return retryCountConfig
    }

    fun temperature(): Float {
        return temperatureConfig
    }

    fun removeAddedTrailingPeriod(): Boolean {
        return removeAddedTrailingPeriodConfig
    }
}
