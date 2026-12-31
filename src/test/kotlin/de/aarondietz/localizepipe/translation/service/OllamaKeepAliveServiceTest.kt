package de.aarondietz.localizepipe.translation.service

import com.intellij.openapi.progress.ProcessCanceledException
import com.sun.net.httpserver.HttpServer
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.settings.OllamaRuntimeMode
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import de.aarondietz.localizepipe.translation.InstalledModels
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

/**
 * Loopback-HttpServer coverage for the opt-in Ollama keep-alive setting. No live Ollama is needed:
 * the server records every /api/generate body, including explicit unload requests.
 */
class OllamaKeepAliveServiceTest {
    private val modelTag = "translategemma:12b"

    private class FakeOllama(private val gpuFailureOnce: Boolean = false) : AutoCloseable {
        val requests = CopyOnWriteArrayList<String>()
        private val generationCount = AtomicInteger(0)
        private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/api/generate") { exchange ->
                val body = exchange.requestBody.readBytes().toString(Charsets.UTF_8)
                requests += body
                val parsed = Json.parseToJsonElement(body).jsonObject
                val isGeneration = parsed.containsKey("prompt")
                val statusAndBody = if (isGeneration) {
                    val attempt = generationCount.incrementAndGet()
                    if (gpuFailureOnce && attempt == 1) {
                        500 to """{"error":"out-of-memory during startup"}"""
                    } else {
                        200 to buildString {
                            appendLine("""{"response":"Hallo","done":false}""")
                            appendLine("""{"done":true,"eval_count":1,"eval_duration":1000000}""")
                        }
                    }
                } else {
                    200 to """{"done":true}"""
                }
                val bytes = statusAndBody.second.toByteArray(Charsets.UTF_8)
                exchange.responseHeaders.add("Content-Type", "application/x-ndjson")
                exchange.sendResponseHeaders(statusAndBody.first, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
                exchange.close()
            }
            start()
        }

        val baseUrl: String get() = "http://127.0.0.1:${server.address.port}"

