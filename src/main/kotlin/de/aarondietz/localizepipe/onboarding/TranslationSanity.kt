package de.aarondietz.localizepipe.onboarding

/**
 * Whether a model's answer looks like a translation rather than its own reasoning.
 *
 * Pure, because this rule is the difference between "the pipeline works" and "the model answered
 * something", and the wizard's verification page is only as honest as this check. Measured failure
 * it exists for: `Okay, the user wants me to translate …` leaking into the output.
 */
object TranslationSanity {
    /** Longest plausible single-string translation. Longer means prose, not a label. */
    private const val MAX_LENGTH = 60

    private val REASONING_MARKERS = listOf(
        "the user wants",
        "we need to translate",
        "here is the translation",
        "as an ai",
        "```",
    )

    /**
     * A verification passes only when the answer is a translation AND differs from the source.
     *
     * The echo case is the one a length-and-markers check misses entirely: a model that answers
     * `Settings` for `Settings` has produced plausible-looking output and proved nothing. The
     * comparison ignores case and surrounding whitespace, because those are not translations either.
     */
    fun verifies(source: String, answer: String?): Boolean {
        if (!looksLikeTranslation(answer)) return false
        return !answer.orEmpty().trim().equals(source.trim(), ignoreCase = true)
    }

    fun looksLikeTranslation(text: String?): Boolean {
        val trimmed = text?.trim().orEmpty()
        if (trimmed.isEmpty()) return false
        if (trimmed.length > MAX_LENGTH) return false
        val lower = trimmed.lowercase()
        return REASONING_MARKERS.none { lower.contains(it) }
    }
}
