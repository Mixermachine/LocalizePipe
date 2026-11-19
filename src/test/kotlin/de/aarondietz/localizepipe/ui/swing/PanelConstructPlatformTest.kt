package de.aarondietz.localizepipe.ui.swing

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.ui.toolwindow.LocalizePipeToolWindowController
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path

/**
 * Can the real tool-window panel be built outside a running IDE?
 *
 * This is a feasibility probe, not a regression test: it either renders the panel under the
 * IntelliJ LaF or records exactly why it cannot. What it proves when green is that the panel's
 * construction path works against real platform services, which is the part headless previews
 * could never reach before.
 */
class PanelConstructPlatformTest : BasePlatformTestCase() {

    fun testThePanelCanBeConstructedAndPainted() {
        val laf = runCatching {
            javax.swing.UIManager.setLookAndFeel(com.intellij.ide.ui.laf.darcula.DarculaLookAndFeelInfo().className)
            javax.swing.UIManager.getLookAndFeel().name
        }.getOrElse { "fallback: ${javax.swing.UIManager.getLookAndFeel().name}" }

        val panel = LocalizePipeSwingPanel(
            project,
            LocalizePipeToolWindowController(
                project,
                TranslationSettingsService(),
                ProjectScanSettingsService(),
                testRootDisposable,
            ),
            testRootDisposable,
        )

        // Render with data: the empty shell says nothing about layout. Rows and a model plan go
        // through the same updateState path the tool window uses.
        panel.applyStateForPreview(
            de.aarondietz.localizepipe.ui.toolwindow.ToolWindowUiState(
                rows = sampleRows(),
                modelPlan = listOf(
                    de.aarondietz.localizepipe.translation.BatchState(
                        "index-translate:9b", 1, 2, de.aarondietz.localizepipe.translation.BatchPhase.GENERATING,
                        120, listOf("de", "fr", "it"),
                    ),
                    de.aarondietz.localizepipe.translation.BatchState(
                        "translategemma:12b", 2, 2, de.aarondietz.localizepipe.translation.BatchPhase.WAITING,
                        111, listOf("es", "nl"),
                    ),
                ),
                statusText = "Translating — index-translate:9b: Generating (1/2)",
                isBusy = true,
                progressCurrent = 41,
                progressTotal = 231,
                hasCompletedInitialScan = true,
            ),
        )

        panel.setSize(1100, 760)
        // Without a native peer, validate() does nothing and layout never runs; every child keeps
        // zero size and the paint is empty. Laying out each container explicitly is the headless
        // equivalent.
        layoutRecursively(panel)

        val image = BufferedImage(1100, 760, BufferedImage.TYPE_INT_ARGB)
        val graphics = image.createGraphics()
        try {
            panel.paint(graphics)
        } finally {
            graphics.dispose()
        }

        // Painted pixels, not file size: without a peer, layout may not run at all, and a PNG of
        // background colour is still a PNG.
        val background = panel.background.rgb
        var painted = 0
        for (y in 0 until image.height) {
            for (x in 0 until image.width) {
                val argb = image.getRGB(x, y)
                if ((argb ushr 24) != 0 && argb != background) painted++
            }
        }

        Files.createDirectories(Path.of("build", "tmp"))
        val png = Path.of("build", "tmp", "panel-preview.png")
        javax.imageio.ImageIO.write(image, "png", png.toFile())
        Files.writeString(
            Path.of("build", "tmp", "panel-preview.txt"),
            "look and feel: $laf" + System.lineSeparator() +
                "panel size: ${panel.width}x${panel.height}" + System.lineSeparator() +
                "components: ${countComponents(panel)}" + System.lineSeparator() +
                "png bytes: ${Files.size(png)}",
        )

        val trees = findComponents(panel, javax.swing.JTree::class.java)
        val tables = findComponents(panel, javax.swing.JTable::class.java)
        Files.writeString(
            Path.of("build", "tmp", "panel-preview.txt"),
            Files.readString(Path.of("build", "tmp", "panel-preview.txt")) + System.lineSeparator() +
                "trees: ${trees.size}, tree rows: ${trees.sumOf { it.rowCount }}" + System.lineSeparator() +
                "tables: ${tables.size}, table rows: ${tables.sumOf { it.rowCount }}" + System.lineSeparator() +
                "painted pixels: $painted" + System.lineSeparator() +
                "tree bounds: ${trees.first().width}x${trees.first().height}" + System.lineSeparator() +
                "table bounds: ${(tables.firstOrNull()?.let { "${it.width}x${it.height}" } ?: "none")}",
        )

        assertTrue("the panel rendered nothing", Files.size(png) > 0)
        assertTrue("the panel painted only background ($painted pixels); layout did not run", painted > 5000)
        assertTrue("the panel must have children", countComponents(panel) > 5)
        assertTrue("expected the model tree in the panel", trees.isNotEmpty())
        assertTrue("the tree must show models and languages: ${trees.first().rowCount}", trees.first().rowCount >= 5)
        assertTrue("the table must show the work rows: ${tables.firstOrNull()?.rowCount}", (tables.firstOrNull()?.rowCount ?: 0) > 0)
    }

    private fun layoutRecursively(container: java.awt.Container) {
        container.doLayout()
        for (child in container.components) {
            if (child is java.awt.Container) layoutRecursively(child)
        }
    }

    private fun sampleRows(): List<de.aarondietz.localizepipe.model.StringEntryRow> = listOf(
        "de" to de.aarondietz.localizepipe.model.RowStatus.MISSING,
        "fr" to de.aarondietz.localizepipe.model.RowStatus.MISSING,
        "it" to de.aarondietz.localizepipe.model.RowStatus.READY,
        "es" to de.aarondietz.localizepipe.model.RowStatus.MISSING,
        "nl" to de.aarondietz.localizepipe.model.RowStatus.SOURCE_CHANGED,
    ).map { (locale, status) ->
        de.aarondietz.localizepipe.model.StringEntryRow(
            id = "settings-$locale",
            key = "settings_title",
            baseText = "Settings",
            localizedText = null,
            proposedText = if (status == de.aarondietz.localizepipe.model.RowStatus.READY) "Einstellungen" else null,
            localeTag = locale,
            localeQualifierRaw = locale,
            localeFilePath = null,
            resourceRootPath = "",
            moduleName = null,
            originKind = de.aarondietz.localizepipe.model.ResourceKind.ANDROID_RES,
            status = status,
        )
    }

    private fun <T : java.awt.Component> findComponents(container: java.awt.Container, type: Class<T>): List<T> {
        val found = mutableListOf<T>()
        for (child in container.components) {
            if (type.isInstance(child)) found.add(type.cast(child))
            if (child is java.awt.Container) found.addAll(findComponents(child, type))
        }
        return found
    }

    private fun countComponents(component: java.awt.Container): Int {
        var total = 0
        for (child in component.components) {
            total++
            if (child is java.awt.Container) total += countComponents(child)
        }
        return total
    }
}
