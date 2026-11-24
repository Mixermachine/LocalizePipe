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
    fun aLongerButLegitimateLabelStillPasses() {
        // 60 characters is the ceiling; a long compound German label must not be rejected by length
        // alone at a shorter mark.
        assertTrue(TranslationSanity.looksLikeTranslation("Datenbankverbindungseinstellungen"))
    }
}
