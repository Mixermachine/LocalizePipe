package de.aarondietz.localizepipe.settings

import de.aarondietz.localizepipe.translation.OllamaModelProfile
import kotlinx.serialization.json.*
import java.io.BufferedReader
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

internal object OllamaModelAvailabilityChecker {
    private val json = Json { ignoreUnknownKeys = true }

    /** Bounded so a machine with a large library cannot turn one snapshot into a long request. */
    private const val MAX_PROFILE_LOOKUPS = 16

    internal fun check(baseUrl: String, requestedModel: String, timeoutSeconds: Long): OllamaModelCheckResult {
        val trimmedModel = requestedModel.trim()
        if (trimmedModel.isBlank()) {
            return OllamaModelCheckResult(
                status = OllamaModelCheckStatus.INVALID_INPUT,
                message = "Enter an Ollama model to check availability.",
            )
        }

        val normalizedBaseUrl = baseUrl.trim().ifBlank { "http://127.0.0.1:11434" }.trimEnd('/')
        val timeout = timeoutSeconds.coerceIn(3L, 30L)
        val response = executeRequest(
            url = "$normalizedBaseUrl/api/tags",
            timeoutSeconds = timeout,
            postJsonBody = null,
        ).getOrElse { error ->
            return OllamaModelCheckResult(
                status = OllamaModelCheckStatus.UNREACHABLE,
                message = "Could not reach Ollama at $normalizedBaseUrl (${error.message ?: "network error"}).",
            )
        }

        if (response.statusCode() !in 200..299) {
            return OllamaModelCheckResult(
                status = OllamaModelCheckStatus.UNREACHABLE,
                message = "Ollama check failed (HTTP ${response.statusCode()}) at $normalizedBaseUrl.",
            )
        }

        val parsedTags = parseTagsPayload(response.body())
        if (!parsedTags.validShape) {
            return OllamaModelCheckResult(
                status = OllamaModelCheckStatus.PARSE_ERROR,
                message = "Ollama returned an unexpected /api/tags response payload.",
            )
        }
        if (parsedTags.modelNames.isEmpty()) {
            return OllamaModelCheckResult(
                status = OllamaModelCheckStatus.MISSING,
                message = "No local Ollama models were found. Run `ollama pull $trimmedModel`.",
            )
        }

        return if (isModelAvailable(trimmedModel, parsedTags.modelNames)) {
            OllamaModelCheckResult(
                status = OllamaModelCheckStatus.AVAILABLE,
                message = "Model '$trimmedModel' is available locally in Ollama.",
            )
        } else {
            OllamaModelCheckResult(
                status = OllamaModelCheckStatus.MISSING,
                message = "Model '$trimmedModel' is not local. Run `ollama pull $trimmedModel`.",
            )
        }
    }

    /**
     * E-2: the WHOLE installed set, not just whether one model is present.
     *
     * Returns null when Ollama is unreachable or answers nonsense — the caller must map that to
     * [de.aarondietz.localizepipe.translation.InstalledModels.Unknown] rather than to an empty set,
     * because "cannot see Ollama" is not "nothing is installed".
     */
    internal fun installedModelNames(baseUrl: String, timeoutSeconds: Long): Set<String>? {
        val normalizedBaseUrl = baseUrl.trim().ifBlank { "http://127.0.0.1:11434" }.trimEnd('/')
        val timeout = timeoutSeconds.coerceIn(3L, 30L)
        val response = executeRequest(
            url = "$normalizedBaseUrl/api/tags",
            timeoutSeconds = timeout,
            postJsonBody = null,
        ).getOrElse { return null }

        if (response.statusCode() !in 200..299) return null
        val parsedTags = parseTagsPayload(response.body())
        if (!parsedTags.validShape) return null
        return parsedTags.modelNames.toSet()
    }

