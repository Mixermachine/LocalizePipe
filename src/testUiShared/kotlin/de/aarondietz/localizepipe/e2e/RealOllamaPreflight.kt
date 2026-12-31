package de.aarondietz.localizepipe.e2e

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.OllamaVersionRequirement
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslateGemmaSizingGuide
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import de.aarondietz.localizepipe.translation.OllamaModelProfile
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

class PreflightFailure(message: String) : RuntimeException(message)

data class RealPreflightResult(
    val baseUrl: String,
    val version: String,
    val tags: Set<String>,
    val profiles: Map<String, OllamaModelProfile>,
    val installed: InstalledModels.Known,
    val requiredFamilyIds: List<String>,
    val resolvedByFamily: Map<String, String>,
    val settingsTestTag: String,
    val testOwnedTags: Set<String>,
    val loadedBefore: List<String>,
    val totalRamGb: Long,
    val freeDiskGb: Long,
    val requiredRamGb: Double,
    val requiredDiskGb: Double,
    val timeoutSeconds: Long,
    val retryCount: Int,
)

data class HttpReply(val status: Int, val body: String)

/**
 * Bounded HTTP client and pure validation helpers for the real-Ollama preflight.
 *
 * Uses only public product APIs and the three local Ollama endpoints. Tests exercise the pure
 * parsing helpers and closed-port behavior without touching port 11434.
 */
object RealOllamaPreflight {
    const val BASE_URL = "http://127.0.0.1:11434"
    const val PRODUCT_TIMEOUT_SECONDS = 300L
    const val RETRY_COUNT = 1
    const val SETTINGS_TEST_TARGET_LOCALE = "de"

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    data class HardwareCheck(
        val totalRamGb: Long,
        val freeDiskGb: Long,
        val requiredRamGb: Double,
        val requiredDiskGb: Double,
    )

    class Http(baseUrl: String = BASE_URL) : AutoCloseable {
        val baseUrl = baseUrl.trimEnd('/')
        private val client: HttpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build()

        fun get(path: String, timeoutSeconds: Long = 10L): HttpReply = send(
            HttpRequest.newBuilder(URI.create(this.baseUrl + path))
                .timeout(Duration.ofSeconds(timeoutSeconds.coerceAtLeast(1L)))
                .GET()
                .build(),
            "GET $path",
        )

        fun post(path: String, body: String, timeoutSeconds: Long = 10L): HttpReply = send(
            HttpRequest.newBuilder(URI.create(this.baseUrl + path))
                .timeout(Duration.ofSeconds(timeoutSeconds.coerceAtLeast(1L)))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(),
            "POST $path",
        )

        private fun send(request: HttpRequest, label: String): HttpReply =
            try {
                val response = client.send(request, HttpResponse.BodyHandlers.ofString())
                HttpReply(response.statusCode(), response.body())
            } catch (error: Throwable) {
                throw PreflightFailure(
                    "Real Ollama preflight $label failed at ${baseUrl}: " +
                        (error.message ?: error.javaClass.simpleName),
                )
            }

        override fun close() {
            runCatching { client.close() }
        }
    }

    private fun parseObject(raw: String, label: String): JsonObject {
        val element = runCatching { json.parseToJsonElement(raw) }.getOrElse {
            throw PreflightFailure("$label returned malformed JSON: ${raw.take(300)}")
        }
        return element as? JsonObject
            ?: throw PreflightFailure("$label returned non-object JSON: ${raw.take(300)}")
    }

    internal fun parseVersion(status: Int, raw: String, label: String = "/api/version"): String {
        if (status !in 200..299) throw PreflightFailure("$label returned HTTP $status: ${raw.take(300)}")
        val versionElement = parseObject(raw, label)["version"]
        val version = runCatching { versionElement?.jsonPrimitive?.contentOrNull }.getOrNull()?.trim().orEmpty()
        if (version.isBlank()) throw PreflightFailure("$label returned no version: ${raw.take(300)}")
        if (!OllamaVersionRequirement.isSupported(version)) {
            throw PreflightFailure(
                "Ollama ${version} is too old; ${OllamaVersionRequirement.MINIMUM} or newer is required.",
            )
        }
        return version
    }

    internal fun parseModelNames(status: Int, raw: String, label: String): List<String> {
        if (status !in 200..299) throw PreflightFailure("$label returned HTTP $status: ${raw.take(300)}")
        val models = parseObject(raw, label)["models"] as? JsonArray
            ?: throw PreflightFailure("$label response has no JSON array 'models': ${raw.take(300)}")
        return models.mapIndexed { index, element ->
            val obj = element as? JsonObject
                ?: throw PreflightFailure("$label model[$index] is not an object: ${element.toString().take(200)}")
            val name = runCatching { obj["name"]?.jsonPrimitive?.contentOrNull }.getOrNull()?.trim()
                ?: runCatching { obj["model"]?.jsonPrimitive?.contentOrNull }.getOrNull()?.trim()
                ?: throw PreflightFailure("$label model[$index] has no name/model: ${element.toString().take(200)}")
            if (name.isBlank()) {
                throw PreflightFailure("$label model[$index] has a blank name/model: ${element.toString().take(200)}")
            }
            name
        }
    }

