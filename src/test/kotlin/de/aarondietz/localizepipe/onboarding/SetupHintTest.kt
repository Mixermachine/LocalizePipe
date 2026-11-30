package de.aarondietz.localizepipe.onboarding

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * `Open setup` must appear for a missing model and for nothing else.
 */
class SetupHintTest {

    @Test
    fun theBlockMessageNeedsSetup() {
        assertTrue(
            SetupHint.isMissingModelProblem(
                "Small hybrid (recommended) needs a model that is not installed: Index-Translate 9B " +
                    "(hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M). Open Settings to download it.",
            ),
        )
    }

    @Test
    fun aRowThatSaysNotInstalledNeedsSetup() {
        assertTrue(SetupHint.isMissingModelProblem("not installed yet: Index-Translate 9B"))
        assertTrue(
            SetupHint.needsSetup(
                rowMessages = listOf(null, "not installed yet: TranslateGemma 12B"),
                lastMessage = "Translation failed",
            ),
        )
    }

    @Test
    fun otherFailuresAreNotASetupProblem() {
        // Sending a user to setup for a below-bar refusal or a daemon error is how a button stops
        // being read.
        assertFalse(SetupHint.isMissingModelProblem("Translation failed: the model answered with more than a translation"))
        assertFalse(SetupHint.isMissingModelProblem("de is measured below the quality bar"))
        assertFalse(SetupHint.isMissingModelProblem("Could not reach Ollama at http://127.0.0.1:11434"))
        assertFalse(SetupHint.isMissingModelProblem(null))
        assertFalse(SetupHint.isMissingModelProblem("   "))
    }

    @Test
    fun aSuccessfulRunNeverNeedsSetup() {
        assertFalse(SetupHint.needsSetup(rowMessages = emptyList(), lastMessage = "Translation + write complete: 12 written"))
        assertFalse(SetupHint.needsSetup(rowMessages = listOf(null, null), lastMessage = null))
    }

    @Test
    fun theUnselectedModelCaseIsAlsoASetupProblem() {
        // SPECIFIC with nothing chosen is reported as "No model selected"; the model IS missing, and
        // setup is where a mode with a model is chosen.
        assertTrue(SetupHint.needsSetup(listOf("No model selected. Open Settings › LocalizePipe and pick a model."), null))
    }
}
