package de.aarondietz.localizepipe.ui.onboarding

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.ollama.OllamaEnsureResult
import de.aarondietz.localizepipe.ollama.OllamaProcessControl
import de.aarondietz.localizepipe.ollama.OllamaProcessSnapshot
import de.aarondietz.localizepipe.ollama.OllamaProcessState
import de.aarondietz.localizepipe.onboarding.HardwareProbe
import de.aarondietz.localizepipe.onboarding.OnboardingStore
import de.aarondietz.localizepipe.onboarding.Page
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import java.awt.Component
import java.awt.Container
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.SwingUtilities

class OnboardingProcessManagementTest : BasePlatformTestCase() {
    private class FakeHardwareProbe(
        @Volatile var version: String? = null,
        @Volatile var tags: Set<String>? = emptySet(),
    ) : HardwareProbe {
        val versionCalls = AtomicInteger()
        val tagsCalls = AtomicInteger()

        override fun totalMemoryGb(): Double = 16.0
        override fun freeDiskGb(resourceRootPath: String?): Double = 20.0
        override fun daemonVersion(baseUrl: String): String? {
            versionCalls.incrementAndGet()
            return version
        }

        override fun installedTags(baseUrl: String): Set<String>? {
            tagsCalls.incrementAndGet()
            return tags
        }
    }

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

    private fun findAccessible(container: Container, accessibleName: String): Component? {
        for (child in container.components) {
            if (child.accessibleContext?.accessibleName == accessibleName) return child
            if (child is Container) findAccessible(child, accessibleName)?.let { return it }
        }
        return null
    }

    private fun findByName(container: Container, name: String): Component? {
        for (child in container.components) {
            if (child.name == name) return child
            if (child is Container) findByName(child, name)?.let { return it }
        }
        return null
    }

    private fun textsIn(container: Container): List<String> {
        val result = mutableListOf<String>()
        fun visit(c: Component) {
            when (c) {
                is JLabel -> result += c.text.orEmpty()
                is javax.swing.JTextArea -> result += c.text.orEmpty()
                is javax.swing.AbstractButton -> result += c.text.orEmpty()
            }
            if (c is Container) c.components.forEach(::visit)
        }
        visit(container)
        return result
    }

    private fun session(
        settings: TranslationSettingsService,
        probe: FakeHardwareProbe,
        control: OllamaProcessControl?,
    ): WizardSession = WizardSession(
        project = project,
        settings = settings,
        scanSettings = ProjectScanSettingsService(),
        probe = probe,
        processControl = control,
    )

    private fun onboardingControl(): FakeOllamaProcessControl = FakeOllamaProcessControl(
        OllamaProcessSnapshot(
            state = OllamaProcessState.STOPPED,
            configuredEndpointBaseUrl = "http://127.0.0.1:11434",
            binaryFound = true,
        ),
    )

    fun testSessionBaseUrlSeedsFromStoredSettingsIncludingCustomLocalPort() {
        val settings = TranslationSettingsService().apply {
            ollamaBaseUrl = "http://127.0.0.1:11455/"
        }
        val probe = FakeHardwareProbe()
        val s = session(settings, probe, null)
        assertEquals("http://127.0.0.1:11455", s.baseUrl)

        settings.ollamaBaseUrl = "   "
        val blankSession = session(settings, probe, null)
        assertEquals("http://127.0.0.1:11434", blankSession.baseUrl)

        settings.ollamaBaseUrl = "https://example.com:11434/"
        val remote = session(settings, probe, null)
        assertEquals("https://example.com:11434", remote.baseUrl)
    }

    fun testTargetCheckboxDefaultsSeedsCommitsOnlyForwardAndDisablesForRemote() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe()
        val control = onboardingControl()
        val s = session(settings, probe, control)
        val page = TargetPage(s)
        val component = page.component()

        val check = findAccessible(component, "LocalizePipe.Onboarding.AutoStartOllama") as JCheckBox
        assertFalse(check.isSelected)
        assertTrue(check.isEnabled)
        val start = findAccessible(component, "LocalizePipe.Onboarding.StartOllama") as JButton
        assertFalse("Start hidden before unreachable state", start.isVisible)

