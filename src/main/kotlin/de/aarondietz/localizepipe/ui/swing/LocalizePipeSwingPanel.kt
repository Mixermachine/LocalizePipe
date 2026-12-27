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
    private val modelPlanHost = JBPanel<JBPanel<*>>()
    private var modelPlanSignature: String? = null
    /** Which nodes the user opened or closed; a rebuild must not fight them. */
    private val modelExpansion = ModelPlanTree.ExpansionState()
    private var suppressTreeEvents = false
    private val progressBar = JProgressBar()
    private val emptyStatePanel = JPanel()
    /**
     * One line, one button, both hidden unless setup needs the user.
     *
     * Two rows were tried and rendered wrong: "Setup is not finished [Finish setup]" sat directly
     * above "[Open setup]", which is two doors to the same room with different labels. The row now
     * says whichever reason applies - unfinished setup, or a missing model - and keeps one button.
     */
    private val setupHintPanel = JPanel(FlowLayout(FlowLayout.LEFT, 6, 0))
    private val setupHintLabel = JBLabel()
    private val setupHintButton = JButton()
    /** Non-dismissible locale warning banner; stays visible until folders/issues are resolved. */
    private val localeWarningPanel = JPanel(BorderLayout(8, 0))
    private val localeWarningLabel = JBLabel()
    private val localeWarningButton = JButton("Review in Languages")
    private val localeReadinessButton = JButton("Check locale readiness")
    /** A long block message belongs in its own wrapping row, not glued to the status counters. */
    private val messageArea = WrappingText()
    private lateinit var tableHost: JPanel
    private lateinit var tableScroll: JBScrollPane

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
            add(LocaleReadinessAction())
            add(FinishSetupAction())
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
        // Without this the toolbar measures as an empty strip on first layout.
        toolbar.updateActionsAsync()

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

        gbc.gridy++
        messageArea.isVisible = false
        infoPanel.add(messageArea, gbc)

        gbc.gridy++
        setupHintPanel.isOpaque = false
        setupHintPanel.add(setupHintLabel)
        setupHintButton.addActionListener { openWizard() }
        setupHintButton.accessibleContext.accessibleName = "LocalizePipe.Panel.SetupHintButton"
        setupHintPanel.add(setupHintButton)
        setupHintPanel.isVisible = false
        infoPanel.add(setupHintPanel, gbc)

        topPanel.add(infoPanel)

        localeWarningPanel.border = BorderFactory.createCompoundBorder(
            BorderFactory.createMatteBorder(1, 0, 1, 0, JBColor(0xD97706, 0xB45309)),
            BorderFactory.createEmptyBorder(4, 8, 4, 8),
        )
        localeWarningPanel.isOpaque = false
        localeWarningLabel.foreground = JBColor(0x92400E, 0xFCD34D)
        localeWarningButton.addActionListener { openLanguageSettingsDialog(project, controller) }
        localeReadinessButton.addActionListener { controller.checkLocaleReadiness() }
        val warningButtons = JPanel(FlowLayout(FlowLayout.RIGHT, 4, 0)).apply {
            isOpaque = false
            add(localeWarningButton)
            add(localeReadinessButton)
        }
        localeWarningPanel.add(localeWarningLabel, BorderLayout.CENTER)
        localeWarningPanel.add(warningButtons, BorderLayout.EAST)
        localeWarningPanel.isVisible = false
        topPanel.add(localeWarningPanel)

        add(topPanel, BorderLayout.NORTH)

        // The run as a tree: model (expanded) -> language (collapsed) -> translations needing work.
        // Models are what the user waits for; 231 expanded languages would be a wall of text.
        modelPlanTree.isRootVisible = false
        modelPlanTree.showsRootHandles = true
        modelPlanTree.rowHeight = 20
        modelPlanTree.cellRenderer = ModelPlanTree.Renderer()
        modelPlanScroll.border = BorderFactory.createEmptyBorder()
        // A split divider defaults to the top component's preferred height, and a scroll pane has
        // none, so the tree claimed 481 of 760 px in the render preview. Pinning a preferred height
        // makes the 30% intent hold on first open; the user can still drag it.
        modelPlanHost.layout = BorderLayout()
        // Ten rows: enough that a language opened in place rarely clips its last translation.
        modelPlanHost.preferredSize = java.awt.Dimension(0, 205)
        modelPlanHost.add(modelPlanScroll, BorderLayout.CENTER)
        modelPlanHost.isVisible = false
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

        // Empty project: the table has nothing to say, so the panel says what to do instead. This is
        // the only place a dismissed wizard can be reached from without a populated table (D4).
        emptyStatePanel.layout = BoxLayout(emptyStatePanel, BoxLayout.Y_AXIS)
        emptyStatePanel.border = BorderFactory.createEmptyBorder(24, 16, 24, 16)
        emptyStatePanel.add(JBLabel("Nothing scanned yet.").apply {
            font = font.deriveFont(Font.BOLD, font.size2D + 2f)
        })
        emptyStatePanel.add(JBLabel("LocalizePipe needs a scanned project with resource folders."))
        emptyStatePanel.add(JBLabel("If you have not finished setup, start there.").apply {
            border = BorderFactory.createEmptyBorder(8, 0, 0, 0)
        })
        emptyStatePanel.add(JButton("Finish setup").apply {
            accessibleContext.accessibleName = "LocalizePipe.Panel.EmptyStateFinishSetup"
            alignmentX = Component.LEFT_ALIGNMENT
            addActionListener { openWizard() }
        })
        emptyStatePanel.isVisible = false
        components.filterIsInstance<JComponent>().forEach { it.alignmentX = Component.LEFT_ALIGNMENT }

        tableScroll = scrollPane
        tableHost = JPanel(BorderLayout())
        tableHost.add(scrollPane, BorderLayout.CENTER)
        tableHost.add(emptyStatePanel, BorderLayout.NORTH)

        // Details Panel at bottom
        setupDetailsCard()

        // A fixed-height band rather than a JSplitPane: the divider defaulted to the scroll pane's
        // minimum (19px, one row) in the render preview and refused every attempt to place it, so the
        // tree was effectively invisible. A fixed band with its own scrollbar is predictable, and the
        // tree is a summary block rather than something to resize per session.
        val centerPanel = JPanel(BorderLayout())
        centerPanel.add(modelPlanHost, BorderLayout.NORTH)
        centerPanel.add(tableHost, BorderLayout.CENTER)
        centerPanel.add(detailsCardPanel, BorderLayout.SOUTH)
        add(centerPanel, BorderLayout.CENTER)

        updateState(currentState)
    }

    /**
     * Preview seam: renders an explicit state without a project scan.
     *
     * Only the platform render test uses it, to photograph the panel with rows and a model plan.
     * Keeping it here rather than faking a controller means the preview goes through exactly the
     * same rendering path as the tool window.
     */
    internal fun applyStateForPreview(
        state: ToolWindowUiState,
        expandedLanguages: Set<String> = emptySet(),
    ) {
        updateState(state)
        if (expandedLanguages.isEmpty()) return
        // Expansion lives in the expansion state, and the tree only rebuilds on a signature change,
        // so record the choice, invalidate the signature and render again.
        for (language in expandedLanguages) {
            modelExpansion.record(ModelPlanTree.LanguageNode(language, 0), true)
        }
        modelPlanSignature = null
        updateState(state)
    }

    /**
     * The divider's position is otherwise whatever the split computes from preferred sizes, which
     * gave the tree a one-row sliver in the render preview. Placing it once, at 30% of the height,
     * makes first open deterministic; afterwards the user's drag wins.
     */
    private fun configureColumnWidths() {
        // Status was 100 px, which cut "Source changed" to "SOURCE_CHAN…"; it now carries the
        // humanised label and enough width to show it whole.
        val columnWidths = intArrayOf(135, 160, 180, 140, 70, 100, 220)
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

    /** The wizard was closed: whatever it committed decides whether the hint stays. */
    private fun openWizard() {
        de.aarondietz.localizepipe.ui.onboarding.openOnboardingWizard(
            project,
            startAt = de.aarondietz.localizepipe.ui.onboarding.OnboardingEntryPoint.startPage(),
            onFinished = { SwingUtilities.invokeLater { refreshSetupRow(currentState) } },
        )
    }

    /**
     * One row, one reason, one button.
     *
     * A missing model wins over "setup is not finished": it is the cause the user can act on right
     * now, and a completed installation can lose a model later. Everything else - a below-bar
     * language, a template, an unreachable daemon - has its own sentence in [messageArea] and no
     * shortcut, because sending someone to setup for those is how a button stops being read.
     */
    private fun refreshSetupRow(state: ToolWindowUiState) {
        val missingModel = de.aarondietz.localizepipe.onboarding.SetupHint.needsSetup(
            rowMessages = state.rows.filter { it.status == RowStatus.ERROR }.map { it.message },
            lastMessage = state.lastMessage,
        )
        val unfinished = runCatching {
            de.aarondietz.localizepipe.onboarding.OnboardingStore.instance().progress().completedAt == null
        }.getOrDefault(false)

        setupHintPanel.isVisible = missingModel || unfinished
        when {
            missingModel -> {
                setupHintLabel.text = de.aarondietz.localizepipe.LocalizePipeBundle.message("onboarding.panel.modelMissing")
                setupHintButton.text = de.aarondietz.localizepipe.LocalizePipeBundle.message("onboarding.panel.openSetup")
            }
            else -> {
                setupHintLabel.text = de.aarondietz.localizepipe.LocalizePipeBundle.message("onboarding.panel.incomplete")
                setupHintButton.text = de.aarondietz.localizepipe.LocalizePipeBundle.message("onboarding.panel.finish")
            }
        }
    }

    /**
     * Toolbar entry to the wizard: the affordance D4 leaves for a dismissed setup. It starts where
     * the registered action starts, which is `finishSetupPage()` - a completed run starts again
     * instead of reopening the Done page.
     */
    private inner class FinishSetupAction : AnAction("Finish setup", "Open the LocalizePipe setup pages", null), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent =
            ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.FinishSetup" }

        override fun actionPerformed(e: AnActionEvent) {
            openWizard()
        }
    }

    private fun updateState(newState: ToolWindowUiState) {
        currentState = newState
        val issues = newState.localeIssues.distinctBy { it.id }
        val blocking = issues.count { it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING }
        val warnings = issues.size - blocking
        localeWarningPanel.isVisible = issues.isNotEmpty()
        if (issues.isNotEmpty()) {
            val first = issues.first()
            localeWarningLabel.text = "Locale folders need attention: ${issues.size} issue(s) ($blocking blocking, $warnings warning) — ${first.message}"
            localeWarningLabel.toolTipText = issues.joinToString("\n") {
                "${it.resourceRootPath} · ${it.kind.name} · ${de.aarondietz.localizepipe.model.LocaleIssueProjector.profileToken(it.profileId)} · ${it.qualifier ?: it.code.name}: ${it.message}"
            }
        } else {
            localeWarningLabel.text = ""
            localeWarningLabel.toolTipText = null
        }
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

        // F1: the empty panel is a CHILD of tableHost, so hiding the host hid the message too.
        // F2: after a completed scan the controller always sets lastMessage, so the old condition
        // could only fire before the first scan. "Nothing to show" is what matters here.
        val showEmptyState = newState.rows.isEmpty() && !newState.isBusy &&
            newState.detectedLocales.isEmpty()
        emptyStatePanel.isVisible = showEmptyState
        tableScroll.isVisible = !showEmptyState
        tableHost.revalidate()
        tableHost.repaint()

        refreshSetupRow(newState)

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
        // statusText is the richer string (it names the model and its phase); the operation name was
        // shown whenever the panel was busy, which hid exactly that information during a run.
        val headline = newState.statusText.ifBlank { newState.activeOperation.displayName }
        statusLabel.text = "Status: $headline$progressText | Ready: $ready | Errors: $errors"

        // A block message is a whole sentence, sometimes two. Appended to the counters it was cut
        // off mid-word at the panel edge ("...Index-Translate 9B (hf.co/IndexTe"), which is worse
        // than not showing it: the reason a run refused is the useful part.
        val message = newState.lastMessage.takeIf { !newState.isBusy && !it.isNullOrBlank() }
        messageArea.text = message.orEmpty()
        messageArea.isVisible = message != null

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
                // The severity suffix was computed and then dropped in an earlier refactor, so the
                // verdict never reached the screen. Show it on the locale's own line and colour it
                // like the model-plan tree colours failing/changed work.
                perLocaleDetailsPanel.add(javax.swing.JLabel(localeLabel).apply {
                    toolTipText = severity?.let { LanguageSeverityIndicator.tooltip(it) }
                    foreground = when (severity?.state) {
                        SeverityState.RED_FLOOR, SeverityState.RED_MODE_CAPPED, SeverityState.RED_UPGRADE -> JBColor.RED
                        SeverityState.WARN, SeverityState.HINT -> JBColor(0xB26B00, 0xE0A94A)
                        else -> foreground
                    }
                }, innerGbc)
                innerGbc.gridy++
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
        modelExpansion.record((event.path.lastPathComponent as? DefaultMutableTreeNode)?.userObject, expanded)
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
            modelPlanHost.isVisible = false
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
                if (modelExpansion.shouldExpand(batchNode.userObject)) {
                    modelPlanTree.expandPath(javax.swing.tree.TreePath(batchNode.path))
                }
                for (childIndex in 0 until batchNode.childCount) {
                    val languageNode = batchNode.getChildAt(childIndex) as DefaultMutableTreeNode
                    if (modelExpansion.shouldExpand(languageNode.userObject)) {
                        modelPlanTree.expandPath(javax.swing.tree.TreePath(languageNode.path))
                    }
                }
            }
        } finally {
            suppressTreeEvents = false
        }
        modelPlanHost.isVisible = true
        modelPlanHost.revalidate()
        modelPlanHost.repaint()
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
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.Scope" }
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
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.Rescan" }
        }

        override fun update(e: AnActionEvent) {
            e.presentation.isEnabled = !currentState.isBusy
        }

        override fun actionPerformed(e: AnActionEvent) {
            controller.rescan(refreshFromDisk = true)
        }
    }

    /**
     * Translates the selected keys only. Without it the smallest unit of work was the whole
     * project, so one new key meant re-running every missing row in every language.
     */
    private inner class TranslateSelectedAction : AnAction(), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.TranslateSelected" }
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
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.TranslateOrCancel" }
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

    private inner class DeleteTranslationAction : AnAction("Delete translation", "Delete translated entries for a key", AllIcons.Actions.GC), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.DeleteTranslation" }
        }

        override fun update(e: AnActionEvent) {
            // "Translation" read like the Translate action next to it; this one deletes translations.
            e.presentation.text = "Delete translation"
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
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.Languages" }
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

    private inner class LocaleReadinessAction : AnAction("Locale readiness", "Check project locale folders against pinned platform evidence", AllIcons.Actions.Checked), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT
        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.LocaleReadiness" }
        }
        override fun update(e: AnActionEvent) {
            e.presentation.text = if (currentState.localeIssues.any { it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING }) "Locale readiness (blocked)" else "Locale readiness"
            e.presentation.isEnabled = !currentState.isBusy
        }
        override fun actionPerformed(e: AnActionEvent) {
            controller.checkLocaleReadiness()
        }
    }

    private inner class SettingsAction : AnAction("Settings", "Open plugin settings", AllIcons.General.Settings), CustomComponentAction {
        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.BGT

        override fun createCustomComponent(presentation: Presentation, place: String): javax.swing.JComponent {
            return ActionButtonWithText(this, presentation, place, ActionToolbar.DEFAULT_MINIMUM_BUTTON_SIZE).apply { accessibleContext.accessibleName = "LocalizePipe.Toolbar.Settings" }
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
                0 -> rowStatusLabel(group.aggregateStatus)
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

/** Table-facing status words: the enum names carry underscores and read like raw identifiers. */
private fun rowStatusLabel(status: RowStatus): String = when (status) {
    RowStatus.MISSING -> "Missing"
    RowStatus.IDENTICAL -> "Identical"
    RowStatus.SOURCE_CHANGED -> "Source changed"
    RowStatus.READY -> "Ready"
    RowStatus.ERROR -> "Error"
    RowStatus.UP_TO_DATE -> "Up to date"
}
