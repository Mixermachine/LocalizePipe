package de.aarondietz.localizepipe.settings

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OllamaProcessSettingsStoreTest {
    @Test
    fun defaultsMatchOperatorDecisions() {
        val service = TranslationSettingsService()
        assertFalse("auto-start must default off", service.autoStartLocalOllamaEnabled())
        assertEquals("", service.ollamaExecutablePath())
        assertTrue("stop-owned-on-exit must default on", service.stopOwnedOllamaOnExit())
    }

    @Test
    fun valuesRoundTripAndPathIsTrimmedOnSave() {
        val service = TranslationSettingsService()
        service.setAutoStartLocalOllamaEnabledFromUi(true)
        service.setOllamaExecutablePathFromUi("  C:\\Program Files\\Ollama\\ollama.exe  ")
        service.setStopOwnedOllamaOnExitFromUi(false)

        assertTrue(service.autoStartLocalOllamaEnabled())
        assertEquals("C:\\Program Files\\Ollama\\ollama.exe", service.ollamaExecutablePath())
        assertFalse(service.stopOwnedOllamaOnExit())

        val reloaded = TranslationSettingsService().apply { loadState(service.state) }
        assertTrue(reloaded.autoStartLocalOllamaEnabled())
        assertEquals("C:\\Program Files\\Ollama\\ollama.exe", reloaded.ollamaExecutablePath())
        assertFalse(reloaded.stopOwnedOllamaOnExit())
    }

    @Test
    fun oldXmlWithoutProcessKeysLoadsWithDefaults() {
        val service = TranslationSettingsService()
        val legacy = TranslationSettingsService.TranslationState().apply {
            ollamaBaseUrl = "http://127.0.0.1:11455"
            ollamaKeepAliveEnabled = true
            ollamaKeepAliveMinutes = 9
        }
        service.loadState(legacy)
        assertFalse(service.autoStartLocalOllamaEnabled())
        assertEquals("", service.ollamaExecutablePath())
        assertTrue(service.stopOwnedOllamaOnExit())
        assertEquals("http://127.0.0.1:11455", service.ollamaBaseUrl())
        assertTrue(service.ollamaKeepAliveEnabled())
        assertEquals(9, service.ollamaKeepAliveMinutes())
    }

    @Test
    fun settersArePureStateMutationsUsableWithoutApplicationContainer() {
        // Plain JUnit runs without an IDE application/service container. These setters must never
        // look up OllamaProcessService (the service reads policy directly at dispose instead).
        val service = TranslationSettingsService()
        service.setAutoStartLocalOllamaEnabledFromUi(true)
        service.setAutoStartLocalOllamaEnabledFromUi(false)
        service.setOllamaExecutablePathFromUi(null)
        service.setOllamaExecutablePathFromUi(" /abs/path ")
        service.setStopOwnedOllamaOnExitFromUi(false)
        service.setStopOwnedOllamaOnExitFromUi(true)

        assertFalse(service.autoStartLocalOllamaEnabled())
        assertEquals("/abs/path", service.ollamaExecutablePath())
        assertTrue(service.stopOwnedOllamaOnExit())
    }

    @Test
    fun blankPathIsStoredAsEmptyString() {
        val service = TranslationSettingsService()
        service.setOllamaExecutablePathFromUi("   ")
        assertEquals("", service.ollamaExecutablePath())
    }
}
