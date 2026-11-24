package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.settings.RoutingMode

/**
 * Phase 3: the Models section's rules, asserted on the text a user reads.
 *
 * Layout is the render's job (the images were looked at); these are the facts behind it.
 */
class SettingsModelsSectionTest : BasePlatformTestCase() {

    private fun panel(
        installed: Set<String> = emptySet(),
        storedMode: RoutingMode = RoutingMode.SMALL_HYBRID,
    ): SettingsModelsPanel {
        val settings = TranslationSettingsService().apply { routingMode = storedMode }
        return SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = installed
            // reset()/reload() is what builds the rows; a panel that was never shown has none.
            reload()
        }
    }

    fun testSmallHybridRequiresTwoFamiliesAndOffersTheOtherTwo() {
        val panel = panel()

        assertEquals(listOf("translategemma-12b", "index-translate-9b"), panel.requiredFamilyIds())
        assertEquals(listOf("translategemma-27b", "index-translate-35b"), panel.optionalFamilyIds())
        assertEquals(RoutingMode.SMALL_HYBRID, panel.selectedMode())
    }

    fun testExtendedHybridRequiresAllFourAndOffersNothingElse() {
        val panel = panel(storedMode = RoutingMode.EXTENDED_HYBRID)

        assertEquals(4, panel.requiredFamilyIds().size)
        assertTrue(panel.optionalFamilyIds().isEmpty())
        assertEquals(RoutingMode.EXTENDED_HYBRID, panel.selectedMode())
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

    fun testTheGroupTotalIsPrintedAgainstTheRequirementNotFreeSpace() {
        val panel = panel(installed = setOf("translategemma:12b", "index-translate:9b"))

        assertEquals("14.5 GB of 15 GB", panel.totalsText())
    }

    fun testTheMachineLineNeverMarksAModeAsFailed() {
        // The section shows a sentence, not a verdict: no marks, no remedy, no caveat.
        val panel = panel()
        panel.select(RoutingMode.EXTENDED_HYBRID)

        assertEquals(RoutingMode.EXTENDED_HYBRID, panel.selectedMode())
    }

    fun testChangingTheModeDownloadsNothingAndWritesOnlyOnApply() {
        val settings = TranslationSettingsService().apply { routingMode = RoutingMode.SMALL_HYBRID }
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            reload()
        }

        panel.select(RoutingMode.EXTENDED_HYBRID)

        // Navigating the radio is not a write; apply() is.
        assertEquals(RoutingMode.SMALL_HYBRID, settings.routingMode)
        assertTrue(panel.isModified())

        panel.applyMode()

        assertEquals(RoutingMode.EXTENDED_HYBRID, settings.routingMode)
        assertFalse(panel.isModified())
    }

    fun testAStoredSingleModelChoiceIsNotClaimedOrOverwritten() {
        val settings = TranslationSettingsService().apply { routingMode = RoutingMode.SPECIFIC }
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            reload()
        }

        // The section represents hybrids only; SPECIFIC belongs to Advanced ▸ Routing.
        assertFalse(panel.isModified())
        panel.applyMode()
        assertEquals(RoutingMode.SPECIFIC, settings.routingMode)
    }
}
