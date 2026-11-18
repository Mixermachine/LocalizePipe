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
        // Gate review 6, H2: the previous version of this test used a fresh service, so it
        // exercised the *blank* branch and never the legacy sentinel it was named after.
        val service = TranslationSettingsService()
        service.state.ollamaModel = "translategemma:4b"
        assertFalse(service.state.ollamaModelManuallySelected)
        assertEquals(
            TranslationSettingsService.defaultOllamaModelForMachine(),
            service.ollamaModel,
        )
    }

    @Test
    fun aLegacyFourBVariantAlsoMigratesWhenTheUserNeverChoseIt() {
        val service = TranslationSettingsService()
        service.state.ollamaModel = "translategemma:4b-instruct-q4_K_M"
        assertFalse(service.state.ollamaModelManuallySelected)
        // Family-based detection, not exact string match.
        assertEquals(TranslationSettingsService.defaultOllamaModelForMachine(), service.ollamaModel)
    }

    @Test
    fun aManuallyChosenLegacyFourBVariantSurvives() {
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:4b-instruct-q4_K_M"
        assertEquals("translategemma:4b-instruct-q4_K_M", service.ollamaModel)
    }

    @Test
    fun clearingTheModelKeepsTheUserAutoDerivedRatherThanPinningNothing() {
        // C1: writing through the UI must not reclassify an auto user as manual.
        val service = TranslationSettingsService()
        service.setOllamaModelFromUi("")
        assertFalse(service.state.ollamaModelManuallySelected)
        assertEquals(TranslationSettingsService.defaultOllamaModelForMachine(), service.ollamaModel)
    }

    @Test
    fun writingTheRecommendationBackKeepsTheUserAutoDerived() {
        val service = TranslationSettingsService()
        val recommended = TranslationSettingsService.defaultOllamaModelForMachine()
        service.setOllamaModelFromUi(recommended)
        assertFalse(
            "saving the value the machine already recommends must not pin it as a manual choice",
            service.state.ollamaModelManuallySelected,
        )
    }

    @Test
    fun anExplicitDifferentModelIsPinnedAsManual() {
        val service = TranslationSettingsService()
        service.setOllamaModelFromUi("index-translate:9b")
        assertTrue(service.state.ollamaModelManuallySelected)
        assertEquals("index-translate:9b", service.ollamaModel)
    }

    @Test
    fun aBlankStoredModelWithTheManualFlagReadsAsNothingSelected() {
        val service = TranslationSettingsService()
        service.setOllamaModelFromUi("")
        service.state.ollamaModelManuallySelected = true
        service.state.ollamaModel = ""
        assertNull("blank plus manual is the explicit no-selection state", service.ollamaModel)
        assertNull(service.activeModel())
    }

    @Test
    fun theLegacyHuggingFaceDefaultRepositoryIsNotUsedAnyMore() {
        val service = TranslationSettingsService()
        // Persisted by the previous release as the state default.
        service.state.huggingFaceModel = "google/translategemma-4b-it"
        assertEquals("google/translategemma-12b-it", service.huggingFaceModel)
        service.toggleProvider()
        assertTrue(service.activeEndpoint().contains("google/translategemma-12b-it"))
        assertFalse(service.activeEndpoint().contains("4b"))
    }

    @Test
    fun neitherProviderSelectorOffersADeprecatedModel() {
        // Gate review 6, H3/C1: nothing inspected the combo lists, so a 4B could be reintroduced
        // without a failing test.
        for (reference in listOf("translategemma:4b", "google/translategemma-4b-it")) {
            assertNull(
                "the catalog must not resolve a deprecated family from $reference as active",
                de.aarondietz.localizepipe.generated.ModelCatalogGenerated
                    .byProviderReference(reference)?.takeIf { !it.deprecated },
            )
        }
    }
}
