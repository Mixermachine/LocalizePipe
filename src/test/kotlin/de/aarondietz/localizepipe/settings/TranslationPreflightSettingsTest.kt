package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import java.awt.Component
import java.awt.Container
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JComponent

class TranslationPreflightSettingsTest : BasePlatformTestCase() {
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

    private fun checkBox(name: String): JCheckBox = find(component, name) as? JCheckBox
        ?: error("missing checkbox $name")

    private fun button(name: String): JButton = find(component, name) as? JButton
        ?: error("missing button $name")

    fun testDefaultsOffAndWiredIntoResetApplyIsModified() {
        setUpConfigurable()
        val preflight = checkBox("commitPreflightCheckBox")
        assertEquals("Enable commit translation pre-flight", preflight.text)
        assertFalse(preflight.isSelected)
        assertFalse(configurable.isModified())

        preflight.doClick()
        assertTrue(configurable.isModified())
        configurable.apply()
        assertTrue(settings.commitPreflightEnabled())
        assertFalse(configurable.isModified())

        settings.setCommitPreflightEnabledFromUi(false)
        configurable.reset()
        assertFalse(preflight.isSelected)
        settings.setCommitPreflightEnabledFromUi(true)
        configurable.reset()
        assertTrue(preflight.isSelected)
    }

    fun testServiceApiRoundTripsStateLoad() {
        val service = TranslationSettingsService()
        assertFalse(service.commitPreflightEnabled())
        service.setCommitPreflightEnabledFromUi(true)
        assertTrue(service.commitPreflightEnabled())
        val reloaded = TranslationSettingsService().apply { loadState(service.state) }
        assertTrue(reloaded.commitPreflightEnabled())
    }

    fun testCommitPreflightCheckboxHasOwnRowWhileSourceOrderControlsShareRow() {
        setUpConfigurable()
        val preflight = checkBox("commitPreflightCheckBox")
        val sourceCheck = checkBox("sourceOrderSyncCheckBox")
        val syncButton = button("syncTranslationOrderButton")
        assertSame("source-order controls must stay in one row", sourceCheck.parent, syncButton.parent)
        assertNotSame("commit pre-flight checkbox must be in a separate row", sourceCheck.parent, preflight.parent)
    }
}
