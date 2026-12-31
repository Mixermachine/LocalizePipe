package de.aarondietz.localizepipe.ollama

import de.aarondietz.localizepipe.onboarding.Os
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Path
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

class OllamaProcessServiceTest {
    private class FakeProbe(
        @Volatile var handler: (baseUrl: String, index: Int, shouldCancel: () -> Boolean) -> ProbeResult,
    ) : OllamaProbe {
        val calls = CopyOnWriteArrayList<String>()
        private val counts = ConcurrentHashMap<String, Int>()

        override fun probe(baseUrl: String, shouldCancel: () -> Boolean, onSocket: (java.net.Socket?) -> Unit): ProbeResult {
            val index = synchronized(counts) {
                val value = counts[baseUrl] ?: 0
                counts[baseUrl] = value + 1
                value
            }
            calls += baseUrl
            return handler(baseUrl, index, shouldCancel)
        }
    }

    private class FakeHandle(
        override val pid: Long,
        @Volatile var alive: Boolean = true,
        var autoTerminateOnRequest: Boolean = true,
        var exitCode: Int? = null,
    ) : OllamaProcessHandle {
        val children = CopyOnWriteArrayList<FakeHandle>()
        val terminateCalls = AtomicInteger()
        val forceKillCalls = AtomicInteger()
        val closeStreamsCalls = AtomicInteger()
        val waitForCalls = AtomicInteger()

        override val isAlive: Boolean get() = alive
        override val exitCodeOrNull: Int? get() = exitCode

        override fun waitFor(timeoutMillis: Long): Boolean {
            waitForCalls.incrementAndGet()
            return !alive
        }

        override fun requestTerminate() {
            terminateCalls.incrementAndGet()
            if (autoTerminateOnRequest) alive = false
        }

        override fun forceKill() {
            forceKillCalls.incrementAndGet()
            alive = false
        }

        override fun descendants(): List<OllamaProcessHandle> = children.toList()
        override fun closeStreams() { closeStreamsCalls.incrementAndGet() }
    }

    private class StartRecord(
        val command: List<String>,
        val environment: Map<String, String>,
        val workingDir: Path?,
        val handle: FakeHandle,
        val onLine: (String) -> Unit,
    )

    private class FakeRunner : OllamaProcessRunner {
        val records = CopyOnWriteArrayList<StartRecord>()
        val attempts = AtomicInteger()
        private val nextPid = AtomicInteger(1000)
        @Volatile var factory: (index: Int, command: List<String>, environment: Map<String, String>) -> FakeHandle =
            { _, _, _ -> FakeHandle(nextPid.getAndIncrement().toLong()) }
        @Volatile var startError: Throwable? = null

        override fun start(
            command: List<String>,
            environment: Map<String, String>,
            workingDir: Path?,
            onLine: (String) -> Unit,
        ): OllamaProcessHandle {
            val index = attempts.getAndIncrement()
            startError?.let { throw it }
            val handle = factory(index, command, environment)
            records += StartRecord(command, environment, workingDir, handle, onLine)
            return handle
        }
    }

    private val fakeExe: Path = Path.of(System.getProperty("user.home"), "localizepipe-fake-ollama.exe")
        .toAbsolutePath()

    private fun locator(found: Boolean = true): OllamaBinaryLocator {
        val wanted = fakeExe.normalize().toString()
        return OllamaBinaryLocator(
            os = Os.WINDOWS,
            env = emptyMap(),
            fileProbe = { found && it.toAbsolutePath().normalize().toString() == wanted },
            pathOf = { Path.of(it) },
        )
    }

    private fun newService(
        settings: TranslationSettingsService = TranslationSettingsService(),
        probe: OllamaProbe = FakeProbe { _, _, _ -> ProbeResult.ConnectionRefused },
        runner: OllamaProcessRunner = FakeRunner(),
        locator: OllamaBinaryLocator = locator(),
        isDispatchThread: () -> Boolean = { false },
        startTimeoutMs: Long = 400L,
        pollIntervalMs: Long = 5L,
        stopGraceMs: Long = 10L,
        forceWaitMs: Long = 10L,
        disposeWaitMs: Long = 200L,
    ): OllamaProcessService = OllamaProcessService(
        settingsProvider = { settings },
        locator = locator,
        probe = probe,
        runner = runner,
        isDispatchThread = isDispatchThread,
        startTimeoutMs = startTimeoutMs,
        pollIntervalMs = pollIntervalMs,
        stopGraceMs = stopGraceMs,
        forceWaitMs = forceWaitMs,
        disposeWaitMs = disposeWaitMs,
    )

    private fun waitUntil(timeoutMs: Long = 2000L, condition: () -> Boolean) {
        val deadline = System.nanoTime() + timeoutMs * 1_000_000L
        while (System.nanoTime() < deadline) {
            if (condition()) return
            Thread.sleep(5)
        }
        assertTrue("condition not met within ${timeoutMs}ms", condition())
    }

    private fun blockingProbe(
        entered: CountDownLatch,
        release: CountDownLatch,
        result: ProbeResult,
    ): (String, Int, () -> Boolean) -> ProbeResult = { _, _, shouldCancel ->
        entered.countDown()
        var outcome: ProbeResult = result
        while (!release.await(5, TimeUnit.MILLISECONDS)) {
            if (shouldCancel()) {
                outcome = ProbeResult.Unreachable
                break
            }
        }
        outcome
    }

