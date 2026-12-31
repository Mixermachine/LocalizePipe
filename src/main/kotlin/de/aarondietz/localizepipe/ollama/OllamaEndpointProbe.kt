package de.aarondietz.localizepipe.ollama

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.ConnectException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.nio.charset.StandardCharsets

const val OLLAMA_PROBE_CONNECT_TIMEOUT_MS = 3500
const val OLLAMA_PROBE_HTTP_READ_TIMEOUT_MS = 2000
const val OLLAMA_PROBE_HTTP_DEADLINE_MS = 3000
private const val MAX_HEADER_BYTES = 8 * 1024
private const val MAX_BODY_BYTES = 16 * 1024
private const val MAX_RAW_BODY_OVERHEAD = 16 * 1024

sealed interface ProbeResult {
    data class OllamaVersion(val version: String) : ProbeResult
    data object ConnectionRefused : ProbeResult
    data object ConnectTimeout : ProbeResult
    data object Unreachable : ProbeResult
    data object ListeningUnrecognized : ProbeResult
}

/**
 * A bounded two-step probe:
 * 1. raw TCP connect (no HTTP client timeout ambiguity);
 * 2. raw HTTP/1.1 GET /api/version on the same accepted socket with per-read timeout and an
 *    absolute wall-clock deadline.
 *
 * The JDK HttpClient is intentionally not used for step 2: its request timeout can stop applying
 * once response headers arrive, allowing a stalled body read to hang indefinitely. Only an
 * answer that proves a valid Ollama `/api/version` response counts as listening; any other
 * accepted socket is `ListeningUnrecognized` and is never spawn-safe.
 */
fun interface OllamaProbe {
    fun probe(
        baseUrl: String,
        shouldCancel: () -> Boolean,
        onSocket: (Socket?) -> Unit,
    ): ProbeResult
}

object OllamaEndpointProbe : OllamaProbe {
    private val json = Json { ignoreUnknownKeys = true }

    override fun probe(
        baseUrl: String,
        shouldCancel: () -> Boolean,
        onSocket: (Socket?) -> Unit,
    ): ProbeResult = when (val parsed = OllamaEndpoint.parseManaged(baseUrl)) {
        is ManagedEndpointResult.Managed -> probeEndpoint(
            endpoint = parsed.endpoint,
            connectTimeoutMs = OLLAMA_PROBE_CONNECT_TIMEOUT_MS,
            httpReadTimeoutMs = OLLAMA_PROBE_HTTP_READ_TIMEOUT_MS,
            httpDeadlineMs = OLLAMA_PROBE_HTTP_DEADLINE_MS,
            shouldCancel = shouldCancel,
            onSocket = onSocket,
        )
        is ManagedEndpointResult.NotManaged -> ProbeResult.Unreachable
    }

    internal fun probeEndpoint(
        endpoint: LocalOllamaEndpoint,
        connectTimeoutMs: Int = OLLAMA_PROBE_CONNECT_TIMEOUT_MS,
        httpReadTimeoutMs: Int = OLLAMA_PROBE_HTTP_READ_TIMEOUT_MS,
        httpDeadlineMs: Int = OLLAMA_PROBE_HTTP_DEADLINE_MS,
        shouldCancel: () -> Boolean = { false },
        onSocket: (Socket?) -> Unit = {},
    ): ProbeResult {
        if (shouldCancel()) return ProbeResult.Unreachable
        val addresses: Array<InetAddress> = try {
            InetAddress.getAllByName(endpoint.bindHost)
        } catch (_: UnknownHostException) {
            return ProbeResult.Unreachable
        }
        var lastFailure: ProbeResult? = null
        for (address in addresses) {
            if (shouldCancel()) return ProbeResult.Unreachable
            val socket = Socket()
            var connected = false
            var advertised = false
            try {
                onSocket(socket)
                advertised = true
                socket.tcpNoDelay = true
                socket.connect(InetSocketAddress(address, endpoint.port), connectTimeoutMs)
                connected = true
                if (shouldCancel()) return ProbeResult.Unreachable
                return attemptHttp(
                    socket = socket,
                    endpoint = endpoint,
                    httpReadTimeoutMs = httpReadTimeoutMs,
                    httpDeadlineMs = httpDeadlineMs,
                    shouldCancel = shouldCancel,
                )
            } catch (_: ProbeCancelled) {
                return ProbeResult.Unreachable
            } catch (error: Throwable) {
                if (shouldCancel()) return ProbeResult.Unreachable
                lastFailure = if (!connected) {
                    classifyConnectFailure(error)
                } else {
                    ProbeResult.ListeningUnrecognized
                }
            } finally {
                if (advertised) {
                    runCatching { onSocket(null) }
                }
                runCatching { socket.close() }
            }
        }
        return lastFailure ?: ProbeResult.ConnectionRefused
    }

