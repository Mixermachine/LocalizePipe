package de.aarondietz.localizepipe.e2e

import com.intellij.driver.client.Driver
import com.intellij.driver.sdk.ui.Finder
import com.intellij.driver.sdk.ui.components.UiComponent
import com.intellij.driver.sdk.ui.components.common.IdeaFrameUI
import com.intellij.driver.sdk.ui.components.common.ideFrame
import com.intellij.driver.sdk.ui.components.elements.ActionButtonUi
import com.intellij.driver.sdk.ui.components.elements.DialogUiComponent
import com.intellij.driver.sdk.ui.components.elements.JTextFieldUI
import com.intellij.driver.sdk.ui.components.elements.actionButton
import com.intellij.driver.sdk.ui.components.elements.dialog
import com.intellij.driver.sdk.ui.components.elements.textField
import com.intellij.driver.sdk.ui.ui
import com.intellij.driver.sdk.waitFor
import com.intellij.ide.starter.driver.engine.runIdeWithDriver
import com.intellij.ide.starter.plugins.PluginConfigurator
import com.intellij.ide.starter.runner.Starter
import org.junit.jupiter.api.io.TempDir
import java.awt.GraphicsEnvironment
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

/**
 * Shared Starter + Driver harness. Target-specific Starter APIs live in TargetIdeAdapter, which is
 * compiled separately in `testUi` (2026.1) and `testUiCurrent` (2026.3.2).
 */
abstract class BaseUiTest {
    @field:TempDir
    lateinit var tempDir: Path
    private var activeTestName: String = "test"
    protected var activeProjectName: String = ""
    private var lastActivatedTitle: String? = null
    private var lastActivatedAt: Long = 0L
    private var activeIdeLog: Path? = null
    private var activeConfigDir: Path? = null

    internal fun activeConfigDirectory(): Path? = activeConfigDir

    internal fun activeIdeLogPath(): String? = activeIdeLog?.toString()

    internal fun ideLogTail(maxLines: Int = 60): String {
        val path = activeIdeLog ?: return "no active IDE log path"
        val lines = runCatching {
            Files.readAllLines(path).takeLast(maxLines).joinToString("\n")
        }.getOrElse { "(IDE log unavailable at $path: ${it.message})" }
        val bounded = if (lines.length > 8000) lines.takeLast(8000) else lines
        return "path=$path\n$bounded"
    }

    protected fun copyFixture(): Path =
        UiTestFixtures.copyFixture(tempDir.resolve("basic-android-project"))

    internal fun withOllamaProfile(
        configureMock: (MockOllamaServer) -> Unit = {},
        block: (E2eOllamaProfile) -> Unit,
    ) {
        val profile: E2eOllamaProfile = when (E2eOllamaMode.current()) {
            E2eOllamaMode.MOCK -> MockOllamaProfile(this, configureMock)
            E2eOllamaMode.REAL -> RealOllamaProfile(this)
        }
        profile.use { active ->
            active.start()
            block(active)
        }
    }

