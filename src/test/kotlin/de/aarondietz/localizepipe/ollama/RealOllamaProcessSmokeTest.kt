package de.aarondietz.localizepipe.ollama

import de.aarondietz.localizepipe.settings.TranslationSettingsService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/**
 * Opt-in real-process smoke for the Windows dev machine's installed Ollama. Skipped in normal
 * hermetic test runs; enable with LOCALIZEPIPE_REAL_OLLAMA_SMOKE=owned (starts/stops owned daemon)
 * or =external (assumes a visible external `ollama serve` already answers on port 11434).
 */
class RealOllamaProcessSmokeTest {
    private val base = "http://127.0.0.1:11434"
    private val client: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build()

    private fun createService(settings: TranslationSettingsService): OllamaProcessService =
        OllamaProcessService(
            settingsProvider = { settings },
            locator = OllamaBinaryLocator(),
            probe = OllamaEndpointProbe,
            runner = SystemOllamaProcessRunner(),
            isDispatchThread = { false },
            startTimeoutMs = 30_000L,
            pollIntervalMs = 250L,
            stopGraceMs = 1_500L,
            forceWaitMs = 1_000L,
            disposeWaitMs = 2_000L,
        )

    private fun probe(baseUrl: String): ProbeResult =
        OllamaEndpointProbe.probe(baseUrl, { false }, {})

    private fun version(baseUrl: String): String? = (probe(baseUrl) as? ProbeResult.OllamaVersion)?.version

