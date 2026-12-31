package de.aarondietz.localizepipe.ui.onboarding

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import com.intellij.ui.JBColor
import com.intellij.ui.components.JBScrollPane
import com.intellij.util.ui.JBUI
import de.aarondietz.localizepipe.LocalizePipeBundle.message
import de.aarondietz.localizepipe.ollama.OllamaProcessControl
import de.aarondietz.localizepipe.ollama.OllamaProcessSnapshot
import de.aarondietz.localizepipe.ollama.OllamaProcessState
import de.aarondietz.localizepipe.onboarding.HardwareProbe
import de.aarondietz.localizepipe.onboarding.Page
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
import java.awt.BorderLayout
import java.awt.Component
import java.awt.Container
import java.awt.Dimension
import java.awt.FlowLayout
import java.awt.Font
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JPanel
import javax.swing.SwingUtilities
import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals

/**
 * Phase 4: the pages a user actually sees, painted.
 *
 * A machine with 16 GB RAM and 20 GB free is short of Extended but meets Small, which is exactly the
 * state that has to show the mode-named box rather than the operator's. The images land in
 * build/tmp/wizard-preview/ and are the gate; these assertions only prove the render happened.
 */
class WizardPageRenderTest : BasePlatformTestCase() {

    private class FakeProbe(
        private val memoryGb: Double = 16.0,
        private val diskGb: Double = 20.0,
        private val version: String? = "0.40.7",
    ) : HardwareProbe {
        override fun totalMemoryGb(): Double = memoryGb
        override fun freeDiskGb(resourceRootPath: String?): Double = diskGb
        override fun daemonVersion(baseUrl: String): String? = version
        override fun installedTags(baseUrl: String): Set<String> = setOf("translategemma:12b", "index-translate:9b")
    }

    private fun session(
        mode: RoutingMode = RoutingMode.SMALL_HYBRID,
        processControl: OllamaProcessControl? = null,
    ): WizardSession {
        val settings = TranslationSettingsService().apply { routingMode = mode }
        return WizardSession(
            project = project,
            settings = settings,
            scanSettings = ProjectScanSettingsService(),
            probe = FakeProbe(),
            processControl = processControl,
        ).apply {
            this.mode = mode
            sourceLocale = "en"
            targets += setOf("de", "fr", "sk")
        }
    }

    private fun <T : WizardPage> render(
        name: String,
        page: T,
        enter: Boolean = true,
        /** Runs after onEnter and before paint: the place for an answer that normally arrives async. */
        after: ((T) -> Unit)? = null,
        /** Runs after layout, before paint, with the page and its fixed-size card component. */
        inspect: ((T, JComponent) -> Unit)? = null,
    ): Path {
        // Built before anything is applied to it: a page creates its widgets in component(), so an
        // answer applied first found nothing to update.
        val component = page.component()
        // VerifyPage runs a real translation on entry; painting its layout must not wait on a daemon.
        if (enter) page.onEnter()
        after?.invoke(page)

        // Faithful to OnboardingWizard.createCenterPanel(): the page sits inside a fixed 560x360
        // scroll pane under its title, with the Back/Continue row and the gate hint underneath. The
        // earlier version painted the bare page component stretched to 560+ px, which both hid the
        // real dialog chrome and distorted every BoxLayout page.
        val width = 620
        val title = JLabel(page.title()).apply { font = font.deriveFont(Font.BOLD, font.size2D + 3f) }
        val scroll = JBScrollPane(component).apply {
            border = JBUI.Borders.empty()
            preferredSize = Dimension(560, 360)
        }
        val card = JPanel(BorderLayout(0, 8)).apply {
            isOpaque = false
            add(title, BorderLayout.NORTH)
            add(scroll, BorderLayout.CENTER)
        }
        val canLeave = page.canLeave()
        val gateHint = JLabel(if (canLeave) "" else page.blockReason().orEmpty()).apply {
            foreground = JBColor(0xAD6800, 0xE6B450)
        }
        val buttons = JPanel(FlowLayout(FlowLayout.RIGHT, 8, 0)).apply {
            isOpaque = false
            add(gateHint)
            add(JButton(message("onboarding.back")).apply { isEnabled = page.page != Page.WELCOME })
            add(JButton(page.primaryLabel()))
        }
        val counter = JLabel(message("onboarding.pageOf", page.page.ordinal + 1, 9)).apply {
            foreground = JBColor.GRAY
        }
        val south = JPanel(BorderLayout()).apply {
            isOpaque = false
            add(counter, BorderLayout.WEST)
            add(buttons, BorderLayout.EAST)
        }
        val body = JPanel(BorderLayout(0, 8)).apply {
            border = JBUI.Borders.empty(10)
            add(card, BorderLayout.CENTER)
            add(south, BorderLayout.SOUTH)
        }

        val frame = javax.swing.JFrame("wizard-preview")
        frame.contentPane.layout = BorderLayout()
        frame.contentPane.add(body, BorderLayout.CENTER)
        frame.pack()
        if (frame.width < width) frame.setSize(width, frame.height)
        if (!frame.isDisplayable) frame.addNotify()
        frame.validate()
        val content = frame.contentPane
        content.setSize(frame.width, frame.height)
        content.doLayout()
        content.validate()
        inspect?.invoke(page, component)
        val image = BufferedImage(content.width, content.height, BufferedImage.TYPE_INT_ARGB)
        val graphics = image.createGraphics()
        try {
            content.paint(graphics)
        } finally {
            graphics.dispose()
        }
        val outDir = Path.of("build", "tmp", "wizard-preview")
        Files.createDirectories(outDir)
        val target = outDir.resolve("$name.png")
        ImageIO.write(image, "png", target.toFile())
        frame.dispose()
        return target
    }

