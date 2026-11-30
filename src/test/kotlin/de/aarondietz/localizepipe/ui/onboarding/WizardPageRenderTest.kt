package de.aarondietz.localizepipe.ui.onboarding

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.onboarding.HardwareProbe
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import javax.swing.JComponent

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

    private fun session(mode: RoutingMode = RoutingMode.SMALL_HYBRID): WizardSession {
        val settings = TranslationSettingsService().apply { routingMode = mode }
        return WizardSession(
            project = project,
            settings = settings,
            scanSettings = ProjectScanSettingsService(),
            probe = FakeProbe(),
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
    ): Path {
        // Built before anything is applied to it: a page creates its widgets in component(), so an
        // answer applied first found nothing to update.
        val component = page.component()
        // VerifyPage runs a real translation on entry; painting its layout must not wait on a daemon.
        if (enter) page.onEnter()
        after?.invoke(page)
        val width = 620
        val frame = javax.swing.JFrame("wizard-preview")
        frame.contentPane.add(component)
        frame.setSize(width, 400)
        if (!frame.isDisplayable) frame.addNotify()
        frame.setSize(width, 3000)
        frame.validate()
        // A fixed dialog-sized canvas: preferred heights under-report what a BoxLayout will need once
        // its children wrap, and the languages page rendered as an empty box because of that.
        val height = maxOf(component.preferredSize.height + 16, 560)
        frame.setSize(width, height)
        frame.validate()
        component.setSize(width, height)
        val image = BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB)
        val graphics = image.createGraphics()
        try {
            component.paint(graphics)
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

    fun testModePageShowsModeNamedAdviceWhenOnlySmallFits() {
        val image = render("mode-extended", ModePage(session(RoutingMode.EXTENDED_HYBRID)))

        assertTrue("expected a rendered page", Files.exists(image))
        assertTrue(Files.size(image) > 4_000)
    }

    fun testModePageShowsNoBoxWhenTheSelectionFits() {
        val image = render("mode-small", ModePage(session(RoutingMode.SMALL_HYBRID)))

        assertTrue(Files.exists(image))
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
}
