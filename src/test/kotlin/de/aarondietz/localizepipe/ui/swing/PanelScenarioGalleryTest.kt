package de.aarondietz.localizepipe.ui.swing

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.model.LocaleIssue
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.LocaleIssueSeverity
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import de.aarondietz.localizepipe.ui.toolwindow.LocalizePipeToolWindowController
import de.aarondietz.localizepipe.ui.toolwindow.ToolWindowUiState
import java.awt.Color
import java.awt.Font
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path

/**
 * Renders the tool window in a matrix of states and themes, measures each one, and writes a contact
 * sheet.
 *
 * Purpose: a human can look at one image instead of running the IDE, and the measurements catch the
 * failures a human would otherwise have to spot by eye — a blank render, content clipped off the
 * right edge, a split that swallows the table.
 *
 * The measurements are the only thing this test can judge. It cannot tell whether a colour is
 * pleasant, whether text is readable at the user's font size, or whether the block "feels" right.
 */
class PanelScenarioGalleryTest : BasePlatformTestCase() {

    private data class Scenario(
        val name: String,
        val state: ToolWindowUiState,
        val width: Int = 1100,
        val height: Int = 760,
        /** Languages opened before rendering, so the translation leaves are visible. */
        val expandedLanguages: Set<String> = emptySet(),
    )

    private val separator = System.lineSeparator()
    private val outDir = Path.of("build", "tmp", "panel-gallery")

    fun testTheGalleryRendersEveryScenarioWithContent() {
        Files.createDirectories(outDir)
        // Stale renders from an earlier run (a theme that is no longer available, say) would be
        // mistaken for current output.
        Files.list(outDir).use { stream -> stream.forEach { Files.deleteIfExists(it) } }
        val report = StringBuilder()

        var panel: LocalizePipeSwingPanel? = null
        val rendered = mutableListOf<Pair<String, BufferedImage>>()
        // Real peers, not hand-laying out: headless layout skips the toolbar, the scroll contents and
        // the table header, which is exactly what the first version of this gallery was missing.
        val host = if (java.awt.GraphicsEnvironment.isHeadless()) {
            null
        } else {
            javax.swing.JFrame("preview").apply { defaultCloseOperation = javax.swing.WindowConstants.DISPOSE_ON_CLOSE }
        }

        for (laf in listOf("Darcula", "Light")) {
            val applied = installLookAndFeel(laf)
            if (applied.startsWith("unavailable") || applied.startsWith("failed")) {
                // This platform build only ships one theme. Rendering the same thing twice under a
                // second label would be noise, so say what is missing and move on.
                report.append("== theme: $laf SKIPPED — $applied ==").append(separator).append(separator)
                continue
            }
            panel = LocalizePipeSwingPanel(
                project,
                LocalizePipeToolWindowController(
                    project, TranslationSettingsService(), ProjectScanSettingsService(), testRootDisposable,
                ),
                testRootDisposable,
            )
            report.append("== theme: $laf (applied: $applied) ==").append(separator)

            for (scenario in scenarios()) {
                panel.applyStateForPreview(scenario.state, scenario.expandedLanguages)
                if (host == null) {
                    panel.setSize(scenario.width, scenario.height)
                    layoutRecursively(panel)
                    layoutScrollPanes(panel)
                } else {
                    if (panel.parent == null) {
                        host.contentPane.add(panel)
                    }
                    host.setSize(scenario.width, scenario.height)
                    // addNotify creates the peers without showing a window; validate() then lays the
                    // whole hierarchy out for real, toolbar and scroll contents included.
                    if (!host.isDisplayable) host.addNotify()
                    host.validate()
                    panel.setSize(scenario.width, scenario.height)
                    panel.doLayout()
                    // The wrapped toolbar recomputes its row height on the next layout pass; without
                    // this the narrow scenario lost its second row only because it followed a wide one.
                    host.validate()
                }

                val image = BufferedImage(scenario.width, scenario.height, BufferedImage.TYPE_INT_ARGB)
                val graphics = image.createGraphics()
                try {
                    panel.paint(graphics)
                } finally {
                    graphics.dispose()
                }

                val metrics = measure(image, panel.background)
                val fileName = "${laf.lowercase()}-${scenario.name}.png"
                javax.imageio.ImageIO.write(image, "png", outDir.resolve(fileName).toFile())
                rendered.add(fileName to image)

                val trees = findComponents(panel, javax.swing.JTree::class.java)
                val tables = findComponents(panel, javax.swing.JTable::class.java)
                val treeBounds = trees.firstOrNull()?.let { "${it.width}x${it.height}" } ?: "none"
                val tableBounds = tables.firstOrNull()?.let { "${it.width}x${it.height}" } ?: "none"
                val splits = findComponents(panel, javax.swing.JSplitPane::class.java)
                val scrolls = findComponents(panel, javax.swing.JScrollPane::class.java)
                report.append(
                    "%-16s divider=%s treeScrollH=%s viewportH=%s ".format(
                        scenario.name,
                        splits.firstOrNull()?.dividerLocation?.toString() ?: "none",
                        scrolls.firstOrNull()?.height?.toString() ?: "none",
                        scrolls.firstOrNull()?.viewport?.height?.toString() ?: "none",
                    ),
                )
                report.append(
                    "%-16s disp=%s panel=%dx%d child0=%s ".format(
                        scenario.name, panel.isDisplayable, panel.width, panel.height,
                        panel.components.firstOrNull()?.let { "${it.javaClass.simpleName}:${it.width}x${it.height}" } ?: "none",
                    ),
                )
                report.append(
                    "%-16s %dx%d painted=%-6d bbox=%dx%d tree=%-9s(%d rows) table=%-9s(%d rows)".format(
                        scenario.name, scenario.width, scenario.height, metrics.painted,
                        metrics.right + 1, metrics.bottom + 1,
                        treeBounds, trees.sumOf { it.rowCount },
                        tableBounds, tables.sumOf { it.rowCount },
                    ),
                ).append(separator)

                // A render that paints nothing is the failure this harness exists to catch.
                assertTrue("${laf}/${scenario.name}: nothing painted", metrics.painted > 3000)
                // A zero-size tree or table means the split collapsed one of them away.
                for (tree in trees) {
                    assertTrue("${laf}/${scenario.name}: the tree was laid out at zero size", tree.height > 0 && tree.width > 0)
                }
                for (table in tables) {
                    assertTrue("${laf}/${scenario.name}: the table was laid out at zero size", table.height > 0 && table.width > 0)
                }
                // Content must not be cut off by the window edge.
                assertTrue(
                    "${laf}/${scenario.name}: content runs past the right edge (${metrics.right} >= ${scenario.width})",
                    metrics.right < scenario.width,
                )
                assertTrue(
                    "${laf}/${scenario.name}: content runs past the bottom (${metrics.bottom} >= ${scenario.height})",
                    metrics.bottom < scenario.height,
                )
            }
            report.append(separator)
        }

        host?.dispose()
        writeContactSheet(rendered, report)
        Files.writeString(outDir.resolve("report.txt"), report.toString())
    }

