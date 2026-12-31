package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.ollama.OllamaEnsureResult
import de.aarondietz.localizepipe.ollama.OllamaProcessSnapshot
import de.aarondietz.localizepipe.ollama.OllamaProcessState
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import java.awt.Component
import java.awt.Container
import java.util.concurrent.CopyOnWriteArrayList
import javax.swing.JButton
import javax.swing.SwingUtilities

class SettingsModelsProcessGateTest : BasePlatformTestCase() {
    private fun waitEdt(timeoutMs: Long = 4000L, condition: () -> Boolean) {
        val deadline = System.nanoTime() + timeoutMs * 1_000_000L
        var error: Throwable? = null
        while (System.nanoTime() < deadline) {
            com.intellij.testFramework.PlatformTestUtil.dispatchAllEventsInIdeEventQueue()
            if (!SwingUtilities.isEventDispatchThread()) {
                try {
                    SwingUtilities.invokeAndWait {}
                } catch (_: Exception) {
                }
            }
            try {
                if (condition()) return
            } catch (t: Throwable) {
                error = t
            }
            Thread.sleep(10)
        }
        com.intellij.testFramework.PlatformTestUtil.dispatchAllEventsInIdeEventQueue()
        if (!condition()) throw AssertionError("condition not met within ${timeoutMs}ms", error)
    }

    private fun findAccessible(container: Container, accessibleName: String): Component? {
        for (child in container.components) {
            if (child.accessibleContext?.accessibleName == accessibleName) return child
            if (child is Container) findAccessible(child, accessibleName)?.let { return it }
        }
        return null
    }

    private fun fakeControl(): FakeOllamaProcessControl = FakeOllamaProcessControl(
        OllamaProcessSnapshot(
            state = OllamaProcessState.STOPPED,
            configuredEndpointBaseUrl = "http://127.0.0.1:11434",
            binaryFound = true,
        ),
    )

