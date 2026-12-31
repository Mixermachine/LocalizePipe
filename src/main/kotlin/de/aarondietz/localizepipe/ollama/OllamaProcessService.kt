package de.aarondietz.localizepipe.ollama

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import java.net.Socket
import java.nio.file.Path
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

enum class OllamaProcessState {
    UNMANAGED,
    STOPPED,
    PROBING,
    STARTING,
    RUNNING_OWNED,
    RUNNING_EXTERNAL,
    STOPPING,
    FAILED,
}

data class OllamaProcessSnapshot(
    val state: OllamaProcessState,
    val configuredEndpointBaseUrl: String,
    val ownedEndpointBaseUrl: String? = null,
    val ownedPid: Long? = null,
    val version: String? = null,
    val binaryFound: Boolean = false,
    val executablePath: String? = null,
    val executableSource: OllamaBinarySource? = null,
    val binaryError: String? = null,
    val lastError: String? = null,
    val logTail: List<String> = emptyList(),
    val busy: Boolean = false,
    val disposed: Boolean = false,
)

sealed interface OllamaEnsureResult {
    data class Available(
        val version: String?,
        val startedByUs: Boolean,
        val external: Boolean,
    ) : OllamaEnsureResult

    data class Failed(val reason: String) : OllamaEnsureResult
    data object Cancelled : OllamaEnsureResult
    data object NotManaged : OllamaEnsureResult
}

/**
 * UI/service seam for local Ollama process management. All methods except [snapshot] and
 * [addListener] are blocking, background-thread-only operations; UI callers run them on pooled
 * threads and observe [snapshot] from the EDT.
 */
interface OllamaProcessStarter {
    fun ensureRunning(
        baseUrl: String,
        executablePathOverride: String?,
        shouldCancel: () -> Boolean = { false },
    ): OllamaEnsureResult

    fun startManually(
        baseUrlOverride: String,
        executablePathOverride: String? = null,
    ): OllamaEnsureResult
}

interface OllamaProcessControl : OllamaProcessStarter {
    fun snapshot(): OllamaProcessSnapshot
    fun addListener(listener: () -> Unit): () -> Unit
    fun refreshStatus(baseUrlOverride: String? = null, executablePathOverride: String? = null)
    fun stopOwned(): Boolean
}

/**
 * Single app-level owner of an Ollama daemon started by LocalizePipe.
 *
 * Ownership exists only through the live process handle held here; no PID files, no adoption
 * across restarts, external processes are never signalled. A start operation runs on its own
 * daemon thread so one caller cancelling its wait does not abort an in-flight start.
 */
