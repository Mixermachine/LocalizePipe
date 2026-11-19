package de.aarondietz.localizepipe.translation

/**
 * What a model batch is doing right now, for the UI.
 *
 * The plan already knows which rows each model will handle; this is the part the user needs to see
 * because a batch begins with a load they have to wait through (15-40 s measured), and until now
 * the window showed an unchanged table for that whole time, indistinguishable from a hang.
 */
enum class BatchPhase {
    /** Queued. Another model holds the slot; this batch has not started loading. */
    WAITING,

    /** The model is being loaded. No tokens yet. */
    LOADING,

    /** Tokens are arriving. */
    GENERATING,

    /** Finished, and the model has been released. */
    DONE,
    ;

    val label: String
        get() = when (this) {
            WAITING -> "Waiting for slot"
            LOADING -> "Loading"
            GENERATING -> "Generating"
            DONE -> "Done"
        }
}

/** One model's slice of a run, as the UI should describe it. */
data class BatchState(
    val callTag: String,
    /** 1-based, so it can be shown without arithmetic. */
    val position: Int,
    val count: Int,
    val phase: BatchPhase,
    val totalRows: Int,
    val localeTags: List<String>,
) {
    /** Locales are quoted for a one-line summary; the full list stays available to callers. */
    fun localeSummary(maxChars: Int = 72): String {
        if (localeTags.isEmpty()) return "no rows"
        val joined = localeTags.joinToString(", ")
        if (joined.length <= maxChars) return joined
        var accumulated = StringBuilder()
        var shown = 0
        for (tag in localeTags) {
            val candidate = if (accumulated.isEmpty()) tag else "$accumulated, $tag"
            if (candidate.length > maxChars - 8) break
            accumulated = StringBuilder(candidate)
            shown++
        }
        return "$accumulated … (+${localeTags.size - shown} more)"
    }
}
