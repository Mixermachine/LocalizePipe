package de.aarondietz.localizepipe.ui.dialog

import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import org.junit.Assert.*
import org.junit.Test

class PerRootLanguageSettingsTest {
    private val rootA = "C:/project/android/res"
    private val rootB = "C:/project/shared/src/commonMain/composeResources"

    private val targetA = LanguageAddTarget("a", rootA, "app", ResourceKind.ANDROID_RES, listOf("cnr"))
    private val targetB = LanguageAddTarget("b", rootB, "shared", ResourceKind.COMPOSE_RESOURCES, listOf("cnr"))

    @Test fun sameLocaleInTwoRootsProducesDistinctRowsAndNeverMergesValues() {
        val binding = FolderBinding(1, "b1", "sr-Latn-ME", "values-b+sr+Latn+ME", "cnr", "op")
        val settings = mapOf(
            rootA to LocalizePipeSettings(
                languages = mapOf("cnr" to LanguageSettings(
                    translationLocaleTag = "cnr-Latn",
                    disabled = true,
                    instructions = "Root A custom",
                    instructionsProvenance = "CUSTOM",
                    instructionMode = InstructionMode.APPEND,
                )),
                folderBindings = listOf(binding),
                rootKind = ResourceKind.ANDROID_RES,
                rootRelativePath = "res",
            ),
            rootB to LocalizePipeSettings(
                languages = mapOf("cnr" to LanguageSettings(
                    translationLocaleTag = "sr-ME",
                    instructions = "Root B custom",
                    instructionsProvenance = "CUSTOM",
                    instructionMode = InstructionMode.OVERWRITE,
                )),
                rootKind = ResourceKind.COMPOSE_RESOURCES,
                rootRelativePath = "composeResources",
            ),
        )
        val rows = computePerRootLanguageSettingsRows(
            detectedLocales = setOf("cnr"),
            languageTargets = listOf(targetA, targetB),
            settingsByRoot = settings,
        )
        assertEquals(2, rows.size)
        val rowA = rows.single { it.rootResourceRootPath == rootA }
        val rowB = rows.single { it.rootResourceRootPath == rootB }
        assertEquals("cnr", rowA.internalLocaleTag)
        assertEquals("cnr", rowB.internalLocaleTag)
        assertTrue(rowA.disabled)
        assertFalse(rowB.disabled)
        assertEquals("cnr-Latn", rowA.translationLocaleTag)
        assertEquals("sr-ME", rowB.translationLocaleTag)
        assertEquals("Root A custom", rowA.instructions)
        assertEquals("Root B custom", rowB.instructions)
        assertEquals(InstructionMode.APPEND, rowA.instructionMode)
        assertEquals(InstructionMode.OVERWRITE, rowB.instructionMode)

        val saved = buildSaveDataPerRoot(
            languageTargets = listOf(targetA, targetB),
            rows = rows,
            existingSettingsByRoot = settings,
        )
        assertEquals("Root A custom", saved[rootA]?.languages?.get("cnr")?.instructions)
        assertEquals("Root B custom", saved[rootB]?.languages?.get("cnr")?.instructions)
        assertEquals("cnr-Latn", saved[rootA]?.languages?.get("cnr")?.translationLocaleTag)
        assertEquals("sr-ME", saved[rootB]?.languages?.get("cnr")?.translationLocaleTag)
        assertTrue(saved[rootA]?.languages?.get("cnr")?.disabled ?: false)
        assertFalse(saved[rootB]?.languages?.get("cnr")?.disabled ?: true)
        // Bindings are not dropped by editing/saving another row or another root.
        assertEquals(listOf(binding), saved[rootA]?.folderBindings)
    }