    internal fun classifyConnectFailure(error: Throwable): ProbeResult = when (error) {
        is SocketTimeoutException -> ProbeResult.ConnectTimeout
        is ConnectException -> {
            val message = error.message.orEmpty().lowercase()
            when {
                message.contains("timed out") || message.contains("timeout") -> ProbeResult.ConnectTimeout
                message.isEmpty() || message.contains("refused") -> ProbeResult.ConnectionRefused
                else -> ProbeResult.Unreachable
            }
        }
        is UnknownHostException -> ProbeResult.Unreachable
        is IOException -> ProbeResult.Unreachable
        else -> ProbeResult.Unreachable
    }

    internal fun parseVersionJson(body: String): String? {
        return runCatching {
            val root = json.parseToJsonElement(body) as? JsonObject ?: return null
            val primitive = root["version"] as? JsonPrimitive ?: return null
            if (!primitive.isString) return null
            primitive.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
        }.getOrNull()
    }

    private fun attemptHttp(
        socket: Socket,
        endpoint: LocalOllamaEndpoint,
        httpReadTimeoutMs: Int,
        httpDeadlineMs: Int,
        shouldCancel: () -> Boolean,
    ): ProbeResult {
        val deadlineNanos = System.nanoTime() + httpDeadlineMs.toLong() * 1_000_000L
        val hostHeader = "${endpoint.host}:${endpoint.port}"
        val request = "GET /api/version HTTP/1.1\r\n" +
            "Host: $hostHeader\r\n" +
            "Accept: application/json\r\n" +
            "Connection: close\r\n\r\n"
        if (shouldCancel()) throw ProbeCancelled()
        try {
            val output = socket.getOutputStream()
            output.write(request.toByteArray(StandardCharsets.US_ASCII))
            output.flush()
        } catch (_: IOException) {
            if (shouldCancel()) throw ProbeCancelled()
            return ProbeResult.ListeningUnrecognized
        }

        val raw = ByteArrayOutputStream()
        val readBuffer = ByteArray(4096)
        var headerEndIndex = -1
        var framing: BodyFraming? = null
        val input = try {
            socket.getInputStream()
        } catch (_: IOException) {
            return ProbeResult.ListeningUnrecognized
        }

        while (true) {
            if (shouldCancel()) throw ProbeCancelled()
            val rawBytes = raw.toByteArray()
            if (headerEndIndex < 0) {
                headerEndIndex = findHeaderEnd(rawBytes)
                if (headerEndIndex >= 0) {
                    if (headerEndIndex + 4 > MAX_HEADER_BYTES) return ProbeResult.ListeningUnrecognized
                    val headerText = String(rawBytes, 0, headerEndIndex, StandardCharsets.US_ASCII)
                    when (val parsed = parseHeaders(headerText)) {
                        is HeaderParse.Invalid -> return ProbeResult.ListeningUnrecognized
                        is HeaderParse.Valid -> {
                            if (parsed.statusCode != 200) return ProbeResult.ListeningUnrecognized
                            framing = parsed.framing
                        }
                    }
                } else if (rawBytes.size > MAX_HEADER_BYTES) {
                    return ProbeResult.ListeningUnrecognized
                }
            }

            val activeFraming = framing
            if (activeFraming != null && headerEndIndex >= 0) {
                val bodyBytes = rawBytes.copyOfRange(
                    minOf(rawBytes.size, headerEndIndex + 4),
                    rawBytes.size,
                )
                val completed = completeBody(activeFraming, bodyBytes) { fullBody ->
                    val bodyText = String(fullBody, StandardCharsets.UTF_8)
                    val version = parseVersionJson(bodyText)
                    if (version == null) ProbeResult.ListeningUnrecognized else ProbeResult.OllamaVersion(version)
                }
                if (completed != null) return completed
            }

            if (rawBytes.size > MAX_HEADER_BYTES + MAX_BODY_BYTES + MAX_RAW_BODY_OVERHEAD) {
                return ProbeResult.ListeningUnrecognized
            }

            val remainingMs = (deadlineNanos - System.nanoTime()) / 1_000_000L
            if (remainingMs <= 0L) return ProbeResult.ListeningUnrecognized
            val timeout = minOf(httpReadTimeoutMs.toLong(), remainingMs).coerceAtLeast(1L).toInt()
            socket.soTimeout = timeout

            val read = try {
                input.read(readBuffer)
            } catch (_: SocketTimeoutException) {
                if (shouldCancel()) throw ProbeCancelled()
                return ProbeResult.ListeningUnrecognized
            } catch (_: IOException) {
                if (shouldCancel()) throw ProbeCancelled()
                // A connection reset mid-response is an unrecognized listener, not a clean EOF.
                return ProbeResult.ListeningUnrecognized
            }
            if (read < 0) {
                val bytes = raw.toByteArray()
                val end = headerEndIndex
                val currentFraming = framing
                if (end < 0 || currentFraming == null) return ProbeResult.ListeningUnrecognized
                val body = bytes.copyOfRange(minOf(bytes.size, end + 4), bytes.size)
                return when (currentFraming) {
                    is BodyFraming.CloseDelimited -> {
                        if (body.size > MAX_BODY_BYTES) {
                            ProbeResult.ListeningUnrecognized
                        } else {
                            val version = parseVersionJson(String(body, StandardCharsets.UTF_8))
                            if (version == null) ProbeResult.ListeningUnrecognized else ProbeResult.OllamaVersion(version)
                        }
                    }
                    else -> ProbeResult.ListeningUnrecognized
                }
            }
            if (read > 0) raw.write(readBuffer, 0, read)
        }
    }

