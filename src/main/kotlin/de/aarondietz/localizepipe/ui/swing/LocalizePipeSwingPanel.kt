package de.aarondietz.localizepipe.ui.swing

import com.intellij.ui.JBColor
import com.intellij.icons.AllIcons
import com.intellij.openapi.Disposable
import com.intellij.openapi.actionSystem.*
import com.intellij.openapi.actionSystem.ex.CustomComponentAction
import com.intellij.openapi.actionSystem.impl.ActionButtonWithText
import com.intellij.openapi.actionSystem.toolbarLayout.ToolbarLayoutStrategy
import com.intellij.openapi.components.service
import com.intellij.openapi.options.ShowSettingsUtil
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.ui.IdeBorderFactory
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBPanel
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.components.JBTextArea
import com.intellij.ui.table.JBTable
import de.aarondietz.localizepipe.model.*
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.settings.LocalizePipeSettingsConfigurable
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.ui.dialog.KeyTranslationsDialog
import de.aarondietz.localizepipe.ui.dialog.LanguageEvidenceDialog
import de.aarondietz.localizepipe.ui.dialog.chooseDeleteTranslationTarget
import de.aarondietz.localizepipe.ui.dialog.openLanguageSettingsDialog
import de.aarondietz.localizepipe.ui.toolwindow.LocalizePipeToolWindowController
import de.aarondietz.localizepipe.ui.toolwindow.ToolWindowUiState
import java.awt.*
import java.util.*
import javax.swing.*
import javax.swing.table.AbstractTableModel
import javax.swing.tree.DefaultMutableTreeNode
import javax.swing.tree.DefaultTreeModel

