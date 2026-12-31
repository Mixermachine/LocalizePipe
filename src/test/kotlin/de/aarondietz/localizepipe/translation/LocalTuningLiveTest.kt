package de.aarondietz.localizepipe.translation

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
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
 * Reads this machine's real Modelfiles and checks that the tuned tags would be the ones called.
 *
 * Opt-in (`build/tmp/enable-live-ollama`), though cheap: it only calls `/api/tags` and `/api/show`,
 * never loads a model. Skips when the daemon is unreachable.
 */
class LocalTuningLiveTest {

    private val baseUrl = "http://127.0.0.1:11434"

    @Test
    fun thisMachinesTunedTagsAreDetectedAndPreferred() {
        assumeTrue("opt-in: create build/tmp/enable-live-ollama", Files.exists(Path.of("build", "tmp", "enable-live-ollama")))
        assumeTrue("Ollama is not reachable at $baseUrl", reachable())

        val names = OllamaModelAvailabilityChecker.installedModelNames(baseUrl, timeoutSeconds = 5)
        assertNotNull("installed tags must be readable", names)
        val references = names.orEmpty()
        assumeTrue("no -opt variants on this machine; nothing to assert", references.any { it.endsWith("-opt") })

        val profiles = OllamaModelAvailabilityChecker.installedModelProfiles(baseUrl, references, timeoutSeconds = 5)
        val tuned = profiles.values.filter { it.isTuned }.sortedBy { it.reference }
        Files.createDirectories(Path.of("build", "tmp"))
        Files.writeString(
            Path.of("build", "tmp", "local-tuning.txt"),
            tuned.joinToString("\n") { "${it.reference}: ${it.tuningSummary()}" },
        )

        assertTrue("expected at least one tuned tag among $references", tuned.isNotEmpty())

        val installed = InstalledModels.Known(references, profiles)
        for (familyId in listOf("index-translate-9b", "index-translate-35b", "translategemma-12b")) {
            val family = ModelCatalogGenerated.family(familyId) ?: continue
            if (!installed.hasAnyOf(family)) continue
            val chosen = installed.tagFor(family)
            val profile = installed.profileFor(chosen)
            assertEquals(
                "a tuned variant of $familyId must be called instead of its stock tag",
                true,
                profile?.isTuned ?: false,
            )
        }
    }

    private fun reachable(): Boolean = runCatching {
        val request = HttpRequest.newBuilder(URI.create("$baseUrl/api/tags"))
            .timeout(Duration.ofSeconds(3)).GET().build()
        HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build()
            .send(request, HttpResponse.BodyHandlers.ofString()).statusCode() == 200
    }.getOrDefault(false)
}
