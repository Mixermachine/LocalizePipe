package de.aarondietz.localizepipe.ui.swing

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import java.nio.file.Files
import java.nio.file.Path

/**
 * Can a platform test create real windows on this machine?
 *
 * Headless layout renders a partial panel (no toolbar, no scroll contents), so a faithful preview
 * needs a display. This probe records what the test JVM actually allows rather than assuming either
 * way: run it with `JAVA_TOOL_OPTIONS=-Djava.awt.headless=false` to see the difference.
 */
class HeadlessProbeTest : BasePlatformTestCase() {

    fun testRecordsWhetherRealWindowsArePossible() {
        val headless = java.awt.GraphicsEnvironment.isHeadless()
        val frame = runCatching {
            val created = javax.swing.JFrame("probe")
            created.setSize(200, 100)
            created.dispose()
            "ok"
        }.getOrElse { "${it.javaClass.simpleName}: ${it.message}" }

        val buffer = runCatching {
            val image = java.awt.image.BufferedImage(100, 50, java.awt.image.BufferedImage.TYPE_INT_ARGB)
            val g = image.createGraphics()
            try {
                javax.swing.JLabel("x").paint(g)
            } finally {
                g.dispose()
            }
            "ok"
        }.getOrElse { "${it.javaClass.simpleName}: ${it.message}" }

        val report = "headless=$headless" + System.lineSeparator() +
            "jframe=$frame" + System.lineSeparator() +
            "paint=$buffer" + System.lineSeparator()
        Files.createDirectories(Path.of("build", "tmp"))
        Files.writeString(Path.of("build", "tmp", "headless-probe.txt"), report)
    }
}
