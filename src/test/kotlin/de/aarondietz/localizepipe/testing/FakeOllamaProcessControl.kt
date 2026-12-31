package de.aarondietz.localizepipe.testing

import de.aarondietz.localizepipe.ollama.OllamaEndpoint
import de.aarondietz.localizepipe.ollama.OllamaEnsureResult
import de.aarondietz.localizepipe.ollama.OllamaProcessControl
import de.aarondietz.localizepipe.ollama.OllamaProcessSnapshot
import de.aarondietz.localizepipe.ollama.OllamaProcessState
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Deterministic test double for [OllamaProcessControl]. No filesystem, PATH, network or process
 * access. Tests can mutate [snapshot] and fire listeners, and inspect recorded off-EDT calls.
 */
class FakeOllamaProcessControl(
    initialSnapshot: OllamaProcessSnapshot = OllamaProcessSnapshot(
        state = OllamaProcessState.STOPPED,
        configuredEndpointBaseUrl = OllamaEndpoint.defaultBaseUrl(),
        binaryFound = true,
    ),
) : OllamaProcessControl {
    data class RefreshCall(val baseUrl: String?, val executablePath: String?)
    data class StartCall(val baseUrl: String, val executablePath: String?)
    data class EnsureCall(val baseUrl: String, val executablePath: String?, val cancelCalls: Int)

    private val listeners = CopyOnWriteArrayList<() -> Unit>()

    @Volatile
    var snapshot: OllamaProcessSnapshot = initialSnapshot

    val refreshCalls = CopyOnWriteArrayList<RefreshCall>()
    val startCalls = CopyOnWriteArrayList<StartCall>()
    val ensureCalls = CopyOnWriteArrayList<EnsureCall>()
    val stopCalls = CopyOnWriteArrayList<Boolean>()

    @Volatile
    var ensureResult: OllamaEnsureResult = OllamaEnsureResult.Available("0.40.7", startedByUs = true, external = false)
    @Volatile
    var manualResult: OllamaEnsureResult = OllamaEnsureResult.Available("0.40.7", startedByUs = true, external = false)
    @Volatile
    var stopResult: Boolean = false
    @Volatile
    var onRefresh: ((String?, String?) -> Unit)? = null
    @Volatile
    var onEnsure: ((String, String?) -> Unit)? = null
    @Volatile
    var ensureAction: ((String, String?, () -> Boolean) -> OllamaEnsureResult)? = null
    @Volatile
    var onManual: ((String, String?) -> Unit)? = null
    @Volatile
    var onStop: (() -> Unit)? = null

    override fun snapshot(): OllamaProcessSnapshot = snapshot

    override fun addListener(listener: () -> Unit): () -> Unit {
        listeners += listener
        return { listeners.remove(listener) }
    }

    override fun refreshStatus(baseUrlOverride: String?, executablePathOverride: String?) {
        refreshCalls += RefreshCall(baseUrlOverride, executablePathOverride)
        onRefresh?.invoke(baseUrlOverride, executablePathOverride)
    }

    override fun ensureRunning(
        baseUrl: String,
        executablePathOverride: String?,
        shouldCancel: () -> Boolean,
    ): OllamaEnsureResult {
        val cancelCalls = if (shouldCancel()) 1 else 0
        ensureCalls += EnsureCall(baseUrl, executablePathOverride, cancelCalls)
        onEnsure?.invoke(baseUrl, executablePathOverride)
        return ensureAction?.invoke(baseUrl, executablePathOverride, shouldCancel) ?: ensureResult
    }

    override fun startManually(baseUrlOverride: String, executablePathOverride: String?): OllamaEnsureResult {
        startCalls += StartCall(baseUrlOverride, executablePathOverride)
        onManual?.invoke(baseUrlOverride, executablePathOverride)
        return manualResult
    }

    override fun stopOwned(): Boolean {
        stopCalls += true
        onStop?.invoke()
        return stopResult
    }

    fun updateSnapshot(newSnapshot: OllamaProcessSnapshot) {
        snapshot = newSnapshot
        notifyListeners()
    }

    fun notifyListeners() {
        listeners.toList().forEach { runCatching { it.invoke() } }
    }
}