    /**
     * Delete an installed model. `DELETE /api/delete` is Ollama's own removal; there is no
     * "uninstall" that leaves the blob behind.
     *
     * Returns true when the daemon accepted it. A failure is reported to the caller rather than
     * thrown: a removal problem must never take the settings page down.
     */
    internal fun deleteModel(baseUrl: String, requestedModel: String, timeoutSeconds: Long): Boolean {
        val trimmedModel = requestedModel.trim()
        if (trimmedModel.isBlank()) return false
        val normalizedBaseUrl = baseUrl.trim().ifBlank { "http://127.0.0.1:11434" }.trimEnd('/')
        val body = "{\"model\":" + JsonPrimitive(trimmedModel) + "}"
        val response = executeRequest(
            url = "$normalizedBaseUrl/api/delete",
            timeoutSeconds = timeoutSeconds.coerceIn(3L, 30L),
            postJsonBody = body,
        ).getOrElse { return false }
        return response.statusCode() in 200..299
    }

    /**
     * The answering daemon's version, or null when nothing answers or the payload is unexpected.
     *
     * A version is a fact about a program, unlike a machine measurement, so onboarding treats it as
     * a gate (0.35.0) rather than advice.
     */
    internal fun daemonVersion(baseUrl: String, timeoutSeconds: Long): String? {
        val normalizedBaseUrl = baseUrl.trim().ifBlank { "http://127.0.0.1:11434" }.trimEnd('/')
        val timeout = timeoutSeconds.coerceIn(3L, 30L)
        val response = executeRequest(
            url = "$normalizedBaseUrl/api/version",
            timeoutSeconds = timeout,
            postJsonBody = null,
        ).getOrElse { return null }
        if (response.statusCode() !in 200..299) return null
        return runCatching {
            json.parseToJsonElement(response.body()).jsonObject["version"]?.jsonPrimitive?.contentOrNull
        }.getOrNull()?.trim()?.takeIf { it.isNotEmpty() }
    }

    /**
     * Ask Ollama to evict a model now. `keep_alive: 0` on `/api/generate` is Ollama's documented
     * unload, and a resident model is VRAM the next family cannot use.
     *
     * Returns true when the server accepted the request. Failure is reported to the caller rather
     * than thrown: an unload problem must never fail a translation batch.
     */
    /**
     * Per-tag Modelfile artifacts, so a locally tuned model can be recognised and preferred.
     *
     * Optional enrichment: a failure returns an empty map rather than null, because "could not ask
     * what the Modelfile says" must not become "nothing is installed".
     */
    internal fun installedModelProfiles(
        baseUrl: String,
        references: Set<String>,
        timeoutSeconds: Long,
    ): Map<String, OllamaModelProfile> {
        if (references.isEmpty()) return emptyMap()
        val normalizedBaseUrl = baseUrl.trim().ifBlank { "http://127.0.0.1:11434" }.trimEnd('/')
        val timeout = timeoutSeconds.coerceIn(3L, 30L)
        val profiles = LinkedHashMap<String, OllamaModelProfile>()
        for (reference in references.take(MAX_PROFILE_LOOKUPS)) {
            val body = buildString {
                append("{\"model\":")
                append(JsonPrimitive(reference))
                append("}")
            }
            val response = executeRequest(
                url = "$normalizedBaseUrl/api/show",
                timeoutSeconds = timeout,
                postJsonBody = body,
            ).getOrNull() ?: continue
            if (response.statusCode() !in 200..299) continue
            profiles[reference] = parseProfilePayload(reference, response.body())
        }
        return profiles
    }

    private fun parseProfilePayload(reference: String, body: String): OllamaModelProfile {
        val element = runCatching { json.parseToJsonElement(body) }.getOrNull() as? JsonObject
        val parameters = (element?.get("parameters") as? JsonPrimitive)?.contentOrNull
        val modelfile = (element?.get("modelfile") as? JsonPrimitive)?.contentOrNull
        return OllamaModelProfile.from(reference, parameters, modelfile)
    }

    internal fun unload(baseUrl: String, requestedModel: String, timeoutSeconds: Long): Boolean {
        val trimmedModel = requestedModel.trim()
        if (trimmedModel.isBlank()) return false
        val normalizedBaseUrl = baseUrl.trim().ifBlank { "http://127.0.0.1:11434" }.trimEnd('/')
        val body = buildString {
            append("{\"model\":")
            append(JsonPrimitive(trimmedModel))
            append(",\"keep_alive\":0}")
        }
        val response = executeRequest(
            url = "$normalizedBaseUrl/api/generate",
            timeoutSeconds = timeoutSeconds.coerceIn(3L, 30L),
            postJsonBody = body,
        ).getOrElse { return false }
        return response.statusCode() in 200..299
    }

