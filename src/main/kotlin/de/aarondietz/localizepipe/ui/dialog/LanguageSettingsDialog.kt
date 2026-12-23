package de.aarondietz.localizepipe.ui.dialog

import com.intellij.icons.AllIcons
import com.intellij.openapi.Disposable
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.openapi.util.Disposer
import com.intellij.ui.ColoredListCellRenderer
import com.intellij.ui.DoubleClickListener
import com.intellij.ui.JBColor
import com.intellij.ui.IdeBorderFactory
import com.intellij.ui.SearchTextField
import com.intellij.ui.components.*
import com.intellij.ui.table.JBTable
import com.intellij.util.ui.JBUI
import de.aarondietz.localizepipe.generated.SteeringGenerated
import de.aarondietz.localizepipe.model.LanguageEvidenceReport
import de.aarondietz.localizepipe.model.LanguageRecommendation
import de.aarondietz.localizepipe.model.LanguageRecommendationRegistry
import de.aarondietz.localizepipe.model.localeDisplayLabel
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.translation.TranslateGemmaLanguageMapper
import de.aarondietz.localizepipe.ui.toolwindow.LocalizePipeToolWindowController
import de.aarondietz.localizepipe.ui.toolwindow.ToolWindowUiState
import java.awt.*
import java.awt.event.MouseEvent
import java.util.*
import javax.swing.*
import javax.swing.event.DocumentEvent
import javax.swing.event.DocumentListener
import javax.swing.table.AbstractTableModel

internal fun openLanguageSettingsDialog(
    project: Project,
    controller: LocalizePipeToolWindowController,
) {
    val dialog = LanguageSettingsDialog(project, controller)
    dialog.show()
}

@JvmOverloads
internal fun computeLanguageSettingsRows(
    detectedLocales: Set<String>,
    languageTargets: List<de.aarondietz.localizepipe.model.LanguageAddTarget>,
    settingsByRoot: Map<String, LocalizePipeSettings>,
    extraLocaleTags: Set<String> = emptySet(),
): List<LanguageSettingsRow> {
    val allLocaleTags = mutableSetOf<String>()
    allLocaleTags.addAll(detectedLocales)
    allLocaleTags.addAll(extraLocaleTags)
    settingsByRoot.values.forEach { settings ->
        allLocaleTags.addAll(settings.languages.keys)
    }

    val newRows = mutableListOf<LanguageSettingsRow>()
    for (localeTag in allLocaleTags.sorted()) {
        val rootsForLocale = languageTargets
            .filter { target ->
                target.existingLocaleTags.contains(localeTag) ||
                    settingsByRoot[target.resourceRootPath]?.languages?.containsKey(localeTag) == true
            }
            .map { it.resourceRootPath }
            .toSet()

        val effectiveRoots = if (rootsForLocale.isEmpty()) {
            languageTargets.map { it.resourceRootPath }.toSet()
        } else {
            rootsForLocale
        }

        var mergedDisabled = false
        var mergedOverrideTag: String? = null
        var mergedInstructions: String? = null
        var mergedProvenance: String? = null
        var mergedMode = InstructionMode.APPEND

        for (rootPath in effectiveRoots) {
            val langSettings = settingsByRoot[rootPath]?.languages?.get(localeTag) ?: continue
            if (langSettings.disabled) mergedDisabled = true
            if (langSettings.translationLocaleTag != null) mergedOverrideTag = langSettings.translationLocaleTag
            val storedInstructions = langSettings.instructions?.trim()?.takeIf { it.isNotEmpty() }
            if (storedInstructions != null) {
                // Keep the instructions/provenance/mode from the SAME root atomically; a root with
                // no instructions must never reset the winning pair's mode.
                mergedInstructions = storedInstructions
                mergedProvenance = langSettings.instructionsProvenance
                mergedMode = langSettings.instructionMode
            }
        }
        if (mergedInstructions == null) {
            mergedProvenance = null
            mergedMode = InstructionMode.APPEND
        }

        newRows.add(
            LanguageSettingsRow(
                localeTag = localeTag,
                displayName = localeDisplayLabel(localeTag),
                disabled = mergedDisabled,
                translationLocaleTag = mergedOverrideTag,
                instructions = mergedInstructions,
                instructionsProvenance = mergedProvenance,
                instructionMode = mergedMode,
                presentInRoots = effectiveRoots,
            ),
        )
    }
    return newRows
}

