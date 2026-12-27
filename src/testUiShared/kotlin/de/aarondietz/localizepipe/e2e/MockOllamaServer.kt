package de.aarondietz.localizepipe.e2e

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.net.BindException
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import java.util.Collections
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Deterministic local Ollama-compatible HTTP server used by the Starter E2E tests.
 *
 * The product talks to `http://127.0.0.1:11434` without a test-only override, so this server binds
 * that fixed loopback port and fails loudly when it is already occupied instead of silently
 * reaching a real Ollama daemon.
 *
 * Progress is deterministic and streamed in NDJSON frames: `/api/generate` stages frames over
 * [generateDelayMs] and `/api/pull` streams manifest/layer frames over [pullDelayMs]. Both default
 * to short human-observable delays so E2E assertions can see busy/progress UI; contract tests pass
 * zero delays. Tags are stateful: a successful pull installs the requested reference and a
 * delete removes it, so product refresh/removal flows are exercised against real state changes.
 */
class MockOllamaServer(
    private val port: Int = DEFAULT_PORT,
    @Volatile var generateDelayMs: Long = DEFAULT_GENERATE_DELAY_MS,
    @Volatile var pullDelayMs: Long = DEFAULT_PULL_DELAY_MS,
    initialTags: Set<String> = defaultTags(),
) : AutoCloseable {
    data class RecordedRequest(
        val method: String,
        val path: String,
        val body: String,
        val unload: Boolean = false,
        val prompt: String? = null,
        val baseText: String? = null,
    )

    private val requests = CopyOnWriteArrayList<RecordedRequest>()
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }
    private var server: HttpServer? = null
    @Volatile private var executor = Executors.newFixedThreadPool(6)

    /** Live installed model names returned by `/api/tags`; a pull adds, a delete removes. */
    val tags: MutableSet<String> = Collections.synchronizedSet(LinkedHashSet(initialTags))

    /** Mutable daemon facts/failure injection; tests change these while the IDE runs. */
    @Volatile var version: String = MINIMUM_VERSION
    /** Optional delay before response headers on generate (timeout testing). */
    @Volatile var generatePreResponseDelayMs: Long = 0L

    /** `/api/version` failure injection: non-null returns this HTTP status instead of a version. */
    @Volatile var versionHttpStatus: Int? = null
    /** Optional delay before answering `/api/version` (probe-timeout testing). */
    @Volatile var versionDelayMs: Long = 0L

    /** `/api/tags` failure injection: non-null returns this HTTP status; malformed body override. */
    @Volatile var tagsHttpStatus: Int? = null
    @Volatile var tagsRawResponse: String? = null

    /** `/api/show` parameter overrides by exact model name (e.g. tuned `num_gpu 0`). */
    @Volatile var showParameters: Map<String, String> = emptyMap()

    /** `/api/generate` failure injection keyed by extracted base text. */
    val failingGenerateBaseTexts: MutableSet<String> = CopyOnWriteArraySet()
    val malformedGenerateBaseTexts: MutableSet<String> = CopyOnWriteArraySet()
    val emptyGenerateBaseTexts: MutableSet<String> = CopyOnWriteArraySet()
    @Volatile var generateOverrideTextByBaseText: Map<String, String> = emptyMap()

    /** `/api/pull` failure injection and behavior. */
    @Volatile var failPull: Boolean = false
    @Volatile var pullFailureMessage: String = "simulated pull failure"
    @Volatile var pullHttpStatus: Int? = null
    @Volatile var pullAddsTag: Boolean = true

    /** `/api/delete` failure injection. */
    @Volatile var deleteHttpStatus: Int? = null

    /** Observability for cancellation/failure tests. */
    val cancelledGenerateStreams = AtomicInteger(0)
    val completedPulls: MutableList<String> = CopyOnWriteArrayList()
    val deletedModels: MutableList<String> = CopyOnWriteArrayList()

    fun start(): MockOllamaServer {
        if (executor.isShutdown) {
            executor = Executors.newFixedThreadPool(6)
        }
        val httpServer = try {
            HttpServer.create(InetSocketAddress("127.0.0.1", port), 0)
        } catch (e: BindException) {
            throw IllegalStateException(
                "Mock Ollama could not bind 127.0.0.1:$port; stop the local Ollama daemon or free the port before E2E tests.",
                e,
            )
        }
        httpServer.executor = executor
        handlers().forEach { (path, handler) ->
            httpServer.createContext(path) { exchange ->
                try {
                    handler(exchange)
                } catch (e: Throwable) {
                    runCatching {
                        respond(exchange, 500, "application/json", """{"error":${JsonPrimitive(e.message ?: e.javaClass.simpleName)}}""")
                    }
                }
            }
        }
        httpServer.start()
        server = httpServer
        return this
    }

    override fun close() {
        runCatching { server?.stop(0) }
        server = null
        executor.shutdownNow()
    }

    fun recordedRequests(): List<RecordedRequest> = requests.toList()

    fun paths(): List<String> = requests.map { it.path }

    fun translationRequests(): List<RecordedRequest> = requests.filter { it.path == "/api/generate" && !it.unload }

    fun unloadRequests(): List<RecordedRequest> = requests.filter { it.unload }

    fun translationPrompts(): List<String> = translationRequests().mapNotNull { it.prompt }

    fun pullRequests(): List<RecordedRequest> = requests.filter { it.path == "/api/pull" }

    fun deleteRequests(): List<RecordedRequest> = requests.filter { it.path == "/api/delete" }

    fun installTag(tag: String) {
        tags.add(tag.trim())
    }

    fun uninstallTag(tag: String) {
        tags.remove(tag.trim())
    }

    fun resetFailureControls() {
        generatePreResponseDelayMs = 0L
        version = MINIMUM_VERSION
        versionHttpStatus = null
        tagsHttpStatus = null
        tagsRawResponse = null
        showParameters = emptyMap()
        failingGenerateBaseTexts.clear()
        malformedGenerateBaseTexts.clear()
        emptyGenerateBaseTexts.clear()
        generateOverrideTextByBaseText = emptyMap()
        failPull = false
        pullFailureMessage = "simulated pull failure"
        pullHttpStatus = null
        pullAddsTag = true
        deleteHttpStatus = null
    }

    private fun handlers(): Map<String, (HttpExchange) -> Unit> = mapOf(
        "/api/version" to { exchange ->
            if (exchange.requestMethod != "GET") {
                respond(exchange, 405, "application/json", """{"error":"method"}""")
            } else {
                requests += RecordedRequest(exchange.requestMethod, "/api/version", "")
                val delay = versionDelayMs
                if (delay > 0L) runCatching { Thread.sleep(delay) }
                val status = versionHttpStatus
                if (status != null) {
                    respond(exchange, status, "application/json", """{"error":"simulated version failure"}""")
                } else {
                    respond(exchange, 200, "application/json", """{"version":${JsonPrimitive(version)}}""")
                }
            }
        },
        "/api/tags" to { exchange ->
            if (exchange.requestMethod != "GET") {
                respond(exchange, 405, "application/json", """{"error":"method"}""")
            } else {
                requests += RecordedRequest(exchange.requestMethod, "/api/tags", "")
                val status = tagsHttpStatus
                if (status != null) {
                    respond(exchange, status, "application/json", """{"error":"simulated tags failure"}""")
                } else {
                    val raw = tagsRawResponse
                    if (raw != null) {
                        respond(exchange, 200, "application/json", raw)
                    } else {
                        val snapshot = synchronized(tags) { tags.toList().sorted() }
                        val models = snapshot.joinToString(",") { """{"name":${JsonPrimitive(it)}}""" }
                        respond(exchange, 200, "application/json", """{"models":[$models]}""")
                    }
                }
            }
        },
        "/api/show" to { exchange ->
            if (exchange.requestMethod != "POST") {
                respond(exchange, 405, "application/json", """{"error":"method"}""")
            } else {
                val body = readBody(exchange)
                requests += RecordedRequest(exchange.requestMethod, "/api/show", body)
                val requested = parseModelName(body)
                if (requested != null && showParameters.containsKey(requested)) {
                    val params = showParameters.getValue(requested)
                    respond(
                        exchange,
                        200,
                        "application/json",
                        """{"parameters":${JsonPrimitive(params)},"modelfile":${JsonPrimitive("FROM $requested")}}""",
                    )
                } else {
                    respond(exchange, 200, "application/json", """{"parameters":"","modelfile":""}""")
                }
            }
        },
        "/api/generate" to { exchange ->
            if (exchange.requestMethod != "POST") {
                respond(exchange, 405, "application/json", """{"error":"method"}""")
                return@to
            }
            val body = readBody(exchange)
            val classified = classifyGenerateRequest(body)
            val request = RecordedRequest(
                method = exchange.requestMethod,
                path = "/api/generate",
                body = body,
                unload = classified.unload,
                prompt = classified.prompt,
                baseText = classified.baseText,
            )
            requests += request
            if (classified.unload) {
                respond(exchange, 200, "application/json", """{"done":true}""")
            } else {
                val requestedModel = parseModelName(body)
                val installedNow = synchronized(tags) { tags.toSet() }
                if (requestedModel != null && requestedModel !in installedNow) {
                    // Ollama fails generation for a model that is not present in /api/tags.
                    respond(
                        exchange,
                        404,
                        "application/json",
                        """{"error":${JsonPrimitive("model '$requestedModel' not found")}}""",
                    )
                    return@to
                }
                val baseText = classified.baseText.orEmpty()
                if (baseText in failingGenerateBaseTexts) {
                    respond(exchange, 500, "application/json", """{"error":"simulated generation failure"}""")
                    return@to
                }
                if (baseText in malformedGenerateBaseTexts) {
                    respond(exchange, 200, "application/x-ndjson", "not-json\n{\"response\":\"\"\n")
                    return@to
                }
                val translation = when {
                    baseText in emptyGenerateBaseTexts -> ""
                    generateOverrideTextByBaseText.containsKey(baseText) ->
                        generateOverrideTextByBaseText.getValue(baseText)
                    else -> translationFor(baseText)
                }
                val frames = mutableListOf<String>()
                frames += """{"response":"","done":false}"""
                frames += """{"response":"","done":false}"""
                frames += """{"response":${JsonPrimitive(translation)},"done":false}"""
                frames += """{"response":"","done":true,"eval_count":5,"eval_duration":1000000000}"""
                if (generatePreResponseDelayMs > 0) {
                    try {
                        sleepInterruptibly(generatePreResponseDelayMs)
                    } catch (e: InterruptedException) {
                        Thread.currentThread().interrupt()
                        cancelledGenerateStreams.incrementAndGet()
                        return@to
                    }
                }
                streamNdjson(exchange, frames, generateDelayMs, onCancelled = {
                    cancelledGenerateStreams.incrementAndGet()
                })
            }
        },
        "/api/pull" to { exchange ->
            if (exchange.requestMethod != "POST") {
                respond(exchange, 405, "application/json", """{"error":"method"}""")
            } else {
                val body = readBody(exchange)
                requests += RecordedRequest(exchange.requestMethod, "/api/pull", body)
                val requested = parseModelName(body)
                val httpFailure = pullHttpStatus
                if (httpFailure != null) {
                    respond(exchange, httpFailure, "application/json", """{"error":${JsonPrimitive(pullFailureMessage)}}""")
                    return@to
                }
                val total = 1_000_000L
                val frames = mutableListOf<String>()
                if (failPull) {
                    frames += """{"status":"pulling manifest"}"""
                    frames += """{"status":"pulling layer","completed":250000,"total":$total}"""
                    frames += """{"error":${JsonPrimitive(pullFailureMessage)}}"""
                } else {
                    frames += """{"status":"pulling manifest"}"""
                    frames += """{"status":"pulling layer","completed":250000,"total":$total}"""
                    frames += """{"status":"pulling layer","completed":500000,"total":$total}"""
                    frames += """{"status":"pulling layer","completed":750000,"total":$total}"""
                    frames += """{"status":"pulling layer","completed":$total,"total":$total}"""
                    frames += """{"status":"success"}"""
                }
                val completedNormally = streamNdjson(exchange, frames, pullDelayMs)
                if (completedNormally && !failPull && requested != null) {
                    completedPulls += requested
                    if (pullAddsTag) {
                        tags.add(requested)
                    }
                }
            }
        },
        "/api/delete" to { exchange ->
            if (exchange.requestMethod != "POST" && exchange.requestMethod != "DELETE") {
                respond(exchange, 405, "application/json", """{"error":"method"}""")
            } else {
                val body = readBody(exchange)
                requests += RecordedRequest(exchange.requestMethod, "/api/delete", body)
                val failureStatus = deleteHttpStatus
                if (failureStatus != null) {
                    respond(exchange, failureStatus, "application/json", """{"error":"simulated delete failure"}""")
                    return@to
                }
                val requested = parseModelName(body)
                if (requested != null) {
                    deletedModels += requested
                    tags.remove(requested)
                    // Also remove all spellings of the same family when product deletes a family.
                    val familyId = ModelRoutingFamily.familyOf(requested)
                    if (familyId != null) {
                        val familySpellings = synchronized(tags) {
                            tags.filter { ModelRoutingFamily.familyOf(it) == familyId }
                        }
                        familySpellings.forEach { tags.remove(it) }
                    }
                }
                respond(exchange, 200, "application/json", "{}")
            }
        },
    )

    private fun parseModelName(body: String): String? {
        val obj = runCatching { json.parseToJsonElement(body).jsonObject }.getOrNull() ?: return null
        val raw = obj["name"]?.let { runCatching { it.jsonPrimitive.contentOrNull }.getOrNull() }
            ?: obj["model"]?.let { runCatching { it.jsonPrimitive.contentOrNull }.getOrNull() }
        return raw?.trim()?.takeIf { it.isNotEmpty() }
    }

    private fun readBody(exchange: HttpExchange): String =
        exchange.requestBody.use { it.readBytes().toString(StandardCharsets.UTF_8) }

    private fun respond(exchange: HttpExchange, status: Int, contentType: String, body: String) {
        val bytes = body.toByteArray(StandardCharsets.UTF_8)
        exchange.responseHeaders.set("Content-Type", "$contentType; charset=utf-8")
        try {
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        } finally {
            exchange.close()
        }
    }

    /**
     * Streams one NDJSON frame every [delayMs]/frames. Returns true when all frames were written;
     * a client disconnect (cancellation) ends the stream quietly and returns false.
     */
    private fun streamNdjson(
        exchange: HttpExchange,
        lines: List<String>,
        delayMs: Long,
        onCancelled: (() -> Unit)? = null,
    ): Boolean {
        exchange.responseHeaders.set("Content-Type", "application/x-ndjson; charset=utf-8")
        try {
            exchange.sendResponseHeaders(200, 0)
            if (delayMs <= 0 || lines.isEmpty()) {
                val body = buildString { lines.forEach { append(it).append('\n') } }
                exchange.responseBody.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
                return true
            }
            val framePauseMs = (delayMs / (lines.size - 1).coerceAtLeast(1)).coerceAtLeast(1L)
            for ((index, line) in lines.withIndex()) {
                if (Thread.currentThread().isInterrupted) {
                    onCancelled?.invoke()
                    return false
                }
                exchange.responseBody.write((line + "\n").toByteArray(StandardCharsets.UTF_8))
                exchange.responseBody.flush()
                if (index < lines.lastIndex) {
                    sleepInterruptibly(framePauseMs)
                }
            }
            exchange.responseBody.close()
            return true
        } catch (e: IOException) {
            onCancelled?.invoke()
            return false
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            onCancelled?.invoke()
            return false
        } finally {
            runCatching { exchange.close() }
        }
    }

    private fun sleepInterruptibly(totalMs: Long) {
        var remaining = totalMs
        while (remaining > 0) {
            val slice = minOf(remaining, 100L)
            Thread.sleep(slice)
            remaining -= slice
        }
    }

    data class GenerateClassification(
        val unload: Boolean,
        val prompt: String?,
        val baseText: String?,
    )

    /** Product family classification for delete-family cleanup, using the product's own routing. */
    private object ModelRoutingFamily {
        fun familyOf(tag: String): String? =
            runCatching {
                de.aarondietz.localizepipe.translation.ModelRouting.familyForTag(tag)?.familyId
            }.getOrNull()
    }

    companion object {
        const val DEFAULT_PORT = 11434
        const val BASE_URL = "http://127.0.0.1:11434"
        const val MINIMUM_VERSION = "0.35.0"
        const val DEFAULT_GENERATE_DELAY_MS = 1_500L
        const val DEFAULT_PULL_DELAY_MS = 2_500L

        fun defaultTags(): Set<String> = linkedSetOf("translategemma:12b", "index-translate:9b")

        fun classifyGenerateRequest(body: String): GenerateClassification {
            val obj = runCatching {
                Json { ignoreUnknownKeys = true; isLenient = true }
                    .parseToJsonElement(body).jsonObject
            }.getOrNull()
            val prompt = obj?.get("prompt")?.let { element ->
                runCatching { element.jsonPrimitive.contentOrNull }.getOrNull()
            }?.takeIf { it.isNotBlank() }
            val keepAliveIsZero = isZeroKeepAlive(obj?.get("keep_alive"))
            val unload = prompt == null || keepAliveIsZero
            if (unload) return GenerateClassification(true, prompt, null)
            return GenerateClassification(false, prompt, extractBaseText(prompt))
        }

        fun extractBaseText(prompt: String): String? =
            prompt.lineSequence()
                .lastOrNull { it.startsWith("Text: ") }
                ?.removePrefix("Text: ")

        private fun isZeroKeepAlive(element: kotlinx.serialization.json.JsonElement?): Boolean {
            if (element == null) return false
            val primitive = runCatching { element.jsonPrimitive }.getOrNull() ?: return false
            if (primitive.isString) {
                return (primitive.contentOrNull?.trim() ?: return false).let { it == "0" || it == "0s" }
            }
            return primitive.contentOrNull?.trim() == "0" || primitive.contentOrNull?.trim() == "0.0"
        }

        fun translationFor(baseText: String): String = when (baseText) {
            "Settings" -> "Einstellungen"
            "Welcome" -> "Willkommen"
            "Save" -> "Speichern"
            "Cancel" -> "Abbrechen"
            "LocalizePipe Sample" -> "Meine App"
            else -> fallbackTranslation(baseText)
        }

        fun fallbackTranslation(baseText: String): String =
            if (baseText == "Übersetzung") "Übersetzung 2" else "Übersetzung"

        fun promptContainsBaseText(prompt: String, baseText: String): Boolean =
            extractBaseText(prompt) == baseText
    }
}
