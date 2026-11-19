package de.aarondietz.localizepipe.ui.dialog

import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.ui.components.JBScrollPane
import de.aarondietz.localizepipe.model.LanguageEvidenceReport
import java.awt.Dimension
import javax.swing.JComponent
import javax.swing.JEditorPane

/**
 * Evidence for one language's verdict, reachable from the tool window.
 *
 * The same HTML already existed as a tooltip inside a modal language dialog, which meant the one
 * explanation the product offers was hidden behind a dialog the user had no reason to open. This
 * is read-only: it states what was measured and what was not, and never offers an action.
 */
class LanguageEvidenceDialog(
    project: Project?,
    private val localeTag: String,
    private val machineNotes: List<String> = emptyList(),
) : DialogWrapper(project) {

    init {
        title = "Language Evidence — $localeTag"
        init()
    }

    override fun createCenterPanel(): JComponent {
        val pane = JEditorPane("text/html", LanguageEvidenceReport.html(localeTag, machineNotes)).apply {
            isEditable = false
            putClientProperty(JEditorPane.HONOR_DISPLAY_PROPERTIES, java.lang.Boolean.TRUE)
            caretPosition = 0
        }
        return JBScrollPane(pane).apply { preferredSize = Dimension(520, 420) }
    }

    override fun createActions(): Array<javax.swing.Action> = arrayOf(okAction)

    companion object {
        fun show(project: Project?, localeTag: String, machineNotes: List<String> = emptyList()) {
            LanguageEvidenceDialog(project, localeTag, machineNotes).show()
        }
    }
}
