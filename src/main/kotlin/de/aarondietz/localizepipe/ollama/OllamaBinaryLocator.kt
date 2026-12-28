package de.aarondietz.localizepipe.ollama

import de.aarondietz.localizepipe.onboarding.InstallGuide
import de.aarondietz.localizepipe.onboarding.Os
import java.nio.file.Files
import java.nio.file.InvalidPathException
import java.nio.file.Path

enum class OllamaBinarySource { CONFIGURED, PATH, STANDARD, APP_BUNDLE }

sealed interface BinaryLookupResult {
    data class Found(
        val path: Path,
        val source: OllamaBinarySource,
    ) : BinaryLookupResult

    data class NotFound(
        val searched: List<String>,
        val configuredPathInvalid: Boolean,
        val reason: String? = null,
    ) : BinaryLookupResult
}

/**
 * Finds an already-installed Ollama executable. Never downloads, never searches the network, never
 * invokes a shell, and never silently rewrites a configured path into something else.
 */
class OllamaBinaryLocator(
    private val os: Os = InstallGuide.currentOs(),
    private val env: Map<String, String> = System.getenv(),
    private val fileProbe: (Path) -> Boolean = { Files.isRegularFile(it) && Files.isExecutable(it) },
    private val pathOf: (String) -> Path = { Path.of(it) },
) {
    fun find(configuredPath: String?): BinaryLookupResult {
        val configured = configuredPath?.trim().orEmpty()
        if (configured.isNotEmpty()) {
            return findConfigured(configured)
        }
        return findAutoDetected()
    }

    private fun findConfigured(configured: String): BinaryLookupResult {
        if (configured.startsWith("\"") || configured.endsWith("\"")) {
            return BinaryLookupResult.NotFound(
                searched = emptyList(),
                configuredPathInvalid = true,
                reason = "Remove surrounding quotes from the Ollama executable path.",
            )
        }
        val path = try {
            pathOf(configured)
        } catch (_: InvalidPathException) {
            return invalidConfigured("The Ollama executable path is not a valid filesystem path.")
        }
        if (!path.isAbsolute) {
            return invalidConfigured("The Ollama executable path must be an absolute path.")
        }
        if (os == Os.WINDOWS) {
            val name = path.fileName?.toString().orEmpty()
            if (name.endsWith(".cmd", ignoreCase = true) || name.endsWith(".bat", ignoreCase = true)) {
                return invalidConfigured(
                    "Use the Ollama .exe directly; .cmd/.bat wrappers are not supported.",
                )
            }
            if (!name.endsWith(".exe", ignoreCase = true)) {
                return invalidConfigured("On Windows the Ollama executable must be an ollama.exe file.")
            }
        }
        if (!isExecutableFile(path)) {
            return invalidConfigured("The configured Ollama executable does not exist or is not executable.")
        }
        return BinaryLookupResult.Found(path, OllamaBinarySource.CONFIGURED)
    }

    private fun invalidConfigured(reason: String): BinaryLookupResult.NotFound =
        BinaryLookupResult.NotFound(searched = emptyList(), configuredPathInvalid = true, reason = reason)

    private fun findAutoDetected(): BinaryLookupResult {
        val searched = mutableListOf<String>()
        val seen = linkedSetOf<String>()
        for ((candidate, source) in candidates()) {
            val normalizedKey = runCatching { candidate.toAbsolutePath().normalize().toString() }
                .getOrElse { candidate.toString() }
                .let { if (os == Os.WINDOWS) it.lowercase() else it }
            if (!seen.add(normalizedKey)) continue
            searched += candidate.toString()
            if (isExecutableFile(candidate)) {
                return BinaryLookupResult.Found(candidate, source)
            }
        }
        return BinaryLookupResult.NotFound(
            searched = searched,
            configuredPathInvalid = false,
            reason = null,
        )
    }

    private fun candidates(): List<Pair<Path, OllamaBinarySource>> {
        val result = mutableListOf<Pair<Path, OllamaBinarySource>>()
        val executableName = if (os == Os.WINDOWS) "ollama.exe" else "ollama"

        val pathValue = envValue("PATH")
        if (!pathValue.isNullOrBlank()) {
            val separator = if (os == Os.WINDOWS) ';' else ':'
            for (rawEntry in pathValue.split(separator)) {
                var entry = rawEntry.trim()
                if (entry.isEmpty()) continue
                if (entry.length >= 2 && entry.startsWith("\"") && entry.endsWith("\"")) {
                    // Windows PATH entries are commonly quoted; stripping those quotes is safe and
                    // keeps directory names with spaces intact.
                    entry = entry.substring(1, entry.length - 1).trim()
                }
                if (entry.isEmpty()) continue
                val dir = runCatching { pathOf(entry) }.getOrNull() ?: continue
                result += dir.resolve(executableName) to OllamaBinarySource.PATH
            }
        }

        when (os) {
            Os.WINDOWS -> {
                envValue("LOCALAPPDATA")?.trim()?.takeIf { it.isNotEmpty() }?.let { local ->
                    runCatching { pathOf(local).resolve("Programs").resolve("Ollama").resolve("ollama.exe") }
                        .getOrNull()?.let { result += it to OllamaBinarySource.STANDARD }
                }
                envValue("ProgramFiles")?.trim()?.takeIf { it.isNotEmpty() }?.let { programFiles ->
                    runCatching { pathOf(programFiles).resolve("Ollama").resolve("ollama.exe") }
                        .getOrNull()?.let { result += it to OllamaBinarySource.STANDARD }
                }
            }
            Os.MAC -> {
                result += pathOf("/Applications/Ollama.app/Contents/Resources/ollama") to OllamaBinarySource.APP_BUNDLE
                result += pathOf("/usr/local/bin/ollama") to OllamaBinarySource.STANDARD
                result += pathOf("/opt/homebrew/bin/ollama") to OllamaBinarySource.STANDARD
            }
            Os.LINUX -> {
                result += pathOf("/usr/local/bin/ollama") to OllamaBinarySource.STANDARD
                result += pathOf("/usr/bin/ollama") to OllamaBinarySource.STANDARD
            }
            Os.OTHER -> Unit
        }
        return result
    }

    private fun envValue(name: String): String? {
        if (os == Os.WINDOWS) {
            return env.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value
        }
        return env[name]
    }

    private fun isExecutableFile(path: Path): Boolean =
        runCatching { fileProbe(path) }.getOrDefault(false)

    /**
     * User-facing explanation for a [BinaryLookupResult.NotFound]. Kept here so Settings,
     * onboarding, Models and tool-window failures all say the same actionable sentence.
     */
    fun notFoundMessage(result: BinaryLookupResult.NotFound): String {
        val base = "Ollama executable not found. Install Ollama or set an absolute executable path in " +
            "Settings \u25b8 LocalizePipe \u25b8 Advanced \u25b8 Connection."
        val detail = result.reason?.trim()?.takeIf { it.isNotEmpty() }
        return if (detail == null) base else "$base $detail"
    }
}
