package de.aarondietz.localizepipe.onboarding

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.BaseState
import com.intellij.openapi.components.RoamingType
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.SimplePersistentStateComponent
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.openapi.components.service
import de.aarondietz.localizepipe.settings.RoutingMode

/**
 * "Once per installation" needs an application-level home: a project-scoped store would re-open the
 * wizard for every project the user opens (Part 8).
 *
 * ABSENT values are stored as empty strings / 0 rather than nulls, because [BaseState] cannot tell
 * a null from a default. [OnboardingProgress] restores that distinction, so callers never see 0.
 */
@State(
    name = "LocalizePipeOnboarding",
    storages = [Storage(value = "localizepipe-onboarding.xml", roamingType = RoamingType.DISABLED)],
)
@Service(Service.Level.APP)
class OnboardingStore : SimplePersistentStateComponent<OnboardingStore.OnboardingState>(OnboardingState()) {
    class OnboardingState : BaseState() {
        var stage by string()
        var autoOpenedAt by property(0L)
        var completedAt by property(0L)
        var verifyPassedAt by property(0L)
        var explainedAt by property(0L)
        var setupTarget by string()
        var ollamaBaseUrl by string()
        var routingMode by string()
    }

    @Synchronized
    fun progress(): OnboardingProgress {
        val stored = state
        return OnboardingProgress(
            stage = stored.stage?.let { name -> Page.entries.firstOrNull { it.name.equals(name, ignoreCase = true) } },
            autoOpenedAt = stored.autoOpenedAt.takeIf { it > 0L },
            completedAt = stored.completedAt.takeIf { it > 0L },
            verifyPassedAt = stored.verifyPassedAt.takeIf { it > 0L },
            explainedAt = stored.explainedAt.takeIf { it > 0L },
            target = SetupTarget.entries.firstOrNull { it.name.equals(stored.setupTarget, ignoreCase = true) }
                ?: SetupTarget.LOCAL,
            baseUrl = stored.ollamaBaseUrl?.takeIf { it.isNotBlank() } ?: OnboardingProgress.DEFAULT_BASE_URL,
            // Kept honest: a stored SPECIFIC is reported as SPECIFIC rather than coerced to
            // Small Hybrid. The wizard never WRITES it (Part 3 rule 14), and the mode page renders
            // the product's mode from TranslationSettingsService, which is the single source of
            // truth for routing; this key only records what the wizard proposed for a resume.
            mode = RoutingMode.entries.firstOrNull { it.name.equals(stored.routingMode, ignoreCase = true) }
                ?: RoutingMode.SMALL_HYBRID,
        )
    }

    /** Records that the wizard was offered automatically, so `Not now` is honoured for good. */
    @Synchronized
    fun markAutoOpened(nowMillis: Long) {
        state.autoOpenedAt = nowMillis
        flush()
    }

    /**
     * Writes the component to disk now.
     *
     * Without this, `Not now` and a completed run exist only in memory until the platform's next
     * save: killing the IDE in that window would re-offer the wizard and re-show "setup is not
     * finished", which is the opposite of what both promises say.
     */
    private fun flush() {
        val application = ApplicationManager.getApplication() ?: return
        // A unit test has no file store behind the component, and saving there is pointless.
        if (application.isUnitTestMode) return
        if (application.isDispatchThread) {
            application.saveSettings()
        } else {
            application.invokeLater { application.saveSettings() }
        }
    }

    /**
     * Commits what leaving [page] is responsible for. Pages that commit nothing (WELCOME, MODELS,
     * FILES) are not listed: the caller cannot accidentally invent state by navigating.
     */
    @Synchronized
    fun commit(page: Page, nowMillis: Long, progress: OnboardingProgress) {
        when (page) {
            Page.WELCOME, Page.MODELS, Page.FILES -> Unit
            Page.TARGET -> {
                state.setupTarget = progress.target.name
                state.ollamaBaseUrl = progress.baseUrl
            }
            Page.MODE -> {
                if (progress.mode.isHybrid) state.routingMode = progress.mode.name
            }
            // A verify that FAILED must not record a pass: the timestamp comes from the page,
            // which only sets it after a successful run.
            Page.VERIFY -> state.verifyPassedAt = progress.verifyPassedAt ?: state.verifyPassedAt
            Page.LANGUAGES -> Unit
            // CONTEXT explains context strings; it does not finish the wizard. DONE does, so a
            // user can re-read "Adding Context" without completing setup by accident.
            Page.CONTEXT -> state.explainedAt = nowMillis
            Page.DONE -> state.completedAt = nowMillis
        }
        state.stage = page.name
        // The pages that decide whether the wizard reopens or the hint stays are worth persisting
        // immediately; the intermediate ones would only add writes.
        if (page == Page.DONE || page == Page.CONTEXT) flush()
    }

    companion object {
        /**
         * A reset exists for tests and for a user who deletes the file; the product has no
         * "run setup again" button, because the toolbar's `Finish setup` already is one.
         */
        fun instance(): OnboardingStore = service()
    }
}