    internal fun parseShowProfile(raw: String, reference: String): OllamaModelProfile? {
        val obj = runCatching { json.parseToJsonElement(raw) as? JsonObject }.getOrNull() ?: return null
        val parameters = obj["parameters"]?.let { runCatching { it.jsonPrimitive.contentOrNull }.getOrNull() }
        val modelfile = obj["modelfile"]?.let { runCatching { it.jsonPrimitive.contentOrNull }.getOrNull() }
        return OllamaModelProfile.from(reference, parameters, modelfile)
    }

    internal fun selectTestOwnedLoadedTags(loaded: Collection<String>, testOwned: Set<String>): Set<String> =
        loaded.filterTo(linkedSetOf()) { it in testOwned }

    internal fun unexpectedLoadedTags(loaded: Collection<String>, testOwned: Set<String>): List<String> =
        loaded.filterNot { it in testOwned }

    internal fun checkHardware(
        totalRamGb: Long?,
        freeDiskGb: Long?,
        installed: InstalledModels.Known = InstalledModels.Known(emptySet()),
    ): HardwareCheck {
        if (totalRamGb == null) {
            throw PreflightFailure(
                "Hardware preflight failed: total system RAM could not be measured (required unknown).",
            )
        }
        if (freeDiskGb == null) {
            throw PreflightFailure(
                "Hardware preflight failed: free disk space could not be measured (required unknown).",
            )
        }
        val feasibility = ModelRouting.feasibility(
            mode = RoutingMode.SMALL_HYBRID,
            installed = installed,
            freeDiskGb = freeDiskGb,
            totalRamGb = totalRamGb,
            selectedFamilyId = null,
        )
        val diskShort = freeDiskGb.toDouble() + 0.0001 < feasibility.storageGb
        if (!feasibility.feasible || diskShort) {
            val reason = buildString {
                append("Hardware preflight failed for Small hybrid: measured RAM=")
                append(totalRamGb).append(" GB, free disk=").append(freeDiskGb).append(" GB; required RAM~")
                append(feasibility.requiredRamGb).append(" GB, required disk~")
                append(feasibility.storageGb).append(" GB")
                if (!feasibility.feasible) append("; ").append(feasibility.detail)
                append(" (explicit preflight disk gate: feasibility.storageGb; Settings Test itself ignores disk once families are installed).")
            }
            throw PreflightFailure(reason)
        }
        return HardwareCheck(
            totalRamGb = totalRamGb,
            freeDiskGb = freeDiskGb,
            requiredRamGb = feasibility.requiredRamGb,
            requiredDiskGb = feasibility.storageGb,
        )
    }

    internal fun resolveSettingsTestTag(installed: InstalledModels.Known, tags: Set<String>): String {
        val decision = ModelRouting.effectiveModel(
            mode = RoutingMode.SMALL_HYBRID,
            localeTag = SETTINGS_TEST_TARGET_LOCALE,
            selectedFamilyId = null,
            installed = installed,
        )
        val family = when (decision) {
            is ModelRouting.Decision.Resolved -> decision.family
            else -> ModelCatalogGenerated.family("index-translate-9b")
            ?: throw PreflightFailure("Catalog family index-translate-9b is missing")
        }
        val tag = installed.tagFor(family)
        if (tag !in tags) {
            throw PreflightFailure(
                "Resolved Settings Test call tag '$tag' is not in installed /api/tags: ${tags.sorted()}",
            )
        }
        if (installed.isInstalled(family) != true) {
            throw PreflightFailure("No installed reference satisfies required family ${family.familyId}")
        }
        return tag
    }

