package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.ollama.OllamaEndpoint
import de.aarondietz.localizepipe.ollama.OllamaEnsureResult
import de.aarondietz.localizepipe.ollama.OllamaProcessSnapshot
import de.aarondietz.localizepipe.ollama.OllamaProcessState
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import java.awt.Component
import java.awt.Container
import java.net.ServerSocket
import java.util.concurrent.atomic.AtomicBoolean
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JTextField
import javax.swing.SwingUtilities

class SettingsProcessManagementTest : BasePlatformTestCase() {
    private lateinit var settings: TranslationSettingsService
    private lateinit var fake: FakeOllamaProcessControl
    private lateinit var configurable: LocalizePipeSettingsConfigurable
    private lateinit var component: JComponent

    override fun tearDown() {
        try {
            if (::configurable.isInitialized) configurable.disposeUIResources()
        } finally {
            super.tearDown()
        }
    }

    private fun setUpConfigurable(initial: (TranslationSettingsService) -> Unit = {}) {
        settings = TranslationSettingsService().also(initial)
        fake = FakeOllamaProcessControl()
        configurable = LocalizePipeSettingsConfigurable(project).apply {
            settingsOverride = settings
            ollamaProcessOverride = fake
            scanSettingsOverride = ProjectScanSettingsService()
            installedModelsPreview = emptySet()
        }
        component = configurable.createComponent()
        configurable.reset()
        waitEdt { true }
    }

    private fun find(container: Container, name: String): Component? {
        for (child in container.components) {
            if (child.name == name) return child
            if (child is Container) find(child, name)?.let { return it }
        }
        return null
    }

    private fun checkBox(name: String): JCheckBox =
        find(component, name) as? JCheckBox ?: error("missing checkbox $name")

    private fun textField(name: String): JTextField {
        val byName = find(component, name)
        if (byName is JTextField) return byName
        val accessible = when (name) {
            "ollamaBaseUrlField" -> "LocalizePipe.Settings.OllamaBaseUrl"
            else -> null
        }
        val byAccessible = accessible?.let { findAccessible(component, it) }
        return byAccessible as? JTextField ?: error("missing text field $name")
    }

    private fun button(name: String): JButton =
        find(component, name) as? JButton ?: error("missing button $name")

    private fun label(name: String): JLabel =
        find(component, name) as? JLabel ?: error("missing label $name")

    private fun findAccessible(container: Container, accessibleName: String): Component? {
        for (child in container.components) {
            if (child.accessibleContext?.accessibleName == accessibleName) return child
            if (child is Container) findAccessible(child, accessibleName)?.let { return it }
        }
        return null
    }

    private fun accessibleLabel(accessibleName: String): JLabel =
        findAccessible(component, accessibleName) as? JLabel ?: error("missing accessible label $accessibleName")