    fun testModePageOnlyOffersSmallHybrid() {
        // Extended hybrid is hidden until the heavy families are measured: the page must not
        // advertise 27B/35B at all.
        val image = render("mode-small", ModePage(session()))

        assertTrue("expected a rendered page", Files.exists(image))
        assertTrue(Files.size(image) > 4_000)
    }

    fun testModePageKeepsAStoredSingleModelUntilSmallIsChosen() {
        val settings = TranslationSettingsService().apply { routingMode = RoutingMode.SPECIFIC }
        val stored = WizardSession(
            project = project,
            settings = settings,
            scanSettings = ProjectScanSettingsService(),
            probe = FakeProbe(),
        ).apply {
            mode = RoutingMode.SMALL_HYBRID
            sourceLocale = "en"
            targets += setOf("de", "fr", "sk")
        }
        val page = ModePage(stored)
        assertTrue(Files.exists(render("mode-specific", page)))
        // Leaving the page without choosing Small leaves the stored single-model mode untouched.
        page.commit()
        assertEquals(RoutingMode.SPECIFIC, settings.routingMode)
    }

    fun testModePageShowsTheOperatorAdviceWhenEvenSmallDoesNotFit() {
        // A machine below the floor gets the operator's box, not the mode-named one. This is the
        // copy that never had an image, and it is the one a weak laptop sees.
        val session = WizardSession(
            project = project,
            settings = TranslationSettingsService().apply { routingMode = RoutingMode.SMALL_HYBRID },
            scanSettings = ProjectScanSettingsService(),
            probe = FakeProbe(memoryGb = 8.0, diskGb = 10.0),
        ).apply {
            mode = RoutingMode.SMALL_HYBRID
            sourceLocale = "en"
            targets += setOf("de", "fr", "sk")
        }
        val image = render("mode-operator", ModePage(session))
        assertTrue(Files.exists(image))
    }