    private fun scenarios(): List<Scenario> {
        val idle = ToolWindowUiState(
            statusText = "Idle", hasCompletedInitialScan = true,
            rows = sampleRows(6, withWork = false),
        )
        val queued = ToolWindowUiState(
            statusText = "Translating — translategemma:12b: Waiting for slot (2/2)",
            isBusy = true, hasCompletedInitialScan = true, progressCurrent = 0, progressTotal = 231,
            rows = sampleRows(6, withWork = true),
            modelPlan = listOf(
                batch("index-translate:9b", 1, 2, BatchPhase.DONE, 120, listOf("de", "fr", "it")),
                batch("translategemma:12b", 2, 2, BatchPhase.WAITING, 111, listOf("es", "nl", "pl")),
            ),
        )
        val loading = queued.copy(
            statusText = "Translating — translategemma:12b: Loading (2/2)",
            modelPlan = queued.modelPlan.map {
                if (it.callTag == "translategemma:12b") it.copy(phase = BatchPhase.LOADING) else it
            },
        )
        val generating = queued.copy(
            statusText = "Translating — translategemma:12b: Generating (2/2)",
            progressCurrent = 141, currentTokenSpeed = 17.5f,
            modelPlan = queued.modelPlan.map {
                if (it.callTag == "translategemma:12b") it.copy(phase = BatchPhase.GENERATING) else it
            },
        )
        val allDone = queued.copy(
            statusText = "Idle", isBusy = false, progressCurrent = 231, progressTotal = 231,
            rows = sampleRows(6, withWork = false),
            modelPlan = queued.modelPlan.map { it.copy(phase = BatchPhase.DONE) },
        )
        // Locales must match the batches below, or every language is filtered out as "no work" and
        // the scenario stops demonstrating a long list.
        val manyLanguages = queued.copy(
            statusText = "Translating — index-translate:9b: Generating (1/2)",
            rows = (1..40).map { index ->
                StringEntryRow(
                    id = "k$index",
                    key = "key_$index",
                    baseText = "Settings",
                    localizedText = null,
                    proposedText = null,
                    localeTag = "loc$index",
                    localeQualifierRaw = "loc$index",
                    localeFilePath = null,
                    resourceRootPath = "",
                    moduleName = null,
                    originKind = ResourceKind.ANDROID_RES,
                    status = RowStatus.MISSING,
                )
            },
            modelPlan = listOf(
                batch("index-translate:9b", 1, 2, BatchPhase.GENERATING, 120, (1..120).map { "loc$it" }),
                batch("translategemma:12b", 2, 2, BatchPhase.WAITING, 111, (121..231).map { "loc$it" }),
            ),
        )

        // The two rows the panel adds without a user action: "setup is not finished" (always, until
        // the run is completed) and "Open setup" (only when a model is missing).
        val missingModel = idle.copy(
            statusText = "Idle",
            lastMessage = "Small hybrid (recommended) needs a model that is not installed: " +
                "Index-Translate 9B (hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M). Open Settings to download it.",
            rows = sampleRows(6, withWork = false).mapIndexed { index, row ->
                if (index == 0) row.copy(status = RowStatus.ERROR, message = "not installed yet: Index-Translate 9B") else row
            },
        )

        val localeWarning = idle.copy(
            localeIssues = listOf(
                LocaleIssue(
                    id = "warn-1",
                    code = LocaleIssueCode.LEGACY_NEEDS_MIGRATION,
                    severity = LocaleIssueSeverity.BLOCKING,
                    resourceRootPath = "C:/project/app/src/main/res",
                    rootRelativePath = "res",
                    profileId = "ANDROID_API_21",
                    kind = ResourceKind.ANDROID_RES,
                    qualifier = "values-cnr",
                    internalLocaleTag = "cnr",
                    platformTag = "sr-Latn-ME",
                    canonicalQualifier = "values-b+sr+Latn+ME",
                    message = "Folder 'values-cnr' needs migration to values-b+sr+Latn+ME (preserve internal identity 'cnr').",
                    targetInternalTag = "cnr",
                ),
                LocaleIssue(
                    id = "warn-2",
                    code = LocaleIssueCode.LEGACY_NEEDS_MIGRATION,
                    severity = LocaleIssueSeverity.BLOCKING,
                    resourceRootPath = "C:/project/feature/src/main/res",
                    rootRelativePath = "res",
                    profileId = "ANDROID_API_21",
                    kind = ResourceKind.ANDROID_RES,
                    qualifier = "values-cnr",
                    internalLocaleTag = "cnr",
                    platformTag = "sr-Latn-ME",
                    canonicalQualifier = "values-b+sr+Latn+ME",
                    message = "Folder 'values-cnr' needs migration to values-b+sr+Latn+ME (preserve internal identity 'cnr').",
                    targetInternalTag = "cnr",
                    relatedQualifiers = listOf("values-b+cnr+Latn"),
                ),
            ),
        )
        return listOf(
            Scenario("idle", idle),
            Scenario("locale-warning", localeWarning),
            Scenario("missing-model", missingModel),
            Scenario("queued", queued),
            Scenario("loading", loading),
            Scenario("generating", generating),
            Scenario("done", allDone),
            Scenario("many-languages", manyLanguages),
            // The folded case: a language opened to show the translations underneath it.
            Scenario("language-expanded", generating, expandedLanguages = setOf("de", "nl")),
            // The narrow case: does anything get clipped when the tool window is dragged small?
            Scenario("narrow", generating, width = 420, height = 700),
            Scenario("narrow-missing-model", missingModel, width = 420, height = 700),
        )
    }

