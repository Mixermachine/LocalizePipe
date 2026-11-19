package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path

/**
 * Renders the settings page so it can be looked at without opening an IDE.
 *
 * The configurable is registered by `@Service` annotations, which a platform test does not pick up,
 * so the two state components are installed explicitly. Everything else is the real page: the real
 * `createComponent()`, the real form, the real theme.
 */
class SettingsPanelRenderTest : BasePlatformTestCase() {

    private val outDir = Path.of("build", "tmp", "settings-preview")

    fun testRendersTheSettingsPageForBothProviders() {
        installLookAndFeel()

        // `@Service` classes are not discovered in a light test and this platform exposes no
        // registerService/ServiceContainerUtil, so the configurable takes instances through its
        // preview seam.
        val appSettings = TranslationSettingsService()
        val scanSettings = ProjectScanSettingsService()

        Files.createDirectories(outDir)
        val report = StringBuilder()

        // A dummy token so the render shows whether the field masks it.
        appSettings.huggingFaceToken = "hf_example_secret_value"

        for (provider in listOf(TranslationProviderType.OLLAMA, TranslationProviderType.HUGGING_FACE)) {
            appSettings.providerType = provider
            val configurable = LocalizePipeSettingsConfigurable(project).apply {
                settingsOverride = appSettings
                scanSettingsOverride = scanSettings
            }
            // createComponent() must come first: reset() writes into widgets that do not exist yet.
            val component = configurable.createComponent()
            configurable.reset()

            // The page is taller than a dialog; render what a 920px-wide settings dialog would show.
            val width = 920
            // preferredSize before layout underestimated the page and clipped the last controls, so
            // take the larger of preferred and what the component asks for once laid out.
            val preferred = component.preferredSize

            val frame = javax.swing.JFrame("settings-preview")
            frame.contentPane.add(component)
            frame.setSize(width, preferred.height + 8)
            if (!frame.isDisplayable) frame.addNotify()
            frame.validate()
            // preferredSize alone cut the last two rows off. Lay everything out generously, then ask
            // the deepest child how far down it actually sits.
            frame.setSize(width, 3000)
            frame.validate()
            val height = maxBottom(component, component) + 12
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

            val name = "settings-${provider.name.lowercase()}.png"
            javax.imageio.ImageIO.write(image, "png", outDir.resolve(name).toFile())
            report.append(
                "%-14s %dx%d  preferred=%dx%d  components=%d".format(
                    provider.name, width, height, preferred.width, preferred.height, count(component),
                ),
            ).append(System.lineSeparator())
            frame.dispose()
        }

        Files.writeString(outDir.resolve("report.txt"), report.toString())
        assertTrue("expected a settings render", Files.exists(outDir.resolve("settings-ollama.png")))
    }

    private fun installLookAndFeel() {
        runCatching {
            javax.swing.UIManager.setLookAndFeel(
                com.intellij.ide.ui.laf.darcula.DarculaLookAndFeelInfo().className,
            )
        }
    }

    /** Bottom edge of the lowest descendant, in [root]'s coordinates. */
    private fun maxBottom(container: java.awt.Container, root: java.awt.Component): Int {
        var bottom = 0
        for (child in container.components) {
            if (!child.isVisible) continue
            val y = javax.swing.SwingUtilities.convertPoint(child, 0, 0, root).y
            bottom = maxOf(bottom, y + child.height)
            if (child is java.awt.Container) bottom = maxOf(bottom, maxBottom(child, root))
        }
        return bottom
    }

    private fun count(container: java.awt.Container): Int {
        var total = 0
        for (child in container.components) {
            total++
            if (child is java.awt.Container) total += count(child)
        }
        return total
    }
}
