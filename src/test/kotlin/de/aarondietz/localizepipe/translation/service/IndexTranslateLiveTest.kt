package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.settings.OllamaRuntimeMode
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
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
 * End-to-end check against a real Ollama: the payload the plugin builds, sent to the model the
 * plugin would call, inspected for the reasoning monologue the user actually saw.
 *
 * Opt-in, because it needs a GPU, a resident model and ~40 s. Create `build/tmp/enable-live-ollama`
 * to run it; it also skips when the daemon or the model is absent, so a normal suite never touches
 * the network.
 */
class IndexTranslateLiveTest {

    private val baseUrl = "http://127.0.0.1:11434"
    private val model = "index-translate:9b"
    private val outputFile = Path.of("build", "tmp", "index-translate-live.txt")

    @Test
    fun theMeasuredTemplateProducesAMontenegrinTranslationWithoutAReasoningTrace() {
        assumeTrue("opt-in: create build/tmp/enable-live-ollama", Files.exists(Path.of("build", "tmp", "enable-live-ollama")))
        assumeTrue("Ollama is not reachable at $baseUrl", reachable())
        assumeTrue("$model is not installed", installedTags().any { it == model || it.startsWith("$model:") })

        val family = de.aarondietz.localizepipe.translation.ModelRouting.familyForTag(model)
        assumeTrue("family for $model did not resolve", family != null)
        val templateId = family?.promptTemplateId

        // Exactly the path production takes: the family decides the label and the think flag.
        val payload = LocalAiTranslationService.buildOllamaPayload(
            model = model,
            prompt = LocalAiTranslationService.buildPrompt(
                baseText = "Settings > Privacy > Clear cache",
                sourceLangCode = "eng_Latn",
                targetLangCode = LocalAiTranslationService.targetLabelFor(templateId, "cnr_Latn", "cnr-Latn"),
            ),
            temperature = 0.1f,
            runtimeMode = OllamaRuntimeMode.AUTO,
            suppressThinking = templateId?.contains("think") == true,
        )

        val raw = stream(Json.encodeToString(kotlinx.serialization.json.JsonObject.serializer(), payload))
        Files.createDirectories(outputFile.parent)
        Files.writeString(outputFile, raw)

        assertTrue("the payload must ask for a suppressed think block: $payload", payload.toString().contains("\"think\":false"))
        assertTrue("the payload must name the language the way the scores were measured", payload.toString().contains("Montenegrin"))
        assertFalse("a reasoning monologue streamed into the translation: $raw", looksLikeReasoning(raw))
        assertTrue("expected a Montenegrin translation, got: $raw", raw.lowercase().contains("pode"))
    }

    @Test
    fun withoutTheFlagTheSamePromptStreamsTheReasoningTrace() {
        assumeTrue("opt-in: create build/tmp/enable-live-ollama", Files.exists(Path.of("build", "tmp", "enable-live-ollama")))
        assumeTrue("Ollama is not reachable at $baseUrl", reachable())
        assumeTrue("$model is not installed", installedTags().any { it == model || it.startsWith("$model:") })

        val payload = LocalAiTranslationService.buildOllamaPayload(
            model = model,
            prompt = LocalAiTranslationService.buildPrompt(
                baseText = "Settings > Privacy > Clear cache",
                sourceLangCode = "eng_Latn",
                targetLangCode = "Montenegrin (Latin)",
            ),
            temperature = 0.1f,
            runtimeMode = OllamaRuntimeMode.AUTO,
            suppressThinking = false,
        )

        val raw = stream(Json.encodeToString(kotlinx.serialization.json.JsonObject.serializer(), payload))
        Files.writeString(Path.of("build", "tmp", "index-translate-live-control.txt"), raw)

        // If this ever stops leaking, the fix above is not what fixed it and this class is lying.
        assertTrue("control: the model did not reason without the flag: $raw", looksLikeReasoning(raw))
    }

    private fun looksLikeReasoning(text: String): Boolean {
        val lower = text.lowercase()
        return lower.contains("<think") ||
            lower.contains("okay, the user wants") ||
            lower.contains("let me start") ||
            lower.contains("thinking process")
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
        Json.parseToJsonElement(body).jsonObject["models"]
            ?.let { it as? kotlinx.serialization.json.JsonArray }
            ?.mapNotNull { it.jsonObject["name"]?.jsonPrimitive?.contentOrNull }
            .orEmpty()
    }.getOrDefault(emptyList())

    private fun stream(payloadJson: String): String {
        val request = HttpRequest.newBuilder(URI.create("$baseUrl/api/generate"))
            .header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(180))
            .POST(HttpRequest.BodyPublishers.ofString(payloadJson))
            .build()
        val body = client().send(request, HttpResponse.BodyHandlers.ofString()).body()
        val text = body.lineSequence()
            .filter { it.isNotBlank() }
            .mapNotNull { line ->
                runCatching {
                    Json.parseToJsonElement(line).jsonObject["response"]?.jsonPrimitive?.contentOrNull
                }.getOrNull()
            }
            .joinToString("")

        runCatching {
            val unload = buildJsonObject {
                put("model", JsonPrimitive(model))
                put("keep_alive", JsonPrimitive(0))
                // A non-empty prompt is required; an empty one is rejected and the model stays resident.
                put("prompt", JsonPrimitive("x"))
                put("stream", JsonPrimitive(false))
            }
            val req = HttpRequest.newBuilder(URI.create("$baseUrl/api/generate"))
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(30))
                .POST(HttpRequest.BodyPublishers.ofString(unload.toString()))
                .build()
            client().send(req, HttpResponse.BodyHandlers.ofString())
        }
        return text
    }
}
