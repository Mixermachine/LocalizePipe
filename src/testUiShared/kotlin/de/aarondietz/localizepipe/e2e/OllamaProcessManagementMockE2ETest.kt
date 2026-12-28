package de.aarondietz.localizepipe.e2e

import com.intellij.driver.client.Driver
import com.intellij.driver.sdk.getToolWindow
import com.intellij.driver.sdk.openToolWindow
import com.intellij.driver.sdk.ui.Finder
import com.intellij.driver.sdk.ui.components.elements.checkBox
import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.awt.GraphicsEnvironment
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.time.Duration as JavaDuration
import java.util.concurrent.TimeUnit
import kotlin.time.Duration.Companion.seconds

/**
 * Mock-only E2E coverage for local Ollama process management UI, persistence, and lifecycle.
 *
 * The mock server supplies the external-daemon state. A guaranteed-missing absolute executable path
 * exercises the actionable not-found failure without touching the host Ollama installation. The test
 * builds a deterministic fake executable at runtime (a C# TCP stub on Windows, shell+node elsewhere;
 * missing toolchains fail the test loudly) and drives LocalizePipe's real owned-process Start/Stop,
 * onboarding auto-start, and stop-on-exit disposal against that stub; it never launches the real
 * Ollama binary.
 */
class OllamaProcessManagementMockE2ETest : BaseUiTest() {
    @Test
    fun processControlsPersistAndOnboardingStartFailureIsActionable() {
        val projectDir = copyFixture()
        val suffix = if (System.getProperty("os.name").lowercase().contains("win")) "ollama.exe" else "ollama"
        val missingExe = tempDir.resolve("missing-ollama-bin").resolve(suffix).toAbsolutePath().toString()
        val fake = createFakeOllama()
        var explicitPid: Long? = null
        var autoStartPid: Long? = null
        try {
        withOllamaProfile { profile ->
            val server = profile.mockServer!!
            val capturedOptions = mutableMapOf<String, ByteArray>()
            runWithIde(
                "OllamaProcessManagementMockE2E",
                projectDir,
                captureOptions = capturedOptions,
            ) { driver, frame ->
                val ui = driver.ui
                val wizardTitle = "LocalizePipe setup"

                // First-run wizard (mock running): the opt-in is offered under Prerequisites,
                // visible and unchecked by default, while Start is hidden because Ollama answers.
                ui.waitForDialog(wizardTitle, 90.seconds)
                waitForDialogText(driver, wizardTitle, "Welcome to LocalizePipe.")
                ui.waitForDialog(wizardTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForDialogText(driver, wizardTitle, "Prerequisites")
                waitForDialogText(driver, wizardTitle, "Ollama 0.35.0 answering")
                val autoStartCheckbox = ui.checkBox {
                    byAccessibleName("LocalizePipe.Onboarding.AutoStartOllama")
                }
                waitForCondition("onboarding auto-start checkbox is visible and enabled", 30.seconds) {
                    runCatching { autoStartCheckbox.present() && autoStartCheckbox.isEnabled() }.getOrDefault(false)
                }
                assertFalse(autoStartCheckbox.isSelected(), "auto-start must default unchecked in onboarding")
                assertFalse(
                    ui.x { byAccessibleName("LocalizePipe.Onboarding.StartOllama") }.present(),
                    "Start Ollama must be hidden while the mock daemon answers",
                )
                autoStartCheckbox.click()
                waitForCondition("onboarding auto-start checkbox toggles", 10.seconds) {
                    runCatching { autoStartCheckbox.isSelected() }.getOrDefault(false)
                }
                screenshot(driver, "onboarding-process-opt-in")
                // Not now/Skip does not commit the page edit (unit tests cover commit); this keeps
                // setup incomplete for the later explicit Finish setup scenario.
                dismissAutoOnboarding(driver)

                waitForIdeReady(frame)
                driver.openToolWindow("LocalizePipe")
                waitForCondition("LocalizePipe tool window is visible", 30.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }
                waitForCondition("initial scan shows four missing rows", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 4 | Locale rows: 4") }
                    }.getOrDefault(false)
                }
                val uiNow = driver.ui
                activateWindow(activeProjectName, force = true)
                uiNow.performActionButton("LocalizePipe.Toolbar.Settings", 60.seconds)
                waitForCondition("Settings controls appear", 60.seconds) {
                    runCatching { uiNow.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present() }
                        .getOrDefault(false)
                }
                activateWindow("Settings", force = true)
                expandAdvanced(uiNow)
                ensureSettingsControlVisible(driver, "LocalizePipe.Settings.AutoStartOllama")

                waitForCondition("settings process status shows external mock daemon", 30.seconds) {
                    processStatus(driver).contains("Ollama is already running (external)")
                }
                assertFalse(
                    uiNow.checkBox { byAccessibleName("LocalizePipe.Settings.AutoStartOllama") }.isSelected(),
                    "uncommitted onboarding toggle must not change stored settings",
                )
                assertTrue(
                    uiNow.checkBox { byAccessibleName("LocalizePipe.Settings.StopOwnedOllamaOnExit") }.isSelected(),
                    "stop-on-exit must default checked",
                )
                assertEquals("", uiNow.textFieldByAccessible("LocalizePipe.Settings.OllamaExecutablePath").text)

                // Persist all three controls through OK.
                setCheckBox(driver, "LocalizePipe.Settings.AutoStartOllama", true)
                setCheckBox(driver, "LocalizePipe.Settings.StopOwnedOllamaOnExit", false)
                val pathField = uiNow.textFieldByAccessible("LocalizePipe.Settings.OllamaExecutablePath")
                ensureSettingsControlVisible(driver, "LocalizePipe.Settings.OllamaExecutablePath")
                pathField.setFocus()
                pathField.text = missingExe

                // Stop the mock daemon: passive refresh reports not-found without spawning anything.
                server.close()
                waitForCondition("missing executable is reported after refresh", 30.seconds) {
                    processStatus(driver) == "Ollama executable not found"
                }
                screenshot(driver, "settings-process-missing-executable")
                assertTrue(
                    uiNow.x { byAccessibleName("LocalizePipe.Settings.StopOllama") }.let {
                        it.present() && !it.isEnabled()
                    },
                    "Stop must remain disabled without an owned process",
                )
                ensureSettingsControlVisible(driver, "LocalizePipe.Settings.StartOllama")
                uiNow.waitForEnabledAccessible("LocalizePipe.Settings.StartOllama", 30.seconds)
                uiNow.clickAccessible("LocalizePipe.Settings.StartOllama")
                waitForCondition("explicit Start reports actionable not-found failure", 30.seconds) {
                    val status = processStatus(driver)
                    status.contains("Could not start Ollama:") && status.contains("Ollama executable not found")
                }
                screenshot(driver, "settings-process-start-failure")

                clickSettingsButton(driver, "OK", expectClose = true)

                // Reopen Settings: controls load the persisted values.
                activateWindow(activeProjectName, force = true)
                driver.ui.performActionButton("LocalizePipe.Toolbar.Settings", 60.seconds)
                waitForCondition("Settings controls reappear", 60.seconds) {
                    runCatching { driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present() }
                        .getOrDefault(false)
                }
                activateWindow("Settings", force = true)
                expandAdvanced(driver.ui)
                ensureSettingsControlVisible(driver, "LocalizePipe.Settings.AutoStartOllama")
                waitForCondition("persisted process controls reloaded", 30.seconds) {
                    runCatching {
                        driver.ui.checkBox { byAccessibleName("LocalizePipe.Settings.AutoStartOllama") }.isSelected() &&
                            !driver.ui.checkBox { byAccessibleName("LocalizePipe.Settings.StopOwnedOllamaOnExit") }.isSelected() &&
                            driver.ui.textFieldByAccessible("LocalizePipe.Settings.OllamaExecutablePath").text == missingExe
                    }.getOrDefault(false)
                }
                clickSettingsButton(driver, "Cancel", expectClose = true)
                activateWindow(activeProjectName, force = true)

                // Open setup manually: auto-start is enabled with a missing executable, so Target
                // Prerequisites shows the failure, keeps install guidance visible, and still
                // offers the explicit Start Ollama button.
                driver.ui.performActionButton("LocalizePipe.Toolbar.FinishSetup", 60.seconds)
                val wizard = driver.ui.waitForDialog(wizardTitle, 60.seconds)
                waitForCondition("setup wizard opened at a known page", 30.seconds) {
                    val texts = dialogTexts(driver, wizardTitle)
                    texts.any { it.contains("Welcome to LocalizePipe.") } ||
                        texts.any { it.contains("Prerequisites") } ||
                        texts.any { it.contains("How should LocalizePipe choose models") }
                }
                if (dialogTexts(driver, wizardTitle).any { it.contains("Welcome to LocalizePipe.") }) {
                    wizard.clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                } else if (dialogTexts(driver, wizardTitle).any { it.contains("How should LocalizePipe choose models") }) {
                    wizard.clickEnabledAccessible("LocalizePipe.Onboarding.Back")
                }
                waitForDialogText(driver, wizardTitle, "Prerequisites")
                waitForCondition("onboarding auto-start failure is visible", 30.seconds) {
                    val text = normalizedDialogText(driver, wizardTitle)
                    text.contains("Could not start Ollama:") && text.contains("Ollama executable not found")
                }
                val onboardingStatus = normalizedDialogText(driver, wizardTitle)
                assertTrue(
                    onboardingStatus.contains("Could not start Ollama:") &&
                        onboardingStatus.contains("Ollama executable not found"),
                    "Prerequisites must show the start error: $onboardingStatus",
                )
                assertTrue(
                    onboardingStatus.contains("LocalizePipe needs Ollama"),
                    "install guidance must remain visible after start failure",
                )
                assertFalse(
                    driver.ui.x { byAccessibleName("LocalizePipe.Onboarding.Next") }.isEnabled(),
                    "Continue must stay disabled while Ollama is unreachable",
                )
                assertTrue(
                    driver.ui.checkBox { byAccessibleName("LocalizePipe.Onboarding.AutoStartOllama") }.isSelected(),
                    "onboarding checkbox must reflect the stored opt-in",
                )
                driver.ui.waitForEnabledAccessible("LocalizePipe.Onboarding.StartOllama", 30.seconds)
                screenshot(driver, "onboarding-process-start-failure")
                driver.ui.clickAccessible("LocalizePipe.Onboarding.StartOllama")
                waitForCondition("explicit onboarding Start fails with actionable message", 30.seconds) {
                    val text = normalizedDialogText(driver, wizardTitle)
                    text.contains("Could not start Ollama:") && text.contains("Ollama executable not found")
                }
                driver.ui.waitForDialog(wizardTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                val skipDialog = driver.ui.waitForDialog("Skip setup?", 30.seconds)
                skipDialog.x { byVisibleText("Skip setup") }.click()
                waitForCondition("wizard closes after Skip setup", 30.seconds) {
                    !driver.ui.isDialogOpen(wizardTitle) && !driver.ui.isDialogOpen("Skip setup?")
                }

                if (fake != null) {
                    // Real LocalizePipe process lifecycle against a deterministic fake executable:
                    // explicit Start/Stop owns and terminates the process, then manual Finish setup
                    // auto-starts a new owned process that IDE exit must stop.
                    activateWindow(activeProjectName, force = true)
                    driver.ui.performActionButton("LocalizePipe.Toolbar.Settings", 60.seconds)
                    waitForCondition("Settings controls reappear for lifecycle", 60.seconds) {
                        runCatching { driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present() }
                            .getOrDefault(false)
                    }
                    activateWindow("Settings", force = true)
                    expandAdvanced(driver.ui)
                    ensureSettingsControlVisible(driver, "LocalizePipe.Settings.OllamaExecutablePath")
                    val fakePathField = driver.ui.textFieldByAccessible("LocalizePipe.Settings.OllamaExecutablePath")
                    fakePathField.setFocus()
                    fakePathField.text = fake.executable.toString()
                    setCheckBox(driver, "LocalizePipe.Settings.StopOwnedOllamaOnExit", true)
                    waitForCondition("fake executable is recognized and not running", 30.seconds) {
                        processStatus(driver) == "Ollama is not running"
                    }
                    ensureSettingsControlVisible(driver, "LocalizePipe.Settings.StartOllama")
                    driver.ui.waitForEnabledAccessible("LocalizePipe.Settings.StartOllama", 30.seconds)
                    driver.ui.clickAccessible("LocalizePipe.Settings.StartOllama")
                    waitForCondition("explicit Start owns the fake Ollama process", 30.seconds) {
                        processStatus(driver) == "Ollama running (started by LocalizePipe) at http://127.0.0.1:11434"
                    }
                    waitForCondition("fake Ollama serves /api/version", 20.seconds) { httpVersion() == "0.40.7" }
                    val explicitNow = readFakePid(fake)
                    explicitPid = explicitNow
                    assertTrue(isPidAlive(explicitNow), "owned fake process must be alive after Start")
                    assertFalse(
                        driver.ui.x { byAccessibleName("LocalizePipe.Settings.StartOllama") }.isEnabled(),
                        "Start must be disabled while owned on the displayed endpoint",
                    )
                    assertTrue(
                        driver.ui.x { byAccessibleName("LocalizePipe.Settings.StopOllama") }.isEnabled(),
                        "Stop must be enabled while owned",
                    )
                    screenshot(driver, "settings-process-owned-running")
                    ensureSettingsControlVisible(driver, "LocalizePipe.Settings.StopOllama")
                    driver.ui.clickAccessible("LocalizePipe.Settings.StopOllama")
                    waitForCondition("Stop returns to not running", 30.seconds) {
                        processStatus(driver) == "Ollama is not running"
                    }
                    waitForCondition("owned fake process is terminated and port is free", 20.seconds) {
                        !isPidAlive(explicitPid) && httpVersion() == null
                    }
                    screenshot(driver, "settings-process-owned-stopped")
                    clickSettingsButton(driver, "OK", expectClose = true)
                    runCatching { Files.deleteIfExists(fake.pidFile) }

                    // Manual Finish setup with stored auto-start enabled starts a new owned process.
                    activateWindow(activeProjectName, force = true)
                    driver.ui.performActionButton("LocalizePipe.Toolbar.FinishSetup", 60.seconds)
                    val wizard2 = driver.ui.waitForDialog(wizardTitle, 60.seconds)
                    waitForCondition("setup wizard opened for auto-start", 30.seconds) {
                        val texts = dialogTexts(driver, wizardTitle)
                        texts.any { it.contains("Welcome to LocalizePipe.") } ||
                            texts.any { it.contains("Prerequisites") } ||
                            texts.any { it.contains("How should LocalizePipe choose models") }
                    }
                    if (dialogTexts(driver, wizardTitle).any { it.contains("Welcome to LocalizePipe.") }) {
                        wizard2.clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                    } else if (dialogTexts(driver, wizardTitle).any { it.contains("How should LocalizePipe choose models") }) {
                        wizard2.clickEnabledAccessible("LocalizePipe.Onboarding.Back")
                    }
                    waitForDialogText(driver, wizardTitle, "Prerequisites")
                    waitForDialogText(driver, wizardTitle, "Ollama 0.40.7 answering", 45.seconds)
                    waitForCondition("auto-started fake serves /api/version", 20.seconds) { httpVersion() == "0.40.7" }
                    val autoStartNow = readFakePid(fake)
                    autoStartPid = autoStartNow
                    assertTrue(isPidAlive(autoStartNow), "auto-started fake process must be alive")
                    assertTrue(
                        driver.ui.x { byAccessibleName("LocalizePipe.Onboarding.Next") }.isEnabled(),
                        "auto-start answering must unlock Continue",
                    )
                    assertTrue(
                        driver.ui.checkBox { byAccessibleName("LocalizePipe.Onboarding.AutoStartOllama") }.isSelected(),
                        "onboarding checkbox must reflect stored opt-in",
                    )
                    assertFalse(
                        driver.ui.x { byAccessibleName("LocalizePipe.Onboarding.StartOllama") }.present(),
                        "Start must be hidden once auto-start answered",
                    )
                    screenshot(driver, "onboarding-process-auto-started")
                    driver.ui.waitForDialog(wizardTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                    val skip2 = driver.ui.waitForDialog("Skip setup?", 30.seconds)
                    skip2.x { byVisibleText("Skip setup") }.click()
                    waitForCondition("wizard closes and keeps owned process", 30.seconds) {
                        !driver.ui.isDialogOpen(wizardTitle) && !driver.ui.isDialogOpen("Skip setup?")
                    }
                    assertTrue(isPidAlive(autoStartNow), "owned process must survive wizard close")
                }
            }
            val settingsXml = capturedOptions["localizepipe.xml"]?.toString(StandardCharsets.UTF_8)
            assertTrue(settingsXml != null, "localizepipe.xml must be saved after Settings OK: ${capturedOptions.keys}")
            assertTrue(settingsXml!!.contains("ollamaAutoStartEnabled"), "auto-start flag not persisted: $settingsXml")
            assertTrue(settingsXml.contains("ollamaExecutablePath"), "executable path not persisted: $settingsXml")
            val autoStartOption = Regex("""option name="ollamaAutoStartEnabled" value="true"""").containsMatchIn(settingsXml)
            assertTrue(autoStartOption, "auto-start true option missing: $settingsXml")
            val autoPid = autoStartPid
            val explicitFinal = explicitPid
            if (fake != null && autoPid != null) {
                assertTrue(
                    settingsXml.contains(fake.executable.toString()),
                    "configured fake executable path missing: $settingsXml",
                )
                // stop-on-exit is true (the default), so the platform omits the default-valued option.
                val stopExitFalse = Regex("""option name="ollamaStopOwnedOnExit" value="false"""").containsMatchIn(settingsXml)
                assertFalse(stopExitFalse, "stop-on-exit must not be persisted false: $settingsXml")
                waitForCondition("owned fake process stopped on IDE exit", 30.seconds) {
                    !isPidAlive(autoPid) && httpVersion() == null
                }
                assertTrue(
                    explicitFinal != null && !isPidAlive(explicitFinal),
                    "explicitly stopped fake process must stay dead",
                )
            } else {
                assertTrue(settingsXml.contains(missingExe), "configured executable path value missing: $settingsXml")
                assertTrue(settingsXml.contains("ollamaStopOwnedOnExit"), "stop-on-exit false option not persisted: $settingsXml")
                val stopExitFalse = Regex("""option name="ollamaStopOwnedOnExit" value="false"""").containsMatchIn(settingsXml)
                assertTrue(stopExitFalse, "stop-on-exit false option missing: $settingsXml")
            }
        }
        } finally {
            if (fake != null) {
                runCatching {
                    Files.readString(fake.pidFile).trim().toLongOrNull()?.let { pid ->
                        ProcessHandle.of(pid).ifPresent { if (it.isAlive) it.destroyForcibly() }
                    }
                }
                fake.close()
            }
        }
    }

    private fun processStatus(driver: Driver): String =
        runCatching {
            driver.ui.x { byAccessibleName("LocalizePipe.Settings.OllamaProcessStatus") }
                .getAllTexts().joinToString(" ") { it.text }.trim()
        }.getOrDefault("")

    private fun expandAdvanced(ui: Finder) {
        waitForCondition("Advanced toggle is enabled", 30.seconds) {
            runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }.let {
                    it.present() && it.isEnabled()
                }
            }.getOrDefault(false)
        }
        repeat(8) { attempt ->
            val selected = runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }.isSelected()
            }.getOrDefault(false)
            if (selected) return@repeat
            val toggle = ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }
            if (attempt < 3) {
                runCatching {
                    toggle.setFocus()
                    toggle.keyboard { space() }
                }
            } else {
                runCatching { toggle.click() }
            }
            Thread.sleep(250)
        }
        waitForCondition("Advanced disclosure is expanded", 30.seconds) {
            runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }.isSelected()
            }.getOrDefault(false)
        }
        waitForCondition("Advanced body controls are visible", 30.seconds) {
            runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.KeepModelLoaded") }
                    .withComponent { it.isShowing() }
            }.getOrDefault(false)
        }
    }

    private fun wheelSettings(driver: Driver, amount: Int) {
        val screen = GraphicsEnvironment.getLocalGraphicsEnvironment().maximumWindowBounds
        val anchor = java.awt.Point(screen.x + screen.width / 2, screen.y + screen.height / 2)
        runCatching { driver.ui.robot.moveMouse(anchor) }
        runCatching { driver.ui.robot.rotateMouseWheel(amount) }
        Thread.sleep(150)
    }

    private fun ensureSettingsControlVisible(driver: Driver, name: String) {
        val ui = driver.ui
        val screen = GraphicsEnvironment.getLocalGraphicsEnvironment().maximumWindowBounds
        var wheelSign = 1
        var unchanged = 0
        repeat(30) {
            val target = ui.x { byAccessibleName(name) }
            if (target.present()) {
                val location = runCatching { target.getLocationOnScreen() }.getOrNull()
                val size = runCatching {
                    target.withComponent { c ->
                        val b = c.getBounds()
                        java.awt.Dimension(b.width, b.height)
                    }
                }.getOrNull()
                if (location != null && size != null) {
                    val top = screen.y + 50
                    val bottom = screen.y + screen.height - 150
                    if (location.y >= top && location.y + size.height <= bottom) return
                    val before = location.y.toDouble()
                    val scrollDown = (location.y + size.height) > bottom
                    wheelSettings(driver, (if (scrollDown) 1 else -1) * 4 * wheelSign)
                    val afterLoc = runCatching { target.getLocationOnScreen() }.getOrNull()
                    val after = afterLoc?.y?.toDouble()
                    if (after != null) {
                        if (after == before) {
                            unchanged += 1
                            if (unchanged >= 2) {
                                wheelSign = -wheelSign
                                unchanged = 0
                            }
                        } else {
                            unchanged = 0
                            val movedUp = after < before
                            if ((scrollDown && !movedUp) || (!scrollDown && movedUp)) {
                                wheelSign = -wheelSign
                            }
                        }
                    }
                } else {
                    wheelSettings(driver, 4 * wheelSign)
                }
            } else {
                wheelSettings(driver, 4 * wheelSign)
            }
            Thread.sleep(100)
        }
        assertTrue(false, "Settings control $name could not be scrolled into view")
    }

    private fun setCheckBox(driver: Driver, name: String, selected: Boolean) {
        ensureSettingsControlVisible(driver, name)
        repeat(4) {
            val box = driver.ui.checkBox { byAccessibleName(name) }
            if (runCatching { box.present() && box.isSelected() == selected }.getOrDefault(false)) return
            runCatching {
                box.setFocus()
                Thread.sleep(80)
                if (box.isFocusOwner()) box.keyboard { space() }
            }
            Thread.sleep(150)
            if (runCatching { box.present() && box.isSelected() == selected }.getOrDefault(false)) return
        }
        val box = driver.ui.checkBox { byAccessibleName(name) }
        runCatching { box.click() }
        Thread.sleep(200)
        assertEquals(
            selected,
            runCatching { box.isSelected() }.getOrDefault(false),
            "Settings checkbox $name could not be set to $selected",
        )
    }

    private inner class FakeOllama(
        val directory: Path,
        val executable: Path,
        val pidFile: Path,
    ) : AutoCloseable {
        override fun close() {
            deleteTree(directory)
        }
    }

    private fun deleteTree(directory: Path) {
        runCatching {
            if (Files.exists(directory)) {
                Files.walk(directory).use { stream ->
                    stream.sorted(Comparator.reverseOrder()).forEach { runCatching { Files.deleteIfExists(it) } }
                }
            }
        }
    }

    private fun createFakeOllama(): FakeOllama? {
        val dir = Files.createTempDirectory("localizepipe-fake-ollama-")
        val pidFile = dir.resolve("fake-ollama.pid")
        val windows = System.getProperty("os.name").lowercase().contains("win")
        if (windows) {
            val csc = listOf(
                Path.of("C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"),
                Path.of("C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe"),
            ).firstOrNull { Files.isRegularFile(it) }
            if (csc == null) {
                deleteTree(dir)
                throw AssertionError("Windows E2E owned-process lifecycle requires csc.exe in the .NET Framework directory")
            }
            val exe = dir.resolve("fake-ollama.exe")
            val cs = dir.resolve("FakeOllama.cs")
            Files.writeString(cs, C_SHARP_FAKE, StandardCharsets.UTF_8)
            val process = ProcessBuilder(
                csc.toString(), "/nologo", "/target:winexe", "/out:$exe", cs.toString(),
            ).redirectErrorStream(true).start()
            val output = process.inputStream.use { it.readBytes().toString(StandardCharsets.UTF_8) }
            process.waitFor(30, TimeUnit.SECONDS)
            if (!Files.isRegularFile(exe)) {
                deleteTree(dir)
                throw AssertionError("fake Ollama C# compilation failed: ${output.take(500)}")
            }
            return FakeOllama(dir, exe, pidFile)
        }
        val nodeAvailable = runCatching {
            val probe = ProcessBuilder("node", "--version").redirectErrorStream(true).start()
            probe.inputStream.use { it.readBytes() }
            probe.waitFor(10, TimeUnit.SECONDS) && probe.exitValue() == 0
        }.getOrDefault(false)
        if (!nodeAvailable) {
            deleteTree(dir)
            throw AssertionError("Non-Windows E2E owned-process lifecycle requires node on PATH")
        }
        val executable = dir.resolve("fake-ollama")
        val js = dir.resolve("fake-ollama.js")
        Files.writeString(js, NODE_FAKE.replace("__PID_FILE__", jsStringLiteral(pidFile.toString())), StandardCharsets.UTF_8)
        Files.writeString(executable, "#!/bin/sh\nexec node \"$(dirname \"$0\")/fake-ollama.js\"\n", StandardCharsets.UTF_8)
        Files.setPosixFilePermissions(executable, PosixFilePermissions.fromString("rwxr-xr-x"))
        return FakeOllama(dir, executable, pidFile)
    }

    private fun jsStringLiteral(path: String): String =
        "'" + path.replace("\\", "\\\\").replace("'", "\\'") + "'"

    private fun readFakePid(fake: FakeOllama): Long {
        var pid: Long? = null
        waitForCondition("fake Ollama pid file written", 20.seconds) {
            val raw = runCatching { Files.readString(fake.pidFile).trim() }.getOrDefault("")
            pid = raw.toLongOrNull()
            pid != null
        }
        return requireNotNull(pid)
    }

    private fun isPidAlive(pid: Long): Boolean =
        ProcessHandle.of(pid).map { it.isAlive }.orElse(false)

    private fun httpVersion(): String? {
        return runCatching {
            val client = HttpClient.newBuilder().connectTimeout(JavaDuration.ofMillis(500)).build()
            val request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:11434/api/version"))
                .timeout(JavaDuration.ofSeconds(2)).GET().build()
            val response = client.send(request, HttpResponse.BodyHandlers.ofString())
            if (response.statusCode() != 200) return@runCatching null
            val match = Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(response.body())
            match?.groupValues?.get(1)
        }.getOrNull()
    }

    private companion object {
        val C_SHARP_FAKE = """
            using System;
            using System.Diagnostics;
            using System.IO;
            using System.Net;
            using System.Net.Sockets;
            using System.Reflection;
            using System.Text;

            class Program {
                static string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);

                static void Main(string[] args) {
                    string bind = Environment.GetEnvironmentVariable("OLLAMA_HOST");
                    if (string.IsNullOrEmpty(bind)) bind = "127.0.0.1:11434";
                    string host;
                    int port;
                    if (bind.StartsWith("[")) {
                        int idx = bind.IndexOf(']');
                        host = bind.Substring(1, idx - 1);
                        port = int.Parse(bind.Substring(idx + 2));
                    } else {
                        int idx = bind.LastIndexOf(':');
                        host = bind.Substring(0, idx);
                        port = int.Parse(bind.Substring(idx + 1));
                    }
                    File.WriteAllText(Path.Combine(exeDir, "fake-ollama.pid"), Process.GetCurrentProcess().Id.ToString());
                    TcpListener listener = new TcpListener(IPAddress.Parse(host), port);
                    listener.Start();
                    while (true) {
                        TcpClient client = listener.AcceptTcpClient();
                        try {
                            Handle(client);
                        } catch (Exception) {
                            try { client.Close(); } catch (Exception) { }
                        }
                    }
                }

                static void Handle(TcpClient client) {
                    using (client)
                    using (NetworkStream stream = client.GetStream()) {
                        byte[] buffer = new byte[8192];
                        int total = 0;
                        while (total < buffer.Length) {
                            int read = stream.Read(buffer, total, buffer.Length - total);
                            if (read <= 0) break;
                            total += read;
                            string sofar = Encoding.ASCII.GetString(buffer, 0, total);
                            if (sofar.Contains("\r\n\r\n")) break;
                        }
                        string text = Encoding.ASCII.GetString(buffer, 0, total);
                        string body;
                        string type = "application/json";
                        if (text.StartsWith("GET /api/version ")) {
                            body = "{\"version\":\"0.40.7\"}";
                        } else if (text.StartsWith("GET /api/tags ")) {
                            body = "{\"models\":[{\"name\":\"translategemma:12b\"},{\"name\":\"hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M\"}]}";
                        } else if (text.StartsWith("POST /api/generate ")) {
                            body = "{\"response\":\"Einstellungen\",\"done\":false}\n{\"response\":\"\",\"done\":true,\"eval_count\":5,\"eval_duration\":1000000000}\n";
                            type = "application/x-ndjson";
                        } else {
                            body = "{\"error\":\"not found\"}";
                        }
                        byte[] data = Encoding.UTF8.GetBytes(body);
                        string headers = "HTTP/1.1 200 OK\r\nContent-Type: " + type + "\r\nContent-Length: " + data.Length + "\r\nConnection: close\r\n\r\n";
                        byte[] head = Encoding.ASCII.GetBytes(headers);
                        stream.Write(head, 0, head.Length);
                        stream.Write(data, 0, data.Length);
                        stream.Flush();
                    }
                }
            }
        """.trimIndent()

        val NODE_FAKE = """
            const fs = require('fs');
            const http = require('http');
            const path = require('path');
            const pidFile = __PID_FILE__;
            fs.writeFileSync(pidFile, String(process.pid));
            const raw = process.env.OLLAMA_HOST || '127.0.0.1:11434';
            let host;
            let port;
            if (raw.startsWith('[')) {
              const i = raw.indexOf(']');
              host = raw.slice(1, i);
              port = Number(raw.slice(i + 2));
            } else {
              const i = raw.lastIndexOf(':');
              host = raw.slice(0, i);
              port = Number(raw.slice(i + 1));
            }
            const server = http.createServer((req, res) => {
              const send = (text, type) => {
                const data = Buffer.from(text);
                res.writeHead(200, { 'Content-Type': type || 'application/json', 'Content-Length': data.length });
                res.end(data);
              };
              if (req.method === 'GET' && req.url === '/api/version') {
                send('{"version":"0.40.7"}');
              } else if (req.method === 'GET' && req.url === '/api/tags') {
                send('{"models":[{"name":"translategemma:12b"},{"name":"hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M"}]}');
              } else if (req.url === '/api/generate') {
                req.on('data', () => {});
                req.on('end', () => send('{"response":"Einstellungen","done":false}\n{"response":"","done":true,"eval_count":5,"eval_duration":1000000000}\n', 'application/x-ndjson'));
              } else {
                res.writeHead(404);
                res.end('{}');
              }
            });
            server.listen(port, host);
            process.on('SIGTERM', () => process.exit(0));
            process.on('SIGINT', () => process.exit(0));
        """.trimIndent()
    }

}