    fun testTheRealDialogPaintsWithItsButtons() {
        // The page renders above are faithful cards, but the buttons are the DialogWrapper's own.
        // Call its real createCenterPanel()/createSouthPanel() so the render shows what the dialog
        // truly offers. (contentPane is only built when the dialog is shown, so compose the parts.)
        val wizard = OnboardingWizard(
            project = project,
            store = de.aarondietz.localizepipe.onboarding.OnboardingStore(),
            settings = TranslationSettingsService().apply { routingMode = RoutingMode.SMALL_HYBRID },
            scanSettings = ProjectScanSettingsService(),
            startAt = Page.WELCOME,
        )
        try {
            fun call(name: String): JComponent {
                val m = com.intellij.openapi.ui.DialogWrapper::class.java.getDeclaredMethod(name)
                m.isAccessible = true
                return m.invoke(wizard) as JComponent
            }
            val center = call("createCenterPanel")
            val south = call("createSouthPanel")
            val root = JPanel(BorderLayout()).apply {
                add(center, BorderLayout.CENTER)
                add(south, BorderLayout.SOUTH)
            }
            val frame = javax.swing.JFrame("wizard-dialog")
            frame.contentPane.add(root)
            frame.pack()
            if (!frame.isDisplayable) frame.addNotify()
            frame.validate()
            val image = BufferedImage(root.width, root.height, BufferedImage.TYPE_INT_ARGB)
            val g = image.createGraphics()
            try { root.paint(g) } finally { g.dispose() }
            val outDir = Path.of("build", "tmp", "wizard-preview")
            Files.createDirectories(outDir)
            ImageIO.write(image, "png", outDir.resolve("wizard-dialog.png").toFile())
            frame.dispose()
            val texts = mutableListOf<String>()
            fun walk(c: java.awt.Container) {
                for (child in c.components) {
                    if (child is JButton) texts.add(child.text)
                    if (child is java.awt.Container) walk(child)
                }
            }
            walk(root)
            Files.writeString(outDir.resolve("dialog-buttons.txt"), texts.joinToString(" | ") + "\n")
            // The custom Back/Continue row is in the centre panel; the dialog's own action is the
            // "Not now" cancel button, and no default OK may bypass commit().
            assertTrue("expected Not now in ${texts}", texts.contains("Not now"))
            assertFalse("stray OK button must be gone: $texts", texts.contains("OK"))
        } finally {
            runCatching {
                val m = com.intellij.openapi.ui.DialogWrapper::class.java.getDeclaredMethod("dispose")
                m.isAccessible = true
                m.invoke(wizard)
            }
        }
    }


    fun testLanguagesPageRendersSourceAndTargets() {
        val image = render("languages", LanguagesPage(session()))

        assertTrue(Files.exists(image))
        assertTrue("the languages page must not render as an empty box", Files.size(image) > 8_000)
    }

    fun testTargetPageHasNoInstallInstructionsWhileItAnswers() {
        val page = TargetPage(session())

        assertTrue(Files.exists(render("target", page, after = { it.applyVersion("0.40.7") })))
        // Advice for a failure state is not furniture: with 0.40.7 answering there is nothing to install.
        assertFalse("instructions must be hidden while Ollama answers", page.instructionsVisible())
    }

    fun testTargetPageRendersTheFallbackLineForAnUnknownOs() {
        // FreeBSD and Solaris reach this branch: SystemInfo answers "not Windows, not Mac, not
        // Linux", and the page still has to say something with an address in it.
        val page = TargetPage(session()).apply { previewOs = de.aarondietz.localizepipe.onboarding.Os.OTHER }

        assertTrue(Files.exists(render("target-other", page, after = { it.applyVersion(null) })))
        assertTrue(page.instructionsVisible())
    }

    fun testTargetPageRendersTheLinuxCommand() {
        // The command line is a different component from the link line: it has to be seen, not
        // assumed, and Linux is not the machine running this test.
        val page = TargetPage(session()).apply { previewOs = de.aarondietz.localizepipe.onboarding.Os.LINUX }

        assertTrue(Files.exists(render("target-linux", page, after = { it.applyVersion(null) })))
        assertTrue(page.instructionsVisible())
    }

    fun testTargetPageRendersTheTwoWaysItCanFail() {
        // The state a new user actually lands in: nothing installed, nothing answering. The answer
        // has to be applied AFTER onEnter, which resets the line to "Checking…".
        val absent = TargetPage(session())
        val old = TargetPage(session())

        assertTrue(Files.exists(render("target-not-answering", absent, after = { it.applyVersion(null) })))
        assertTrue(Files.exists(render("target-too-old", old, after = { it.applyVersion("0.30.0") })))
        assertTrue("install advice belongs to the failure state", absent.instructionsVisible())
        assertTrue("an old version needs an update line", old.instructionsVisible())
    }

    fun testModelsPageRendersRowsForTheChosenMode() {
        val page = ModelsPage(session()).apply {
            installedTagsOverride = setOf("translategemma:12b")
        }
        val image = render("models", page)

        assertTrue(Files.exists(image))
        // The page was two empty boxes while nothing called reload(); a byte count proved nothing
        // about that (removing dead space made the image smaller, not larger).
        assertTrue("rows must be built: ${page.requiredFamilyIds()}", page.requiredFamilyIds().isNotEmpty())
    }

