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
import de.aarondietz.localizepipe.apply.LocaleMigrationOutcome
import de.aarondietz.localizepipe.apply.LocaleMigrationPreview
import de.aarondietz.localizepipe.apply.MigrationRequest
import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import de.aarondietz.localizepipe.model.LanguageEvidenceReport
import de.aarondietz.localizepipe.model.LanguageRecommendation
import de.aarondietz.localizepipe.model.LanguageRecommendationRegistry
import de.aarondietz.localizepipe.model.LocaleDisplayUtil
import de.aarondietz.localizepipe.model.LocaleIssue
import de.aarondietz.localizepipe.model.LocaleIssueProjector
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ProjectLocaleProfiles
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.localeDisplayLabel
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.translation.TranslateGemmaLanguageMapper
import de.aarondietz.localizepipe.ui.toolwindow.LocalizePipeToolWindowController
import de.aarondietz.localizepipe.ui.toolwindow.ToolWindowUiState
import java.awt.*
import java.awt.event.MouseEvent
import java.nio.file.Files
import java.nio.file.Path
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

internal fun computePerRootLanguageSettingsRows(
    detectedLocales: Set<String>,
    languageTargets: List<de.aarondietz.localizepipe.model.LanguageAddTarget>,
    settingsByRoot: Map<String, LocalizePipeSettings>,
    extraLocaleTags: Set<String> = emptySet(),
): List<LanguageSettingsRow> {
    val rows = mutableListOf<LanguageSettingsRow>()
    for (target in languageTargets) {
        val rootPath = target.resourceRootPath
        val settings = settingsByRoot[rootPath]
        val rootRelative = LocalizePipeSettingsStore.rootRelativePath(rootPath)
        val localeTags = linkedSetOf<String>()
        localeTags.addAll(target.existingLocaleTags)
        localeTags.addAll(settings?.languages?.keys.orEmpty())
        if (languageTargets.size == 1) {
            localeTags.addAll(detectedLocales)
        } else {
            // Detected locales is a project-wide union; only add a detected tag to a root when it
            // is settings-known or existingLocaleTags already attributes it to this root.
            localeTags.addAll(detectedLocales.filter { tag -> settings?.languages?.containsKey(tag) == true })
        }
        for (extra in extraLocaleTags) {
            if (languageTargets.size == 1 || target.existingLocaleTags.any { it.equals(extra, ignoreCase = true) }) {
                localeTags.add(extra)
            }
        }
        val multipleRoots = languageTargets.map { it.resourceRootPath to it.originKind }.distinct().size > 1
        for (localeTag in localeTags) {
            if (localeTag.isBlank()) continue
            val langSettings = settings?.languages?.get(localeTag)
            val instructions = langSettings?.instructions?.trim()?.takeIf { it.isNotEmpty() }
            val row = LanguageSettingsRow(
                localeTag = localeTag,
                displayName = if (multipleRoots) "${localeDisplayLabel(localeTag)} · $rootRelative (${target.originKind.name})" else localeDisplayLabel(localeTag),
                disabled = langSettings?.disabled ?: false,
                translationLocaleTag = langSettings?.translationLocaleTag,
                instructions = instructions,
                instructionsProvenance = if (instructions == null) null else langSettings?.instructionsProvenance,
                instructionMode = if (instructions == null) InstructionMode.APPEND else langSettings?.instructionMode ?: InstructionMode.OVERWRITE,
                presentInRoots = setOf(rootPath),
                rootResourceRootPath = rootPath,
                originKind = target.originKind,
                rootRelativePath = rootRelative,
                internalLocaleTag = localeTag,
            )
            rows.add(row)
        }
    }
    return rows.sortedWith(
        compareBy<LanguageSettingsRow> { it.displayName.lowercase() }
            .thenBy { it.rootResourceRootPath }
            .thenBy { it.localeTag },
    )
}

internal fun buildSaveDataPerRoot(
    languageTargets: List<de.aarondietz.localizepipe.model.LanguageAddTarget>,
    rows: List<LanguageSettingsRow>,
    existingSettingsByRoot: Map<String, LocalizePipeSettings> = emptyMap(),
): Map<String, LocalizePipeSettings> = buildSaveDataPerRoot(
    languageTargets = languageTargets,
    rows = rows,
    existingSettingsByRoot = existingSettingsByRoot,
    profileByRoot = emptyMap(),
)

