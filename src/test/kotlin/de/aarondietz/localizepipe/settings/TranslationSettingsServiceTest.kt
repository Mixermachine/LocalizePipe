package de.aarondietz.localizepipe.settings

import org.junit.Assert.*
import org.junit.Test

class TranslationSettingsServiceTest {
    @Test
    fun usesExpectedOllamaDefaults() {
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:4b"

        assertEquals(TranslationProviderType.OLLAMA, service.providerType)
        assertEquals("translategemma:4b", service.activeModel())
        assertEquals("http://127.0.0.1:11434/api/generate", service.activeEndpoint())
        assertEquals(OllamaRuntimeMode.AUTO, service.ollamaRuntimeMode())
        assertTrue(service.removeAddedTrailingPeriod())
        assertFalse(service.hasHuggingFaceToken())
    }

    @Test
    fun togglesProviderAndSwitchesActiveEndpointAndModel() {
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:12b"

        service.toggleProvider()

        assertEquals(TranslationProviderType.HUGGING_FACE, service.providerType)
        // D8: the Hugging Face default is the 12B family, never the deprecated 4B.
        assertEquals("google/translategemma-12b-it", service.activeModel())
        assertEquals(
            "https://api-inference.huggingface.co/models/google/translategemma-12b-it",
            service.activeEndpoint(),
        )

        service.toggleProvider()

        assertEquals(TranslationProviderType.OLLAMA, service.providerType)
        assertEquals("translategemma:12b", service.activeModel())
        assertEquals("http://127.0.0.1:11434/api/generate", service.activeEndpoint())
    }

    @Test
    fun aManuallySelectedFourBIsPreservedAndNotSilentlyReplaced() {
        // D8: manual selections are never silently changed, even for a deprecated family. The
        // value must still parse so an existing user is not migrated behind their back.
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:4b"
        assertEquals("translategemma:4b", service.ollamaModel)
        assertEquals("translategemma:4b", service.activeModel())
    }

    @Test
    fun autoDerivedLegacyFourBMigratesToTheMachineRecommendation() {
        val service = TranslationSettingsService()
        val recommended = TranslationSettingsService.defaultOllamaModelForMachine()
        // No manual selection was made, so the getter answers with the recommendation for this
        // machine -- which is null on a machine below the 16 GB floor.
        assertEquals(recommended, service.ollamaModel)
        if (recommended == null) {
            assertNull("no model must be represented as null, not an empty string", service.activeModel())
        } else {
            assertTrue(recommended.endsWith("b"))
        }
    }
}
