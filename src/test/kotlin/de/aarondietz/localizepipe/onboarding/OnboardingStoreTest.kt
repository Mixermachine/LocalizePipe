package de.aarondietz.localizepipe.onboarding

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.settings.RoutingMode

/**
 * Phase 0: the 0/"" ↔ absent round trip, which is the part of the store the platform actually
 * decides. The pure resume rules live in [OnboardingProgressTest].
 */
class OnboardingStoreTest : BasePlatformTestCase() {

    fun testFreshStoreReportsNothingCommitted() {
        val progress = OnboardingStore().progress()

        assertNull(progress.stage)
        assertNull(progress.autoOpenedAt)
        assertNull(progress.completedAt)
        assertNull(progress.verifyPassedAt)
        assertNull(progress.explainedAt)
        assertEquals(SetupTarget.LOCAL, progress.target)
        assertEquals(OnboardingProgress.DEFAULT_BASE_URL, progress.baseUrl)
        assertEquals(RoutingMode.SMALL_HYBRID, progress.mode)
        assertTrue(progress.shouldAutoOpen)
    }

    fun testTargetAndModeSurviveARoundTrip() {
        val store = OnboardingStore()
        store.commit(
            Page.TARGET,
            nowMillis = 1_000L,
            progress = OnboardingProgress(target = SetupTarget.REMOTE, baseUrl = "http://192.168.1.230:11434"),
        )
        store.commit(
            Page.MODE,
            nowMillis = 1_100L,
            progress = OnboardingProgress(mode = RoutingMode.EXTENDED_HYBRID),
        )

        val reloaded = OnboardingStore().apply { loadState(store.state) }.progress()

        assertEquals(SetupTarget.REMOTE, reloaded.target)
        assertEquals("http://192.168.1.230:11434", reloaded.baseUrl)
        assertEquals(RoutingMode.EXTENDED_HYBRID, reloaded.mode)
        assertEquals(Page.MODE, reloaded.stage)
    }

    fun testNotNowIsRecordedAsATimestamp() {
        val store = OnboardingStore()
        store.markAutoOpened(42L)

        val progress = store.progress()

        assertEquals(42L, progress.autoOpenedAt)
        assertFalse(progress.shouldAutoOpen)
    }

    fun testAFailedVerifyIsNotRecordedAsAPass() {
        val store = OnboardingStore()
        store.commit(Page.VERIFY, nowMillis = 1_000L, progress = OnboardingProgress())

        assertNull("a verify that did not pass must not stamp a pass", OnboardingStore().apply { loadState(store.state) }.progress().verifyPassedAt)
    }

    fun testAPassedVerifyIsRecorded() {
        val store = OnboardingStore()
        store.commit(
            Page.VERIFY,
            nowMillis = 1_000L,
            progress = OnboardingProgress(verifyPassedAt = 999L),
        )

        assertEquals(999L, OnboardingStore().apply { loadState(store.state) }.progress().verifyPassedAt)
    }

    fun testContextExplainsButDoesNotComplete() {
        val store = OnboardingStore()
        store.commit(Page.CONTEXT, nowMillis = 1_000L, progress = OnboardingProgress())

        val progress = OnboardingStore().apply { loadState(store.state) }.progress()
        assertEquals(1_000L, progress.explainedAt)
        assertNull("CONTEXT explains; DONE completes", progress.completedAt)
    }

    fun testDoneCompletes() {
        val store = OnboardingStore()
        store.commit(Page.DONE, nowMillis = 2_000L, progress = OnboardingProgress())

        val progress = OnboardingStore().apply { loadState(store.state) }.progress()
        assertEquals(2_000L, progress.completedAt)
        assertEquals(Page.DONE, progress.nextIncomplete())
    }

    fun testTheWizardNeverWritesASpecificMode() {
        val store = OnboardingStore()
        store.commit(
            Page.MODE,
            nowMillis = 1_000L,
            progress = OnboardingProgress(mode = RoutingMode.SPECIFIC),
        )

        // Part 3 rule 14: a stored single-model choice is not overwritten by a wizard run.
        assertEquals(RoutingMode.SMALL_HYBRID, store.progress().mode)
    }
}
