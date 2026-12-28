package de.aarondietz.localizepipe.settings

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.testing.FakeOllamaProcessControl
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

    fun testRendersTheSettingsPage() {
        installLookAndFeel()

        // `@Service` classes are not discovered in a light test and this platform exposes no
        // registerService/ServiceContainerUtil, so the configurable takes instances through its
        // preview seam.
        val appSettings = TranslationSettingsService()
        val scanSettings = ProjectScanSettingsService()

        Files.createDirectories(outDir)
        val report = StringBuilder()

        val configurable = LocalizePipeSettingsConfigurable(project).apply {
            settingsOverride = appSettings
            ollamaProcessOverride = FakeOllamaProcessControl()
            scanSettingsOverride = scanSettings
            // Both hybrids installed, one of them only under its Hugging Face reference: the states
            // Part 3 draws (installed / not installed / reference line) without a live daemon.
            installedModelsPreview = setOf(
                "translategemma:12b",
                "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M",
            )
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

        val name = "settings-ollama.png"
        javax.imageio.ImageIO.write(image, "png", outDir.resolve(name).toFile())
        report.append(
            "%-14s %dx%d  preferred=%dx%d  components=%d".format(
                "ollama", width, height, preferred.width, preferred.height, count(component),
            ),
        ).append(System.lineSeparator())

        // The Advanced section is collapsed by default and holds Routing (single model), Connection,
        // Generation and Quality: open it and photograph what a user gets after clicking Advanced.
        fun findCheckBox(c: java.awt.Container, label: String): javax.swing.JCheckBox? {
            for (child in c.components) {
                if (child is javax.swing.JCheckBox && child.text == label) return child
                if (child is java.awt.Container) findCheckBox(child, label)?.let { return it }
            }
            return null
        }
        val advanced = findCheckBox(component, "Advanced")
        if (advanced != null) {
            advanced.doClick()
            frame.setSize(width, 3000)
            frame.validate()
            // The returned component is the scroll pane: lay out its view at its full preferred
            // height so the whole expanded page is visible instead of the first viewport slice.
            val scroll = component as? javax.swing.JScrollPane
            val view = scroll?.viewport?.view
            val advancedHeight = if (view != null) {
                // Use the view's preferred height: laying it out at 3000 px lets BoxLayout stretch
                // the panels and inserts huge gaps that the real settings dialog never shows.
                view.preferredSize.height + 8 + (scroll.horizontalScrollBar?.preferredSize?.height ?: 0)
            } else {
                maxBottom(component, component) + 12
            }
            frame.setSize(width, advancedHeight)
            frame.validate()
            component.setSize(width, advancedHeight)
            component.validate()
            val advancedImage = BufferedImage(width, advancedHeight, BufferedImage.TYPE_INT_ARGB)
            val ag = advancedImage.createGraphics()
            try {
                component.paint(ag)
            } finally {
                ag.dispose()
            }
            javax.imageio.ImageIO.write(advancedImage, "png", outDir.resolve("settings-advanced.png").toFile())
            report.append(
                "%-14s %dx%d  components=%d".format("advanced", width, advancedHeight, count(component)),
            ).append(System.lineSeparator())
        }

        frame.dispose()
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
