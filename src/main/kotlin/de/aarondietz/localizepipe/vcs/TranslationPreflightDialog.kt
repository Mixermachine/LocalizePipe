package de.aarondietz.localizepipe.vcs

import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.ui.components.JBScrollPane
import java.awt.BorderLayout
import java.awt.Dimension
import javax.swing.Action
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JPanel
import javax.swing.JTextArea

internal class TranslationPreflightDialog(
    project: Project,
    private val report: TranslationPreflightReport,
) : DialogWrapper(project, true) {
    init {
        title = "LocalizePipe Translation Pre-Flight"
        setOKButtonText("Commit Anyway")
        setCancelButtonText("Cancel")
        init()
    }

    override fun createCenterPanel(): JComponent {
        val summary = JLabel(report.summaryText())
        val details = JTextArea(report.detailsText()).apply {
            isEditable = false
            lineWrap = true
            wrapStyleWord = true
            rows = 10
            columns = 70
        }
        val scroll = JBScrollPane(details).apply {
            preferredSize = Dimension(680, 280)
        }
        return JPanel(BorderLayout(0, 8)).apply {
            add(summary, BorderLayout.NORTH)
            add(scroll, BorderLayout.CENTER)
        }
    }

    override fun createActions(): Array<Action> {
        val commitAnyway = getOKAction().apply {
            putValue(Action.NAME, "Commit Anyway")
        }
        val cancel = getCancelAction().apply {
            putValue(Action.NAME, "Cancel")
            putValue(DialogWrapper.DEFAULT_ACTION, true)
        }
        return arrayOf(commitAnyway, cancel)
    }

    companion object {
        fun show(project: Project, report: TranslationPreflightReport): Boolean {
            val dialog = TranslationPreflightDialog(project, report)
            return dialog.showAndGet()
        }
    }
}