    internal fun run(
        baseUrl: String = BASE_URL,
        totalRamGb: Long? = TranslateGemmaSizingGuide.detectTotalSystemRamGb(),
        freeDiskGb: Long? = TranslateGemmaSizingGuide.detectAvailableStorageGb(),
        retryCount: Int = RETRY_COUNT,
    ): RealPreflightResult {
        val started = System.nanoTime()
        fun deadlineCheck(step: String) {
            val elapsedSeconds = (System.nanoTime() - started) / 1_000_000_000L
            if (elapsedSeconds > 30L) {
                throw PreflightFailure(
                    "Preflight exceeded 30 s overall deadline after ${elapsedSeconds}s during $step",
                )
            }
        }

        Http(baseUrl).use { http ->
            fun remainingTimeout(step: String): Long {
                deadlineCheck(step)
                val elapsedMillis = (System.nanoTime() - started) / 1_000_000L
                return ((30_000L - elapsedMillis) / 1000L).coerceIn(1L, 10L)
            }
            val versionReply = http.get("/api/version", remainingTimeout("/api/version"))
            deadlineCheck("/api/version")
            val version = parseVersion(versionReply.status, versionReply.body, "/api/version")

            val tagsReply = http.get("/api/tags", remainingTimeout("/api/tags"))
            deadlineCheck("/api/tags")
            val tagList = parseModelNames(tagsReply.status, tagsReply.body, "/api/tags")
            val tags = tagList.toCollection(linkedSetOf())

            val psReply = http.get("/api/ps", remainingTimeout("/api/ps"))
            deadlineCheck("/api/ps")
            val loadedBefore = parseModelNames(psReply.status, psReply.body, "/api/ps")
            if (loadedBefore.isNotEmpty()) {
                throw PreflightFailure(
                    "Ollama has models loaded before the run (${loadedBefore.joinToString(", ")}); " +
                        "unload them first so pre-existing workloads are never touched.",
                )
            }

            val requiredFamilies = ModelCatalogGenerated.smallHybridFamilies.mapNotNull { id ->
                ModelCatalogGenerated.family(id)
            }
            if (requiredFamilies.size != ModelCatalogGenerated.smallHybridFamilies.size) {
                throw PreflightFailure("Small-hybrid family catalog is incomplete")
            }
            val relevantFamilyIds = requiredFamilies.map { it.familyId }.toSet()
            val relevantTags = tags.filter { tag ->
                ModelRouting.familyForTag(tag)?.familyId in relevantFamilyIds
            }

            val profiles = LinkedHashMap<String, OllamaModelProfile>()
            for (tag in relevantTags) {
                val show = http.post(
                    "/api/show",
                    """{"model":${JsonPrimitive(tag)}}""",
                    remainingTimeout("/api/show $tag"),
                )
                deadlineCheck("/api/show $tag")
                if (show.status in 200..299) {
                    parseShowProfile(show.body, tag)?.let { profiles[tag] = it }
                }
            }
            val known = InstalledModels.Known(tags, profiles)
            val resolvedByFamily = LinkedHashMap<String, String>()
            val missing = mutableListOf<String>()
            for (family in requiredFamilies) {
                val tag = known.resolveReference(family)
                if (tag == null || tag !in tags) {
                    missing += "${family.familyId} (${family.displayName})"
                } else {
                    resolvedByFamily[family.familyId] = tag
                }
            }
            if (missing.isNotEmpty()) {
                throw PreflightFailure(
                    "Required Small-hybrid model families are not installed: ${missing.joinToString(", ")}. " +
                        "Installed tags: ${tags.sorted().joinToString(", ")}. " +
                        "No automatic pull is attempted.",
                )
            }

            val settingsTestTag = resolveSettingsTestTag(known, tags)
            val hardware = checkHardware(totalRamGb, freeDiskGb, known)
            val testOwned = tags.filterTo(linkedSetOf()) { tag ->
                ModelRouting.familyForTag(tag)?.familyId in relevantFamilyIds
            }
            testOwned += settingsTestTag

            return RealPreflightResult(
                baseUrl = http.baseUrl,
                version = version,
                tags = tags,
                profiles = profiles,
                installed = known,
                requiredFamilyIds = requiredFamilies.map { it.familyId },
                resolvedByFamily = resolvedByFamily,
                settingsTestTag = settingsTestTag,
                testOwnedTags = testOwned,
                loadedBefore = loadedBefore,
                totalRamGb = hardware.totalRamGb,
                freeDiskGb = hardware.freeDiskGb,
                requiredRamGb = hardware.requiredRamGb,
                requiredDiskGb = hardware.requiredDiskGb,
                timeoutSeconds = PRODUCT_TIMEOUT_SECONDS,
                retryCount = retryCount,
            )
        }
    }

    internal fun fetchLoadedModelNames(http: Http, label: String = "/api/ps"): List<String> {
        val reply = http.get("/api/ps")
        return parseModelNames(reply.status, reply.body, label)
    }

    internal fun unload(http: Http, tag: String) {
        val reply = http.post("/api/generate", """{"model":${JsonPrimitive(tag)},"keep_alive":0}""")
        if (reply.status !in 200..299) {
            throw PreflightFailure("Unloading '$tag' returned HTTP ${reply.status}: ${reply.body.take(300)}")
        }
    }
}