class LocalizePipeSwingPanel(
    private val project: Project,
    private val controller: LocalizePipeToolWindowController,
    disposable: Disposable,
) : JBPanel<LocalizePipeSwingPanel>(BorderLayout()) {

    private var selectedDeleteTargetId: String? = null

    private var currentState: ToolWindowUiState = controller.snapshot()

    init { controller.warmInstalledModels() }
    private var groupedRows: List<GroupedStringRow> = emptyList()

    private val tableModel = GroupedRowsTableModel()
    private val table = JBTable(tableModel)

    private val localesLabel = JBLabel()
    private val statusLabel = JBLabel()
    private val summaryLabel = JBLabel()
    private val modelPlanTree = JTree()
    private val modelPlanScroll = JBScrollPane(modelPlanTree)
    private var modelPlanSignature: String? = null
    /** Languages and models the user expanded; a rebuild must not fold them back. */
    private val expandedLanguages = mutableSetOf<String>()
    /** Models start expanded, so the exception is the one the user closed. */
    private val collapsedBatches = mutableSetOf<String>()
    private var suppressTreeEvents = false
    private val progressBar = JProgressBar()

    // Details card components
    private val detailsCardPanel = JBPanel<JBPanel<*>>(GridBagLayout())
    private val detailKeyLabel = JBLabel()
    private val detailBaseTextArea = createMultiLineTextArea()
    private val detailTargetsLabel = JBLabel()
    private val perLocaleDetailsPanel = JBPanel<JBPanel<*>>(GridBagLayout())

    init {
        setupUi()
        val removeListener = controller.addStateListener {
            SwingUtilities.invokeLater {
                updateState(controller.snapshot())
            }
        }
        Disposer.register(disposable, Disposable { removeListener() })

        // Initial scan trigger
        controller.rescan()
    }

    private fun setupUi() {
        // Toolbar
        val actionGroup = DefaultActionGroup().apply {
            add(ToggleScopeAction())
            add(RescanAction())
            add(TranslateOrCancelAction())
            add(TranslateSelectedAction())
            add(DeleteTranslationAction())
            add(LanguageSettingsAction())
            add(SettingsAction())
        }
        val toolbar = ActionManager.getInstance().createActionToolbar(
            ActionPlaces.TOOLWINDOW_TITLE,
            actionGroup,
            true,
        ).apply {
            layoutStrategy = ToolbarLayoutStrategy.WRAP_STRATEGY
        }
        toolbar.targetComponent = this

        val topPanel = JPanel()
        topPanel.layout = BoxLayout(topPanel, BoxLayout.Y_AXIS)
        topPanel.add(toolbar.component)

        // Status & Locales info section
        val infoPanel = JPanel(GridBagLayout())
        infoPanel.border = BorderFactory.createEmptyBorder(6, 8, 6, 8)
        val gbc = GridBagConstraints().apply {
            fill = GridBagConstraints.HORIZONTAL
            weightx = 1.0
            gridx = 0
            gridy = 0
            insets = Insets(2, 2, 2, 2)
        }

        localesLabel.font = localesLabel.font.deriveFont(Font.BOLD)
        infoPanel.add(localesLabel, gbc)

        gbc.gridy++
        infoPanel.add(statusLabel, gbc)

        gbc.gridy++
        progressBar.isVisible = false
        infoPanel.add(progressBar, gbc)

        gbc.gridy++
        summaryLabel.foreground = summaryLabel.foreground.darker()
        infoPanel.add(summaryLabel, gbc)

        topPanel.add(infoPanel)
        add(topPanel, BorderLayout.NORTH)

        // The run as a tree: model (expanded) -> language (collapsed) -> translations needing work.
        // Models are what the user waits for; 231 expanded languages would be a wall of text.
        modelPlanTree.isRootVisible = false
        modelPlanTree.showsRootHandles = true
        modelPlanTree.rowHeight = 20
        modelPlanTree.cellRenderer = ModelPlanTree.Renderer()
        modelPlanScroll.border = BorderFactory.createEmptyBorder()
        modelPlanScroll.isVisible = false
        modelPlanTree.addTreeExpansionListener(object : javax.swing.event.TreeExpansionListener {
            override fun treeExpanded(event: javax.swing.event.TreeExpansionEvent) = recordExpansion(event, true)
            override fun treeCollapsed(event: javax.swing.event.TreeExpansionEvent) = recordExpansion(event, false)
        })
        modelPlanTree.addTreeSelectionListener {
            val payload = (modelPlanTree.lastSelectedPathComponent as? DefaultMutableTreeNode)?.userObject
            if (payload is ModelPlanTree.TranslationNode) {
                controller.selectRow(payload.rowId)
                updateDetailsPanel()
            }
        }

        // Table
        table.selectionModel.selectionMode = ListSelectionModel.SINGLE_SELECTION
        table.selectionModel.addListSelectionListener { event ->
            if (!event.valueIsAdjusting) {
                val selectedRowIndex = table.selectedRow
                if (selectedRowIndex in 0 until groupedRows.size) {
                    val group = groupedRows[selectedRowIndex]
                    val preferred = group.preferredRow(currentState.selectedRowId)
                    if (preferred.id != currentState.selectedRowId) {
                        controller.selectRow(preferred.id)
                    }
                }
                updateDetailsPanel()
            }
        }
        table.addMouseListener(object : java.awt.event.MouseAdapter() {
            override fun mouseClicked(e: java.awt.event.MouseEvent) {
                if (e.clickCount == 2 && SwingUtilities.isLeftMouseButton(e)) {
                    val row = table.rowAtPoint(e.point)
                    if (row in 0 until groupedRows.size) {
                        val group = groupedRows[row]
                        KeyTranslationsDialog(project, group).show()
                    }
                }
            }
        })
        table.rowHeight = 26
        table.autoResizeMode = JBTable.AUTO_RESIZE_OFF
        configureColumnWidths()

        val scrollPane = JBScrollPane(table)
        scrollPane.border = BorderFactory.createEmptyBorder()

        // Details Panel at bottom
        setupDetailsCard()

        val split = JSplitPane(JSplitPane.VERTICAL_SPLIT, modelPlanScroll, scrollPane).apply {
            resizeWeight = 0.3
            border = BorderFactory.createEmptyBorder()
            dividerSize = 6
        }
        val centerPanel = JPanel(BorderLayout())
        centerPanel.add(split, BorderLayout.CENTER)
        centerPanel.add(detailsCardPanel, BorderLayout.SOUTH)
        add(centerPanel, BorderLayout.CENTER)

        updateState(currentState)
    }

    private fun configureColumnWidths() {
        val columnWidths = intArrayOf(100, 160, 180, 140, 70, 100, 220)
        for (i in columnWidths.indices) {
            if (i < table.columnModel.columnCount) {
                table.columnModel.getColumn(i).preferredWidth = columnWidths[i]
            }
        }
    }

    private fun setupDetailsCard() {
        detailsCardPanel.border = IdeBorderFactory.createTitledBorder("Selected Key Details", false)
        val gbc = GridBagConstraints().apply {
            anchor = GridBagConstraints.WEST
            fill = GridBagConstraints.HORIZONTAL
            weightx = 1.0
            gridx = 0
            gridy = 0
            insets = Insets(2, 6, 2, 6)
        }

        detailsCardPanel.add(detailKeyLabel, gbc)
        gbc.gridy++
        detailsCardPanel.add(detailBaseTextArea, gbc)
        gbc.gridy++
        detailsCardPanel.add(detailTargetsLabel, gbc)
        gbc.gridy++
        detailsCardPanel.add(perLocaleDetailsPanel, gbc)

        detailsCardPanel.isVisible = false
    }

    private fun updateState(newState: ToolWindowUiState) {
        currentState = newState
        groupedRows = GroupedStringRows.fromRows(newState.rows)
        tableModel.setRows(groupedRows)

        // Sync table selection with state
        if (newState.selectedRowId != null) {
            val selectedIndex = groupedRows.indexOfFirst { group ->
                group.rows.any { it.id == newState.selectedRowId }
            }
            if (selectedIndex >= 0 && table.selectedRow != selectedIndex) {
                table.setRowSelectionInterval(selectedIndex, selectedIndex)
            }
        }

        // Update Locales Summary
        localesLabel.text = if (newState.detectedLocales.isEmpty()) {
            "Detected locales: None (scanning...)"
        } else {
            "Detected locales: " + newState.detectedLocales.sorted().joinToString(", ") { localeDisplayLabel(it) }
        }

        // Update Status & Progress Bar
        val errors = newState.rows.count { it.status == RowStatus.ERROR }
        val ready = newState.rows.count { it.status == RowStatus.READY }
        val progressText = if (newState.isBusy && newState.progressTotal > 0) {
            val speedText = if (newState.currentTokenSpeed != null && newState.currentTokenSpeed > 0f) {
                String.format(Locale.US, " (%.1f t/s)", newState.currentTokenSpeed)
            } else ""
            " ${newState.progressCurrent}/${newState.progressTotal}$speedText"
        } else ""
        val headline = if (newState.isBusy) newState.activeOperation.displayName else newState.statusText
        val msgSuffix = if (newState.isBusy || newState.lastMessage.isNullOrBlank()) "" else " | ${newState.lastMessage}"
        statusLabel.text = "Status: $headline$progressText | Ready: $ready | Errors: $errors$msgSuffix"

        if (newState.isBusy) {
            progressBar.isVisible = true
            if (newState.progressTotal > 0) {
                progressBar.isIndeterminate = false
                progressBar.minimum = 0
                progressBar.maximum = newState.progressTotal
                progressBar.value = newState.progressCurrent
            } else {
                progressBar.isIndeterminate = true
            }
        } else {
            progressBar.isVisible = false
        }

        // Update Summary Line
        renderModelPlan(newState.modelPlan, newState.rows)

        summaryLabel.text = if (!newState.hasCompletedInitialScan) {
            "Initial scan in progress. No translation data is available yet."
        } else {
            "Strings: ${groupedRows.size} | Locale rows: ${newState.rows.size}"
        }

        updateDetailsPanel()
    }

    private fun updateDetailsPanel() {
        val selectedIndex = table.selectedRow
        val selectedGroup = if (selectedIndex in 0 until groupedRows.size) groupedRows[selectedIndex] else null

        if (selectedGroup != null) {
            val sourceLocaleTag = project.service<ProjectScanSettingsService>().sourceLocaleTag()
            val sourceLocaleName = sourceLocaleDisplayName(sourceLocaleTag)
            val targetLocalesText = selectedGroup.rows
                .map { row -> localeDisplayLabel(row.localeTag) }
                .distinct()
                .joinToString(", ")

            detailKeyLabel.text = "Key: ${selectedGroup.key}"
            detailBaseTextArea.text = "$sourceLocaleName text: ${escapeForDisplay(selectedGroup.baseText)}"
            detailBaseTextArea.caretPosition = 0
            detailTargetsLabel.text = "Target locales: $targetLocalesText"

            perLocaleDetailsPanel.removeAll()
            val innerGbc = GridBagConstraints().apply {
                anchor = GridBagConstraints.WEST
                fill = GridBagConstraints.HORIZONTAL
                weightx = 1.0
                gridx = 0
                gridy = 0
                insets = Insets(1, 0, 1, 0)
            }

            // D-4: one severity computation per visible language per refresh, memoized in the
            // evaluator; the row loop below only looks values up.
            val settings = project.service<TranslationSettingsService>()
            // The installed set is passed in, not defaulted: without it RED_UPGRADE could never
            // be produced, so a state the evaluator supports was unreachable in the product.
            val severityByTag = SeverityEvaluator.modeIndex(
                mode = settings.routingMode,
                localeTags = selectedGroup.rows.map { it.localeTag },
                selectedFamilyId = settings.selectedFamilyId(),
                installed = controller.cachedInstalledModels(),
                sourceLocaleTag = sourceLocaleTag,
            )
            val sortedLocaleRows = selectedGroup.rows.sortedBy { it.localeTag }
            for (row in sortedLocaleRows) {
                val severity = severityByTag[LanguageTagResolver.displayTag(row.localeTag) ?: row.localeTag]
                val localeLabel = localeDisplayLabel(row.localeTag) +
                    (severity?.let { LanguageSeverityIndicator.suffix(it, row.localeTag) } ?: "")
                if (severity != null) {
                    // The verdict is explained here instead of only in a modal language dialog.
                    val why = JButton("Why?").apply {
                        toolTipText = "What was measured for ${row.localeTag}, and what was not"
                        addActionListener {
                            LanguageEvidenceDialog.show(project, row.localeTag, machineTuningNotes(controller.cachedInstalledModels()))
                        }
                    }
                    perLocaleDetailsPanel.add(why, innerGbc)
                    innerGbc.gridy++
                }
                val proposed = row.proposedText
                val message = row.message

                val proposedDisplay = when {
                    proposed.isNullOrBlank() -> null
                    proposed.startsWith("Startup ") || proposed.startsWith("Processing ") -> "Status (${row.localeTag}): $proposed"
                    else -> tailForDisplay("Proposed (${row.localeTag})", proposed, maxChars = 50)
                }

                if (proposedDisplay != null) {
                    val propArea = createMultiLineTextArea()
                    propArea.text = proposedDisplay
                    propArea.caretPosition = propArea.document.length
                    perLocaleDetailsPanel.add(propArea, innerGbc)
                    innerGbc.gridy++
                }

                if (!message.isNullOrBlank()) {
                    val msgArea = createMultiLineTextArea()
                    msgArea.text = "Message (${row.localeTag}): ${escapeForDisplay(message)}"
                    msgArea.caretPosition = 0
                    perLocaleDetailsPanel.add(msgArea, innerGbc)
                    innerGbc.gridy++
                }
            }

            perLocaleDetailsPanel.revalidate()
            perLocaleDetailsPanel.repaint()
            detailsCardPanel.revalidate()
            detailsCardPanel.repaint()
            detailsCardPanel.isVisible = true
        } else {
            detailsCardPanel.isVisible = false
        }
    }

    private fun recordExpansion(event: javax.swing.event.TreeExpansionEvent, expanded: Boolean) {
        if (suppressTreeEvents) return
        when (val payload = (event.path.lastPathComponent as? DefaultMutableTreeNode)?.userObject) {
            is ModelPlanTree.LanguageNode ->
                if (expanded) expandedLanguages.add(payload.localeTag) else expandedLanguages.remove(payload.localeTag)
            is ModelPlanTree.BatchNode ->
                if (expanded) collapsedBatches.remove(payload.callTag) else collapsedBatches.add(payload.callTag)
            else -> Unit
        }
    }

    /**
     * Rebuilds the model tree only when something it shows changed. The tool window repaints on every
     * streamed token, and rebuilding thousands of nodes per token would be felt.
     *
     * The shape is the point: models open, languages closed, translations underneath them.
     */
    private fun renderModelPlan(
        batches: List<de.aarondietz.localizepipe.translation.BatchState>,
        rows: List<StringEntryRow>,
    ) {
        if (batches.isEmpty()) {
            modelPlanScroll.isVisible = false
            modelPlanSignature = null
            return
        }
        val signature = ModelPlanTree.signature(batches, rows)
        if (signature == modelPlanSignature) return
        modelPlanSignature = signature

        val root = ModelPlanTree.build(batches, rows)
        modelPlanTree.model = DefaultTreeModel(root)
        suppressTreeEvents = true
        try {
            for (index in 0 until root.childCount) {
                val batchNode = root.getChildAt(index) as DefaultMutableTreeNode
                val payload = batchNode.userObject
                // Models are expanded by default. Tracking the *collapsed* ones means collapsing
                // every model stays collapsed; tracking expanded ones would treat an empty set as
                // "expand everything" and spring them all open again on the next rebuild.
                val shouldExpand = payload !is ModelPlanTree.BatchNode ||
                    payload.callTag !in collapsedBatches
                if (shouldExpand) modelPlanTree.expandPath(javax.swing.tree.TreePath(batchNode.path))

                for (childIndex in 0 until batchNode.childCount) {
                    val languageNode = batchNode.getChildAt(childIndex) as DefaultMutableTreeNode
                    val language = languageNode.userObject as? ModelPlanTree.LanguageNode ?: continue
                    if (language.localeTag in expandedLanguages) {
                        modelPlanTree.expandPath(javax.swing.tree.TreePath(languageNode.path))
                    }
                }
            }
        } finally {
            suppressTreeEvents = false
        }
        modelPlanScroll.isVisible = true
        modelPlanScroll.revalidate()
        modelPlanScroll.repaint()
    }

    /**
     * What this machine has tuned, so the operator's own work is visible where the verdict is
     * explained instead of only being honoured invisibly.
     */
    private fun machineTuningNotes(installed: de.aarondietz.localizepipe.translation.InstalledModels): List<String> {
        return when (installed) {
            is de.aarondietz.localizepipe.translation.InstalledModels.Known -> installed.profiles.values
                .filter { it.isTuned }
                .sortedBy { it.reference }
                .mapNotNull { profile -> profile.tuningSummary()?.let { "${profile.reference}: $it" } }
            de.aarondietz.localizepipe.translation.InstalledModels.Unknown -> emptyList()
        }
    }

    private fun escapeForDisplay(text: String): String {
        return text
            .replace("\r\n", "\\n")
            .replace("\n", "\\n")
            .replace("\r", "\\r")
            .replace("\t", "\\t")
    }

    private fun tailForDisplay(prefix: String, text: String, maxChars: Int = 50): String {
        val escaped = escapeForDisplay(text)
        val combined = "$prefix: $escaped"
        return if (combined.length > maxChars) {
            "$prefix: …" + escaped.takeLast(maxChars)
        } else {
            combined
        }
    }

    private fun createMultiLineTextArea(): JBTextArea {
        return object : JBTextArea() {
            override fun getPreferredSize(): java.awt.Dimension {
                val pref = super.getPreferredSize()
                val fm = getFontMetrics(font)
                val maxH = fm.height * 3 + 4
                return java.awt.Dimension(pref.width, pref.height.coerceAtMost(maxH))
            }
        }.apply {
            isEditable = false
            lineWrap = true
            wrapStyleWord = true
            rows = 1
            isOpaque = false
            border = BorderFactory.createEmptyBorder()
            background = null
        }
    }

    private fun sourceLocaleDisplayName(sourceLocaleTag: String): String {
        return localeDisplayName(sourceLocaleTag)
    }

    // --- Actions ---

    private inner class ToggleScopeAction : AnAction(), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE)
        }

        override fun update(e: AnActionEvent) {
            val isProject = currentState.scanScope == ScanScope.WHOLE_PROJECT
            e.presentation.text = if (isProject) "Project" else "Module"
            e.presentation.icon = if (isProject) AllIcons.Nodes.Project else AllIcons.Nodes.Module
            e.presentation.description = "Switch scan scope between Project and Module"
            e.presentation.isEnabled = !currentState.isBusy
        }

        override fun actionPerformed(e: AnActionEvent) {
            controller.toggleScope()
        }
    }

    private inner class RescanAction : AnAction("Rescan", "Scan resource files for missing translations", AllIcons.Actions.Refresh), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE)
        }

        override fun update(e: AnActionEvent) {
            e.presentation.isEnabled = !currentState.isBusy
        }

        override fun actionPerformed(e: AnActionEvent) {
            controller.rescan()
        }
    }

    /**
     * Translates the selected keys only. Without it the smallest unit of work was the whole
     * project, so one new key meant re-running every missing row in every language.
     */
    private inner class TranslateSelectedAction : AnAction(), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE)
        }

        override fun update(e: AnActionEvent) {
            val selected = selectedRowIds()
            e.presentation.text = if (selected.isEmpty()) "Translate Selected" else "Translate Selected (${selected.size})"
            e.presentation.description = "Translate only the selected keys"
            e.presentation.isEnabled = !currentState.isBusy && selected.isNotEmpty()
        }

        override fun actionPerformed(e: AnActionEvent) {
            val selected = selectedRowIds()
            if (selected.isEmpty()) return
            controller.translateRowsOf(selected)
        }
    }

    /** Row ids (one per key/locale pair) for the table selection. */
    private fun selectedRowIds(): Set<String> {
        val indices = table.selectedRows
        if (indices.isEmpty()) return emptySet()
        val ids = HashSet<String>()
        for (index in indices) {
            val group = groupedRows.getOrNull(table.convertRowIndexToModel(index)) ?: continue
            group.rows.forEach { ids.add(it.id) }
        }
        return ids
    }

    private inner class TranslateOrCancelAction : AnAction(), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE)
        }

        override fun update(e: AnActionEvent) {
            if (currentState.isBusy) {
                e.presentation.text = "Cancel"
                e.presentation.icon = AllIcons.Actions.Suspend
                e.presentation.description = "Request cancellation of active operation"
                e.presentation.isEnabled = true
            } else {
                val canTranslate = currentState.rows.any { row ->
                    row.status == RowStatus.MISSING ||
                            row.status == RowStatus.SOURCE_CHANGED ||
                            row.status == RowStatus.IDENTICAL ||
                            row.status == RowStatus.ERROR ||
                            (!row.proposedText.isNullOrBlank() && row.status != RowStatus.ERROR)
                }
                e.presentation.text = "Translate"
                e.presentation.icon = AllIcons.Actions.Execute
                e.presentation.description = "Generate translations and write to resource files"
                e.presentation.isEnabled = canTranslate
            }
        }

        override fun actionPerformed(e: AnActionEvent) {
            if (currentState.isBusy) {
                controller.cancelCurrentOperation()
            } else {
                controller.translate()
            }
        }
    }

    private inner class DeleteTranslationAction : AnAction("Translation", "Delete translated entries for a key", AllIcons.Actions.GC), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE)
        }

        override fun update(e: AnActionEvent) {
            e.presentation.text = "Translation"
            e.presentation.isEnabled = currentState.deleteTargets.isNotEmpty() && !currentState.isBusy
        }

        override fun actionPerformed(e: AnActionEvent) {
            if (currentState.deleteTargets.isEmpty()) return
            val preselectedTargetId = selectedDeleteTargetId
                ?.takeIf { selectedId -> currentState.deleteTargets.any { it.id == selectedId } }
                ?: currentState.deleteTargets.firstOrNull()?.id
            val selectedTarget = chooseDeleteTranslationTarget(
                project = project,
                targets = currentState.deleteTargets,
                preselectedId = preselectedTargetId,
            ) ?: return
            selectedDeleteTargetId = selectedTarget.id
            controller.deleteTranslationsForTarget(selectedTarget)
        }
    }

    private inner class LanguageSettingsAction : AnAction("Languages", "Manage target languages and settings", AllIcons.General.Add), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE)
        }

        override fun update(e: AnActionEvent) {
            e.presentation.text = "Languages"
            e.presentation.isEnabled = currentState.languageTargets.isNotEmpty() && !currentState.isBusy
        }

        override fun actionPerformed(e: AnActionEvent) {
            if (currentState.languageTargets.isEmpty()) return
            openLanguageSettingsDialog(project, controller)
        }
    }

    private inner class SettingsAction : AnAction("Settings", "Open plugin settings", AllIcons.General.Settings), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE)
        }
        override fun actionPerformed(e: AnActionEvent) {
            ShowSettingsUtil.getInstance()
                .showSettingsDialog(project, LocalizePipeSettingsConfigurable::class.java)
            controller.scheduleRescan(100)
        }
    }

    // --- Table Model ---

    private class GroupedRowsTableModel : AbstractTableModel() {
        private val columns = arrayOf("Status", "Key", "Base Text", "Missing Locales", "Progress", "Module", "Path")
        private var rows: List<GroupedStringRow> = emptyList()

        fun setRows(newRows: List<GroupedStringRow>) {
            this.rows = newRows
            fireTableDataChanged()
        }

        override fun getRowCount(): Int = rows.size
        override fun getColumnCount(): Int = columns.size
        override fun getColumnName(col: Int): String = columns[col]

        override fun getValueAt(row: Int, col: Int): Any {
            val group = rows[row]
            return when (col) {
                0 -> group.aggregateStatus.name
                1 -> group.key
                2 -> group.baseText
                3 -> if (group.missingLocales.isEmpty()) "<none>" else group.missingLocales.joinToString(", ")
                4 -> "${group.proposedCount}/${group.rows.size}"
                5 -> group.moduleName ?: "-"
                6 -> group.resourceRootPath
                else -> ""
            }
        }

        override fun isCellEditable(rowIndex: Int, columnIndex: Int): Boolean = false
    }
}
