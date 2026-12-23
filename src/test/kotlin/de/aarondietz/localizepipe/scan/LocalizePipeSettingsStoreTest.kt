package de.aarondietz.localizepipe.scan

import org.junit.Assert.*
import org.junit.Test

class LocalizePipeSettingsStoreTest {

    @Test
    fun parsesEmptyOrMissingJson() {
        val emptySettings = LocalizePipeSettingsStore.parse("")
        assertTrue(emptySettings.languages.isEmpty())

        val emptyObjectSettings = LocalizePipeSettingsStore.parse("{}")
        assertTrue(emptyObjectSettings.languages.isEmpty())
    }

    @Test
    fun parsesLanguageSettings() {
        val rawJson = """
            {
              "description_of_file": "Test header",
              "languages": {
                "sr": {
                  "translationLocaleTag": "sr-Cyrl",
                  "disabled": false,
                  "instructions": "Use formal register."
                },
                "fr": {
                  "disabled": true
                },
                "ja": {
                  "instructions": "Use polite form."
                }
              }
            }
        """.trimIndent()

        val settings = LocalizePipeSettingsStore.parse(rawJson)
        assertEquals(3, settings.languages.size)

        val sr = LocalizePipeSettingsStore.languageSettingsFor(settings, "sr")
        assertEquals("sr-Cyrl", sr?.translationLocaleTag)
        assertFalse(sr?.disabled ?: true)
        assertEquals("Use formal register.", sr?.instructions)

        val fr = LocalizePipeSettingsStore.languageSettingsFor(settings, "fr")
        assertNull(fr?.translationLocaleTag)
        assertTrue(fr?.disabled ?: false)
        assertNull(fr?.instructions)

        val ja = LocalizePipeSettingsStore.languageSettingsFor(settings, "ja")
        assertNull(ja?.translationLocaleTag)
        assertFalse(ja?.disabled ?: true)
        assertEquals("Use polite form.", ja?.instructions)
    }

    @Test
    fun serializesRoundTrip() {
        val initial = LocalizePipeSettings(
            languages = mapOf(
                "sr" to LanguageSettings(translationLocaleTag = "sr-Cyrl", instructions = "Use formal register."),
                "fr" to LanguageSettings(disabled = true),
            ),
        )

        val serialized = LocalizePipeSettingsStore.serialize(initial)
        val parsed = LocalizePipeSettingsStore.parse(serialized)

        assertEquals(initial, parsed)
    }

    @Test
    fun settingsFilePathMatchesSourceHashesConvention() {
        val androidPath = LocalizePipeSettingsStore.settingsFilePath("C:/repo/app/src/main/res")
        assertEquals("C:/repo/app/src/main/localizepipe-settings.json", androidPath)

        val kmpPath = LocalizePipeSettingsStore.settingsFilePath("C:/repo/shared/src/commonMain/composeResources")
        assertEquals("C:/repo/shared/src/commonMain/localizepipe-settings.json", kmpPath)
    }

    @Test
    fun ignoresUnknownFieldsForForwardCompatibility() {
        val rawJson = """
            {
              "description_of_file": "Test header",
              "future_global_feature": true,
              "languages": {
                "sr": {
                  "translationLocaleTag": "sr-Cyrl",
                  "future_language_feature": "abc"
                }
              }
            }
        """.trimIndent()

        val settings = LocalizePipeSettingsStore.parse(rawJson)
        val sr = LocalizePipeSettingsStore.languageSettingsFor(settings, "sr")
        assertEquals("sr-Cyrl", sr?.translationLocaleTag)
    }