    internal fun pull(baseUrl: String, requestedModel: String, timeoutSeconds: Long): OllamaModelPullResult {
        return pullWithProgress(
            baseUrl = baseUrl,
            requestedModel = requestedModel,
            timeoutSeconds = timeoutSeconds,
            onProgress = { true },
        )
    }

    internal fun pullWithProgress(
        baseUrl: String,
        requestedModel: String,
        timeoutSeconds: Long,
        onProgress: (OllamaPullProgressUpdate) -> Boolean,
    ): OllamaModelPullResult {
        val trimmedModel = requestedModel.trim()
        if (trimmedModel.isBlank()) {
            return OllamaModelPullResult(
                status = OllamaModelPullStatus.INVALID_INPUT,
                message = "Enter an Ollama model before pulling.",
            )
        }

        val normalizedBaseUrl = baseUrl.trim().ifBlank { "http://127.0.0.1:11434" }.trimEnd('/')
        val timeout = timeoutSeconds.coerceIn(5L, 600L)
        val payload = buildJsonObject {
            put("name", trimmedModel)
            put("stream", JsonPrimitive(true))
        }.toString()

        val response = executeStreamingRequest(
            url = "$normalizedBaseUrl/api/pull",
            timeoutSeconds = timeout,
            postJsonBody = payload,
        ).getOrElse { error ->
            return OllamaModelPullResult(
                status = OllamaModelPullStatus.UNREACHABLE,
                message = "Could not reach Ollama at $normalizedBaseUrl (${error.message ?: "network error"}).",
            )
        }

        response.body().bufferedReader().use { reader ->
            if (response.statusCode() !in 200..299) {
                val remoteError = extractJsonErrorMessage(reader.readText())
                val suffix = remoteError?.let { ": $it" } ?: ""
                return OllamaModelPullResult(
                    status = OllamaModelPullStatus.FAILED,
                    message = "Ollama pull failed (HTTP ${response.statusCode()})$suffix",
                )
            }

            val streamed = streamPullProgress(reader, onProgress)
            if (streamed.status != OllamaModelPullStatus.PULLED) {
                return OllamaModelPullResult(
                    status = streamed.status,
                    message = streamed.message ?: "Ollama pull failed.",
                )
            }
            val finalStatus = streamed.lastStatus.takeIf { it.isNotBlank() } ?: "completed"
            return OllamaModelPullResult(
                status = OllamaModelPullStatus.PULLED,
                message = "Model '$trimmedModel' pull request completed successfully ($finalStatus).",
            )
        }
    }

    internal fun parseModelNames(rawJson: String): Set<String> {
        return parseTagsPayload(rawJson).modelNames
    }

    internal fun isModelAvailable(requestedModel: String, availableModels: Set<String>): Boolean {
        val requested = requestedModel.trim().lowercase()
        if (requested.isBlank()) {
            return false
        }
        val normalizedAvailable = availableModels.map { it.trim().lowercase() }.toSet()
        if (requested in normalizedAvailable) {
            return true
        }
        // If user enters model without tag, accept any local tagged variant.
        if (!requested.contains(':')) {
            return normalizedAvailable.any { it == requested || it.startsWith("$requested:") }
        }
        return false
    }

    private fun executeRequest(
        url: String,
        timeoutSeconds: Long,
        postJsonBody: String?,
    ): Result<HttpResponse<String>> {
        return runCatching {
            val requestBuilder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(timeoutSeconds))

            if (postJsonBody == null) {
                requestBuilder.GET()
            } else {
                requestBuilder
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(postJsonBody))
            }

            HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(timeoutSeconds))
                .build()
                .send(requestBuilder.build(), HttpResponse.BodyHandlers.ofString())
        }
    }

    private fun parseTagsPayload(rawJson: String): ParsedTagsPayload {
        return runCatching {
            val root = json.parseToJsonElement(rawJson).jsonObject
            val modelsArray = root["models"] as? JsonArray
                ?: return ParsedTagsPayload(validShape = false, modelNames = emptySet())

            val modelNames = modelsArray
                .mapNotNull { element -> element.jsonObject["name"]?.jsonPrimitive?.content?.trim() }
                .filter { it.isNotBlank() }
                .toSet()

            ParsedTagsPayload(validShape = true, modelNames = modelNames)
        }.getOrDefault(ParsedTagsPayload(validShape = false, modelNames = emptySet()))
    }

    private fun executeStreamingRequest(
        url: String,
        timeoutSeconds: Long,
        postJsonBody: String,
    ): Result<HttpResponse<java.io.InputStream>> {
        return runCatching {
            val request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(postJsonBody))
                .build()

            HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(timeoutSeconds.coerceIn(3L, 30L)))
                .build()
                .send(request, HttpResponse.BodyHandlers.ofInputStream())
        }
    }

    private fun streamPullProgress(
        reader: BufferedReader,
        onProgress: (OllamaPullProgressUpdate) -> Boolean,
    ): StreamPullResult {
        var lastStatus = ""
        for (line in reader.lineSequence().filter { it.isNotBlank() }) {
            val parsed = parsePullProgressLine(line) ?: continue
            if (parsed.errorMessage != null) {
                return StreamPullResult(
                    status = OllamaModelPullStatus.FAILED,
                    message = parsed.errorMessage,
                    lastStatus = lastStatus,
                )
            }
            lastStatus = parsed.status
            val shouldContinue = onProgress(
                OllamaPullProgressUpdate(
                    status = parsed.status.ifBlank { "Downloading..." },
                    fraction = parsed.fraction,
                    completedBytes = parsed.completedBytes,
                    totalBytes = parsed.totalBytes,
                ),
            )
            if (!shouldContinue) {
                return StreamPullResult(
                    status = OllamaModelPullStatus.CANCELLED,
                    message = "Pull cancelled.",
                    lastStatus = lastStatus,
                )
            }
        }
        return StreamPullResult(
            status = OllamaModelPullStatus.PULLED,
            message = null,
            lastStatus = lastStatus,
        )
    }

    internal fun parsePullProgressLine(rawLine: String): ParsedPullProgressLine? {
        return runCatching {
            val obj = json.parseToJsonElement(rawLine).jsonObject
            val errorMessage = obj["error"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotBlank() }
            val status = obj["status"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
            val completed = obj["completed"]?.jsonPrimitive?.contentOrNull?.toLongOrNull()
            val total = obj["total"]?.jsonPrimitive?.contentOrNull?.toLongOrNull()
            val fraction = if (completed != null && total != null && total > 0L) {
                (completed.toDouble() / total.toDouble()).coerceIn(0.0, 1.0)
            } else {
                null
            }
            ParsedPullProgressLine(
                status = status,
                fraction = fraction,
                // Kept, not just divided: the downloader derives a throughput from them and the
                // bars print "12.4 of 17.4 GB". Discarding them was why no rate could exist.
                completedBytes = completed,
                totalBytes = total,
                errorMessage = errorMessage,
            )
        }.getOrNull()
    }

    private fun extractJsonErrorMessage(body: String?): String? {
        if (body.isNullOrBlank()) {
            return null
        }
        return runCatching {
            json.parseToJsonElement(body).jsonObject["error"]?.jsonPrimitive?.content?.trim()
        }.getOrNull()?.takeIf { it.isNotBlank() }
    }
}

internal data class OllamaModelCheckResult(
    val status: OllamaModelCheckStatus,
    val message: String,
)

internal enum class OllamaModelCheckStatus {
    AVAILABLE,
    MISSING,
    UNREACHABLE,
    PARSE_ERROR,
    INVALID_INPUT,
}

internal data class OllamaModelPullResult(
    val status: OllamaModelPullStatus,
    val message: String,
)

internal enum class OllamaModelPullStatus {
    PULLED,
    FAILED,
    UNREACHABLE,
    INVALID_INPUT,
    CANCELLED,
}

internal data class OllamaPullProgressUpdate(
    val status: String,
    val fraction: Double?,
    val completedBytes: Long? = null,
    val totalBytes: Long? = null,
)

private data class ParsedTagsPayload(
    val validShape: Boolean,
    val modelNames: Set<String>,
)

internal data class ParsedPullProgressLine(
    val status: String,
    val fraction: Double?,
    val completedBytes: Long? = null,
    val totalBytes: Long? = null,
    val errorMessage: String?,
)

private data class StreamPullResult(
    val status: OllamaModelPullStatus,
    val message: String?,
    val lastStatus: String,
)