    protected fun runWithIde(
        testName: String,
        projectDir: Path,
        freshConfig: Boolean = true,
        restoreOptions: Map<String, ByteArray> = emptyMap(),
        captureOptions: MutableMap<String, ByteArray>? = null,
        block: (Driver, IdeaFrameUI) -> Unit,
    ) {
        val pluginPath = Path.of(
            requireNotNull(System.getProperty("path.to.build.plugin")) {
                "path.to.build.plugin system property is missing; run via the testUi/testUiCurrent Gradle task"
            },
        )
        check(Files.isRegularFile(pluginPath)) { "Plug-in archive does not exist at $pluginPath" }
        val version = requireNotNull(System.getProperty("ide.test.version")) {
            "ide.test.version system property is missing"
        }
        TargetIdeAdapter.validateVersion(version)
        TargetIdeAdapter.installFailOnIdeFailure()

        val watchdogSeconds = System.getProperty("localizepipe.e2e.watchdog.seconds")
            ?.trim()?.toLongOrNull()?.coerceAtLeast(30L) ?: 900L
        val watchdog = Executors.newSingleThreadScheduledExecutor { runnable ->
            Thread(runnable, "e2e-watchdog-$testName").apply { isDaemon = true }
        }
        watchdog.schedule(
            {
                System.err.println("[e2e] WATCHDOG TIMEOUT after ${watchdogSeconds}s in $testName; halting test worker")
                runCatching {
                    val dir = screenshotDirectory().resolve("raw_logs")
                    Files.createDirectories(dir)
                    Files.writeString(
                        dir.resolve("watchdog-timeout-${TargetIdeAdapter.TARGET_TOKEN}-${activeTestName}.txt"),
                        "test=$testName timeoutSeconds=$watchdogSeconds\n",
                    )
                }
                // Kill spawned IDE child processes before halting the hung test worker so a
                // timed-out test cannot leave an orphan IDE or block Gradle teardown.
                runCatching {
                    ProcessHandle.current().descendants().forEach { child ->
                        runCatching { child.destroyForcibly() }
                    }
                }
                Runtime.getRuntime().halt(124)
            },
            watchdogSeconds,
            TimeUnit.SECONDS,
        )

        try {
        val ollamaMode = E2eOllamaMode.current()
        val contextName = if (ollamaMode == E2eOllamaMode.REAL) {
            "$testName-RealOllama-${TargetIdeAdapter.TARGET_TOKEN}"
        } else {
            "$testName-${TargetIdeAdapter.TARGET_TOKEN}"
        }
        val context = Starter.newContext(
            testName = contextName,
            testCase = TargetIdeAdapter.testCase(projectDir, version),
        )
        context.applyVMOptionsPatch {
            withXmx(2048)
            addSystemProperty("idea.trust.all.projects", true)
            addSystemProperty("ide.show.tips.on.startup.default.value", false)
            // Pin JVM/UI locale selectors to English regardless of host locale.
            addSystemProperty("user.language", "en")
            addSystemProperty("user.country", "US")
            // Unrelated bundled paid plugin; its component serialization races with the
            // project-opening Gradle import when the onboarding state is flushed and logs a
            // platform SEVERE. LocalizePipe depends on platform/xml/vcs modules only.
            addSystemProperty("idea.suppressed.plugins.id", "org.jetbrains.completion.full.line,Docker")
        }
        TargetIdeAdapter.prepareContext(context)
        val candidateLog = runCatching { context.paths.testHome.resolve("log/idea.log") }.getOrNull()
            ?: context.paths.configDir.parent.resolve("log/idea.log")
        activeIdeLog = candidateLog
        val optionsDir = context.paths.configDir.resolve("options")
        Files.createDirectories(optionsDir)
        activeConfigDir = context.paths.configDir
        val onboardingState = optionsDir.resolve("localizepipe-onboarding.xml")
        val appSettings = optionsDir.resolve("localizepipe.xml")
        // Fresh-install contract: Starter 261 wipes the context config per run, while Starter
        // 263 keeps it; remove any previous first-run decision explicitly for both targets.
        if (freshConfig) {
            Files.deleteIfExists(onboardingState)
            Files.deleteIfExists(appSettings)
        }
        if (ollamaMode == E2eOllamaMode.MOCK) {
            println(
                "[e2e-mock-ollama] fresh config appSettingsPresent=${Files.exists(appSettings)} " +
                    "onboardingPresent=${Files.exists(onboardingState)} productDefaultTimeoutSeconds=45 " +
                    "context=$contextName",
            )
        }
        if (ollamaMode == E2eOllamaMode.REAL) {
            // Controlled preflight seed only: the product default timeout is 45 s and would
            // expire before the first cold real model load can finish. The fixture is deleted
            // in teardown so no run leaks a raised timeout into later runs.
            Files.writeString(
                appSettings,
                """
                <application>
                  <component name="LocalizePipeTranslationSettings">
                    <option name="timeoutSeconds" value="${RealOllamaPreflight.PRODUCT_TIMEOUT_SECONDS}" />
                  </component>
                </application>
                """.trimIndent() + "\n",
            )
            println(
                "[e2e-real-ollama] seeded app settings timeoutSeconds=" +
                    "${RealOllamaPreflight.PRODUCT_TIMEOUT_SECONDS} at $appSettings " +
                    "context=$contextName",
            )
        }
        PluginConfigurator(context).installPluginFromPath(pluginPath)
        if (ollamaMode == E2eOllamaMode.MOCK && restoreOptions.isNotEmpty()) {
            // Restart-persistence simulation: restore the options snapshot captured from the
            // previous launch before the IDE starts (needed on Starter targets that reset config).
            restoreOptions.forEach { (name, bytes) ->
                Files.write(optionsDir.resolve(name), bytes)
            }
        }

        activeTestName = testName
        activeProjectName = projectDir.fileName.toString()
        val run = context.runIdeWithDriver()
        try {
            run.useDriverAndCloseIde {
                try {
                    // Do not wait for indicators before the block: the modal first-run onboarding
                    // dialog can open during project startup and blocks Gradle import/indicator
                    // completion until it is answered. Each scenario calls waitForIdeReady(frame)
                    // once the dialog is closed (or after finishing the wizard).
                    val frame = ideFrame { }
                    // Do not resize the frame here: the first-run modal wizard may already be
                    // opening inside the startup write action. Frame maximization happens in
                    // waitForIdeReady after the wizard is dismissed/finished; dialog screenshots
                    // are cropped to the active dialog window anyway.
                    block(this, frame)
                } catch (failure: Throwable) {
                    runCatching { screenshot(this, "$testName-failure") }
                    throw failure
                }
            }
        } finally {
            // Retain raw per-run IDE logs before Starter reuse can overwrite them. Starter 261
            // exposes the log at the direct testHome/log path; Starter 263 nests the run under a
            // project-name/hash directory, so fall back to the newest idea.log under testHome.
            val directLog = activeIdeLog
            val log = if (directLog != null && Files.isRegularFile(directLog)) {
                directLog
            } else {
                val root = runCatching { context.paths.testHome }.getOrNull()
                root?.let { testHome ->
                    runCatching {
                        Files.walk(testHome, 8).use { stream ->
                            stream.filter { candidate ->
                                Files.isRegularFile(candidate) &&
                                    candidate.fileName.toString() == "idea.log" &&
                                    candidate.parent?.fileName?.toString() == "log"
                            }.max(
                                Comparator.comparingLong { candidate ->
                                    runCatching { Files.getLastModifiedTime(candidate).toMillis() }.getOrDefault(0L)
                                },
                            ).orElse(null)
                        }
                    }.getOrNull()
                }
            }
            if (log != null) {
                runCatching {
                    val rawDir = screenshotDirectory().resolve("raw_logs")
                    Files.createDirectories(rawDir)
                    val safe = "${TargetIdeAdapter.TARGET_TOKEN}_${testName}_${System.currentTimeMillis()}.log"
                    Files.copy(log, rawDir.resolve(safe), java.nio.file.StandardCopyOption.REPLACE_EXISTING)
                    println("[e2e] retained raw IDE log raw_logs/$safe")
                }.onFailure { System.err.println("[e2e] raw IDE log retention failed: ${it.message}") }
            } else if (directLog != null) {
                System.err.println("[e2e] raw IDE log retention failed: no idea.log found for " + testName)
            }
            if (captureOptions != null) {
                listOf("localizepipe-onboarding.xml", "localizepipe.xml").forEach { name ->
                    val file = optionsDir.resolve(name)
                    if (Files.isRegularFile(file)) captureOptions[name] = Files.readAllBytes(file)
                }
            }
            if (freshConfig) {
                runCatching { Files.deleteIfExists(appSettings) }
                runCatching { Files.deleteIfExists(onboardingState) }
            }
            activeIdeLog = null
            activeConfigDir = null
        }
        } finally {
            // Always cancel the watchdog even if context setup or runIdeWithDriver fails before
            // entering the inner try/finally; otherwise it could halt the suite later.
            watchdog.shutdownNow()
        }
    }

