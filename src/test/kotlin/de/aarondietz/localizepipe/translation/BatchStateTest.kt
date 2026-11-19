package de.aarondietz.localizepipe.translation

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The model-plan line has to stay one line, whatever the project's locale count. */
class BatchStateTest {

    @Test
    fun theLocaleSummaryNeverGrowsPastOneLine() {
        val many = (1..60).map { "locale-$it" }
        val state = BatchState(
            callTag = "index-translate:9b",
            position = 1,
            count = 2,
            phase = BatchPhase.WAITING,
            totalRows = many.size,
            localeTags = many,
        )
        val summary = state.localeSummary()
        assertTrue("summary too long: ${summary.length}", summary.length <= 80)
        assertTrue("truncation must say so: $summary", summary.contains("more"))
        assertTrue("truncation must keep the first locales: $summary", summary.startsWith("locale-1"))
    }

    @Test
    fun shortBatchesAreListedInFull() {
        val state = BatchState("tag", 2, 3, BatchPhase.LOADING, 2, listOf("de", "fr"))
        assertEquals("de, fr", state.localeSummary())
        assertEquals("no rows", BatchState("tag", 1, 1, BatchPhase.DONE, 0, emptyList()).localeSummary())
    }

    @Test
    fun everyPhaseHasAUserFacingLabel() {
        assertEquals("Waiting for slot", BatchPhase.WAITING.label)
        assertEquals("Loading", BatchPhase.LOADING.label)
        assertEquals("Generating", BatchPhase.GENERATING.label)
        assertEquals("Done", BatchPhase.DONE.label)
    }
}