internal fun buildSaveDataPerRoot(
    languageTargets: List<de.aarondietz.localizepipe.model.LanguageAddTarget>,
    rows: List<LanguageSettingsRow>,
): Map<String, LocalizePipeSettings> {
    val settingsByRoot = mutableMapOf<String, LocalizePipeSettings>()

    for (target in languageTargets) {
        val rootPath = target.resourceRootPath
        val rootLanguages = mutableMapOf<String, LanguageSettings>()

        for (row in rows) {
            if (row.presentInRoots.contains(rootPath)) {
                val instructions = row.instructions?.trim()?.takeIf { it.isNotEmpty() }
                rootLanguages[row.localeTag] = LanguageSettings(
                    translationLocaleTag = row.translationLocaleTag,
                    disabled = row.disabled,
                    instructions = instructions,
                    instructionsProvenance = if (instructions == null) null else row.instructionsProvenance,
                    instructionMode = if (instructions == null) InstructionMode.OVERWRITE else row.instructionMode,
                )
            }
        }

        settingsByRoot[rootPath] = LocalizePipeSettings(languages = rootLanguages)
    }
    return settingsByRoot
}

internal data class LanguageSettingsRow(
    val localeTag: String,
    val displayName: String,
    var disabled: Boolean = false,
    var translationLocaleTag: String? = null,
    var instructions: String? = null,
    /** D-17: `SUPPLIED@<datasetVersion>` or `CUSTOM`; null for text stored before labels existed. */
    var instructionsProvenance: String? = null,
    /** Fresh/blank rows show APPEND; stored entries supply their own paired mode. */
    var instructionMode: InstructionMode = InstructionMode.APPEND,
    val presentInRoots: Set<String> = emptySet(),
) {
    val displayInstructionMode: InstructionMode
        get() = if (instructions.isNullOrBlank()) InstructionMode.APPEND else instructionMode

    val modeCellText: String
        get() = if (instructions.isNullOrBlank()) "" else instructionMode.displayLabel
}

private data class RowEdit(
    val disabled: Boolean,
    val translationLocaleTag: String?,
    val instructions: String?,
    val instructionsProvenance: String?,
    val instructionMode: InstructionMode,
)