internal fun buildSaveDataPerRoot(
    languageTargets: List<de.aarondietz.localizepipe.model.LanguageAddTarget>,
    rows: List<LanguageSettingsRow>,
    existingSettingsByRoot: Map<String, LocalizePipeSettings>,
    profileByRoot: Map<String, String?>,
): Map<String, LocalizePipeSettings> {
    val settingsByRoot = mutableMapOf<String, LocalizePipeSettings>()

    for (target in languageTargets) {
        val rootPath = target.resourceRootPath
        val rootLanguages = mutableMapOf<String, LanguageSettings>()
        val existing = existingSettingsByRoot[rootPath]

        for (row in rows) {
            val rowRoot = row.rootResourceRootPath
            val belongs = if (rowRoot.isNotBlank()) {
                rowRoot == rootPath && (row.originKind == null || row.originKind == target.originKind)
            } else {
                row.presentInRoots.contains(rootPath)
            }
            if (belongs) {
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

        val profileId = if (profileByRoot.containsKey(rootPath)) {
            profileByRoot[rootPath]?.takeIf { de.aarondietz.localizepipe.model.PlatformLocaleRegistry.profile(it)?.kind == target.originKind.name }
        } else {
            null
        }
        val bindings = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ensureCanonicalBindings(
            resourceRootPath = rootPath,
            kind = target.originKind,
            profileId = profileId,
            languages = rootLanguages,
            existingBindings = existing?.folderBindings ?: emptyList(),
        )
        settingsByRoot[rootPath] = LocalizePipeSettings(
            languages = rootLanguages,
            folderBindings = bindings,
            rootKind = target.originKind,
            rootRelativePath = LocalizePipeSettingsStore.rootRelativePath(rootPath),
            rootScopes = existing?.rootScopes ?: emptyMap(),
        )
    }
    return settingsByRoot
}

internal fun explicitRebindFolderBindings(
    existingBindings: List<de.aarondietz.localizepipe.model.FolderBinding>,
    languages: Map<String, LanguageSettings>,
    kind: ResourceKind,
    profileId: String,
    preservedTag: String,
    qualifier: String,
    platformTag: String,
    scopeKey: String,
): List<de.aarondietz.localizepipe.model.FolderBinding> {
    if (!PlatformLocaleRegistry.bindingIdentityMatchesQualifier(preservedTag, qualifier, kind, profileId)) {
        error("Identity '$preservedTag' does not correspond to platform group/qualifier '$qualifier'; cross-language binding is refused.")
    }
    val candidate = PlatformLocaleRegistry.candidateForFolderQualifier(qualifier, kind, profileId)
        ?: error("Qualifier '$qualifier' is not a recognized folder qualifier for $profileId.")
    if (!candidate.syntaxValid) error("Qualifier '$qualifier' has invalid folder syntax for $profileId.")
    if (!candidate.bcp47Tag.equals(platformTag, ignoreCase = true)) error("Platform tag '$platformTag' does not match resolved candidate '${candidate.bcp47Tag}'.")
    val conflicting = existingBindings.firstOrNull {
        it.qualifier.equals(qualifier, ignoreCase = true) && !it.localeTag.equals(preservedTag, ignoreCase = true)
    }
    if (conflicting != null) error("Folder '$qualifier' is already bound to '${conflicting.localeTag}'; remove that binding explicitly first.")
    val aliases = PlatformLocaleRegistry.groupAliases(preservedTag, kind, profileId)
    val otherRows = languages.keys.filter {
        !it.equals(preservedTag, ignoreCase = true) && it.lowercase(Locale.ROOT) in aliases
    }
    if (otherRows.isNotEmpty()) error("Multiple internal rows belong to this platform group (${otherRows.joinToString(", ")}); resolve them explicitly before rebind.")
    val retained = existingBindings.filterNot {
        it.localeTag.equals(preservedTag, ignoreCase = true) || it.qualifier.equals(qualifier, ignoreCase = true)
    }
    return retained + de.aarondietz.localizepipe.model.FolderBinding(
        schemaVersion = 1,
        id = PlatformLocaleRegistry.bindingId(scopeKey, platformTag, qualifier),
        platformTag = platformTag,
        qualifier = qualifier,
        localeTag = preservedTag,
        originOperationId = "explicit-rebind",
    )
}

internal fun explicitRemoveFolderBindings(
    existingBindings: List<de.aarondietz.localizepipe.model.FolderBinding>,
    identity: String,
    issueQualifier: String?,
): List<de.aarondietz.localizepipe.model.FolderBinding> = existingBindings.filterNot { binding ->
    binding.localeTag.equals(identity, ignoreCase = true) ||
        (issueQualifier != null && binding.qualifier.equals(issueQualifier, ignoreCase = true))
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
    /** Per-root identity: root + kind + preserved internal locale key (never merged across roots). */
    val rootResourceRootPath: String = "",
    val originKind: ResourceKind? = null,
    val rootRelativePath: String = "",
    val internalLocaleTag: String = localeTag,
) {
    val identityKey: String
        get() = "${rootResourceRootPath}|${originKind?.name.orEmpty()}|$internalLocaleTag"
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
    private val profileProvider: ((ResourceKind) -> String?)? = null,
    private val migrationConfirmation: ((MigrationRequest, LocaleMigrationPreview) -> Boolean)? = null,
    private val migrationExecutor: ((MigrationRequest) -> LocaleMigrationOutcome)? = null,
) : DialogWrapper(project, true) {
    private fun profileFor(kind: ResourceKind): String? =
        profileProvider?.invoke(kind) ?: ProjectLocaleProfiles.forProject(project, kind)


    private val rows = mutableListOf<LanguageSettingsRow>()
    private val tableModel = LanguageSettingsTableModel()
    private val table = JBTable(tableModel)

    private val selectedTitleLabel = JBLabel("Selected Language: None")
    private val migrateFolderButton = JButton("Migrate folder…")
    private val rebindFolderButton = JButton("Rebind…")
    private val removeBindingButton = JButton("Remove binding…")
    private var selectedLocaleIssue: LocaleIssue? = null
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
        preserveIdentityKey: String? = null,
    ) {
        val existingEditsByKey = rows.associate { row ->
            row.identityKey to RowEdit(
                disabled = row.disabled,
                translationLocaleTag = row.translationLocaleTag,
                instructions = row.instructions,
                instructionsProvenance = row.instructionsProvenance,
                instructionMode = row.instructionMode,
            )
        }.toMutableMap()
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
        val newRows = computePerRootLanguageSettingsRows(
            detectedLocales = state.detectedLocales,
            languageTargets = state.languageTargets,
            settingsByRoot = settingsByRoot,
            extraLocaleTags = extraTags,
        )

        for (row in newRows) {
            // Prefer exact per-root identity edits; fall back to tag edits for single-root/legacy flows.
            val edits = existingEditsByKey[row.identityKey]
                ?: (if (newRows.count { it.localeTag == row.localeTag } == 1) existingEditsByTag[row.localeTag] else null)
            if (edits == null) continue
            row.disabled = edits.disabled
            row.translationLocaleTag = edits.translationLocaleTag
            row.instructions = edits.instructions
            row.instructionsProvenance = edits.instructionsProvenance
            row.instructionMode = edits.instructionMode
        }

        rows.clear()
        rows.addAll(newRows)
        tableModel.fireTableDataChanged()

        val targetIndex = when {
            preserveIdentityKey != null -> rows.indexOfFirst { it.identityKey == preserveIdentityKey }.takeIf { it >= 0 }
                ?: rows.indexOfFirst { it.localeTag == preserveLocaleTag }.takeIf { it >= 0 }
                ?: if (selectedIndex in rows.indices) selectedIndex else 0
            preserveLocaleTag != null -> rows.indexOfFirst { it.localeTag == preserveLocaleTag }.takeIf { it >= 0 }
                ?: if (selectedIndex in rows.indices) selectedIndex else 0
            selectedIndex in rows.indices -> selectedIndex
            else -> 0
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
        val identity = if (selectedIndex in rows.indices && pendingLocaleTagToSelect == null) rows[selectedIndex].identityKey else null
        loadData(preserveLocaleTag = target, preserveIdentityKey = identity)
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
        rebindFolderButton.name = "rebindLocaleFolder"
        rebindFolderButton.isEnabled = false
        rebindFolderButton.toolTipText = "Explicitly bind the selected preserved language identity to an existing folder qualifier. No folder or identity is automatically renamed."
        if (rebindFolderButton.actionListeners.isEmpty()) rebindFolderButton.addActionListener { requestExplicitRebind() }
        removeBindingButton.name = "removeLocaleBinding"
        removeBindingButton.isEnabled = false
        removeBindingButton.toolTipText = "Explicitly remove the selected folder binding. Folders and language rows are preserved and left for explicit repair."
        if (removeBindingButton.actionListeners.isEmpty()) removeBindingButton.addActionListener { requestExplicitRemoveBinding() }
        migrateFolderButton.name = "migrateLocaleFolder"
        migrateFolderButton.isEnabled = false
        migrateFolderButton.toolTipText = "Review and migrate the selected legacy/mismatched locale folder while preserving its internal identity and steering."
        if (migrateFolderButton.actionListeners.isEmpty()) migrateFolderButton.addActionListener {
            val issue = selectedLocaleIssue ?: return@addActionListener
            val row = if (selectedIndex in rows.indices) rows[selectedIndex] else null
            if (row != null && hasUnsavedRowEdits(row)) {
                selectedTitleLabel.text = "Save or discard Language Settings edits before migrating the selected folder."
                return@addActionListener
            }
            val source = issue.qualifier ?: return@addActionListener
            val target = issue.canonicalQualifier ?: return@addActionListener
            val preserved = row?.internalLocaleTag ?: issue.targetInternalTag ?: issue.internalLocaleTag ?: return@addActionListener
            val kind = issue.kind
            val request = MigrationRequest(
                resourceRootPath = resolveIssueRootPath(row, issue),
                kind = kind,
                profileId = profileFor(kind),
                sourceQualifier = source,
                targetQualifier = target,
                preservedLocaleTag = preserved,
            )
            val preview = de.aarondietz.localizepipe.apply.LocaleMigrationEngine.preview(request)
            if (preview is de.aarondietz.localizepipe.apply.MigrationPreviewResult.Blocked) {
                selectedTitleLabel.text = "Migration blocked (${preview.code}): ${preview.message}"
                return@addActionListener
            }
            val validPreview = (preview as de.aarondietz.localizepipe.apply.MigrationPreviewResult.Valid).preview
            val confirmMessage = buildString {
                append("Migrate locale folder?\n\n")
                append("Source: ${validPreview.sourcePath}\n")
                append("Target: ${validPreview.targetPath}\n")
                append("Preserved internal identity: '${validPreview.preservedLocaleTag}'\n")
                append("Affected settings rows: ${validPreview.affectedLanguages.keys.joinToString(", ").ifBlank { "none (default row)" }}\n")
                append("Binding: ${validPreview.binding.qualifier} → '${validPreview.binding.localeTag}'\n")
                append("Source hashes: verification only (keys are preserved, never rewritten)\n\n")
                append("No automatic rollback is offered after the journal is created; a crash resumes forward on the next scan. Profile: ${validPreview.profileId}")
            }
            val confirmed = migrationConfirmation?.invoke(request, validPreview) ?: (
                com.intellij.openapi.ui.Messages.showYesNoDialog(
                    project,
                    confirmMessage,
                    "LocalizePipe: Preview locale folder migration",
                    com.intellij.openapi.ui.Messages.getQuestionIcon(),
                ) == com.intellij.openapi.ui.Messages.YES
            )
            if (!confirmed) return@addActionListener
            val outcome = migrationExecutor?.invoke(request)
                ?: controller?.migrateLocaleFolder(request)
                ?: de.aarondietz.localizepipe.apply.LocaleMigrationEngine.migrate(request)
            if (outcome is LocaleMigrationOutcome.Blocked) {
                selectedTitleLabel.text = "Migration blocked (${outcome.code}): ${outcome.message}"
            }
            loadData(preserveLocaleTag = row?.localeTag, preserveIdentityKey = row?.identityKey)
        }
        val buttonPanel = JPanel(FlowLayout(FlowLayout.RIGHT, 0, 0))
        buttonPanel.add(rebindFolderButton)
        buttonPanel.add(removeBindingButton)
        buttonPanel.add(migrateFolderButton)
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

    private fun hasUnsavedRowEdits(row: LanguageSettingsRow): Boolean {
        if (row.rootResourceRootPath.isBlank()) return false
        val persisted = readLanguageSettings()[row.rootResourceRootPath]?.languages?.get(row.internalLocaleTag)
        val rowInstructions = row.instructions?.trim()?.takeIf { it.isNotEmpty() }
        val persistedInstructions = persisted?.instructions?.trim()?.takeIf { it.isNotEmpty() }
        val modeMatches = if (rowInstructions == null && persistedInstructions == null) true else row.instructionMode == persisted?.instructionMode
        return row.disabled != (persisted?.disabled ?: false) ||
            row.translationLocaleTag != persisted?.translationLocaleTag ||
            rowInstructions != persistedInstructions ||
            (rowInstructions != null && row.instructionsProvenance != persisted?.instructionsProvenance) ||
            !modeMatches
    }

    private fun resolveIssueRootPath(row: LanguageSettingsRow?, issue: LocaleIssue): String {
        val issueRoot = LocaleIssueProjector.normalizeResourceRootPath(issue.resourceRootPath)
        if (issueRoot.isNotBlank()) return issueRoot
        return row?.rootResourceRootPath.orEmpty()
    }

    private fun requestExplicitRebind() {
        val issue = selectedLocaleIssue ?: return
        val row = rows.getOrNull(selectedIndex) ?: return
        if (hasUnsavedRowEdits(row)) {
            selectedTitleLabel.text = "Save or discard Language Settings edits before rebinding the selected folder."
            return
        }
        val rootPath = resolveIssueRootPath(row, issue)
        if (rootPath.isBlank()) {
            selectedTitleLabel.text = "Cannot rebind: the selected resource root could not be resolved."
            return
        }
        val kind = row.originKind ?: issue.kind
        val profileId = profileFor(kind)
        if (profileId == null) {
            selectedTitleLabel.text = "Cannot rebind: the project's ${kind.name} platform profile is unknown or unsupported."
            return
        }
        val preserved = row.internalLocaleTag.ifBlank { row.localeTag }.trim()
        if (!PlatformLocaleRegistry.validateBindingTag(preserved, kind, profileId)) {
            selectedTitleLabel.text = "Cannot rebind: '$preserved' is not a valid internal/BCP47 identity for this profile."
            return
        }
        val defaultQualifier = issue.qualifier?.trim()?.takeIf { it.startsWith("values-") }
            ?: PlatformLocaleRegistry.canonicalQualifierForTag(preserved, kind, profileId).orEmpty()
        val raw = com.intellij.openapi.ui.Messages.showInputDialog(
            project,
            "Explicitly bind an existing folder qualifier for preserved identity '$preserved'.\nNo folder is renamed and no language identity is rewritten.",
            "LocalizePipe: Explicit rebind",
            null,
            defaultQualifier,
            null,
        )?.trim() ?: return
        val qualifier = if (raw.startsWith("values-")) raw else "values-$raw"
        val candidate = PlatformLocaleRegistry.candidateForFolderQualifier(qualifier, kind, profileId)
        if (candidate == null || !candidate.syntaxValid) {
            selectedTitleLabel.text = "Rebind blocked: '$qualifier' is not a recognized valid folder qualifier for $profileId."
            return
        }
        if (!PlatformLocaleRegistry.bindingIdentityMatchesQualifier(preserved, qualifier, kind, profileId)) {
            selectedTitleLabel.text = "Rebind blocked: '$preserved' does not belong to the platform group for '$qualifier'; cross-language bindings are refused."
            return
        }
        if (!Files.isDirectory(Path.of(rootPath).resolve(qualifier))) {
            selectedTitleLabel.text = "Rebind blocked: folder '$qualifier' does not exist in $rootPath."
            return
        }
        val scopeKey = LocalizePipeSettingsStore.scopeKey(kind, LocalizePipeSettingsStore.rootRelativePath(rootPath))
        val result = LocalizePipeSettingsStore.updateRootScope(rootPath, kind) { scope ->
            scope.copy(folderBindings = explicitRebindFolderBindings(
                existingBindings = scope.folderBindings,
                languages = scope.languages,
                kind = kind,
                profileId = profileId,
                preservedTag = preserved,
                qualifier = qualifier,
                platformTag = candidate.bcp47Tag,
                scopeKey = scopeKey,
            ))
        }
        if (result is de.aarondietz.localizepipe.scan.SettingsWriteResult.Failure) {
            selectedTitleLabel.text = "Rebind blocked (${result.code}): ${result.message}"
            return
        }
        selectedTitleLabel.text = "Rebound preserved identity '$preserved' to '$qualifier'."
        controller?.scheduleRescan(100)
        loadData(preserveLocaleTag = row.localeTag, preserveIdentityKey = row.identityKey)
    }

    private fun requestExplicitRemoveBinding() {
        val issue = selectedLocaleIssue ?: return
        val row = rows.getOrNull(selectedIndex) ?: return
        val rootPath = resolveIssueRootPath(row, issue)
        if (rootPath.isBlank()) {
            selectedTitleLabel.text = "Cannot remove binding: the selected resource root could not be resolved."
            return
        }
        val kind = row.originKind ?: issue.kind
        val identity = row.internalLocaleTag.ifBlank { row.localeTag }
        val matching = readLanguageSettings()[rootPath]?.folderBindings.orEmpty().filter { binding ->
            binding.localeTag.equals(identity, ignoreCase = true) ||
                (issue.qualifier != null && binding.qualifier.equals(issue.qualifier, ignoreCase = true))
        }
        if (matching.isEmpty()) {
            selectedTitleLabel.text = "No stored folder binding matches the selected language/folder."
            return
        }
        val list = matching.joinToString("\n") { "${it.qualifier} -> ${it.localeTag} (${it.id})" }
        val confirmed = com.intellij.openapi.ui.Messages.showYesNoDialog(
            project,
            "Remove the following explicit folder binding(s)?\n\n$list\n\nNo folder is renamed or deleted and no language/steering row is removed. A canonical folder with settings will remain reported as UNBOUND until explicitly rebound or migrated.",
            "LocalizePipe: Remove locale folder binding",
            com.intellij.openapi.ui.Messages.getQuestionIcon(),
        ) == com.intellij.openapi.ui.Messages.YES
        if (!confirmed) return
        val result = LocalizePipeSettingsStore.updateRootScope(rootPath, kind) { scope ->
            scope.copy(folderBindings = explicitRemoveFolderBindings(scope.folderBindings, identity, issue.qualifier))
        }
        if (result is de.aarondietz.localizepipe.scan.SettingsWriteResult.Failure) {
            selectedTitleLabel.text = "Binding removal blocked (${result.code}): ${result.message}"
            return
        }
        selectedTitleLabel.text = "Removed ${matching.size} folder binding(s) for '$identity'. Folders and language settings were preserved."
        controller?.scheduleRescan(100)
        loadData(preserveLocaleTag = row.localeTag, preserveIdentityKey = row.identityKey)
    }

    private fun localeIssueForRow(row: LanguageSettingsRow?): LocaleIssue? {
        if (row == null) return null
        val state = currentState()
        val rowIdentity = row.internalLocaleTag.ifBlank { row.localeTag }.trim().replace('_', '-').lowercase(java.util.Locale.ROOT)
        fun exactIdentity(issue: LocaleIssue): Int {
            val direct = listOfNotNull(issue.internalLocaleTag, issue.targetInternalTag)
                .map { it.trim().replace('_', '-').lowercase(java.util.Locale.ROOT) }
            return if (rowIdentity in direct) 0 else 1
        }
        return state.localeIssues
            .filter { issue -> LocaleIssueProjector.matchesRow(issue, row.rootResourceRootPath, row.originKind, row.internalLocaleTag, row.localeTag) }
            .sortedWith(
                compareBy<LocaleIssue> { if (it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING) 0 else 1 }
                    .thenBy { it.code.name }
                    .thenBy { exactIdentity(it) }
                    .thenBy { it.qualifier.orEmpty() },
            )
            .firstOrNull()
    }

    private fun updateDetailPanelState(row: LanguageSettingsRow?) {
        isUpdatingUi = true
        try {
            selectedLocaleIssue = localeIssueForRow(row)
            migrateFolderButton.isEnabled = selectedLocaleIssue?.migratable == true && row != null
            val issue = selectedLocaleIssue
            val bindingRepairable = row != null && issue != null && issue.qualifier != null &&
                issue.code in setOf(LocaleIssueCode.STALE_BINDING, LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.CONFLICT)
            rebindFolderButton.isEnabled = bindingRepairable
            removeBindingButton.isEnabled = if (row == null || issue == null) false else {
                val rootPath = resolveIssueRootPath(row, issue)
                val identity = row.internalLocaleTag.ifBlank { row.localeTag }
                readLanguageSettings()[rootPath]?.folderBindings.orEmpty().any { binding ->
                    binding.localeTag.equals(identity, ignoreCase = true) ||
                        (issue.qualifier != null && binding.qualifier.equals(issue.qualifier, ignoreCase = true))
                }
            }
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
                selectedTitleLabel.toolTipText = null
                refreshRecommendation(null, null, null)
            } else {
                val issue = selectedLocaleIssue
                selectedTitleLabel.text = if (issue == null) {
                    "Selected Language: ${row.displayName}"
                } else {
                    "Selected Language: ${row.displayName} · ${issue.code.name}${if (issue.canonicalQualifier != null) " → ${issue.canonicalQualifier}" else ""}"
                }
                val profile = row.originKind?.let { profileFor(it) }
                val canonicalFolder = row.originKind?.let { PlatformLocaleRegistry.canonicalQualifierForTag(row.localeTag, it, profile) }
                selectedTitleLabel.toolTipText = issue?.let { i ->
                    "Root: ${i.resourceRootPath} · Kind: ${i.kind.name} · Profile: ${LocaleIssueProjector.profileToken(i.profileId)} · Folder: ${i.qualifier.orEmpty()}\n${i.message}"
                } ?: buildString {
                        if (row.rootRelativePath.isNotBlank()) append("Root: ${row.rootRelativePath} · Kind: ${row.originKind?.name.orEmpty()}")
                        if (canonicalFolder != null) append((if (isNotEmpty()) " · " else "") + "Canonical folder: $canonicalFolder")
                    }.ifBlank { null }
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
        val state = currentState()
        return buildSaveDataPerRoot(
            languageTargets = state.languageTargets,
            rows = rows,
            existingSettingsByRoot = readLanguageSettings(),
            profileByRoot = state.languageTargets.associate { it.resourceRootPath to profileFor(it.originKind) },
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
    val searchFields: List<String> = emptyList(),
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

        allOptions = buildOverrideOptions(preselectedTag)
        init()

        list.cellRenderer = object : ColoredListCellRenderer<OverrideLocaleOption>() {
            override fun customizeCellRenderer(
                list: JList<out OverrideLocaleOption>,
                value: OverrideLocaleOption?,
                index: Int,
                selected: Boolean,
                hasFocus: Boolean,
            ) {
                if (value != null) append(value.displayLabel)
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

    private fun buildOverrideOptions(preferred: String?): List<OverrideLocaleOption> {
        val common = listOf(
            "de", "fr", "es", "it", "pt", "pt-BR", "nl", "pl", "tr",
            "ru", "ja", "ko", "zh-CN", "zh-TW", "ar",
        )
        val datasetTags = LanguageRoutingGenerated.all.map { it.tag }
        val gemmaSupported = TranslateGemmaLanguageMapper.supportedLocaleTagsForUi()
        val knownRecommendations = LanguageRecommendationRegistry.knownTags()
        val rawTags = mutableListOf<String>()
        rawTags += common
        rawTags += datasetTags
        rawTags += gemmaSupported
        rawTags += knownRecommendations
        if (!preferred.isNullOrBlank()) rawTags += preferred

        val uniqueByLower = linkedMapOf<String, String>()
        for (raw in rawTags) {
            val normalized = PlatformLocaleRegistry.normalizeTag(raw) ?: continue
            if (normalized.isBlank()) continue
            val key = normalized.lowercase()
            if (!uniqueByLower.containsKey(key)) uniqueByLower[key] = normalized
        }
        val kind = ResourceKind.ANDROID_RES
        val profile = PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE
        return uniqueByLower.values.map { tag ->
            val entry = PlatformLocaleRegistry.catalogEntryForTag(tag, kind, profile)
            val display = localeDisplayLabel(tag)
            val fields = buildList {
                add(normalizeSearch(tag))
                add(normalizeSearch(display))
                entry?.aliases?.forEach { add(normalizeSearch(it)) }
                entry?.platformTag?.let { add(normalizeSearch(it)) }
                entry?.canonicalQualifier?.let { add(normalizeSearch(it.removePrefix("values-"))) }
                add(normalizeSearch(entry?.displayName.orEmpty()))
            }.filter { it.isNotBlank() }.distinct()
            OverrideLocaleOption(tag = tag, displayLabel = display, searchFields = fields)
        }.sortedWith(compareBy<OverrideLocaleOption> { it.displayLabel.lowercase() }.thenBy { it.tag.lowercase() })
    }

    private fun normalizeSearch(value: String): String {
        var v = value.trim().replace('_', '-').lowercase(java.util.Locale.ROOT)
        if (v.startsWith("values-")) v = v.removePrefix("values-")
        return v
    }

    private fun filterList(preferredTag: String? = null) {
        val query = normalizeSearch(searchField.text)
        val scored = allOptions.mapNotNull { option ->
            val fields = option.searchFields
            val rank = if (query.isBlank()) {
                4
            } else if (normalizeSearch(option.tag) == query) {
                0
            } else if (fields.any { it == query }) {
                1
            } else if (fields.any { it.startsWith(query) }) {
                2
            } else if (fields.any { it.contains(query) } || option.displayLabel.lowercase(java.util.Locale.ROOT).contains(query)) {
                3
            } else null
            rank?.let { option to it }
        }.sortedWith(compareBy<Pair<OverrideLocaleOption, Int>> { it.second }.thenBy { it.first.displayLabel.lowercase() }.thenBy { it.first.tag.lowercase() }).map { it.first }

        listModel.clear()
        scored.forEach { listModel.addElement(it) }

        val targetTag = preferredTag?.let { PlatformLocaleRegistry.normalizeTag(it) } ?: searchField.text.trim().takeIf { it.isNotBlank() }
        val exactPreferred = if (!targetTag.isNullOrBlank()) {
            (0 until listModel.size()).firstOrNull { listModel.getElementAt(it).tag.equals(targetTag, ignoreCase = true) }
        } else null
        val aliasPreferred = if (exactPreferred == null && !preferredTag.isNullOrBlank()) {
            val entry = PlatformLocaleRegistry.catalogEntryForTag(preferredTag, ResourceKind.ANDROID_RES, PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE)
            if (entry != null) {
                (0 until listModel.size()).firstOrNull { idx ->
                    listModel.getElementAt(idx).tag.equals(entry.defaultInternalTag, ignoreCase = true)
                }
            } else null
        } else null
        val matchIndex = exactPreferred ?: aliasPreferred
        if (matchIndex != null) {
            list.selectedIndex = matchIndex
            list.ensureIndexIsVisible(matchIndex)
        } else if (listModel.size() > 0) {
            list.selectedIndex = 0
        }
    }

    override fun createCenterPanel(): JComponent {
        val panel = JPanel(BorderLayout(0, 8))
        panel.preferredSize = Dimension(520, 400)
        searchField.textEditor.emptyText.text = "Filter languages by name, code, alias, or folder"
        panel.add(searchField, BorderLayout.NORTH)
        panel.add(JBScrollPane(list), BorderLayout.CENTER)
        return panel
    }

    override fun doOKAction() {
        val selected = list.selectedValue
        if (selected != null) {
            // Confirming the preselected alias returns that exact raw tag unchanged; selecting a
            // different option returns that distinct translation identity.
            selectedLocaleTag = selected.tag
            super.doOKAction()
        }
    }

    internal fun buildCenterPanelForTest(): JComponent {
        val panel = createCenterPanel()
        filterList(preselectedTag)
        return panel
    }

    internal fun visibleTagsForTest(): List<String> = (0 until listModel.size()).map { listModel.getElementAt(it).tag }

    internal fun setQueryForTest(query: String) {
        searchField.text = query
        filterList()
    }

    internal fun selectTagForTest(tag: String) {
        val normalized = PlatformLocaleRegistry.normalizeTag(tag) ?: tag
        val idx = (0 until listModel.size()).firstOrNull { listModel.getElementAt(it).tag.equals(normalized, ignoreCase = true) }
        if (idx != null) list.selectedIndex = idx
    }

    internal fun selectedTagForTest(): String? = list.selectedValue?.tag

    internal fun confirmForTest(): String? {
        selectedLocaleTag = list.selectedValue?.tag
        return selectedLocaleTag
    }
}
