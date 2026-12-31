package de.aarondietz.localizepipe.apply

import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import org.junit.Assert.*
import org.junit.Test

class TranslationApplierFormattingTest {
    @Test
    fun insertsRealNewlineAndKeepsClosingTagOnSeparateLine() {
        val input = "<resources>\n</resources>\n"
        val updated = TranslationApplier.upsertStringText(
            currentText = input,
            key = "settings_title",
            translatedText = "Einstellungen",
        )

        assertTrue(updated.contains("<string name=\"settings_title\">Einstellungen</string>\n</resources>"))
        assertFalse(updated.contains("\\n</resources>"))
    }

    @Test
    fun insertsNewlineBeforeClosingTagWhenMissing() {
        val input = "<resources><string name=\"a\">A</string></resources>"
        val updated = TranslationApplier.upsertStringText(
            currentText = input,
            key = "b",
            translatedText = "B",
        )

        assertTrue(updated.contains("</string>\n    <string name=\"b\">B</string>\n</resources>"))
        assertFalse(updated.contains("\\n"))
    }

    @Test
    fun normalizeForWriteEscapesAndroidApostrophe() {
        val normalized = TranslationApplier.normalizeForWrite(
            translatedText = "Position de l'image NFC",
            kind = ResourceKind.ANDROID_RES,
        )

        assertEquals("Position de l\\'image NFC", normalized)
    }

    @Test
    fun normalizeForWriteKeepsComposeApostropheLiteral() {
        val normalized = TranslationApplier.normalizeForWrite(
            translatedText = "Position de l'image NFC",
            kind = ResourceKind.COMPOSE_RESOURCES,
        )

        assertEquals("Position de l'image NFC", normalized)
    }

    @Test
    fun upsertStringTextReplacesExistingEntry() {
        val input = """
            <resources>
                <string name="ppos_option_nfc_position">old</string>
            </resources>
            
        """.trimIndent()
        val updated = TranslationApplier.upsertStringText(
            currentText = input,
            key = "ppos_option_nfc_position",
            translatedText = "Position de l\\'image NFC",
        )

        assertTrue(
            Regex("""<string name="ppos_option_nfc_position">Position de l\\'image NFC</string>""")
                .containsMatchIn(updated),
        )
        assertFalse(updated.contains(">old</string>"))
    }

    @Test
    fun upsertStringTextKeepsLiteralQuotesAndApostrophesInTextNode() {
        val updated = TranslationApplier.upsertStringText(
            currentText = "<resources>\n</resources>\n",
            key = "delete_student_confirm",
            translatedText = "Supprimer \"%1\$s\" ? L\\'etudiant",
        )

        assertTrue(updated.contains("<string name=\"delete_student_confirm\">Supprimer \"%1\$s\" ? L\\'etudiant</string>"))
        assertFalse(updated.contains("&quot;"))
        assertFalse(updated.contains("&apos;"))
        assertFalse(updated.contains("&#39;"))
    }

    @Test
    fun normalizeForWriteStripsInvalidXmlControlChars() {
        val normalized = TranslationApplier.normalizeForWrite(
            translatedText = "Bon\u0000jour\u0007 !",
            kind = ResourceKind.COMPOSE_RESOURCES,
        )

        assertEquals("Bonjour !", normalized)
    }

    @Test
    fun removeStringTextDeletesExistingStringEntry() {
        val input = """
            <resources>
                <string name="delete_me">Bonjour</string>
                <string name="keep_me">Salut</string>
            </resources>
        """.trimIndent()

        val (updated, deleted) = TranslationApplier.removeStringText(
            currentText = input,
            key = "delete_me",
        )

        assertTrue(deleted)
        assertFalse(updated.contains("name=\"delete_me\""))
        assertTrue(updated.contains("name=\"keep_me\""))
    }

    @Test
    fun removeStringTextReturnsUnchangedWhenMissing() {
        val input = "<resources>\n    <string name=\"keep_me\">Salut</string>\n</resources>\n"

        val (updated, deleted) = TranslationApplier.removeStringText(
            currentText = input,
            key = "missing_key",
        )

        assertFalse(deleted)
        assertEquals(input, updated)
    }

    @Test
    fun normalizeForWriteConvertsNbspVariantsToRegularSpaces() {
        val normalized = TranslationApplier.normalizeForWrite(
            translatedText = "Supprimer \"%1\$s\"\u00A0? Total\u202F: %1\$d\u2007Mo",
            kind = ResourceKind.COMPOSE_RESOURCES,
        )

        assertEquals("Supprimer \"%1\$s\" ? Total : %1\$d Mo", normalized)
    }

    @Test
    fun normalizeForWriteConvertsNewlinesToAndroidEscapeSequence() {
        val input = "Line 1\n\nLine 2"
        val normalized = TranslationApplier.normalizeForWrite(
            translatedText = input,
            kind = ResourceKind.ANDROID_RES,
        )

        assertEquals("Line 1\\n\\nLine 2", normalized)
    }

