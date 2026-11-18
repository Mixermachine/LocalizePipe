package de.aarondietz.localizepipe.settings

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TranslateGemmaSizingGuideTest {
    @Test
    fun parsesOllamaAndHuggingFaceModelSizes() {
        assertEquals(
            TranslateGemmaSize.SIZE_4B,
            TranslateGemmaSizingGuide.sizeForModelId("translategemma:4b-it-q4_K_M"),
        )
        assertEquals(
            TranslateGemmaSize.SIZE_12B,
            TranslateGemmaSizingGuide.sizeForModelId("google/translategemma-12b-it"),
        )
        assertEquals(
            TranslateGemmaSize.SIZE_27B,
            TranslateGemmaSizingGuide.sizeForModelId("translategemma:27b"),
        )
    }

    @Test
    fun recommendsLargestSizeThatFitsDetectedRam() {
        // D9: no recommendation below the 16 GB floor. 4B was never evaluated in the shipped
        // configuration, so a small machine gets "pick one yourself", not a deprecated model.
        assertNull(TranslateGemmaSizingGuide.recommendedSize(8))
        assertEquals(TranslateGemmaSize.SIZE_12B, TranslateGemmaSizingGuide.recommendedSize(16))
        assertEquals(TranslateGemmaSize.SIZE_27B, TranslateGemmaSizingGuide.recommendedSize(32))
        // Unknown RAM is not sufficient RAM.
        assertNull(TranslateGemmaSizingGuide.recommendedSize(null))
    }

    @Test
    fun belowTheFloorTheGuidanceNamesTheMinimumAndAnEvaluatedAlternative() {
        val html = TranslateGemmaSizingGuide.guidanceHtml(
            providerType = TranslationProviderType.OLLAMA,
            totalSystemRamGb = 8,
            recommendedSize = TranslateGemmaSizingGuide.recommendedSize(8),
            availableStorageGb = 40,
            selectedModelId = null,
        )
        assertTrue(html.contains("No model is selected automatically"))
        assertTrue(html.contains("16 GB"))
        assertTrue(html.contains(TranslateGemmaSizingGuide.SMALL_ALTERNATIVE_MODEL_ID))
        // The deprecated 4B must not be advertised as an option any more.
        assertFalse(html.contains("4B: model storage"))
    }

    @Test
    fun legacyFourBStillParsesButIsNotRecommended() {
        assertEquals(
            TranslateGemmaSize.SIZE_4B,
            TranslateGemmaSizingGuide.sizeForModelId("translategemma:4b"),
        )
        assertFalse(TranslateGemmaSizingGuide.recommendedSizes.contains(TranslateGemmaSize.SIZE_4B))
        assertNull(
            TranslateGemmaSizingGuide.recommendedModelId(
                TranslationProviderType.OLLAMA,
                TranslateGemmaSizingGuide.recommendedSize(8),
            ),
        )
        assertEquals(
            "translategemma:12b",
            TranslateGemmaSizingGuide.recommendedModelId(
                TranslationProviderType.OLLAMA,
                TranslateGemmaSizingGuide.recommendedSize(16),
            ),
        )
    }

    @Test
    fun rendersGuidanceHtmlWithRecommendedModel() {
        val html = TranslateGemmaSizingGuide.guidanceHtml(
            providerType = TranslationProviderType.OLLAMA,
            totalSystemRamGb = 24,
            recommendedSize = TranslateGemmaSize.SIZE_12B,
            availableStorageGb = 40,
            selectedModelId = "translategemma:12b",
        )

        assertTrue(html.contains("Detected system RAM: 24 GB"))
        assertTrue(html.contains("Detected free storage: 40 GB free"))
        assertTrue(html.contains("Recommended now: translategemma:12b"))
        assertTrue(html.contains("runtime memory"))
        assertTrue(html.contains("12B"))
        assertTrue(html.contains("27B"))
        // D8: the deprecated 4B is no longer advertised in the guidance table.
        assertFalse(html.contains("4B: model storage"))
    }

    @Test
    fun rendersStorageWarningWhenSelectedModelExceedsFreeSpace() {
        val html = TranslateGemmaSizingGuide.guidanceHtml(
            providerType = TranslationProviderType.OLLAMA,
            totalSystemRamGb = 32,
            recommendedSize = TranslateGemmaSize.SIZE_27B,
            availableStorageGb = 10,
            selectedModelId = "translategemma:27b",
        )

        assertTrue(html.contains("Warning:"))
        assertTrue(html.contains("translategemma:27b"))
        assertTrue(html.contains("only 10 GB is available"))
    }
}
