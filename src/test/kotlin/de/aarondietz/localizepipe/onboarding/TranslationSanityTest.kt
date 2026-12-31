package de.aarondietz.localizepipe.onboarding

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The rule that stops a model's reasoning from counting as a successful verification.
 */
class TranslationSanityTest {

    @Test
    fun aRealTranslationPasses() {
        assertTrue(TranslationSanity.looksLikeTranslation("Einstellungen"))
        assertTrue(TranslationSanity.looksLikeTranslation("Podešavanja"))
        assertTrue(TranslationSanity.looksLikeTranslation("  Настройки  "))
    }

    @Test
    fun theMeasuredLeakIsRejected() {
        // The exact failure IndexTranslateLiveTest caught: the model narrating the task.
        assertFalse(
            TranslationSanity.looksLikeTranslation(
                "Okay, the user wants me to translate the word Settings into German.",
            ),
        )
        assertFalse(TranslationSanity.looksLikeTranslation("We need to translate 'Settings'."))
        assertFalse(TranslationSanity.looksLikeTranslation("Here is the translation: Settings"))
        assertFalse(TranslationSanity.looksLikeTranslation("```\nEinstellungen\n```"))
    }

    @Test
    fun emptyOrProseAnswersAreRejected() {
        assertFalse(TranslationSanity.looksLikeTranslation(null))
        assertFalse(TranslationSanity.looksLikeTranslation("   "))
        assertFalse(
            TranslationSanity.looksLikeTranslation(
                "A".repeat(61),
            ),
        )
    }

    @Test
    fun anEchoOfTheSourceDoesNotVerify() {
        // A model that answers "Settings" for "Settings" produced plausible output and proved
        // nothing; the length-and-markers rule alone let this through.
        assertFalse(TranslationSanity.verifies("Settings", "Settings"))
        assertFalse(TranslationSanity.verifies("Settings", "  settings  "))
        assertFalse(TranslationSanity.verifies("Settings", "SETTINGS"))
    }

    @Test
    fun aRealTranslationVerifies() {
        assertTrue(TranslationSanity.verifies("Settings", "Einstellungen"))
        assertTrue(TranslationSanity.verifies("Settings", "Podešavanja"))
        // An answer that is merely "close to" the source is still a different string.
        assertTrue(TranslationSanity.verifies("Settings", "Setting"))
    }

    @Test
    fun anUnusableAnswerDoesNotVerifyEvenWhenItDiffers() {
        assertFalse(TranslationSanity.verifies("Settings", null))
        assertFalse(TranslationSanity.verifies("Settings", "   "))
        assertFalse(TranslationSanity.verifies("Settings", "Okay, the user wants me to translate Settings."))
    }

    @Test
    fun aLongerButLegitimateLabelStillPasses() {
        // 60 characters is the ceiling; a long compound German label must not be rejected by length
        // alone at a shorter mark.
        assertTrue(TranslationSanity.looksLikeTranslation("Datenbankverbindungseinstellungen"))
    }
}