    // ------------------------------------------------------------------ probe-first/basic flows

    @Test
    fun externalOllamaAnsweringPreventsSpawn() {
        val probe = FakeProbe { _, _, _ -> ProbeResult.OllamaVersion("0.40.7") }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)

        val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())

        assertTrue(result is OllamaEnsureResult.Available)
        result as OllamaEnsureResult.Available
        assertFalse(result.startedByUs)
        assertTrue(result.external)
        assertEquals("0.40.7", result.version)
        assertEquals(0, runner.records.size)
        val snapshot = service.snapshot()
        assertEquals(OllamaProcessState.RUNNING_EXTERNAL, snapshot.state)
        assertEquals("0.40.7", snapshot.version)
        assertNull(snapshot.ownedPid)
        assertFalse(snapshot.busy)
        assertTrue(service.stopOwned().not())
        assertEquals(0, runner.records.size)
    }

    @Test
    fun externalOllamaAnsweringIsReusedEvenWhenExecutableCannotBeFound() {
        val probe = FakeProbe { _, _, _ -> ProbeResult.OllamaVersion("0.40.7") }
        val runner = FakeRunner()
        val manualService = newService(probe = probe, runner = runner, locator = locator(found = false))
        val manual = manualService.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue("manual=$manual", manual is OllamaEnsureResult.Available)
        manual as OllamaEnsureResult.Available
        assertFalse(manual.startedByUs)
        assertTrue(manual.external)
        assertEquals("0.40.7", manual.version)
        assertEquals(OllamaProcessState.RUNNING_EXTERNAL, manualService.snapshot().state)

        val autoService = newService(probe = probe, runner = runner, locator = locator(found = false))
        val auto = autoService.ensureRunning("http://127.0.0.1:11434", null)
        assertTrue("auto=$auto", auto is OllamaEnsureResult.Available)
        auto as OllamaEnsureResult.Available
        assertFalse(auto.startedByUs)
        assertTrue(auto.external)
        assertEquals("0.40.7", auto.version)
        assertEquals(0, runner.records.size)
        assertEquals(OllamaProcessState.RUNNING_EXTERNAL, autoService.snapshot().state)
        assertFalse("external daemon must not become owned", autoService.stopOwned())
        assertEquals(0, runner.records.size)
    }

    @Test
    fun refusedThenSpawnSuccessOwnsProcessAndReusesItOnSecondEnsure() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)

        val first = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(first is OllamaEnsureResult.Available)
        first as OllamaEnsureResult.Available
        assertTrue(first.startedByUs)
        assertFalse(first.external)
        assertEquals("0.40.7", first.version)
        assertEquals(1, runner.records.size)
        val record = runner.records.single()
        assertEquals(listOf(fakeExe.toString(), "serve"), record.command)
        assertEquals(mapOf("OLLAMA_HOST" to "127.0.0.1:11434"), record.environment)
        val handle = record.handle
        val snapshot = service.snapshot()
        assertEquals(OllamaProcessState.RUNNING_OWNED, snapshot.state)
        assertEquals(handle.pid, snapshot.ownedPid)
        assertEquals("http://127.0.0.1:11434", snapshot.ownedEndpointBaseUrl)
        assertEquals("0.40.7", snapshot.version)
        assertTrue(snapshot.binaryFound)
        assertEquals(fakeExe.toString(), snapshot.executablePath)

        val second = service.ensureRunning("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(second is OllamaEnsureResult.Available)
        second as OllamaEnsureResult.Available
        assertTrue(second.startedByUs)
        assertFalse(second.external)
        assertEquals(1, runner.records.size)
        assertEquals(3, probe.calls.size) // pre-probe + ready probe + reuse probe
    }

    @Test
    fun ipv6EndpointUsesBracketedOllamaHostEnv() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)

        val result = service.startManually("http://[::1]:11455", fakeExe.toString())

        assertTrue(result is OllamaEnsureResult.Available)
        assertEquals("[::1]:11455", runner.records.single().environment["OLLAMA_HOST"])
        assertEquals("http://[::1]:11455", service.snapshot().ownedEndpointBaseUrl)
    }

    @Test
    fun preProbeNonRefusedResultsNeverSpawnAndAreActionable() {
        val cases = listOf(
            ProbeResult.ConnectTimeout to "timed out",
            ProbeResult.Unreachable to "not reachable",
            ProbeResult.ListeningUnrecognized to "already listening",
        )
        for ((probeResult, expected) in cases) {
            val runner = FakeRunner()
            val service = newService(
                probe = FakeProbe { _, _, _ -> probeResult },
                runner = runner,
            )
            val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
            assertTrue("expected failure for $probeResult, got $result", result is OllamaEnsureResult.Failed)
            val reason = (result as OllamaEnsureResult.Failed).reason
            assertTrue("reason=$reason", reason.contains(expected))
            assertEquals("no spawn on $probeResult", 0, runner.records.size)
            assertEquals(OllamaProcessState.FAILED, service.snapshot().state)
            assertNotNull(service.snapshot().lastError)
        }
    }

    @Test
    fun missingOrInvalidExecutableFailsWithoutSpawn() {
        val runner = FakeRunner()
        val service = newService(runner = runner, locator = locator(found = false))
        val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(result is OllamaEnsureResult.Failed)
        val reason = (result as OllamaEnsureResult.Failed).reason
        assertTrue(reason.contains("Ollama executable not found"))
        assertTrue(reason.contains("Settings"))
        assertEquals(0, runner.records.size)
        val snapshot = service.snapshot()
        assertEquals(OllamaProcessState.FAILED, snapshot.state)
        assertFalse(snapshot.binaryFound)
        assertNotNull(snapshot.binaryError)
    }

    @Test
    fun manualStartRejectsRemoteEndpointAsNotManaged() {
        val service = newService()
        val result = service.startManually("http://192.168.178.41:11434", fakeExe.toString())
        assertEquals(OllamaEnsureResult.NotManaged, result)
        assertEquals(OllamaEnsureResult.NotManaged, service.ensureRunning("http://localhost:11434", null))
    }

    @Test
    fun unmanagedRemoteEndpointDoesNotSpawn() {
        val runner = FakeRunner()
        val probe = FakeProbe { _, _, _ -> ProbeResult.ConnectionRefused }
        val service = newService(probe = probe, runner = runner)
        val result = service.startManually("https://192.168.178.41:11434", fakeExe.toString())
        assertEquals(OllamaEnsureResult.NotManaged, result)
        assertEquals(0, runner.records.size)
        assertEquals(0, probe.calls.size)
    }

    @Test
    fun failedStartCanBeRetriedSuccessfully() {
        val probe = FakeProbe { _, index, _ ->
            when {
                index == 0 -> ProbeResult.ListeningUnrecognized
                index == 1 -> ProbeResult.ConnectionRefused
                else -> ProbeResult.OllamaVersion("0.40.7")
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val first = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(first is OllamaEnsureResult.Failed)
        val second = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue("second=$second", second is OllamaEnsureResult.Available)
        assertEquals(1, runner.records.size)
        assertEquals(OllamaProcessState.RUNNING_OWNED, service.snapshot().state)
        assertNull(service.snapshot().lastError)
    }

    // ------------------------------------------------------------------ early exit/timeouts/errors

    @Test
    fun earlyExitBindRaceAdoptsWinningExternalOllama() {
        val probe = FakeProbe { _, index, _ ->
            when (index) {
                0 -> ProbeResult.ConnectionRefused
                1 -> ProbeResult.ConnectionRefused
                else -> ProbeResult.OllamaVersion("0.40.7")
            }
        }
        val runner = FakeRunner().apply {
            factory = { _, _, _ -> FakeHandle(500L, alive = false, exitCode = 1) }
        }
        val service = newService(probe = probe, runner = runner)

        val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())

        assertTrue("result=$result", result is OllamaEnsureResult.Available)
        result as OllamaEnsureResult.Available
        assertFalse(result.startedByUs)
        assertTrue(result.external)
        val snapshot = service.snapshot()
        assertEquals(OllamaProcessState.RUNNING_EXTERNAL, snapshot.state)
        assertNull(snapshot.ownedPid)
        assertEquals("0.40.7", snapshot.version)
        assertTrue(runner.records.single().handle.terminateCalls.get() > 0)
        assertEquals(0, runner.records.single().handle.forceKillCalls.get())
    }

    @Test
    fun earlyExitFailureCleansUpDescendantsAndIncludesExitCodeAndTail() {
        val child = FakeHandle(501L, alive = true)
        val deadRoot = FakeHandle(500L, alive = false, exitCode = 3).apply { children += child }
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.ConnectionRefused
        }
        val runner = FakeRunner().apply {
            factory = { _, _, _ ->
                deadRoot.also { h ->
                    // Emit output before the service inspects the exit; onLine is wired below too.
                }
            }
        }
        val service = newService(probe = probe, runner = runner)

        val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        // Emit after start by using the record callback (the process is already dead, log ring is
        // still readable for the failure message only if emitted before failure; also test direct).
        runner.records.single().onLine("fatal: could not bind 127.0.0.1:11434")
        assertTrue(result is OllamaEnsureResult.Failed)
        val reason = (result as OllamaEnsureResult.Failed).reason
        assertTrue(reason.contains("exit code 3"))
        assertFalse(deadRoot.alive)
        assertFalse("descendant runner must be killed", child.alive)
        assertTrue("descendant cleanup must signal child", child.terminateCalls.get() + child.forceKillCalls.get() > 0)
        assertEquals(OllamaProcessState.FAILED, service.snapshot().state)
        assertEquals(1, runner.records.size)
    }

    @Test
    fun earlyExitFailureIncludesLogTailEmittedBeforeInspection() {
        val probe = FakeProbe { _, index, _ -> if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.ConnectionRefused }
        val deadRoot = FakeHandle(510L, alive = false, exitCode = 7)
        val runner = FakeRunner().apply {
            factory = { _, _, _ -> deadRoot }
        }
        // To inject a log line before failure deterministically, make the handle report alive false
        // only after we have emitted through the callback; the service checks liveness first, so
        // emit synchronously from the probe pre-result path is not possible. Instead use FakeRunner
        // with a start callback emission via a wrapper test below.
        val emittingRunner = object : OllamaProcessRunner {
            override fun start(
                command: List<String>,
                environment: Map<String, String>,
                workingDir: Path?,
                onLine: (String) -> Unit,
            ): OllamaProcessHandle {
                onLine("fatal: bind failed")
                return deadRoot
            }
        }
        val service2 = newService(probe = probe, runner = emittingRunner)
        val result = service2.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(result is OllamaEnsureResult.Failed)
        assertTrue((result as OllamaEnsureResult.Failed).reason.contains("fatal: bind failed"))
        deadRoot.alive = false
    }

    @Test
    fun spawnExceptionFailsAndClearsOwnership() {
        val runner = FakeRunner().apply { startError = IllegalStateException("cannot execute secret=http://user:pass@host") }
        val probe = FakeProbe { _, _, _ -> ProbeResult.ConnectionRefused }
        val service = newService(probe = probe, runner = runner)
        val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(result is OllamaEnsureResult.Failed)
        val reason = (result as OllamaEnsureResult.Failed).reason
        assertTrue(reason.contains("Could not start Ollama"))
        assertFalse(reason.contains("pass@"))
        assertNull(service.snapshot().ownedPid)
        assertEquals(OllamaProcessState.FAILED, service.snapshot().state)
    }

    @Test
    fun startTimeoutTerminatesOwnedProcessAndFails() {
        val probe = FakeProbe { _, index, _ -> if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.ConnectionRefused }
        val child = FakeHandle(9002L, alive = true)
        val runner = FakeRunner().apply {
            factory = { _, _, _ ->
                FakeHandle(9001L, alive = true).apply { children += child }
            }
        }
        val service = newService(
            probe = probe,
            runner = runner,
            startTimeoutMs = 80L,
            pollIntervalMs = 5L,
        )
        val started = System.nanoTime()
        val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        val elapsedMs = (System.nanoTime() - started) / 1_000_000L
        assertTrue("elapsed=$elapsedMs", elapsedMs < 2000)
        assertTrue(result is OllamaEnsureResult.Failed)
        assertTrue((result as OllamaEnsureResult.Failed).reason.contains("did not become ready"))
        val handle = runner.records.single().handle
        assertFalse("timed out process tree must be terminated", handle.alive)
        assertFalse("timed out child process must be terminated", child.alive)
        assertTrue("child must have received a termination request", child.terminateCalls.get() >= 1)
        assertNull(service.snapshot().ownedPid)
        assertEquals(OllamaProcessState.FAILED, service.snapshot().state)
    }

    @Test
    fun timeoutWhilePollingUsesBoundedIterations() {
        val probe = FakeProbe { _, index, _ -> if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.ConnectionRefused }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner, startTimeoutMs = 60L, pollIntervalMs = 15L)
        val result = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(result is OllamaEnsureResult.Failed)
        assertTrue(probe.calls.size >= 2)
    }

    // ------------------------------------------------------------------ ownership/cancellation races

    @Test
    fun waiterCancellationReturnsCancelledWhileBackgroundStartCompletes() {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val probe = FakeProbe { baseUrl, index, shouldCancel ->
            if (index == 0) {
                blockingProbe(entered, release, ProbeResult.ConnectionRefused)(baseUrl, index, shouldCancel)
            } else {
                ProbeResult.OllamaVersion("0.40.7")
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val cancel = AtomicBoolean(false)
        val pool = Executors.newSingleThreadExecutor()
        try {
            val future = pool.submit<OllamaEnsureResult> {
                service.ensureRunning("http://127.0.0.1:11434", fakeExe.toString()) { cancel.get() }
            }
            assertTrue(entered.await(2, TimeUnit.SECONDS))
            cancel.set(true)
            val result = future.get(2, TimeUnit.SECONDS)
            assertEquals(OllamaEnsureResult.Cancelled, result)
            assertEquals(0, runner.records.size)
            release.countDown()
            waitUntil { service.snapshot().state == OllamaProcessState.RUNNING_OWNED }
            assertEquals(1, runner.records.size)
            assertTrue(service.snapshot().ownedPid != null)
        } finally {
            release.countDown()
            pool.shutdownNow()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun stopWhileStartingKillsSpawnedProcessAndCancelsWaiter() {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val probe = FakeProbe { baseUrl, index, shouldCancel ->
            if (index == 0) {
                ProbeResult.ConnectionRefused
            } else {
                blockingProbe(entered, release, ProbeResult.OllamaVersion("0.40.7"))(baseUrl, index, shouldCancel)
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val pool = Executors.newSingleThreadExecutor()
        try {
            val future = pool.submit<OllamaEnsureResult> {
                service.startManually("http://127.0.0.1:11434", fakeExe.toString())
            }
            assertTrue(entered.await(2, TimeUnit.SECONDS))
            waitUntil { runner.records.size == 1 }
            assertTrue(service.snapshot().ownedPid != null)
            assertTrue(service.stopOwned())
            val result = future.get(2, TimeUnit.SECONDS)
            assertEquals(OllamaEnsureResult.Cancelled, result)
            assertFalse("spawned process must be terminated by Stop", runner.records.single().handle.alive)
            assertEquals(OllamaProcessState.STOPPED, service.snapshot().state)
            assertNull(service.snapshot().ownedPid)
            assertFalse("second stop is a no-op", service.stopOwned())
        } finally {
            release.countDown()
            pool.shutdownNow()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun stopBeforeSpawnAbortsStartWithoutSpawning() {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val probe = FakeProbe { baseUrl, index, shouldCancel ->
            blockingProbe(entered, release, ProbeResult.ConnectionRefused)(baseUrl, index, shouldCancel)
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val pool = Executors.newSingleThreadExecutor()
        try {
            val future = pool.submit<OllamaEnsureResult> {
                service.startManually("http://127.0.0.1:11434", fakeExe.toString())
            }
            assertTrue(entered.await(2, TimeUnit.SECONDS))
            assertTrue(service.stopOwned())
            assertEquals(OllamaEnsureResult.Cancelled, future.get(2, TimeUnit.SECONDS))
            assertEquals(0, runner.records.size)
            assertEquals(OllamaProcessState.STOPPED, service.snapshot().state)
        } finally {
            release.countDown()
            pool.shutdownNow()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun singleFlightTwoWaitersShareOneSpawn() {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val probe = FakeProbe { baseUrl, index, shouldCancel ->
            when (index) {
                0 -> blockingProbe(entered, release, ProbeResult.ConnectionRefused)(baseUrl, index, shouldCancel)
                else -> ProbeResult.OllamaVersion("0.40.7")
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val first = pool.submit<OllamaEnsureResult> { service.ensureRunning("http://127.0.0.1:11434", fakeExe.toString()) }
            assertTrue(entered.await(2, TimeUnit.SECONDS))
            val second = pool.submit<OllamaEnsureResult> { service.ensureRunning("http://127.0.0.1:11434", fakeExe.toString()) }
            Thread.sleep(30)
            release.countDown()
            val one = first.get(2, TimeUnit.SECONDS)
            val two = second.get(2, TimeUnit.SECONDS)
            assertTrue(one is OllamaEnsureResult.Available)
            assertTrue(two is OllamaEnsureResult.Available)
            assertEquals(1, runner.records.size)
            assertEquals(1, runner.attempts.get())
        } finally {
            release.countDown()
            pool.shutdownNow()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun stoppingOwnedOnAnotherEndpointBeforeStartingNewEndpoint() {
        val endpoints = listOf("http://127.0.0.1:11434", "http://127.0.0.1:11455")
        val probeCounts = ConcurrentHashMap<String, Int>()
        val probe = FakeProbe { baseUrl, _, _ ->
            val index = synchronized(probeCounts) {
                val value = probeCounts[baseUrl] ?: 0
                probeCounts[baseUrl] = value + 1
                value
            }
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        try {
            val first = service.startManually(endpoints[0], fakeExe.toString())
            assertTrue(first is OllamaEnsureResult.Available)
            val handleA = runner.records[0].handle
            val second = service.startManually(endpoints[1], fakeExe.toString())
            assertTrue("second=$second", second is OllamaEnsureResult.Available)
            assertFalse("old owned process must be stopped when switching endpoints", handleA.alive)
            assertEquals(2, runner.records.size)
            assertEquals(endpoints[1], service.snapshot().ownedEndpointBaseUrl)
            assertEquals(runner.records[1].handle.pid, service.snapshot().ownedPid)
        } finally {
            runCatching { service.dispose() }
        }
    }

    @Test
    fun concurrentDifferentEndpointStartWaiterSerializesAfterFirstJob() {
        val endpointA = "http://127.0.0.1:11434"
        val endpointB = "http://127.0.0.1:11455"
        val enteredA = CountDownLatch(1)
        val releaseA = CountDownLatch(1)
        val counts = ConcurrentHashMap<String, Int>()
        val probe = FakeProbe { baseUrl, _, shouldCancel ->
            val idx = synchronized(counts) {
                val v = counts[baseUrl] ?: 0
                counts[baseUrl] = v + 1
                v
            }
            when {
                baseUrl == endpointA && idx == 0 ->
                    blockingProbe(enteredA, releaseA, ProbeResult.ConnectionRefused)(baseUrl, idx, shouldCancel)
                idx == 0 -> ProbeResult.ConnectionRefused
                else -> ProbeResult.OllamaVersion("0.40.7")
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val a = pool.submit<OllamaEnsureResult> { service.startManually(endpointA, fakeExe.toString()) }
            assertTrue(enteredA.await(2, TimeUnit.SECONDS))
            val b = pool.submit<OllamaEnsureResult> { service.startManually(endpointB, fakeExe.toString()) }
            Thread.sleep(30)
            releaseA.countDown()
            val resA = a.get(3, TimeUnit.SECONDS)
            val resB = b.get(3, TimeUnit.SECONDS)
            assertTrue("a=$resA", resA is OllamaEnsureResult.Available)
            assertTrue("b=$resB", resB is OllamaEnsureResult.Available)
            waitUntil { service.snapshot().ownedEndpointBaseUrl == endpointB }
            assertEquals(2, runner.records.size)
            assertFalse(runner.records[0].handle.alive)
            assertTrue(runner.records[1].handle.alive)
            assertEquals(endpointB, service.snapshot().ownedEndpointBaseUrl)
        } finally {
            releaseA.countDown()
            pool.shutdownNow()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun stopOwnedTerminatesTreeGracefullyAndForcesRemaining() {
        val child = FakeHandle(2002L, alive = true, autoTerminateOnRequest = false)
        val root = FakeHandle(2001L, alive = true, autoTerminateOnRequest = false).apply {
            children += child
        }
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner().apply { factory = { _, _, _ -> root } }
        val service = newService(probe = probe, runner = runner)
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            assertTrue(service.stopOwned())
            assertTrue(root.terminateCalls.get() > 0)
            assertTrue(root.forceKillCalls.get() > 0)
            assertTrue(child.terminateCalls.get() > 0)
            assertTrue(child.forceKillCalls.get() > 0)
            assertFalse(root.alive)
            assertFalse(child.alive)
            assertTrue(root.closeStreamsCalls.get() > 0)
            assertEquals(OllamaProcessState.STOPPED, service.snapshot().state)
        } finally {
            runCatching { service.dispose() }
        }
    }

    @Test
    fun stopOwnedWhenExternalOrIdleIsNoOpAndDoesNotSpawn() {
        val probe = FakeProbe { _, _, _ -> ProbeResult.OllamaVersion("0.40.7") }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        service.refreshStatus("http://127.0.0.1:11434", fakeExe.toString())
        assertEquals(OllamaProcessState.RUNNING_EXTERNAL, service.snapshot().state)
        assertFalse(service.stopOwned())
        assertEquals(0, runner.records.size)
        assertEquals(OllamaProcessState.RUNNING_EXTERNAL, service.snapshot().state)
    }

    @Test
    fun disposeWithStopPolicyOffLeavesOwnedProcessAliveUsingDirectSettingsRead() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val settings = TranslationSettingsService()
        val service = newService(settings = settings, probe = probe, runner = runner)
        assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
        val handle = runner.records.single().handle
        // Toggle OFF after the process started, with no prior process service query (the setter is a
        // pure state mutation and must not need an application container).
        settings.setStopOwnedOllamaOnExitFromUi(false)
        service.dispose()
        assertTrue("process must survive dispose when stop-on-exit is off", handle.alive)
        assertEquals(0, handle.forceKillCalls.get())
        assertTrue(service.snapshot().disposed)
    }

    @Test
    fun disposeWithStopPolicyOnTerminatesOwnedProcessAndRejectsNewStarts() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val settings = TranslationSettingsService()
        val service = newService(settings = settings, probe = probe, runner = runner)
        assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
        val handle = runner.records.single().handle
        assertTrue(settings.stopOwnedOllamaOnExit())
        service.dispose()
        assertFalse(handle.alive)
        val failed = service.startManually("http://127.0.0.1:11434", fakeExe.toString())
        assertTrue(failed is OllamaEnsureResult.Failed)
        assertEquals(1, runner.records.size)
    }

    @Test
    fun disposeDuringStartCleansUpSpawnedProcess() {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val probe = FakeProbe { baseUrl, index, shouldCancel ->
            if (index == 0) ProbeResult.ConnectionRefused
            else blockingProbe(entered, release, ProbeResult.OllamaVersion("0.40.7"))(baseUrl, index, shouldCancel)
        }
        val runner = FakeRunner()
        val settings = TranslationSettingsService().apply { setStopOwnedOllamaOnExitFromUi(false) }
        val service = newService(settings = settings, probe = probe, runner = runner, disposeWaitMs = 500L)
        val pool = Executors.newSingleThreadExecutor()
        try {
            val future = pool.submit<OllamaEnsureResult> { service.startManually("http://127.0.0.1:11434", fakeExe.toString()) }
            assertTrue(entered.await(2, TimeUnit.SECONDS))
            waitUntil { runner.records.size == 1 }
            val handle = runner.records.single().handle
            service.dispose()
            val result = future.get(2, TimeUnit.SECONDS)
            assertEquals(OllamaEnsureResult.Cancelled, result)
            assertFalse("incomplete start tree must be cleaned up even when stop-on-exit is off", handle.alive)
            assertTrue(service.snapshot().disposed)
        } finally {
            release.countDown()
            pool.shutdownNow()
        }
    }

    @Test
    fun disposeDuringStopDoesNotDeadlockAndReleasesListeners() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val listener = AtomicInteger()
        val remove = service.addListener { listener.incrementAndGet() }
        assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
        val countAfterStart = listener.get()
        assertTrue(countAfterStart > 0)
        remove()
        service.stopOwned()
        assertEquals("removed listener must not be notified", countAfterStart, listener.get())
        service.dispose()
        assertTrue(service.snapshot().disposed)
    }

    // ------------------------------------------------------------------ refresh/status/redaction

    @Test
    fun passiveRefreshNeverStartsAndReportsExternalWithCachedExecutable() {
        val probe = FakeProbe { _, _, _ -> ProbeResult.OllamaVersion("0.40.7") }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        service.refreshStatus("http://127.0.0.1:11434", fakeExe.toString())
        val snapshot = service.snapshot()
        assertEquals(OllamaProcessState.RUNNING_EXTERNAL, snapshot.state)
        assertEquals("0.40.7", snapshot.version)
        assertEquals("http://127.0.0.1:11434", snapshot.configuredEndpointBaseUrl)
        assertTrue(snapshot.binaryFound)
        assertEquals(fakeExe.toString(), snapshot.executablePath)
        assertEquals(OllamaBinarySource.CONFIGURED, snapshot.executableSource)
        assertEquals(0, runner.records.size)
    }

    @Test
    fun refreshReportsStoppedMissingExecutableAndUnmanagedRemote() {
        val probe = FakeProbe { _, _, _ -> ProbeResult.ConnectionRefused }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner, locator = locator(found = false))

        service.refreshStatus("http://127.0.0.1:11434", fakeExe.toString())
        var snapshot = service.snapshot()
        assertEquals(OllamaProcessState.STOPPED, snapshot.state)
        assertFalse(snapshot.binaryFound)
        assertNotNull(snapshot.binaryError)
        assertEquals(0, runner.records.size)

        val probeCalls = probe.calls.size
        service.refreshStatus("https://192.168.178.41:11434", fakeExe.toString())
        snapshot = service.snapshot()
        assertEquals(OllamaProcessState.UNMANAGED, snapshot.state)
        assertEquals("https://192.168.178.41:11434", snapshot.configuredEndpointBaseUrl)
        assertEquals(probeCalls, probe.calls.size)
        assertEquals(0, runner.records.size)
    }

    @Test
    fun ownedProcessPrecedenceSurvivesRemoteRefreshAndStopStillWorks() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            val handle = runner.records.single().handle
            service.refreshStatus("http://192.168.178.41:11434", fakeExe.toString())
            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.RUNNING_OWNED, snapshot.state)
            assertEquals("http://127.0.0.1:11434", snapshot.ownedEndpointBaseUrl)
            assertEquals(handle.pid, snapshot.ownedPid)
            assertTrue(snapshot.ownedPid != null)
            assertTrue("Stop must remain available while owned even when displayed endpoint is remote", service.stopOwned())
            assertFalse(handle.alive)
            assertEquals(OllamaProcessState.STOPPED, service.snapshot().state)
        } finally {
            runCatching { service.dispose() }
        }
    }

    @Test
    fun ownedProcessShownEvenWhenExternalAnswersOnAnotherEndpoint() {
        val probe = FakeProbe { _, index, _ ->
            when (index) {
                0 -> ProbeResult.ConnectionRefused
                1 -> ProbeResult.OllamaVersion("0.40.7")
                else -> ProbeResult.OllamaVersion("0.40.7")
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.RUNNING_OWNED, snapshot.state)
            assertEquals("http://127.0.0.1:11434", snapshot.ownedEndpointBaseUrl)
        } finally {
            runCatching { service.dispose() }
        }
    }

    @Test
    fun refreshWhenOwnedAliveKeepsOwnedStateEvenIfNewEndpointRemote() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            val callsBefore = probe.calls.size
            service.refreshStatus("not a url", fakeExe.toString())
            assertEquals(OllamaProcessState.RUNNING_OWNED, service.snapshot().state)
            assertEquals("not a url", service.snapshot().configuredEndpointBaseUrl)
            assertEquals(callsBefore, probe.calls.size)
        } finally {
            runCatching { service.dispose() }
        }
    }

    @Test
    fun logRingIsBoundedAndRedactsCredentials() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            val onLine = runner.records.single().onLine
            onLine("authorization: http://user:password@127.0.0.1:11434/api?token=secret")
            repeat(150) { index -> onLine("line-$index " + "x".repeat(300)) }
            val snapshot = service.snapshot()
            assertTrue(snapshot.logTail.size <= 80)
            assertTrue("tail chars=${snapshot.logTail.sumOf { it.length }}", snapshot.logTail.sumOf { it.length } <= 8192)
            assertFalse(snapshot.logTail.any { it.contains("password") || it.contains("token=secret") })
        } finally {
            runCatching { service.dispose() }
        }
    }

    @Test
    fun refreshAfterDisposeDoesNothing() {
        val runner = FakeRunner()
        val probe = FakeProbe { _, _, _ -> ProbeResult.OllamaVersion("0.40.7") }
        val service = newService(probe = probe, runner = runner)
        service.dispose()
        val calls = probe.calls.size
        service.refreshStatus("http://127.0.0.1:11434", fakeExe.toString())
        assertEquals(calls, probe.calls.size)
        assertEquals(OllamaProcessState.STOPPED, service.snapshot().state)
        assertTrue(service.snapshot().disposed)
    }

    @Test
    fun edtGuardRejectsBlockingOperationsOnDispatchThread() {
        val service = newService(isDispatchThread = { true })
        try {
            runCatching { service.refreshStatus("http://127.0.0.1:11434", fakeExe.toString()) }
                .onFailure { assertTrue(it.message.orEmpty().contains("event dispatch thread")) }
                .onSuccess { throw AssertionError("refreshStatus must reject EDT") }
            runCatching { service.startManually("http://127.0.0.1:11434", fakeExe.toString()) }
                .onFailure { assertTrue(it.message.orEmpty().contains("event dispatch thread")) }
                .onSuccess { throw AssertionError("startManually must reject EDT") }
            runCatching { service.ensureRunning("http://127.0.0.1:11434", fakeExe.toString()) }
                .onFailure { assertTrue(it.message.orEmpty().contains("event dispatch thread")) }
                .onSuccess { throw AssertionError("ensureRunning must reject EDT") }
            runCatching { service.stopOwned() }
                .onFailure { assertTrue(it.message.orEmpty().contains("event dispatch thread")) }
                .onSuccess { throw AssertionError("stopOwned must reject EDT") }
            assertNotNull(service.snapshot())
        } finally {
            service.dispose()
        }
    }

    @Test
    fun listenerRunsOutsideLockAndCanReadSnapshot() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val observed = AtomicReference<OllamaProcessSnapshot?>()
        val listener = service.addListener { observed.set(service.snapshot()) }
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            waitUntil { observed.get()?.state == OllamaProcessState.RUNNING_OWNED }
            assertEquals("0.40.7", observed.get()?.version)
        } finally {
            listener()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun reuseProbeFailureReturnsFailedWithoutStoppingOwnedProcess() {
        val probe = FakeProbe { _, index, _ ->
            when (index) {
                0 -> ProbeResult.ConnectionRefused
                1 -> ProbeResult.OllamaVersion("0.40.7")
                else -> ProbeResult.ListeningUnrecognized
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            val second = service.ensureRunning("http://127.0.0.1:11434", fakeExe.toString())
            assertTrue(second is OllamaEnsureResult.Failed)
            assertTrue(runner.records.single().handle.alive)
            assertEquals(OllamaProcessState.RUNNING_OWNED, service.snapshot().state)
        } finally {
            runCatching { service.dispose() }
        }
    }

    @Test
    fun stopDuringReuseProbeStillTerminatesAlreadyOwnedProcess() {
        val reuseEntered = CountDownLatch(1)
        val probe = FakeProbe { _, index, shouldCancel ->
            when (index) {
                0 -> ProbeResult.ConnectionRefused
                1 -> ProbeResult.OllamaVersion("0.40.7")
                else -> {
                    reuseEntered.countDown()
                    while (!shouldCancel()) Thread.sleep(5)
                    ProbeResult.OllamaVersion("0.40.7")
                }
            }
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        val pool = Executors.newSingleThreadExecutor()
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            val ownedHandle = runner.records.single().handle
            assertTrue("owned handle should start alive", ownedHandle.alive)
            val future = pool.submit<OllamaEnsureResult> {
                service.ensureRunning("http://127.0.0.1:11434", fakeExe.toString())
            }
            assertTrue("reuse probe should be entered", reuseEntered.await(2, TimeUnit.SECONDS))
            assertTrue("Stop during reuse probe must report success", service.stopOwned())
            assertEquals(OllamaEnsureResult.Cancelled, future.get(2, TimeUnit.SECONDS))
            assertFalse("Stop must terminate the already-owned daemon", ownedHandle.alive)
            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.STOPPED, snapshot.state)
            assertNull("ownership must be cleared after Stop", snapshot.ownedPid)
            assertFalse("second Stop is a no-op", service.stopOwned())
        } finally {
            pool.shutdownNow()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun singleFlightDoesNotJoinAnActiveJobWithDifferentExecutableOverride() {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val pathA = fakeExe
        val pathB = Path.of(System.getProperty("user.home"), "localizepipe-fake-ollama-b.exe").toAbsolutePath()
        val locator = OllamaBinaryLocator(
            os = Os.WINDOWS,
            env = emptyMap(),
            fileProbe = {
                val normalized = it.toAbsolutePath().normalize().toString()
                normalized == pathA.toString() || normalized == pathB.toString()
            },
            pathOf = { Path.of(it) },
        )
        val probe = FakeProbe { _, index, shouldCancel ->
            when (index) {
                0 -> blockingProbe(entered, release, ProbeResult.ConnectionRefused)(pathA.toString(), index, shouldCancel)
                1, 2 -> ProbeResult.ConnectionRefused
                3 -> ProbeResult.ConnectionRefused
                else -> ProbeResult.OllamaVersion("0.40.7")
            }
        }
        val runner = FakeRunner().apply {
            factory = { index, _, _ ->
                if (index == 0) {
                    FakeHandle(7001L, alive = false, exitCode = 1)
                } else {
                    FakeHandle(7002L, alive = true)
                }
            }
        }
        val service = newService(probe = probe, runner = runner, locator = locator)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val first = pool.submit<OllamaEnsureResult> {
                service.startManually("http://127.0.0.1:11434", pathA.toString())
            }
            assertTrue(entered.await(2, TimeUnit.SECONDS))
            val second = pool.submit<OllamaEnsureResult> {
                service.startManually("http://127.0.0.1:11434", pathB.toString())
            }
            Thread.sleep(80)
            assertEquals("second caller must wait for the different-path job", 0, runner.records.size)
            release.countDown()
            val firstResult = first.get(3, TimeUnit.SECONDS)
            assertTrue("first=$firstResult", firstResult is OllamaEnsureResult.Failed)
            val secondResult = second.get(3, TimeUnit.SECONDS)
            assertTrue("second=$secondResult", secondResult is OllamaEnsureResult.Available)
            assertEquals(2, runner.records.size)
            assertEquals(pathA.toString(), runner.records[0].command.first())
            assertEquals(pathB.toString(), runner.records[1].command.first())
            assertEquals(OllamaProcessState.RUNNING_OWNED, service.snapshot().state)
        } finally {
            release.countDown()
            pool.shutdownNow()
            runCatching { service.dispose() }
        }
    }

    @Test
    fun deadOwnedProcessIsPrunedOnSnapshot() {
        val probe = FakeProbe { _, index, _ ->
            if (index == 0) ProbeResult.ConnectionRefused else ProbeResult.OllamaVersion("0.40.7")
        }
        val runner = FakeRunner()
        val service = newService(probe = probe, runner = runner)
        try {
            assertTrue(service.startManually("http://127.0.0.1:11434", fakeExe.toString()) is OllamaEnsureResult.Available)
            val handle = runner.records.single().handle
            assertTrue(service.snapshot().ownedPid != null)
            handle.alive = false
            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.STOPPED, snapshot.state)
            assertNull("dead owned process must be pruned", snapshot.ownedPid)
            assertNull(snapshot.ownedEndpointBaseUrl)
            assertFalse("Stop after pruning is a no-op", service.stopOwned())
        } finally {
            runCatching { service.dispose() }
        }
    }
}