        override fun close() {
            server.stop(0)
        }
    }

    private fun row(id: String, locale: String = "de") = StringEntryRow(
        id = id,
        key = id,
        baseText = "Hello",
        localizedText = null,
        proposedText = null,
        localeTag = locale,
        localeQualifierRaw = locale,
        localeFilePath = null,
        resourceRootPath = "res",
        moduleName = null,
        originKind = ResourceKind.ANDROID_RES,
        status = RowStatus.MISSING,
    )

    private fun settings(
        baseUrl: String,
        enabled: Boolean = false,
        minutes: Int = 5,
    ): TranslationSettingsService = TranslationSettingsService().apply {
        ollamaBaseUrl = baseUrl
        routingMode = RoutingMode.SPECIFIC
        setOllamaModelFromUi(modelTag)
        ollamaRuntimeMode = OllamaRuntimeMode.AUTO
        setAllowBelowBarTranslationsFromUi(true)
        setOllamaKeepAliveEnabledFromUi(enabled)
        setOllamaKeepAliveMinutesFromUi(minutes)
    }

    private fun service(
        settings: TranslationSettingsService,
        unloaded: MutableList<String>? = null,
    ): LocalAiTranslationService = LocalAiTranslationService(
        settings,
        installedModelsProvider = { InstalledModels.Known(setOf(modelTag)) },
        modelUnloader = unloaded?.let { calls -> { tag: String -> calls += tag } },
        sourceLocaleTagProvider = { "en" },
    )

    private fun parsedRequests(fake: FakeOllama): List<JsonObject> =
        fake.requests.map { Json.parseToJsonElement(it).jsonObject }

    private fun generationRequests(requests: List<JsonObject>): List<JsonObject> =
        requests.filter { it.containsKey("prompt") }

    private fun unloadRequests(requests: List<JsonObject>): List<JsonObject> =
        requests.filter { !it.containsKey("prompt") }

    @Test
    fun offOmitsKeepAliveAndUnloadsAtBatchBoundary() {
        FakeOllama().use { fake ->
            val settings = settings(fake.baseUrl, enabled = false)
            val unloaded = mutableListOf<String>()
            val states = mutableListOf<List<BatchState>>()
            service(settings, unloaded).translateRows(
                rows = listOf(row("a")),
                onProgress = { _, _, _ -> },
                onBatchState = { states += it },
            )
            val generations = generationRequests(parsedRequests(fake))
            assertTrue(generations.isNotEmpty())
            assertTrue(generations.all { it["keep_alive"] == null })
            assertEquals(listOf(modelTag), unloaded)
            assertEquals(BatchPhase.DONE, states.last().single().phase)
        }
    }

    @Test
    fun onSendsKeepAliveAndSuppressesBoundaryUnloadWhileReachingDone() {
        FakeOllama().use { fake ->
            val settings = settings(fake.baseUrl, enabled = true, minutes = 5)
            val unloaded = mutableListOf<String>()
            val states = mutableListOf<List<BatchState>>()
            service(settings, unloaded).translateRows(
                rows = listOf(row("a")),
                onProgress = { _, _, _ -> },
                onBatchState = { states += it },
            )
            val generations = generationRequests(parsedRequests(fake))
            assertTrue(generations.isNotEmpty())
            assertTrue(generations.all { it["keep_alive"]?.jsonPrimitive?.content == "300" })
            assertTrue("explicit unload must be suppressed: $unloaded", unloaded.isEmpty())
            assertEquals("batch lifecycle must still reach DONE", BatchPhase.DONE, states.last().single().phase)
        }
    }

    @Test
    fun realUnloadPathPostsKeepAliveZeroOnlyWhenOff() {
        FakeOllama().use { fake ->
            val settings = settings(fake.baseUrl, enabled = false)
            service(settings).translateRows(
                rows = listOf(row("a")),
                onProgress = { _, _, _ -> },
            )
            val requests = parsedRequests(fake)
            val generations = generationRequests(requests)
            val unloads = unloadRequests(requests)
            assertTrue(generations.isNotEmpty())
            assertTrue(generations.all { it["keep_alive"] == null })
            assertEquals("off must issue one follow-up unload request", 1, unloads.size)
            assertEquals("0", unloads.single()["keep_alive"]?.jsonPrimitive?.content)
            assertEquals(modelTag, unloads.single()["model"]?.jsonPrimitive?.content)
        }

        FakeOllama().use { fake ->
            val settings = settings(fake.baseUrl, enabled = true, minutes = 2)
            service(settings).translateRows(
                rows = listOf(row("a")),
                onProgress = { _, _, _ -> },
            )
            val requests = parsedRequests(fake)
            val generations = generationRequests(requests)
            assertTrue(generations.isNotEmpty())
            assertTrue(generations.all { it["keep_alive"]?.jsonPrimitive?.content == "120" })
            assertTrue("on must not issue an explicit unload request: ${requests.size}", unloadRequests(requests).isEmpty())
        }
    }

    @Test
    fun policyIsCapturedOnceForAllRowsAndUnloadDecisions() {
        // Initially On: edit settings to Off/9 after row 1; row 2 and unload decision must stay On/5.
        FakeOllama().use { fake ->
            val settings = settings(fake.baseUrl, enabled = true, minutes = 5)
            val unloaded = mutableListOf<String>()
            service(settings, unloaded).translateRows(
                rows = listOf(row("a"), row("b")),
                onProgress = { _, processed, _ ->
                    if (processed == 1) {
                        settings.setOllamaKeepAliveEnabledFromUi(false)
                        settings.setOllamaKeepAliveMinutesFromUi(9)
                    }
                },
            )
            val generations = generationRequests(parsedRequests(fake))
            assertEquals(2, generations.size)
            assertTrue(generations.all { it["keep_alive"]?.jsonPrimitive?.content == "300" })
            assertTrue("captured On policy must suppress unload: $unloaded", unloaded.isEmpty())
        }

        // Initially Off: edit settings to On/7 after row 1; row 2 and unload decision must stay Off.
        FakeOllama().use { fake ->
            val settings = settings(fake.baseUrl, enabled = false, minutes = 5)
            val unloaded = mutableListOf<String>()
            service(settings, unloaded).translateRows(
                rows = listOf(row("a"), row("b")),
                onProgress = { _, processed, _ ->
                    if (processed == 1) {
                        settings.setOllamaKeepAliveEnabledFromUi(true)
                        settings.setOllamaKeepAliveMinutesFromUi(7)
                    }
                },
            )
            val generations = generationRequests(parsedRequests(fake))
            assertEquals(2, generations.size)
            assertTrue(generations.all { it["keep_alive"] == null })
            assertEquals("captured Off policy must still unload", listOf(modelTag), unloaded)
        }
    }

    @Test
    fun cancellationFollowsCapturedPolicyForExplicitUnload() {
        for (enabled in listOf(false, true)) {
            FakeOllama().use { fake ->
                val settings = settings(fake.baseUrl, enabled = enabled, minutes = 5)
                val unloaded = mutableListOf<String>()
                var cancel = false
                try {
                    service(settings, unloaded).translateRows(
                        rows = listOf(row("a"), row("b")),
                        onProgress = { _, processed, _ -> if (processed == 1) cancel = true },
                        shouldCancel = { cancel },
                    )
                    fail("expected cancellation before row 2")
                } catch (_: ProcessCanceledException) {
                    // expected
                }
                if (enabled) {
                    assertTrue("On must not unload on cancellation: $unloaded", unloaded.isEmpty())
                } else {
                    assertEquals("Off must unload unfinished model on cancellation", listOf(modelTag), unloaded)
                }
            }
        }
    }

    @Test
    fun cpuSpilloverRetryUsesTheSameKeepAlive() {
        FakeOllama(gpuFailureOnce = true).use { fake ->
            val settings = settings(fake.baseUrl, enabled = true, minutes = 3)
            service(settings).translateRows(
                rows = listOf(row("a")),
                onProgress = { _, _, _ -> },
            )
            val requests = parsedRequests(fake)
            val generations = generationRequests(requests)
            assertEquals("initial AUTO attempt plus CPU retry", 2, generations.size)
            assertTrue(generations.all { it["keep_alive"]?.jsonPrimitive?.content == "180" })
            val firstOptions = generations[0]["options"]!!.jsonObject
            val secondOptions = generations[1]["options"]!!.jsonObject
            assertNull(firstOptions["num_gpu"])
            assertEquals("0", secondOptions["num_gpu"]?.jsonPrimitive?.content)
            assertTrue("On must not post an unload request: $requests", unloadRequests(requests).isEmpty())
        }
    }
}
