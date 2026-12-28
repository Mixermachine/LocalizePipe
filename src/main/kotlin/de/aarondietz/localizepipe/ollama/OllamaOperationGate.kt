package de.aarondietz.localizepipe.ollama

import com.intellij.openapi.components.service
import com.intellij.openapi.application.ApplicationManager

/**
 * The user-initiated operations that are allowed to auto-start a local Ollama process when the
 * opt-in setting is on. Passive reads/refreshes are deliberately absent.
 */
enum class OllamaAutoStartTrigger {
    TOOL_WINDOW_TRANSLATE,
    SETTINGS_TEST,
    MODELS_DOWNLOAD,
    MODELS_REMOVE,
    ONBOARDING_TARGET,
    ONBOARDING_VERIFY,
    ONBOARDING_DOWNLOAD,
    MCP_TRANSLATE,
}

sealed interface OllamaGateResult {
    data class Available(
        val version: String?,
        val startedByUs: Boolean,
        val external: Boolean,
    ) : OllamaGateResult

    data class Failed(val reason: String) : OllamaGateResult
    data object Skipped : OllamaGateResult
    data object Cancelled : OllamaGateResult
    data object NotManaged : OllamaGateResult
}

/**
 * Blocking auto-start gate for background threads.
 *
 * Only a managed local endpoint can be started. Auto-start runs only when the opt-in flag is on
 * (or the action is explicitly manual); remote/unsupported endpoints and disabled auto-start skip
 * without spawning anything. Read-only/passive paths never call this.
 */
object OllamaOperationGate {
    fun ensureAvailable(
        baseUrl: String,
        executablePathOverride: String?,
        autoStartEnabled: Boolean,
        trigger: OllamaAutoStartTrigger,
        manual: Boolean = false,
        shouldCancel: () -> Boolean = { false },
        starterProvider: () -> OllamaProcessStarter? = { productionOllamaProcessStarter() },
    ): OllamaGateResult {
        if (shouldCancel()) return OllamaGateResult.Cancelled
        val parsed = OllamaEndpoint.parseManaged(baseUrl)
        if (parsed !is ManagedEndpointResult.Managed) return OllamaGateResult.NotManaged
        if (!manual && !autoStartEnabled) return OllamaGateResult.Skipped
        val starter = starterProvider() ?: return OllamaGateResult.Failed(
            "Local Ollama process management is unavailable.",
        )
        val outcome = if (manual) {
            if (shouldCancel()) return OllamaGateResult.Cancelled
            starter.startManually(parsed.endpoint.baseUrl, executablePathOverride)
        } else {
            starter.ensureRunning(parsed.endpoint.baseUrl, executablePathOverride, shouldCancel)
        }
        return when (outcome) {
            is OllamaEnsureResult.Available -> OllamaGateResult.Available(
                version = outcome.version,
                startedByUs = outcome.startedByUs,
                external = outcome.external,
            )
            is OllamaEnsureResult.Failed -> OllamaGateResult.Failed(outcome.reason)
            OllamaEnsureResult.Cancelled -> OllamaGateResult.Cancelled
            OllamaEnsureResult.NotManaged -> OllamaGateResult.NotManaged
        }
    }
}

internal fun productionOllamaProcessControl(): OllamaProcessControl? =
    runCatching { service<OllamaProcessService>() }.getOrNull()

internal fun productionOllamaProcessStarter(): OllamaProcessStarter? =
    productionOllamaProcessControl() as? OllamaProcessStarter

internal fun OllamaGateResult.isCancellationLike(): Boolean =
    this is OllamaGateResult.Cancelled || this is OllamaGateResult.NotManaged || this is OllamaGateResult.Skipped

/** Adds the product's standard start-failure prefix once, redacting credentials/query text. */
internal fun startFailureMessage(reason: String): String {
    val trimmed = OllamaEndpoint.sanitizeForMessage(reason).trim()
    if (trimmed.isEmpty()) return "Could not start Ollama: unknown error."
    return if (trimmed.startsWith("Could not start Ollama", ignoreCase = true)) {
        trimmed
    } else {
        "Could not start Ollama: $trimmed"
    }
}
