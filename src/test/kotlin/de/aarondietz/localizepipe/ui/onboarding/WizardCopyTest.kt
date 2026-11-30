package de.aarondietz.localizepipe.ui.onboarding

import de.aarondietz.localizepipe.LocalizePipeBundle.message
import de.aarondietz.localizepipe.onboarding.Page
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Phase 4: the bundle is the source of truth for wizard copy.
 *
 * A page with no title key would render a blank header, which is the failure this catches without
 * needing a project or a dialog.
 */
class WizardCopyTest {

    @Test
    fun everyPageHasATitleKey() {
        for (page in Page.entries) {
            val key = "onboarding.${page.name.lowercase()}.title"
            val value = message(key)
            assertTrue("missing bundle key $key", value.isNotBlank())
            assertTrue("$key still looks like a key: $value", !value.startsWith("onboarding."))
        }
    }

    @Test
    fun theWelcomeCopyIsTheOperatorsVerbatimText() {
        val body = message("onboarding.welcome.body")
        // Three sentences the operator wrote, checked here so a rewrite is a decision, not a drift.
        assertTrue(body, body.contains("This plugin helps you to translate your app in many languages."))
        assertTrue(body, body.contains("languages with limited popularity"))
        assertTrue(body, body.contains("steering messages were created"))
    }

    @Test
    fun theWizardButtonsAreTranslatedKeysToo() {
        for (key in listOf(
            "back", "next", "finish", "notNow", "title", "pageOf",
            // The skip confirmation: a user who leaves setup must be told what that means.
            "skip.title", "skip.body", "skip.confirm", "skip.cancel",
        )) {
            assertTrue(key, message("onboarding.$key").isNotBlank())
        }
    }
}