    @Test
    fun mergeInitialLanguageSettingsPreservesExistingSettingsNonDestructively() {
        val existing = de.aarondietz.localizepipe.scan.LocalizePipeSettings(
            languages = mapOf(
                "cnr" to de.aarondietz.localizepipe.scan.LanguageSettings(
                    translationLocaleTag = "old-tag",
                    disabled = true,
                    instructions = "Existing instructions",
                ),
            ),
        )

        val initial = de.aarondietz.localizepipe.scan.LanguageSettings(
            translationLocaleTag = "cnr-Latn",
            disabled = false,
            instructions = null,
        )

        val merged = TranslationApplier.mergeInitialLanguageSettings(existing, "cnr", initial)
        val cnrSettings = merged.languages["cnr"]
        assertNotNull(cnrSettings)
        assertEquals("cnr-Latn", cnrSettings?.translationLocaleTag)
        assertTrue("Disabled state should remain true when previously disabled", cnrSettings?.disabled == true)
        assertEquals("Existing instructions", cnrSettings?.instructions)
    }

    @Test
    fun mergeInitialInstructionsCarryTheirOwnProvenanceAndMode() {
        val existing = LocalizePipeSettings(
            languages = mapOf(
                "cnr" to LanguageSettings(
                    translationLocaleTag = "old-tag",
                    disabled = true,
                    instructions = "Existing instructions",
                    instructionsProvenance = "SUPPLIED@dsv-old",
                    instructionMode = InstructionMode.APPEND,
                ),
            ),
        )
        val initial = LanguageSettings(
            translationLocaleTag = "cnr-Latn",
            instructions = "New instructions",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.OVERWRITE,
        )

        val merged = TranslationApplier.mergeInitialLanguageSettings(existing, "cnr", initial)
        val cnr = merged.languages["cnr"]
        assertEquals("cnr-Latn", cnr?.translationLocaleTag)
        assertTrue(cnr?.disabled == true)
        assertEquals("New instructions", cnr?.instructions)
        assertEquals("CUSTOM", cnr?.instructionsProvenance)
        assertEquals(InstructionMode.OVERWRITE, cnr?.instructionMode)
    }

    @Test
    fun blankInitialInstructionsLeaveExistingInstructionsProvenanceAndModeUntouched() {
        val existing = LocalizePipeSettings(
            languages = mapOf(
                "cnr" to LanguageSettings(
                    disabled = true,
                    instructions = "Existing instructions",
                    instructionsProvenance = "SUPPLIED@dsv-old",
                    instructionMode = InstructionMode.APPEND,
                ),
            ),
        )
        val initial = LanguageSettings(
            translationLocaleTag = "cnr-Latn",
            instructions = "   ",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.OVERWRITE,
        )

        val merged = TranslationApplier.mergeInitialLanguageSettings(existing, "cnr", initial)
        val cnr = merged.languages["cnr"]
        assertEquals("cnr-Latn", cnr?.translationLocaleTag)
        assertEquals("Existing instructions", cnr?.instructions)
        assertEquals("SUPPLIED@dsv-old", cnr?.instructionsProvenance)
        assertEquals(InstructionMode.APPEND, cnr?.instructionMode)
    }

    @Test
    fun mergeInitialLanguageSettingsCreatesNewEntryWhenNotPresent() {
        val existing = de.aarondietz.localizepipe.scan.LocalizePipeSettings()
        val initial = de.aarondietz.localizepipe.scan.LanguageSettings(
            translationLocaleTag = "cnr-Latn",
        )

        val merged = TranslationApplier.mergeInitialLanguageSettings(existing, "cnr", initial)
        assertEquals("cnr-Latn", merged.languages["cnr"]?.translationLocaleTag)
    }

    @Test
    fun newEntryWithInstructionsPreservesModeAndProvenance() {
        val existing = LocalizePipeSettings()
        val initial = LanguageSettings(
            translationLocaleTag = "cnr-Latn",
            instructions = "Custom text",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.APPEND,
        )

        val merged = TranslationApplier.mergeInitialLanguageSettings(existing, "cnr", initial)
        assertEquals("Custom text", merged.languages["cnr"]?.instructions)
        assertEquals("CUSTOM", merged.languages["cnr"]?.instructionsProvenance)
        assertEquals(InstructionMode.APPEND, merged.languages["cnr"]?.instructionMode)
    }

    @Test
    fun newEntryWithBlankInstructionsStoresNoProvenanceOrInstructions() {
        val existing = LocalizePipeSettings()
        val initial = LanguageSettings(
            instructions = "   ",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.APPEND,
        )

        val merged = TranslationApplier.mergeInitialLanguageSettings(existing, "cnr", initial)
        assertNull(merged.languages["cnr"]?.instructions)
        assertNull(merged.languages["cnr"]?.instructionsProvenance)
    }

}
