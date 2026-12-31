package de.aarondietz.localizepipe.vcs

import com.intellij.openapi.vcs.ui.RefreshableOnComponent
import java.awt.BorderLayout
import javax.swing.JCheckBox
import javax.swing.JComponent
import javax.swing.JPanel

internal class TranslationPreflightCheckinPanel : RefreshableOnComponent {
    val checkBox: JCheckBox = JCheckBox("Run LocalizePipe translation pre-flight").apply {
        name = "commitPreflightRunCheckBox"
        toolTipText = "Runs the whole-project LocalizePipe translation pre-flight before this commit. " +
            "Unchecked by default for every commit."
    }

    private val component: JComponent = JPanel(BorderLayout()).apply {
        add(checkBox, BorderLayout.CENTER)
    }

    var isSelected: Boolean
        get() = checkBox.isSelected
        set(value) {
            checkBox.isSelected = value
        }

    override fun getComponent(): JComponent = component

    override fun saveState() {
        // Per-commit selection is deliberately not persisted across commits.
    }

    override fun restoreState() {
        checkBox.isSelected = false
    }

}
