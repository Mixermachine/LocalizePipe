package de.aarondietz.localizepipe.ui.swing

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.swing.JTree
import javax.swing.tree.DefaultMutableTreeNode
import javax.swing.tree.DefaultTreeModel

/**
 * Renders the plan tree with the real IntelliJ look-and-feel instead of the plain metal one.
 *
 * The project already depends on `TestFrameworkType.Platform`, so a platform test can run in-process
 * with real services and the real theme. That is the closest thing to a preview that does not need a
 * human and a running IDE: same LaF, same fonts, same colours, headless.
 *
 * The full tool-window panel is not built here — it starts a project scan and a background Ollama
 * probe on construction, which makes it a poor fit for a rendering test.
 */
class ModelPlanPlatformRenderTest : BasePlatformTestCase() {

    fun testTheTreeRendersUnderTheRealLookAndFeel() {
        val laf = installIntellijLookAndFeel()
        val batches = listOf(
            BatchState("index-translate:9b", 1, 2, BatchPhase.GENERATING, 120, listOf("de", "fr", "it")),
            BatchState("translategemma:12b", 2, 2, BatchPhase.DONE, 111, listOf("es", "nl")),
        )
        val rows = listOf(
            row("k1", "de", RowStatus.MISSING),
            row("k2", "de", RowStatus.SOURCE_CHANGED),
            row("k3", "fr", RowStatus.MISSING),
        )

        val root = ModelPlanTree.build(batches, rows)
        val tree = JTree(DefaultTreeModel(root)).apply {
            isRootVisible = false
            rowHeight = 20
            cellRenderer = ModelPlanTree.Renderer()
        }
        for (index in 0 until root.childCount) {
            tree.expandPath(javax.swing.tree.TreePath((root.getChildAt(index) as DefaultMutableTreeNode).path))
        }
        tree.setSize(360, 300)
        tree.doLayout()

        val image = BufferedImage(360, 300, BufferedImage.TYPE_INT_ARGB)
        val graphics = image.createGraphics()
        try {
            tree.paint(graphics)
        } finally {
            graphics.dispose()
        }

        Files.createDirectories(Path.of("build", "tmp"))
        val png = Path.of("build", "tmp", "model-plan-platform.png")
        javax.imageio.ImageIO.write(image, "png", png.toFile())

        // The renderer must have produced sentences, and the look-and-feel must have given us fonts.
        val rendered = (0 until tree.rowCount).map { rowIndex ->
            val node = tree.getPathForRow(rowIndex).lastPathComponent as DefaultMutableTreeNode
            tree.cellRenderer.getTreeCellRendererComponent(
                tree, node, false, tree.isExpanded(tree.getPathForRow(rowIndex)), node.isLeaf, rowIndex, false,
            ).let { (it as javax.swing.JLabel).text }
        }
        Files.writeString(
            Path.of("build", "tmp", "model-plan-platform.txt"),
            rendered.joinToString(System.lineSeparator()) + System.lineSeparator() +
                "look and feel: $laf",
        )

        assertTrue("nothing rendered", Files.size(png) > 0)
        // Only languages with work are listed: de and fr for the first batch, none for the second.
        assertEquals("2 models + 2 working languages", 4, rendered.size)
        assertTrue("expected a sentence, got ${rendered.first()}", rendered.first().contains("index-translate:9b"))
        assertTrue("the DONE model must say so", rendered.any { it.contains("Done") })
    }

    /**
     * Headless platform tests keep the Metal LaF, so a plain render says nothing about how the tree
     * looks in the IDE. Installing the IntelliJ LaF is what makes the preview representative; if the
     * platform refuses, the test still runs and records which LaF it actually used.
     */
    private fun installIntellijLookAndFeel(): String {
        return runCatching {
            javax.swing.UIManager.setLookAndFeel(com.intellij.ide.ui.laf.darcula.DarculaLookAndFeelInfo().className)
            javax.swing.UIManager.getLookAndFeel()?.name ?: "unknown"
        }.getOrElse {
            "fallback: " + (javax.swing.UIManager.getLookAndFeel()?.name ?: "unknown") + " (" + it.message + ")"
        }
    }

    private fun row(id: String, locale: String, status: RowStatus) = StringEntryRow(
        id = id,
        key = id,
        baseText = "Settings",
        localizedText = null,
        proposedText = null,
        localeTag = locale,
        localeQualifierRaw = locale,
        localeFilePath = null,
        resourceRootPath = "",
        moduleName = null,
        originKind = ResourceKind.ANDROID_RES,
        status = status,
    )
}