    fun testModelsPageSaysWhenTheModeDoesNotFit() {
        // 3 GB free against Small's ~15 GB: the sentence exists to be seen in exactly this state.
        val tight = WizardSession(
            project = project,
            settings = TranslationSettingsService().apply { routingMode = RoutingMode.SMALL_HYBRID },
            scanSettings = ProjectScanSettingsService(),
            probe = FakeProbe(memoryGb = 16.0, diskGb = 3.0),
        ).apply { mode = RoutingMode.SMALL_HYBRID }

        // The machine group owns the sentence: the page used to repeat it above, in other words.
        val page = ModelsPage(tight).apply { installedTagsOverride = emptySet() }
        assertTrue(Files.exists(render("models-disk-short", page)))
        assertTrue(
            "the shortfall sentence must carry the numbers: '${page.machineWarningText()}'",
            page.machineWarningText().contains("GB"),
        )
        assertTrue(
            "and the escape hatch: '${page.machineWarningText()}'",
            page.machineWarningText().contains("one at a time"),
        )
    }

    fun testVerifyPageLayoutDoesNotNeedADaemon() {
        assertTrue(Files.exists(render("verify", VerifyPage(session()), enter = false)))
    }

    fun testDonePageRenders() {
        assertTrue(Files.exists(render("done", DonePage(session()))))
    }

    fun testInfoPagesRenderCopy() {
        assertTrue(Files.exists(render("files", FilesPage(session()))))
        assertTrue(Files.exists(render("context", ContextPage(session()))))
        assertTrue(Files.exists(render("welcome", WelcomePage(session()))))
    }

    fun testTargetPageProcessControlsFitWithInjectedControl() {
        val control = FakeOllamaProcessControl(
            OllamaProcessSnapshot(
                state = OllamaProcessState.STOPPED,
                configuredEndpointBaseUrl = "http://127.0.0.1:11434",
                binaryFound = true,
            ),
        )
        val page = TargetPage(session(processControl = control))
        fun findAccessible(container: Container, name: String): Component? {
            for (child in container.components) {
                if (child.accessibleContext?.accessibleName == name) return child
                if (child is Container) findAccessible(child, name)?.let { return it }
            }
            return null
        }
        var start: JButton? = null
        var check: JCheckBox? = null
        var statusText = ""
        var startBounds: java.awt.Rectangle? = null
        var pageSize: Dimension? = null
        val image = render(
            "target-process-controls",
            page,
            after = { it.applyVersion(null) },
            inspect = { _, component ->
                start = findAccessible(component, "LocalizePipe.Onboarding.StartOllama") as? JButton
                check = findAccessible(component, "LocalizePipe.Onboarding.AutoStartOllama") as? JCheckBox
                startBounds = start?.let { button ->
                    SwingUtilities.convertRectangle(button.parent, button.bounds, component)
                }
                pageSize = component.size
                fun texts(c: Container): List<String> = buildList {
                    for (child in c.components) {
                        when (child) {
                            is JLabel -> add(child.text.orEmpty())
                            is javax.swing.JTextArea -> add(child.text.orEmpty())
                        }
                        if (child is Container) addAll(texts(child))
                    }
                }
                statusText = texts(component).joinToString(" ")
            },
        )
        assertTrue(Files.exists(image))
        assertTrue("mock control should make Start visible", start != null && start!!.isVisible && start!!.isEnabled)
        assertTrue("auto-start checkbox should be present on the rendered page", check != null && check!!.isVisible)
        assertTrue(
            "not-answering copy should be rendered with the Start row: $statusText",
            statusText.contains("Nothing answers at http://127.0.0.1:11434") &&
                statusText.contains("Press Start Ollama"),
        )
        val bounds = startBounds
        assertTrue("Start must be laid out: $bounds", bounds != null)
        assertTrue("Start must have non-zero size: $bounds", bounds!!.width > 0 && bounds.height > 0)
        assertTrue("Start must not be laid out above the page: $bounds", bounds.y >= 0 && bounds.x >= 0)
        assertTrue(
            "Start must fit within the page content: $bounds vs $pageSize",
            pageSize != null && bounds.y + bounds.height <= pageSize!!.height + 1,
        )
    }
}
