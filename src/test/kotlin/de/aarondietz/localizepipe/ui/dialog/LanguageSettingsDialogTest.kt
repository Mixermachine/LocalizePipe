package de.aarondietz.localizepipe.ui.dialog

import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.generated.SteeringGenerated
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import org.junit.Assert.*
import org.junit.Test

class LanguageSettingsDialogTest {

    private val root1 = "C:/project/android/res"
    private val root2 = "C:/project/kmp/composeResources"

    private val target1 = LanguageAddTarget(
        id = "root1",
        resourceRootPath = root1,
        moduleName = "app",
        originKind = ResourceKind.ANDROID_RES,
        existingLocaleTags = listOf("de", "fr"),
    )

    private val target2 = LanguageAddTarget(
        id = "root2",
        resourceRootPath = root2,
        moduleName = "shared",
        originKind = ResourceKind.COMPOSE_RESOURCES,
        existingLocaleTags = listOf("de", "sr"),
    )

    @Test
    fun mergesDetectedLocalesWithSettings() {
        val detectedLocales = setOf("de", "fr")
        val settingsByRoot = mapOf(
            root1 to LocalizePipeSettings(
                languages = mapOf(
                    "de" to LanguageSettings(instructions = "Use informal"),
                    "ja" to LanguageSettings(disabled = true), // Settings-only locale
                ),
            ),
        )

        val rows = computeLanguageSettingsRows(
            detectedLocales = detectedLocales,
            languageTargets = listOf(target1),
            settingsByRoot = settingsByRoot,
        )

        assertEquals(3, rows.size)
        val localeTags = rows.map { it.localeTag }
        assertEquals(listOf("de", "fr", "ja"), localeTags)

        val deRow = rows.first { it.localeTag == "de" }
        assertEquals("Use informal", deRow.instructions)
        assertEquals(InstructionMode.OVERWRITE, deRow.instructionMode)
        assertFalse(deRow.disabled)

        val frRow = rows.first { it.localeTag == "fr" }
        assertNull(frRow.instructions)
        assertEquals(InstructionMode.APPEND, frRow.instructionMode)

        val jaRow = rows.first { it.localeTag == "ja" }
        assertTrue(jaRow.disabled)
        assertEquals(InstructionMode.APPEND, jaRow.instructionMode)
    }

    @Test
    fun buildsSaveDataPerRoot() {
        val rows = listOf(
            LanguageSettingsRow(
                localeTag = "de",
                displayName = "de (German)",
                disabled = false,
                translationLocaleTag = "de-DE",
                instructions = "Formal",
                presentInRoots = setOf(root1, root2),
            ),
            LanguageSettingsRow(
                localeTag = "fr",
                displayName = "fr (French)",
                disabled = true,
                translationLocaleTag = null,
                instructions = null,
                presentInRoots = setOf(root1),
            ),
            LanguageSettingsRow(
                localeTag = "sr",
                displayName = "sr (Serbian)",
                disabled = false,
                translationLocaleTag = "sr-Cyrl",
                instructions = null,
                presentInRoots = setOf(root2),
            ),
        )

        val saveData = buildSaveDataPerRoot(
            languageTargets = listOf(target1, target2),
            rows = rows,
        )

        val root1Settings = saveData[root1]
        val root2Settings = saveData[root2]

        assertEquals(2, root1Settings?.languages?.size)
        assertEquals(2, root2Settings?.languages?.size)

        assertEquals("de-DE", root1Settings?.languages?.get("de")?.translationLocaleTag)
        assertEquals("Formal", root1Settings?.languages?.get("de")?.instructions)
        assertEquals(InstructionMode.APPEND, root1Settings?.languages?.get("de")?.instructionMode)
        assertTrue(root1Settings?.languages?.get("fr")?.disabled == true)
        assertNull(root1Settings?.languages?.get("fr")?.instructions)
        assertEquals(InstructionMode.OVERWRITE, root1Settings?.languages?.get("fr")?.instructionMode)
        assertNull(root1Settings?.languages?.get("sr"))

        assertEquals("de-DE", root2Settings?.languages?.get("de")?.translationLocaleTag)
        assertEquals(InstructionMode.APPEND, root2Settings?.languages?.get("de")?.instructionMode)
        assertEquals("sr-Cyrl", root2Settings?.languages?.get("sr")?.translationLocaleTag)
        assertNull(root2Settings?.languages?.get("fr"))
    }

    @Test
    fun preservesExistingSettingsForUnchangedLocales() {
        val rows = listOf(
            LanguageSettingsRow(
                localeTag = "de",
                displayName = "de (German)",
                disabled = false,
                translationLocaleTag = "de-CH",
                instructions = "Swiss German",
                presentInRoots = setOf(root1),
            ),
            LanguageSettingsRow(
                localeTag = "fr",
                displayName = "fr (French)",
                disabled = true,
                translationLocaleTag = null,
                instructions = "Formal",
                presentInRoots = setOf(root1),
            ),
        )

        val saveData = buildSaveDataPerRoot(
            languageTargets = listOf(target1),
            rows = rows,
        )

        val settings = saveData[root1]
        assertEquals("de-CH", settings?.languages?.get("de")?.translationLocaleTag)
        assertEquals("Swiss German", settings?.languages?.get("de")?.instructions)
        assertTrue(settings?.languages?.get("fr")?.disabled == true)
        assertEquals("Formal", settings?.languages?.get("fr")?.instructions)
    }