    @Test
    fun parsesInstructionModesAndLegacyExplicitInstructions() {
        val rawJson = """
            {
              "languages": {
                "ar": { "instructions": "Use concise Arabic.", "instructionMode": "append" },
                "be": { "instructions": "Use concise Belarusian.", "instructionMode": "overwrite" },
                "fr": { "instructions": "Legacy replacement." },
                "de": { "disabled": true, "instructionMode": "append" }
              }
            }
        """.trimIndent()

        val settings = LocalizePipeSettingsStore.parse(rawJson)
        assertEquals(InstructionMode.APPEND, settings.languages["ar"]?.instructionMode)
        assertEquals(InstructionMode.OVERWRITE, settings.languages["be"]?.instructionMode)
        assertEquals("Legacy replacement.", settings.languages["fr"]?.instructions)
        assertEquals(InstructionMode.OVERWRITE, settings.languages["fr"]?.instructionMode)
        assertNull(settings.languages["de"]?.instructions)
        // Mode is ignored/canonicalized when no instructions exist: a disabled-only entry is not
        // an overwrite or append choice.
        assertEquals(InstructionMode.OVERWRITE, settings.languages["de"]?.instructionMode)
    }

    @Test
    fun invalidInstructionModeFallsBackToOverwriteWhenInstructionsExist() {
        val rawJson = """
            {
              "languages": {
                "ar": { "instructions": "Use concise Arabic.", "instructionMode": "bogus" }
              }
            }
        """.trimIndent()
        val settings = LocalizePipeSettingsStore.parse(rawJson)
        assertEquals(InstructionMode.OVERWRITE, settings.languages["ar"]?.instructionMode)
    }

    @Test
    fun serializesInstructionModeOnlyWithInstructions() {
        val append = LanguageSettings(
            instructions = "  Use concise Arabic.  ",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.APPEND,
        )
        val overwrite = LanguageSettings(instructions = "Use concise Belarusian.")
        val noInstructions = LanguageSettings(disabled = true, instructionMode = InstructionMode.APPEND)
        val blankInstructions = LanguageSettings(instructions = "   ", instructionMode = InstructionMode.APPEND)
        val json = LocalizePipeSettingsStore.serialize(
            LocalizePipeSettings(
                languages = mapOf("ar" to append, "be" to overwrite, "de" to noInstructions, "fr" to blankInstructions),
            ),
        )

        assertTrue(json, json.contains("\"instructionMode\": \"append\""))
        assertTrue(json, json.contains("\"instructionMode\": \"overwrite\""))
        assertTrue(json, json.contains("\"instructions\": \"Use concise Arabic.\""))
        assertFalse(
            "disabled-only entry must not serialize a mode: $json",
            Regex("\"de\"\\s*:\\s*\\{[^}]*instructionMode").containsMatchIn(json),
        )
        assertFalse("blank instructions must not survive: $json", json.contains("\"fr\""))

        val roundTripped = LocalizePipeSettingsStore.parse(json)
        assertEquals(append.copy(instructions = "Use concise Arabic."), roundTripped.languages["ar"])
        assertEquals(overwrite, roundTripped.languages["be"])
        assertNull(roundTripped.languages["de"]?.instructionMode?.takeIf { it != InstructionMode.OVERWRITE })
        assertNull(roundTripped.languages["fr"])
    }

    @Test
    fun legacyLoadSaveLoadKeepsOverwrite() {
        val rawJson = """
            {
              "languages": {
                "ar": { "instructions": "Legacy explicit instruction." }
              }
            }
        """.trimIndent()
        val first = LocalizePipeSettingsStore.parse(rawJson)
        val rewritten = LocalizePipeSettingsStore.serialize(first)
        assertTrue(rewritten, rewritten.contains("\"instructionMode\": \"overwrite\""))
        val second = LocalizePipeSettingsStore.parse(rewritten)
        assertEquals("Legacy explicit instruction.", second.languages["ar"]?.instructions)
        assertEquals(InstructionMode.OVERWRITE, second.languages["ar"]?.instructionMode)
    }

    @Test
    fun serializesOmittingDefaultEntries() {
        val settings = LocalizePipeSettings(
            languages = mapOf(
                "de" to LanguageSettings(), // All default (null, false, null)
                "fr" to LanguageSettings(disabled = true),
            ),
        )

        val serialized = LocalizePipeSettingsStore.serialize(settings)
        val parsed = LocalizePipeSettingsStore.parse(serialized)

        assertNull(LocalizePipeSettingsStore.languageSettingsFor(parsed, "de"))
        assertEquals(true, LocalizePipeSettingsStore.languageSettingsFor(parsed, "fr")?.disabled)
    }
}
