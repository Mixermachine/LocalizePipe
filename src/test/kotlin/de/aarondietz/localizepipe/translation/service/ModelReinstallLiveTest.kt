package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
import de.aarondietz.localizepipe.settings.OllamaModelPullStatus
import de.aarondietz.localizepipe.settings.OllamaPullProgressUpdate
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationProviderType
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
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
 * E2E: a machine that has lost a model mid-life must notice, fall back, download again through the
 * plugin's own path, and then translate with the reclaimed model.
 *
 * The precondition is destructive to prepare (the operator removes the tag), so this class never
 * deletes anything: it asserts the gap, pulls, and proves the gap closed. Opt-in, needs ~6.4 GB of
 * download and a few minutes.
 */
class ModelReinstallLiveTest {

    private val baseUrl = "http://127.0.0.1:11434"
    private val nineBTag = "index-translate:9b"
    private val evidence = Path.of("build", "tmp", "model-reinstall-e2e.txt")

    private val nineB = ModelCatalogGenerated.families.first { it.familyId == "index-translate-9b" }

    @Test
    fun aMissingNineBIsDetectedMissingRedownloadedAndThenUsed() {
        assumeTrue("opt-in: create build/tmp/enable-live-ollama", Files.exists(Path.of("build", "tmp", "enable-live-ollama")))
        assumeTrue("Ollama is not reachable at $baseUrl", reachable())

        val log = StringBuilder()
        fun note(line: String) {
            log.append(line).append(System.lineSeparator())
            println(line)
        }

        // 1. The machine is expected to be short of the model; that is the scenario, not a failure.
        val tagsBefore = installedTags().sorted()
        val before = InstalledModels.Known(tagsBefore.toSet())
        note("tags before (${tagsBefore.size}): ${tagsBefore.joinToString()}")

        val installedInitially = before.isInstalled(nineB) == true
        if (installedInitially) {
            // A second run on the same machine: the download phases have nothing left to prove, but
            // detection and translation still do, so the run continues instead of skipping.
            note("already installed as '${before.tagFor(nineB)}'; download phases skipped")
        } else {
            assertEquals("the 9B family must read as absent", false, before.isInstalled(nineB))
            note("isInstalled(9B) = false, tagFor would fall back to ${before.tagFor(nineB)}")
        }

        // 2. Routing must not pretend the missing model is available: `hi` prefers the 9B, so the
        //    plan has to name the 12B and say the model is not installed.
        var referenceUsed = before.tagFor(nineB)
        if (!installedInitially) {
        val planBefore = ModelRouting.planExecution(
            localeTags = listOf("hi"),
            mode = RoutingMode.SMALL_HYBRID,
            selectedFamilyId = null,
            installed = before,
        )
        val decisionBefore = planBefore.decisions.getValue(0)
        assertTrue("expected a resolved fallback, got $decisionBefore", decisionBefore is ModelRouting.Decision.Resolved)
        decisionBefore as ModelRouting.Decision.Resolved
        assertNotEquals("the missing 9B must not be planned", nineB.familyId, decisionBefore.family.familyId)
        assertTrue(
            "the fallback must be an installed family, got ${decisionBefore.callTag}",
            decisionBefore.callTag.startsWith("translategemma:12b"),
        )
        note("plan before: locale=hi -> family=${decisionBefore.family.familyId} callTag=${decisionBefore.callTag}")
        }

        // 3. Download through the plugin's own pull path, with its progress callbacks.
        if (!installedInitially) {
        //
        // Two references are attempted because they are not equivalent: `index-translate:9b` is a
        // LOCAL alias that only exists on a machine where someone created it, while the upstream
        // artefact is the Hugging Face GGUF. A clean machine rejects the alias outright with
        // "pull model manifest: file does not exist". Page 4 of the wizard must therefore pull the
        // HF reference for these families; recorded as a defect, asserted here so it cannot regress
        // silently.
        // The catalog now knows which reference is installable; the tag goes first only so the
        // failure of the alias stays visible in the evidence.
        val attempts = listOf(nineB.ollamaTag, nineB.installReference).distinct()
        var pullMessage = ""
        var usedReference = ""
        var updateCount = 0
        var failureOfCatalogTag: String? = null
        val started = System.currentTimeMillis()
        for (reference in attempts) {
            val updates = ArrayList<OllamaPullProgressUpdate>()
            var fractionShown = -1
            val result = OllamaModelAvailabilityChecker.pullWithProgress(
                baseUrl = baseUrl,
                requestedModel = reference,
                timeoutSeconds = 1800,
                onProgress = { update ->
                    updates += update
                    val percent = update.fraction?.let { (it * 100).toInt() }
                    if (percent != null && percent != fractionShown) {
                        fractionShown = percent
                        println("  pull $reference ${percent}%")
                    }
                    true
                },
            )
            updateCount += updates.size
            note("pull '$reference' -> ${result.status} (${result.message}) updates=${updates.size}")
            if (result.status == OllamaModelPullStatus.PULLED) {
                usedReference = reference
                break
            }
            pullMessage = result.message
            if (reference == nineB.ollamaTag) failureOfCatalogTag = result.message
        }
        val elapsedSeconds = (System.currentTimeMillis() - started) / 1000
        note("pull used '$usedReference' in ${elapsedSeconds}s, updates total $updateCount")
        assertTrue(
            "no reference could be pulled: $pullMessage; catalog tag failure: $failureOfCatalogTag",
            usedReference.isNotEmpty(),
        )
        assertTrue("the pull path reported no progress", updateCount > 1)
        assertEquals("the catalog tag is not pullable upstream", false, usedReference == nineB.ollamaTag)
        referenceUsed = usedReference
        }

        // 4. Detection must now see it, and prefer the tag that exists.
        val tagsAfter = installedTags().sorted()
        val after = InstalledModels.Known(tagsAfter.toSet())
        note("tags after (${tagsAfter.size}): ${tagsAfter.joinToString()}")
        assertEquals("the 9B family must read as installed again", true, after.isInstalled(nineB))
        val installedReference = after.tagFor(nineB)
        note("installed reference: '$installedReference'")
        assertEquals("the reference called must be the one that exists", referenceUsed, installedReference)
        assertFalse("a stock re-download must not invent tuning", after.profileFor(installedReference)?.isTuned == true)

        // 5. A real translation through the production path, with `hi` routed to the reclaimed 9B.
        val settings = TranslationSettingsService().apply {
            state.providerType = TranslationProviderType.OLLAMA
            state.routingModeName = RoutingMode.SMALL_HYBRID.name
            state.ollamaModelManuallySelected = false
            state.sourceLocaleTag = "en"
            timeoutSecondsConfig = 900
        }
        val service = LocalAiTranslationService(
            settings,
            installedModelsProvider = { after },
        ) { "en" }

        val result = service.translateRows(
            rows = listOf(row("reinstall-1", "hi")),
            languageSettings = emptyMap(),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
        )
        val row = result.single()
        note("translation hi: status=${row.status} proposed=${row.proposedText} message=${row.message}")
        assertEquals("the row must translate, not error: ${row.message}", RowStatus.READY, row.status)
        val proposed = row.proposedText.orEmpty()
        assertTrue("expected a Devanagari translation, got '$proposed'", proposed.any { it.code in 0x0900..0x097F })
        assertFalse("a reasoning trace leaked: $proposed", proposed.lowercase().contains("okay, the user"))

        val planAfter = ModelRouting.planExecution(
            localeTags = listOf("hi"),
            mode = RoutingMode.SMALL_HYBRID,
            selectedFamilyId = null,
            installed = after,
        )
        val decisionAfter = planAfter.decisions.getValue(0) as ModelRouting.Decision.Resolved
        note("plan after: locale=hi -> family=${decisionAfter.family.familyId} callTag=${decisionAfter.callTag}")
        assertEquals("hi must route back to the reinstalled 9B", nineB.familyId, decisionAfter.family.familyId)

        Files.createDirectories(evidence.parent)
        Files.writeString(evidence, log.toString())
    }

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

    private fun client() = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build()

    private fun reachable(): Boolean = runCatching {
        val request = HttpRequest.newBuilder(URI.create("$baseUrl/api/tags"))
            .timeout(Duration.ofSeconds(3)).GET().build()
        client().send(request, HttpResponse.BodyHandlers.ofString()).statusCode() == 200
    }.getOrDefault(false)

    private fun installedTags(): List<String> = runCatching {
        val request = HttpRequest.newBuilder(URI.create("$baseUrl/api/tags"))
            .timeout(Duration.ofSeconds(10)).GET().build()
        val body = client().send(request, HttpResponse.BodyHandlers.ofString()).body()
        Json.parseToJsonElement(body).jsonObject["models"]
            ?.let { it as? JsonArray }
            ?.mapNotNull { it.jsonObject["name"]?.jsonPrimitive?.contentOrNull }
            .orEmpty()
    }.getOrDefault(emptyList())
}
