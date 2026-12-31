package de.aarondietz.localizepipe.ui.swing

import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.awt.Font
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.swing.JTree
import javax.swing.tree.DefaultMutableTreeNode
import javax.swing.tree.DefaultTreeModel

/**
 * Structure and geometry of the three-level plan: model (expanded) -> language (collapsed) ->
 * translations needing work.
 *
 * The panel needs the IntelliJ platform, but the tree model and its labels do not, so this exercises
 * the real builder and paints it headlessly. Outputs: `build/tmp/model-plan-tree.txt` and
 * `build/tmp/model-plan-tree.png`.
 */
class ModelPlanTreeTest {

    private val separator = System.lineSeparator()

    private fun batches() = listOf(
        BatchState("index-translate:9b", 1, 2, BatchPhase.GENERATING, 30, listOf("de", "fr", "it")),
        BatchState("translategemma:12b", 2, 2, BatchPhase.WAITING, 21, listOf("es", "nl")),
    )

    private fun rows() = listOf(
        row("k1", "de", RowStatus.MISSING),
        row("k2", "de", RowStatus.SOURCE_CHANGED),
        row("k3", "fr", RowStatus.MISSING),
        row("k4", "es", RowStatus.UP_TO_DATE),
        row("k5", "nl", RowStatus.READY),
    )

    @Test
    fun theTreeIsModelThenLanguageThenTheWorkItself() {
        val root = ModelPlanTree.build(batches(), rows())
        assertEquals("one node per model", 2, root.childCount)

        val first = root.getChildAt(0) as DefaultMutableTreeNode
        val firstBatch = first.userObject as ModelPlanTree.BatchNode
        assertEquals("index-translate:9b", firstBatch.callTag)
        // "it" has nothing to do, so it is not listed; de and fr are.
        assertEquals("only languages with work are children of the model", 2, first.childCount)

        val german = (0 until first.childCount)
            .map { first.getChildAt(it) as DefaultMutableTreeNode }
            .first { (it.userObject as ModelPlanTree.LanguageNode).localeTag == "de" }
        assertEquals("only work that needs doing appears", 2, german.childCount)

        // Languages with nothing to do are not listed at all: on a real run they buried the next
        // model under a hundred "nothing to do" rows.
        val secondBatch = root.getChildAt(1) as DefaultMutableTreeNode
        val listed = (0 until secondBatch.childCount)
            .map { ((secondBatch.getChildAt(it) as DefaultMutableTreeNode).userObject as ModelPlanTree.LanguageNode).localeTag }
        // Both languages of the second batch are done (nl READY, es UP_TO_DATE), so it has no children.
        assertEquals(emptyList<String>(), listed)
    }

    @Test
    fun aPendingLanguageSaysHowMuchWorkItHolds() {
        val root = ModelPlanTree.build(batches(), rows())
        val de = (root.getChildAt(0) as DefaultMutableTreeNode)
            .let { b -> (0 until b.childCount).map { b.getChildAt(it) as DefaultMutableTreeNode } }
            .first { (it.userObject as ModelPlanTree.LanguageNode).localeTag == "de" }
        val language = de.userObject as ModelPlanTree.LanguageNode
        assertEquals(2, language.pendingCount)
        assertEquals("de — 2 to do", ModelPlanTree.languageLabel(language))
        assertEquals(
            "es — nothing to do",
            ModelPlanTree.languageLabel(ModelPlanTree.LanguageNode("es", 0)),
        )
    }

    @Test
    fun theRebuildSignatureIgnoresTokensButNotProgress() {
        val base = ModelPlanTree.signature(batches(), rows())
        assertEquals("identical state must not rebuild", base, ModelPlanTree.signature(batches(), rows()))

        val generating = batches().mapIndexed { index, batch ->
            if (index == 0) batch.copy(phase = BatchPhase.DONE) else batch
        }
        assertNotEquals("a phase change must rebuild", base, ModelPlanTree.signature(generating, rows()))

        val progressed = rows().map { if (it.id == "k1") it.copy(status = RowStatus.READY) else it }
        assertNotEquals("a row finishing must rebuild", base, ModelPlanTree.signature(batches(), progressed))
    }

