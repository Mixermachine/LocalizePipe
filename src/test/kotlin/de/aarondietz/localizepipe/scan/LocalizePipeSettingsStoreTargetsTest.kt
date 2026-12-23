package de.aarondietz.localizepipe.scan

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The wizard's language page writes identity mappings. A plain `LanguageSettings()` serialises to
 * `"languages": {}` because the store drops entries whose every field is the default, which silently
 * discarded the page's whole output.
 */
class LocalizePipeSettingsStoreTargetsTest {

    @Test
    fun anIdentityMappingSurvivesSerialisation() {
        val settings = LocalizePipeSettings(
            languages = mapOf("de" to LanguageSettings(translationLocaleTag = "de")),
        )

        val json = LocalizePipeSettingsStore.serialize(settings)

        assertTrue(json, json.contains("\"de\""))
        assertEquals(settings, LocalizePipeSettingsStore.parse(json))
    }

    @Test
    fun anEmptyLanguageSettingsDoesNotSurvive() {
        // Documents WHY the page must write an identity mapping rather than a default entry.
        val json = LocalizePipeSettingsStore.serialize(
            LocalizePipeSettings(languages = mapOf("de" to LanguageSettings())),
        )

        assertTrue("a default entry is dropped by design: $json", !json.contains("\"de\""))
    }

    @Test
    fun existingSteeringIsPreservedWhenATargetIsAdded() {
        val existing = LocalizePipeSettings(
            languages = mapOf(
                "de" to LanguageSettings(
                    instructions = "custom",
                    instructionsProvenance = "CUSTOM",
                    instructionMode = InstructionMode.APPEND,
                ),
            ),
        )
        val merged = LinkedHashMap(existing.languages)
        merged["fr"] = LanguageSettings(translationLocaleTag = "fr")

        val roundTripped = LocalizePipeSettingsStore.parse(
            LocalizePipeSettingsStore.serialize(LocalizePipeSettings(languages = merged)),
        )

        assertEquals("custom", roundTripped.languages["de"]?.instructions)
        assertEquals("CUSTOM", roundTripped.languages["de"]?.instructionsProvenance)
        assertEquals(InstructionMode.APPEND, roundTripped.languages["de"]?.instructionMode)
        assertEquals("fr", roundTripped.languages["fr"]?.translationLocaleTag)
    }
}
