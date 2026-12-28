package de.aarondietz.localizepipe.ollama

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.ConnectException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.nio.charset.StandardCharsets
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

class OllamaEndpointProbeTest {
    private fun endpoint(port: Int): LocalOllamaEndpoint {
        val result = OllamaEndpoint.parseManaged("http://127.0.0.1:$port")
        return (result as ManagedEndpointResult.Managed).endpoint
    }

    private fun startServer(handler: (Socket) -> Unit): ServerSocket {
        val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        val thread = Thread({
            try {
                server.accept().use { socket -> handler(socket) }
            } catch (t: Throwable) {
                // Test may close the server/socket on timeout; that is expected. Print only real
                // handler failures (reset/closed socket errors are expected from probes).
                if (t !is java.net.SocketException) {
                    t.printStackTrace()
                }
            }
        }, "probe-test-server")
        thread.isDaemon = true
        thread.start()
        return server
    }

    private fun readRequest(socket: Socket): String {
        val input = socket.getInputStream()
        val bytes = StringBuilder()
        val buffer = ByteArray(1)
        while (!bytes.endsWith("\r\n\r\n")) {
            val n = input.read(buffer)
            if (n < 0) break
            bytes.append(buffer[0].toInt().toChar())
            if (bytes.length > 4096) break
        }
        return bytes.toString()
    }

    private fun writeResponse(socket: Socket, status: String, headers: String, body: ByteArray) {
        val out = socket.getOutputStream()
        val normalizedHeaders = if (headers.endsWith("\r\n")) headers else "$headers\r\n"
        val head = "HTTP/1.1 $status\r\n$normalizedHeaders\r\n"
        out.write(head.toByteArray(StandardCharsets.US_ASCII))
        out.write(body)
        out.flush()
    }

    private fun probe(
        port: Int,
        connectTimeoutMs: Int = 500,
        httpReadTimeoutMs: Int = 250,
        httpDeadlineMs: Int = 700,
        shouldCancel: () -> Boolean = { false },
        onSocket: (Socket?) -> Unit = {},
    ): ProbeResult = OllamaEndpointProbe.probeEndpoint(
        endpoint = endpoint(port),
        connectTimeoutMs = connectTimeoutMs,
        httpReadTimeoutMs = httpReadTimeoutMs,
        httpDeadlineMs = httpDeadlineMs,
        shouldCancel = shouldCancel,
        onSocket = onSocket,
    )

    @Test
    fun validContentLengthVersionResponseIsRecognized() {
        val server = startServer { socket ->
            val request = readRequest(socket)
            assertTrue(request.startsWith("GET /api/version HTTP/1.1\r\n"))
            val body = "{\"version\":\"0.40.7\"}".toByteArray(StandardCharsets.UTF_8)
            writeResponse(
                socket,
                "200 OK",
                "Content-Type: application/json; charset=utf-8\r\nContent-Length: ${body.size}\r\nConnection: close\r\n",
                body,
            )
        }
        try {
            val result = probe(server.localPort)
            assertEquals(ProbeResult.OllamaVersion("0.40.7"), result)
        } finally {
            server.close()
        }
    }

    @Test
    fun requestContainsHostAndNoProxyOrAuthHeaders() {
        val captured = AtomicReference<String>()
        val server = startServer { socket ->
            captured.set(readRequest(socket))
            val body = "{\"version\":\"0.40.7\"}".toByteArray(StandardCharsets.UTF_8)
            writeResponse(socket, "200 OK", "Content-Length: ${body.size}\r\nConnection: close\r\n", body)
        }
        try {
            val result = probe(server.localPort)
            assertEquals(ProbeResult.OllamaVersion("0.40.7"), result)
            val request = captured.get()
            assertTrue(request.contains("Host: 127.0.0.1:${server.localPort}\r\n"))
            assertTrue(request.contains("Accept: application/json\r\n"))
            assertTrue(request.contains("Connection: close\r\n"))
            assertFalse(request.contains("Proxy-", ignoreCase = true))
            assertFalse(request.contains("Authorization", ignoreCase = true))
            assertFalse(request.contains("Cookie", ignoreCase = true))
        } finally {
            server.close()
        }
    }

    @Test
    fun chunkedResponseIsParsedAndCompleteBeforeConnectionCloses() {
        val server = startServer { socket ->
            readRequest(socket)
            val out = socket.getOutputStream()
            val head = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n"
            out.write(head.toByteArray(StandardCharsets.US_ASCII))
            out.write("a;ext=1\r\n{\"version\"\r\n".toByteArray(StandardCharsets.US_ASCII))
            out.write("a\r\n:\"0.40.7\"}\r\n0\r\n\r\n".toByteArray(StandardCharsets.US_ASCII))
            out.flush()
        }
        try {
            assertEquals(ProbeResult.OllamaVersion("0.40.7"), probe(server.localPort))
        } finally {
            server.close()
        }
    }