    @Test
    fun theRowsStayNarrowAndPaintInsideTheColumn() {
        val width = 360
        val root = ModelPlanTree.build(batches(), rows())
        val tree = JTree(DefaultTreeModel(root)).apply {
            isRootVisible = false
            rowHeight = 20
            cellRenderer = ModelPlanTree.Renderer()
            font = font.deriveFont(Font.PLAIN, 11f)
        }
        // Models open, languages closed: exactly the default the panel applies. Expanding by path,
        // not by row index -- expanding the first model shifts every later index, which silently
        // expanded a language and produced blank rows in the first version of this test.
        for (index in 0 until root.childCount) {
            val model = root.getChildAt(index) as DefaultMutableTreeNode
            tree.expandPath(javax.swing.tree.TreePath(model.path))
        }

        val image = BufferedImage(width, 400, BufferedImage.TYPE_INT_ARGB)
        val graphics = image.createGraphics()
        try {
            tree.setSize(width, 400)
            tree.doLayout()

            val visibleRows = tree.rowCount
            // Two models plus the two languages that actually have work (it, es and nl are done).
            assertEquals("2 models + 2 working languages, with no translations showing", 2 + 2, visibleRows)

            val labels = mutableListOf<String>()
            for (row in 0 until visibleRows) {
                val path = tree.getPathForRow(row)
                val payload = (path.lastPathComponent as DefaultMutableTreeNode).userObject
                labels.add(
                    when (payload) {
                        is ModelPlanTree.BatchNode -> ModelPlanTree.batchLabel(payload)
                        is ModelPlanTree.LanguageNode -> ModelPlanTree.languageLabel(payload)
                        else -> ""
                    },
                )
            }
            assertTrue("no row may render as blank: $labels", labels.none { it.isBlank() })
            for (label in labels) {
                assertTrue("row too long for a narrow tool window (${label.length} chars): $label", label.length <= 64)
            }

            Files.createDirectories(Path.of("build", "tmp"))
            Files.writeString(
                Path.of("build", "tmp", "model-plan-tree.txt"),
                labels.joinToString(separator) + separator + separator + "visible rows: $visibleRows" +
                    separator + "width: $width",
            )

            tree.paint(graphics)
            javax.imageio.ImageIO.write(image, "png", Path.of("build", "tmp", "model-plan-tree.png").toFile())

            val background = tree.background.rgb
            var maxX = -1
            var painted = 0
            for (y in 0 until minOf(image.height, visibleRows * tree.rowHeight + 4)) {
                for (x in 0 until width) {
                    val argb = image.getRGB(x, y)
                    if ((argb ushr 24) != 0 && argb != background) {
                        painted++
                        if (x > maxX) maxX = x
                    }
                }
            }
            Files.writeString(
                Path.of("build", "tmp", "model-plan-tree.txt"),
                Files.readString(Path.of("build", "tmp", "model-plan-tree.txt")) +
                    separator + "painted pixels: $painted" + separator + "right edge: ${maxX + 1}",
            )
            assertTrue("nothing painted; the preview is blank", painted > 0)
            assertTrue("tree content overflows the ${width}px column: right edge $maxX", maxX <= width - 1)
        } finally {
            graphics.dispose()
        }
    }

    @Test
    fun expansionDefaultsAreModelsOpenAndLanguagesClosed() {
        val state = ModelPlanTree.ExpansionState()
        val model = ModelPlanTree.BatchNode("index-translate:9b", 1, 2, "Generating", 30)
        val language = ModelPlanTree.LanguageNode("de", 2)
        assertTrue("models open by default", state.shouldExpand(model))
        assertTrue("languages closed by default", !state.shouldExpand(language))
    }

    @Test
    fun collapsingEveryModelStaysCollapsed() {
        // The regression this was written for: tracking expanded models made "all collapsed" look
        // like "nothing chosen", which re-expanded everything on the next rebuild.
        val state = ModelPlanTree.ExpansionState()
        val first = ModelPlanTree.BatchNode("index-translate:9b", 1, 2, "Generating", 30)
        val second = ModelPlanTree.BatchNode("translategemma:12b", 2, 2, "Waiting for slot", 21)
        state.record(first, false)
        state.record(second, false)

        assertTrue("first model must stay closed", !state.shouldExpand(first))
        assertTrue("second model must stay closed", !state.shouldExpand(second))

        // And expanding one again is remembered as an exception to the closed set.
        state.record(first, true)
        assertTrue(state.shouldExpand(first))
        assertTrue(!state.shouldExpand(second))
    }

