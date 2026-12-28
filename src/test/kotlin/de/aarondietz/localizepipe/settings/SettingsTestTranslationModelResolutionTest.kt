package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import de.aarondietz.localizepipe.translation.InstalledModels
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.nio.charset.StandardCharsets
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

/**
 * Regression tests for the Settings Test translation installed-model resolution.
 *
 * The test button used `InstalledModels.Unknown` for the actual translation, so a supported
 * Hugging Face pull or a tuned local variant was invisible and the catalog base tag was called.
 * A local ephemeral stub keeps the checks off port 11434 and independent of host RAM/disk.
 */
class SettingsTestTranslationModelResolutionTest : BasePlatformTestCase() {
    private data class RecordedRequest(val method: String, val path: String, val body: String)

    private var server: HttpServer? = null
    private var executor = Executors.newFixedThreadPool(4)
    private val requests = CopyOnWriteArrayList<RecordedRequest>()

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    override fun tearDown() {
        try {
            runCatching { server?.stop(0) }
            server = null
            runCatching { executor.shutdownNow() }
        } finally {
            super.tearDown()
        }
    }

    private fun startStub(installedTags: List<String>, tunedTags: Set<String> = emptySet()): String {
        val http = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        http.executor = executor
        http.createContext("/") { exchange ->
            try {
                handle(exchange, installedTags, tunedTags)
            } catch (error: Throwable) {
                respond(exchange, 500, "application/json", """{"error":${JsonPrimitive(error.message ?: error.javaClass.simpleName)}}""")
            }
        }
        http.start()
        server = http
        return "http://127.0.0.1:${http.address.port}"
    }

    private fun handle(exchange: HttpExchange, installedTags: List<String>, tunedTags: Set<String>) {
        val path = exchange.requestURI.path
        val method = exchange.requestMethod
        val body = exchange.requestBody.use { it.readBytes().toString(StandardCharsets.UTF_8) }
        requests += RecordedRequest(method, path, body)
        when (path) {
            "/api/tags" -> {
                val payload = buildString {
                    append("""{"models":[""")
                    append(installedTags.joinToString(",") { tag ->
                        """{"name":${JsonPrimitive(tag)}}"""
                    })
                    append("]}")
                }
                respond(exchange, 200, "application/json", payload)
            }
            "/api/show" -> {
                val model = runCatching {
                    json.parseToJsonElement(body).jsonObject["model"]?.jsonPrimitive?.content
                }.getOrNull().orEmpty()
                val parameters = if (model in tunedTags) "num_gpu 0" else ""
                respond(
                    exchange,
                    200,
                    "application/json",
                    """{"parameters":${JsonPrimitive(parameters)},"modelfile":""}""",
                )
            }
            "/api/generate" -> {
                val obj = runCatching { json.parseToJsonElement(body).jsonObject }.getOrNull()
                val prompt = obj?.get("prompt")?.let { runCatching { it.jsonPrimitive.content }.getOrNull() }
                if (prompt.isNullOrBlank()) {
                    respond(exchange, 200, "application/json", """{"done":true}""")
                } else {
                    val payload = buildString {
                        append("""{"response":${JsonPrimitive("Einstellungen")},"done":false}""")
                        append('\n')
                        append("""{"response":"","done":true,"eval_count":5,"eval_duration":1000000000}""")
                        append('\n')
                    }
                    respond(exchange, 200, "application/x-ndjson", payload)
                }
            }
            else -> respond(exchange, 404, "application/json", """{"error":"not found"}""")
        }
    }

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

    private fun snapshot(baseUrl: String) = LocalizePipeSettingsConfigurable.SettingsSnapshot(
        routingMode = RoutingMode.SMALL_HYBRID,
        allowBelowBar = false,
        sourceLocaleTag = "en",
        ollamaBaseUrl = baseUrl,
        ollamaModel = null,
        ollamaRuntimeMode = OllamaRuntimeMode.AUTO,
        removeAddedTrailingPeriod = true,
        timeoutSeconds = 10,
        retryCount = 0,
        temperature = 0.1f,
        ollamaKeepAliveEnabled = false,
        ollamaKeepAliveMinutes = 5,
    )