    @Test
    fun closeDelimitedResponseIsParsedOnEof() {
        val server = startServer { socket ->
            readRequest(socket)
            val out = socket.getOutputStream()
            out.write(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"version\":\"0.40.7\"}"
                    .toByteArray(StandardCharsets.UTF_8),
            )
            out.flush()
        }
        try {
            assertEquals(ProbeResult.OllamaVersion("0.40.7"), probe(server.localPort))
        } finally {
            server.close()
        }
    }

    @Test
    fun non200RedirectAndMalformedJsonAreUnrecognizedListeners() {
        val responses = listOf(
            Triple("401 Unauthorized", "Content-Length: 0\r\nConnection: close\r\n", ""),
            Triple("302 Found", "Location: http://example.com/\r\nContent-Length: 0\r\nConnection: close\r\n", ""),
            Triple("200 OK", "Content-Length: 2\r\nConnection: close\r\n", "{}"),
            Triple("200 OK", "Content-Length: 11\r\nConnection: close\r\n", "not-json"),
            Triple("200 OK", "Content-Length: 20\r\nConnection: close\r\n", "{\"version\":123.45}"),
            Triple("200 OK", "Content-Length: 13\r\nConnection: close\r\n", "{\"other\":\"x\"}"),
        )
        for ((status, headers, body) in responses) {
            val server = startServer { socket ->
                readRequest(socket)
                writeResponse(socket, status, headers, body.toByteArray(StandardCharsets.UTF_8))
            }
            try {
                assertEquals("status=$status body=$body", ProbeResult.ListeningUnrecognized, probe(server.localPort))
            } finally {
                server.close()
            }
        }
    }

    @Test
    fun headersThenStallTerminatesWithinAbsoluteDeadline() {
        val server = startServer { socket ->
            readRequest(socket)
            val out = socket.getOutputStream()
            out.write(
                "HTTP/1.1 200 OK\r\nContent-Length: 20\r\nContent-Type: application/json\r\n\r\n{\"vers"
                    .toByteArray(StandardCharsets.US_ASCII),
            )
            out.flush()
            Thread.sleep(2500)
        }
        try {
            val started = System.nanoTime()
            val result = probe(server.localPort, httpReadTimeoutMs = 200, httpDeadlineMs = 350)
            val elapsedMs = (System.nanoTime() - started) / 1_000_000L
            assertEquals(ProbeResult.ListeningUnrecognized, result)
            assertTrue("elapsed=$elapsedMs ms", elapsedMs < 1500)
        } finally {
            server.close()
        }
    }

    @Test
    fun headersWithNoBodyAndNoCloseStillTerminateAtDeadline() {
        val server = startServer { socket ->
            readRequest(socket)
            socket.getOutputStream().write(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n"
                    .toByteArray(StandardCharsets.US_ASCII),
            )
            socket.getOutputStream().flush()
            Thread.sleep(2500)
        }
        try {
            val started = System.nanoTime()
            val result = probe(server.localPort, httpReadTimeoutMs = 200, httpDeadlineMs = 350)
            val elapsedMs = (System.nanoTime() - started) / 1_000_000L
            assertEquals(ProbeResult.ListeningUnrecognized, result)
            assertTrue("elapsed=$elapsedMs ms", elapsedMs < 1500)
        } finally {
            server.close()
        }
    }

    @Test
    fun slowChunkedBodyTerminatesWithinAbsoluteDeadline() {
        val server = startServer { socket ->
            readRequest(socket)
            val out = socket.getOutputStream()
            out.write(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n{\"ver"
                    .toByteArray(StandardCharsets.US_ASCII),
            )
            out.flush()
            Thread.sleep(2500)
        }
        try {
            val started = System.nanoTime()
            val result = probe(server.localPort, httpReadTimeoutMs = 200, httpDeadlineMs = 350)
            val elapsedMs = (System.nanoTime() - started) / 1_000_000L
            assertEquals(ProbeResult.ListeningUnrecognized, result)
            assertTrue("elapsed=$elapsedMs ms", elapsedMs < 1500)
        } finally {
            server.close()
        }
    }

    @Test
    fun oversizedHeadersAndBodyAreRejectedWithoutReadingForever() {
        val hugeHeaders = startServer { socket ->
            readRequest(socket)
            val out = socket.getOutputStream()
            out.write("HTTP/1.1 200 OK\r\nX-Huge: ".toByteArray(StandardCharsets.US_ASCII))
            out.write(ByteArray(9000) { 'a'.code.toByte() })
            out.write("\r\n\r\n{\"version\":\"0.40.7\"}".toByteArray(StandardCharsets.US_ASCII))
            out.flush()
        }
        try {
            assertEquals(ProbeResult.ListeningUnrecognized, probe(hugeHeaders.localPort))
        } finally {
            hugeHeaders.close()
        }

        val oversizedBody = startServer { socket ->
            readRequest(socket)
            val out = socket.getOutputStream()
            out.write("HTTP/1.1 200 OK\r\nContent-Length: 20000\r\n\r\n".toByteArray(StandardCharsets.US_ASCII))
            out.flush()
            Thread.sleep(2000)
        }
        try {
            val started = System.nanoTime()
            assertEquals(ProbeResult.ListeningUnrecognized, probe(oversizedBody.localPort))
            assertTrue((System.nanoTime() - started) / 1_000_000L < 1000)
        } finally {
            oversizedBody.close()
        }

        val chunkedOversized = startServer { socket ->
            readRequest(socket)
            val out = socket.getOutputStream()
            out.write("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5000\r\n".toByteArray(StandardCharsets.US_ASCII))
            out.write(ByteArray(200) { 'x'.code.toByte() })
            out.flush()
            Thread.sleep(2000)
        }
        try {
            assertEquals(ProbeResult.ListeningUnrecognized, probe(chunkedOversized.localPort))
        } finally {
            chunkedOversized.close()
        }
    }

    @Test
    fun invalidChunkFramingIsRejected() {
        val server = startServer { socket ->
            readRequest(socket)
            socket.getOutputStream().write(
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nZ\r\nbroken\r\n"
                    .toByteArray(StandardCharsets.US_ASCII),
            )
            socket.getOutputStream().flush()
        }
        try {
            assertEquals(ProbeResult.ListeningUnrecognized, probe(server.localPort))
        } finally {
            server.close()
        }
    }

    @Test
    fun closedPortIsConnectionRefused() {
        val port = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }
        assertEquals(ProbeResult.ConnectionRefused, probe(port, connectTimeoutMs = 2000))
    }

