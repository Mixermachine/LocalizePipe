package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationProviderType
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import de.aarondietz.localizepipe.translation.InstalledModels
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration

/**
 * The model-plan UI claims a lifecycle: queued, loading, generating, done, cheapest model first.
 * This drives the real service against a real daemon and records what it actually published.
 *
 * Opt-in (`build/tmp/enable-live-ollama`): loads two models and takes a minute or so.
 */
class BatchLifecycleLiveTest {

    private val baseUrl = "http://127.0.0.1:11434"

    @Test
    fun theRunPublishesQueuedLoadingGeneratingDoneInCostOrder() {
        assumeTrue("opt-in: create build/tmp/enable-live-ollama", Files.exists(Path.of("build", "tmp", "enable-live-ollama")))
        assumeTrue("Ollama is not reachable at $baseUrl", reachable())
        val installed = installedTags()
        assumeTrue("needs both small families", "index-translate:9b".let { installed.any { t -> t == it || t.startsWith("$it:") } } &&
            installed.any { it.startsWith("translategemma:12b") })

        val settings = TranslationSettingsService().apply {
            state.providerType = TranslationProviderType.OLLAMA
            state.routingModeName = RoutingMode.SMALL_HYBRID.name
            state.ollamaModelManuallySelected = false
            state.sourceLocaleTag = "en"
            timeoutSecondsConfig = 900
        }

        val service = LocalAiTranslationService(
            settings,
            installedModelsProvider = { InstalledModels.Unknown },
        ) { "en" }

        val events = ArrayList<List<BatchState>>()
        service.translateRows(
            rows = listOf(row("k1", "ar"), row("k2", "hi")),
            languageSettings = emptyMap(),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
            onBatchState = { events.add(it) },
        )

        Files.createDirectories(Path.of("build", "tmp"))
        Files.writeString(
            Path.of("build", "tmp", "batch-lifecycle.txt"),
            events.mapIndexed { index, snapshot ->
                "#$index " + snapshot.joinToString(" | ") { "${it.callTag}=${it.phase}" }
            }.joinToString("\n"),
        )

        assertTrue("no batch state was published", events.isNotEmpty())
        val first = events.first()
        assertTrue("the plan must be published before anything loads", first.all { it.phase == BatchPhase.WAITING })
        assertEquals("both rows are in one plan", 2, first.size)

        // Cheapest first: 9B (6.4 GB) before 12B (8.7 GB runtime).
        assertEquals(
            listOf("index-translate:9b", "translategemma:12b"),
            first.map { it.callTag },
        )

        // Every batch must be seen loading, then generating, then done.
        for (tag in first.map { it.callTag }) {
            val phases = events.mapNotNull { snapshot -> snapshot.firstOrNull { it.callTag == tag }?.phase }
            assertTrue("$tag never reported LOADING: $phases", BatchPhase.LOADING in phases)
            assertTrue("$tag never reported GENERATING: $phases", BatchPhase.GENERATING in phases)
            assertEquals("$tag must end DONE", BatchPhase.DONE, phases.last())
        }

        // One model at a time: never two batches generating simultaneously.
        for (snapshot in events) {
            val active = snapshot.count { it.phase == BatchPhase.GENERATING }
            assertTrue("more than one model generating at once: $snapshot", active <= 1)
        }
    }

    private fun client() = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build()

    private fun reachable(): Boolean = runCatching {
        val request = HttpRequest.newBuilder(URI.create("$baseUrl/api/tags"))
            .timeout(Duration.ofSeconds(3)).GET().build()
        client().send(request, HttpResponse.BodyHandlers.ofString()).statusCode() == 200
    }.getOrDefault(false)

    private fun installedTags(): List<String> = runCatching {
        val request = HttpRequest.newBuilder(URI.create("$baseUrl/api/tags"))
            .timeout(Duration.ofSeconds(5)).GET().build()
        val body = client().send(request, HttpResponse.BodyHandlers.ofString()).body()
        Regex("\"name\"\\s*:\\s*\"([^\"]+)\"").findAll(body).map { it.groupValues[1] }.toList()
    }.getOrDefault(emptyList())

    private fun row(id: String, locale: String) = StringEntryRow(
        id = id,
        key = id,
        baseText = "Settings",
        localizedText = null,
        proposedText = null,
        localeTag = locale,
        localeQualifierRaw = locale,
        localeFilePath = null,
        resourceRootPath = "",
        moduleName = null,
        originKind = ResourceKind.ANDROID_RES,
        status = RowStatus.MISSING,
    )
}
