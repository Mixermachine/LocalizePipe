package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase

/**
 * Phase 3: the Models section's rules, asserted on the text a user reads.
 *
 * Extended hybrid is hidden until the heavy families are measured: the section shows the two small
 * families for Small hybrid, or the ONE family behind a stored single-model choice, and never
 * offers 27B/35B as required or optional.
 */
class SettingsModelsSectionTest : BasePlatformTestCase() {

    private fun panel(
        installed: Set<String> = emptySet(),
        storedMode: RoutingMode = RoutingMode.SMALL_HYBRID,
        selectedModel: String? = null,
    ): SettingsModelsPanel {
        val settings = TranslationSettingsService().apply {
            routingMode = storedMode
            selectedModel?.let { setOllamaModelFromUi(it) }
        }
        return SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = installed
            // reset()/reload() is what builds the rows; a panel that was never shown has none.
            reload()
        }
    }

    fun testSmallHybridRequiresTwoFamiliesAndOffersNoHeavyOnes() {
        val panel = panel()

        assertEquals(listOf("translategemma-12b", "index-translate-9b"), panel.requiredFamilyIds())
        assertEquals(emptyList<String>(), panel.optionalFamilyIds())
        assertEquals(RoutingMode.SMALL_HYBRID, panel.selectedMode())
    }

    fun testStoredExtendedResolvesToSmallBecauseExtendedIsHidden() {
        val settings = TranslationSettingsService().apply { routingMode = RoutingMode.EXTENDED_HYBRID }
        // The getter refuses the hidden mode: only Small hybrid and SPECIFIC remain.
        assertEquals(RoutingMode.SMALL_HYBRID, settings.routingMode)

        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            reload()
        }
        assertEquals(listOf("translategemma-12b", "index-translate-9b"), panel.requiredFamilyIds())
        assertEquals(emptyList<String>(), panel.optionalFamilyIds())
        assertFalse(panel.isModified())
    }

    fun testEachRowSaysItsStateInWordsAndNeverAMark() {
        val panel = panel(installed = setOf("translategemma:12b"))

        val states = panel.stateByFamily()
        assertEquals("installed", states["translategemma-12b"])
        assertEquals("not installed", states["index-translate-9b"])
        assertTrue("a row must not carry a ✅/❌ mark", states.values.none { it.contains("✅") || it.contains("❌") })
        assertEquals("Remove", panel.actionByFamily()["translategemma-12b"])
        assertEquals("Download", panel.actionByFamily()["index-translate-9b"])
    }

    fun testAnInstalledHuggingFacePullCountsAsInstalled() {
        val panel = panel(installed = setOf("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M"))

        assertEquals("installed · from Hugging Face", panel.stateByFamily()["index-translate-9b"])
    }

    fun testTheGroupTotalIsRequiredStorageOnly() {
        val panel = panel(installed = setOf("translategemma:12b", "index-translate:9b"))

        assertEquals("14.5 GB required", panel.totalsText())
    }

    fun testStoredSingleModelRequiresOnlyItsChosenFamily() {
        val settings = TranslationSettingsService().apply {
            routingMode = RoutingMode.SPECIFIC
            setOllamaModelFromUi("translategemma:27b")
        }
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            reload()
        }
        assertEquals(listOf("translategemma-27b"), panel.requiredFamilyIds())
        assertEquals(emptyList<String>(), panel.optionalFamilyIds())
        assertEquals(RoutingMode.SPECIFIC, panel.selectedMode())
        assertFalse(panel.isModified())
    }

    fun testChangingTheModeIsNotThisSectionsBusiness() {
        val settings = TranslationSettingsService().apply { routingMode = RoutingMode.SMALL_HYBRID }
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            reload()
        }
        assertFalse(panel.isModified())
        // Visit the page and apply nothing: the stored hybrid is untouched.
        assertEquals(RoutingMode.SMALL_HYBRID, settings.routingMode)
    }
}