    @Test fun defaultOnlyRowStillPersistsOnlyViaBindingAndSurvivesSaveModel() {
        val binding = FolderBinding(1, "b1", "sr-Latn-ME", "values-b+sr+Latn+ME", "sr-ME", "op")
        val settings = mapOf(
            rootA to LocalizePipeSettings(
                languages = mapOf("sr-ME" to LanguageSettings()),
                folderBindings = listOf(binding),
                rootKind = ResourceKind.ANDROID_RES,
                rootRelativePath = "res",
            ),
        )
        val rows = computePerRootLanguageSettingsRows(setOf("sr-ME"), listOf(targetA.copy(existingLocaleTags = listOf("sr-ME"))), settings)
        assertEquals(1, rows.size)
        assertEquals("sr-ME", rows.single().internalLocaleTag)
        val saved = buildSaveDataPerRoot(listOf(targetA.copy(existingLocaleTags = listOf("sr-ME"))), rows, settings)
        assertEquals(listOf(binding), saved[rootA]?.folderBindings)
        assertEquals("sr-ME", saved[rootA]?.languages?.keys?.single())
    }
    @Test fun explicitRebindReplacesStaleIdentityBindingAndRemovePreservesRows() {
        val scopeKey = "ANDROID_RES:res"
        val stale = FolderBinding(1, "old", "sr-Latn-ME", "values-cnr", "cnr", "old")
        val other = FolderBinding(1, "other", "fr", "values-fr", "fr", "other")
        val rebound = explicitRebindFolderBindings(
            existingBindings = listOf(stale, other),
            languages = mapOf("cnr" to LanguageSettings(), "fr" to LanguageSettings()),
            kind = ResourceKind.ANDROID_RES,
            profileId = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
            preservedTag = "cnr",
            qualifier = "values-b+sr+Latn+ME",
            platformTag = "sr-Latn-ME",
            scopeKey = scopeKey,
        )
        assertEquals(2, rebound.size)
        assertTrue(rebound.any { it.localeTag == "fr" && it.id == "other" })
        val newBinding = rebound.single { it.localeTag == "cnr" }
        assertEquals("values-b+sr+Latn+ME", newBinding.qualifier)
        assertEquals("explicit-rebind", newBinding.originOperationId)
        assertFalse(rebound.any { it.qualifier == "values-cnr" })

        val removed = explicitRemoveFolderBindings(rebound, "cnr", null)
        assertEquals(listOf(other), removed)
        // Removing only one stale qualifier leaves unrelated and sibling bindings intact.
        val removedByQualifier = explicitRemoveFolderBindings(rebound, "unknown", "values-b+sr+Latn+ME")
        assertEquals(listOf(other), removedByQualifier)
    }

    @Test fun explicitRebindRefusesConflictingQualifierOrMultipleGroupRows() {
        val existing = listOf(FolderBinding(1, "x", "fr", "values-fr", "fr", "op"))
        var failed = false
        try {
            explicitRebindFolderBindings(
                existingBindings = existing,
                languages = emptyMap(),
                kind = ResourceKind.ANDROID_RES,
                profileId = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
                preservedTag = "cnr",
                qualifier = "values-fr",
                platformTag = "fr",
                scopeKey = "ANDROID_RES:res",
            )
        } catch (e: IllegalStateException) { failed = true }
        assertTrue("must refuse binding folder already owned by another identity", failed)

        failed = false
        try {
            explicitRebindFolderBindings(
                existingBindings = emptyList(),
                languages = mapOf("cnr" to LanguageSettings(), "sr-ME" to LanguageSettings()),
                kind = ResourceKind.ANDROID_RES,
                profileId = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
                preservedTag = "cnr",
                qualifier = "values-b+sr+Latn+ME",
                platformTag = "sr-Latn-ME",
                scopeKey = "ANDROID_RES:res",
            )
        } catch (e: IllegalStateException) { failed = true }
        assertTrue("must refuse ambiguous group rows", failed)
    }

    @Test fun explicitRebindRefusesCrossGroupIdentityAndExactArbitraryMisMap() {
        var failed = false
        try {
            explicitRebindFolderBindings(
                existingBindings = emptyList(),
                languages = mapOf("fr" to LanguageSettings()),
                kind = ResourceKind.ANDROID_RES,
                profileId = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
                preservedTag = "fr",
                qualifier = "values-de",
                platformTag = "de",
                scopeKey = "ANDROID_RES:res",
            )
        } catch (e: IllegalStateException) { failed = true }
        assertTrue("cross-group identity must be refused", failed)
        // Exact arbitrary b+lang+region alternates are valid repair targets for their own
        // preserved identity, while a cross-identity mapping to the same qualifier stays refused.
        val arbitrary = explicitRebindFolderBindings(
            existingBindings = emptyList(),
            languages = mapOf("aa-ET" to LanguageSettings()),
            kind = ResourceKind.ANDROID_RES,
            profileId = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
            preservedTag = "aa-ET",
            qualifier = "values-b+aa+ET",
            platformTag = "aa-ET",
            scopeKey = "ANDROID_RES:res",
        )
        assertEquals(1, arbitrary.size)
        assertEquals("aa-ET", arbitrary.single().localeTag)
        assertEquals("values-b+aa+ET", arbitrary.single().qualifier)
        failed = false
        try {
            explicitRebindFolderBindings(
                existingBindings = emptyList(),
                languages = mapOf("aa-ET" to LanguageSettings()),
                kind = ResourceKind.ANDROID_RES,
                profileId = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
                preservedTag = "de",
                qualifier = "values-b+aa+ET",
                platformTag = "aa-ET",
                scopeKey = "ANDROID_RES:res",
            )
        } catch (e: IllegalStateException) { failed = true }
        assertTrue("cross-identity mapping to arbitrary alternate must be refused", failed)
    }
}
