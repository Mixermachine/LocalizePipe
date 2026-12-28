package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.apply.SourceOrderSyncResult
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import java.awt.Component
import java.awt.Container
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JComponent

class SourceOrderSyncSettingsTest : BasePlatformTestCase() {
    private lateinit var settings: TranslationSettingsService
    private lateinit var configurable: LocalizePipeSettingsConfigurable
    private lateinit var component: JComponent

    private fun setUpConfigurable(initial: (TranslationSettingsService) -> Unit = {}) {
        settings = TranslationSettingsService().also(initial)
        configurable = LocalizePipeSettingsConfigurable(project).apply {
            settingsOverride = settings
            ollamaProcessOverride = FakeOllamaProcessControl()
            scanSettingsOverride = ProjectScanSettingsService()
            installedModelsPreview = emptySet()
        }
        component = configurable.createComponent()
        configurable.reset()
    }

    private fun find(container: Container, name: String): Component? {
        for (child in container.components) {
            if (child.name == name) return child
            if (child is Container) find(child, name)?.let { return it }
        }
        return null
    }

    private fun checkbox(): JCheckBox = find(component, "sourceOrderSyncCheckBox") as? JCheckBox
        ?: error("source-order checkbox missing")

    private fun button(): JButton = find(component, "syncTranslationOrderButton") as? JButton
        ?: error("sync translation order button missing")

    private fun flushEdtCompletion() {
        if (!javax.swing.SwingUtilities.isEventDispatchThread()) {
            javax.swing.SwingUtilities.invokeAndWait {}
        }
    }

    fun testDefaultsRenderCheckboxAndButtonBesideEachOtherWithButtonEnabled() {
        setUpConfigurable()
        assertFalse("source-order setting must default off", checkbox().isSelected)
        assertTrue(checkbox().isEnabled)
        assertTrue(button().isEnabled)
        assertSame("button must sit beside the option in the same row", checkbox().parent, button().parent)
        assertEquals("Keep translated XML in source order", checkbox().text)
        assertEquals("Sync all translation files now", button().text)
        assertFalse(configurable.isModified())
    }

    fun testCheckingMarksModifiedApplyPersistsAndResetReflectsStoredValue() {
        setUpConfigurable()
        checkbox().doClick()
        assertTrue(configurable.isModified())
        configurable.apply()
        assertTrue(settings.sourceOrderSyncEnabled())
        assertFalse(configurable.isModified())

        settings.setSourceOrderSyncEnabledFromUi(false)
        configurable.reset()
        assertFalse(checkbox().isSelected)
        assertFalse(configurable.isModified())

        settings.setSourceOrderSyncEnabledFromUi(true)
        configurable.reset()
        assertTrue(checkbox().isSelected)
    }

    fun testServiceSettingRoundTripsThroughUiApiAndStateLoad() {
        val service = TranslationSettingsService()
        assertFalse(service.sourceOrderSyncEnabled())
        service.setSourceOrderSyncEnabledFromUi(true)
        assertTrue(service.sourceOrderSyncEnabled())
        val reloaded = TranslationSettingsService().apply { loadState(service.state) }
        assertTrue(reloaded.sourceOrderSyncEnabled())
    }

    fun testButtonInvokesRunnerWhileSettingOffDisablesDuringRunAndPresentsSummary() {
        setUpConfigurable()
        assertFalse(checkbox().isSelected)
        var observedButtonDisabledDuringRun = false
        var presented: SourceOrderSyncResult? = null
        configurable.sourceOrderSyncRunnerOverride = { _, _ ->
            observedButtonDisabledDuringRun = !button().isEnabled
            SourceOrderSyncResult(
                processedFiles = 3,
                updatedFiles = 2,
                unchangedFiles = 1,
                skippedFiles = 0,
                errors = emptyList(),
            )
        }
        configurable.sourceOrderSummaryPresenter = { presented = it }

        button().doClick()
        flushEdtCompletion()

        assertTrue("button must be disabled while the background sync runs", observedButtonDisabledDuringRun)
        assertTrue("button must be re-enabled after completion", button().isEnabled)
        assertNotNull("summary presenter must receive the result without a modal dialog", presented)
        val result = presented
        assertNotNull(result)
        assertEquals(3, result!!.processedFiles)
        assertEquals(2, result.updatedFiles)
        assertEquals(1, result.unchangedFiles)
        assertEquals(0, result.skippedFiles)
        assertFalse("one-shot sync must not toggle the setting", checkbox().isSelected)
        assertFalse(settings.sourceOrderSyncEnabled())
        assertFalse(configurable.isModified())
    }

    fun testRunnerFailureReEnablesButtonAndPresentsErrorSummary() {
        setUpConfigurable()
        var presented: SourceOrderSyncResult? = null
        configurable.sourceOrderSyncRunnerOverride = { _, _ -> throw IllegalStateException("sync exploded") }
        configurable.sourceOrderSummaryPresenter = { presented = it }

        button().doClick()
        flushEdtCompletion()

        assertTrue(button().isEnabled)
        assertNotNull(presented)
        assertTrue(presented!!.errors.single().contains("sync exploded"))
    }
}
