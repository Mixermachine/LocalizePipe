package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import java.awt.Component
import java.awt.Container
import javax.swing.JCheckBox
import javax.swing.JComponent
import javax.swing.JSpinner

class OllamaKeepAliveSettingsTest : BasePlatformTestCase() {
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

    private fun checkbox(): JCheckBox = find(component, "ollamaKeepAliveCheckBox") as? JCheckBox
        ?: error("Keep-alive checkbox missing")

    private fun spinner(): JSpinner = find(component, "ollamaKeepAliveMinutesSpinner") as? JSpinner
        ?: error("Keep-alive spinner missing")

    fun testDefaultsRenderUncheckedFiveMinutesAndDisabledSpinner() {
        setUpConfigurable()
        assertFalse(checkbox().isSelected)
        assertEquals(5, (spinner().value as Number).toInt())
        assertFalse("minutes spinner must be disabled while opt-in is off", spinner().isEnabled)
        assertFalse(configurable.isModified())
    }

    fun testCheckingEnablesSpinnerAndApplyPersistsEnabledMinutes() {
        setUpConfigurable()
        checkbox().doClick()
        assertTrue(spinner().isEnabled)
        assertTrue("changing keep-alive checkbox must mark settings modified", configurable.isModified())

        spinner().value = 10
        configurable.apply()

        assertTrue(settings.ollamaKeepAliveEnabled())
        assertEquals(10, settings.ollamaKeepAliveMinutes())
        assertFalse("applied controls must no longer look modified", configurable.isModified())
    }

    fun testResetReflectsStoredValuesAndTogglingOffPreservesMinutes() {
        setUpConfigurable {
            it.setOllamaKeepAliveEnabledFromUi(true)
            it.setOllamaKeepAliveMinutesFromUi(12)
        }
        assertTrue(checkbox().isSelected)
        assertEquals(12, (spinner().value as Number).toInt())
        assertTrue(spinner().isEnabled)

        checkbox().doClick()
        assertFalse(checkbox().isSelected)
        assertFalse(spinner().isEnabled)
        assertTrue(configurable.isModified())
        configurable.apply()

        assertFalse(settings.ollamaKeepAliveEnabled())
        assertEquals("toggling off must preserve stored minutes", 12, settings.ollamaKeepAliveMinutes())

        settings.setOllamaKeepAliveEnabledFromUi(true)
        settings.setOllamaKeepAliveMinutesFromUi(7)
        configurable.reset()
        assertTrue(checkbox().isSelected)
        assertEquals(7, (spinner().value as Number).toInt())
        assertTrue(spinner().isEnabled)
    }

    fun testTestTranslationSnapshotCapturesControlsBeforeApplyAndPropagatesToTempService() {
        setUpConfigurable()
        checkbox().doClick()
        spinner().value = 9
        // Stored service is still Off/5 before Apply; snapshot must reflect the controls.
        assertFalse(settings.ollamaKeepAliveEnabled())
        assertEquals(5, settings.ollamaKeepAliveMinutes())

        val snapshot = configurable.settingsSnapshotFromUi()
        assertTrue(snapshot.ollamaKeepAliveEnabled)
        assertEquals(9, snapshot.ollamaKeepAliveMinutes)

        val temp = configurable.buildTestTranslationSettings(snapshot)
        assertTrue(temp.ollamaKeepAliveEnabled())
        assertEquals(9, temp.ollamaKeepAliveMinutes())
        assertEquals(540L, temp.ollamaKeepAliveSeconds())
        assertEquals(snapshot.timeoutSeconds, temp.requestTimeoutSeconds())
        assertEquals(snapshot.retryCount, temp.retryCount())
        assertEquals(snapshot.temperature, temp.temperature(), 0.0001f)
        assertEquals(snapshot.removeAddedTrailingPeriod, temp.removeAddedTrailingPeriod())
        assertEquals(snapshot.allowBelowBar, temp.allowBelowBarTranslations())
    }
}
