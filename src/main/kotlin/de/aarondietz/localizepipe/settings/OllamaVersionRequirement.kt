package de.aarondietz.localizepipe.settings

/**
 * The oldest Ollama this plugin works with.
 *
 * A version is a fact about a program, unlike a machine measurement, so this one is enforced rather
 * than advised. Two reasons set the floor: pulling a model from Hugging Face is broken before it,
 * and the older daemon carries a critical download vulnerability. The floor is a minimum — a newer
 * version is always accepted.
 */
object OllamaVersionRequirement {
    const val MINIMUM: String = "0.35.0"
    const val DOWNLOAD_URL: String = "https://ollama.com/download"

    /** Segment-wise numeric compare, so 0.4.10 is OLDER than 0.35.0 (a string compare says the reverse). */
    fun isSupported(version: String?): Boolean {
        val raw = version ?: return false
        val parsed = parse(raw) ?: return false
        val minimum = parse(MINIMUM) ?: return false
        val comparison = compare(parsed, minimum)
        // A pre-release of the floor is NOT the floor: the fix and the CVE patch exist in the
        // release, not in its candidate. Above the floor, a suffix is irrelevant.
        if (comparison == 0 && isPreRelease(raw)) return false
        return comparison >= 0
    }

    private fun isPreRelease(version: String): Boolean {
        val suffix = version.trim().substringAfter('-', "")
        return suffix.isNotBlank()
    }

    /** The version without a leading `v` or a `-rc1` suffix, as displayed. */
    fun normalized(version: String): String =
        version.trim().removePrefix("v").substringBefore('-').substringBefore('+')

    private fun parse(version: String?): List<Int>? {
        val normalized = normalized(version ?: return null)
        if (normalized.isBlank()) return null
        val parts = normalized.split('.').map { segment ->
            segment.takeWhile { it.isDigit() }.toIntOrNull() ?: return null
        }
        return parts.ifEmpty { null }
    }

    private fun compare(a: List<Int>, b: List<Int>): Int {
        for (i in 0 until maxOf(a.size, b.size)) {
            val left = a.getOrElse(i) { 0 }
            val right = b.getOrElse(i) { 0 }
            if (left != right) return left.compareTo(right)
        }
        return 0
    }
}
