package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.settings.RoutingMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Phase 0: the resume rules. Driven by the last page LEFT, so a fresh install starts at Welcome
 * rather than dropping the user on Verify.
 */
class OnboardingProgressTest {

    @Test
    fun aFreshInstallStartsAtWelcomeAndAutoOpens() {
        val progress = OnboardingProgress()

        assertTrue(progress.shouldAutoOpen)
        assertEquals(Page.WELCOME, progress.nextIncomplete())
    }

    @Test
    fun notNowIsHonouredForGoodButFinishSetupStillWorks() {
        val dismissed = OnboardingProgress(autoOpenedAt = 1_000L)

        assertFalse(dismissed.shouldAutoOpen)
        assertEquals(Page.WELCOME, dismissed.finishSetupPage())
    }

    @Test
    fun aCompletedRunDoesNotReopenButCanBeRunAgain() {
        val completed = OnboardingProgress(
            stage = Page.DONE,
            autoOpenedAt = 1_000L,
            verifyPassedAt = 1_500L,
            explainedAt = 1_800L,
            completedAt = 2_000L,
        )

        assertFalse(completed.shouldAutoOpen)
        assertEquals(Page.DONE, completed.nextIncomplete())
        // `Finish setup` is an explicit request, so it starts a new run instead of showing Done.
        assertEquals(Page.WELCOME, completed.finishSetupPage())
    }

    @Test
    fun resumeContinuesFromThePageThatWasLeft() {
        assertEquals(Page.TARGET, OnboardingProgress(stage = Page.WELCOME).nextIncomplete())
        assertEquals(Page.MODE, OnboardingProgress(stage = Page.TARGET).nextIncomplete())
        assertEquals(Page.MODELS, OnboardingProgress(stage = Page.MODE).nextIncomplete())
        // MODELS commits nothing (pulls are their own effect), so it resumes at the page that can
        // actually tell whether the models are there.
        assertEquals(Page.VERIFY, OnboardingProgress(stage = Page.MODELS).nextIncomplete())
    }

    @Test
    fun verifyDoesNotResumeUntilItPassed() {
        val failed = OnboardingProgress(stage = Page.VERIFY)
        val passed = OnboardingProgress(stage = Page.VERIFY, verifyPassedAt = 1_500L)

        assertEquals(Page.VERIFY, failed.nextIncomplete())
        assertEquals(Page.LANGUAGES, passed.nextIncomplete())
    }

    @Test
    fun explainPagesComeBackOnlyUntilTheyWereRead() {
        val unread = OnboardingProgress(stage = Page.LANGUAGES, verifyPassedAt = 1_500L)
        val read = OnboardingProgress(stage = Page.LANGUAGES, verifyPassedAt = 1_500L, explainedAt = 1_800L)

        assertEquals(Page.FILES, unread.nextIncomplete())
        assertEquals(Page.DONE, read.nextIncomplete())
        assertTrue(unread.shouldShow(Page.FILES))
        assertFalse(read.shouldShow(Page.FILES))
        assertFalse(read.shouldShow(Page.CONTEXT))
    }

    @Test
    fun leavingFilesGoesToContextNotBackToFiles() {
        val leftFiles = OnboardingProgress(stage = Page.FILES, verifyPassedAt = 1_500L)

        assertEquals(Page.CONTEXT, leftFiles.nextIncomplete())
    }

    @Test
    fun informationalPagesSkippedDoNotHideTheOthers() {
        val read = OnboardingProgress(verifyPassedAt = 1_500L, explainedAt = 1_800L)

        for (page in listOf(Page.WELCOME, Page.TARGET, Page.MODE, Page.MODELS, Page.VERIFY, Page.LANGUAGES)) {
            assertTrue("$page should still be reachable", read.shouldShow(page))
        }
    }

    @Test
    fun aStoredSpecificModeIsReportedRatherThanCoerced() {
        // The wizard never writes SPECIFIC (Part 3 rule 14), and must not pretend a single-model
        // install chose Small Hybrid either.
        assertEquals(RoutingMode.SPECIFIC, OnboardingProgress().copy(mode = RoutingMode.SPECIFIC).mode)
    }

    @Test
    fun dismissingOnTheLastPageFinishesInsteadOfSkipping() {
        // Nothing is left to skip there: verification passed and the models are installed. Asking
        // "skip setup?" would discard a finished run.
        assertEquals(CancelBehavior.FINISH, OnboardingProgress().cancelBehavior(Page.DONE))
        assertFalse(OnboardingProgress().cancelBehavior(Page.DONE) == CancelBehavior.ASK_TO_SKIP)
    }

    @Test
    fun dismissingAnywhereElseReallyIsAbandoningSetup() {
        for (page in Page.entries.filter { it != Page.DONE }) {
            assertEquals("$page must ask before abandoning setup", CancelBehavior.ASK_TO_SKIP, OnboardingProgress().cancelBehavior(page))
        }
    }

    @Test
    fun nextIncompleteTerminatesForEveryStage() {
        val byStage = Page.entries.associateWith { stage ->
            OnboardingProgress(stage = stage, verifyPassedAt = 1L, explainedAt = 2L).nextIncomplete()
        }

        // Every stage resolves to a page the user can be shown, and the late stages of a finished
        // run all land on Done instead of looping between the informational pages.
        assertEquals(Page.DONE, byStage[Page.LANGUAGES])
        assertEquals(Page.DONE, byStage[Page.FILES])
        assertEquals(Page.DONE, byStage[Page.CONTEXT])
        assertFalse(byStage.isEmpty())
    }
}