        // Toggling does not persist until Continue/commit; Back/close simply skip commit.
        check.doClick()
        assertTrue(check.isSelected)
        assertFalse("toggle alone must not persist", settings.autoStartLocalOllamaEnabled())
        page.commit()
        assertTrue("Continue commits explicit true", settings.autoStartLocalOllamaEnabled())

        val page2 = TargetPage(s)
        val component2 = page2.component()
        val check2 = findAccessible(component2, "LocalizePipe.Onboarding.AutoStartOllama") as JCheckBox
        assertTrue("re-entering seeds from stored setting", check2.isSelected)
        check2.doClick()
        assertFalse(check2.isSelected)
        assertTrue("uncommitted uncheck leaves stored value", settings.autoStartLocalOllamaEnabled())
        page2.commit()
        assertFalse("Continue commits explicit false", settings.autoStartLocalOllamaEnabled())

        // Non-local endpoint: checkbox disabled with note, commit does not overwrite stored value.
        settings.setAutoStartLocalOllamaEnabledFromUi(true)
        settings.ollamaBaseUrl = "http://192.168.178.41:11434"
        val remoteSession = session(settings, probe, control)
        val remotePage = TargetPage(remoteSession)
        val remoteComponent = remotePage.component()
        val remoteCheck = findAccessible(remoteComponent, "LocalizePipe.Onboarding.AutoStartOllama") as JCheckBox
        assertFalse("remote endpoints cannot opt into local process management", remoteCheck.isEnabled)
        val note = textsIn(remoteComponent).firstOrNull { it.contains("available only for local") }
        assertTrue("remote note should explain why the checkbox is disabled", note != null)
        remotePage.commit()
        assertTrue("disabled checkbox must not clobber stored local opt-in", settings.autoStartLocalOllamaEnabled())
    }

    fun testStartButtonVisibilityAcrossVersionStatesAndMissingProcessControl() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe()
        val control = onboardingControl()
        val page = TargetPage(session(settings, probe, control))
        val component = page.component()
        val start = findAccessible(component, "LocalizePipe.Onboarding.StartOllama") as JButton

        page.applyVersion(null)
        assertTrue("Start visible when local and unreachable", start.isVisible)
        assertTrue(start.isEnabled)
        assertTrue(textsIn(component).any {
            it.contains("Nothing answers at http://127.0.0.1:11434. Press Start Ollama, or start it yourself, then press Check again.")
        })
        assertTrue(page.instructionsVisible())

        page.applyVersion("0.30.0")
        assertFalse("Start hidden when version too old", start.isVisible)
        page.applyVersion("0.40.7")
        assertFalse("Start hidden when answering", start.isVisible)
        page.applyVersion(null)
        assertTrue(start.isVisible)

        val nullControlPage = TargetPage(session(settings, FakeHardwareProbe(), null))
        val nullComponent = nullControlPage.component()
        nullControlPage.applyVersion(null)
        val nullStart = findAccessible(nullComponent, "LocalizePipe.Onboarding.StartOllama") as JButton
        assertFalse("Start hidden without injected process control (light tests)", nullStart.isVisible)
    }

    fun testExplicitStartFailureShowsActionableErrorAndSuccessReprobes() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe(version = null)
        val control = onboardingControl()
        val s = session(settings, probe, control)
        val page = TargetPage(s)
        val component = page.component()
        val start = findAccessible(component, "LocalizePipe.Onboarding.StartOllama") as JButton

        page.onEnter()
        waitEdt { probe.versionCalls.get() >= 1 }
        page.applyVersion(null)
        assertTrue(start.isVisible && start.isEnabled)

        control.manualResult = OllamaEnsureResult.Failed("Ollama executable not found. Install Ollama.")
        start.doClick()
        waitEdt { textsIn(component).any { it.contains("Could not start Ollama: Ollama executable not found") } }
        assertTrue("failure leaves install guidance visible", page.instructionsVisible())
        assertFalse(page.canLeave())
        assertTrue("Start remains available after failure", start.isVisible && start.isEnabled)
        assertEquals(1, control.startCalls.size)
        assertEquals("http://127.0.0.1:11434", control.startCalls.single().baseUrl)
        assertEquals(null, control.startCalls.single().executablePath)

        // Success: Start calls back, page re-probes, version gate unlocks.
        probe.version = "0.40.7"
        control.manualResult = OllamaEnsureResult.Available("0.40.7", startedByUs = true, external = false)
        val callsBefore = probe.versionCalls.get()
        start.doClick()
        waitEdt { page.canLeave() && textsIn(component).any { it.contains("Ollama 0.40.7 answering") } }
        assertTrue("success must re-probe", probe.versionCalls.get() > callsBefore)
        assertFalse("Start hidden when answering", start.isVisible)
        assertEquals(2, control.startCalls.size)
    }

    fun testPageLeaveIgnoresLateExplicitStartResult() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe(version = null)
        val control = onboardingControl()
        val s = session(settings, probe, control)
        val page = TargetPage(s)
        val component = page.component()
        val start = findAccessible(component, "LocalizePipe.Onboarding.StartOllama") as JButton
        page.onEnter()
        waitEdt { probe.versionCalls.get() >= 1 }
        page.applyVersion(null)

        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        control.onManual = { _, _ ->
            entered.countDown()
            release.await(2, TimeUnit.SECONDS)
        }
        control.manualResult = OllamaEnsureResult.Failed("late-failure")
        start.doClick()
        assertTrue(entered.await(2, TimeUnit.SECONDS))
        val probesBeforeLeave = probe.versionCalls.get()
        page.onLeave()
        release.countDown()
        Thread.sleep(80)
        waitEdt { !page.canLeave() }
        val texts = textsIn(component)
        assertFalse("late failure must not update a hidden page", texts.any { it.contains("late-failure") })
        assertEquals("late result must not trigger an extra re-probe", probesBeforeLeave, probe.versionCalls.get())
    }

    fun testAutoStartOnEntryHonorsSettingAndStartupInitialSuppression() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val probe = FakeHardwareProbe(version = "0.40.7")
        val control = onboardingControl()
        val s = session(settings, probe, control)
        s.autoStartAllowedOnNextEnter = true
        val page = TargetPage(s)
        val component = page.component()
        page.onEnter()
        waitEdt { control.ensureCalls.size == 1 && textsIn(component).any { it.contains("Ollama 0.40.7 answering") } }
        assertEquals("http://127.0.0.1:11434", control.ensureCalls.single().baseUrl)
        assertTrue(page.canLeave())

        // Startup auto-open suppresses only its initial entry; explicit Check again permits it.
        val suppressedSettings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val suppressedProbe = FakeHardwareProbe(version = null)
        val suppressedControl = onboardingControl()
        val suppressedSession = session(suppressedSettings, suppressedProbe, suppressedControl)
        suppressedSession.autoStartAllowedOnNextEnter = false
        val suppressedPage = TargetPage(suppressedSession)
        val suppressedComponent = suppressedPage.component()
        suppressedPage.onEnter()
        waitEdt { suppressedProbe.versionCalls.get() >= 1 && textsIn(suppressedComponent).any { it.contains("Press Start Ollama") } }
        assertTrue("initial auto-opened entry must not spawn", suppressedControl.ensureCalls.isEmpty())

        // Check again has no accessible name; click by visible text via button tree.
        val checkAgainButton = findButtonByText(suppressedComponent, "Check again")
        suppressedProbe.version = "0.40.7"
        checkAgainButton.doClick()
        waitEdt { suppressedControl.ensureCalls.size == 1 && suppressedPage.canLeave() }
    }

    private fun findButtonByText(container: Container, text: String): JButton {
        for (child in container.components) {
            if (child is JButton && child.text == text) return child
            if (child is Container) {
                val nested = runCatching { findButtonByText(child, text) }.getOrNull()
                if (nested != null) return nested
            }
        }
        throw AssertionError("button '$text' not found")
    }

    fun testAutoStartPageLeaveCancelsWaiterAndLateResultIsIgnored() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val probe = FakeHardwareProbe(version = "0.40.7")
        val control = onboardingControl()
        val entered = CountDownLatch(1)
        control.ensureAction = { _, _, shouldCancel ->
            entered.countDown()
            while (!shouldCancel()) Thread.sleep(5)
            OllamaEnsureResult.Cancelled
        }
        val s = session(settings, probe, control)
        s.autoStartAllowedOnNextEnter = true
        val page = TargetPage(s)
        val component = page.component()
        page.onEnter()
        assertTrue(entered.await(2, TimeUnit.SECONDS))
        page.onLeave()
        waitEdt { control.ensureCalls.isNotEmpty() && control.ensureCalls.single().cancelCalls == 0 }
        Thread.sleep(60)
        assertFalse(page.canLeave())
        assertFalse(textsIn(component).any { it.contains("Ollama 0.40.7 answering") })
        assertEquals("cancelled wait must not re-probe", 0, probe.versionCalls.get())
    }

    fun testAutoStartOffNeverCallsEnsureOnTargetPage() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe(version = null)
        val control = onboardingControl()
        val s = session(settings, probe, control)
        val page = TargetPage(s)
        page.component()
        page.onEnter()
        waitEdt { probe.versionCalls.get() >= 1 }
        assertTrue(control.ensureCalls.isEmpty())
    }

    fun testVerifyPageAutoStartGateAndExplicitRunOverride() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val control = onboardingControl()
        control.ensureResult = OllamaEnsureResult.Failed("boom")

        val probe = FakeHardwareProbe(version = null, tags = null)
        val s = session(settings, probe, control)
        s.autoStartAllowedOnNextEnter = true
        val page = VerifyPage(s)
        val component = page.component()
        page.onEnter()
        waitEdt {
            control.ensureCalls.size == 1 &&
                textsIn(component).any { it.contains("Not working yet: Could not start Ollama: boom") }
        }
        val run = findAccessible(component, "LocalizePipe.Onboarding.Verify.Run") as JButton
        assertTrue(run.isEnabled)

        // Startup initial suppression skips auto-start on entry, but explicit Run still tries it.
        val suppressedControl = onboardingControl()
        suppressedControl.ensureResult = OllamaEnsureResult.Failed("explicit-boom")
        val suppressedProbe = FakeHardwareProbe(version = null, tags = null)
        val suppressedSession = session(settings, suppressedProbe, suppressedControl)
        suppressedSession.autoStartAllowedOnNextEnter = false
        val suppressedPage = VerifyPage(suppressedSession)
        val suppressedComponent = suppressedPage.component()
        suppressedPage.onEnter()
        waitEdt { textsIn(suppressedComponent).any { it.contains("Not working yet:") } }
        assertTrue("initial auto-opened Verify entry must not spawn", suppressedControl.ensureCalls.isEmpty())
        val suppressedRun = findAccessible(suppressedComponent, "LocalizePipe.Onboarding.Verify.Run") as JButton
        suppressedRun.doClick()
        waitEdt {
            suppressedControl.ensureCalls.size == 1 &&
                textsIn(suppressedComponent).any { it.contains("Not working yet: Could not start Ollama: explicit-boom") }
        }
    }

    fun testOnboardingModelsDownloadUsesSessionProcessControlTrigger() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val probe = FakeHardwareProbe()
        val control = onboardingControl()
        control.ensureResult = OllamaEnsureResult.Failed("download-boom")
        val s = session(settings, probe, control)
        val page = ModelsPage(s)
        page.installedTagsOverride = emptySet()
        val component = page.component()
        page.onEnter()
        val action = findAccessible(component, "LocalizePipe.Models.Action.translategemma-12b") as JButton
        waitEdt { action.isEnabled }
        action.doClick()
        waitEdt { control.ensureCalls.size == 1 }
        // The gate ran inside the background task before any download.
        assertEquals("http://127.0.0.1:11434", control.ensureCalls.single().baseUrl)
        page.dispose()
    }

    fun testReenteringTargetPageReseedsAutoStartCheckboxFromStoredSetting() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe(version = "0.40.7")
        val s = session(settings, probe, onboardingControl())
        val page = TargetPage(s)
        val component = page.component()
        val check = findAccessible(component, "LocalizePipe.Onboarding.AutoStartOllama") as JCheckBox
        assertFalse(check.isSelected)
        page.onEnter()
        waitEdt { probe.versionCalls.get() >= 1 }
        check.doClick()
        assertTrue("toggle is allowed on the page before commit", check.isSelected)
        page.onLeave()
        page.onEnter()
        waitEdt { probe.versionCalls.get() >= 2 }
        assertFalse("Back/Continue must re-seed the stored false value", check.isSelected)

        settings.setAutoStartLocalOllamaEnabledFromUi(true)
        page.onLeave()
        page.onEnter()
        waitEdt { probe.versionCalls.get() >= 3 }
        assertTrue("re-entry must seed stored true", check.isSelected)
        check.doClick()
        assertFalse(check.isSelected)
        page.onLeave()
        page.onEnter()
        waitEdt { probe.versionCalls.get() >= 4 }
        assertTrue("uncommitted uncheck must not survive re-entry", check.isSelected)
    }

    fun testCredentialBearingStoredUrlIsNotEchoedInTargetOrVerifyMessages() {
        val settings = TranslationSettingsService().apply {
            ollamaBaseUrl = "http://user:secret@example.com:11434/?token=abc123"
        }
        val targetProbe = FakeHardwareProbe(version = null, tags = null)
        val targetSession = session(settings, targetProbe, null)
        val targetPage = TargetPage(targetSession)
        val targetComponent = targetPage.component()
        targetPage.applyVersion(null)
        val targetText = textsIn(targetComponent).joinToString(" ")
        assertTrue("unreachable copy should name the endpoint", targetText.contains("Nothing answers at "))
        assertFalse("credentials must not be echoed: $targetText", targetText.contains("user"))
        assertFalse("secret must not be echoed: $targetText", targetText.contains("secret"))
        assertFalse("query token must not be echoed: $targetText", targetText.contains("abc123"))

        val verifyProbe = FakeHardwareProbe(version = null, tags = null)
        val verifySession = session(settings, verifyProbe, null)
        val verifyPage = VerifyPage(verifySession)
        val verifyComponent = verifyPage.component()
        verifyPage.onEnter()
        waitEdt { textsIn(verifyComponent).any { it.contains("Not working yet:") } }
        val verifyText = textsIn(verifyComponent).joinToString(" ")
        assertTrue("failure should explain the unreachable endpoint", verifyText.contains("Nothing answers at "))
        assertFalse("credentials must not be echoed: $verifyText", verifyText.contains("user"))
        assertFalse("secret must not be echoed: $verifyText", verifyText.contains("secret"))
        assertFalse("query token must not be echoed: $verifyText", verifyText.contains("abc123"))
    }

    fun testVerifyPageLeaveCancelsInFlightVerificationPredicate() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe(version = "0.40.7", tags = setOf("translategemma:12b", "index-translate:9b"))
        val page = VerifyPage(session(settings, probe, null))
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val predicate = AtomicReference<() -> Boolean>()
        page.translateForTest = { shouldCancel ->
            predicate.set(shouldCancel)
            entered.countDown()
            while (!release.await(5, TimeUnit.MILLISECONDS)) {
                // Held until the test proves Back flipped the predicate.
            }
            "Einstellungen"
        }
        page.component()
        page.onEnter()
        assertTrue("verification translation should be in flight", entered.await(2, TimeUnit.SECONDS))
        val cancel = predicate.get()
        assertTrue("predicate captured", cancel != null)
        assertFalse("run starts uncancelled", cancel!!())
        page.onLeave()
        assertTrue("leaving Verify must cancel the in-flight verification", cancel())
        release.countDown()
    }

    fun testVerifyFailureMessageSanitizesCredentialsFromTranslationError() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe(version = "0.40.7", tags = setOf("translategemma:12b"))
        val page = VerifyPage(session(settings, probe, null))
        val component = page.component()
        page.translateForTest = {
            throw IllegalStateException(
                "Could not reach Ollama at http://user:secret@example.com:11434?token=abc123",
            )
        }
        page.onEnter()
        waitEdt { textsIn(component).any { it.contains("Not working yet:") } }
        val text = textsIn(component).joinToString(" ")
        assertTrue("failure should explain the reach error: $text", text.contains("Could not reach Ollama"))
        assertTrue("sanitized marker expected: $text", text.contains("[redacted]"))
        assertFalse("credentials must not be echoed: $text", text.contains("user"))
        assertFalse("secret must not be echoed: $text", text.contains("secret"))
        assertFalse("query token must not be echoed: $text", text.contains("abc123"))
    }

    fun testPassedVerifyReentryRestoresRunButtonAfterCancelledRerun() {
        val settings = TranslationSettingsService()
        val probe = FakeHardwareProbe(version = "0.40.7", tags = setOf("translategemma:12b"))
        val page = VerifyPage(session(settings, probe, null))
        val component = page.component()
        page.translateForTest = { "Einstellungen" }
        page.onEnter()
        waitEdt { textsIn(component).any { it.contains("Into German, answered in") } }
        val run = findAccessible(component, "LocalizePipe.Onboarding.Verify.Run") as JButton
        assertTrue("Run should be enabled after success", run.isEnabled)

        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val predicate = AtomicReference<() -> Boolean>()
        page.translateForTest = { shouldCancel ->
            predicate.set(shouldCancel)
            entered.countDown()
            while (!release.await(5, TimeUnit.MILLISECONDS)) {
                // Held until Back has cancelled this second run.
            }
            "Einstellungen"
        }
        run.doClick()
        assertTrue("second verification should start", entered.await(2, TimeUnit.SECONDS))
        val cancel = predicate.get()
        page.onLeave()
        assertTrue("leaving must cancel the second run", cancel != null && cancel())
        release.countDown()
        Thread.sleep(80)

        page.onEnter()
        assertTrue("re-entry after a passed verification must re-enable Run", run.isEnabled)
        val texts = textsIn(component)
        assertTrue("passed status must be restored: $texts", texts.any { it.contains("Into German, answered in") })
        assertFalse("stuck Translating status must not remain: $texts", texts.any { it.contains("Translating") })
    }

    private fun createWizardForTest(
        settings: TranslationSettingsService,
        probe: FakeHardwareProbe,
        control: OllamaProcessControl?,
        startAt: Page,
        autoOpened: Boolean,
    ): Pair<OnboardingWizard, JComponent> {
        val wizard = OnboardingWizard(
            project = project,
            store = OnboardingStore(),
            settings = settings,
            scanSettings = ProjectScanSettingsService(),
            startAt = startAt,
            processControl = control,
            autoOpened = autoOpened,
            probe = probe,
        )
        val method = com.intellij.openapi.ui.DialogWrapper::class.java.getDeclaredMethod("createCenterPanel")
        method.isAccessible = true
        val center = method.invoke(wizard) as JComponent
        return wizard to center
    }

    private fun disposeWizard(wizard: OnboardingWizard) {
        runCatching {
            val method = com.intellij.openapi.ui.DialogWrapper::class.java.getDeclaredMethod("dispose")
            method.isAccessible = true
            method.invoke(wizard)
        }
    }

    fun testStartupAutoOpenedWizardSuppressesTargetAutoStartOnInitialEntry() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val probe = FakeHardwareProbe(version = null)
        val control = onboardingControl()
        val (wizard, center) = createWizardForTest(settings, probe, control, Page.TARGET, autoOpened = true)
        try {
            waitEdt { probe.versionCalls.get() >= 1 }
            Thread.sleep(60)
            assertTrue(
                "startup auto-open must not spawn on its initial TARGET entry",
                control.ensureCalls.isEmpty(),
            )
            // Explicit Check again is a user action and permits auto-start.
            probe.version = "0.40.7"
            findButtonByText(center, "Check again").doClick()
            waitEdt { control.ensureCalls.size == 1 }
            assertEquals("http://127.0.0.1:11434", control.ensureCalls.single().baseUrl)
        } finally {
            disposeWizard(wizard)
        }
    }

    fun testStartupAutoOpenedWizardSuppressesVerifyAutoStartUntilExplicitRun() {
        val settings = TranslationSettingsService().apply {
            setAutoStartLocalOllamaEnabledFromUi(true)
        }
        val probe = FakeHardwareProbe(version = null, tags = emptySet())
        val control = onboardingControl()
        val (wizard, center) = createWizardForTest(settings, probe, control, Page.VERIFY, autoOpened = true)
        try {
            waitEdt { probe.tagsCalls.get() >= 1 }
            Thread.sleep(60)
            assertTrue(
                "startup auto-open must not spawn on its initial VERIFY entry",
                control.ensureCalls.isEmpty(),
            )
            val run = findAccessible(center, "LocalizePipe.Onboarding.Verify.Run") as JButton
            waitEdt { run.isEnabled }
            run.doClick()
            waitEdt { control.ensureCalls.size == 1 }
        } finally {
            disposeWizard(wizard)
        }
    }
}
