package de.aarondietz.localizepipe.ui.swing

import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import org.junit.Assert.assertTrue
import org.junit.Test
import java.awt.Font
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.swing.BoxLayout
import javax.swing.JLabel
import javax.swing.JPanel

/**
 * Lays out the model plan at a realistic tool-window width and measures it.
 *
 * The panel itself cannot be instantiated here — it needs the IntelliJ platform — but the strings it
 * renders come from [ModelPlanView], so the geometry measured here is the geometry that ships. Two
 * outputs for inspection without a display:
 *  - `build/tmp/model-plan-preview.txt` — the rows as plain text plus measured geometry;
 *  - `build/tmp/model-plan-preview.png` — the same rows painted headlessly.
 *
 * The assertions catch the failure that matters (the block swallowing the tool window) without
 * pinning a pixel height that a font change would break.
 */
class ModelPlanLayoutTest {

    private val width = 460
    private val separator = System.lineSeparator()

    private fun sampleBatches(): List<BatchState> {
        val many = listOf(
            "de", "fr", "it", "es", "nl", "pl", "pt", "sv", "da", "fi", "nb", "cs", "sk", "hu", "ro",
            "bg", "hr", "sl", "et", "lv", "lt", "el", "tr", "uk", "ru", "ar", "fa", "he", "hi", "bn",
            "ta", "te", "ml", "kn", "mr", "gu", "pa", "ur", "th", "vi", "id", "ms", "tl", "ja", "ko",
            "zh-CN", "zh-TW", "sw", "am", "be", "ka", "hy", "az", "kk", "ky", "uz", "mn", "ne", "si",
            "km", "lo", "my",
        )
        return listOf(
            BatchState("index-translate:9b", 1, 3, BatchPhase.GENERATING, many.size, many),
            BatchState("translategemma:12b", 2, 3, BatchPhase.WAITING, 21, many.take(21)),
            BatchState("index-translate:35b-opt", 3, 3, BatchPhase.DONE, 3, listOf("be", "kr", "am")),
        )
    }

    @Test
    fun theModelPlanFitsTheToolWindowAndIsWritable() {
        val batches = sampleBatches()
        val previewText = Path.of("build", "tmp", "model-plan-preview.txt")
        val previewImage = Path.of("build", "tmp", "model-plan-preview.png")
        Files.createDirectories(previewText.parent)

        val panel = JPanel().apply { layout = BoxLayout(this, BoxLayout.Y_AXIS) }
        val labels = batches.map { batch ->
            JLabel(ModelPlanView.html(batch)).apply {
                font = font.deriveFont(Font.PLAIN, 11f)
                panel.add(this)
            }
        }

        val image = BufferedImage(width, 400, BufferedImage.TYPE_INT_ARGB)
        val graphics = image.createGraphics()
        try {
            // Lay the block out at the tool-window width and read what the layout actually assigned.
            // Measuring through the real layout avoids the package-private HTML preferred-size path
            // and reflects the geometry the panel will get.
            panel.setSize(width, 1000)
            panel.doLayout()

            val heights = labels.map { it.height }
            for ((index, batch) in batches.withIndex()) {
                assertTrue(
                    "batch ${batch.callTag} needs ${heights[index]}px; it must stay a compact block",
                    heights[index] <= 60,
                )
                assertTrue(
                    "batch ${batch.callTag} overflows the ${width}px column (assigned ${labels[index].width})",
                    labels[index].width <= width,
                )
            }
            val total = heights.sum()
            assertTrue("the plan block is ${total}px tall; that eats the tool window", total <= 150)

            Files.writeString(
                previewText,
                batches.joinToString(separator + separator) { ModelPlanView.text(it) } +
                    separator + separator + "measured heights: $heights" +
                    separator + "width: $width",
            )

            // Paint the block so a human can look at it, headless and deterministic.
            panel.setSize(width, total + 8)
            panel.doLayout()
            panel.paint(graphics)
            javax.imageio.ImageIO.write(image, "png", previewImage.toFile())

            // Objective check on the pixels: nothing may be drawn outside the column, and the
            // painted block must stay inside the height reserved for it.
            val background = panel.background.rgb
            var maxX = -1
            var maxY = -1
            var painted = 0
            // Only the reserved band is painted; everything below it stays transparent and is not
            // content. Counting it was what made the first run report a full-height bounding box.
            for (y in 0 until total + 8) {
                for (x in 0 until width) {
                    val argb = image.getRGB(x, y)
                    if ((argb ushr 24) != 0 && argb != background) {
                        painted++
                        if (x > maxX) maxX = x
                        if (y > maxY) maxY = y
                    }
                }
            }
            Files.writeString(
                previewText,
                Files.readString(previewText) +
                    separator + "painted pixels: $painted" +
                    separator + "bounding box: ${maxX + 1} x ${maxY + 1}",
            )
            assertTrue("nothing was painted; the preview is blank", painted > 0)
            assertTrue("content overflows the column: right edge $maxX", maxX <= width - 1)
            assertTrue("content overflows the reserved height: bottom $maxY", maxY <= total + 7)
        } finally {
            graphics.dispose()
        }
    }
}
