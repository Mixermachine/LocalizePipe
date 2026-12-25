package de.aarondietz.localizepipe.settings

import org.junit.Assert.*
import org.junit.Test

class TranslationSettingsServiceTest {
    @Test
    fun usesExpectedOllamaDefaults() {
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:4b"

        assertEquals("translategemma:4b", service.activeModel())
        assertEquals("http://127.0.0.1:11434/api/generate", service.activeEndpoint())
        assertEquals(OllamaRuntimeMode.AUTO, service.ollamaRuntimeMode())
        assertTrue(service.removeAddedTrailingPeriod())
        assertFalse(service.wasMigratedFromHuggingFace())
    }

    @Test
    fun thereIsOneEndpointAndTheModelDecidesIt() {
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:12b"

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
    fun aStoredHuggingFaceProviderIsMigratedOnceAndItsSecretIsErased() {
        val service = TranslationSettingsService()
        val legacy = TranslationSettingsService.TranslationState().apply {
            providerType = "HUGGING_FACE"
            huggingFaceBaseUrl = "https://api-inference.huggingface.co"
            huggingFaceModel = "google/translategemma-12b-it"
            huggingFaceApiToken = "hf_secret"
            ollamaModel = "translategemma:12b"
        }

        service.loadState(legacy)

        assertTrue("the one-time notice must be reachable", service.wasMigratedFromHuggingFace())
        assertEquals("translategemma:12b", service.activeModel())
        // The removed provider's keys are gone from the file, token included.
        assertNull(legacy.providerType)
        assertNull(legacy.huggingFaceModel)
        assertNull(legacy.huggingFaceApiToken)
        assertNull(legacy.huggingFaceBaseUrl)
    }

    @Test
    fun aFreshInstallDefaultsToSmallHybridRegardlessOfTheModel() {
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:27b"

        // The mode is a stored decision, not a function of the model field.
        assertEquals(RoutingMode.SMALL_HYBRID, service.routingMode)
    }

    @Test
    fun aLegacyManualModelIsMaterialisedAsSpecificOnce() {
        val service = TranslationSettingsService()
        val legacy = TranslationSettingsService.TranslationState().apply {
            ollamaModel = "translategemma:27b"
            ollamaModelManuallySelected = true
        }

        service.loadState(legacy)
        assertEquals(
            "a manual choice must keep its behaviour instead of silently becoming hybrid",
            RoutingMode.SPECIFIC,
            service.routingMode,
        )
        assertEquals(RoutingMode.SPECIFIC.name, legacy.routingModeName)

        // And afterwards the stored mode is authoritative: setting a hybrid sticks.
        service.routingMode = RoutingMode.SMALL_HYBRID
        val reloaded = TranslationSettingsService().apply { loadState(legacy) }
        assertEquals(RoutingMode.SMALL_HYBRID, reloaded.routingMode)
    }

    @Test
    fun aMigratedHuggingFaceUserWithAManualModelGetsBothAnswers() {
        // The two migrations compose: the keys are erased AND the manual model is kept as SPECIFIC.
        val service = TranslationSettingsService()
        val legacy = TranslationSettingsService.TranslationState().apply {
            providerType = "HUGGING_FACE"
            huggingFaceApiToken = "hf_secret"
            ollamaModel = "translategemma:27b"
            ollamaModelManuallySelected = true
        }

        service.loadState(legacy)

        assertNull(legacy.huggingFaceApiToken)
        assertTrue(service.wasMigratedFromHuggingFace())
        assertEquals(RoutingMode.SPECIFIC, service.routingMode)
        assertEquals("translategemma:27b", service.activeModel())
    }

    @Test
    fun aManualFlagWithNoModelIsNotMaterialisedAsSpecific() {
        val service = TranslationSettingsService()
        val blankSelection = TranslationSettingsService.TranslationState().apply {
            ollamaModelManuallySelected = true
            ollamaModel = ""
        }

        service.loadState(blankSelection)

        // SPECIFIC with no model is a mode that can never translate a row.
        assertEquals(RoutingMode.SMALL_HYBRID, service.routingMode)
        assertNull(blankSelection.routingModeName)
    }

    @Test
    fun anUnparseableStoredModeKeepsAManualModelInUse() {
        val service = TranslationSettingsService()
        val corrupt = TranslationSettingsService.TranslationState().apply {
            routingModeName = "SOME_FUTURE_MODE"
            ollamaModel = "translategemma:27b"
            ollamaModelManuallySelected = true
        }

        service.loadState(corrupt)

        // Falling back to a hybrid would silently stop using the chosen model.
        assertEquals(RoutingMode.SPECIFIC, service.routingMode)
    }

    @Test
    fun choosingAModelThroughTheUiDoesNotChooseAMode() {
        val service = TranslationSettingsService()
        service.setOllamaModelFromUi("translategemma:27b")

        // The mode stays stored-or-absent; it is the settings apply() that must not stamp one.
        assertNull(service.state.routingModeName)
        assertEquals(RoutingMode.SMALL_HYBRID, service.routingMode)
    }

    @Test
    fun acknowledgingTheNoticeIsDistinguishableFromNeverMigrating() {
        val service = TranslationSettingsService()
        service.loadState(
            TranslationSettingsService.TranslationState().apply { providerType = "HUGGING_FACE" },
        )
        assertTrue(service.wasMigratedFromHuggingFace())

        service.acknowledgeProviderMigration()

        assertFalse("an acknowledged notice must not resurface", service.wasMigratedFromHuggingFace())
        assertEquals(-1L, service.state.providerMigratedAt)
    }

    @Test
    fun migrationIsIdempotentAndALocalFileIsUntouched() {
        val service = TranslationSettingsService()
        val local = TranslationSettingsService.TranslationState().apply {
            ollamaModel = "translategemma:27b"
        }
        service.loadState(local)
        assertFalse(service.wasMigratedFromHuggingFace())

        val migrated = TranslationSettingsService.TranslationState().apply {
            providerType = "HUGGING_FACE"
            huggingFaceApiToken = "hf_secret"
        }
        service.loadState(migrated)
        val stamp = migrated.providerMigratedAt
        assertTrue(stamp > 0L)

        val again = TranslationSettingsService()
        again.loadState(migrated)
        assertEquals("a second load must not restamp", stamp, migrated.providerMigratedAt)
    }

    @Test
    fun noDeprecatedModelCanBecomeActive() {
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

    @Test
    fun ollamaKeepAliveDefaultsOffWithFiveMinutes() {
        val service = TranslationSettingsService()
        assertFalse(service.ollamaKeepAliveEnabled())
        assertEquals(5, service.ollamaKeepAliveMinutes())
        assertNull(service.ollamaKeepAliveSeconds())
    }

    @Test
    fun ollamaKeepAliveEnabledUsesConfiguredMinutesAsSeconds() {
        val service = TranslationSettingsService()
        service.setOllamaKeepAliveEnabledFromUi(true)
        service.setOllamaKeepAliveMinutesFromUi(10)
        assertTrue(service.ollamaKeepAliveEnabled())
        assertEquals(10, service.ollamaKeepAliveMinutes())
        assertEquals(600L, service.ollamaKeepAliveSeconds())
        service.setOllamaKeepAliveEnabledFromUi(false)
        assertNull(service.ollamaKeepAliveSeconds())
    }

    @Test
    fun ollamaKeepAliveRoundTripsThroughStateAndMissingFieldsDefaultOff() {
        val saved = TranslationSettingsService().apply {
            setOllamaKeepAliveEnabledFromUi(true)
            setOllamaKeepAliveMinutesFromUi(17)
        }
        val reloaded = TranslationSettingsService()
        reloaded.loadState(saved.state)
        assertTrue(reloaded.ollamaKeepAliveEnabled())
        assertEquals(17, reloaded.ollamaKeepAliveMinutes())

        val legacy = TranslationSettingsService.TranslationState()
        val service = TranslationSettingsService()
        service.loadState(legacy)
        assertFalse(service.ollamaKeepAliveEnabled())
        assertEquals(5, service.ollamaKeepAliveMinutes())
        assertNull(service.ollamaKeepAliveSeconds())
    }

    @Test
    fun ollamaKeepAliveInvalidStoredMinutesFallbackWithoutMutationAndUiClamps() {
        val service = TranslationSettingsService()
        for (invalid in listOf(0, -3, 1441)) {
            service.state.ollamaKeepAliveMinutes = invalid
            assertEquals(
                "invalid stored $invalid must read as default 5",
                5,
                service.ollamaKeepAliveMinutes(),
            )
            assertEquals("read must not mutate state", invalid, service.state.ollamaKeepAliveMinutes)
        }
        service.setOllamaKeepAliveMinutesFromUi(0)
        assertEquals(1, service.ollamaKeepAliveMinutes())
        service.setOllamaKeepAliveMinutesFromUi(99999)
        assertEquals(1440, service.ollamaKeepAliveMinutes())
    }

    @Test
    fun generationSettingsSnapshotCopiesAndAppliesAllSharedFields() {
        val source = TranslationSettingsService().apply {
            timeoutSecondsConfig = 123L
            retryCountConfig = 4
            temperatureConfig = 0.7f
            removeAddedTrailingPeriodConfig = false
            setAllowBelowBarTranslationsFromUi(true)
            setOllamaKeepAliveEnabledFromUi(true)
            setOllamaKeepAliveMinutesFromUi(22)
        }
        val snapshot = source.captureGenerationSettings()
        val target = TranslationSettingsService()
        target.applyGenerationSettings(snapshot)

        assertEquals(123L, target.requestTimeoutSeconds())
        assertEquals(4, target.retryCount())
        assertEquals(0.7f, target.temperature(), 0.0001f)
        assertFalse(target.removeAddedTrailingPeriod())
        assertTrue(target.allowBelowBarTranslations())
        assertTrue(target.ollamaKeepAliveEnabled())
        assertEquals(22, target.ollamaKeepAliveMinutes())
        assertEquals(1320L, target.ollamaKeepAliveSeconds())
    }
}