    private fun httpGet(url: String): String? = runCatching {
        val request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(5)).GET().build()
        val response = client.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() == 200) response.body() else null
    }.getOrNull()

    private fun waitUntil(timeoutMs: Long = 10_000L, condition: () -> Boolean) {
        val deadline = System.nanoTime() + timeoutMs * 1_000_000L
        while (System.nanoTime() < deadline) {
            if (condition()) return
            Thread.sleep(50)
        }
        assertTrue("condition not met within ${timeoutMs}ms", condition())
    }

    private fun isAlive(pid: Long?): Boolean =
        pid != null && ProcessHandle.of(pid).map { it.isAlive }.orElse(false)

    private fun descendantPids(pid: Long?): List<Long> {
        if (pid == null) return emptyList()
        return runCatching {
            ProcessHandle.of(pid).map { root -> root.descendants().map { it.pid() }.toList() }.orElse(emptyList())
        }.getOrDefault(emptyList())
    }

    private fun killTree(pid: Long?) {
        if (pid == null) return
        runCatching {
            ProcessHandle.of(pid).ifPresent { root ->
                root.descendants().forEach { runCatching { it.destroyForcibly() } }
                root.destroyForcibly()
            }
        }
        runCatching {
            waitUntil(5_000L) { !isAlive(pid) }
        }
    }

    @Test
    fun realLocalOllamaSmoke() {
        val mode = System.getenv("LOCALIZEPIPE_REAL_OLLAMA_SMOKE").orEmpty()
        assumeTrue("Opt-in real Ollama smoke is skipped in hermetic runs", mode == "owned" || mode == "external")
        if (mode == "external") runExternalSmoke() else runOwnedSmoke()
    }

    private fun runExternalSmoke() {
        assumeTrue("external ollama serve must already answer on $base", version(base) != null)
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            setStopOwnedOllamaOnExitFromUi(true)
        }
        val service = createService(settings)
        try {
            val result = service.startManually(base, null)
            assertTrue("expected external reuse, got $result", result is OllamaEnsureResult.Available)
            result as OllamaEnsureResult.Available
            assertFalse("external daemon must not be reported as started by us", result.startedByUs)
            assertTrue("expected external answer", result.external)
            assertNotNull(result.version)
            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.RUNNING_EXTERNAL, snapshot.state)
            assertNull("external daemon must never be owned", snapshot.ownedPid)
            assertFalse("Stop must not stop an external daemon", service.stopOwned())
            val ensure = service.ensureRunning(base, null)
            assertTrue("expected external ensure, got $ensure", ensure is OllamaEnsureResult.Available)
            assertTrue((ensure as OllamaEnsureResult.Available).external)
            service.dispose()
            waitUntil { version(base) != null }
            assertNotNull("external daemon must survive dispose", version(base))
        } finally {
            runCatching { service.dispose() }
        }
    }

    private fun runOwnedSmoke() {
        assumeTrue("port 11434 must start free for owned smoke", version(base) == null)
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            setStopOwnedOllamaOnExitFromUi(true)
        }
        val service = createService(settings)
        var orphanPid: Long? = null
        var customPid: Long? = null
        try {
            // Default-off gate must skip without spawning.
            val skipped = OllamaOperationGate.ensureAvailable(
                baseUrl = base,
                executablePathOverride = null,
                autoStartEnabled = false,
                trigger = OllamaAutoStartTrigger.MODELS_DOWNLOAD,
                starterProvider = { throw AssertionError("starter must not be resolved when auto-start is off") },
            )
            assertEquals(OllamaGateResult.Skipped, skipped)
            assertNull("default-off gate must not spawn", version(base))

            // First ensure spawns and owns; second ensure reuses without a second process.
            val first = service.ensureRunning(base, null)
            assertTrue("first start failed: $first", first is OllamaEnsureResult.Available)
            first as OllamaEnsureResult.Available
            assertTrue(first.startedByUs)
            assertFalse(first.external)
            assertNotNull(first.version)
            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.RUNNING_OWNED, snapshot.state)
            val pid = snapshot.ownedPid
            assertNotNull("owned pid missing: $snapshot", pid)
            orphanPid = pid
            assertTrue("owned process must be alive", isAlive(pid))
            assertTrue("version endpoint must answer", httpGet("$base/api/version")?.contains("version") == true)
            assertTrue("/api/ps must answer", httpGet("$base/api/ps")?.contains("models") == true)

            val second = service.ensureRunning(base, null)
            assertTrue("reuse failed: $second", second is OllamaEnsureResult.Available)
            second as OllamaEnsureResult.Available
            assertTrue(second.startedByUs)
            assertEquals("reuse must keep the same owned pid", pid, service.snapshot().ownedPid)

            val initialDescendants = descendantPids(pid)
            assertTrue("Stop owned failed", service.stopOwned())
            waitUntil { !isAlive(pid) && version(base) == null }
            assertTrue(
                "owned descendants must be terminated after Stop: $initialDescendants",
                initialDescendants.none { isAlive(it) },
            )
            orphanPid = null
            val stopped = service.snapshot()
            assertEquals(OllamaProcessState.STOPPED, stopped.state)
            assertNull(stopped.ownedPid)
            assertFalse("second Stop must be a no-op", service.stopOwned())

            // Custom loopback port uses the same managed contract and OLLAMA_HOST env.
            val customBase = "http://127.0.0.1:11455"
            assumeTrue("port 11455 must be free for custom-port smoke", version(customBase) == null)
            val custom = service.startManually(customBase, null)
            assertTrue("custom-port start failed: $custom", custom is OllamaEnsureResult.Available)
            custom as OllamaEnsureResult.Available
            assertTrue(custom.startedByUs)
            assertEquals(customBase, service.snapshot().ownedEndpointBaseUrl)
            assertNotNull("custom-port version endpoint must answer", httpGet("$customBase/api/version"))
            val customNow = service.snapshot().ownedPid
            assertNotNull("custom-port owned pid missing", customNow)
            customPid = customNow
            orphanPid = customPid
            val customDescendants = descendantPids(customPid)
            assertTrue("custom-port Stop failed", service.stopOwned())
            waitUntil { !isAlive(customPid) && version(customBase) == null }
            assertTrue(
                "custom-port descendants must be terminated after Stop: $customDescendants",
                customDescendants.none { isAlive(it) },
            )
            orphanPid = null
        } finally {
            runCatching { service.stopOwned() }
            runCatching { service.dispose() }
            killTree(orphanPid)
        }

        // stop-on-exit OFF: dispose must leave an owned daemon running for explicit cleanup.
        val offSettings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            setStopOwnedOllamaOnExitFromUi(false)
        }
        val offService = createService(offSettings)
        val keepBase = "http://127.0.0.1:11456"
        try {
            assumeTrue("port 11456 must be free for dispose-policy smoke", version(keepBase) == null)
            val started = offService.startManually(keepBase, null)
            assertTrue("dispose-policy start failed: $started", started is OllamaEnsureResult.Available)
            val keepPid = offService.snapshot().ownedPid
            assertNotNull(keepPid)
            orphanPid = keepPid
            offService.dispose()
            waitUntil { version(keepBase) != null }
            assertTrue("owned daemon must stay alive when stop-on-exit is off", isAlive(keepPid))
            killTree(keepPid)
            orphanPid = null
            waitUntil { version(keepBase) == null }
        } finally {
            runCatching { offService.dispose() }
            killTree(orphanPid)
        }

        // stop-on-exit ON (default): dispose must terminate the owned daemon.
        val onSettings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            setStopOwnedOllamaOnExitFromUi(true)
        }
        val onService = createService(onSettings)
        val onBase = "http://127.0.0.1:11457"
        try {
            assumeTrue("port 11457 must be free for dispose-on smoke", version(onBase) == null)
            val started = onService.startManually(onBase, null)
            assertTrue("dispose-on start failed: $started", started is OllamaEnsureResult.Available)
            val onPid = onService.snapshot().ownedPid
            assertNotNull(onPid)
            orphanPid = onPid
            onService.dispose()
            waitUntil { !isAlive(onPid) && version(onBase) == null }
            orphanPid = null
        } finally {
            runCatching { onService.dispose() }
            killTree(orphanPid)
        }
    }
}
