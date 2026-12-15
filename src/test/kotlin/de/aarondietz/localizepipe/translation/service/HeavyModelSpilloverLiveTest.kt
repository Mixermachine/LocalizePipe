package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.settings.OllamaRuntimeMode
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.InstalledModels
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
 * The 35B family does not fit this machine's device memory. Ollama's auto-fit therefore fails at
 * startup, and the service must fall back to running every layer on the CPU over unified RAM
 * instead of reporting a model error for every row.
 *
 * Opt-in, because it loads 22 GB and takes a minute: create `build/tmp/enable-live-ollama`. It also
 * skips when the daemon or the model is missing, so a normal suite never touches the network.
 */
class HeavyModelSpilloverLiveTest {

    private val baseUrl = "http://127.0.0.1:11434"
    private val model = "index-translate:35b"
    private val outputFile = Path.of("build", "tmp", "heavy-spillover.txt")

    @Test
    fun theHeavyFamilyRunsFromUnifiedRamWhenTheDeviceCannotHoldIt() {
        assumeTrue("opt-in: create build/tmp/enable-live-ollama", Files.exists(Path.of("build", "tmp", "enable-live-ollama")))
        assumeTrue("Ollama is not reachable at $baseUrl", reachable())
        assumeTrue("$model is not installed", installedTags().any { it == model || it.startsWith("$model:") })

        val settings = TranslationSettingsService().apply {
            state.routingModeName = RoutingMode.SPECIFIC.name
            state.ollamaModel = model
            state.ollamaModelManuallySelected = true
            state.sourceLocaleTag = "en"
            timeoutSecondsConfig = 900
            // AUTO is the point: it is what fails to place 22 GB on the device.
            ollamaRuntimeMode = OllamaRuntimeMode.AUTO
        }
        assertEquals("index-translate-35b", settings.selectedFamilyId())

        // The machine's real tags and Modelfiles: the tuned variant (num_gpu 0) must be the one
        // called, which is the difference between honouring the local config and rediscovering it.
        val references = de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
            .installedModelNames(baseUrl, timeoutSeconds = 5).orEmpty()
        assumeTrue("-opt variants are needed for this check", references.any { it.endsWith("-opt") })
        val profiles = de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
            .installedModelProfiles(baseUrl, references, timeoutSeconds = 5)
        val installed = InstalledModels.Known(references, profiles)
        val heavyFamily = de.aarondietz.localizepipe.generated.ModelCatalogGenerated
            .family("index-translate-35b") ?: error("missing 35b family")
        val callTag = installed.tagFor(heavyFamily)
        assumeTrue("the tuned 35B tag is not installed here", callTag.endsWith("-opt"))

        val service = LocalAiTranslationService(
            settings,
            installedModelsProvider = { installed },
            sourceLocaleTagProvider = { "en" },
        )

        // Under heavy-families-contract the 35B family is unmeasured at this delivery, so the row would be
        // refused by the policy gate; the below-bar override lets it through — the spillover is under test here.
        settings.setAllowBelowBarTranslationsFromUi(true)
        val rows = listOf(row("k1", "be"))
        val result = service.translateRows(
            rows = rows,
            languageSettings = emptyMap(),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
        )

        val single = result.single()
        Files.createDirectories(outputFile.parent)
        Files.writeString(
            outputFile,
            "callTag=$callTag\nprofile=${installed.profileFor(callTag)?.tuningSummary()}\n" +
                "status=${single.status}\nmessage=${single.message}\ntext=${single.proposedText}",
        )

        assertEquals("the row must be translated, not failed: ${single.message}", RowStatus.READY, single.status)
        val text = single.proposedText.orEmpty()
        assertTrue("expected a translation, got: $text", text.isNotBlank())
        assertFalse("reasoning leaked into the translation: $text", looksLikeReasoning(text))
    }

    private fun looksLikeReasoning(text: String): Boolean {
        val lower = text.lowercase()
        return lower.contains("<think") || lower.contains("</think") ||
            lower.contains("okay, the user wants") || lower.contains("let me start")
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