    protected fun waitForIdeReady(frame: IdeaFrameUI) {
        TargetIdeAdapter.waitForIndicators(frame)
        maximizeIdeFrame(frame)
        runCatching { frame.toFront() }
        runCatching { frame.ensureFocused() }
        activateWindow(activeProjectName, force = true)
        // Raise the frame first so balloon closing (which physically clicks the IDE popup)
        // targets the IDE window instead of a visible console, and the window title is ready.
        dismissTransientNotifications(frame.driver)
    }

    private fun maximizeIdeFrame(frame: IdeaFrameUI) {
        // Fill the display so full-screen Driver captures show only the IDE (and its dialogs),
        // not whatever developer desktop window sits in the margins around Starter's default
        // 1400x872 frame.
        runCatching {
            val bounds = GraphicsEnvironment.getLocalGraphicsEnvironment().maximumWindowBounds
            if (bounds.width > 0 && bounds.height > 0) frame.setBounds(bounds)
        }
    }

    /**
     * 2026.3.2's Ultimate product shows a trial promo balloon and a platform plugin-update
     * balloon over the tool-window toolbar/buttons; a balloon that stays visible intercepts the
     * real mouse click. Close only balloons identified by their exact body/title markers, using
     * the balloon's own close control (labeled "Close" for the trial promo; an unlabeled icon
     * with the platform "Close. Alt+click to close all notifications" tooltip for update
     * balloons). Unmatched balloons/notifications are left alone and accounted for in evidence.
     */
    protected fun dismissTransientNotifications(driver: Driver) {
        runCatching {
            val trialMarkers = listOf(
                "Your free 30-day trial has started!",
                "Your free Ultimate subscription trial is active",
            )
            val updateMarkers = listOf(
                "Cannot update plugin",
                "Unable to identify where LocalizePipe",
                "Update plugin",
                "Plugin update",
            )
            val closeTooltip = "Close. Alt+click to close all notifications"
            repeat(6) {
                val trialVisible = trialMarkers.any { marker ->
                    runCatching { driver.ui.x { byVisibleText(marker) }.present() }.getOrDefault(false)
                }
                val updateVisible = updateMarkers.any { marker ->
                    runCatching { driver.ui.x { byVisibleText(marker) }.present() }.getOrDefault(false)
                }
                if (!trialVisible && !updateVisible) return
                // Physical Driver clicks must land on the IDE balloon, never on whatever visible
                // window (for example the Gradle console) happens to be in front.
                runCatching { activateWindow(activeProjectName, force = true) }
                Thread.sleep(150)
                val selectors: List<() -> UiComponent?> = if (trialVisible) {
                    listOf(
                        { runCatching { driver.ui.x { byAccessibleName("Close") } }.getOrNull() },
                        { runCatching { driver.ui.x { byTooltip(closeTooltip) } }.getOrNull() },
                    )
                } else {
                    listOf({ runCatching { driver.ui.x { byTooltip(closeTooltip) } }.getOrNull() })
                }
                val closeAction = selectors.asSequence().mapNotNull { it() }.firstOrNull { action ->
                    runCatching { action.present() && action.isEnabled() }.getOrDefault(false)
                }
                if (closeAction != null) {
                    runCatching { closeAction.click() }
                    Thread.sleep(250)
                } else {
                    return
                }
            }
        }
    }

