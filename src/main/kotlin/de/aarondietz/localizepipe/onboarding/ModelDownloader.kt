package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.generated.GeneratedModelFamily
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
import de.aarondietz.localizepipe.settings.OllamaModelPullStatus
import de.aarondietz.localizepipe.translation.ModelRouting

/** One update for one family. `familyId` is present so a caller can route several downloads' progress. */
data class DownloadProgress(
    val familyId: String,
    val fraction: Double?,
    val status: String,
    val completedBytes: Long?,
    val totalBytes: Long?,
    val bytesPerSecond: Double?,
)

sealed interface DownloadResult {
    data object Downloaded : DownloadResult

    data class Failed(val message: String) : DownloadResult

    data object Cancelled : DownloadResult
}

/**
 * Sequential and cancel-safe. Returning false from [onProgress] cancels the transfer.
 *
 * Deliberately one family per call: "download everything the mode needs" is a loop the wizard and
 * the settings page each own, so each can decide its own order and its own failure policy without
 * this seam knowing about modes.
 */
interface ModelDownloader {
    fun download(familyId: String, onProgress: (DownloadProgress) -> Boolean): DownloadResult
}

/**
 * Smooths `completed` byte counts into a rate. Wall-clock is injected, so the behaviour is testable
 * without sleeping.
 *
 * Ollama reports progress per file, not per model: `completed` restarts when the next layer starts.
 * A decrease therefore means "new file", not "negative speed", and resets the window.
 */
class ThroughputMeter(
    private val windowMillis: Long = 2_000L,
    private val minimumSpanMillis: Long = 400L,
) {
    init {
        require(windowMillis > 0) { "windowMillis must be positive" }
        require(minimumSpanMillis > 0) { "minimumSpanMillis must be positive" }
    }

    private data class Sample(val completedBytes: Long, val atMillis: Long)

    private val samples = ArrayDeque<Sample>()

    fun sample(completedBytes: Long?, atMillis: Long): Double? {
        if (completedBytes == null) {
            // A status without bytes ("verifying sha256 digest") breaks the series: the next value
            // must not be measured against the previous layer's counter.
            samples.clear()
            return null
        }
        val previous = samples.lastOrNull()
        if (previous != null && (completedBytes < previous.completedBytes || atMillis <= previous.atMillis)) {
            // A new layer, or a clock that went backwards: start a fresh window, keeping the value
            // that starts it. Dropping it would mean the next layer never gets a rate at all.
            samples.clear()
            samples.addLast(Sample(completedBytes, atMillis))
            return null
        }
        samples.addLast(Sample(completedBytes, atMillis))
        // Keep one sample from OUTSIDE the window as the bracket. Trimming to the window itself
        // would leave a single sample, whose span is zero, and every rate would be null.
        while (samples.size > 2 && atMillis - samples.elementAt(1).atMillis > windowMillis) {
            samples.removeFirst()
        }
        val oldest = samples.first()
        val spanMillis = atMillis - oldest.atMillis
        if (spanMillis < minimumSpanMillis) return null
        val deltaBytes = completedBytes - oldest.completedBytes
        if (deltaBytes <= 0L) return 0.0
        return deltaBytes.toDouble() / (spanMillis.toDouble() / 1000.0)
    }
}

/**
 * The rate a row should show, or null when there is nothing worth saying.
 *
 * A measured zero is not "no information": during a stall the percentage stops moving, and a row
 * that silently drops the rate looks frozen. Saying "stalled" distinguishes it from the seconds
 * before the first measurement, when `bytesPerSecond` is null rather than zero.
 */
fun throughputLabel(bytesPerSecond: Double?, fraction: Double?): String? {
    if (bytesPerSecond == null) return null
    if (bytesPerSecond <= 0.0) {
        // A zero at the very end is "finished", not "stalled".
        return if (fraction != null && fraction >= 1.0) null else "stalled"
    }
    return when {
        bytesPerSecond >= 1024 * 1024 ->
            String.format(java.util.Locale.ROOT, "%.1f MB/s", bytesPerSecond / (1024 * 1024))
        bytesPerSecond >= 1024 ->
            String.format(java.util.Locale.ROOT, "%.0f KB/s", bytesPerSecond / 1024)
        else -> String.format(java.util.Locale.ROOT, "%.0f B/s", bytesPerSecond)
    }
}