    @Test
    fun winningInstructionsCarryTheirOwnModeAndProvenanceAtomically() {
        val conflicting = mapOf(
            root1 to LocalizePipeSettings(
                languages = mapOf(
                    "de" to LanguageSettings(
                        instructions = "Root one instructions",
                        instructionsProvenance = "SUPPLIED@dsv-one",
                        instructionMode = InstructionMode.APPEND,
                    ),
                ),
            ),
            root2 to LocalizePipeSettings(
                languages = mapOf(
                    "de" to LanguageSettings(
                        instructions = "Root two instructions",
                        instructionsProvenance = "CUSTOM",
                        instructionMode = InstructionMode.OVERWRITE,
                    ),
                ),
            ),
        )
        val rows = computeLanguageSettingsRows(
            detectedLocales = setOf("de"),
            languageTargets = listOf(target1, target2),
            settingsByRoot = conflicting,
        )
        val de = rows.single { it.localeTag == "de" }
        assertEquals("Root two instructions", de.instructions)
        assertEquals("CUSTOM", de.instructionsProvenance)
        assertEquals(InstructionMode.OVERWRITE, de.instructionMode)

        val instructionlessSecondRoot = mapOf(
            root1 to LocalizePipeSettings(
                languages = mapOf(
                    "de" to LanguageSettings(
                        instructions = "Root one instructions",
                        instructionsProvenance = "SUPPLIED@dsv-one",
                        instructionMode = InstructionMode.APPEND,
                    ),
                ),
            ),
            root2 to LocalizePipeSettings(
                languages = mapOf("de" to LanguageSettings(disabled = true, instructionMode = InstructionMode.APPEND)),
            ),
        )
        val kept = computeLanguageSettingsRows(
            detectedLocales = setOf("de"),
            languageTargets = listOf(target1, target2),
            settingsByRoot = instructionlessSecondRoot,
        ).single { it.localeTag == "de" }
        assertTrue("disabled state still merges", kept.disabled)
        assertEquals("Root one instructions", kept.instructions)
        assertEquals("SUPPLIED@dsv-one", kept.instructionsProvenance)
        assertEquals("instructionless root must not reset the mode", InstructionMode.APPEND, kept.instructionMode)
    }

    @Test
    fun blankRowsDoNotPersistModeOrProvenance() {
        val rows = listOf(
            LanguageSettingsRow(
                localeTag = "fr",
                displayName = "fr (French)",
                disabled = false,
                instructions = "   ",
                instructionsProvenance = "CUSTOM",
                instructionMode = InstructionMode.APPEND,
                presentInRoots = setOf(root1),
            ),
        )
        val saved = buildSaveDataPerRoot(listOf(target1), rows)[root1]?.languages?.get("fr")
        assertNotNull(saved)
        assertNull(saved?.instructions)
        assertNull(saved?.instructionsProvenance)
        assertEquals(InstructionMode.OVERWRITE, saved?.instructionMode)
    }

    @Test
    fun rowModeCellIsBlankWithoutInstructions() {
        val blank = LanguageSettingsRow(localeTag = "de", displayName = "de", instructionMode = InstructionMode.OVERWRITE)
        assertEquals("", blank.modeCellText)
        assertEquals(InstructionMode.APPEND, blank.displayInstructionMode)

        val append = LanguageSettingsRow(localeTag = "de", displayName = "de", instructions = "x", instructionMode = InstructionMode.APPEND)
        assertEquals("Append", append.modeCellText)
        assertEquals(InstructionMode.APPEND, append.displayInstructionMode)

        val overwrite = LanguageSettingsRow(localeTag = "de", displayName = "de", instructions = "x", instructionMode = InstructionMode.OVERWRITE)
        assertEquals("Overwrite", overwrite.modeCellText)
        assertEquals(InstructionMode.OVERWRITE, overwrite.displayInstructionMode)
    }

    @Test
    fun recommendationInitialSettingsCarryOverwriteAndProvenance() {
        val ar = initialSettingsForRecommendation("ar")
        assertNotNull(ar)
        assertEquals(SteeringGenerated.directive("ar"), ar?.instructions)
        assertEquals(InstructionMode.OVERWRITE, ar?.instructionMode)
        assertEquals("SUPPLIED@${SteeringGenerated.DATASET_VERSION}", ar?.instructionsProvenance)

        val cnr = initialSettingsForRecommendation("cnr")
        assertNotNull(cnr)
        assertEquals("cnr-Latn", cnr?.translationLocaleTag)
        assertNull(cnr?.instructions)
        assertNull(cnr?.instructionsProvenance)
        assertEquals(InstructionMode.OVERWRITE, cnr?.instructionMode)

        assertNull(initialSettingsForRecommendation("aa"))
    }

    @Test
    fun handlesNewLanguageWithInitialSettings() {
        val detectedLocales = setOf("de", "fr")
        val settingsByRoot = mapOf(
            root1 to LocalizePipeSettings(
                languages = mapOf(
                    "cnr" to LanguageSettings(translationLocaleTag = "cnr-Latn"),
                ),
            ),
        )

        val rows = computeLanguageSettingsRows(
            detectedLocales = detectedLocales,
            languageTargets = listOf(target1),
            settingsByRoot = settingsByRoot,
            extraLocaleTags = setOf("cnr"),
        )

        val cnrRow = rows.firstOrNull { it.localeTag == "cnr" }
        assertNotNull(cnrRow)
        assertEquals("cnr-Latn", cnrRow?.translationLocaleTag)
        assertEquals("cnr (Montenegrin)", cnrRow?.displayName)
    }
}