    @Test
    fun connectFailureClassificationMapsAllFailureKinds() {
        assertEquals(ProbeResult.ConnectionRefused, OllamaEndpointProbe.classifyConnectFailure(ConnectException("Connection refused")))
        assertEquals(ProbeResult.ConnectionRefused, OllamaEndpointProbe.classifyConnectFailure(ConnectException()))
        assertEquals(ProbeResult.ConnectTimeout, OllamaEndpointProbe.classifyConnectFailure(SocketTimeoutException("connect timed out")))
        assertEquals(ProbeResult.ConnectTimeout, OllamaEndpointProbe.classifyConnectFailure(ConnectException("Connection timed out")))
        assertEquals(ProbeResult.Unreachable, OllamaEndpointProbe.classifyConnectFailure(UnknownHostException("no-such-host")))
        assertEquals(ProbeResult.Unreachable, OllamaEndpointProbe.classifyConnectFailure(ConnectException("No route to host")))
        assertEquals(ProbeResult.Unreachable, OllamaEndpointProbe.classifyConnectFailure(java.io.IOException("other")))
    }

    @Test
    fun cancellationBeforeConnectDoesNotTouchTheNetwork() {
        val server = startServer { Thread.sleep(1000) }
        try {
            val started = System.nanoTime()
            val result = probe(server.localPort, shouldCancel = { true })
            assertTrue(result is ProbeResult.Unreachable)
            assertTrue((System.nanoTime() - started) / 1_000_000L < 500)
        } finally {
            server.close()
        }
    }

    @Test
    fun cancellationClosesActiveSocketAndAbortsPromptly() {
        val server = startServer { socket ->
            readRequest(socket)
            socket.getOutputStream().write("HTTP/1.1 200 OK\r\nContent-Length: 20\r\n\r\n{".toByteArray())
            socket.getOutputStream().flush()
            Thread.sleep(2500)
        }
        try {
            val active = AtomicReference<Socket?>()
            val accepted = CountDownLatch(1)
            val cancel = AtomicBoolean(false)
            val resultRef = AtomicReference<ProbeResult>()
            val started = System.nanoTime()
            val thread = Thread {
                resultRef.set(
                    probe(
                        server.localPort,
                        httpReadTimeoutMs = 2000,
                        httpDeadlineMs = 3000,
                        shouldCancel = { cancel.get() },
                        onSocket = { socket ->
                            if (socket != null) {
                                active.set(socket)
                                accepted.countDown()
                            }
                        },
                    ),
                )
            }
            thread.isDaemon = true
            thread.start()
            assertTrue(accepted.await(2, TimeUnit.SECONDS))
            Thread.sleep(80)
            cancel.set(true)
            runCatching { active.get()?.close() }
            thread.join(1500)
            assertFalse("probe thread must finish promptly after cancellation", thread.isAlive)
            val elapsedMs = (System.nanoTime() - started) / 1_000_000L
            assertTrue("elapsed=$elapsedMs ms", elapsedMs < 1000)
            assertEquals(ProbeResult.Unreachable, resultRef.get())
        } finally {
            server.close()
        }
    }

    @Test
    fun parseVersionJsonRequiresStringVersion() {
        assertEquals("0.40.7", OllamaEndpointProbe.parseVersionJson("{\"version\":\"0.40.7\"}"))
        assertEquals(null, OllamaEndpointProbe.parseVersionJson("{\"version\":1}"))
        assertEquals(null, OllamaEndpointProbe.parseVersionJson("{\"version\":\"  \"}"))
        assertEquals(null, OllamaEndpointProbe.parseVersionJson("[]"))
        assertEquals(null, OllamaEndpointProbe.parseVersionJson("not json"))
    }
}