    private sealed interface BodyFraming {
        data class ContentLength(val length: Int) : BodyFraming
        data object Chunked : BodyFraming
        data object CloseDelimited : BodyFraming
    }

    private sealed interface HeaderParse {
        data class Valid(val statusCode: Int, val framing: BodyFraming) : HeaderParse
        data object Invalid : HeaderParse
    }

    private fun parseHeaders(headerText: String): HeaderParse {
        val lines = headerText.split("\r\n")
        if (lines.isEmpty()) return HeaderParse.Invalid
        val status = lines.first()
        if (!status.startsWith("HTTP/1.1 ") && !status.startsWith("HTTP/1.0 ")) {
            return HeaderParse.Invalid
        }
        val codeText = status.substringAfter(' ').substringBefore(' ').trim()
        val code = codeText.toIntOrNull() ?: return HeaderParse.Invalid
        if (code !in 100..599) return HeaderParse.Invalid

        var contentLength: Long? = null
        var chunked = false
        for (line in lines.drop(1)) {
            if (line.isEmpty()) continue
            val colon = line.indexOf(':')
            if (colon <= 0) return HeaderParse.Invalid
            val name = line.substring(0, colon).trim().lowercase()
            val value = line.substring(colon + 1).trim()
            when (name) {
                "content-length" -> {
                    val parsed = value.toLongOrNull() ?: return HeaderParse.Invalid
                    if (parsed < 0) return HeaderParse.Invalid
                    if (contentLength != null && contentLength != parsed) return HeaderParse.Invalid
                    contentLength = parsed
                }
                "transfer-encoding" -> {
                    val encodings = value.split(',').map { it.trim().lowercase() }
                    if (encodings.any { it == "chunked" }) chunked = true
                }
            }
        }
        if (code != 200) {
            // Framing is irrelevant for a non-200 response; the caller rejects it immediately.
            return HeaderParse.Valid(code, BodyFraming.CloseDelimited)
        }
        val framing = when {
            chunked -> BodyFraming.Chunked
            contentLength != null -> {
                if (contentLength > MAX_BODY_BYTES.toLong()) return HeaderParse.Invalid
                BodyFraming.ContentLength(contentLength.toInt())
            }
            else -> BodyFraming.CloseDelimited
        }
        return HeaderParse.Valid(code, framing)
    }