internal class LanguageSettingsDialog(
    private val project: Project,
    private val controller: LocalizePipeToolWindowController? = null,
    private val stateProvider: (() -> ToolWindowUiState)? = null,
    private val settingsProvider: (() -> Map<String, LocalizePipeSettings>)? = null,
    private val saveConsumer: ((Map<String, LocalizePipeSettings>) -> Unit)? = null,
) : DialogWrapper(project, true) {

    private val rows = mutableListOf<LanguageSettingsRow>()
    private val tableModel = LanguageSettingsTableModel()
    private val table = JBTable(tableModel)

    private val selectedTitleLabel = JBLabel("Selected Language: None")
    private val disabledCheckBox = JBCheckBox("Disabled from translation")
    private val overrideTagField = JTextField()
    private val selectLanguageButton = JButton("Select Language", AllIcons.Actions.Find)
    private val clearOverrideButton = JButton("Clear", AllIcons.Actions.Cancel)
    private val instructionsArea = JBTextArea(3, 40)
    private val currentSteeringArea = JBTextArea(3, 40)
    private val currentSteeringProvenanceLabel = JBLabel("")
    private val appendModeRadio = JBRadioButton("Append to language steering", true)
    private val overwriteModeRadio = JBRadioButton("Overwrite language steering", false)
    private val modeButtonGroup = ButtonGroup()
    private val modeWarningLabel = JBLabel("")
    private val instructionsHelp = JBLabel("")
    private val recommendationPanel = LanguageRecommendationPanel(preferredContentWidth = null, showActionLink = true)
    private lateinit var detailPanel: JPanel
    private val pendingInitialSettings = mutableMapOf<String, LanguageSettings>()

    private var selectedIndex = -1
    private var isUpdatingUi = false
    private var pendingLocaleTagToSelect: String? = null

    init {
        title = "Language Settings"
        setOKButtonText("Apply")
        isResizable = true
        modeButtonGroup.add(appendModeRadio)
        modeButtonGroup.add(overwriteModeRadio)
        appendModeRadio.name = "appendLanguageSteeringMode"
        overwriteModeRadio.name = "overwriteLanguageSteeringMode"
        instructionsArea.name = "customInstructions"
        instructionsArea.lineWrap = true
        instructionsArea.wrapStyleWord = true
        currentSteeringArea.name = "shippedLanguageSteering"
        currentSteeringArea.isEditable = false
        currentSteeringArea.lineWrap = true
        currentSteeringArea.wrapStyleWord = true
        modeWarningLabel.name = "steeringModeWarning"
        modeWarningLabel.foreground = JBColor(0xB54708, 0xF2B968)
        init()

        table.autoResizeMode = JTable.AUTO_RESIZE_LAST_COLUMN
        val columnWidths = intArrayOf(140, 70, 130, 85, 380)
        for (index in columnWidths.indices) {
            val column = table.columnModel.getColumn(index)
            column.preferredWidth = columnWidths[index]
            column.width = columnWidths[index]
        }

        loadData()

        table.selectionModel.selectionMode = ListSelectionModel.SINGLE_SELECTION
        table.selectionModel.addListSelectionListener { e ->
            if (!e.valueIsAdjusting) {
                onSelectionChanged()
            }
        }

        installDetailListeners()

        val removeListener = controller?.addStateListener {
            SwingUtilities.invokeLater {
                if (!isDisposed) {
                    val targetLocale = pendingLocaleTagToSelect
                        ?: if (selectedIndex in rows.indices) rows[selectedIndex].localeTag else null
                    loadData(preserveLocaleTag = targetLocale)
                    pendingLocaleTagToSelect = null
                }
            }
        }
        if (removeListener != null) {
            Disposer.register(disposable, Disposable { removeListener() })
        }

        if (rows.isNotEmpty()) {
            table.setRowSelectionInterval(0, 0)
        } else {
            updateDetailPanelState(null)
        }
    }

    private fun currentState(): ToolWindowUiState = stateProvider?.invoke()
        ?: controller?.snapshot()
        ?: ToolWindowUiState()

    private fun readLanguageSettings(): Map<String, LocalizePipeSettings> = settingsProvider?.invoke()
        ?: controller?.readAllLanguageSettings()
        ?: emptyMap()

    private fun saveLanguageSettings(settingsByRoot: Map<String, LocalizePipeSettings>) {
        if (saveConsumer != null) saveConsumer.invoke(settingsByRoot) else controller?.writeAllLanguageSettings(settingsByRoot)
    }

    private fun loadData(
        preserveLocaleTag: String? = null,
        pendingInitialSettingsMap: Map<String, LanguageSettings> = emptyMap(),
    ) {
        val existingEditsByTag = rows.associate { row ->
            row.localeTag to RowEdit(
                disabled = row.disabled,
                translationLocaleTag = row.translationLocaleTag,
                instructions = row.instructions,
                instructionsProvenance = row.instructionsProvenance,
                instructionMode = row.instructionMode,
            )
        }.toMutableMap()

        for ((tag, initial) in pendingInitialSettingsMap) {
            val initialInstructions = initial.instructions?.trim()?.takeIf { it.isNotEmpty() }
            existingEditsByTag[tag] = RowEdit(
                disabled = initial.disabled,
                translationLocaleTag = initial.translationLocaleTag,
                instructions = initialInstructions,
                instructionsProvenance = if (initialInstructions == null) null else initial.instructionsProvenance,
                instructionMode = if (initialInstructions == null) InstructionMode.APPEND else initial.instructionMode,
            )
        }

        val state = currentState()
        val settingsByRoot = readLanguageSettings()

        val extraTags = (listOfNotNull(pendingLocaleTagToSelect) + pendingInitialSettings.keys + pendingInitialSettingsMap.keys).toSet()

        val newRows = computeLanguageSettingsRows(
            detectedLocales = state.detectedLocales,
            languageTargets = state.languageTargets,
            settingsByRoot = settingsByRoot,
            extraLocaleTags = extraTags,
        )

        for (row in newRows) {
            val edits = existingEditsByTag[row.localeTag] ?: continue
            row.disabled = edits.disabled
            row.translationLocaleTag = edits.translationLocaleTag
            row.instructions = edits.instructions
            row.instructionsProvenance = edits.instructionsProvenance
            row.instructionMode = edits.instructionMode
        }

        rows.clear()
        rows.addAll(newRows)
        tableModel.fireTableDataChanged()

        val targetIndex = if (preserveLocaleTag != null) {
            rows.indexOfFirst { it.localeTag == preserveLocaleTag }.takeIf { it >= 0 }
                ?: if (selectedIndex in rows.indices) selectedIndex else 0
        } else if (selectedIndex in rows.indices) {
            selectedIndex
        } else {
            0
        }

        if (rows.isNotEmpty()) {
            val safeIndex = targetIndex.coerceIn(0, rows.size - 1)
            selectedIndex = safeIndex
            table.setRowSelectionInterval(safeIndex, safeIndex)
            updateDetailPanelState(rows[safeIndex])
        } else {
            selectedIndex = -1
            updateDetailPanelState(null)
        }
    }

    internal fun reloadForHostChange() {
        val target = pendingLocaleTagToSelect ?: if (selectedIndex in rows.indices) rows[selectedIndex].localeTag else null
        loadData(preserveLocaleTag = target)
        pendingLocaleTagToSelect = null
    }

    private fun makeHelpLabel(html: String): JBLabel = JBLabel(html).apply {
        font = font.deriveFont(font.size2D - 1f)
        foreground = JBUI.CurrentTheme.ContextHelp.FOREGROUND
    }

    override fun createCenterPanel(): JComponent {
        val mainPanel = JPanel(BorderLayout(0, 8))
        mainPanel.preferredSize = Dimension(860, 800)
        mainPanel.border = JBUI.Borders.empty(8, 10)

        // Top panel with Add Language button
        val topPanel = JPanel(BorderLayout(0, 6))
        val headerLabel = JBLabel("<html>Manage target languages, locale overrides, and translation instructions.</html>")
        topPanel.add(headerLabel, BorderLayout.WEST)

        val addLanguageBtn = JButton("Add Language", AllIcons.General.Add)
        addLanguageBtn.addActionListener {
            val state = currentState()
            if (state.languageTargets.isNotEmpty()) {
                val request = chooseAddLanguageRequest(
                    project = project,
                    targets = state.languageTargets,
                    preselectedLocaleTag = null,
                    preselectedTargetIds = emptySet(),
                )
                if (request != null) {
                    pendingLocaleTagToSelect = request.localeTag
                    if (request.initialSettings != null) {
                        pendingInitialSettings[request.localeTag] = request.initialSettings
                    }
                    controller?.addLanguage(request.localeTag, request.targetIds, request.initialSettings)
                    loadData(
                        preserveLocaleTag = request.localeTag,
                        pendingInitialSettingsMap = if (request.initialSettings != null) {
                            mapOf(request.localeTag to request.initialSettings)
                        } else {
                            emptyMap()
                        },
                    )
                }
            }
        }
        val buttonPanel = JPanel(FlowLayout(FlowLayout.RIGHT, 0, 0))
        buttonPanel.add(addLanguageBtn)
        topPanel.add(buttonPanel, BorderLayout.EAST)

        mainPanel.add(topPanel, BorderLayout.NORTH)

        // Center split: Table on top, Details below
        val centerPanel = JPanel(BorderLayout(0, 8))

        val scrollPane = JBScrollPane(table)
        scrollPane.preferredSize = Dimension(820, 140)
        centerPanel.add(scrollPane, BorderLayout.CENTER)

        // Detail panel
        detailPanel = JBPanel<JBPanel<*>>(GridBagLayout())
        detailPanel.border = IdeBorderFactory.createTitledBorder("Selected Language Details", false)

        val gbc = GridBagConstraints().apply {
            anchor = GridBagConstraints.WEST
            fill = GridBagConstraints.HORIZONTAL
            weightx = 1.0
            gridx = 0
            gridy = 0
            insets = JBUI.insets(3, 8)
        }
        fun addDetailRow(component: Component) {
            detailPanel.add(component, gbc)
            gbc.gridy++
        }

        addDetailRow(selectedTitleLabel)
        addDetailRow(disabledCheckBox)
        addDetailRow(recommendationPanel)

        addDetailRow(JBLabel("Translation locale tag override:"))
        addDetailRow(
            makeHelpLabel("<html>(Overrides locale tag sent to translation model. Folder stays unchanged.<br>Helpful for languages with multiple alphabets (e.g. Latin + Cyrillic or others))</html>"),
        )
        val overrideContainer = JPanel(GridLayout(1, 2, 8, 0))
        overrideContainer.add(overrideTagField)
        val overrideActionsPanel = JPanel(GridBagLayout())
        selectLanguageButton.addActionListener {
            if (overrideTagField.isEnabled) {
                val preselected = overrideTagField.text.trim().ifEmpty { null }
                val selectionDialog = LanguageSelectionDialog(project, preselected)
                if (selectionDialog.showAndGet()) {
                    val selectedTag = selectionDialog.selectedLocaleTag
                    if (selectedTag != null) {
                        overrideTagField.text = selectedTag
                    }
                }
            }
        }
        clearOverrideButton.addActionListener {
            if (overrideTagField.isEnabled) {
                overrideTagField.text = ""
            }
        }
        val btnGbc = GridBagConstraints().apply {
            fill = GridBagConstraints.HORIZONTAL
            gridy = 0
        }
        btnGbc.gridx = 0
        btnGbc.weightx = 0.65
        btnGbc.insets = JBUI.insetsRight(4)
        overrideActionsPanel.add(selectLanguageButton, btnGbc)
        btnGbc.gridx = 1
        btnGbc.weightx = 0.35
        btnGbc.insets = JBUI.emptyInsets()
        overrideActionsPanel.add(clearOverrideButton, btnGbc)
        overrideContainer.add(overrideActionsPanel)
        addDetailRow(overrideContainer)

        addDetailRow(JBLabel("Shipped language steering:"))
        addDetailRow(currentSteeringProvenanceLabel)
        val steeringScroll = JBScrollPane(currentSteeringArea)
        steeringScroll.preferredSize = Dimension(800, 78)
        steeringScroll.horizontalScrollBarPolicy = ScrollPaneConstants.HORIZONTAL_SCROLLBAR_NEVER
        addDetailRow(steeringScroll)

        val modePanel = JPanel(GridLayout(0, 1, 0, 2))
        modePanel.add(appendModeRadio)
        modePanel.add(makeHelpLabel("<html>&nbsp;&nbsp;Keep the shipped language steering and add your custom instructions after it.</html>"))
        modePanel.add(overwriteModeRadio)
        modePanel.add(makeHelpLabel("<html>&nbsp;&nbsp;Replace the shipped language steering with your custom instructions.</html>"))
        addDetailRow(modePanel)
        addDetailRow(modeWarningLabel)

        addDetailRow(JBLabel("Custom instructions:"))
        addDetailRow(instructionsHelp)
        val instructionsScroll = JBScrollPane(instructionsArea)
        instructionsScroll.preferredSize = Dimension(800, 74)
        instructionsScroll.horizontalScrollBarPolicy = ScrollPaneConstants.HORIZONTAL_SCROLLBAR_NEVER
        addDetailRow(instructionsScroll)

        recommendationPanel.setOnApplyRecommendation { rec -> applyRecommendation(rec) }

        centerPanel.add(detailPanel, BorderLayout.SOUTH)
        mainPanel.add(centerPanel, BorderLayout.CENTER)

        return mainPanel
    }

    private fun installDetailListeners() {
        disabledCheckBox.addActionListener {
            if (!isUpdatingUi && selectedIndex in rows.indices) {
                rows[selectedIndex].disabled = disabledCheckBox.isSelected
                tableModel.fireTableCellUpdated(selectedIndex, 1)
            }
        }

        appendModeRadio.addActionListener { onModeSelected(InstructionMode.APPEND) }
        overwriteModeRadio.addActionListener { onModeSelected(InstructionMode.OVERWRITE) }

        val docListener = object : DocumentListener {
            override fun insertUpdate(e: DocumentEvent) = updateFromFields()
            override fun removeUpdate(e: DocumentEvent) = updateFromFields()
            override fun changedUpdate(e: DocumentEvent) = updateFromFields()
        }

        overrideTagField.document.addDocumentListener(docListener)
        instructionsArea.document.addDocumentListener(docListener)
    }

    private fun selectedMode(): InstructionMode = if (overwriteModeRadio.isSelected) {
        InstructionMode.OVERWRITE
    } else {
        InstructionMode.APPEND
    }

    private fun onModeSelected(mode: InstructionMode) {
        if (isUpdatingUi || selectedIndex !in rows.indices) return
        val row = rows[selectedIndex]
        row.instructionMode = mode
        refreshSteeringControls(row)
        tableModel.fireTableCellUpdated(selectedIndex, 3)
    }

    private fun updateFromFields() {
        if (isUpdatingUi || selectedIndex !in rows.indices) return
        val row = rows[selectedIndex]
        val overrideText = overrideTagField.text.trim().ifEmpty { null }
        row.translationLocaleTag = overrideText
        val editedInstructions = instructionsArea.text.trim().ifEmpty { null }
        if (editedInstructions != row.instructions) {
            row.instructions = editedInstructions
            row.instructionsProvenance = if (editedInstructions == null) null else "CUSTOM"
        }
        refreshSteeringControls(row)
        refreshRecommendation(
            row.localeTag,
            overrideText,
            row.instructions,
            row.displayInstructionMode == InstructionMode.OVERWRITE,
        )
        tableModel.fireTableCellUpdated(selectedIndex, 2)
        tableModel.fireTableCellUpdated(selectedIndex, 3)
        tableModel.fireTableCellUpdated(selectedIndex, 4)
    }

    private fun applyRecommendation(rec: LanguageRecommendation) {
        if (isUpdatingUi || selectedIndex !in rows.indices) return
        val row = rows[selectedIndex]
        isUpdatingUi = true
        try {
            if (rec.recommendedOverrideTag != null && overrideTagField.isEnabled) {
                overrideTagField.text = rec.recommendedOverrideTag
                row.translationLocaleTag = rec.recommendedOverrideTag
            }
            val recommendedInstructions = rec.recommendedInstructions?.trim()?.takeIf { it.isNotEmpty() }
            // Apply instructions only when the custom box is blank. This keeps a user's existing
            // text and mode untouched when the recommendation cannot be applied.
            if (recommendedInstructions != null && instructionsArea.text.isBlank()) {
                instructionsArea.text = recommendedInstructions
                row.instructions = recommendedInstructions
                row.instructionsProvenance = rec.instructionProvenance
                    ?: "SUPPLIED@${SteeringGenerated.DATASET_VERSION}"
                row.instructionMode = InstructionMode.OVERWRITE
                overwriteModeRadio.isSelected = true
            }
            refreshSteeringControls(row)
            refreshRecommendation(
                row.localeTag,
                row.translationLocaleTag ?: overrideTagField.text.trim().ifEmpty { null },
                row.instructions,
                row.displayInstructionMode == InstructionMode.OVERWRITE,
            )
            tableModel.fireTableCellUpdated(selectedIndex, 2)
            tableModel.fireTableCellUpdated(selectedIndex, 3)
            tableModel.fireTableCellUpdated(selectedIndex, 4)
        } finally {
            isUpdatingUi = false
        }
    }

    private fun onSelectionChanged() {
        val idx = table.selectedRow
        selectedIndex = idx
        val selectedRow = if (idx in rows.indices) rows[idx] else null
        updateDetailPanelState(selectedRow)
    }

    private fun updateDetailPanelState(row: LanguageSettingsRow?) {
        isUpdatingUi = true
        try {
            if (row == null) {
                selectedTitleLabel.text = "Selected Language: None"
                disabledCheckBox.isSelected = false
                disabledCheckBox.isEnabled = false
                overrideTagField.text = ""
                overrideTagField.isEnabled = false
                selectLanguageButton.isEnabled = false
                clearOverrideButton.isEnabled = false
                modeButtonGroup.clearSelection()
                appendModeRadio.isEnabled = false
                overwriteModeRadio.isEnabled = false
                instructionsArea.text = ""
                instructionsArea.isEnabled = false
                currentSteeringArea.text = ""
                currentSteeringArea.isEnabled = false
                currentSteeringProvenanceLabel.text = ""
                modeWarningLabel.text = ""
                modeWarningLabel.isVisible = false
                instructionsHelp.text = ""
                refreshRecommendation(null, null, null)
            } else {
                selectedTitleLabel.text = "Selected Language: ${row.displayName}"
                disabledCheckBox.isSelected = row.disabled
                disabledCheckBox.isEnabled = true
                overrideTagField.text = row.translationLocaleTag.orEmpty()
                overrideTagField.isEnabled = true
                selectLanguageButton.isEnabled = true
                clearOverrideButton.isEnabled = true
                val displayMode = row.displayInstructionMode
                appendModeRadio.isSelected = displayMode == InstructionMode.APPEND
                overwriteModeRadio.isSelected = displayMode == InstructionMode.OVERWRITE
                appendModeRadio.isEnabled = true
                overwriteModeRadio.isEnabled = true
                instructionsArea.text = row.instructions.orEmpty()
                instructionsArea.isEnabled = true
                currentSteeringArea.isEnabled = true
                refreshSteeringControls(row)
                refreshRecommendation(
                    row.localeTag,
                    row.translationLocaleTag,
                    row.instructions,
                    displayMode == InstructionMode.OVERWRITE,
                )
            }
        } finally {
            isUpdatingUi = false
        }
    }

    private fun refreshSteeringControls(row: LanguageSettingsRow) {
        val effectiveTag = row.translationLocaleTag?.trim()?.takeIf { it.isNotEmpty() } ?: row.localeTag
        val measured = LanguageRecommendationRegistry.measuredDirective(effectiveTag, row.localeTag)
        val familyDirectives = LanguageRecommendationRegistry.measuredFamilyDirectives(effectiveTag, row.localeTag)
        val parts = mutableListOf<String>()
        if (measured != null) parts.add(measured.text)
        if (familyDirectives.isNotEmpty()) {
            parts.add("Per-model steering:")
            familyDirectives.forEach { (tag, familyId, text) -> parts.add("$familyId ($tag): $text") }
        }
        currentSteeringArea.text = if (parts.isEmpty()) {
            "No measured language steering for this language."
        } else {
            parts.joinToString("\n\n")
        }
        currentSteeringArea.caretPosition = 0
        currentSteeringProvenanceLabel.text = measured?.provenance
            ?: if (familyDirectives.isNotEmpty()) "SUPPLIED@${SteeringGenerated.DATASET_VERSION}" else ""

        val mode = selectedMode()
        instructionsHelp.text = when (mode) {
            InstructionMode.APPEND ->
                "<html>Added after the shipped language steering in Append mode. Leave blank to use the shipped steering unchanged.</html>"
            InstructionMode.OVERWRITE ->
                "<html>Replaces the shipped language steering in Overwrite mode. Leave blank to use the shipped steering unchanged.</html>"
        }
        val builtInText = measured?.text
        val custom = row.instructions?.trim()?.takeIf { it.isNotEmpty() }
        val warning = when {
            custom == null || builtInText == null -> null
            mode == InstructionMode.OVERWRITE ->
                "Warning: Overwrite replaces the shipped language steering shown above. This can lower translation quality."
            custom == builtInText.trim() ->
                "Note: Appending the shipped steering to itself duplicates it. Choose Overwrite to use it once."
            else -> null
        }
        modeWarningLabel.text = warning?.let { "<html>$it</html>" }.orEmpty()
        modeWarningLabel.isVisible = warning != null
        if (::detailPanel.isInitialized) {
            detailPanel.revalidate()
            detailPanel.repaint()
        }
    }

    private fun refreshRecommendation(
        localeTag: String?,
        currentOverride: String?,
        currentInstructions: String?,
        instructionsReplaceMode: Boolean = true,
    ) {
        // D-7: fall back to the measured directive when there is no advisory, so the Apply link
        // is reachable for every supplied language, not just the ~13 advised ones.
        val rec = LanguageRecommendationRegistry.findRecommendation(localeTag)
            ?: LanguageRecommendationRegistry.directiveRecommendation(localeTag)
        recommendationPanel.setRecommendation(rec, currentOverride, currentInstructions, instructionsReplaceMode)
        // D-5: the evidence panel rides along as a tooltip so a flagged language can be inspected
        // without opening a dialog that could change anything.
        recommendationPanel.toolTipText = LanguageEvidenceReport.html(localeTag)
        if (::detailPanel.isInitialized) {
            detailPanel.revalidate()
            detailPanel.repaint()
        }
    }

    private fun syncCurrentRowFromFields() {
        if (selectedIndex !in rows.indices) return
        val row = rows[selectedIndex]
        row.disabled = disabledCheckBox.isSelected
        row.translationLocaleTag = overrideTagField.text.trim().ifEmpty { null }
        val editedInstructions = instructionsArea.text.trim().ifEmpty { null }
        if (editedInstructions != row.instructions) {
            row.instructions = editedInstructions
            row.instructionsProvenance = if (editedInstructions == null) null else "CUSTOM"
        }
        row.instructionMode = selectedMode()
    }

    internal fun settingsForSave(): Map<String, LocalizePipeSettings> {
        syncCurrentRowFromFields()
        return buildSaveDataPerRoot(
            languageTargets = currentState().languageTargets,
            rows = rows,
        )
    }

    /** Builds the real swing content panel for the platform UI test; production init already builds one. */
    internal fun buildCenterPanelForTest(): JComponent {
        val panel = createCenterPanel()
        val row = if (selectedIndex in rows.indices) rows[selectedIndex] else null
        updateDetailPanelState(row)
        return panel
    }

    internal fun selectedRowForTest(): LanguageSettingsRow? = if (selectedIndex in rows.indices) rows[selectedIndex] else null

    override fun doOKAction() {
        val settingsByRoot = settingsForSave()
        saveLanguageSettings(settingsByRoot)
        super.doOKAction()
    }

    private inner class LanguageSettingsTableModel : AbstractTableModel() {
        private val columns = arrayOf("Locale", "Disabled", "Override Tag", "Mode", "Instructions")

        override fun getRowCount(): Int = rows.size
        override fun getColumnCount(): Int = columns.size
        override fun getColumnName(column: Int): String = columns[column]

        override fun getValueAt(rowIndex: Int, columnIndex: Int): Any {
            val row = rows[rowIndex]
            return when (columnIndex) {
                0 -> row.displayName
                1 -> if (row.disabled) "Yes" else "No"
                2 -> row.translationLocaleTag.orEmpty()
                3 -> row.modeCellText
                4 -> row.instructions?.replace('\n', ' ')?.take(30).orEmpty()
                else -> ""
            }
        }

        override fun isCellEditable(rowIndex: Int, columnIndex: Int): Boolean = false
    }
}

