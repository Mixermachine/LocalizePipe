package de.aarondietz.localizepipe.ollama

import de.aarondietz.localizepipe.onboarding.InstallGuide
import de.aarondietz.localizepipe.onboarding.Os
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.time.Duration as JavaDuration

/**
 * Cross-platform, hermetic real-OS-process smoke for Ollama process management.
 *
 * Enabled by CI with `LOCALIZEPIPE_OLLAMA_PLATFORM_SMOKE=1`; skipped in ordinary unit runs because
 * it needs a local toolchain to build the fake daemon (Node on Linux/macOS, .NET Framework csc.exe
 * on Windows). It never installs or launches Ollama and never downloads model tensors: a tiny
 * fake daemon answers `/api/version` and `/api/ps` on the loopback port supplied via OLLAMA_HOST,
 * while the test exercises the real [SystemOllamaProcessRunner] and [OllamaProcessService].
 */
class OllamaPlatformProcessSmokeTest {
    private val client: HttpClient =
        HttpClient.newBuilder().connectTimeout(JavaDuration.ofSeconds(2)).build()

    @Test
    fun realPlatformProcessLifecycleWithoutOllamaOrTensors() {
        assumeTrue(
            "Set LOCALIZEPIPE_OLLAMA_PLATFORM_SMOKE=1 to run the cross-platform fake-daemon process smoke",
            System.getenv("LOCALIZEPIPE_OLLAMA_PLATFORM_SMOKE") == "1",
        )
        val os = InstallGuide.currentOs()
        val dir = Files.createTempDirectory("localizepipe-platform-ollama-")
        var fake: FakeExecutable? = null
        val cleanupPids = mutableListOf<Long>()
        try {
            fake = createFakeExecutable(os, dir)
            assertLocatorUsesActualPlatformExecutable(os, dir, fake.executable)
            runOwnedStartReuseStop(os, fake, cleanupPids)
            runDisposePolicy(os, fake, stopOwnedOnExit = true, cleanupPids)
            runDisposePolicy(os, fake, stopOwnedOnExit = false, cleanupPids)
            runExternalPreservation(os, fake, cleanupPids)
        } finally {
            cleanupPids.forEach { killTree(it) }
            deleteTree(dir)
        }
    }

    private fun assertLocatorUsesActualPlatformExecutable(os: Os, dir: Path, executable: Path) {
        val locator = OllamaBinaryLocator()
        val lookup = locator.find(executable.toString())
        assertTrue("Actual platform executable must be found: $lookup", lookup is BinaryLookupResult.Found)
        lookup as BinaryLookupResult.Found
        assertEquals(executable.toAbsolutePath().normalize(), lookup.path.toAbsolutePath().normalize())
        assertEquals(OllamaBinarySource.CONFIGURED, lookup.source)

        if (os == Os.WINDOWS) {
            val commandWrapper = dir.resolve("fake-ollama.cmd")
            Files.writeString(commandWrapper, "@echo off\r\n", StandardCharsets.UTF_8)
            val rejected = locator.find(commandWrapper.toString())
            assertTrue(
                "Windows must reject .cmd wrappers: $rejected",
                rejected is BinaryLookupResult.NotFound && rejected.configuredPathInvalid,
            )
        } else {
            val nonExecutable = dir.resolve("fake-ollama-noexec")
            Files.writeString(nonExecutable, "#!/bin/sh\nexit 0\n", StandardCharsets.UTF_8)
            Files.setPosixFilePermissions(nonExecutable, PosixFilePermissions.fromString("rw-r--r--"))
            val rejected = locator.find(nonExecutable.toString())
            assertTrue(
                "Unix must require the executable bit: $rejected",
                rejected is BinaryLookupResult.NotFound && rejected.configuredPathInvalid,
            )
        }
    }

    private fun runOwnedStartReuseStop(os: Os, fake: FakeExecutable, cleanupPids: MutableList<Long>) {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            setStopOwnedOllamaOnExitFromUi(true)
        }
        val service = createService(settings)
        val base = "http://127.0.0.1:${freePort()}"
        var pid: Long? = null
        try {
            val started = startWithRetry(service, base, fake.executable)
            assertTrue("Owned start failed ($os): $started", started is OllamaEnsureResult.Available)
            started as OllamaEnsureResult.Available
            assertTrue("Fake daemon must be reported as owned start", started.startedByUs)
            assertFalse("Fake daemon must not be external", started.external)
            assertEquals("0.40.7", started.version)

            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.RUNNING_OWNED, snapshot.state)
            val ownedPid = requireNotNull(snapshot.ownedPid) { "Owned pid missing: $snapshot" }
            pid = ownedPid
            cleanupPids += ownedPid
            assertTrue("Owned process must be alive ($os, pid=$ownedPid)", isAlive(ownedPid))
            assertTrue("GET /api/version must answer", httpGet("$base/api/version")?.contains("0.40.7") == true)
            assertTrue("GET /api/ps must answer empty", httpGet("$base/api/ps")?.contains("\"models\":[]") == true)