    /**
     * Clicks a dialog button near visible content without using a dialog title string. Needed for
     * dialogs whose title contains punctuation (e.g. "Translations for 'action_save'") that can
     * break title-based accessibility queries, and for dialogs scoped by content instead of title.
     */
    protected fun clickButtonNearVisibleText(
        driver: Driver,
        anchorText: String,
        buttonText: String,
        expectAnchorGone: Boolean = true,
        timeout: Duration = 30.seconds,
    ) {
        var button: UiComponent? = null
        waitForCondition("enabled '$buttonText' button near visible '$anchorText'", timeout) {
            val anchor = driver.ui.x { byVisibleText(anchorText) }
            if (!anchor.present()) return@waitForCondition false
            var node: UiComponent? = anchor
            var found: UiComponent? = null
            var depth = 0
            while (node != null && found == null && depth < 25) {
                val parent = runCatching { node.getParent() }.getOrNull()
                if (parent != null) {
                    val candidate = runCatching { parent.x { byVisibleText(buttonText) } }.getOrNull()
                    if (candidate != null && runCatching {
                            candidate.present() && candidate.isEnabled() && candidate.withComponent { component ->
                                component.getBounds().width > 0 && component.getBounds().height > 0
                            }
                        }.getOrDefault(false)
                    ) {
                        found = candidate
                    }
                }
                node = parent
                depth += 1
            }
            button = found
            found != null
        }
        button?.click() ?: error("Button '$buttonText' near '$anchorText' was not found")
        if (expectAnchorGone) {
            waitForCondition("content '$anchorText' closes after '$buttonText'", timeout) {
                !driver.ui.x { byVisibleText(anchorText) }.present()
            }
        }
    }