/**
 * The real downloader. Resolves the family to the reference to PULL — `installReference`, not the
 * friendly tag — because a non-registry family installs from Hugging Face and pulling its Ollama
 * tag answers "pull model manifest: file does not exist" (measured 2026-11-20).
 */
internal class OllamaModelDownloader(
    private val baseUrl: () -> String,
    private val timeoutSeconds: () -> Long,
    private val clock: () -> Long = System::currentTimeMillis,
) : ModelDownloader {
    override fun download(familyId: String, onProgress: (DownloadProgress) -> Boolean): DownloadResult {
        val family = ModelCatalogGenerated.family(familyId)
            ?: return DownloadResult.Failed("Unknown model '$familyId'.")
        val installReference = family.installReference.ifBlank { family.ollamaTag }
        val meter = ThroughputMeter()

        // Ollama reports `completed`/`total` per layer, not per model, so its own fraction restarts
        // at 0 for every blob. A whole-model bar has to accumulate the finished layers and divide
        // by the family's installed size; `totalBytes` is therefore the MODEL size, not a layer's.
        val expectedBytes = (family.storageGb * BYTES_PER_GB).toLong().takeIf { it > 0L }
        var finishedLayersBytes = 0L
        var currentLayerBytes = 0L

        val result = runCatching {
            OllamaModelAvailabilityChecker.pullWithProgress(
                baseUrl = baseUrl(),
                requestedModel = installReference,
                timeoutSeconds = timeoutSeconds(),
                onProgress = { update ->
                    val completed = update.completedBytes
                    if (completed != null) {
                        // A counter that went backwards is a new layer, not negative progress.
                        if (completed < currentLayerBytes) finishedLayersBytes += currentLayerBytes
                        currentLayerBytes = completed
                    }
                    val totalSoFar = finishedLayersBytes + currentLayerBytes
                    onProgress(
                        DownloadProgress(
                            familyId = familyId,
                            fraction = if (expectedBytes == null) {
                                update.fraction
                            } else {
                                (totalSoFar.toDouble() / expectedBytes.toDouble()).coerceIn(0.0, 1.0)
                            },
                            status = update.status,
                            completedBytes = if (completed == null) null else totalSoFar,
                            totalBytes = expectedBytes,
                            // Passed unconditionally: the meter owns the decision about what a
                            // byte-less status means for the window.
                            bytesPerSecond = meter.sample(completed, clock()),
                        ),
                    )
                },
            )
        }.getOrElse { failure ->
            // An IOException mid-stream, a malformed frame, a closed socket: a row that says
            // "failed — <message>" rather than a stack trace in the IDE log.
            return DownloadResult.Failed(failure.message ?: failure.javaClass.simpleName)
        }

        return when (result.status) {
            // "The stream ended" is not "the model is installed": an empty body, unparsable lines
            // or a truncated transfer all reach here. Ask the daemon instead of trusting it.
            OllamaModelPullStatus.PULLED ->
                if (isInstalled(family)) DownloadResult.Downloaded else DownloadResult.Failed(
                    "Ollama reported success, but '$installReference' is not installed.",
                )

            OllamaModelPullStatus.CANCELLED -> DownloadResult.Cancelled
            OllamaModelPullStatus.FAILED -> DownloadResult.Failed(result.message)
            OllamaModelPullStatus.UNREACHABLE -> DownloadResult.Failed(result.message)
            OllamaModelPullStatus.INVALID_INPUT -> DownloadResult.Failed(result.message)
        }
    }

    /**
     * When the daemon cannot be asked, trust the pull. A false "not installed" would send the user
     * to retry a 17 GB download that already succeeded.
     */
    private fun isInstalled(family: GeneratedModelFamily): Boolean {
        val tags = OllamaModelAvailabilityChecker.installedModelNames(
            baseUrl = baseUrl(),
            timeoutSeconds = timeoutSeconds(),
        ) ?: return true
        return tags.any { tag -> ModelRouting.familyForTag(tag)?.familyId == family.familyId }
    }

    private companion object {
        const val BYTES_PER_GB: Double = 1024.0 * 1024.0 * 1024.0
    }
}
