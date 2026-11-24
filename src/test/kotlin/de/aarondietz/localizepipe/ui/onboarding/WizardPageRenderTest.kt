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

    private fun render(name: String, page: WizardPage): Path {
        page.onEnter()
        val component = page.component()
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
        (component as JComponent).setSize(width, height)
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

    fun testInfoPagesRenderCopy() {
        assertTrue(Files.exists(render("files", FilesPage(session()))))
        assertTrue(Files.exists(render("context", ContextPage(session()))))
        assertTrue(Files.exists(render("welcome", WelcomePage(session()))))
    }
}
