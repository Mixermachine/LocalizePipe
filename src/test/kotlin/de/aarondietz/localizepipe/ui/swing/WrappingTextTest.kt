package de.aarondietz.localizepipe.ui.swing

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.awt.BorderLayout
import javax.swing.JPanel

/**
 * The component exists because a clipped sentence is worse than no sentence: it reported the height
 * of one line while painting two, and the second line fell outside the panel.
 */
class WrappingTextTest {

    private val sentence =
        "Small hybrid (recommended) needs a model that is not installed: Index-Translate 9B " +
            "(hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M). Open Settings to download it."

    @Test
    fun aFixedWidthCountsTheWrappedLines() {
        val narrow = WrappingText(sentence, wrapWidth = 200)
        val wide = WrappingText(sentence, wrapWidth = 2000)
        val lineHeight = narrow.getFontMetrics(narrow.font).height

        assertEquals(200, narrow.preferredSize.width)
        assertTrue(
            "narrow text must report more than one line, was ${narrow.preferredSize.height}",
            narrow.preferredSize.height >= 2 * lineHeight,
        )
        assertTrue(
            "wide text must report fewer lines than narrow text",
            wide.preferredSize.height < narrow.preferredSize.height,
        )
    }

    @Test
    fun withoutAFixedWidthTheParentDecides() {
        val panel = JPanel(BorderLayout())
        val text = WrappingText(sentence)
        panel.add(text, BorderLayout.CENTER)
        panel.setSize(300, 200)

        // The parent's width, not a fallback: the tool window can be dragged to any width.
        assertEquals(300, text.preferredSize.width)
    }

    @Test
    fun theMaximumSizeKeepsTheDialogGeometry() {
        // Page prose is 540 wide in a 620 dialog: BoxLayout stretches anything not capped.
        val prose = WrappingText("Settings", wrapWidth = 540, maximumWidth = 620)

        assertEquals(620, prose.maximumSize.width)
        assertEquals(prose.preferredSize.height, prose.maximumSize.height)
    }

    @Test
    fun anEmptyTextNeedsOneLineNotZero() {
        val lineHeight = WrappingText("x", wrapWidth = 400).getFontMetrics(WrappingText().font).height

        assertTrue(WrappingText("", wrapWidth = 400).preferredSize.height >= lineHeight)
    }
}