    private fun modelFrom(body: String): String? = runCatching {
        json.parseToJsonElement(body).jsonObject["model"]?.jsonPrimitive?.content
    }.getOrNull()

    private fun promptFrom(body: String): String? = runCatching {
        json.parseToJsonElement(body).jsonObject["prompt"]?.jsonPrimitive?.content
    }.getOrNull()

    fun testHfPulledModelResolvesToInstalledReferenceWithoutBaseAlias() {
        val hfReference = "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M"
        val baseUrl = startStub(listOf("translategemma:12b", hfReference))
        val configurable = LocalizePipeSettingsConfigurable(project).apply {
            ollamaProcessOverride = FakeOllamaProcessControl()
        }

        val result = configurable.executeTestTranslation(
            snapshot(baseUrl),
            sourceText = "Settings",
            targetLocale = "de",
            freeDiskGbOverride = 100L,
            totalRamGbOverride = 64L,
        )

        assertFalse(result.isError)
        assertEquals("Test succeeded", result.statusText)
        assertEquals("Einstellungen", result.outputText)

        val generations = requests.filter { it.path == "/api/generate" && !promptFrom(it.body).isNullOrBlank() }
        assertEquals(1, generations.size)
        assertEquals(hfReference, modelFrom(generations.single().body))

        val unloads = requests.filter { it.path == "/api/generate" && promptFrom(it.body).isNullOrBlank() }
        assertEquals(1, unloads.size)
        assertEquals(hfReference, modelFrom(unloads.single().body))

        val profilesRequested = requests.filter { it.path == "/api/show" }.map { modelFrom(it.body) }.toSet()
        assertTrue("expected /api/show for installed refs, got $profilesRequested", profilesRequested.containsAll(setOf("translategemma:12b", hfReference)))
    }

    fun testTunedVariantWinsWhenProfilesMarkItTuned() {
        val tuned = "index-translate:9b-opt"
        val baseUrl = startStub(
            installedTags = listOf("translategemma:12b", "index-translate:9b", tuned),
            tunedTags = setOf(tuned),
        )
        val configurable = LocalizePipeSettingsConfigurable(project).apply {
            ollamaProcessOverride = FakeOllamaProcessControl()
        }

        val result = configurable.executeTestTranslation(
            snapshot(baseUrl),
            sourceText = "Settings",
            targetLocale = "de",
            freeDiskGbOverride = 100L,
            totalRamGbOverride = 64L,
        )

        assertFalse(result.isError)
        assertEquals("Test succeeded", result.statusText)
        val generations = requests.filter { it.path == "/api/generate" && !promptFrom(it.body).isNullOrBlank() }
        assertEquals(1, generations.size)
        assertEquals(tuned, modelFrom(generations.single().body))
    }

    fun testUnsupportedTargetLocaleReportsFailureWithoutCallingGenerate() {
        val baseUrl = startStub(listOf("translategemma:12b"))
        val configurable = LocalizePipeSettingsConfigurable(project).apply {
            ollamaProcessOverride = FakeOllamaProcessControl()
        }

        val result = configurable.executeTestTranslation(
            snapshot(baseUrl),
            sourceText = "Settings",
            targetLocale = "xx-unsupported",
            freeDiskGbOverride = 100L,
            totalRamGbOverride = 64L,
        )

        assertTrue("unsupported target must be an error: ${result.statusText}", result.isError)
        assertTrue("status=${result.statusText}", result.statusText.contains("Unsupported locale mapping"))
        assertTrue("unsupported target must return no output: ${result.outputText}", result.outputText.isBlank())
        assertTrue(
            "unsupported target must fail before generating: ${requests.map { it.path }}",
            requests.none { it.path == "/api/generate" },
        )
    }

    fun testUnreachableTagsResolvesUnknownWithoutShowLookup() {
        val closedPort = ServerSocket(0).use { it.localPort }
        val configurable = LocalizePipeSettingsConfigurable(project).apply {
            ollamaProcessOverride = FakeOllamaProcessControl()
        }

        val installed = configurable.resolveInstalledModelsForTestTranslation("http://127.0.0.1:$closedPort")

        assertEquals(InstalledModels.Unknown, installed)
        assertTrue("no stub requests expected", requests.isEmpty())
    }
}
