package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
import de.aarondietz.localizepipe.settings.TranslateGemmaSizingGuide

/**
 * The only source of machine numbers. No page reads `Runtime`, `FileStore` or the daemon directly,
 * which is what lets the six chips and the warning boxes be rendered against a fake.
 *
 * Every method blocks. Callers run them off the EDT.
 */
interface HardwareProbe {
    /** Total system memory in whole gigabytes, or null when the JVM cannot report it. */
    fun totalMemoryGb(): Double?

    /** Free space on the volume that holds the models, or null when it cannot be determined. */
    fun freeDiskGb(resourceRootPath: String?): Double?

    /** The answering daemon's version, or null when nothing answers. */
    fun daemonVersion(baseUrl: String): String?

    /** Installed tag names, or null when the daemon could not be asked. */
    fun installedTags(baseUrl: String): Set<String>?
}

/**
 * The real probe. Advisory by design: a measurement that fails returns null, and null is never a
 * failure — a wrong red mark is worse than a missing green one (D3 amended 2026-11-20).
 */
internal object SystemHardwareProbe : HardwareProbe {
    private const val PROBE_TIMEOUT_SECONDS = 5L

    override fun totalMemoryGb(): Double? =
        TranslateGemmaSizingGuide.detectTotalSystemRamGb()?.toDouble()

    override fun freeDiskGb(resourceRootPath: String?): Double? {
        // The project may live on another volume than the home directory, and the models are
        // installed on neither necessarily — but reporting the home volume's figure while claiming
        // to answer about the project would be a measurement that is merely wrong.
        if (resourceRootPath.isNullOrBlank()) {
            return TranslateGemmaSizingGuide.detectAvailableStorageGb()?.toDouble()
        }
        return runCatching {
            val path = java.nio.file.Paths.get(resourceRootPath)
            val usableBytes = java.nio.file.Files.getFileStore(path).usableSpace
            kotlin.math.ceil(usableBytes.toDouble() / (1024.0 * 1024.0 * 1024.0))
        }.getOrNull()
    }

    override fun daemonVersion(baseUrl: String): String? =
        OllamaModelAvailabilityChecker.daemonVersion(
            baseUrl = baseUrl,
            timeoutSeconds = PROBE_TIMEOUT_SECONDS,
        )

    override fun installedTags(baseUrl: String): Set<String>? =
        OllamaModelAvailabilityChecker.installedModelNames(
            baseUrl = baseUrl,
            timeoutSeconds = PROBE_TIMEOUT_SECONDS,
        )
}