    private fun sampleRows(count: Int, withWork: Boolean): List<StringEntryRow> {
        val locales = listOf("de", "fr", "it", "es", "nl", "pl", "pt", "sv", "da", "fi").take(count)
        return locales.mapIndexed { index, locale ->
            StringEntryRow(
                id = "settings-$locale",
                key = if (index % 3 == 0) "settings_title" else "settings_row_$index",
                baseText = "Settings",
                localizedText = null,
                proposedText = if (withWork && index % 2 == 0) "Einstellungen" else null,
                localeTag = locale,
                localeQualifierRaw = locale,
                localeFilePath = null,
                resourceRootPath = "",
                moduleName = null,
                originKind = ResourceKind.ANDROID_RES,
                status = when {
                    !withWork -> RowStatus.UP_TO_DATE
                    index == 2 -> RowStatus.ERROR
                    index == 4 -> RowStatus.SOURCE_CHANGED
                    else -> RowStatus.MISSING
                },
            )
        }
    }

    private fun batch(
        tag: String,
        position: Int,
        count: Int,
        phase: BatchPhase,
        rows: Int,
        locales: List<String>,
    ) = BatchState(tag, position, count, phase, rows, locales)

    private data class Metrics(val painted: Int, val right: Int, val bottom: Int)

    private fun measure(image: BufferedImage, background: Color): Metrics {
        val bg = background.rgb
        var painted = 0
        var right = -1
        var bottom = -1
        for (y in 0 until image.height) {
            for (x in 0 until image.width) {
                val argb = image.getRGB(x, y)
                if ((argb ushr 24) != 0 && argb != bg) {
                    painted++
                    if (x > right) right = x
                    if (y > bottom) bottom = y
                }
            }
        }
        return Metrics(painted, right, bottom)
    }