    /**
     * Returns a completed result, or null when more bytes are needed. The parser is bounded and
     * returns `ListeningUnrecognized` eagerly for invalid/oversized framing.
     */
    private fun completeBody(
        framing: BodyFraming,
        body: ByteArray,
        evaluate: (ByteArray) -> ProbeResult,
    ): ProbeResult? {
        return when (framing) {
            is BodyFraming.ContentLength -> {
                if (body.size < framing.length) {
                    if (body.size > MAX_BODY_BYTES) ProbeResult.ListeningUnrecognized else null
                } else {
                    evaluate(body.copyOfRange(0, framing.length))
                }
            }
            BodyFraming.Chunked -> when (val decoded = decodeChunked(body)) {
                is ChunkDecode.Complete -> evaluate(decoded.body)
                ChunkDecode.Incomplete -> null
                ChunkDecode.Invalid -> ProbeResult.ListeningUnrecognized
            }
            BodyFraming.CloseDelimited -> {
                if (body.size > MAX_BODY_BYTES) ProbeResult.ListeningUnrecognized else null
            }
        }
    }

    private sealed interface ChunkDecode {
        data class Complete(val body: ByteArray) : ChunkDecode
        data object Incomplete : ChunkDecode
        data object Invalid : ChunkDecode
    }

    private fun decodeChunked(data: ByteArray): ChunkDecode {
        var pos = 0
        val out = ByteArrayOutputStream()
        while (true) {
            val lineEnd = findCrlf(data, pos)
            if (lineEnd < 0) {
                return if (data.size - pos > 2048) ChunkDecode.Invalid else ChunkDecode.Incomplete
            }
            if (lineEnd - pos > 1024) return ChunkDecode.Invalid
            val line = String(data, pos, lineEnd - pos, StandardCharsets.US_ASCII)
            val sizeText = line.substringBefore(';').trim()
            if (sizeText.isEmpty() || !sizeText.all { it.isDigit() || it in 'a'..'f' || it in 'A'..'F' }) {
                return ChunkDecode.Invalid
            }
            val size = sizeText.toLongOrNull(16) ?: return ChunkDecode.Invalid
            if (size < 0 || size > MAX_BODY_BYTES) return ChunkDecode.Invalid
            pos = lineEnd + 2
            if (size == 0L) {
                if (pos + 2 <= data.size &&
                    data[pos] == '\r'.code.toByte() &&
                    data[pos + 1] == '\n'.code.toByte()
                ) {
                    return ChunkDecode.Complete(out.toByteArray())
                }
                val trailerEnd = findHeaderEndFrom(data, pos)
                if (trailerEnd < 0) {
                    return if (data.size - pos > MAX_HEADER_BYTES) ChunkDecode.Invalid else ChunkDecode.Incomplete
                }
                return ChunkDecode.Complete(out.toByteArray())
            }
            if (out.size() + size > MAX_BODY_BYTES) return ChunkDecode.Invalid
            val chunkEnd = pos + size.toInt()
            if (chunkEnd + 2 > data.size) return ChunkDecode.Incomplete
            out.write(data, pos, size.toInt())
            pos = chunkEnd
            if (data[pos] != '\r'.code.toByte() || data[pos + 1] != '\n'.code.toByte()) {
                return ChunkDecode.Invalid
            }
            pos += 2
        }
    }

    private fun findHeaderEnd(bytes: ByteArray): Int {
        for (index in 0..(bytes.size - 4)) {
            if (bytes[index] == '\r'.code.toByte() &&
                bytes[index + 1] == '\n'.code.toByte() &&
                bytes[index + 2] == '\r'.code.toByte() &&
                bytes[index + 3] == '\n'.code.toByte()
            ) {
                return index
            }
        }
        return -1
    }

    private fun findHeaderEndFrom(bytes: ByteArray, start: Int): Int {
        if (start + 2 <= bytes.size &&
            bytes[start] == '\r'.code.toByte() &&
            bytes[start + 1] == '\n'.code.toByte()
        ) {
            return start
        }
        for (index in start..(bytes.size - 4)) {
            if (bytes[index] == '\r'.code.toByte() &&
                bytes[index + 1] == '\n'.code.toByte() &&
                bytes[index + 2] == '\r'.code.toByte() &&
                bytes[index + 3] == '\n'.code.toByte()
            ) {
                return index
            }
        }
        return -1
    }

    private fun findCrlf(bytes: ByteArray, start: Int): Int {
        for (index in start..(bytes.size - 2)) {
            if (bytes[index] == '\r'.code.toByte() && bytes[index + 1] == '\n'.code.toByte()) return index
        }
        return -1
    }

    private class ProbeCancelled : RuntimeException(null, null, false, false)
}