            val reused = service.ensureRunning(base, fake.executable.toString())
            assertTrue("Reuse failed ($os): $reused", reused is OllamaEnsureResult.Available)
            reused as OllamaEnsureResult.Available
            assertTrue(reused.startedByUs)
            assertEquals("Reuse must keep one owned process", ownedPid, service.snapshot().ownedPid)

            val descendants = descendantPids(ownedPid)
            assertTrue("Stop owned failed ($os)", service.stopOwned())
            waitUntil("Owned process exits after Stop ($os)") { !isAlive(ownedPid) }
            waitUntil("Owned endpoint stops answering after Stop ($os)") { probe(base) !is ProbeResult.OllamaVersion }
            assertTrue(
                "Owned descendants must be terminated: $descendants",
                descendants.none { isAlive(it) },
            )
            val stopped = service.snapshot()
            assertEquals(OllamaProcessState.STOPPED, stopped.state)
            assertNull("Stopped service must clear ownedPid", stopped.ownedPid)
            assertFalse("Second Stop must be a no-op", service.stopOwned())
            cleanupPids.remove(ownedPid)
        } finally {
            runCatching { service.dispose() }
            killTree(pid)
        }
    }

    private fun runDisposePolicy(
        os: Os,
        fake: FakeExecutable,
        stopOwnedOnExit: Boolean,
        cleanupPids: MutableList<Long>,
    ) {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            setStopOwnedOllamaOnExitFromUi(stopOwnedOnExit)
        }
        val service = createService(settings)
        val base = "http://127.0.0.1:${freePort()}"
        var pid: Long? = null
        try {
            val started = startWithRetry(service, base, fake.executable)
            assertTrue("Dispose-policy start failed ($os, stopOnExit=$stopOwnedOnExit): $started", started is OllamaEnsureResult.Available)
            val startedPid = requireNotNull(service.snapshot().ownedPid) { "Owned pid missing before dispose" }
            pid = startedPid
            cleanupPids += startedPid

            service.dispose()
            if (stopOwnedOnExit) {
                waitUntil("Dispose must stop owned daemon when stop-on-exit=true ($os)") { !isAlive(startedPid) }
                waitUntil("Disposed daemon endpoint must stop answering ($os)") { probe(base) !is ProbeResult.OllamaVersion }
                cleanupPids.remove(startedPid)
            } else {
                waitUntil("Dispose must leave owned daemon alive when stop-on-exit=false ($os)") {
                    isAlive(startedPid) && probe(base) is ProbeResult.OllamaVersion
                }
                assertTrue("stop-on-exit=false must keep owned daemon alive", isAlive(startedPid))
                killTree(startedPid)
                waitUntil("Manually killed daemon must stop answering ($os)") { probe(base) !is ProbeResult.OllamaVersion }
                cleanupPids.remove(startedPid)
            }
        } finally {
            runCatching { service.dispose() }
            killTree(pid)
        }
    }

    private fun runExternalPreservation(os: Os, fake: FakeExecutable, cleanupPids: MutableList<Long>) {
        val port = freePort()
        val base = "http://127.0.0.1:$port"
        val external = ProcessBuilder(fake.executable.toString(), "serve")
            .redirectOutput(ProcessBuilder.Redirect.DISCARD)
            .redirectError(ProcessBuilder.Redirect.DISCARD)
            .apply { environment()["OLLAMA_HOST"] = "127.0.0.1:$port" }
            .start()
        val externalPid = runCatching { external.pid() }.getOrNull()
        if (externalPid != null) cleanupPids += externalPid
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            setStopOwnedOllamaOnExitFromUi(true)
        }
        val service = createService(settings)
        try {
            waitUntil("External fake daemon answers on $base ($os)") { probe(base) is ProbeResult.OllamaVersion }
            val result = service.startManually(base, fake.executable.toString())
            assertTrue("Expected external reuse ($os): $result", result is OllamaEnsureResult.Available)
            result as OllamaEnsureResult.Available
            assertTrue("External daemon must report external=true", result.external)
            assertFalse("External daemon must not report startedByUs", result.startedByUs)
            val snapshot = service.snapshot()
            assertEquals(OllamaProcessState.RUNNING_EXTERNAL, snapshot.state)
            assertNull("External daemon must never have an owned pid", snapshot.ownedPid)
            assertFalse("Stop must not stop an external daemon ($os)", service.stopOwned())
            service.dispose()
            waitUntil("External daemon must survive dispose ($os)") {
                isAlive(externalPid) && probe(base) is ProbeResult.OllamaVersion
            }
        } finally {
            runCatching { service.dispose() }
            if (externalPid != null) {
                killTree(externalPid)
                cleanupPids.remove(externalPid)
            } else {
                runCatching { external.destroyForcibly() }
            }
            runCatching { external.waitFor(5, java.util.concurrent.TimeUnit.SECONDS) }
            waitUntil("External fake daemon must stop answering after manual kill ($os)") {
                probe(base) !is ProbeResult.OllamaVersion
            }
        }
    }

    private fun createService(settings: TranslationSettingsService): OllamaProcessService =
        OllamaProcessService(
            settingsProvider = { settings },
            locator = OllamaBinaryLocator(),
            probe = OllamaEndpointProbe,
            runner = SystemOllamaProcessRunner(),
            isDispatchThread = { false },
            startTimeoutMs = 20_000L,
            pollIntervalMs = 100L,
            stopGraceMs = 1_500L,
            forceWaitMs = 1_000L,
            disposeWaitMs = 3_000L,
        )

    private fun startWithRetry(
        service: OllamaProcessService,
        base: String,
        executable: Path,
    ): OllamaEnsureResult {
        val started = service.startManually(base, executable.toString())
        if (started is OllamaEnsureResult.Available) return started
        runCatching { service.stopOwned() }
        return service.startManually(base, executable.toString())
    }

    private fun probe(baseUrl: String): ProbeResult =
        OllamaEndpointProbe.probe(baseUrl, { false }, {})

    private fun httpGet(url: String): String? = runCatching {
        val request = HttpRequest.newBuilder(URI.create(url)).timeout(JavaDuration.ofSeconds(5)).GET().build()
        val response = client.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() == 200) response.body() else null
    }.getOrNull()

    private fun freePort(): Int =
        ServerSocket(0, 0, InetAddress.getByName("127.0.0.1")).use { it.localPort }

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
        runCatching { waitUntil("process $pid exits", 5_000L) { !isAlive(pid) } }
    }

    private fun waitUntil(message: String, timeoutMs: Long = 15_000L, condition: () -> Boolean) {
        val deadline = System.nanoTime() + timeoutMs * 1_000_000L
        while (System.nanoTime() < deadline) {
            if (condition()) return
            Thread.sleep(50)
        }
        assertTrue("$message within ${timeoutMs}ms", condition())
    }

    private fun deleteTree(directory: Path) {
        runCatching {
            if (Files.exists(directory)) {
                Files.walk(directory).use { stream ->
                    stream.sorted(Comparator.reverseOrder()).forEach { runCatching { Files.deleteIfExists(it) } }
                }
            }
        }
    }

    private class FakeExecutable(val executable: Path)

    private fun createFakeExecutable(os: Os, dir: Path): FakeExecutable {
        if (os == Os.WINDOWS) {
            val csc = listOf(
                Path.of("C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"),
                Path.of("C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe"),
            ).firstOrNull { Files.isRegularFile(it) }
                ?: throw AssertionError("Windows platform smoke requires .NET Framework csc.exe")
            val exe = dir.resolve("fake-ollama.exe")
            val source = dir.resolve("FakeOllama.cs")
            Files.writeString(source, C_SHARP_FAKE, StandardCharsets.UTF_8)
            val process = ProcessBuilder(
                csc.toString(), "/nologo", "/target:winexe", "/out:$exe", source.toString(),
            ).redirectErrorStream(true).start()
            val output = process.inputStream.use { it.readBytes().toString(StandardCharsets.UTF_8) }
            process.waitFor(30, java.util.concurrent.TimeUnit.SECONDS)
            if (!Files.isRegularFile(exe) || process.exitValue() != 0) {
                throw AssertionError("C# fake daemon compilation failed (exit=${process.exitValue()}): ${output.take(500)}")
            }
            return FakeExecutable(exe)
        }
        val nodeAvailable = runCatching {
            val probe = ProcessBuilder("node", "--version").redirectErrorStream(true).start()
            probe.inputStream.use { it.readBytes() }
            probe.waitFor(10, java.util.concurrent.TimeUnit.SECONDS) && probe.exitValue() == 0
        }.getOrDefault(false)
        if (!nodeAvailable) {
            throw AssertionError("Non-Windows platform smoke requires node on PATH")
        }
        val executable = dir.resolve("fake-ollama")
        val js = dir.resolve("fake-ollama.js")
        val pidFile = dir.resolve("fake-ollama.pid").toString()
        Files.writeString(
            js,
            NODE_FAKE.replace("__PID_FILE__", "'" + pidFile.replace("\\", "\\\\").replace("'", "\\'") + "'"),
            StandardCharsets.UTF_8,
        )
        Files.writeString(executable, "#!/bin/sh\nexec node \"$(dirname \"$0\")/fake-ollama.js\"\n", StandardCharsets.UTF_8)
        Files.setPosixFilePermissions(executable, PosixFilePermissions.fromString("rwxr-xr-x"))
        return FakeExecutable(executable)
    }

    private companion object {
        val C_SHARP_FAKE = """
            using System;
            using System.Diagnostics;
            using System.IO;
            using System.Net;
            using System.Net.Sockets;
            using System.Reflection;
            using System.Text;

            class Program {
                static string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);

                static void Main(string[] args) {
                    string bind = Environment.GetEnvironmentVariable("OLLAMA_HOST");
                    if (string.IsNullOrEmpty(bind)) bind = "127.0.0.1:11434";
                    string host;
                    int port;
                    if (bind.StartsWith("[")) {
                        int idx = bind.IndexOf(']');
                        host = bind.Substring(1, idx - 1);
                        port = int.Parse(bind.Substring(idx + 2));
                    } else {
                        int idx = bind.LastIndexOf(':');
                        host = bind.Substring(0, idx);
                        port = int.Parse(bind.Substring(idx + 1));
                    }
                    File.WriteAllText(Path.Combine(exeDir, "fake-ollama.pid"), Process.GetCurrentProcess().Id.ToString());
                    TcpListener listener = new TcpListener(IPAddress.Parse(host), port);
                    listener.Start();
                    while (true) {
                        TcpClient client = listener.AcceptTcpClient();
                        try {
                            using (client)
                            using (NetworkStream stream = client.GetStream()) {
                                byte[] buffer = new byte[8192];
                                int total = 0;
                                while (total < buffer.Length) {
                                    int read = stream.Read(buffer, total, buffer.Length - total);
                                    if (read <= 0) break;
                                    total += read;
                                    string sofar = Encoding.ASCII.GetString(buffer, 0, total);
                                    if (sofar.Contains("\r\n\r\n")) break;
                                }
                                string text = Encoding.ASCII.GetString(buffer, 0, total);
                                string body = "{\"version\":\"0.40.7\"}";
                                if (text.StartsWith("GET /api/ps ")) body = "{\"models\":[]}";
                                else if (text.StartsWith("GET /api/tags ")) body = "{\"models\":[]}";
                                else if (!text.StartsWith("GET /api/version ")) body = "{\"error\":\"not found\"}";
                                byte[] data = Encoding.UTF8.GetBytes(body);
                                string headers = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: " + data.Length + "\r\nConnection: close\r\n\r\n";
                                byte[] head = Encoding.ASCII.GetBytes(headers);
                                stream.Write(head, 0, head.Length);
                                stream.Write(data, 0, data.Length);
                                stream.Flush();
                            }
                        } catch (Exception) {
                            try { client.Close(); } catch (Exception) { }
                        }
                    }
                }
            }
        """.trimIndent()

        val NODE_FAKE = """
            const fs = require('fs');
            const http = require('http');
            const pidFile = __PID_FILE__;
            fs.writeFileSync(pidFile, String(process.pid));
            const raw = process.env.OLLAMA_HOST || '127.0.0.1:11434';
            let host;
            let port;
            if (raw.startsWith('[')) {
              const i = raw.indexOf(']');
              host = raw.slice(1, i);
              port = Number(raw.slice(i + 2));
            } else {
              const i = raw.lastIndexOf(':');
              host = raw.slice(0, i);
              port = Number(raw.slice(i + 1));
            }
            const server = http.createServer((req, res) => {
              let body = { version: '0.40.7' };
              if (req.url === '/api/ps' || req.url === '/api/tags') body = { models: [] };
              else if (req.url !== '/api/version') body = { error: 'not found' };
              const data = Buffer.from(JSON.stringify(body));
              res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': data.length });
              res.end(data);
            });
            server.listen(port, host);
            process.on('SIGTERM', () => process.exit(0));
            process.on('SIGINT', () => process.exit(0));
        """.trimIndent()
    }
}