    fun testDownloadGateRunsOffEdtAndReportsStartFailureBeforeNetwork() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
            setOllamaExecutablePathFromUi("/configured/ollama.exe")
        }
        val fake = fakeControl()
        var ensureOffEdt = false
        fake.onEnsure = { _, _ -> ensureOffEdt = !SwingUtilities.isEventDispatchThread() }
        fake.ensureResult = OllamaEnsureResult.Failed("boom")
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            ollamaProcessOverride = fake
            versionCheckerForTest = { _, _ -> throw AssertionError("version check must not run after gate failure") }
            reload()
        }
        val action = findAccessible(panel.component, "LocalizePipe.Models.Action.translategemma-12b") as JButton
        waitEdt { action.isEnabled }
        action.doClick()
        waitEdt { fake.ensureCalls.size == 1 && panel.stateByFamily()["translategemma-12b"]?.contains("Could not start Ollama: boom") == true }
        assertEquals("http://127.0.0.1:11434", fake.ensureCalls.single().baseUrl)
        assertEquals("/configured/ollama.exe", fake.ensureCalls.single().executablePath)
        assertTrue("gate must run in background off EDT", ensureOffEdt)
        assertEquals("failed — Could not start Ollama: boom", panel.stateByFamily()["translategemma-12b"])
        panel.dispose()
    }

    fun testRemoveGateRunsOffEdtAndReportsStartFailureBeforeDelete() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val fake = fakeControl()
        var ensureOffEdt = false
        fake.onEnsure = { _, _ -> ensureOffEdt = !SwingUtilities.isEventDispatchThread() }
        fake.ensureResult = OllamaEnsureResult.Failed("remove-boom")
        val deleteCalls = CopyOnWriteArrayList<String>()
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = setOf("translategemma:12b")
            ollamaProcessOverride = fake
            modelDeleterForTest = { _, spelling, _ ->
                deleteCalls += spelling
                true
            }
            reload()
        }
        val action = findAccessible(panel.component, "LocalizePipe.Models.Action.translategemma-12b") as JButton
        waitEdt { action.isEnabled && action.text == "Remove" }
        action.doClick()
        waitEdt { fake.ensureCalls.size == 1 && panel.stateByFamily()["translategemma-12b"]?.contains("Could not start Ollama: remove-boom") == true }
        assertTrue("Remove gate must run off EDT", ensureOffEdt)
        assertEquals("failed — Could not start Ollama: remove-boom", panel.stateByFamily()["translategemma-12b"])
        assertTrue("failed gate must not delete", deleteCalls.isEmpty())
        panel.dispose()
    }

    fun testRemoveSkipsGateWhenAutoStartOffAndStillDeletes() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
        }
        val fake = fakeControl()
        fake.ensureResult = OllamaEnsureResult.Failed("must not be called")
        var deleteOffEdt = false
        val deleteCalls = CopyOnWriteArrayList<String>()
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = setOf("translategemma:12b")
            ollamaProcessOverride = fake
            modelDeleterForTest = { baseUrl, spelling, timeout ->
                deleteOffEdt = !SwingUtilities.isEventDispatchThread()
                assertEquals("http://127.0.0.1:11434", baseUrl)
                assertTrue(timeout > 0)
                deleteCalls += spelling
                true
            }
            reload()
        }
        val action = findAccessible(panel.component, "LocalizePipe.Models.Action.translategemma-12b") as JButton
        waitEdt { action.isEnabled && action.text == "Remove" }
        action.doClick()
        waitEdt { deleteCalls.isNotEmpty() }
        assertEquals(listOf("translategemma:12b"), deleteCalls)
        assertTrue("Remove must skip the gate when auto-start is off", fake.ensureCalls.isEmpty())
        assertTrue("deletion must run off EDT", deleteOffEdt)
        assertFalse(panel.stateByFamily()["translategemma-12b"].orEmpty().contains("failed"))
        panel.dispose()
    }

    fun testRemoveAvailableGatePrecedesModelDeletion() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
            setOllamaExecutablePathFromUi("/configured/ollama.exe")
        }
        val fake = fakeControl()
        fake.ensureResult = OllamaEnsureResult.Available("0.40.7", startedByUs = true, external = false)
        var ensureOffEdt = false
        val ordering = CopyOnWriteArrayList<String>()
        fake.onEnsure = { _, _ ->
            ensureOffEdt = !SwingUtilities.isEventDispatchThread()
            ordering += "ensure"
        }
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = setOf("translategemma:12b")
            ollamaProcessOverride = fake
            modelDeleterForTest = { _, spelling, _ ->
                ordering += "delete:$spelling"
                true
            }
            reload()
        }
        val action = findAccessible(panel.component, "LocalizePipe.Models.Action.translategemma-12b") as JButton
        waitEdt { action.isEnabled && action.text == "Remove" }
        action.doClick()
        waitEdt { ordering.size == 2 }
        assertEquals(listOf("ensure", "delete:translategemma:12b"), ordering)
        assertTrue("gate must run off EDT", ensureOffEdt)
        assertEquals("http://127.0.0.1:11434", fake.ensureCalls.single().baseUrl)
        assertEquals("/configured/ollama.exe", fake.ensureCalls.single().executablePath)
        assertFalse(panel.stateByFamily()["translategemma-12b"].orEmpty().contains("failed"))
        panel.dispose()
    }

    fun testDisabledAutoStartSkipsGateAndVersionCheckRunsOffEdt() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
            timeoutSecondsConfig = 3
        }
        val fake = fakeControl()
        var checkerOffEdt = false
        val checkerCalls = CopyOnWriteArrayList<Pair<String, Long>>()
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            ollamaProcessOverride = fake
            versionCheckerForTest = { baseUrl, timeout ->
                checkerOffEdt = !SwingUtilities.isEventDispatchThread()
                checkerCalls += baseUrl to timeout
                "0.30.0"
            }
            reload()
        }
        val action = findAccessible(panel.component, "LocalizePipe.Models.Action.translategemma-12b") as JButton
        waitEdt { action.isEnabled }
        action.doClick()
        waitEdt {
            panel.stateByFamily()["translategemma-12b"]?.contains("0.30.0") == true &&
                panel.actionByFamily()["translategemma-12b"] == "Download"
        }
        assertTrue("auto-start off must skip the gate", fake.ensureCalls.isEmpty())
        assertTrue("version checker must run off EDT", checkerOffEdt)
        assertEquals(listOf("http://127.0.0.1:11434" to 3L), checkerCalls)
        assertTrue(
            "expected old-version failure message: ${panel.stateByFamily()["translategemma-12b"]}",
            panel.stateByFamily()["translategemma-12b"]?.contains("0.35.0 or newer") == true,
        )
        panel.dispose()
    }

    fun testVersionCheckerSeamReturningNullDoesNotFallThroughToRealNetwork() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(false)
        }
        val fake = fakeControl()
        var checkerCalls = 0
        val panel = SettingsModelsPanel(project, settings).apply {
            installedTagsOverride = emptySet()
            ollamaProcessOverride = fake
            versionCheckerForTest = { _, _ ->
                checkerCalls++
                null
            }
            reload()
        }
        val action = findAccessible(panel.component, "LocalizePipe.Models.Action.translategemma-12b") as JButton
        waitEdt { action.isEnabled }
        action.doClick()
        waitEdt(6000) {
            panel.stateByFamily()["translategemma-12b"]?.contains("is not answering") == true
        }
        assertEquals("seam must be called once and a null result must not fall through", 1, checkerCalls)
        assertTrue(fake.ensureCalls.isEmpty())
        panel.dispose()
    }
}