private data class OverrideLocaleOption(
    val tag: String,
    val displayLabel: String,
)

internal class LanguageSelectionDialog(
    project: Project,
    private val preselectedTag: String?,
) : DialogWrapper(project, true) {

    private val searchField = SearchTextField(false)
    private val listModel = DefaultListModel<OverrideLocaleOption>()
    private val list = JBList(listModel)
    private val allOptions: List<OverrideLocaleOption>

    var selectedLocaleTag: String? = null
        private set

    init {
        title = "Select Translation Locale Override"
        setOKButtonText("Select")
        isResizable = true

        val common = listOf(
            "de", "fr", "es", "it", "pt", "pt-BR", "nl", "pl", "tr",
            "ru", "ja", "ko", "zh-CN", "zh-TW", "ar",
        )
        val isoLanguages = Locale.getISOLanguages().toList()
        val gemmaSupported = TranslateGemmaLanguageMapper.supportedLocaleTagsForUi()
        val knownRecommendations = LanguageRecommendationRegistry.knownTags()

        val allTags = (common + isoLanguages + gemmaSupported + knownRecommendations)
            .map { it.replace('_', '-') }
            .distinct()
            .sortedBy { localeDisplayLabel(it) }

        allOptions = allTags.map { tag ->
            OverrideLocaleOption(tag = tag, displayLabel = localeDisplayLabel(tag))
        }

        init()

        list.cellRenderer = object : ColoredListCellRenderer<OverrideLocaleOption>() {
            override fun customizeCellRenderer(
                list: JList<out OverrideLocaleOption>,
                value: OverrideLocaleOption?,
                index: Int,
                selected: Boolean,
                hasFocus: Boolean,
            ) {
                if (value != null) {
                    append(value.displayLabel)
                }
            }
        }
        list.selectionMode = ListSelectionModel.SINGLE_SELECTION

        object : DoubleClickListener() {
            override fun onDoubleClick(event: MouseEvent): Boolean {
                if (list.selectedIndex >= 0) {
                    doOKAction()
                    return true
                }
                return false
            }
        }.installOn(list)

        searchField.textEditor.document.addDocumentListener(object : DocumentListener {
            override fun insertUpdate(e: DocumentEvent) = filterList()
            override fun removeUpdate(e: DocumentEvent) = filterList()
            override fun changedUpdate(e: DocumentEvent) = filterList()
        })

        filterList(preselectedTag)
    }

    private fun filterList(preferredTag: String? = null) {
        val query = searchField.text.trim()
        val filtered = if (query.isBlank()) {
            allOptions
        } else {
            allOptions.filter {
                it.displayLabel.contains(query, ignoreCase = true) ||
                    it.tag.contains(query, ignoreCase = true)
            }
        }

        listModel.clear()
        filtered.forEach { listModel.addElement(it) }

        val targetTag = preferredTag ?: searchField.text.trim()
        val matchIndex = if (targetTag.isNotBlank()) {
            filtered.indexOfFirst { it.tag.equals(targetTag, ignoreCase = true) }
        } else -1

        if (matchIndex >= 0) {
            list.selectedIndex = matchIndex
            list.ensureIndexIsVisible(matchIndex)
        } else if (filtered.isNotEmpty()) {
            list.selectedIndex = 0
        }
    }

    override fun createCenterPanel(): JComponent {
        val panel = JPanel(BorderLayout(0, 8))
        panel.preferredSize = Dimension(500, 400)

        searchField.textEditor.emptyText.text = "Filter languages by name or locale code"
        panel.add(searchField, BorderLayout.NORTH)

        val scrollPane = JBScrollPane(list)
        panel.add(scrollPane, BorderLayout.CENTER)

        return panel
    }

    override fun doOKAction() {
        val selected = list.selectedValue
        if (selected != null) {
            selectedLocaleTag = selected.tag
            super.doOKAction()
        }
    }
}