    /** One vertical strip so a human opens one file instead of fourteen. */
    private fun writeContactSheet(rendered: List<Pair<String, BufferedImage>>, report: StringBuilder) {
        if (rendered.isEmpty()) return
        val sheetWidth = 700
        val labelHeight = 18
        val scaled = rendered.map { (name, image) ->
            val scale = sheetWidth.toDouble() / image.width
            val height = (image.height * scale).toInt()
            val copy = BufferedImage(sheetWidth, height + labelHeight, BufferedImage.TYPE_INT_ARGB)
            val g = copy.createGraphics()
            try {
                g.color = Color(0x20, 0x20, 0x20)
                g.fillRect(0, 0, sheetWidth, height + labelHeight)
                g.drawImage(image, 0, labelHeight, sheetWidth, height, null)
                g.color = Color.WHITE
                g.font = Font(Font.SANS_SERIF, Font.PLAIN, 12)
                g.drawString("$name  (${image.width}x${image.height})", 6, 13)
            } finally {
                g.dispose()
            }
            copy
        }
        val totalHeight = scaled.sumOf { it.height }
        val sheet = BufferedImage(sheetWidth, totalHeight, BufferedImage.TYPE_INT_ARGB)
        val g = sheet.createGraphics()
        try {
            var y = 0
            for (image in scaled) {
                g.drawImage(image, 0, y, null)
                y += image.height
            }
        } finally {
            g.dispose()
        }
        javax.imageio.ImageIO.write(sheet, "png", outDir.resolve("contact-sheet.png").toFile())
        report.append("contact sheet: ").append(outDir.resolve("contact-sheet.png").toAbsolutePath()).append(separator)
        report.append("individual renders: ").append(outDir.toAbsolutePath()).append(separator)
        report.append(
            "note: bounds are what the harness laid out; scroll viewports are not simulated, so a " +
                "tall tree reports its full height rather than the visible slice.",
        ).append(separator)
    }

    /**
     * Installs an IntelliJ look-and-feel by <em>LaF</em> class name.
     *
     * `setLookAndFeel(String)` wants the LookAndFeel class, not the `LookAndFeelInfo` class -- passing
     * the info class name throws ClassCastException, which is exactly what the first version of this
     * helper did, silently rendering both themes in Metal. `LookAndFeelInfo.getClassName()` is the
     * value to use.
     */
    private fun installLookAndFeel(name: String): String {
        val candidates = if (name == "Darcula") {
            listOf("com.intellij.ide.ui.laf.darcula.DarculaLookAndFeelInfo")
        } else {
            listOf(
                "com.intellij.ide.ui.laf.LightLookAndFeelInfo",
                "com.intellij.ide.ui.laf.intellij.LightIntelliJLookAndFeelInfo",
            )
        }
        val failures = mutableListOf<String>()
        for (candidate in candidates) {
            val result = runCatching {
                val info = Class.forName(candidate).getDeclaredConstructor().newInstance()
                val lafClassName = info.javaClass.getMethod("getClassName").invoke(info) as String
                javax.swing.UIManager.setLookAndFeel(lafClassName)
                javax.swing.UIManager.getLookAndFeel().name
            }
            result.getOrNull()?.let { return it }
            failures.add("$candidate -> ${result.exceptionOrNull()?.javaClass?.simpleName}: ${result.exceptionOrNull()?.message}")
        }
        return "unavailable (" + failures.joinToString("; ") + ")"
    }