    @Test
    fun anExpandedLanguageSurvivesARebuild() {
        val state = ModelPlanTree.ExpansionState()
        val de = ModelPlanTree.LanguageNode("de", 2)
        state.record(de, true)
        assertTrue(state.shouldExpand(de))
        state.record(de, false)
        assertTrue(!state.shouldExpand(de))
    }

    @Test
    fun theRendererSaysSentencesAndGreysWhatIsFinished() {
        val renderer = ModelPlanTree.Renderer()
        val tree = JTree(DefaultTreeModel(DefaultMutableTreeNode("root")))

        val doneModel = DefaultMutableTreeNode(ModelPlanTree.BatchNode("index-translate:9b", 1, 2, "Done", 30))
        renderer.getTreeCellRendererComponent(tree, doneModel, false, true, false, 0, false)
        assertEquals("1/2 · index-translate:9b — Done · 30 row(s)", renderer.text)

        val languageWithWork = DefaultMutableTreeNode(ModelPlanTree.LanguageNode("de", 2))
        renderer.getTreeCellRendererComponent(tree, languageWithWork, false, false, false, 0, false)
        assertEquals("de — 2 to do", renderer.text)

        val translation = DefaultMutableTreeNode(ModelPlanTree.TranslationNode("k1", "Settings", "SOURCE_CHANGED"))
        renderer.getTreeCellRendererComponent(tree, translation, false, false, true, 0, false)
        assertEquals("Settings — source changed", renderer.text)

        // A finished model and an idle language are greyed; a working one is not.
        val active = DefaultMutableTreeNode(ModelPlanTree.BatchNode("translategemma:12b", 2, 2, "Generating", 21))
        val activeColor = renderer.getTreeCellRendererComponent(tree, active, false, true, false, 0, false).foreground
        val doneColor = renderer.getTreeCellRendererComponent(tree, doneModel, false, true, false, 0, false).foreground
        assertTrue("a done model must look different from an active one", activeColor != doneColor)
    }

    @Test
    fun buildingALargeRunStaysCheapAndTheSignatureIsStable() {
        // 231 languages x 20 rows is a realistic worst case for the work list; the guard only helps
        // if both building and signing are cheap.
        val locales = (0 until 231).map { "loc-$it" }
        val batches = locales.chunked(120).mapIndexed { index, slice ->
            BatchState("model-$index", index + 1, 2, BatchPhase.WAITING, slice.size, slice)
        }
        val rows = locales.flatMap { locale -> (0 until 20).map { row("$locale-$it", locale, RowStatus.MISSING) } }

        val firstSignature = ModelPlanTree.signature(batches, rows)
        val startBuild = System.nanoTime()
        val root = ModelPlanTree.build(batches, rows)
        val buildMs = (System.nanoTime() - startBuild) / 1_000_000

        assertEquals(2, root.childCount)
        assertEquals("every language is represented", 231, (0 until root.childCount).sumOf { index ->
            (root.getChildAt(index) as DefaultMutableTreeNode).childCount
        })
        assertTrue("building 4,620 rows took ${buildMs}ms", buildMs < 1500)

        // The signature must be stable across identical states, or the tree would rebuild per token.
        val startSign = System.nanoTime()
        assertEquals(firstSignature, ModelPlanTree.signature(batches, rows))
        val signMs = (System.nanoTime() - startSign) / 1_000_000
        assertTrue("signing 4,620 rows took ${signMs}ms", signMs < 500)

        Files.writeString(
            Path.of("build", "tmp", "model-plan-tree.txt"),
            Files.readString(Path.of("build", "tmp", "model-plan-tree.txt")) + separator +
                "large run: 231 locales x 20 rows = 4620 leaves, build ${buildMs}ms, signature ${signMs}ms",
        )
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
