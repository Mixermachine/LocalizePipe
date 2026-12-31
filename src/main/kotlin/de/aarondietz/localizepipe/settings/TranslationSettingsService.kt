package de.aarondietz.localizepipe.settings

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.*
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated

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
        internal const val OLLAMA_KEEP_ALIVE_MINUTES_MIN = 1
        internal const val OLLAMA_KEEP_ALIVE_MINUTES_MAX = 1440
        internal const val OLLAMA_KEEP_ALIVE_MINUTES_DEFAULT = 5
        private const val LEGACY_PROVIDER_HUGGING_FACE = "HUGGING_FACE"

        /** `providerMigratedAt` value meaning "migrated, notice already shown". */
        private const val ACKNOWLEDGED = -1L

        fun defaultOllamaModelForMachine(): String? {
            val totalRamGb = TranslateGemmaSizingGuide.detectTotalSystemRamGb()
            val recommendedSize = TranslateGemmaSizingGuide.recommendedSize(totalRamGb)
            return TranslateGemmaSizingGuide.recommendedModelId(recommendedSize)
        }
    }

    class TranslationState : BaseState() {
        /**
         * LEGACY. The file used to store an enum here. It is read once by
         * [migrateHuggingFaceProvider] and then cleared, because a value this plugin no longer
         * honours must not stay in the file pretending to mean something.
         */
        var providerType by string()

        /** When the provider migration ran; 0 means it never had to. Read by the one-time notice. */
        var providerMigratedAt by property(0L)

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
        var ollamaKeepAliveEnabled by property(false)
        var ollamaKeepAliveMinutes by property(OLLAMA_KEEP_ALIVE_MINUTES_DEFAULT)

        // Local Ollama process management (additive keys; old files load with these defaults).
        var ollamaAutoStartEnabled by property(false)
        var ollamaExecutablePath by string()
        var ollamaStopOwnedOnExit by property(true)

        var sourceOrderSyncEnabled by property(false)
        var commitPreflightEnabled by property(false)

        // LEGACY, erased on load: the removed second provider's three keys. Declared so the values
        // can be DELETED from existing files — dropping the properties would leave a stored API
        // token in localizepipe.xml forever, unread and unerasable.
        var huggingFaceBaseUrl by string()
        var huggingFaceModel by string()
        var huggingFaceApiToken by string()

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

    fun ollamaKeepAliveEnabled(): Boolean = state.ollamaKeepAliveEnabled

    fun setOllamaKeepAliveEnabledFromUi(value: Boolean) {
        state.ollamaKeepAliveEnabled = value
    }

    fun ollamaKeepAliveMinutes(): Int {
        val minutes = state.ollamaKeepAliveMinutes
        return if (minutes in OLLAMA_KEEP_ALIVE_MINUTES_MIN..OLLAMA_KEEP_ALIVE_MINUTES_MAX) {
            minutes
        } else {
            OLLAMA_KEEP_ALIVE_MINUTES_DEFAULT
        }
    }

    fun setOllamaKeepAliveMinutesFromUi(value: Int) {
        state.ollamaKeepAliveMinutes = value.coerceIn(
            OLLAMA_KEEP_ALIVE_MINUTES_MIN,
            OLLAMA_KEEP_ALIVE_MINUTES_MAX,
        )
    }

    fun ollamaKeepAliveSeconds(): Long? = if (ollamaKeepAliveEnabled()) {
        ollamaKeepAliveMinutes() * 60L
    } else {
        null
    }

    fun autoStartLocalOllamaEnabled(): Boolean = state.ollamaAutoStartEnabled

    /** Pure state mutation: never resolves or calls OllamaProcessService (light-test safe). */
    fun setAutoStartLocalOllamaEnabledFromUi(value: Boolean) {
        state.ollamaAutoStartEnabled = value
    }

    fun ollamaExecutablePath(): String = state.ollamaExecutablePath?.trim().orEmpty()

    /** Blank means auto-detect. Preserves spaces; surrounding quotes are rejected by the locator. */
    fun setOllamaExecutablePathFromUi(value: String?) {
        state.ollamaExecutablePath = value?.trim().orEmpty()
    }

    fun stopOwnedOllamaOnExit(): Boolean = state.ollamaStopOwnedOnExit

    /** Pure state mutation: never resolves or calls OllamaProcessService (light-test safe). */
    fun setStopOwnedOllamaOnExitFromUi(value: Boolean) {
        state.ollamaStopOwnedOnExit = value
    }

    fun sourceOrderSyncEnabled(): Boolean = state.sourceOrderSyncEnabled

    fun setSourceOrderSyncEnabledFromUi(value: Boolean) {
        state.sourceOrderSyncEnabled = value
    }

    fun commitPreflightEnabled(): Boolean = state.commitPreflightEnabled

    fun setCommitPreflightEnabledFromUi(value: Boolean) {
        state.commitPreflightEnabled = value
    }

    /**
     * True when a file was migrated away from Hugging Face and the notice has not been dismissed.
     *
     * NOT WIRED YET: no surface calls this. The settings rebuild (phase 3) shows the one-time notice
     * and calls [acknowledgeProviderMigration]; until then the flag is written and unread, which is
     * why the state value distinguishes the two cases rather than reusing 0.
     */
    fun wasMigratedFromHuggingFace(): Boolean = state.providerMigratedAt > 0L

    fun acknowledgeProviderMigration() {
        // -1, not 0: "migrated and dismissed" must stay distinguishable from "never migrated", or a
        // second migration event would be silently unshowable.
        state.providerMigratedAt = ACKNOWLEDGED
        // The notice is shown once; that promise must survive a kill right after it appears, which is
        // the same reason the onboarding store flushes on its own decisions.
        val application = ApplicationManager.getApplication() ?: return
        if (application.isUnitTestMode) return
        if (application.isDispatchThread) {
            application.saveSettings()
        } else {
            application.invokeLater { application.saveSettings() }
        }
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
     * The stored routing mode, with no read-time inference.
     *
     * "A manually chosen model means SPECIFIC" used to be recomputed on every read. That made the
     * mode a function of an unrelated field, so it could not be set explicitly in Settings and
     * could not be read back — and `SMALL_HYBRID` silently stopped using a model the user had
     * chosen. The inference is now materialised ONCE, on load, by
     * [migrateManuallySelectedModelToSpecific] (D8: a manual choice is never silently changed), and
     * a fresh installation gets the recommended default.
     */
    var routingMode: RoutingMode
        get() {
            val stored = state.routingModeName?.trim()?.takeIf { it.isNotEmpty() }
                ?: return RoutingMode.SMALL_HYBRID
            val parsed = RoutingMode.entries.firstOrNull { it.name.equals(stored, ignoreCase = true) }
                // A non-blank value that does not parse (renamed constant, hand-edited file, a value
                // from a newer build) must not silently drop a manually chosen model into a hybrid
                // it will never be read from. Same rule as the migration, applied on read.
                ?: return if (state.ollamaModelManuallySelected) RoutingMode.SPECIFIC else RoutingMode.SMALL_HYBRID
            // Extended hybrid is hidden from the wizard and the settings page until the heavy
            // families are measured: a stored EXTENDED from an earlier build resolves to Small
            // hybrid, which routes exactly the same measured small families at this delivery.
            return if (parsed == RoutingMode.EXTENDED_HYBRID) RoutingMode.SMALL_HYBRID else parsed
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

    fun activeModel(): String? = ollamaModel

    fun activeEndpoint(): String = "${state.ollamaBaseUrl ?: "http://127.0.0.1:11434"}/api/generate"

    /**
     * D1: one provider. A file written while the plugin still offered Hugging Face is migrated on
     * load, once, and the removed provider's keys are erased rather than left behind.
     */
    override fun loadState(state: TranslationState) {
        super.loadState(state)
        val migrated = migrateHuggingFaceProvider()
        val materialised = migrateManuallySelectedModelToSpecific()
        if (migrated || materialised) {
            // Writing state during load is only half the job: without a flush the erased token and
            // the materialised mode live in memory until the platform's next save, so a crash
            // would resurrect both - the token included, which is the one thing this must not do.
            runCatching { ApplicationManager.getApplication()?.saveSettings() }
        }
    }

    /**
     * Before modes were stored, "the user picked a model" implied SPECIFIC. Storing that once keeps
     * their behaviour unchanged while it is still true, and afterwards the mode is whatever the
     * user sets — which is what makes Settings able to offer the two hybrids.
     */
    private fun migrateManuallySelectedModelToSpecific(): Boolean {
        if (!state.routingModeName.isNullOrBlank()) return false
        if (!state.ollamaModelManuallySelected) return false
        // The manual flag with a blank model is the explicit "nothing selected" state (D10). It is
        // not a request for SPECIFIC: materialising it there would create a mode that can never
        // translate a row.
        if (state.ollamaModel.isNullOrBlank()) return false
        state.routingModeName = RoutingMode.SPECIFIC.name
        return true
    }

    private fun migrateHuggingFaceProvider(): Boolean {
        val stored = state.providerType?.trim()?.uppercase().orEmpty()
        val hadHuggingFaceSettings = !state.huggingFaceModel.isNullOrBlank() ||
            !state.huggingFaceApiToken.isNullOrBlank() ||
            !state.huggingFaceBaseUrl.isNullOrBlank()
        if (stored.isEmpty() && !hadHuggingFaceSettings) return false
        // A user who configured Hugging Face but had switched the radio back to Ollama still owned
        // a token, and the removal still affected them; gating the notice on the radio alone hid it.
        if ((stored == LEGACY_PROVIDER_HUGGING_FACE || hadHuggingFaceSettings) &&
            state.providerMigratedAt == 0L
        ) {
            state.providerMigratedAt = System.currentTimeMillis()
        }
        // Cleared either way, and not only when the provider was Hugging Face: the token is a
        // secret, and the plugin that could use it no longer exists.
        state.providerType = null
        state.huggingFaceBaseUrl = null
        state.huggingFaceModel = null
        state.huggingFaceApiToken = null
        return true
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


internal data class GenerationSettingsSnapshot(
    val timeoutSeconds: Long,
    val retryCount: Int,
    val temperature: Float,
    val removeAddedTrailingPeriod: Boolean,
    val allowBelowBarTranslations: Boolean,
    val ollamaKeepAliveEnabled: Boolean,
    val ollamaKeepAliveMinutes: Int,
)

internal fun TranslationSettingsService.captureGenerationSettings(): GenerationSettingsSnapshot =
    GenerationSettingsSnapshot(
        timeoutSeconds = requestTimeoutSeconds(),
        retryCount = retryCount(),
        temperature = temperature(),
        removeAddedTrailingPeriod = removeAddedTrailingPeriod(),
        allowBelowBarTranslations = allowBelowBarTranslations(),
        ollamaKeepAliveEnabled = ollamaKeepAliveEnabled(),
        ollamaKeepAliveMinutes = ollamaKeepAliveMinutes(),
    )

internal fun TranslationSettingsService.applyGenerationSettings(snapshot: GenerationSettingsSnapshot) {
    timeoutSecondsConfig = snapshot.timeoutSeconds
    retryCountConfig = snapshot.retryCount
    temperatureConfig = snapshot.temperature
    removeAddedTrailingPeriodConfig = snapshot.removeAddedTrailingPeriod
    setAllowBelowBarTranslationsFromUi(snapshot.allowBelowBarTranslations)
    setOllamaKeepAliveEnabledFromUi(snapshot.ollamaKeepAliveEnabled)
    setOllamaKeepAliveMinutesFromUi(snapshot.ollamaKeepAliveMinutes)
}