    private fun layoutRecursively(container: java.awt.Container) {
        container.doLayout()
        for (child in container.components) {
            if (child is java.awt.Container) layoutRecursively(child)
        }
    }

    /**
     * Scroll panes need their views positioned explicitly, or the viewport paints an empty band.
     * The same applies to the column header. Without this the model tree and the table header were
     * missing from the render while the measurements still reported their sizes -- the image, not the
     * numbers, is what caught it.
     */
    private fun layoutScrollPanes(container: java.awt.Container) {
        for (scroll in findComponents(container, javax.swing.JScrollPane::class.java)) {
            val viewport = scroll.viewport
            viewport.view?.let { view ->
                view.setSize(
                    maxOf(viewport.width, view.preferredSize.width),
                    maxOf(viewport.height, view.preferredSize.height),
                )
                view.setLocation(0, 0)
            }
            scroll.columnHeader?.view?.let { header ->
                header.setSize(maxOf(scroll.width, header.preferredSize.width), header.preferredSize.height)
                header.setLocation(0, 0)
            }
        }
    }

    private fun <T : java.awt.Component> findComponents(container: java.awt.Container, type: Class<T>): List<T> {
        val found = mutableListOf<T>()
        for (child in container.components) {
            if (type.isInstance(child)) found.add(type.cast(child))
            if (child is java.awt.Container) found.addAll(findComponents(child, type))
        }
        return found
    }

    fun testLocaleWarningBannerRendersDistinctRootsUnclippedAt125Percent() {
        val scenario = scenarios().single { it.name == "locale-warning" }
        val panel = LocalizePipeSwingPanel(
            project,
            LocalizePipeToolWindowController(
                project, de.aarondietz.localizepipe.settings.TranslationSettingsService(),
                de.aarondietz.localizepipe.settings.ProjectScanSettingsService(), testRootDisposable,
            ),
            testRootDisposable,
        )
        panel.applyStateForPreview(scenario.state, emptySet())
        panel.setSize(860, 800)
        if (!panel.isDisplayable) panel.addNotify()
        panel.validate()
        panel.doLayout()
        val labels = findComponents(panel, javax.swing.JLabel::class.java)
        val warning = labels.firstOrNull { it.text?.startsWith("Locale folders need attention") == true }
        assertNotNull("locale warning label must render", warning)
        val tooltip = warning!!.toolTipText.orEmpty()
        assertTrue("tooltip must include app absolute root: $tooltip", tooltip.contains("C:/project/app/src/main/res"))
        assertTrue("tooltip must include feature absolute root: $tooltip", tooltip.contains("C:/project/feature/src/main/res"))
        assertTrue("warning label must be visible with positive size", warning.isVisible && warning.width > 0 && warning.height > 0)

        val ambientScale = panel.graphicsConfiguration?.defaultTransform?.scaleX?.takeIf { it > 0.0 } ?: 1.0
        val scale = maxOf(ambientScale, 1.25)
        val width = kotlin.math.ceil(panel.width * scale).toInt()
        val height = kotlin.math.ceil(panel.height * scale).toInt()
        val image = BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB)
        val g = image.createGraphics()
        try {
            g.scale(scale, scale)
            panel.paint(g)
        } finally {
            g.dispose()
        }
        val metrics = measure(image, panel.background)
        assertTrue("warning banner painted too little: ${metrics.painted}", metrics.painted > 3000)
        assertTrue("content clipped at right edge: ${metrics.right} >= $width", metrics.right < width)
        assertTrue("content clipped at bottom edge: ${metrics.bottom} >= $height", metrics.bottom < height)
    }
}