    private fun waitEdt(timeoutMs: Long = 3000L, condition: () -> Boolean) {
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

    private fun snapshot(
        state: OllamaProcessState = OllamaProcessState.STOPPED,
        configured: String = OllamaEndpoint.defaultBaseUrl(),
        ownedEndpoint: String? = null,
        ownedPid: Long? = null,
        binaryFound: Boolean = true,
        lastError: String? = null,
        binaryError: String? = null,
        busy: Boolean = false,
        disposed: Boolean = false,
    ) = OllamaProcessSnapshot(
        state = state,
        configuredEndpointBaseUrl = configured,
        ownedEndpointBaseUrl = ownedEndpoint,
        ownedPid = ownedPid,
        binaryFound = binaryFound,
        lastError = lastError,
        binaryError = binaryError,
        busy = busy,
        disposed = disposed,
    )

    fun testDefaultsControlsAccessibleNamesAndApplyRoundTrip() {
        var refreshCalledOffEdt = false
        setupWithFakeBeforeCreate { f ->
            f.onRefresh = { _, _ -> refreshCalledOffEdt = !SwingUtilities.isEventDispatchThread() }
        }

        val autoStart = checkBox("ollamaAutoStartCheckBox")
        val path = textField("ollamaExecutablePathField")
        val stopOnExit = checkBox("ollamaStopOwnedOnExitCheckBox")
        val start = button("startOllamaButton")
        val stop = button("stopOllamaButton")
        val status = label("ollamaProcessStatusLabel")

        assertEquals("LocalizePipe.Settings.AutoStartOllama", autoStart.accessibleContext.accessibleName)
        assertEquals("LocalizePipe.Settings.OllamaExecutablePath", path.accessibleContext.accessibleName)
        assertEquals("LocalizePipe.Settings.StopOwnedOllamaOnExit", stopOnExit.accessibleContext.accessibleName)
        assertEquals("LocalizePipe.Settings.StartOllama", start.accessibleContext.accessibleName)
        assertEquals("LocalizePipe.Settings.StopOllama", stop.accessibleContext.accessibleName)
        assertEquals("LocalizePipe.Settings.OllamaProcessStatus", status.accessibleContext.accessibleName)

        assertFalse(autoStart.isSelected)
        assertEquals("", path.text)
        assertTrue(stopOnExit.isSelected)
        assertEquals("Ollama is not running", status.text)
        assertTrue("Start must be enabled for local stopped state", start.isEnabled)
        assertFalse("Stop must be disabled without owned process", stop.isEnabled)
        assertFalse(configurable.isModified())

        autoStart.doClick()
        path.text = "  /custom/ollama  "
        stopOnExit.doClick()
        assertTrue(configurable.isModified())
        configurable.apply()
        assertFalse(configurable.isModified())
        assertTrue(settings.autoStartLocalOllamaEnabled())
        assertEquals("/custom/ollama", settings.ollamaExecutablePath())
        assertFalse(settings.stopOwnedOllamaOnExit())

        // Reset reflects stored values; refresh is off-EDT and never starts a process.
        settings.setAutoStartLocalOllamaEnabledFromUi(false)
        settings.setOllamaExecutablePathFromUi("")
        settings.setStopOwnedOllamaOnExitFromUi(true)
        configurable.reset()
        assertFalse(autoStart.isSelected)
        assertEquals("", path.text)
        assertTrue(stopOnExit.isSelected)
        waitEdt { fake.refreshCalls.isNotEmpty() }
        assertTrue("refresh must run off EDT", refreshCalledOffEdt)
        assertTrue(fake.startCalls.isEmpty())
        assertTrue(fake.ensureCalls.isEmpty())
    }

    private fun setupWithFakeBeforeCreate(configure: (FakeOllamaProcessControl) -> Unit = {}) {
        settings = TranslationSettingsService()
        fake = FakeOllamaProcessControl()
        configure(fake)
        configurable = LocalizePipeSettingsConfigurable(project).apply {
            settingsOverride = settings
            ollamaProcessOverride = fake
            scanSettingsOverride = ProjectScanSettingsService()
            installedModelsPreview = emptySet()
        }
        component = configurable.createComponent()
        configurable.reset()
    }

    fun testStatusAndButtonRulesAcrossSnapshotStates() {
        setUpConfigurable()
        val autoStart = checkBox("ollamaAutoStartCheckBox")
        val path = textField("ollamaExecutablePathField")
        val stopOnExit = checkBox("ollamaStopOwnedOnExitCheckBox")
        val start = button("startOllamaButton")
        val stop = button("stopOllamaButton")
        val status = label("ollamaProcessStatusLabel")
        val hint = label("ollamaProcessHintLabel")

        textField("ollamaBaseUrlField").text = "http://192.168.178.41:11434"
        fake.updateSnapshot(snapshot(state = OllamaProcessState.UNMANAGED, configured = "http://192.168.178.41:11434"))
        waitEdt {
            status.text == "Remote endpoint \u2014 local Ollama process is not managed" &&
                !start.isEnabled && !stop.isEnabled
        }
        textField("ollamaBaseUrlField").text = OllamaEndpoint.defaultBaseUrl()

        fake.updateSnapshot(snapshot(state = OllamaProcessState.STOPPED, binaryFound = false, binaryError = "Ollama executable not found. Install Ollama."))
        waitEdt { status.text == "Ollama executable not found" && hint.isVisible }
        assertTrue("Start remains available for actionable not-found error", start.isEnabled)
        assertFalse(stop.isEnabled)

        fake.updateSnapshot(snapshot(state = OllamaProcessState.RUNNING_EXTERNAL))
        waitEdt { status.text == "Ollama is already running (external)" }
        assertTrue(start.isEnabled)
        assertFalse(stop.isEnabled)

        fake.updateSnapshot(snapshot(state = OllamaProcessState.RUNNING_OWNED, ownedEndpoint = "http://127.0.0.1:11434", ownedPid = 42))
        waitEdt {
            status.text == "Ollama running (started by LocalizePipe) at http://127.0.0.1:11434" &&
                !start.isEnabled && stop.isEnabled
        }

        // Owned on another endpoint: Start switches (enabled), Stop remains enabled.
        fake.updateSnapshot(snapshot(state = OllamaProcessState.RUNNING_OWNED, ownedEndpoint = "http://127.0.0.1:11455", ownedPid = 42))
        waitEdt {
            status.text == "Ollama running (started by LocalizePipe) at http://127.0.0.1:11455" &&
                start.isEnabled && stop.isEnabled
        }

        // Owned process precedence survives a remote/unmanaged displayed URL.
        textField("ollamaBaseUrlField").text = "http://192.168.178.41:11434"
        waitEdt { !start.isEnabled && stop.isEnabled }
        assertTrue(status.text.contains("started by LocalizePipe"))
        assertTrue(status.text.contains("http://127.0.0.1:11455"))
        fake.updateSnapshot(snapshot(state = OllamaProcessState.UNMANAGED, configured = "http://192.168.178.41:11434"))
        // Still owned in snapshot from previous update? state UNMANAGED but ownedPid cleared; verify remote now.
        waitEdt { status.text == "Remote endpoint — local Ollama process is not managed" && !stop.isEnabled }
        textField("ollamaBaseUrlField").text = OllamaEndpoint.defaultBaseUrl()

        fake.updateSnapshot(snapshot(state = OllamaProcessState.STARTING, ownedEndpoint = "http://127.0.0.1:11434", ownedPid = 42, busy = true))
        waitEdt { status.text == "Starting Ollama…" && !start.isEnabled && stop.isEnabled }

        fake.updateSnapshot(snapshot(state = OllamaProcessState.PROBING, busy = true))
        waitEdt { status.text == "Checking Ollama…" && !start.isEnabled }

        fake.updateSnapshot(snapshot(state = OllamaProcessState.STOPPING, ownedEndpoint = "http://127.0.0.1:11434", ownedPid = 42, busy = true))
        waitEdt { status.text == "Stopping Ollama…" && !start.isEnabled && stop.isEnabled }

        fake.updateSnapshot(snapshot(state = OllamaProcessState.FAILED, lastError = "Could not start Ollama: boom", binaryFound = true))
        waitEdt { status.text.contains("Could not start Ollama: boom") && start.isEnabled && !stop.isEnabled }

        fake.updateSnapshot(snapshot(state = OllamaProcessState.STOPPED, disposed = true))
        waitEdt { status.text == "Local Ollama process management is unavailable." && !start.isEnabled && !stop.isEnabled }

        // Controls remain baseline-accessible and untouched by state updates.
        assertFalse(autoStart.isSelected)
        assertEquals("", path.text)
        assertTrue(stopOnExit.isSelected)
    }

    fun testManualStartAndStopUseDisplayedValuesAndRunOffEdt() {
        setUpConfigurable()
        val baseUrl = textField("ollamaBaseUrlField")
        val path = textField("ollamaExecutablePathField")
        val start = button("startOllamaButton")
        val stop = button("stopOllamaButton")
        val status = label("ollamaProcessStatusLabel")

        baseUrl.text = "http://127.0.0.1:11455/"
        path.text = "/displayed/ollama.exe"
        var manualThreadWasEdt = true
        fake.onManual = { _, _ -> manualThreadWasEdt = SwingUtilities.isEventDispatchThread() }
        fake.manualResult = OllamaEnsureResult.Available("0.40.7", startedByUs = true, external = false)
        waitEdt { start.isEnabled }
        start.doClick()
        waitEdt { fake.startCalls.size == 1 && start.isEnabled }
        assertFalse("manual start must run off EDT", manualThreadWasEdt)
        assertEquals("http://127.0.0.1:11455/", fake.startCalls.single().baseUrl)
        assertEquals("/displayed/ollama.exe", fake.startCalls.single().executablePath)
        // Unapplied displayed fields do not mutate stored settings.
        assertEquals("http://127.0.0.1:11434", settings.ollamaBaseUrl())
        assertEquals("", settings.ollamaExecutablePath())

        // Failure surfaces actionable red status and re-enables Start.
        fake.manualResult = OllamaEnsureResult.Failed("boom")
        baseUrl.text = "http://127.0.0.1:11434"
        waitEdt { start.isEnabled }
        start.doClick()
        waitEdt { fake.startCalls.size == 2 && status.text.contains("Could not start Ollama: boom") && start.isEnabled }

        // Stop calls the service off EDT (only meaningful when owned; fake enables button).
        fake.updateSnapshot(snapshot(state = OllamaProcessState.RUNNING_OWNED, ownedEndpoint = "http://127.0.0.1:11434", ownedPid = 77))
        waitEdt { stop.isEnabled && !start.isEnabled }
        var stopThreadWasEdt = true
        var stopObservedButton = false
        fake.onStop = {
            stopThreadWasEdt = SwingUtilities.isEventDispatchThread()
            stopObservedButton = stop.isEnabled
        }
        fake.stopResult = true
        stop.doClick()
        waitEdt { fake.stopCalls.isNotEmpty() }
        assertFalse("Stop must run off EDT", stopThreadWasEdt)
        assertTrue("Stop must remain available while owned", stopObservedButton)
        fake.updateSnapshot(snapshot(state = OllamaProcessState.STOPPED, binaryFound = true))
        waitEdt { status.text == "Ollama is not running" && start.isEnabled && !stop.isEnabled }
    }

    fun testResetAndApplyRefreshButNeverStartProcess() {
        setUpConfigurable()
        waitEdt { fake.refreshCalls.isNotEmpty() }
        configurable.apply()
        configurable.reset()
        Thread.sleep(60)
        waitEdt { fake.refreshCalls.size >= 2 }
        assertTrue("reset/apply must never start a process", fake.startCalls.isEmpty())
        assertTrue(fake.ensureCalls.isEmpty())
    }

    fun testSettingsTestGateUsesSnapshotValuesOffEdtAndSkipsWhenAutoStartOff() {
        setUpConfigurable()
        val testStatus = accessibleLabel("LocalizePipe.Settings.TestStatus")
        val testButton = findAccessible(component, "LocalizePipe.Settings.TestTranslation") as JButton
        val baseUrl = textField("ollamaBaseUrlField")
        val autoStart = checkBox("ollamaAutoStartCheckBox")
        val path = textField("ollamaExecutablePathField")

        // Snapshot from UI captures unsaved checkbox/path values without applying them.
        baseUrl.text = "http://127.0.0.1:11455"
        autoStart.doClick()
        path.text = "/ui/ollama.exe"
        val uiSnapshot = configurable.settingsSnapshotFromUi()
        assertTrue(uiSnapshot.ollamaAutoStart)
        assertEquals("/ui/ollama.exe", uiSnapshot.ollamaExecutablePath)
        assertEquals("http://127.0.0.1:11455", uiSnapshot.ollamaBaseUrl)
        assertFalse("snapshot must not persist", settings.autoStartLocalOllamaEnabled())
        assertEquals("", settings.ollamaExecutablePath())

        var ensureThreadWasEdt = true
        fake.onEnsure = { _, _ -> ensureThreadWasEdt = SwingUtilities.isEventDispatchThread() }
        fake.ensureResult = OllamaEnsureResult.Failed("boom")
        waitEdt { testButton.isEnabled }
        testButton.doClick()
        waitEdt { testStatus.text == "Test failed: Could not start Ollama: boom" && testButton.isEnabled }
        assertEquals(1, fake.ensureCalls.size)
        assertEquals("http://127.0.0.1:11455", fake.ensureCalls.single().baseUrl)
        assertEquals("/ui/ollama.exe", fake.ensureCalls.single().executablePath)
        assertFalse("Settings Test gate must run off EDT", ensureThreadWasEdt)

        // Auto-start off: gate is skipped without resolving/calling the process control.
        val closedPort = ServerSocket(0).use { it.localPort }
        autoStart.doClick() // off
        baseUrl.text = "http://127.0.0.1:$closedPort"
        testButton.doClick()
        waitEdt { testButton.isEnabled && testStatus.text != "Test failed: Could not start Ollama: boom" }
        assertEquals("gate must be skipped when auto-start is off", 1, fake.ensureCalls.size)
        assertFalse("skipped gate must not report start failure", testStatus.text.contains("Could not start Ollama"))
    }
}
