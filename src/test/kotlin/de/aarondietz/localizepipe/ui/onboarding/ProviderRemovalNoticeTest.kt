package de.aarondietz.localizepipe.ui.onboarding

import de.aarondietz.localizepipe.LocalizePipeBundle.message
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The notice for users whose settings were migrated away from Hugging Face: it must say sorry, and it
 * must offer a place to report that the feature was actually in use.
 */
class ProviderRemovalNoticeTest {

    @Test
    fun theNoticeApologisesAndNamesTheRemoval() {
        val body = message("provider.removed.body")

        assertTrue(body, body.contains("sorry", ignoreCase = true))
        assertTrue(body, body.contains("Hugging Face"))
        assertTrue("it must say what now happens instead", body.contains("Ollama"))
        // The notice has to motivate, not only apologise: the replacement is the tuned local models.
        assertTrue("it must say the local models were tuned", body.contains("tuning the local models"))
        assertTrue("it must name the new mode", body.contains("Small hybrid"))
        assertTrue("it must claim what the mode is good for", body.contains("most popular languages"))
        assertTrue("it must stay short enough to read in a balloon", body.length < 400)
    }

    @Test
    fun theNoticePointsAtTheIssueTracker() {
        assertEquals("https://github.com/Mixermachine/LocalizePipe/issues", LOCALIZE_PIPE_ISSUES_URL)
        assertEquals("Open an issue", message("provider.removed.action"))
        assertTrue(message("provider.removed.title").isNotBlank())
    }
}
