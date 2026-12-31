package de.aarondietz.localizepipe.onboarding

/**
 * Whether the tool window should offer a way back into setup.
 *
 * The block already names what is missing; this only decides whether a button is worth showing next
 * to it. It is deliberately narrow — a translation that failed for a language, a template or the
 * daemon is not a reason to send the user to setup, and showing the button for those would train
 * them to ignore it.
 */
object SetupHint {
    private val MISSING_MODEL_MARKERS = listOf(
        // RunGate, the batch path and feasibility all say the same thing in different words.
        "needs a model that is not installed",
        "not installed yet",
        "open settings to download",
        // SPECIFIC with nothing chosen: the model is missing, and setup is where one is picked.
        "no model selected",
    )

    fun isMissingModelProblem(message: String?): Boolean {
        val text = message?.lowercase().orEmpty()
        if (text.isBlank()) return false
        return MISSING_MODEL_MARKERS.any { text.contains(it) }
    }

    /** True when any failed row, or the panel's own status line, reports a missing model. */
    fun needsSetup(rowMessages: List<String?>, lastMessage: String?): Boolean =
        isMissingModelProblem(lastMessage) || rowMessages.any { isMissingModelProblem(it) }
}