@Service(Service.Level.APP)
class OllamaProcessService internal constructor(
    private val settingsProvider: () -> TranslationSettingsService?,
    private val locator: OllamaBinaryLocator,
    private val probe: OllamaProbe,
    private val runner: OllamaProcessRunner,
    private val isDispatchThread: () -> Boolean,
    private val startTimeoutMs: Long,
    private val pollIntervalMs: Long,
    private val stopGraceMs: Long,
    private val forceWaitMs: Long,
    private val disposeWaitMs: Long,
) : Disposable, OllamaProcessControl {
    @Suppress("unused")
    constructor() : this(
        settingsProvider = { runCatching { service<TranslationSettingsService>() }.getOrNull() },
        locator = OllamaBinaryLocator(),
        probe = OllamaEndpointProbe,
        runner = SystemOllamaProcessRunner(),
        isDispatchThread = { ApplicationManager.getApplication()?.isDispatchThread == true },
        startTimeoutMs = 30_000L,
        pollIntervalMs = 250L,
        stopGraceMs = 750L,
        forceWaitMs = 500L,
        disposeWaitMs = 2_000L,
    )

    private val lock = Any()

    private var state: OllamaProcessState = OllamaProcessState.STOPPED
    private var configuredEndpointBaseUrl: String = OllamaEndpoint.defaultBaseUrl()
    private var ownedHandle: OllamaProcessHandle? = null
    private var ownedEndpoint: LocalOllamaEndpoint? = null
    private var ownedEndpointUrl: String? = null
    private var ownedStopPolicyAtStart: Boolean = true
    private var version: String? = null
    private var binaryFound: Boolean = false
    private var executablePath: String? = null
    private var executableSource: OllamaBinarySource? = null
    private var binaryError: String? = null
    private var lastError: String? = null
    private val logLines = ArrayDeque<String>()
    private var logChars = 0
    private var disposed = false
    private var refreshGeneration = 0L

    private var activeJob: StartJob? = null
    private var stopInProgress = false

    private val listeners = CopyOnWriteArrayList<() -> Unit>()
    private val activeProbeSockets = CopyOnWriteArrayList<Socket>()

    private class StartJob(
        val targetKey: String,
        val endpointBaseUrl: String,
        val executablePathOverride: String?,
    ) {
        val completion = CountDownLatch(1)
        @Volatile var stopRequested: Boolean = false
        @Volatile var spawnedHandle: OllamaProcessHandle? = null
        @Volatile var result: OllamaEnsureResult? = null
    }

    override fun snapshot(): OllamaProcessSnapshot {
        synchronized(lock) {
            pruneDeadOwnedIfIdleLocked()
            val ownedAlive = ownedAliveLocked()
            val busy = activeJob != null || state == OllamaProcessState.STOPPING
            return OllamaProcessSnapshot(
                state = state,
                configuredEndpointBaseUrl = configuredEndpointBaseUrl,
                ownedEndpointBaseUrl = if (ownedAlive) ownedEndpointUrl else null,
                ownedPid = if (ownedAlive) ownedHandle?.pid else null,
                version = version,
                binaryFound = binaryFound,
                executablePath = executablePath,
                executableSource = executableSource,
                binaryError = binaryError,
                lastError = lastError,
                logTail = logLines.toList(),
                busy = busy,
                disposed = disposed,
            )
        }
    }

    override fun addListener(listener: () -> Unit): () -> Unit {
        if (disposed) return {}
        listeners += listener
        return { listeners.remove(listener) }
    }

    private fun notifyListeners() {
        val copy = listeners.toList()
        for (listener in copy) {
            runCatching { listener.invoke() }
        }
    }

    private fun ensureBackgroundThread() {
        check(!isDispatchThread()) {
            "Ollama process operations must not run on the Swing event dispatch thread."
        }
    }

    // ------------------------------------------------------------------ settings/policy helpers

    private fun readStopPolicyBestEffort(): Boolean {
        val cached = synchronized(lock) { ownedStopPolicyAtStart }
        return runCatching { settingsProvider()?.stopOwnedOllamaOnExit() }.getOrNull() ?: cached
    }

    private fun currentStoredBaseUrl(): String =
        runCatching { settingsProvider()?.ollamaBaseUrl() }.getOrNull() ?: OllamaEndpoint.defaultBaseUrl()

    private fun currentStoredExecutablePath(): String =
        runCatching { settingsProvider()?.ollamaExecutablePath() }.getOrNull().orEmpty()

    private fun displayBaseUrl(baseUrl: String?): String {
        val raw = baseUrl?.trim().orEmpty().ifBlank { OllamaEndpoint.defaultBaseUrl() }
        return when (val parsed = OllamaEndpoint.parseManaged(raw)) {
            is ManagedEndpointResult.Managed -> parsed.endpoint.baseUrl
            is ManagedEndpointResult.NotManaged -> OllamaEndpoint.sanitizeForMessage(OllamaEndpoint.normalizedDisplayUrl(raw))
        }
    }

    private fun redactAndBound(text: String?, maxChars: Int = 400): String {
        val sanitized = OllamaEndpoint.sanitizeForMessage(text.orEmpty())
        return sanitized.filter { it == '\n' || it == '\t' || it.code >= 32 }.take(maxChars)
    }

    // ------------------------------------------------------------------ probing/status

    /**
     * Passive status refresh: never starts a process. One probe uses the same bounded raw-socket
     * implementation as start. The cached snapshot is updated under lock and listeners are
     * notified outside the lock.
     */
    override fun refreshStatus(baseUrlOverride: String?, executablePathOverride: String?) {
        ensureBackgroundThread()
        val requestedBase = baseUrlOverride ?: currentStoredBaseUrl()
        val requestedPath = executablePathOverride ?: currentStoredExecutablePath()
        val endpoint: LocalOllamaEndpoint?
        val generation: Long
        var skipWork = false
        var shouldNotify = false
        synchronized(lock) {
            if (disposed) return
            configuredEndpointBaseUrl = displayBaseUrl(requestedBase)
            if (activeJob != null) {
                // A start/stop operation owns the state; do not stomp its progress display.
                return
            }
            generation = ++refreshGeneration
            if (ownedAliveLocked()) {
                state = OllamaProcessState.RUNNING_OWNED
                ownedEndpointUrl = ownedEndpoint?.baseUrl ?: ownedEndpointUrl
                skipWork = true
                shouldNotify = true
            } else {
                state = OllamaProcessState.PROBING
                lastError = null
                version = null
                shouldNotify = true
            }
        }
        if (shouldNotify) notifyListeners()
        if (skipWork) return
        closeActiveProbeSockets()
        val parsed = OllamaEndpoint.parseManaged(requestedBase)
        if (parsed !is ManagedEndpointResult.Managed) {
            synchronized(lock) {
                if (generation == refreshGeneration && activeJob == null && !disposed) {
                    state = OllamaProcessState.UNMANAGED
                    version = null
                    lastError = null
                    binaryFound = false
                    executablePath = null
                    executableSource = null
                    binaryError = null
                }
            }
            notifyListeners()
            return
        }
        endpoint = parsed.endpoint
        val lookup = locator.find(requestedPath)
        val probeResult = runProbe(endpoint.baseUrl) {
            isDisposed() || synchronized(lock) { generation != refreshGeneration || activeJob != null }
        }
        var applied = false
        synchronized(lock) {
            if (generation == refreshGeneration && activeJob == null && !disposed) {
                applyBinaryLookupLocked(lookup)
                when (probeResult) {
                    is ProbeResult.OllamaVersion -> {
                        state = OllamaProcessState.RUNNING_EXTERNAL
                        version = probeResult.version
                        lastError = null
                    }
                    else -> {
                        state = OllamaProcessState.STOPPED
                        version = null
                        lastError = null
                    }
                }
                applied = true
            }
        }
        if (applied) notifyListeners()
    }

    private fun runProbe(baseUrl: String, shouldCancel: () -> Boolean): ProbeResult {
        val current = AtomicReference<Socket?>(null)
        return try {
            probe.probe(
                baseUrl,
                { shouldCancel() },
                { socket ->
                    if (socket == null) {
                        current.getAndSet(null)?.let { activeProbeSockets.remove(it) }
                    } else {
                        activeProbeSockets.add(socket)
                        current.set(socket)
                        if (shouldCancel()) closeSocketQuietly(socket)
                    }
                },
            )
        } finally {
            current.getAndSet(null)?.let { activeProbeSockets.remove(it) }
        }
    }

    private fun closeActiveProbeSockets() {
        val copy = activeProbeSockets.toList()
        activeProbeSockets.clear()
        for (socket in copy) closeSocketQuietly(socket)
    }

    private fun closeSocketQuietly(socket: Socket) {
        runCatching { socket.close() }
    }

    private fun isDisposed(): Boolean = synchronized(lock) { disposed }

    // ------------------------------------------------------------------ start/ensure

    override fun startManually(
        baseUrlOverride: String,
        executablePathOverride: String?,
    ): OllamaEnsureResult {
        ensureBackgroundThread()
        val parsed = OllamaEndpoint.parseManaged(baseUrlOverride)
        if (parsed !is ManagedEndpointResult.Managed) return OllamaEnsureResult.NotManaged
        return startOrJoin(parsed.endpoint.baseUrl, executablePathOverride, shouldCancel = { false })
    }

    override fun ensureRunning(
        baseUrl: String,
        executablePathOverride: String?,
        shouldCancel: () -> Boolean,
    ): OllamaEnsureResult {
        ensureBackgroundThread()
        val parsed = OllamaEndpoint.parseManaged(baseUrl)
        if (parsed !is ManagedEndpointResult.Managed) return OllamaEnsureResult.NotManaged
        return startOrJoin(parsed.endpoint.baseUrl, executablePathOverride, shouldCancel)
    }

    private fun startOrJoin(
        endpointBaseUrl: String,
        executablePathOverride: String?,
        shouldCancel: () -> Boolean,
    ): OllamaEnsureResult {
        val key = endpointBaseUrl + "\u0000" + executablePathOverride?.trim().orEmpty()
        while (true) {
            if (shouldCancel()) return OllamaEnsureResult.Cancelled
            var createdJob: StartJob? = null
            var jobToWait: StartJob? = null
            var waitingForStop = false
            synchronized(lock) {
                if (disposed) return OllamaEnsureResult.Failed("LocalizePipe is shutting down; Ollama cannot be started.")
                if (stopInProgress) {
                    waitingForStop = true
                } else {
                    val active = activeJob
                    if (active != null) {
                        jobToWait = active
                    } else {
                        val job = StartJob(key, endpointBaseUrl, executablePathOverride)
                        activeJob = job
                        createdJob = job
                        jobToWait = job
                        refreshGeneration++
                        configuredEndpointBaseUrl = endpointBaseUrl
                        lastError = null
                    }
                }
            }
            if (waitingForStop) {
                val slice = minOf(pollIntervalMs.coerceAtLeast(1L), 25L)
                try {
                    Thread.sleep(slice)
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    return OllamaEnsureResult.Cancelled
                }
                continue
            }
            val job = jobToWait ?: continue
            if (createdJob != null) {
                closeActiveProbeSockets()
                val thread = Thread({ runStartJob(createdJob!!) }, "LocalizePipe-Ollama-start")
                thread.isDaemon = true
                thread.start()
                notifyListeners()
            }
            val result = awaitJob(job, shouldCancel)
            if (job.targetKey == key) {
                return result
            }
            // Waited for a start aimed at another endpoint: serialize after it, then apply the
            // desired endpoint (the next iteration either joins a new job or starts/switch one).
            if (result is OllamaEnsureResult.Cancelled) return result
            if (result is OllamaEnsureResult.NotManaged) return result
        }
    }

    private fun awaitJob(job: StartJob, shouldCancel: () -> Boolean): OllamaEnsureResult {
        val slice = minOf(pollIntervalMs.coerceAtLeast(1L), 25L)
        while (true) {
            if (shouldCancel()) return OllamaEnsureResult.Cancelled
            if (job.completion.await(slice, TimeUnit.MILLISECONDS)) {
                return job.result ?: OllamaEnsureResult.Failed("Ollama start did not produce a result.")
            }
            if (isDisposed()) return OllamaEnsureResult.Cancelled
        }
    }

    private fun runStartJob(job: StartJob) {
        var finalResult: OllamaEnsureResult = OllamaEnsureResult.Failed("Ollama start did not complete.")
        try {
            finalResult = executeStart(job)
        } catch (error: Throwable) {
            val message = "Could not start Ollama: ${redactAndBound(error.message ?: error.javaClass.simpleName)}"
            val handle = job.spawnedHandle
            if (handle != null) {
                terminateProcessTree(handle, stopGraceMs, forceWaitMs)
                job.spawnedHandle = null
            }
            synchronized(lock) {
                if (ownedHandle === handle) clearOwnedLocked()
                lastError = if (job.stopRequested || disposed) null else message
                state = if (job.stopRequested || disposed) OllamaProcessState.STOPPED else OllamaProcessState.FAILED
            }
            finalResult = if (job.stopRequested || disposed) OllamaEnsureResult.Cancelled else OllamaEnsureResult.Failed(message)
        } finally {
            synchronized(lock) {
                job.result = finalResult
                if (activeJob === job) activeJob = null
            }
            // Notify before releasing waiters: once awaitJob returns, no late listener callback
            // from this start job may race a caller that already removed its listener or stopped.
            notifyListeners()
            job.completion.countDown()
        }
    }

    private fun executeStart(job: StartJob): OllamaEnsureResult {
        val parsed = OllamaEndpoint.parseManaged(job.endpointBaseUrl)
        if (parsed !is ManagedEndpointResult.Managed) return OllamaEnsureResult.NotManaged
        val endpoint = parsed.endpoint

        // If an owned process is alive on another endpoint, stop it before switching endpoints.
        val oldHandle = synchronized(lock) {
            if (job.stopRequested || disposed) return OllamaEnsureResult.Cancelled
            configuredEndpointBaseUrl = endpoint.baseUrl
            if (ownedAliveLocked() && ownedEndpoint?.baseUrl != endpoint.baseUrl) {
                state = OllamaProcessState.STOPPING
                ownedHandle
            } else {
                null
            }
        }
        if (oldHandle != null) {
            notifyListeners()
            terminateProcessTree(oldHandle, stopGraceMs, forceWaitMs)
            synchronized(lock) {
                if (ownedHandle === oldHandle) clearOwnedLocked()
                if (job.stopRequested || disposed) {
                    state = OllamaProcessState.STOPPED
                }
            }
            notifyListeners()
            if (job.stopRequested || disposed) return OllamaEnsureResult.Cancelled
        }

        // Reuse an owned process already serving this exact endpoint after confirming it answers.
        val reuseHandle = synchronized(lock) {
            if (ownedAliveLocked() && ownedEndpoint?.baseUrl == endpoint.baseUrl) ownedHandle else null
        }
        if (reuseHandle != null) {
            val probeResult = runProbe(endpoint.baseUrl) { job.stopRequested || isDisposed() }
            if (job.stopRequested || isDisposed()) return OllamaEnsureResult.Cancelled
            if (probeResult is ProbeResult.OllamaVersion) {
                synchronized(lock) {
                    state = OllamaProcessState.RUNNING_OWNED
                    version = probeResult.version
                    lastError = null
                    ownedEndpointUrl = endpoint.baseUrl
                }
                notifyListeners()
                return OllamaEnsureResult.Available(probeResult.version, startedByUs = true, external = false)
            }
            val error = "LocalizePipe-started Ollama is running at ${endpoint.baseUrl} but did not answer the version check."
            synchronized(lock) {
                state = OllamaProcessState.RUNNING_OWNED
                lastError = null
            }
            notifyListeners()
            return OllamaEnsureResult.Failed(error)
        }

        // Probe first: an already-answering external daemon is reused even when no executable
        // can be located, and never spawn over a listener that may be another service.
        synchronized(lock) {
            state = OllamaProcessState.PROBING
            lastError = null
            version = null
        }
        notifyListeners()
        val preProbe = runProbe(endpoint.baseUrl) { job.stopRequested || isDisposed() }
        if (job.stopRequested || isDisposed()) {
            synchronized(lock) { state = OllamaProcessState.STOPPED }
            notifyListeners()
            return OllamaEnsureResult.Cancelled
        }
        when (preProbe) {
            is ProbeResult.OllamaVersion -> {
                synchronized(lock) {
                    state = OllamaProcessState.RUNNING_EXTERNAL
                    version = preProbe.version
                    lastError = null
                }
                notifyListeners()
                return OllamaEnsureResult.Available(preProbe.version, startedByUs = false, external = true)
            }
            ProbeResult.ConnectionRefused -> Unit
            else -> {
                val message = preProbeFailureMessage(endpoint.baseUrl, preProbe)
                synchronized(lock) {
                    state = OllamaProcessState.FAILED
                    lastError = message
                    version = null
                }
                notifyListeners()
                return OllamaEnsureResult.Failed(message)
            }
        }

        // Resolve executable only once a local spawn is actually needed.
        val effectivePathOverride = job.executablePathOverride
        val effectivePath = if (effectivePathOverride != null) effectivePathOverride else currentStoredExecutablePath()
        val lookup = locator.find(effectivePath)
        if (job.stopRequested || isDisposed()) {
            synchronized(lock) { state = OllamaProcessState.STOPPED }
            notifyListeners()
            return OllamaEnsureResult.Cancelled
        }
        synchronized(lock) {
            applyBinaryLookupLocked(lookup)
            if (lookup !is BinaryLookupResult.Found) {
                val message = locator.notFoundMessage(lookup as BinaryLookupResult.NotFound)
                lastError = redactAndBound(message)
                state = OllamaProcessState.FAILED
                version = null
            }
        }
        notifyListeners()
        if (lookup !is BinaryLookupResult.Found) {
            val notFound = lookup as BinaryLookupResult.NotFound
            return OllamaEnsureResult.Failed(locator.notFoundMessage(notFound))
        }

        if (job.stopRequested || isDisposed()) {
            synchronized(lock) { state = OllamaProcessState.STOPPED }
            notifyListeners()
            return OllamaEnsureResult.Cancelled
        }

        val homeDir = runCatching { Path.of(System.getProperty("user.home")).takeIf { it.toFile().isDirectory } }.getOrNull()
        val handle: OllamaProcessHandle = try {
            runner.start(
                command = listOf(lookup.path.toString(), "serve"),
                environment = mapOf("OLLAMA_HOST" to endpoint.ollamaHostEnv),
                workingDir = homeDir,
                onLine = { line -> appendLogLine(line) },
            )
        } catch (error: Throwable) {
            val message = "Could not start Ollama: ${redactAndBound(error.message ?: error.javaClass.simpleName)}"
            synchronized(lock) {
                state = OllamaProcessState.FAILED
                lastError = message
                version = null
            }
            notifyListeners()
            return OllamaEnsureResult.Failed(message)
        }
        job.spawnedHandle = handle
        val policyAtStart = readStopPolicyBestEffort()
        val abortImmediately: Boolean
        synchronized(lock) {
            ownedHandle = handle
            ownedEndpoint = endpoint
            ownedEndpointUrl = endpoint.baseUrl
            ownedStopPolicyAtStart = policyAtStart
            state = OllamaProcessState.STARTING
            version = null
            lastError = null
            abortImmediately = job.stopRequested || disposed
        }
        notifyListeners()
        if (abortImmediately) {
            return abortSpawnedJob(job, handle)
        }

        val deadline = System.nanoTime() + startTimeoutMs * 1_000_000L
        while (true) {
            if (job.stopRequested || isDisposed()) {
                return abortSpawnedJob(job, handle)
            }
            if (!runCatching { handle.isAlive }.getOrDefault(false)) {
                val exitCode = handle.exitCodeOrNull
                terminateProcessTree(handle, stopGraceMs, forceWaitMs)
                job.spawnedHandle = null
                synchronized(lock) {
                    if (ownedHandle === handle) clearOwnedLocked()
                }
                if (job.stopRequested || isDisposed()) {
                    synchronized(lock) {
                        state = OllamaProcessState.STOPPED
                        lastError = null
                    }
                    notifyListeners()
                    return OllamaEnsureResult.Cancelled
                }
                // A competing instance may have won the bind race; adopt that daemon if it answers.
                val winner = probeWinnerAfterEarlyExit(endpoint.baseUrl, job)
                if (job.stopRequested || isDisposed()) {
                    synchronized(lock) {
                        state = OllamaProcessState.STOPPED
                        lastError = null
                    }
                    notifyListeners()
                    return OllamaEnsureResult.Cancelled
                }
                if (winner != null) {
                    synchronized(lock) {
                        state = OllamaProcessState.RUNNING_EXTERNAL
                        version = winner
                        lastError = null
                    }
                    notifyListeners()
                    return OllamaEnsureResult.Available(winner, startedByUs = false, external = true)
                }
                val tail = logTailSummaryLocked()
                val message = redactAndBound(
                    "Could not start Ollama: the process exited before it became ready " +
                        "(exit code ${exitCode ?: "unknown"}).${if (tail.isNotBlank()) " $tail" else ""}",
                )
                synchronized(lock) {
                    state = OllamaProcessState.FAILED
                    lastError = message
                }
                notifyListeners()
                return OllamaEnsureResult.Failed(message)
            }

            val remainingMs = (deadline - System.nanoTime()) / 1_000_000L
            if (remainingMs <= 0L) {
                terminateProcessTree(handle, stopGraceMs, forceWaitMs)
                job.spawnedHandle = null
                var timeoutMessage = "Could not start Ollama: it did not become ready at ${endpoint.baseUrl} within " +
                    "${startTimeoutMs / 1000}s."
                val stoppedDuringCleanup = synchronized(lock) {
                    if (ownedHandle === handle) clearOwnedLocked()
                    val stopped = job.stopRequested || isDisposed()
                    if (stopped) {
                        state = OllamaProcessState.STOPPED
                        lastError = null
                    } else {
                        val tail = logTailSummaryLocked()
                        timeoutMessage = redactAndBound(
                            "Could not start Ollama: it did not become ready at ${endpoint.baseUrl} within " +
                                "${startTimeoutMs / 1000}s.${if (tail.isNotBlank()) " $tail" else ""}",
                        )
                        state = OllamaProcessState.FAILED
                        lastError = timeoutMessage
                    }
                    stopped
                }
                notifyListeners()
                return if (stoppedDuringCleanup) OllamaEnsureResult.Cancelled else OllamaEnsureResult.Failed(timeoutMessage)
            }

            val probeResult = runProbe(endpoint.baseUrl) { job.stopRequested || isDisposed() }
            if (job.stopRequested || isDisposed()) {
                return abortSpawnedJob(job, handle)
            }
            if (probeResult is ProbeResult.OllamaVersion) {
                synchronized(lock) {
                    state = OllamaProcessState.RUNNING_OWNED
                    version = probeResult.version
                    lastError = null
                    ownedEndpointUrl = endpoint.baseUrl
                }
                notifyListeners()
                return OllamaEnsureResult.Available(probeResult.version, startedByUs = true, external = false)
            }

            val sleepMs = minOf(pollIntervalMs.coerceAtLeast(1L), remainingMs)
            sleepSliced(job, sleepMs)
        }
    }

    private fun abortSpawnedJob(job: StartJob, handle: OllamaProcessHandle): OllamaEnsureResult {
        terminateProcessTree(handle, stopGraceMs, forceWaitMs)
        job.spawnedHandle = null
        synchronized(lock) {
            if (ownedHandle === handle) clearOwnedLocked()
            state = OllamaProcessState.STOPPED
            lastError = null
        }
        notifyListeners()
        return OllamaEnsureResult.Cancelled
    }

    private fun probeWinnerAfterEarlyExit(endpointBaseUrl: String, job: StartJob): String? {
        repeat(2) { attempt ->
            if (job.stopRequested || isDisposed()) return null
            val result = runProbe(endpointBaseUrl) { job.stopRequested || isDisposed() }
            if (result is ProbeResult.OllamaVersion) return result.version
            if (attempt == 0) {
                try {
                    Thread.sleep(minOf(pollIntervalMs.coerceAtLeast(1L), 100L))
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    return null
                }
            }
        }
        return null
    }

    private fun sleepSliced(job: StartJob, totalMs: Long) {
        var remaining = totalMs
        while (remaining > 0L) {
            if (job.stopRequested || isDisposed()) return
            val slice = minOf(remaining, 20L)
            try {
                Thread.sleep(slice)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                return
            }
            remaining -= slice
        }
    }

    private fun preProbeFailureMessage(endpointBaseUrl: String, result: ProbeResult): String {
        val safeUrl = redactAndBound(endpointBaseUrl, 200)
        return when (result) {
            ProbeResult.ConnectionRefused ->
                "Could not reach Ollama at $safeUrl: connection refused."
            ProbeResult.ConnectTimeout ->
                "Could not start Ollama: connecting to $safeUrl timed out. Nothing was started."
            ProbeResult.Unreachable ->
                "Could not start Ollama: $safeUrl is not reachable locally. Nothing was started."
            ProbeResult.ListeningUnrecognized ->
                "Could not start Ollama: something is already listening at $safeUrl but did not answer as Ollama. Nothing was started."
            is ProbeResult.OllamaVersion ->
                "Could not start Ollama at $safeUrl."
        }
    }

    // ------------------------------------------------------------------ stop/dispose

    override fun stopOwned(): Boolean {
        ensureBackgroundThread()
        var jobToWait: StartJob? = null
        var handleToStop: OllamaProcessHandle? = null
        var stopStarted = false
        var shouldNotify = false
        var alreadyStopping = false
        synchronized(lock) {
            if (disposed) return false
            if (stopInProgress) {
                alreadyStopping = true
            } else {
                val active = activeJob
                if (active != null) {
                    stopInProgress = true
                    active.stopRequested = true
                    jobToWait = active
                    stopStarted = true
                    shouldNotify = true
                } else {
                    val handle = ownedHandle
                    if (handle == null || !ownedAliveLocked()) {
                        if (handle != null) {
                            clearOwnedLocked()
                            if (state == OllamaProcessState.RUNNING_OWNED || state == OllamaProcessState.FAILED) {
                                state = OllamaProcessState.STOPPED
                            }
                        }
                        return false
                    }
                    stopInProgress = true
                    state = OllamaProcessState.STOPPING
                    lastError = null
                    handleToStop = handle
                    stopStarted = true
                    shouldNotify = true
                }
            }
        }
        if (alreadyStopping) {
            // Wait briefly for the stop already in flight, without starting a second one.
            val deadline = System.nanoTime() + (stopGraceMs + forceWaitMs + 1000L) * 1_000_000L
            while (System.nanoTime() < deadline) {
                if (synchronized(lock) { !stopInProgress }) break
                try {
                    Thread.sleep(minOf(pollIntervalMs.coerceAtLeast(1L), 25L))
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    return false
                }
            }
            return true
        }
        if (shouldNotify) notifyListeners()
        closeActiveProbeSockets()

        if (jobToWait != null) {
            val job = jobToWait!!
            val boundedWaitMs = (stopGraceMs + forceWaitMs + 2500L).coerceAtLeast(1000L)
            val finished = try {
                job.completion.await(boundedWaitMs, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                false
            }
            if (!finished) {
                val handle = job.spawnedHandle ?: synchronized(lock) { ownedHandle }
                if (handle != null) {
                    terminateProcessTree(handle, stopGraceMs, forceWaitMs)
                    job.spawnedHandle = null
                }
                synchronized(lock) {
                    if (handle != null && ownedHandle === handle) clearOwnedLocked()
                    if (activeJob === job) activeJob = null
                    state = OllamaProcessState.STOPPED
                    lastError = null
                }
                job.result = OllamaEnsureResult.Cancelled
                job.completion.countDown()
            }
            // The completed/cancelled start job may have deliberately left an already-owned
            // daemon alive (reuse probe cancelled, or Stop arrived before endpoint-switch cleanup).
            // Stop must still terminate whatever this session owns before returning success.
            val remainingOwned = synchronized(lock) {
                ownedHandle?.takeIf { runCatching { it.isAlive }.getOrDefault(false) }
            }
            if (remainingOwned != null) {
                terminateProcessTree(remainingOwned, stopGraceMs, forceWaitMs)
                synchronized(lock) {
                    if (ownedHandle === remainingOwned) clearOwnedLocked()
                    state = OllamaProcessState.STOPPED
                    lastError = null
                }
            }
            synchronized(lock) {
                if (state == OllamaProcessState.STOPPING || state == OllamaProcessState.STARTING ||
                    state == OllamaProcessState.PROBING || state == OllamaProcessState.RUNNING_OWNED
                ) {
                    state = OllamaProcessState.STOPPED
                    lastError = null
                }
                stopInProgress = false
            }
            notifyListeners()
            return true
        }

        if (handleToStop != null) {
            terminateProcessTree(handleToStop, stopGraceMs, forceWaitMs)
            synchronized(lock) {
                if (ownedHandle === handleToStop) clearOwnedLocked()
                state = OllamaProcessState.STOPPED
                lastError = null
                stopInProgress = false
            }
            notifyListeners()
            return true
        }
        synchronized(lock) { stopInProgress = false }
        return false
    }

    override fun dispose() {
        val job: StartJob?
        synchronized(lock) {
            if (disposed) return
            disposed = true
            refreshGeneration++
            job = activeJob
            if (job != null) {
                job.stopRequested = true
            }
        }
        // Cancel active probes immediately so blocked reads/wait loops observe stop/dispose fast.
        closeActiveProbeSockets()

        val stopPolicy = readStopPolicyBestEffort()
        if (job != null) {
            val done = try {
                job.completion.await(disposeWaitMs, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                false
            }
            if (!done) {
                val handle = job.spawnedHandle
                if (handle != null) {
                    terminateProcessTree(handle, stopGraceMs, forceWaitMs)
                    job.spawnedHandle = null
                }
                synchronized(lock) {
                    val handle2 = ownedHandle
                    if (handle2 != null && handle2 === handle) clearOwnedLocked()
                    if (activeJob === job) activeJob = null
                    state = OllamaProcessState.STOPPED
                }
                job.result = OllamaEnsureResult.Cancelled
                job.completion.countDown()
            }
        }

        val ownedAlive = synchronized(lock) { ownedHandle?.takeIf { runCatching { it.isAlive }.getOrDefault(false) } }
        if (ownedAlive != null) {
            if (stopPolicy) {
                terminateProcessTree(ownedAlive, stopGraceMs, forceWaitMs)
            }
            synchronized(lock) {
                if (ownedHandle === ownedAlive) clearOwnedLocked()
                state = OllamaProcessState.STOPPED
                lastError = null
                stopInProgress = false
            }
        } else {
            synchronized(lock) {
                state = OllamaProcessState.STOPPED
                lastError = null
                stopInProgress = false
            }
        }
        listeners.clear()
    }

    // ------------------------------------------------------------------ state helpers

    private fun ownedAliveLocked(): Boolean {
        val handle = ownedHandle ?: return false
        return runCatching { handle.isAlive }.getOrDefault(false)
    }

    private fun pruneDeadOwnedIfIdleLocked() {
        if (activeJob != null) return
        val handle = ownedHandle ?: return
        if (!runCatching { handle.isAlive }.getOrDefault(false)) {
            clearOwnedLocked()
            if (state == OllamaProcessState.RUNNING_OWNED || state == OllamaProcessState.STARTING) {
                state = OllamaProcessState.STOPPED
            }
        }
    }

    private fun clearOwnedLocked() {
        ownedHandle = null
        ownedEndpoint = null
        ownedEndpointUrl = null
    }

    private fun applyBinaryLookupLocked(lookup: BinaryLookupResult) {
        when (lookup) {
            is BinaryLookupResult.Found -> {
                binaryFound = true
                executablePath = lookup.path.toString()
                executableSource = lookup.source
                binaryError = null
            }
            is BinaryLookupResult.NotFound -> {
                binaryFound = false
                executablePath = null
                executableSource = null
                binaryError = redactAndBound(locator.notFoundMessage(lookup))
            }
        }
    }

    private fun logTailSummaryLocked(): String {
        val line = logLines.lastOrNull { it.isNotBlank() }?.trim().orEmpty()
        return if (line.isEmpty()) "" else "Last output: ${line.take(200)}"
    }

    private fun appendLogLine(line: String) {
        val redacted = redactAndBound(line, 1000)
        synchronized(lock) {
            if (logLines.size >= 80) {
                val removed = logLines.removeFirst()
                logChars -= removed.length
            }
            logLines.addLast(redacted)
            logChars += redacted.length
            while (logChars > 8192 && logLines.isNotEmpty()) {
                val removed = logLines.removeFirst()
                logChars -= removed.length
            }
        }
    }
}
