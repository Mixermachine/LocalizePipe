package de.aarondietz.localizepipe.ui.swing

import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import java.awt.Component
import java.awt.Dimension
import javax.swing.JTextArea

/**
 * A label that wraps instead of clipping, and reports the height it will actually need.
 *
 * A JLabel cuts a long sentence at the container edge with no ellipsis, which is how a refusal reason
 * came to read "…Index-Translate 9B (hf.co/IndexTe" in the tool window. A JTextArea wraps, but only
 * once it knows its width, and a layout asks for the preferred size before it gives one: so the width
 * comes from [wrapWidth] when the caller knows it (the wizard pages, fixed dialog width), and from the
 * parent otherwise (the tool window, which can be dragged from 400 px to a full screen).
 */
class WrappingText(
    text: String = "",
    private val wrapWidth: Int? = null,
    private val maximumWidth: Int = wrapWidth ?: Int.MAX_VALUE,
) : JTextArea(text) {

    init {
        isEditable = false
        isOpaque = false
        lineWrap = true
        wrapStyleWord = true
        border = JBUI.Borders.empty()
        font = UIUtil.getLabelFont()
        foreground = UIUtil.getLabelForeground()
        alignmentX = Component.LEFT_ALIGNMENT
    }

    override fun getPreferredSize(): Dimension {
        val available = (wrapWidth ?: parent?.width?.takeIf { it > 0 } ?: FALLBACK_WIDTH) -
            insets.left - insets.right
        val width = available.coerceAtLeast(MINIMUM_WIDTH)
        // The wrap needs a width before it can answer with a height; laying the text out at this
        // width is what makes a two-line paragraph report two lines instead of one.
        setSize(width, Short.MAX_VALUE.toInt())
        return Dimension(width, super.getPreferredSize().height)
    }

    override fun getMaximumSize(): Dimension = Dimension(maximumWidth, preferredSize.height)

    private companion object {
        /** Before the first layout there is no parent width; nothing is narrower than this in practice. */
        const val FALLBACK_WIDTH = 600
        const val MINIMUM_WIDTH = 80
    }
}