    /**
     * Raises the operating-system window for [title] before Driver sends real mouse/key events.
     * Throttled for the same title because Driver calls waitForDialog before each interaction.
     */
    protected fun activateWindow(title: String, force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && title == lastActivatedTitle && now - lastActivatedAt < 15_000L) return
        var activated = WindowActivation.activate(title)
        if (!activated) {
            // A modal target's DOM exists slightly before its native peer has a title and can be
            // raised; retry via Driver's wait primitive instead of sending clicks to a covering
            // window.
            runCatching {
                waitFor(
                    message = "activate window '$title'",
                    timeout = 2.seconds,
                    interval = 250.milliseconds,
                    errorMessage = { "window activation did not confirm for '$title'" },
                ) { WindowActivation.activate(title) }
            }.onSuccess { activated = true }
        }
        if (activated) {
            lastActivatedTitle = title
            lastActivatedAt = System.currentTimeMillis()
        } else {
            System.err.println("[e2e] window activation did not confirm for '$title'")
        }
    }

    protected fun screenshot(driver: Driver, name: String): Path {
        dismissTransientNotifications(driver)
        // Keep the IDEA frame above an always-on-top desktop terminal. When a modal dialog is
        // genuinely open, raise the dialog directly: trying to raise the owner frame first fails
        // while a modal wizard owns the foreground (e.g. Starter 2026.1 onboarding) and is
        // unnecessary because the dialog capture crops to the dialog window.
        val captureTitle = lastActivatedTitle
        val openDialogTitle = captureTitle?.takeIf { it != activeProjectName && runCatching {
            driver.ui.isDialogOpen(it)
        }.getOrDefault(false) }
        if (openDialogTitle != null) {
            activateWindow(openDialogTitle, force = true)
        } else {
            activateWindow(activeProjectName, force = true)
        }
        val dir = screenshotDirectory()
        Files.createDirectories(dir)
        val safeName = "${TargetIdeAdapter.TARGET_TOKEN}_${activeTestName}_$name"
            .replace(Regex("[^A-Za-z0-9_.-]"), "_")
        val container = dir.resolve("capture-$safeName-${System.nanoTime()}")
        Files.createDirectories(container)
        val returned = driver.takeScreenshot(container.toString())
        // Starter prefixes a sequence number to the requested directory and returns the actual
        // full_screen.png path (e.g. .../002_capture-.../full_screen.png).
        val produced = Path.of(returned)
        check(Files.isRegularFile(produced) && Files.size(produced) > 0L) {
            "Screenshot was not written (driver returned: $returned)"
        }
        val target = dir.resolve("$safeName.png").toAbsolutePath()
        val bounds = WindowActivation.foregroundWindowBounds()
        val cropped = bounds != null && cropScreenshot(produced, bounds, target)
        if (!cropped) {
            System.err.println(
                "[e2e] screenshot crop fallback for $safeName: foregroundWindowBounds=$bounds; " +
                    "saving full screenshot uncropped",
            )
            Files.move(produced, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        }
        runCatching { Files.deleteIfExists(produced) }
        runCatching { Files.deleteIfExists(produced.parent) }
        runCatching { Files.deleteIfExists(container) }
        return target
    }

    private fun cropScreenshot(source: Path, bounds: java.awt.Rectangle, target: Path): Boolean =
        runCatching {
            val image = javax.imageio.ImageIO.read(source.toFile()) ?: return@runCatching false
            val x = bounds.x.coerceAtLeast(0)
            val y = bounds.y.coerceAtLeast(0)
            val width = bounds.width.coerceAtMost(image.width - x)
            val height = bounds.height.coerceAtMost(image.height - y)
            if (width <= 0 || height <= 0) return@runCatching false
            javax.imageio.ImageIO.write(image.getSubimage(x, y, width, height), "png", target.toFile())
            true
        }.getOrDefault(false)

    protected fun screenshotDirectory(): Path =
        Path.of(System.getProperty("ui.test.screenshots.path", "build/reports/ui-test-screenshots"))
            .toAbsolutePath()

    internal fun waitForCondition(
        description: String,
        timeout: Duration = 60.seconds,
        interval: Duration = 250.milliseconds,
        condition: () -> Boolean,
    ) {
        var lastFailure: Throwable? = null
        waitFor(
            message = description,
            timeout = timeout,
            interval = interval,
            errorMessage = { lastFailure?.let { "$description: ${it.message}" } ?: description },
        ) {
            try {
                condition()
            } catch (e: Exception) {
                lastFailure = e
                false
            }
        }
    }

    /**
     * Opens the plugin Settings dialog and waits for its configurable controls. On Linux 2026.1 a
     * physical toolbar click is occasionally lost before modal focus settles; retry the click while
     * the dialog is still closed instead of letting one swallowed click consume the whole timeout.
     */
    protected fun openSettings(
        driver: Driver,
        timeout: Duration = 60.seconds,
        description: String = "Settings controls appear",
    ) {
        val deadlineNanos = System.nanoTime() + timeout.inWholeNanoseconds
        var clickAttempts = 0
        var lastError: Throwable? = null
        fun controlsPresent(): Boolean =
            runCatching {
                driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
            }.getOrDefault(false)

        while (true) {
            if (controlsPresent()) return
            val now = System.nanoTime()
            if (now >= deadlineNanos) break
            val dialogOpen = runCatching { driver.ui.isDialogOpen("Settings") }.getOrDefault(false)
            if (!dialogOpen && clickAttempts < 4) {
                activateWindow(activeProjectName, force = true)
                clickAttempts += 1
                if (clickAttempts > 1) {
                    System.err.println("[e2e] retrying Settings toolbar action (attempt $clickAttempts)")
                }
                runCatching {
                    driver.ui.performActionButton("LocalizePipe.Toolbar.Settings", 15.seconds)
                }.onFailure {
                    lastError = it
                    System.err.println("[e2e] Settings toolbar click attempt $clickAttempts failed: ${it.message}")
                }
            }
            val sliceDeadline = minOf(deadlineNanos, System.nanoTime() + 6_000_000_000L)
            while (System.nanoTime() < sliceDeadline) {
                if (controlsPresent()) return
                runCatching { Thread.sleep(250) }.onFailure {
                    Thread.currentThread().interrupt()
                    throw AssertionError("Interrupted while waiting for $description", it)
                }
            }
        }
        throw AssertionError(
            "$description: Settings controls did not appear within $timeout (toolbar click attempts=$clickAttempts)",
            lastError,
        )
    }

    protected fun waitForFile(
        path: Path,
        timeout: Duration = 60.seconds,
        description: String = "file $path exists",
        predicate: (Path) -> Boolean = { Files.isRegularFile(it) },
    ) {
        waitForCondition(description, timeout) { predicate(path) }
    }

    internal fun waitForText(
        scopeProvider: () -> UiComponent,
        expected: String,
        timeout: Duration = 30.seconds,
        substring: Boolean = true,
    ) {
        waitForCondition("text '$expected' visible on UI", timeout) {
            val texts = scopeProvider().getAllTexts().map { it.text }
            if (substring) texts.any { it.contains(expected) } else texts.any { it == expected }
        }
    }

    protected fun Finder.waitForAccessible(
        name: String,
        timeout: Duration = 30.seconds,
    ): UiComponent {
        waitForCondition("component with accessible name '$name'", timeout) {
            x { byAccessibleName(name) }.present()
        }
        return x { byAccessibleName(name) }
    }

    protected fun Finder.clickAccessible(name: String, timeout: Duration = 30.seconds) {
        waitForAccessible(name, timeout).click()
    }

    protected fun Finder.waitForEnabledAccessible(
        name: String,
        timeout: Duration = 30.seconds,
    ): UiComponent {
        waitForCondition("enabled component with accessible name '$name'", timeout) {
            val component = x { byAccessibleName(name) }
            component.present() && component.isEnabled()
        }
        return x { byAccessibleName(name) }
    }

    protected fun Finder.clickEnabledAccessible(name: String, timeout: Duration = 30.seconds) {
        waitForEnabledAccessible(name, timeout).click()
    }

    protected fun Finder.textFieldByAccessible(name: String, timeout: Duration = 30.seconds): JTextFieldUI {
        waitForAccessible(name, timeout)
        return textField { byAccessibleName(name) }
    }

    protected fun Finder.actionButtonByAccessible(name: String, timeout: Duration = 30.seconds): ActionButtonUi {
        waitForCondition("action button with accessible name '$name'", timeout) {
            x { byAccessibleName(name) }.present()
        }
        return actionButton { byAccessibleName(name) }
    }

    internal fun Finder.nudgeActionToolbar(
        name: String = "LocalizePipe.Toolbar.Rescan",
        tick: Int = 0,
    ) {
        runCatching {
            val anchor = x { byAccessibleName(name) }
            if (anchor.present()) {
                anchor.moveMouse(java.awt.Point(4 + (tick % 4), 4 + (tick % 3)))
            }
        }
    }

    protected fun Finder.performActionButton(name: String, timeout: Duration = 30.seconds) {
        dismissTransientNotifications(this.driver)
        var matchSummary = "no lookup performed"
        fun readyComponents(): List<UiComponent> {
            val components = xx { byAccessibleName(name) }.list()
            matchSummary = components.mapIndexed { index, component ->
                val present = runCatching { component.present() }.getOrNull()
                val enabled = runCatching { component.isEnabled() }.getOrNull()
                "#$index(present=$present,enabled=$enabled)"
            }.joinToString(", ").ifEmpty { "none" }
            return components.filter { component ->
                runCatching { component.present() && component.isEnabled() }.getOrDefault(false)
            }
        }
        var nudges = 0
        var waitTicks = 0
        try {
            waitForCondition("enabled action button '$name'", timeout) {
                val ready = readyComponents()
                if (ready.isEmpty()) {
                    if (waitTicks % 8 == 0) {
                        // Keep the IDE foreground while waiting: ActionToolbar presentations
                        // refresh lazily on foreground and pointer activity, and a transient
                        // notification/focus switch can otherwise leave a button stale-disabled.
                        runCatching { activateWindow(activeProjectName, force = true) }
                    }
                    if (nudges < 12) {
                        // Nudge the toolbar with harmless mouse movement (never a click).
                        nudgeActionToolbar("LocalizePipe.Toolbar.Rescan", nudges)
                        nudges += 1
                    }
                    waitTicks += 1
                }
                ready.isNotEmpty()
            }
        } catch (error: Throwable) {
            throw AssertionError(
                "Action button '$name' did not become enabled within $timeout; matches=[$matchSummary]",
                error,
            )
        }
        // Component-targeted posted click when the target driver SDK supports it (2026.3.2), not
        // physical screen-coordinate click: a toolbar can re-wrap actions on the BGT while the
        // physical mouse is in flight (Linux CI hit Languages instead of Locale readiness on
        // 2026.3.2), and ActionButtonUi.performAction would block synchronously for modal actions
        // (Settings) in a nested dialog loop. The 2026.1 driver SDK has no postClick; its physical
        // click remains supported by the stable-bounds wait below. Select the enabled match
        // explicitly: toolbar accessibility can expose a disabled duplicate wrapper alongside the
        // visible enabled button.
        val target = readyComponents().first()
        val postClick = runCatching {
            UiComponent::class.java.getMethod("postClick", java.awt.Point::class.java)
        }.getOrNull()
        if (postClick != null) {
            runCatching { postClick.invoke(target, *arrayOf<Any?>(null)) }
                .onFailure { throw AssertionError("Posted click failed for action button '$name'", it) }
            // posted clicks are asynchronous; let the IDE process the click so the next action
            // cannot race the resulting state transition.
            runCatching { driver.ui.robot.waitForIdle() }
            return
        }
        // Fallback for 2026.1: wait until the action button's bounds stop moving before clicking
        // so a toolbar re-wrap cannot turn the click into a different action.
        var previousBounds: java.awt.Rectangle? = null
        var stableChecks = 0
        waitForCondition("action button '$name' layout stable", timeout) {
            val bounds = runCatching {
                readyComponents().firstOrNull()?.withComponent { component -> component.getBounds() }
            }.getOrNull()
            if (bounds != null && bounds == previousBounds) {
                stableChecks += 1
            } else {
                stableChecks = 0
                previousBounds = bounds
            }
            stableChecks >= 2
        }
        readyComponents().first().click()
    }

    protected fun Finder.assertAccessibleAbsent(name: String, timeout: Duration = 5.seconds) {
        waitForCondition("accessible '$name' is absent", timeout) {
            !x { byAccessibleName(name) }.present()
        }
    }

    protected fun Finder.isDialogOpen(title: String): Boolean =
        runCatching { dialog(title = title).present() }.getOrDefault(false)

    /**
     * Gives a modal dialog keyboard focus before a real-key action (e.g. Escape). On Linux CI,
     * project-open can leave Java focus on the main frame while a modal dialog is visible; a
     * harmless requestFocus on a dialog control puts focus back on that dialog window.
     */
    protected fun focusDialogControl(
        driver: Driver,
        dialogTitle: String,
        accessibleName: String,
        timeout: Duration = 10.seconds,
    ) {
        val dialog = driver.ui.waitForDialog(dialogTitle, timeout)
        val anchor = dialog.x { byAccessibleName(accessibleName) }
        activateWindow(dialogTitle, force = true)
        runCatching { dialog.toFront() }
        waitForCondition("dialog control '$accessibleName' is focusable", timeout) {
            runCatching { anchor.present() && anchor.isEnabled() }.getOrDefault(false)
        }
        runCatching { anchor.withComponent { component -> component.requestFocus() } }
        var lastRetryAt = 0L
        waitForCondition("dialog control '$accessibleName' owns keyboard focus", timeout) {
            val focused = runCatching { anchor.isFocusOwner() || dialog.isFocused() }.getOrDefault(false)
            if (!focused) {
                val now = System.currentTimeMillis()
                if (now - lastRetryAt >= 2_000L) {
                    lastRetryAt = now
                    runCatching { activateWindow(dialogTitle, force = true) }
                    runCatching { anchor.withComponent { component -> component.requestFocus() } }
                }
            }
            focused
        }
    }

    protected fun Finder.waitForDialog(title: String, timeout: Duration = 30.seconds): DialogUiComponent {
        waitForCondition("dialog '$title' open", timeout) { isDialogOpen(title) }
        activateWindow(title)
        return dialog(title = title)
    }

    internal fun dialogTexts(driver: Driver, title: String): List<String> =
        runCatching { driver.ui.dialog(title = title).getAllTexts().map { it.text } }.getOrDefault(emptyList())

    /** All dialog texts joined with normalized whitespace, for sentences that wrap across lines. */
    internal fun normalizedDialogText(driver: Driver, title: String): String =
        dialogTexts(driver, title).joinToString(" ").replace(Regex("\\s+"), " ").trim()

    internal fun ideTexts(driver: Driver): List<String> =
        runCatching {
            driver.ui.x("//div[@class='IdeFrameImpl']").getAllTexts().map { it.text }
        }.getOrDefault(emptyList())

    protected fun allDialogTexts(driver: Driver): List<String> =
        runCatching {
            driver.ui.xx("//div[@class='MyDialog']").list().flatMap { root ->
                root.getAllTexts().map { it.text }
            }
        }.getOrDefault(emptyList())

    internal fun waitForDialogText(
        driver: Driver,
        title: String,
        expected: String,
        timeout: Duration = 30.seconds,
        substring: Boolean = true,
    ) {
        waitForCondition("text '$expected' in dialog '$title'", timeout) {
            val texts = dialogTexts(driver, title)
            if (substring) texts.any { it.contains(expected) } else texts.any { it == expected }
        }
    }

    protected fun dismissAutoOnboarding(driver: Driver) {
        val ui = driver.ui
        waitForCondition("first-run onboarding dialog 'LocalizePipe setup'", 60.seconds) {
            ui.isDialogOpen("LocalizePipe setup")
        }
        val wizard = ui.waitForDialog("LocalizePipe setup")
        runCatching { wizard.toFront() }
        // Under Xvfb/openbox the project-open focus request can win over a modal dialog's
        // isFocused() even though the dialog is showing; require its Not now action instead.
        waitForCondition("wizard 'LocalizePipe setup' Not now action present", 10.seconds) {
            runCatching {
                wizard.x { byAccessibleName("LocalizePipe.Onboarding.NotNow") }.present()
            }.getOrDefault(false)
        }
        wizard.clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
        val skipDialog = ui.waitForDialog("Skip setup?", 30.seconds)
        runCatching { skipDialog.toFront() }
        waitForCondition("confirmation button Skip setup present", 10.seconds) {
            runCatching {
                val button = skipDialog.x { byVisibleText("Skip setup") }
                button.present() && button.isEnabled()
            }.getOrDefault(false)
        }
        skipDialog.x { byVisibleText("Skip setup") }.click()
        waitForCondition("no onboarding or confirmation dialogs remain", 30.seconds) {
            !ui.isDialogOpen("LocalizePipe setup") && !ui.isDialogOpen("Skip setup?")
        }
        // Platform notification balloons (e.g. a plugin-update notice) are not modal; Driver's
        // waitForNoOpenedDialogs counts them as dialogs, so do not make them a scenario failure.
    }

    protected fun clickDialogButton(driver: Driver, dialogTitle: String, accessibleName: String) {
        driver.ui.waitForDialog(dialogTitle).apply {
            clickAccessible(accessibleName)
        }
    }

    /**
     * Clicks a button owned by the Settings dialog (Cancel/OK/Apply) without relying on the
     * platform-specific dialog title. Starts at a control inside the dialog and searches upward
     * for the first ancestor that owns the visible enabled button.
     */
    protected fun clickSettingsButton(
        driver: Driver,
        buttonText: String,
        expectClose: Boolean = false,
        timeout: Duration = 30.seconds,
    ) {
        var button: UiComponent? = null
        waitForCondition("enabled Settings '$buttonText' button", timeout) {
            val anchor = driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }
            if (!anchor.present()) return@waitForCondition false
            var node: UiComponent? = anchor
            var found: UiComponent? = null
            var depth = 0
            while (node != null && found == null && depth < 20) {
                val parent = runCatching { node.getParent() }.getOrNull()
                if (parent != null) {
                    val candidate = runCatching { parent.x { byVisibleText(buttonText) } }.getOrNull()
                    if (candidate != null && runCatching {
                            candidate.present() && candidate.isEnabled() && candidate.withComponent { component ->
                                component.getBounds().width > 0 && component.getBounds().height > 0
                            }
                        }.getOrDefault(false)
                    ) {
                        found = candidate
                    }
                }
                node = parent
                depth += 1
            }
            button = found
            found != null
        }
        button?.click() ?: error("Settings '$buttonText' button was not found")
        if (expectClose) {
            waitForCondition("Settings closes after '$buttonText'", timeout) {
                !driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
            }
        }
    }

    protected fun clickSettingsCancel(driver: Driver, timeout: Duration = 30.seconds) {
        clickSettingsButton(driver, "Cancel", expectClose = false, timeout = timeout)
    }

    protected fun clickDialogVisibleText(
        driver: Driver,
        dialogTitle: String,
        buttonText: String,
        confirmExpectedClose: Boolean = true,
        timeout: Duration = 30.seconds,
    ) {
        val dialog = driver.ui.waitForDialog(dialogTitle, timeout)
        runCatching { dialog.toFront() }
        waitForCondition("button '$buttonText' enabled in dialog '$dialogTitle'", timeout) {
            runCatching {
                val button = dialog.x { byVisibleText(buttonText) }
                button.present() && button.isEnabled() && button.withComponent { component ->
                    component.getBounds().width > 0 && component.getBounds().height > 0
                }
            }.getOrDefault(false)
        }
        dialog.x { byVisibleText(buttonText) }.click()
        if (confirmExpectedClose) {
            waitForCondition("dialog '$dialogTitle' closes after '$buttonText'", timeout) {
                !driver.ui.isDialogOpen(dialogTitle)
            }
        }
    }
}
