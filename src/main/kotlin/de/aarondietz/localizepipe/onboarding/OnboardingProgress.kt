package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.settings.RoutingMode

/** The nine pages, in the order a run visits them. */
enum class Page { WELCOME, TARGET, MODE, MODELS, VERIFY, LANGUAGES, FILES, CONTEXT, DONE }

enum class SetupTarget { LOCAL, REMOTE }

/** See [OnboardingProgress.cancelBehavior]. */
enum class CancelBehavior { FINISH, ASK_TO_SKIP }

/**
 * The eight persisted onboarding keys as one value, with no IntelliJ types, so the resume rules are
 * testable without a platform.
 *
 * Timestamps use `null` for "never" rather than 0: a 1970 timestamp and an absent one are different
 * facts, and the resume rules depend on the difference.
 */
data class OnboardingProgress(
    val stage: Page? = null,
    val autoOpenedAt: Long? = null,
    val completedAt: Long? = null,
    val verifyPassedAt: Long? = null,
    val explainedAt: Long? = null,
    val target: SetupTarget = SetupTarget.LOCAL,
    val baseUrl: String = DEFAULT_BASE_URL,
    val mode: RoutingMode = RoutingMode.SMALL_HYBRID,
) {
    /**
     * Once per installation: a second automatic open would nag a user who pressed `Not now`.
     * `Finish setup` is unaffected — it is an explicit request.
     */
    val shouldAutoOpen: Boolean get() = autoOpenedAt == null && completedAt == null

    /**
     * Where an unfinished run resumes, driven by the last page that was LEFT (`stage`), so a fresh
     * install starts at Welcome rather than at Verify. MODELS has no committed output (pulls are
     * their own effect), so a run that left MODELS resumes at VERIFY, which recomputes the set.
     */
    fun nextIncomplete(): Page {
        if (completedAt != null) return Page.DONE
        return when (stage) {
            null -> Page.WELCOME
            else -> afterStage(stage)
        }
    }

    /**
     * `Finish setup` after a completed run. Setup is a thing a user may want to run again — a
     * different machine, a freed disk, a mode they reconsidered — so it starts at Welcome instead
     * of reopening the Done page and offering nothing.
     */
    fun finishSetupPage(): Page = if (completedAt != null) Page.WELCOME else nextIncomplete()

    private fun afterStage(stage: Page): Page = when (stage) {
        Page.WELCOME -> Page.TARGET
        Page.TARGET -> Page.MODE
        Page.MODE -> Page.MODELS
        Page.MODELS -> Page.VERIFY
        Page.VERIFY -> if (verifyPassedAt != null) Page.LANGUAGES else Page.VERIFY
        Page.LANGUAGES -> if (explainedAt != null) Page.DONE else Page.FILES
        Page.FILES, Page.CONTEXT -> if (explainedAt != null) Page.DONE else Page.CONTEXT
        Page.DONE -> Page.DONE
    }

    /**
     * What leaving through the dismiss button means on [current].
     *
     * On DONE there is nothing left to skip: verification passed and the models are installed, so
     * asking "skip setup?" would discard a finished run. Everywhere else the user really is
     * abandoning setup, which is what the confirmation is for.
     */
    fun cancelBehavior(current: Page): CancelBehavior =
        if (current == Page.DONE) CancelBehavior.FINISH else CancelBehavior.ASK_TO_SKIP

    /**
     * FILES is informational and skipped once the user has read the explanation. CONTEXT commits
     * the same key, so both informational pages are honoured by one timestamp.
     */
    fun shouldShow(page: Page): Boolean = when (page) {
        Page.FILES, Page.CONTEXT -> explainedAt == null
        else -> true
    }

    companion object {
        const val DEFAULT_BASE_URL: String = "http://127.0.0.1:11434"
    }
}
